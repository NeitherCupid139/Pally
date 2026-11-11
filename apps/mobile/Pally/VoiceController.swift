import AVFAudio
import AVFoundation
import Foundation

/// 语音输入：录音采集在宿主壳，传输与转写在 CLI（ADR-0024）。
///
/// 音频只在内存（16kHz 单声道 f32 小端），不落盘、不进日志；`voiceResult`
/// 只回填 CLI 真正转写出来的文本，任何失败都如实放进 `error`。
final class VoiceController {
    static let shared = VoiceController()

    private let lock = NSLock()
    private var engine: AVAudioEngine?
    private var samples: [Float] = []
    private var pending: [Float] = []
    private var decimator: Decimator?
    private var recording = false
    private var streaming = false
    private var sessionId: String?
    private var generation = 0
    private var startedAt: Date?
    private var pump: DispatchSourceTimer?
    private var emit: (([String: Any]) -> Void)?

    private static let maxDuration: TimeInterval = 60
    private static let sampleRate: Double = 16_000

    /// 硬采样率 → 16kHz 的 box 抗混叠重采样（与 `apps/desktop/src/asr.rs` 同算法）。
    private struct Decimator {
        let ratio: Double
        var pos = 0.0
        var acc = 0.0
        var n = 0

        init(rate: Double) { ratio = rate > 0 ? rate / VoiceController.sampleRate : 1 }
        mutating func push(_ input: [Float], into out: inout [Float]) {
            if ratio <= 1 {
                out.append(contentsOf: input)
                return
            }
            for s in input {
                acc += Double(s)
                n += 1
                pos += 1
                if pos >= ratio {
                    out.append(Float(acc / Double(n)))
                    acc = 0
                    n = 0
                    pos -= ratio
                }
            }
        }
    }

    func start(_ emit: @escaping ([String: Any]) -> Void) {
        lock.lock()
        let busy = recording
        if !busy {
            self.emit = emit
            generation += 1
        }
        lock.unlock()
        if busy {
            emit(["ok": false, "phase": "start", "error": "已在录音中"])
            return
        }
        let gen = generation
        Self.requestPermission { [weak self] granted in
            DispatchQueue.main.async {
                guard let self else { return }
                guard granted else {
                    self.failStart("麦克风权限被拒绝：请在系统设置里允许 Pally 使用麦克风")
                    return
                }
                self.begin(gen: gen)
            }
        }
    }

    func stop() {
        lock.lock()
        guard recording else {
            let emit = self.emit
            lock.unlock()
            emit?(["ok": false, "phase": "stop", "error": "没有进行中的录音"])
            return
        }
        recording = false
        generation += 1
        let all = samples
        let rest = pending
        let sid = streaming ? sessionId : nil
        let emit = self.emit
        samples = []
        pending = []
        decimator = nil
        streaming = false
        sessionId = nil
        startedAt = nil
        let pump = self.pump
        self.pump = nil
        let engine = self.engine
        self.engine = nil
        lock.unlock()

        pump?.cancel()
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)

        guard let emit else { return }
        guard !all.isEmpty else {
            emit(["ok": false, "phase": "stop", "error": "没有录到音频"])
            return
        }
        if let sid {
            finishStream(sid: sid, rest: rest, emit: emit)
        } else {
            transcribe(all, emit: emit)
        }
    }

    private func begin(gen: Int) {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setPreferredSampleRate(Self.sampleRate)
            try session.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            failStart("音频会话启动失败：\(error.localizedDescription)")
            return
        }
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else {
            failStart("无法取得麦克风输入格式")
            return
        }
        lock.lock()
        guard generation == gen, !recording, emit != nil else { lock.unlock(); return }
        samples = []
        pending = []
        decimator = Decimator(rate: format.sampleRate)
        recording = true
        startedAt = Date()
        self.engine = engine
        lock.unlock()

        input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
            self?.consume(buffer, gen: gen)
        }
        do {
            engine.prepare()
            try engine.start()
        } catch {
            lock.lock()
            recording = false
            self.engine = nil
            lock.unlock()
            input.removeTap(onBus: 0)
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            failStart("录音启动失败：\(error.localizedDescription)")
            return
        }
        startPump(gen: gen)
        probeStreaming(gen: gen)
    }

    private func consume(_ buffer: AVAudioPCMBuffer, gen: Int) {
        guard let channels = buffer.floatChannelData else { return }
        let frames = Int(buffer.frameLength)
        let count = Int(buffer.format.channelCount)
        guard frames > 0, count > 0 else { return }
        var mono: [Float] = []
        mono.reserveCapacity(frames)
        if buffer.format.isInterleaved {
            let p = channels[0]
            for i in 0..<frames {
                var s: Float = 0
                for c in 0..<count { s += p[i * count + c] }
                mono.append(s / Float(count))
            }
        } else {
            for i in 0..<frames {
                var s: Float = 0
                for c in 0..<count { s += channels[c][i] }
                mono.append(s / Float(count))
            }
        }
        lock.lock()
        guard recording, generation == gen else { lock.unlock(); return }
        var out: [Float] = []
        decimator?.push(mono, into: &out)
        if !out.isEmpty {
            samples.append(contentsOf: out)
            pending.append(contentsOf: out)
        }
        lock.unlock()
    }

    private func startPump(gen: Int) {
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .userInitiated))
        timer.schedule(deadline: .now() + 0.1, repeating: 0.1)
        timer.setEventHandler { [weak self] in
            self?.pumpTick(gen: gen)
        }
        lock.lock()
        pump = timer
        lock.unlock()
        timer.resume()
    }

    private func pumpTick(gen: Int) {
        lock.lock()
        guard recording, generation == gen else { lock.unlock(); return }
        if let start = startedAt, Date().timeIntervalSince(start) >= Self.maxDuration {
            lock.unlock()
            DispatchQueue.main.async { [weak self] in self?.stop() }
            return
        }
        let sid = streaming ? sessionId : nil
        var batch: [Float] = []
        if sid != nil {
            batch = pending
            pending = []
        }
        lock.unlock()
        guard let sid, !batch.isEmpty else { return }
        IPCClient.shared.asrRequest(
            "POST", "v1/asr/session/append",
            body: ["session_id": sid, "audio_base64": Self.base64(batch)]
        ) { [weak self] result in
            guard let self, case .failure = result else { return }
            self.lock.lock()
            if self.generation == gen { self.streaming = false; self.sessionId = nil }
            self.lock.unlock()
        }
    }

    /// 探当前 provider 的流式能力；不支持/未配置就走录完再转。
    private func probeStreaming(gen: Int) {
        IPCClient.shared.asrRequest("GET", "v1/asr/status") { [weak self] result in
            guard let self, case .success(let status) = result else { return }
            let provider = status["provider"] as? String ?? ""
            guard !provider.isEmpty,
                  let catalog = status["catalog"] as? [[String: Any]],
                  let row = catalog.first(where: { ($0["id"] as? String) == provider }),
                  (row["realtime"] as? Bool) == true
            else { return }
            IPCClient.shared.asrRequest("POST", "v1/asr/session") { [weak self] opened in
                guard let self, case .success(let data) = opened,
                      let sid = data["session_id"] as? String, !sid.isEmpty else { return }
                self.lock.lock()
                let live = self.recording && self.generation == gen
                if live { self.streaming = true; self.sessionId = sid }
                self.lock.unlock()
                if !live {
                    IPCClient.shared.asrRequest(
                        "POST", "v1/asr/session/cancel", body: ["session_id": sid]
                    ) { _ in }
                }
            }
        }
    }

    private func finishStream(
        sid: String, rest: [Float], emit: @escaping ([String: Any]) -> Void
    ) {
        let finish = {
            IPCClient.shared.asrRequest(
                "POST", "v1/asr/session/finish", body: ["session_id": sid], timeout: 35
            ) { result in
                switch result {
                case .failure(let e):
                    emit(["ok": false, "phase": "stop", "error": e.message])
                case .success(let data):
                    emit(["ok": true, "phase": "stop", "text": data["text"] as? String ?? ""])
                }
            }
        }
        guard !rest.isEmpty else {
            finish()
            return
        }
        IPCClient.shared.asrRequest(
            "POST", "v1/asr/session/append",
            body: ["session_id": sid, "audio_base64": Self.base64(rest)]
        ) { _ in finish() }
    }

    private func transcribe(_ all: [Float], emit: @escaping ([String: Any]) -> Void) {
        IPCClient.shared.asrRequest(
            "POST", "v1/asr/transcribe",
            body: ["audio_base64": Self.base64(all), "sample_rate": Int(Self.sampleRate)],
            timeout: 75
        ) { result in
            switch result {
            case .failure(let e):
                emit(["ok": false, "phase": "stop", "error": e.message])
            case .success(let data):
                emit(["ok": true, "phase": "stop", "text": data["text"] as? String ?? ""])
            }
        }
    }

    private func failStart(_ message: String) {
        lock.lock()
        recording = false
        generation += 1
        let emit = self.emit
        self.emit = nil
        engine = nil
        lock.unlock()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        emit?(["ok": false, "phase": "start", "error": message])
    }

    /// f32 样本 → 小端字节 → base64（CLI `decode_f32_audio` 的统一口径）。
    private static func base64(_ samples: [Float]) -> String {
        let bytes = samples.withUnsafeBufferPointer { buffer -> Data in
            guard let base = buffer.baseAddress else { return Data() }
            return Data(
                bytes: UnsafeRawPointer(base),
                count: buffer.count * MemoryLayout<Float>.size
            )
        }
        return bytes.base64EncodedString()
    }

    private static func requestPermission(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: done)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(done)
        }
    }
}

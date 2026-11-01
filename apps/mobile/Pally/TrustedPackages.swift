import Foundation
import NativeShell

/// 签名下发（P1.9 设备端）—— 验签 + 离线吊销。
///
/// 用 NSH 的 `NshTrust`（不自己实现密码学）：
/// - **信任根**：随包资源 `Trust/trusted-roots.json`（base64 公钥数组；空 = 不信任
///   任何下发包）。根公钥是公开材料，私钥永不入库。
/// - **离线吊销**：`Trust/revocations.nshrevoke` 随包内置，`updateRevocations`
///   只接受更新序列；状态（序列号 + 各 app 最高 build）持久化在
///   `Application Support/Pally/trust`——离线环境不会「回滚吊销」。
/// - **加载**：`Application Support/Pally/packages/*.nshpkg` 里最新的一个，
///   `loadPackage(at:trust:)` 验签通过才运行；失败回退随包内置模块，
///   启动不会被坏包/缺信任根阻断。
enum TrustedPackages {
    /// `Application Support/Pally`（与 NSH 的 app 目录同名）。
    static func stateDirectory() throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let dir = base.appendingPathComponent("Pally", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// 建信任上下文：装载随包根公钥与吊销清单。
    static func makeTrust() throws -> NshTrust {
        let trustDir = try stateDirectory().appendingPathComponent("trust", isDirectory: true)
        try FileManager.default.createDirectory(at: trustDir, withIntermediateDirectories: true)
        let trust = try NshTrust(stateDirectory: trustDir)

        if let url = Bundle.main.url(
            forResource: "trusted-roots", withExtension: "json", subdirectory: "Trust"
        ), let data = try? Data(contentsOf: url),
           let keys = try? JSONDecoder().decode([String].self, from: data) {
            for key in keys {
                do {
                    try trust.addRoot(key)
                } catch {
                    NSLog("pally: 信任根非法（\(key.prefix(8))）：\(error)")
                }
            }
        }

        if let url = Bundle.main.url(
            forResource: "revocations", withExtension: "nshrevoke", subdirectory: "Trust"
        ), let json = try? String(contentsOf: url, encoding: .utf8) {
            do {
                try trust.updateRevocations(json)
            } catch {
                // 内置清单比已接受的旧（正常）或签名不符：不阻断启动。
                NSLog("pally: 内置吊销清单未采用：\(error)")
            }
        }
        return trust
    }

    /// 验签并打开下载目录里最新的包；无包/验签失败返回 nil（调用方回退内置模块）。
    static func openDownloaded() async -> NshPackage? {
        guard let dir = try? stateDirectory().appendingPathComponent("packages", isDirectory: true),
              let names = try? FileManager.default.contentsOfDirectory(
                  at: dir, includingPropertiesForKeys: [.contentModificationDateKey]
              ) else { return nil }
        let newest = names
            .filter { $0.pathExtension == "nshpkg" }
            .max { a, b in
                let da = (try? a.resourceValues(forKeys: [.contentModificationDateKey])
                    .contentModificationDate) ?? .distantPast
                let db = (try? b.resourceValues(forKeys: [.contentModificationDateKey])
                    .contentModificationDate) ?? .distantPast
                return da < db
            }
        guard let packageURL = newest, let trust = try? makeTrust() else { return nil }
        do {
            return try await trust.openPackage(at: packageURL)
        } catch {
            NSLog("pally: 下载包验签/打开失败：\(error)")
            return nil
        }
    }
}

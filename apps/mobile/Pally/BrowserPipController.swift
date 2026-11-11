import NativeShell
import UIKit

/// 应用内原生画中画浮层（iOS 没有系统 PiP 吃静态帧）。
///
/// 模块只发「此刻想要哪几个会话」的全量意图，宿主 diff 建/关浮窗；帧图来自
/// CLI `/v1/browser/sessions` 的 `frame_path`，`UIImage` 按文件名变化换图。
/// 帧字节不过桥、模块拿不到 loopback、也没有 `webview` 能力。
final class BrowserPipController {
    private let ctx: NshComponentContext
    private let hostProvider: () -> UIView?
    private var cards: [String: PipCard] = [:]
    private var wanted: [(String, String)] = []
    private var lastFrame: [String: String] = [:]
    private var lastSessionsJSON = ""
    private var timer: Timer?
    private var ticking = false

    init(ctx: NshComponentContext, host: @escaping () -> UIView?) {
        self.ctx = ctx
        self.hostProvider = host
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            self?.tick()
        }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    /// 全量意图对齐：多了关、缺了开、都在不动。
    func sync(want: [(String, String)]) {
        let filtered = want.filter { !$0.0.isEmpty }
        wanted = filtered
        let names = Set(filtered.map { $0.0 })
        for (name, card) in cards where !names.contains(name) {
            card.removeFromSuperview()
            cards.removeValue(forKey: name)
            lastFrame.removeValue(forKey: name)
        }
        for item in filtered where cards[item.0] == nil {
            guard let host = hostProvider() else { break }
            let card = PipCard(name: item.0, label: item.1)
            card.onClose = { [weak self] in self?.close(item.0) }
            host.addSubview(card)
            cards[item.0] = card
        }
        layoutCards()
        tick()
    }

    private func close(_ name: String) {
        guard let card = cards.removeValue(forKey: name) else { return }
        card.removeFromSuperview()
        lastFrame.removeValue(forKey: name)
        wanted.removeAll { $0.0 == name }
        if let data = try? JSONSerialization.data(withJSONObject: ["name": name]),
           let json = String(data: data, encoding: .utf8) {
            ctx.emit("browserPipClosed", json)
        }
        layoutCards()
    }

    private func layoutCards() {
        guard let host = hostProvider() else { return }
        let width: CGFloat = 240
        let height: CGFloat = 168
        let x = host.bounds.width - width - 16
        let top = host.safeAreaInsets.top + 60
        for item in wanted.enumerated() {
            guard let card = cards[item.element.0] else { continue }
            card.frame = CGRect(
                x: x, y: top + CGFloat(item.offset) * (height + 12),
                width: width, height: height
            )
            card.autoresizingMask = [.flexibleLeftMargin, .flexibleBottomMargin]
        }
    }

    private func tick() {
        guard !ticking else { return }
        ticking = true
        IPCClient.shared.browserSessionRows { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                self.ticking = false
                guard case .success(let rows) = result else { return }
                self.publish(rows)
                self.refresh(rows)
            }
        }
    }

    /// 变化才推 `browserSessions`：模块据此算出下一次 `browserPip` 意图。
    private func publish(_ rows: [[String: Any]]) {
        guard let data = try? JSONSerialization.data(withJSONObject: ["sessions": rows]),
              let json = String(data: data, encoding: .utf8), json != lastSessionsJSON else { return }
        lastSessionsJSON = json
        ctx.emit("browserSessions", json)
    }

    private func refresh(_ rows: [[String: Any]]) {
        let open = Array(cards.keys)
        for name in open {
            guard let card = cards[name] else { continue }
            guard let row = rows.first(where: { ($0["name"] as? String) == name }) else {
                close(name)
                continue
            }
            let path = row["frame_path"] as? String ?? ""
            guard path.hasPrefix("/"), path != lastFrame[name] else { continue }
            lastFrame[name] = path
            DispatchQueue.global(qos: .userInitiated).async {
                let image = UIImage(contentsOfFile: path)
                DispatchQueue.main.async { [weak card] in
                    guard let card, card.superview != nil else { return }
                    card.setFrame(image)
                }
            }
        }
    }
}

/// 一张可拖动、可关闭的浮窗。只显示本机帧文件，不放任何 WebView / 输入通道。
private final class PipCard: UIView {
    let name: String
    private let titleLabel = UILabel()
    private let closeButton = UIButton(type: .system)
    private let imageView = UIImageView()
    private let placeholder = UILabel()
    private var dragOrigin: CGPoint?
    var onClose: (() -> Void)?

    init(name: String, label: String) {
        self.name = name
        super.init(frame: CGRect(x: 0, y: 0, width: 240, height: 168))
        backgroundColor = UIColor.secondarySystemBackground.withAlphaComponent(0.96)
        layer.cornerRadius = 14
        layer.borderWidth = 0.5
        layer.borderColor = UIColor.separator.cgColor
        layer.shadowColor = UIColor.black.cgColor
        layer.shadowOpacity = 0.18
        layer.shadowRadius = 12
        layer.shadowOffset = CGSize(width: 0, height: 4)
        clipsToBounds = false

        titleLabel.text = label.isEmpty ? "浏览器 · \(name)" : "\(label) · \(name)"
        titleLabel.font = .systemFont(ofSize: 11, weight: .semibold)
        titleLabel.textColor = .label
        titleLabel.lineBreakMode = .byTruncatingTail
        addSubview(titleLabel)

        closeButton.setImage(UIImage(systemName: "xmark.circle.fill"), for: .normal)
        closeButton.tintColor = .secondaryLabel
        closeButton.addTarget(self, action: #selector(tapClose), for: .touchUpInside)
        addSubview(closeButton)

        imageView.contentMode = .scaleAspectFit
        imageView.backgroundColor = .black
        imageView.layer.cornerRadius = 8
        imageView.clipsToBounds = true
        addSubview(imageView)

        placeholder.text = "暂无画面"
        placeholder.font = .systemFont(ofSize: 12)
        placeholder.textColor = .tertiaryLabel
        placeholder.textAlignment = .center
        addSubview(placeholder)

        let pan = UIPanGestureRecognizer(target: self, action: #selector(pan(_:)))
        addGestureRecognizer(pan)
    }

    required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        titleLabel.frame = CGRect(x: 10, y: 6, width: bounds.width - 48, height: 20)
        closeButton.frame = CGRect(x: bounds.width - 32, y: 4, width: 26, height: 26)
        let imageRect = CGRect(x: 4, y: 30, width: bounds.width - 8, height: bounds.height - 34)
        imageView.frame = imageRect
        placeholder.frame = imageRect
    }

    func setFrame(_ image: UIImage?) {
        imageView.image = image
        placeholder.isHidden = image != nil
    }

    @objc private func tapClose() { onClose?() }

    @objc private func pan(_ g: UIPanGestureRecognizer) {
        guard let parent = superview else { return }
        let t = g.translation(in: parent)
        if g.state == .began { dragOrigin = center }
        if g.state == .changed, let origin = dragOrigin {
            let halfW = bounds.width / 2
            let halfH = bounds.height / 2
            center = CGPoint(
                x: min(max(origin.x + t.x, halfW), parent.bounds.width - halfW),
                y: min(max(origin.y + t.y, halfH), parent.bounds.height - halfH)
            )
        }
    }
}

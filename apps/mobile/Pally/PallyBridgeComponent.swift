import NativeShell
import UIKit

/// 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
///
/// - **宿主 → 模块**：每 2s 轮询 IPC（任务 + 待审批），快照变化时
///   `emit("snapshot", JSON 字符串)`，模块的 `onSnapshot` 收到。
/// - **模块 → 宿主**：`command(...)`：
///   - `createTask {prompt}` → `POST /v1/task/run`；
///   - `decideApproval {id}` → 弹**原生**审批界面（P0.11：决定不经模块）。
///
/// 桥只转发数据与意图；风险判定、状态转移都在 `pally` CLI。
/// CLI 未运行时轮询静默失败，模块保持 mock 演示。
final class PallyBridgeComponent: NSObject, NshComponent {
    private let ctx: NshComponentContext
    private weak var presenter: UIViewController?
    private let container = UIView(frame: .zero)
    private var timer: Timer?
    private var lastSnapshot = ""
    private var polling = false

    var view: UIView { container }

    init(ctx: NshComponentContext, presenter: UIViewController?) {
        self.ctx = ctx
        self.presenter = presenter
        super.init()
        // 轮询在主线程调度，请求本身是异步的，不阻塞 UI。
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            self?.poll()
        }
    }

    func setProp(_ name: String, _ value: Any?) {
        // 模块不往桥发 props（数据走 emit 快照、意图走 command）。
    }

    func command(_ name: String, _ args: Any?) {
        let args = args as? [String: Any]
        switch name {
        case "createTask":
            guard let prompt = args?["prompt"] as? String,
                  !prompt.trimmingCharacters(in: .whitespaces).isEmpty
            else { return }
            IPCClient.shared.createTask(prompt: prompt) { result in
                if case .failure(let e) = result {
                    NSLog("pally: 建任务失败：\(e.message)")
                }
            }
        case "decideApproval":
            // 审批决定走原生界面（P0.11 边界）；展示当前全部待审批。
            presenter?.present(
                UINavigationController(rootViewController: ApprovalsViewController()),
                animated: true
            )
        default:
            break
        }
    }

    private func poll() {
        guard !polling else { return }
        polling = true
        IPCClient.shared.snapshot { [weak self] result in
            guard let self else { return }
            self.polling = false
            if case .success(let json) = result, json != self.lastSnapshot {
                self.lastSnapshot = json
                self.ctx.emit("snapshot", json)
            }
        }
    }
}

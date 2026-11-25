import Foundation
import NativeShell
import UIKit

/// 订阅收银台与「教它一个任务」录制：模块只发意图，端点与外链判定在 CLI / 宿主。
/// 与 PallyBridgeComponent 的 switch 分开，便于两端命令表逐条对齐。
enum PallyBridgeBillingTeach {
    static func handle(
        _ name: String, ctx: NshComponentContext, args: [String: Any]? = nil
    ) {
        switch name {
        case "billingCheckout":
            let plan = args?["plan"] as? String
            let allowed = ["plus", "pro", "ultra"].contains(plan ?? "")
            let path = allowed ? "v1/billing/checkout?plan=\(plan!)" : "v1/billing/checkout"
            IPCClient.shared.settingsRequest(
                method: "GET", path: path, body: nil
            ) { result in
                switch result {
                case .failure(let e):
                    emit(ctx, "billingResult", ["ok": false, "error": e.message])
                case .success(let data):
                    guard let dict = data as? [String: Any],
                          let raw = dict["url"] as? String,
                          let url = URL(string: raw),
                          url.scheme?.lowercased() == "https",
                          url.host != nil,
                          url.user == nil
                    else {
                        emit(ctx, "billingResult", [
                            "ok": false,
                            "error": "CLI 返回的收银台地址不合法",
                        ])
                        return
                    }
                    DispatchQueue.main.async {
                        UIApplication.shared.open(url, options: [:]) { opened in
                            emit(
                                ctx, "billingResult",
                                opened
                                    ? ["ok": true]
                                    : ["ok": false, "error": "系统未能打开订阅页面"]
                            )
                        }
                    }
                }
            }

        case "teachStart", "teachStop":
            let path = name == "teachStart" ? "v1/teach/start" : "v1/teach/stop"
            IPCClient.shared.settingsRequest(method: "POST", path: path, body: nil) { result in
                switch result {
                case .failure(let e):
                    emit(ctx, "teachResult", ["ok": false, "error": e.message])
                case .success(let data):
                    let dict = data as? [String: Any] ?? [:]
                    var payload: [String: Any] = ["ok": true]
                    if let draft = dict["draft"] as? String { payload["draft"] = draft }
                    if let steps = dict["steps"] as? Int { payload["steps"] = steps }
                    emit(ctx, "teachResult", payload)
                }
            }

        default:
            break
        }
    }

    private static func emit(
        _ ctx: NshComponentContext, _ event: String, _ payload: [String: Any]
    ) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: data, encoding: .utf8)
        else { return }
        DispatchQueue.main.async { ctx.emit(event, text) }
    }
}

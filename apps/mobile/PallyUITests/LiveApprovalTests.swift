import XCTest

/// 端到端护栏：iOS 壳 → IPC → CLI 的真实审批数据。
///
/// 需要**运行中的 `pally serve`** 且 App 已配置设备凭据，因此它：
/// - 先探测 `127.0.0.1:8787/v1/health`，不可达则 `XCTSkip`；
/// - 面板出现连接/配置错误时也 `XCTSkip`（环境问题不算产品回归）；
/// - 只有「CLI 可用但面板读不到审批」才失败——这正是 2026-11-02 修复的 bug
///   （`appendingPathComponent` 把 `?` 编码成 `%3F`，列表请求落到 404）。
final class LiveApprovalTests: XCTestCase {
    func testApprovalsPanelShowsLiveEntry() throws {
        let health = URL(string: "http://127.0.0.1:8787/v1/health")!
        let sem = DispatchSemaphore(value: 0)
        var reachable = false
        URLSession.shared.dataTask(with: health) { _, resp, _ in
            // `/v1/health` 需鉴权：能拿到 HTTP 响应（含 401）即说明服务在跑。
            reachable = resp is HTTPURLResponse
            sem.signal()
        }
        .resume()
        _ = sem.wait(timeout: .now() + 3)
        try XCTSkipUnless(reachable, "没有运行中的 pally serve —— 跳过实时审批用例")

        let app = XCUIApplication()
        app.launch()
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        app.buttons["审批"].firstMatch.tap()

        // 两种**成功**形态：有真实条目，或「没有待审批。」空态。
        // 只有面板读不到数据（显示错误文本）才算回归——这正是 2026-11-02
        // 修复的 bug（列表请求落到 `/v1/approval/list%3Fid=%25` → 404）。
        let ok = app.staticTexts.containing(
            NSPredicate(
                format: "label CONTAINS %@ OR label CONTAINS %@", "shell.exec", "没有待审批"
            )
        ).firstMatch
        if ok.waitForExistence(timeout: 15) {
            let shot = XCTAttachment(screenshot: app.screenshot())
            shot.name = "approvals-live"
            shot.lifetime = .keepAlways
            add(shot)
            return
        }

        let envProblem = app.staticTexts.containing(
            NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "连不上", "未配置")
        ).firstMatch
        try XCTSkipUnless(!envProblem.exists, "App 未配置设备凭据 —— 跳过实时审批用例")
        XCTFail("CLI 可达，但审批面板既没有条目也不是空态（列表请求可能落错路径）")
    }
}

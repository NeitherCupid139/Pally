import XCTest

/// 端到端：任务详情页（桥 `taskDetail` → CLI `task/show` + `audit/list`）。
///
/// 无实时任务时 `XCTSkip`——只有「有任务却打不开详情页 / 读不到执行记录」才失败。
/// 这正是 2026-11-02 修的两处：详情内容被 `display:none` 包住（iOS 不出）；
/// iOS 只回 `task` 不回 `events`（执行记录永远空）。
final class LiveTaskDetailTests: XCTestCase {
    func testTaskDetailShowsActivityTrace() throws {
        let health = URL(string: "http://127.0.0.1:8787/v1/health")!
        let sem = DispatchSemaphore(value: 0)
        var reachable = false
        URLSession.shared.dataTask(with: health) { _, resp, _ in
            reachable = resp is HTTPURLResponse
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 3)
        try XCTSkipUnless(reachable, "没有运行中的 pally serve —— 跳过任务详情用例")

        let app = XCUIApplication()
        app.launch()
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        sleep(5)  // 等首轮快照
        guard app.buttons["打开任务"].waitForExistence(timeout: 10) else {
            throw XCTSkip("没有「任务」入口 —— 跳过")
        }
        app.buttons["打开任务"].tap()

        let rows = app.buttons.matching(
            NSPredicate(format: "label BEGINSWITH %@", "查看任务详情")
        )
        try XCTSkipUnless(rows.count > 0, "CLI 没有本机任务 —— 跳过")
        rows.element(boundBy: 0).tap()

        XCTAssertTrue(
            app.staticTexts["任务详情"].waitForExistence(timeout: 10),
            "任务详情页应打开"
        )
        // 轨迹的头是「思考中 / 任务状态」（随状态变），不作为断言目标；
        // 只认 CLI 事件落成的行——有行即证明详情页读到了审计事件。
        XCTAssertTrue(
            app.staticTexts["开始处理"].waitForExistence(timeout: 10),
            "详情页的执行记录应列出 CLI 的真实事件（task_created → 开始处理）"
        )
    }
}

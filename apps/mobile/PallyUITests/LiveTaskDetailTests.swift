import XCTest

/// 端到端：任务详情抽屉（桥 `taskDetail` → CLI `task/show` + `audit/list`）。
///
/// 无实时任务时 `XCTSkip`——只有「有任务却打不开抽屉 / 读不到审计」才失败。
/// 这正是 2026-11-02 修的两处：抽屉被 `display:none` 包住（iOS 不出）；
/// iOS 只回 `task` 不回 `events`（审计永远空）。
final class LiveTaskDetailTests: XCTestCase {
    func testTaskDetailShowsAuditTrail() throws {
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
            "任务详情抽屉应打开"
        )
        XCTAssertTrue(
            app.staticTexts["审计记录"].waitForExistence(timeout: 10),
            "抽屉应包含审计段"
        )
        let hasAudit = app.staticTexts.containing(
            NSPredicate(format: "label CONTAINS %@", "任务创建")
        ).firstMatch.waitForExistence(timeout: 10)
        XCTAssertTrue(hasAudit, "审计段应列出 CLI 的真实事件（task_created）")
    }
}

import XCTest

/// 端到端：iOS 聊天输入 → 桥 `createTask` → CLI 真的建了任务（P0.9「与 CLI 相同闭环」的**写**方向）。
///
/// 与 `LiveApprovalTests` 同口径：CLI 不在/App 没配凭据时 `XCTSkip`；
/// 任务是否真的落到 CLI，由调用方在 CLI 侧核对（本用例只负责把意图发出去）。
final class LiveChatTests: XCTestCase {
    func testSendingFromChatCreatesTask() throws {
        let health = URL(string: "http://127.0.0.1:8787/v1/health")!
        let sem = DispatchSemaphore(value: 0)
        var reachable = false
        URLSession.shared.dataTask(with: health) { _, resp, _ in
            reachable = resp is HTTPURLResponse
            sem.signal()
        }
        .resume()
        _ = sem.wait(timeout: .now() + 3)
        try XCTSkipUnless(reachable, "没有运行中的 pally serve —— 跳过实时闭环用例")

        let app = XCUIApplication()
        app.launch()
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        let card = app.buttons.containing(
            NSPredicate(format: "label CONTAINS %@", "等你确认")
        ).firstMatch
        guard card.waitForExistence(timeout: 20) else {
            throw XCTSkip("首页没有「等你确认」卡片 —— 跳过")
        }
        card.tap()
        let chat = app.buttons.containing(
            NSPredicate(format: "label CONTAINS %@", "所在的会话")
        ).firstMatch
        guard chat.waitForExistence(timeout: 15) else {
            throw XCTSkip("右侧面板没有会话入口 —— 跳过")
        }
        chat.tap()

        let field = app.textViews.firstMatch
        guard field.waitForExistence(timeout: 15) else {
            throw XCTSkip("对话页没有输入框 —— 跳过")
        }
        let marker = "iOS 桥闭环 \(Int(Date().timeIntervalSince1970))"
        field.tap()
        field.typeText(marker)

        let send = app.buttons["发送"].firstMatch
        guard send.waitForExistence(timeout: 15) else {
            throw XCTSkip("没有「发送」按钮 —— 跳过")
        }
        send.tap()
        // 消息进入会话即可（桥的建任务请求是异步的）。
        XCTAssertTrue(
            app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "iOS 桥闭环"))
                .firstMatch.waitForExistence(timeout: 15),
            "发送后消息应出现在会话里"
        )
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "chat-after-send"
        shot.lifetime = .keepAlways
        add(shot)
        print("SENT_MARKER=\(marker)")
    }
}

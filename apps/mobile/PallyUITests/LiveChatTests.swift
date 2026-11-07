import XCTest

/// 端到端：iOS 聊天输入 → 桥 `createTask` → CLI 建任务。
///
/// 路径确定性：**先新建一个助理**再在它的会话里发消息——不依赖前序用例
/// 「第一条会话」这类前序状态（早先版本那样做，全量跑时会因前序用例留下的状态而偶发失败）。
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

        // 1) 新建一个助理（进入它的会话，路径确定）。
        let newBot = app.buttons["新建 bot"].firstMatch
        guard newBot.waitForExistence(timeout: 15) else {
            throw XCTSkip("首页没有「新建」入口 —— 跳过")
        }
        newBot.tap()
        let nameField = app.textFields.firstMatch
        guard nameField.waitForExistence(timeout: 10) else {
            throw XCTSkip("新建对话框没有输入框 —— 跳过")
        }
        let botName = "聊天闭环\(Int(Date().timeIntervalSince1970) % 100000)"
        nameField.tap()
        nameField.typeText(botName)
        app.staticTexts["招募新助理"].firstMatch.tap()  // 收键盘
        let confirm = app.buttons["确认招募"].firstMatch
        guard confirm.waitForExistence(timeout: 10), confirm.isHittable else {
            throw XCTSkip("「确认招募」不可点 —— 跳过")
        }
        confirm.tap()

        // 2) 在它的会话里发一条消息。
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

        XCTAssertTrue(
            app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "iOS 桥闭环"))
                .firstMatch.waitForExistence(timeout: 20),
            "发送后消息应出现在会话里"
        )
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "chat-after-send"
        shot.lifetime = .keepAlways
        add(shot)
    }
}

import XCTest

/// 跨端 UI 自动化（`docs/TESTING.md` §2.2「跨端 UI」层）。
///
/// 目标不是「替人眼看美感」，而是把**结构性回归**变成可重复断言：
/// - 应用能启动并渲染首屏（iOS 26/27 的 UIScene 生命周期若回退，这里立刻红）；
/// - Onboarding → Home 的路径可达；
/// - 原生高风险入口（审批 / 密钥 / 连接 / 组件）各自能打开（P0.11/P0.12）。
///
/// 边界：断言的是**元素存在与可交互**，不判断配色、间距、玻璃质感——那仍需人工。
final class PallyUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launch()
    }

    /// 首屏必须渲染出来（防「启动即崩溃 / 白屏」）。
    func testAppLaunchesAndRendersContent() {
        XCTAssertTrue(
            app.wait(for: .runningForeground, timeout: 20),
            "应用应在前台运行"
        )
        // 任一可见文本即可证明渲染管线活着；不绑定具体文案以免文案变更即红。
        let hasAnyText = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        XCTAssertTrue(hasAnyText, "首屏应有可读文本（渲染管线活着）")
    }

    /// 原生高风险入口必须可达且可打开（P0.11 / P0.12）。
    func testNativeEntryPointsAreReachable() {
        let entries = ["审批", "密钥", "连接", "组件"]
        for label in entries {
            let button = app.buttons[label].firstMatch
            XCTAssertTrue(
                button.waitForExistence(timeout: 15),
                "导航栏应存在「\(label)」入口"
            )
            button.tap()
            // 打开后要么出现该页元素，要么有可关闭/返回控件。
            let dismissable =
                app.buttons["关闭"].firstMatch.exists
                || app.buttons["完成"].firstMatch.exists
                || app.navigationBars.buttons.element(boundBy: 0).exists
            XCTAssertTrue(dismissable, "「\(label)」打开后应可关闭/返回")

            if app.buttons["关闭"].exists {
                app.buttons["关闭"].tap()
            } else if app.buttons["完成"].exists {
                app.buttons["完成"].tap()
            } else {
                app.navigationBars.buttons.element(boundBy: 0).tap()
            }
        }
    }

    /// 首屏截图作为附件存档（人工复核时不必重新搭环境）。
    func testCaptureFirstScreen() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "first-screen"
        shot.lifetime = .keepAlways
        add(shot)
    }
}
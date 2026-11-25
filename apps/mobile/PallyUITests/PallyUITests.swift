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

    /// 审批面板（P0.11）：打开后必须是**有内容的原生界面**，不是空白页。
    func testApprovalsPanelRenders() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        app.buttons["审批"].firstMatch.tap()
        // 导航标题在 XCUITest 里是 StaticText（NavigationBar 的 identifier 是
        // `Pally.ApprovalsView`），按标题文本断言更稳。
        XCTAssertTrue(
            app.staticTexts["审批"].waitForExistence(timeout: 10),
            "审批面板应有导航标题"
        )
        XCTAssertTrue(
            app.staticTexts.firstMatch.waitForExistence(timeout: 10),
            "审批面板应有内容（列表或空态）"
        )
    }

    /// 密钥面板（P0.11）：必须渲染输入区与「Key 只进 Keychain」的说明。
    func testSecretsPanelRenders() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        app.buttons["密钥"].firstMatch.tap()
        XCTAssertTrue(
            app.staticTexts["密钥设置"].waitForExistence(timeout: 10),
            "密钥面板应有导航标题"
        )
        let explainsKeychain = app.staticTexts.containing(
            NSPredicate(format: "label CONTAINS %@", "Keychain")
        ).firstMatch.waitForExistence(timeout: 10)
        XCTAssertTrue(explainsKeychain, "密钥面板应说明 Key 只进 OS Keychain")
    }

    /// 「任务」页可达并可返回（此前 `tab` 只能取 `"home"`，整页不可达）。
    func testTasksPageOpensAndReturns() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }

        let entry = app.buttons["打开任务"].firstMatch
        XCTAssertTrue(entry.waitForExistence(timeout: 10), "首页应有「任务」入口")
        entry.tap()

        XCTAssertTrue(
            app.staticTexts["任务"].waitForExistence(timeout: 10),
            "任务页应打开（标题「任务」）"
        )
        let back = app.buttons["返回主页"].firstMatch
        XCTAssertTrue(back.waitForExistence(timeout: 10), "任务页应有返回主页按钮")
        back.tap()
        XCTAssertTrue(
            app.buttons["打开任务"].waitForExistence(timeout: 10),
            "返回后应回到主页"
        )
    }

    /// 设置可达（此前移动端无入口：侧栏隐藏、导航栏四项里也没有）。
    func testSettingsReachable() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        let entry = app.buttons["打开设置"].firstMatch
        XCTAssertTrue(entry.waitForExistence(timeout: 10), "首页应有「设置」入口")
        entry.tap()

        // 弹层内容以聚合标签暴露：用「关于 Pally」这个唯一文案判断真的渲染了。
        let about = app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", "关于 Pally")
        ).firstMatch
        XCTAssertTrue(about.waitForExistence(timeout: 10), "设置弹层应渲染出内容")
    }

    /// 组件画廊（C-12 的 Modal 画廊）：能打开且**真的渲染出内容**。
    func testGalleryOpensWithContent() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        app.buttons["组件"].firstMatch.tap()

        let content = app.staticTexts.containing(
            NSPredicate(format: "label CONTAINS %@", "AlertDialog")
        ).firstMatch
        XCTAssertTrue(content.waitForExistence(timeout: 15), "画廊应渲染出组件示例（AlertDialog）")
        XCTAssertTrue(app.buttons["关闭"].exists, "画廊应有「关闭」")
        app.buttons["关闭"].tap()
        XCTAssertTrue(
            app.buttons["组件"].waitForExistence(timeout: 10),
            "关闭后应回到主界面"
        )
    }

    /// 新建 bot：对话的前提；此前移动端没有入口（侧栏隐藏）。
    func testNewBotDialogOpens() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        let chip = app.buttons["新建 bot"].firstMatch
        XCTAssertTrue(chip.waitForExistence(timeout: 10), "首页应有「新建」入口")
        chip.tap()

        XCTAssertTrue(
            app.staticTexts["招募新助理"].waitForExistence(timeout: 10),
            "新建 bot 对话框应打开（标题「招募新助理」）"
        )
        XCTAssertTrue(
            app.buttons["确认招募"].waitForExistence(timeout: 10),
            "对话框应可提交"
        )
    }

    /// 新建 bot 的**完整路径**：填名字 → 收起键盘 → 确认招募 → 进入它的会话。
    /// （键盘会盖住「确认招募」，真人也需要先收起——这是流程的一部分。）
    func testCreateBotEndToEnd() {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        if app.buttons["跳过"].exists {
            app.buttons["跳过"].tap()
            _ = app.staticTexts.firstMatch.waitForExistence(timeout: 10)
        }
        app.buttons["新建 bot"].firstMatch.tap()

        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10), "对话框应有名字输入框")
        let name = "UITest助理\(Int(Date().timeIntervalSince1970) % 100000)"
        field.tap()
        field.typeText(name)
        // 收起键盘，否则「确认招募」被挡住（hittable=false）。
        app.staticTexts["招募新助理"].firstMatch.tap()

        let confirm = app.buttons["确认招募"].firstMatch
        XCTAssertTrue(confirm.isHittable, "收起键盘后应可提交")
        confirm.tap()

        let created = app.staticTexts.containing(
            NSPredicate(format: "label CONTAINS %@", name)
        ).firstMatch
        XCTAssertTrue(created.waitForExistence(timeout: 15), "创建后应进入该助理的会话")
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
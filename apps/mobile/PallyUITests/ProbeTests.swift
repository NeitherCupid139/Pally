import XCTest
final class ProbeTests: XCTestCase {
    func testProbeImportApply() {
        let app = XCUIApplication(); app.launch()
        _ = app.staticTexts.firstMatch.waitForExistence(timeout: 20)
        sleep(5)
        app.buttons["使用 Google 登录"].firstMatch.tap(); sleep(3)
        app.buttons["使用 9 个账户继续"].firstMatch.tap(); sleep(3)
        app.buttons["继续使用 Plus"].firstMatch.tap(); sleep(4)
        let cand = app.buttons["codex · custom"].firstMatch
        print("CAND_EXISTS:", cand.exists)
        cand.tap(); sleep(2)
        let label = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "导入 codex")).firstMatch
        print("IMPORT_BTN:", label.exists, label.exists ? label.label : "")
        if label.exists { label.tap(); sleep(6) }
        print("AFTER:", app.staticTexts.allElementsBoundByIndex.map { $0.label }.prefix(12).joined(separator: " | "))
    }
}

import { expect, open, test } from "nsh/test";

test("画廊渲染出三层清单与组件", async () => {
	const app = await open("./App.tsx");
	const texts = app.texts();

	// 标题与三条分层的存在
	expect(texts).toContain("Pally 组件");
	expect(texts).toContain("层 2 · nsh/base");
	expect(texts).toContain("层 1 · nsh primitives");

	// 层 3 的关键组件都在场
	expect(texts).toContain("Button");
	expect(texts).toContain("SegmentedControl");
	expect(texts).toContain("TextField");
	expect(texts).toContain("TooltipBubble");
});

test("按钮可交互，Sheet 能打开", async () => {
	const app = await open("./App.tsx");

	// Sheet 打开前没有面板标题
	expect(app.texts()).not.toContain("底部面板");

	await app.press("打开 Sheet");
	expect(app.texts()).toContain("底部面板");

	await app.press("完成");
	// Sheet 有退场动画：等它走完再断言
	await new Promise((resolve) => setTimeout(resolve, 600));
	expect(app.texts()).not.toContain("底部面板");
});

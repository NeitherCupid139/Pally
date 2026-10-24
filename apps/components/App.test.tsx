import { expect, open, test } from "nsh/test";

// 只断言不随演示内容变动的分组标题：交互流程留给人工视觉确认
// （仓库约定不做自动视觉验证，见 docs/TESTING.md）。
test("画廊按三来源分组渲染", async () => {
	const app = await open("./App.tsx");
	const texts = app.texts();

	expect(texts).toContain("组件画廊");
	expect(texts).toContain("宿主原生");
	expect(texts).toContain("NSH Base UI（有行为无外观）");
	expect(texts).toContain("NSH 原语（布局与绘制）");
	expect(texts).toContain("本项目封装（分流器）");
});

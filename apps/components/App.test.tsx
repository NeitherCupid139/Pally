import { expect, open, test } from "nsh/test";

test("画廊渲染出玻璃外壳与三层清单", async () => {
	const app = await open("./App.tsx");
	const texts = app.texts();

	expect(texts).toContain("液态玻璃");
	expect(texts).toContain("GlassSurface");
	expect(texts).toContain("GlassButton");
	expect(texts).toContain("GlassSegmentedControl");
	expect(texts).toContain("GlassSidebar");
	expect(texts).toContain("层 2 · nsh/base");
	expect(texts).toContain("层 1 · nsh primitives");
});

test("玻璃面板能打开并关闭", async () => {
	const app = await open("./App.tsx");
	expect(app.texts()).not.toContain("玻璃面板");

	await app.press("打开面板");
	expect(app.texts()).toContain("玻璃面板");

	await app.press("完成");
	// Sheet 有退场动画：等它走完再断言
	await new Promise((resolve) => setTimeout(resolve, 600));
	expect(app.texts()).not.toContain("玻璃面板");
});

// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = Primitive 分类的 View 组件页（宽窗才有右栏）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：品牌、分类选择器（默认 Primitive）、搜索键帽、当前分类的组件清单
	expect(texts).toContain("Fumadocs");
	expect(texts).toContain("Primitive");
	expect(texts).toContain("Search");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	expect(texts).toContain("原语");
	expect(texts).toContain("View");
	expect(texts).toContain("WebView");
	// 换了分类才有的条目不在首屏
	expect(texts).not.toContain("Button");
	expect(texts).not.toContain("PallySFSymbol");

	// 组件页：描述、来源导语、用法示例
	expect(texts).toContain("布局容器，一切界面的基石：flex 排版、样式、手势都落在它身上。");
	expect(texts).toContain("层 1 原语，来自 nsh——只负责布局与绘制，不带交互行为与外观主题。");
	expect(texts.some((line) => line.includes('import { View } from "nsh"'))).toBe(true);
	expect(texts).toContain("Copy Markdown");
	expect(texts).toContain("How is this guide?");
	expect(texts).toContain("Last updated on 2026/10/25");
	expect(texts).toContain("Previous Page");
	expect(texts).toContain("Next Page");

	// 目录：组件页没有章节 → No Headings
	expect(texts).toContain("On this page");
	expect(texts).toContain("No Headings");
});

test("分类选择器换档：侧栏与页面切到对应分类", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("组件分类");
	await app.press("Base");
	const texts = app.texts();
	// 侧栏换成基础组件清单，页面跳到该分类首个组件（Button）
	expect(texts).toContain("基础组件");
	expect(texts).toContain("Button");
	expect(texts).toContain("SafeAreaView");
	expect(texts.some((line) => line.includes("层 2 基础组件，来自 nsh/base"))).toBe(true);
	expect(texts.some((line) => line.includes("onPress / hover / active / selected"))).toBe(true);
	// 原语的条目不再出现
	expect(texts).not.toContain("原语");
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("Search >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条；点条目打开（侧栏与面板各有一份「Text」字样，取第二处）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("Text >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("行数截断"))).toBe(true);
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("Scroll");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("contentStyle 决定内容区的布局"))).toBe(true);
});

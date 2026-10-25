// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = Fumadocs 的 Manual Installation 页（宽窗才有右栏）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：品牌、框架选择器、搜索键帽
	expect(texts).toContain("Fumadocs");
	expect(texts).toContain("Framework");
	expect(texts).toContain("Search");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");

	// 侧栏分组与展开的子项（截图里 Manual Installation / AsyncAPI 是展开的）
	expect(texts).toContain("Introduction");
	expect(texts).toContain("Manual Installation");
	expect(texts).toContain("Astro");
	expect(texts).toContain("Integrations");
	expect(texts).toContain("createAsyncAPIPage()");

	// 正文
	expect(texts).toContain("Add Fumadocs to existing projects.");
	expect(texts).toContain("Copy Markdown");
	// 代码块按 shiki token 分段渲染：命令名与参数是两个文本节点
	expect(texts).toContain("npx ");
	expect(texts).toContain("@fumadocs/cli init");
	expect(texts).toContain("Setup Fumadocs on Astro with React islands.");
	expect(texts).toContain("How is this guide?");
	expect(texts).toContain("Last updated on 2026/10/22");
	expect(texts).toContain("Previous Page");
	expect(texts).toContain("Next Page");

	// 目录：这一页没有标题 → No Headings
	expect(texts).toContain("On this page");
	expect(texts).toContain("No Headings");
});

test("有标题的页面：目录列出各章节", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("What is Fumadocs");
	const texts = app.texts();

	// 这一页的目录来自 `docs` 快照的 `what-is-fumadocs`（7 个标题）
	expect(texts).toContain("On this page");
	expect(texts).toContain("Philosophy");
	expect(texts).toContain("Less Abstraction");
	expect(texts).toContain("When to use Fumadocs");
	expect(texts).not.toContain("No Headings");
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮（「Search」在树上出现两次：侧栏按钮 + 分组标题）
	await app.press("Search >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条；随后按回车打开高亮项（Quick Start）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("Quick Start >> nth=1");
	const after = app.texts();
	expect(after).toContain("Create a new Fumadocs app in seconds.");
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("Comparisons");
	const texts = app.texts();
	expect(texts).toContain("How Fumadocs compares to other documentation frameworks.");
});

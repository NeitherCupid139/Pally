// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = 桌面过滤的清单 + 首个桌面专属组件页（AlertDialog）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：平台过滤选择器（默认 桌面）、搜索键帽、当前档的组件清单
	expect(texts).toContain("桌面");
	expect(texts).toContain("Search");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	expect(texts).toContain("AlertDialog");
	// Native 分类档已整体移除（2026-10-25）：原生组件不再出现在任何一屏
	expect(texts).not.toContain("Native");
	expect(texts).not.toContain("PallyGlassSurface");
	expect(texts).not.toContain("PallySFSymbol");

	// 组件页：描述、来源导语
	expect(texts.some((line) => line.includes("确认对话框：Overlay 模态"))).toBe(true);
	expect(texts.some((line) => line.includes("Pally 组件套件：套件内组件用"))).toBe(true);
	// 活示例区：可交互的真渲染
	expect(texts).toContain("示例");
	expect(texts).toContain("复制");
});

test("平台过滤换档：移动 / 共通的清单与双形态组件的 桌面/移动 tab", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("移动");
	let texts = app.texts();
	// 移动档：只剩移动专属（LinkButton / BottomSheet…），桌面专属（Calendar）不在列
	expect(texts).toContain("LinkButton");
	expect(texts).toContain("BottomSheet");
	expect(texts).not.toContain("Calendar");
	// 移动专属组件页没有形态 tab
	await app.press("LinkButton");
	texts = app.texts();
	expect(texts.some((line) => line.includes("链接按钮：按钮形态的链接"))).toBe(true);
	expect(texts).not.toContain("桌面");

	// 共通档：双形态组件（Button）同列，页面右上角出 桌面/移动 tab
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("Button");
	texts = app.texts();
	expect(texts.some((line) => line.includes("七档变体"))).toBe(true);
	expect(texts).toContain("桌面");
	expect(texts).toContain("移动");
	await app.press("移动");
	const mobileTexts = app.texts();
	expect(mobileTexts.some((line) => line.includes("Pally 组件套件（移动）"))).toBe(true);
	expect(mobileTexts.some((line) => line.includes("七档变体"))).toBe(true);
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("Search >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条（当前平台档）；点条目打开（侧栏与面板各有一份同名条目，取第二处）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("ButtonGroup >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("按钮组：attached"))).toBe(true);
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("Calendar");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("日历：252 宽月网格"))).toBe(true);
});

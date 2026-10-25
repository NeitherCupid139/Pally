// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = Native 分类的 PallyGlassSurface 组件页", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：分类选择器（默认 Native）、搜索键帽、当前分类的组件清单
	expect(texts).toContain("Native");
	expect(texts).toContain("Search");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	expect(texts).toContain("平台原生");
	expect(texts).toContain("PallyGlassSurface");
	expect(texts).toContain("PallySFSymbol");
	// 已移除的两档（Primitive / Base）不再出现在任何一屏
	expect(texts).not.toContain("Primitive");
	expect(texts).not.toContain("原语");
	expect(texts).not.toContain("基础组件");

	// 组件页：描述、来源导语、用法示例
	expect(texts).toContain("玻璃材质底：macOS NSGlassEffectView（26+）/ iOS UIVisualEffectView。");
	expect(texts).toContain(
		"平台宿主注册的原生控件——模块经探针 PallyComponentsCapability 探测，宿主可用时走原生，否则回退 TSX 近似。",
	);
	expect(texts.some((line) => line.includes('import { GlassSurface } from "shared/components"'))).toBe(true);
	// 活示例区：可交互的真渲染（玻璃材质底 + 说明文字）
	expect(texts).toContain("示例");
	expect(texts).toContain("玻璃材质铺在这一层的背后");
	expect(texts).toContain("复制");
});

test("分类选择器换档：Kit 合并清单 + 双形态组件的 桌面/移动 tab", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("组件分类");
	await app.press("Kit");
	const texts = app.texts();
	// 合并清单：双形态（Button）、桌面专属（ToggleButton）、移动专属（LinkButton）同列
	expect(texts).toContain("Buttons");
	expect(texts).toContain("ToggleButton");
	expect(texts).toContain("LinkButton");
	expect(texts.some((line) => line.includes("七档变体"))).toBe(true);
	// Button 双形态：右上角出 tab；切到移动后导语换（移动）档，描述仍是同一颗组件
	expect(texts).toContain("桌面");
	expect(texts).toContain("移动");
	await app.press("移动");
	const mobileTexts = app.texts();
	expect(mobileTexts.some((line) => line.includes("Pally 组件套件（移动）"))).toBe(true);
	expect(mobileTexts.some((line) => line.includes("七档变体"))).toBe(true);

	// 桌面专属组件（Calendar）没有形态 tab
	await app.press("Calendar");
	const desktopTexts = app.texts();
	expect(desktopTexts.some((line) => line.includes("日历：252 宽月网格"))).toBe(true);
	expect(desktopTexts).not.toContain("桌面");
	expect(desktopTexts).not.toContain("移动");
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("Search >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条；点条目打开（侧栏与面板各有一份「PallySFSymbol」字样，取第二处）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("PallySFSymbol >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("SF Symbol 图标"))).toBe(true);
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("PallySidebar");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("NSVisualEffectView 的 sidebar 档"))).toBe(true);
});

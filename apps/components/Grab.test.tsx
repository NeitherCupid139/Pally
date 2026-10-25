// Grab 的行为验证。
//
// grab 的全部行为门在 `__nsh_hot` 上（见 `shared/grab/grab.tsx`）：只有
// **开发 bundle** 里存在这个全局。headless 引擎不注入它，于是 grab 在默认
// `nsh test` 下是关闭的——那是它的能力门在起作用，不是缺陷。所以本文件在
// 没有 `__nsh_hot` 时直接跳过，要跑就带开发宿主：
//
//     nsh test . --filter "Grab" --target macos
//
// 交互与 react-grab 相同：悬停即高亮（无模式、无点击）、⌘C 复制。
// 验证的是「悬停出徽标、⌘C 出已复制、点击不被拦截」，不验证颜色与像素
// （仓库约定不做视觉验证）。

import { expect, open, test } from "nsh/test";

const isDevBundle =
	typeof (globalThis as Record<string, unknown>).__nsh_hot !== "undefined";

test("Grab：悬停即高亮、⌘C 直接复制、点击照常", async () => {
	if (!isDevBundle) return; // 生产/headless：grab 故意不启用

	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });

	// 未悬停：没有任何抓取提示
	expect(app.texts().some((line) => line.includes("⌘C 复制"))).toBe(false);

	// 悬停侧栏条目 → 命中最深一层（NavRow），徽标出现
	await app.hover("Comparisons");
	expect(app.texts().some((line) => line.includes("⌘C 复制"))).toBe(true);

	// ⌘C 复制：提示变成「已复制 …」
	await app.keyboard.press("mod+c");
	expect(app.texts().some((line) => line.includes("已复制"))).toBe(true);

	// 悬停换一个块：徽标跟着换目标（按钮的最深层是 UIButton）
	await app.hover("Copy Markdown");
	expect(app.texts().some((line) => line.includes("UIButton · ⌘C 复制"))).toBe(true);

	// 点击不被 grab 拦截：导航照常
	await app.press("Manual Installation");
	expect(app.texts()).toContain("Add Fumadocs to existing projects.");
});

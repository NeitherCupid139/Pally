// Grab 的行为验证。
//
// grab 的全部行为门在 `__nsh_hot` 上（见 `shared/grab/grab.tsx`）：只有
// **开发 bundle** 里存在这个全局。headless 引擎不注入它，于是 grab 在默认
// `nsh test` 下是关闭的——那是它的能力门在起作用，不是缺陷。所以本文件在
// 没有 `__nsh_hot` 时直接跳过，要跑就带开发宿主：
//
//     nsh test . --filter "Grab" --target macos
//
// 验证的是「抓得到、退得出」，不验证颜色与像素（仓库约定不做视觉验证）。

import { expect, open, test } from "nsh/test";

const isDevBundle =
	typeof (globalThis as Record<string, unknown>).__nsh_hot !== "undefined";

test("Grab：⌘G 进入选取、点元素高亮、Esc 退出", async () => {
	if (!isDevBundle) return; // 生产/headless：grab 故意不启用

	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });

	// 进入前：没有任何抓取提示
	expect(app.texts().some((line) => line.includes("Esc 退出"))).toBe(false);

	await app.keyboard.press("mod+g");
	// 点一个可抓的块（侧栏条目在 Sidebar 里，命中的是它自身或更深的一层）
	await app.press("Comparisons");
	expect(app.texts().some((line) => line.includes("Esc 退出"))).toBe(true);

	// ⌘C 复制：提示变成「已复制 …」
	await app.keyboard.press("mod+c");
	expect(app.texts().some((line) => line.includes("已复制"))).toBe(true);

	// Esc 退出后覆盖层与提示都消失，界面照常可用
	await app.keyboard.press("escape");
	expect(app.texts().some((line) => line.includes("Esc 退出"))).toBe(false);
	await app.press("Manual Installation");
	expect(app.texts()).toContain("Add Fumadocs to existing projects.");
});

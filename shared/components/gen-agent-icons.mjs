#!/usr/bin/env node
// AI 品牌图标数据生成器 —— 把 LobeHub 的静态 SVG 折成 `src/icons-agents.ts`。
//
// 为什么不在运行时用 `@lobehub/icons`：它是 React 组件库，而 NSH 没有 DOM /
// SVG 元素，AGENTS.md 铁律 3 / 7 也禁止把 React 或第二个 JS 运行时带进模块。
// 所以只把 MIT 授权的 SVG path 数据在构建期摘出来，运行时仍由 `Path2D` 画。
//
// 用法：node gen-agent-icons.mjs
// 数据来源：@lobehub/icons-static-svg（MIT, https://lobehub.com/icons）

import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 钉住的静态 SVG 版本（升级只改这里，然后重跑本脚本）。 */
const VERSION = "1.102.0";
const BASE = `https://unpkg.com/@lobehub/icons-static-svg@${VERSION}/icons`;

/** 只收「智能体 / 模型厂商」这一组；MagneticSelect 当前用前十九个。 */
const IDS = [
	"claudecode",
	"codex",
	"opencode",
	"geminicli",
	"cursor",
	"copilot",
	"windsurf",
	"cline",
	"roocode",
	"v0",
	"lovable",
	"manus",
	"replit",
	"devin",
	"qwen",
	"claude",
	"openai",
	"anthropic",
	"deepseek",
	"moonshot",
	"zhipu",
	"xai",
	"mistral",
	"perplexity",
];

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "src/icons-agents.ts");

const clean = (s) =>
	s
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");

const entries = [];
for (const id of IDS) {
	const res = await fetch(`${BASE}/${id}.svg`);
	if (!res.ok) {
		console.warn(`skip ${id}: HTTP ${res.status}`);
		continue;
	}
	const svg = await res.text();
	const title = clean((svg.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? id).trim());
	const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*>/g)].map((m) => clean(m[1]));
	if (paths.length === 0) {
		console.warn(`skip ${id}: no <path d>`);
		continue;
	}
	// 目前这批图标都是 24 视框、纯 path；出现别的图形就停下来，别静默丢形状。
	if (/<(circle|rect|ellipse|polygon|polyline)\b/.test(svg)) {
		throw new Error(`${id}: 含 path 之外的图形，需要先扩转换器`);
	}
	entries.push({ id, title, paths });
}

const body = entries
	.map(
		({ id, title, paths }) =>
			`\t${id}: {\n\t\ttitle: ${JSON.stringify(title)},\n\t\tpaths: [\n` +
			paths.map((d) => `\t\t\t${JSON.stringify(d)},`).join("\n") +
			`\n\t\t],\n\t},`,
	)
	.join("\n");

const file = `// AI 品牌图标数据 —— 生成物，别手改（${new Date().toISOString().slice(0, 10)}）。
//
// 来源：@lobehub/icons-static-svg@${VERSION}（MIT，https://lobehub.com/icons）。
// NSH 没有 SVG 元素；这里只存 24 视框的 path 数据，运行时由 \`AgentIcon\` 用
// Path2D + evenodd 填充。新增图标：改 gen-agent-icons.mjs 的 IDS 后重跑。
export const AGENT_ICONS = {
${body}
} as const;

export type AgentIconName = keyof typeof AGENT_ICONS;
`;

await writeFile(out, file, "utf8");
console.log(`wrote ${entries.length} icons → ${out}`);
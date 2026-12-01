#!/usr/bin/env node
// 图标数据生成器 —— 把 lucide 的全部字形转成 `src/icons-data.ts`。
//
// 为什么要有这一步：NSH 没有 SVG 元素，也不允许第二个 JS 运行时 / 引入图标库
// 依赖（AGENTS.md 铁律 7）。所以图标只能是**数据**（SVG path 字符串）+ 宿主的
// `Path2D` 解析，数据必须在构建期生成，运行时零依赖。
//
// 用法（默认联网取 unpkg 上钉住的那一版，也可喂本地文件）：
//   node gen-icons.mjs                                  # 取 LUCIDE_VERSION
//   node gen-icons.mjs --src /tmp/icon-nodes.json       # 离线
//   node gen-icons.mjs --out src/icons-data.ts
//   node gen-icons.mjs --used                           # 另外摘一份「真的用到的」
//
// `--used`：扫两个 app 与 Kit 的源码里出现过的图标名，从全量里摘出 `icons-used.ts`
// （`Icons` 组件吃的就是这份，主 app 因此不用驮全量表；全量表只有画廊的
// Icons 页需要）。扫到的名字少一个 → 类型检查会报（`IconsName` 就是它的键）。
//
// 转换规则：lucide 的 icon-nodes 只有七种图形（path / circle / rect / line /
// ellipse / polyline / polygon），这里全部折成 SVG `d`，同一图标的多段用 `|`
// 连接；带 `fill` 的子图形前置 `*`（描边 + 填充同色）。这样宿主只需
// `new Path2D(d)`，不用再处理五种图形的分支（历史 bug：只画 path，circle /
// rect / line 全丢）。

import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 钉住的 lucide-static 版本（升级只改这里，然后重跑本脚本）。 */
const LUCIDE_VERSION = "1.62.0";
const SRC_URL = `https://unpkg.com/lucide-static@${LUCIDE_VERSION}/icon-nodes.json`;

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const argOf = (flag) => {
	const i = args.indexOf(flag);
	return i === -1 ? undefined : args[i + 1];
};

/** 数字统一成最短写法（`24.0` → `24`，`-0` → `0`），省体积也省解析。 */
const n = (v) => {
	const x = Number(v);
	if (!Number.isFinite(x)) throw new Error(`bad number: ${v}`);
	const r = Math.round(x * 1000) / 1000;
	return String(r === 0 ? 0 : r);
};

function circleToD({ cx, cy, r }) {
	const x = Number(cx), y = Number(cy), r2 = Number(r);
	return (
		`M${n(x - r2)} ${n(y)}A${n(r2)} ${n(r2)} 0 1 0 ${n(x + r2)} ${n(y)}` +
		`A${n(r2)} ${n(r2)} 0 1 0 ${n(x - r2)} ${n(y)}Z`
	);
}

function ellipseToD({ cx, cy, rx, ry }) {
	const x = Number(cx), y = Number(cy), a = Number(rx), b = Number(ry);
	return (
		`M${n(x - a)} ${n(y)}A${n(a)} ${n(b)} 0 1 0 ${n(x + a)} ${n(y)}` +
		`A${n(a)} ${n(b)} 0 1 0 ${n(x - a)} ${n(y)}Z`
	);
}

/** 矩形（含圆角）：lucide 的 `rx` / `ry` 只给一个时另一个同值。 */
function rectToD({ x, y, width, height, rx, ry }) {
	const X = Number(x), Y = Number(y), W = Number(width), H = Number(height);
	const RX = Number(rx ?? ry ?? 0), RY = Number(ry ?? rx ?? 0);
	if (RX === 0 && RY === 0) return `M${X} ${Y}H${X + W}V${Y + H}H${X}Z`;
	return (
		`M${X + RX} ${Y}H${X + W - RX}A${RX} ${RY} 0 0 1 ${X + W} ${Y + RY}` +
		`V${Y + H - RY}A${RX} ${RY} 0 0 1 ${X + W - RX} ${Y + H}` +
		`H${X + RX}A${RX} ${RY} 0 0 1 ${X} ${Y + H - RY}` +
		`V${Y + RY}A${RX} ${RY} 0 0 1 ${X + RX} ${Y}Z`
	);
}

/** `points="x,y x,y …"` → 折线（polygon 多一个闭合）。 */
function pointsToD(points, close) {
	const nums = String(points)
		.trim()
		.split(/[\s,]+/)
		.map(Number);
	if (nums.length < 4 || nums.length % 2) throw new Error(`bad points: ${points}`);
	let d = `M${n(nums[0])} ${n(nums[1])}`;
	for (let i = 2; i < nums.length; i += 2) d += `L${n(nums[i])} ${n(nums[i + 1])}`;
	return close ? `${d}Z` : d;
}

function lineToD({ x1, y1, x2, y2 }) {
	return `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`;
}

/** 一个 lucide 子元素 → `{ d, filled }`。 */
function nodeToPart([tag, a]) {
	switch (tag) {
		case "path":
			return { d: a.d, filled: a.fill !== undefined && a.fill !== "none" };
		case "circle":
			return { d: circleToD(a), filled: a.fill !== undefined && a.fill !== "none" };
		case "ellipse":
			return { d: ellipseToD(a), filled: a.fill !== undefined && a.fill !== "none" };
		case "rect":
			return { d: rectToD(a), filled: a.fill !== undefined && a.fill !== "none" };
		case "line":
			return { d: lineToD(a), filled: false };
		case "polyline":
			return { d: pointsToD(a.points, false), filled: false };
		case "polygon":
			return { d: pointsToD(a.points, true), filled: false };
		default:
			throw new Error(`unknown shape: ${tag}`);
	}
}

/** 整个图标 → 一行字符串：子图形按 `|` 分隔，实心子图形前置 `*`。 */
function iconToValue(nodes) {
	return nodes
		.map(nodeToPart)
		.map(({ d, filled }) => (filled ? `*${d}` : d))
		.join("|");
}

const root = resolve(here, "../..");
const src = argOf("--src");
const out = resolve(here, argOf("--out") ?? "src/icons-data.ts");
const usedFlag = args.includes("--used");
const usedDirs = (argOf("--used") ?? "shared/ui/src,apps/gallery/src,shared/components/src")
	.split(",")
	.map((d) => resolve(root, d.trim()));
const usedOut = resolve(here, argOf("--used-out") ?? "src/icons-used.ts");

const raw = src
	? await readFile(resolve(src), "utf8")
	: await (await fetch(SRC_URL)).text();
const nodes = JSON.parse(raw);

const entries = Object.keys(nodes)
	.sort()
	.map((name) => [name, iconToValue(nodes[name])]);

// 自检：名字与 d 都必须是干净的（生成物直接进 bundle，别把奇怪的转义带进去）。
const bad = entries.filter(
	([name, d]) => !/^[a-z0-9-]+$/.test(name) || !/^[\sa-zA-Z0-9.,*|+-]*$/.test(d),
);
if (bad.length) throw new Error(`dirty entries: ${bad.slice(0, 5).map(([k]) => k).join(", ")}`);

const body = entries.map(([name, d]) => `\t"${name}": "${d}",`).join("\n");

const file = `// 图标数据 —— **生成物，不要手改**。
//
// 由 \`shared/components/gen-icons.mjs\` 把 \`icon-nodes.json\` 折成 SVG path。
// 重跑：\`node shared/components/gen-icons.mjs\`。
//
// 编码：\`名字 → "d1|d2|…"\`，24×24 视框；子图形按 \`|\` 分隔，前置 \`*\` 的
// 子图形要**描边 + 填充**同色（lucide 里带 fill 的点、箭头等），其余只描边。
// 颜色 / 粗细 / 缩放由 \`Icons.tsx\` 给。

export const ICONS = {
${body}
} satisfies Record<string, string>;

/** 全部可用的图标名（lucide 原名，kebab）。 */
export type IconName = keyof typeof ICONS;
`;

await writeFile(out, file, "utf8");
console.log(`lucide ${LUCIDE_VERSION}: ${entries.length} icons → ${out}`);

if (usedFlag) {
	/** 递归列出目录下的 ts / tsx（跳过依赖、构建产物、工具状态）。 */
	async function sources(dir) {
		const out = [];
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const path = resolve(dir, entry.name);
			if (entry.isDirectory()) {
				if ([".nsh", ".mimosa", "node_modules", "target"].includes(entry.name)) continue;
				out.push(...(await sources(path)));
			} else if (/\.(ts|tsx)$/.test(entry.name) && path !== usedOut) {
				// 生成物本身（全量表）别扫：里面的键会以字符串形式命中所有图标名。
				if (entry.name === "icons-data.ts") continue;
				out.push(path);
			}
		}
		return out;
	}

	const all = new Map(entries);
	const used = new Set();
	for (const dir of usedDirs) {
		for (const path of await sources(dir)) {
			const code = await readFile(path, "utf8");
			for (const match of code.matchAll(/["']([a-z][a-z0-9-]{0,40})["']/g)) {
				if (all.has(match[1])) used.add(match[1]);
			}
		}
	}
	if (used.size === 0) throw new Error(`--used: 一个图标名都没扫到（${usedDirs.join(", ")}）`);

	const usedBody = [...used]
		.sort()
		.map((name) => `\t"${name}": "${all.get(name)}",`)
		.join("\n");

	const usedFile = `// 图标子集 —— **生成物，不要手改**。
//
// \`gen-icons.mjs --used\` 扫 \`shared/ui/src\`、\`apps/gallery/src\` 与 \`shared/components/src\` 里出现过的
// 图标名，从 lucide ${LUCIDE_VERSION} 全量表里摘出这一份（${used.size} 个）。
// \`Icons\` 组件吃它；全量表（1908 个）只有画廊的 Icons 页按需自己取
// （\`icons-data.ts\`）。
//
// 新用一个图标 → 直接写名字然后重跑（扫不到会编译报错，因为 \`IconsName\` 就是
// 这里的键）：\`node shared/components/gen-icons.mjs --used\`。

export const USED = {
${usedBody}
} satisfies Record<string, string>;

/** \`Icons\` 认的名字。 */
export type UsedName = keyof typeof USED;
`;
	await writeFile(usedOut, usedFile, "utf8");
	console.log(`used icons: ${used.size} → ${usedOut}`);
}
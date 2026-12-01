// AI 品牌图标 —— LobeHub 的 24 视框 path 数据 + NSH Canvas/Path2D 渲染。
//
// 为什么不引 `@lobehub/icons`：它是 React 组件库，而本仓库没有 React/DOM，
// NSH 也没有 SVG 元素（AGENTS.md 铁律 3 / 7）。数据在构建期由
// `gen-agent-icons.mjs` 摘成 `icons-agents.ts`，运行时零依赖。
//
// 这批品牌标是多 path、`fill-rule="evenodd"` 的实心图形：逐 path 用 evenodd
// 填充（不是描边），颜色由调用方给，随选中态可换。

import {
	Canvas,
	Path2D,
	type CanvasRenderingContext2D,
	type ViewStyle,
} from "nsgo";
import { AGENT_ICONS, type AgentIconName } from "./icons-agents";

export interface AgentIconProps {
	name: AgentIconName;
	/** 边长（正方形），默认 24。 */
	size?: number;
	/** 填充色，默认 `#141414`。 */
	color?: string;
	style?: ViewStyle;
}

const CACHE = new Map<string, Path2D>();

function pathOf(d: string): Path2D {
	let path = CACHE.get(d);
	if (!path) {
		path = new Path2D(d);
		CACHE.set(d, path);
	}
	return path;
}

function paint(ctx: CanvasRenderingContext2D, paths: readonly string[], color: string) {
	ctx.fillStyle = color;
	for (let i = 0; i < paths.length; i++) {
		ctx.fill(pathOf(paths[i]), "evenodd");
	}
}

/** 一个 AI 品牌标：`name` 只认 `icons-agents.ts` 的键（拼错在 `nsh check` 报）。 */
export function AgentIcon(props: AgentIconProps) {
	const size = () => props.size ?? 24;
	const color = () => props.color ?? "#141414";
	const icon = () => AGENT_ICONS[props.name];

	return (
		<Canvas
			style={{ width: size(), height: size(), ...props.style }}
			draw={(ctx) => {
				ctx.save();
				ctx.scale(size() / 24, size() / 24);
				paint(ctx, icon()?.paths ?? [], color());
				ctx.restore();
			}}
		/>
	);
}

export { AGENT_ICONS, type AgentIconName };
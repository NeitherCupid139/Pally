// Icons —— 全量 lucide 图标（1908 个）+ 少量实心品牌标。
//
// 两条渲染路，二选一：
//   1. 宿主真注册了原生 `PallySFSymbol`（Pally 宿主：macOS / iOS）且该图标在
//      `SF_SYMBOL` 白名单里 → 走系统符号（跟着系统的光学尺寸走）；
//   2. 其余一律 `<Canvas>` + `Path2D` 画 lucide 的 SVG path（`icons-data.ts`）。
// 分流键是**宿主探针**（`hasNative("PallySFSymbol")`），不是 `platform.os`：
// `nsh run` 的开发宿主在 macOS 上也不注册原生组件，按平台分流图标会全空白
// （2026-10-25 修正）。两条路的尺寸 / 颜色由调用方给同一组值，换宿主不跳版。
//
// 数据是生成物（`shared/components/gen-icons.mjs` → `icons-data.ts`），运行时
// 零依赖：NSH 没有 SVG 元素，也不允许第二个 JS 运行时 / 图标库依赖。
//
// 历史 bug 备忘：`for (const s of GLYPHS[name])` 在名字不认识时会抛
// "cannot read property 'Symbol.iterator' of undefined"；现在名字是
// `IconName` 联合类型（拼错编译期就报），运行时再兜一层空表。

import { Canvas, Path2D, type CanvasRenderingContext2D, type ViewStyle } from "nsh";
import { nativeComponent } from "nsh";
import { hasNative } from "./native";
import { ICONS, type IconName } from "./icons-data";
import { BRAND } from "./icons-brand";
import { SF_SYMBOL } from "./sf-symbols";

/** 宿主原生 SF Symbol（`apps/desktop/src/chrome.rs` / `apps/mobile/Pally/PallyGlassComponents.swift`）。 */
const SFSymbol = nativeComponent<
	{ name: string; color: string; pointSize: number; weight: string },
	{}
>("PallySFSymbol", { props: ["name", "color", "pointSize", "weight"] });

/** 需要**填充**（不描边）的字形：收藏星、媒体控件、省略号。lucide 原版是描边，
 *  Pally 的这套界面从第一版就画实心（2026-11 统一到全量表时保留观感）。 */
const SOLID = new Set<string>(["star", "play", "pause", "ellipsis"]);

export type IconsName = IconName | keyof typeof BRAND;

export interface IconsProps {
	/** lucide 原名（kebab，如 `chevron-down`）或品牌标名（`github`）。 */
	name: IconsName;
	/** 边长（正方形），默认 18。 */
	size?: number;
	/** 前景色，默认 `#141414`。 */
	color?: string;
	/** 线宽（24 视框单位），默认 1.75。 */
	weight?: number;
	/** 线宽的旧名（产品侧沿用），`weight` 优先。 */
	strokeWidth?: number;
	/** 苹果平台的符号粗细；默认 `regular`。 */
	symbolWeight?: "regular" | "medium" | "semibold" | "bold";
	style?: ViewStyle;
}

/**
 * 画一个 lucide 图标。
 * 子图形按 `|` 分隔；前置 `*` 的子图形是 lucide 里带 `fill` 的那类（点、箭头），
 * 照 lucide 自己的渲染方式「描边 + 填充」同色。
 */
function paint(
	ctx: CanvasRenderingContext2D,
	d: string,
	color: string,
	lineWidth: number,
	solid: boolean,
) {
	for (const part of d.split("|")) {
		const filled = solid || part.startsWith("*");
		const path = new Path2D(filled ? part.replace(/^\*/, "") : part);
		if (filled) {
			ctx.fillStyle = color;
			ctx.fill(path);
		}
		if (!solid) {
			ctx.lineWidth = lineWidth;
			ctx.strokeStyle = color;
			ctx.stroke(path);
		}
	}
}

export function Icons(props: IconsProps) {
	const size = () => props.size ?? 18;
	const color = () => props.color ?? "#141414";
	const weight = () => props.weight ?? props.strokeWidth ?? 1.75;
	const brand = () => (BRAND as Record<string, string>)[props.name];
	/** SF Symbol 名：品牌标没有（照画路径），lucide 只认白名单里的。 */
	const symbol = () => (brand() ? undefined : (SF_SYMBOL as Record<string, string | undefined>)[props.name]);

	const canvas = (
		<Canvas
			style={{ width: size(), height: size(), ...props.style }}
			draw={(ctx) => {
				ctx.save();
				ctx.scale(size() / 24, size() / 24);
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				const mark = brand();
				if (mark) {
					// 品牌标：`fill=currentColor` 的实心图形，不描边。
					ctx.fillStyle = color();
					ctx.fill(new Path2D(mark));
				} else {
					// 名字不认识（老数据 / 宿主传来的动态名）就不画，绝不让 undefined 进循环。
					const d = ICONS[props.name as IconName];
					if (d) paint(ctx, d, color(), weight(), SOLID.has(props.name as string));
				}
				ctx.restore();
			}}
		/>
	);

	return (
		<If when={!!symbol() && hasNative("PallySFSymbol")} else={canvas}>
			<SFSymbol
				name={symbol() ?? ""}
				color={color()}
				pointSize={size()}
				weight={props.symbolWeight ?? "regular"}
				style={{ width: size(), height: size(), ...props.style }}
			/>
		</If>
	);
}
// Icon —— 线性图标，苹果平台走 SF Symbols，其余平台走 lucide 路径。
//
// 平台分流（人工指示 2026-10-24）：
//   macOS / iOS → 宿主原生组件 `PallySFSymbol`（`NSImage(systemSymbolName:)` /
//                 `UIImage(systemName:)`）：字形、光学尺寸、粗细都是系统的；
//   其它平台    → `<Canvas>` + `Path2D`，几何取自 lucide（`lucide.ts`）。
//
// 两条路的**尺寸与颜色由调用方给同一组值**，所以换平台时布局不跳。

import { Canvas, Path2D, type CanvasRenderingContext2D } from "nsh/canvas";
import { View } from "nsh";
import { platform } from "nsh/device";
import { nativeComponent } from "nsh/native";
import { FILLED, GLYPHS, SF_SYMBOL, type Shape } from "./lucide";

/** 宿主原生 SF Symbol（`apps/desktop/src/chrome.rs` / `apps/mobile/Pally/PallyGlassComponents.swift`）。 */
const SFSymbol = nativeComponent<
	{ name: string; color: string; pointSize: number; weight: string },
	{}
>("PallySFSymbol", { props: ["name", "color", "pointSize", "weight"] });

const isApple = () => platform.os === "macos" || platform.os === "ios";

/** 主题前景色（`--color-fd-foreground`）：`Icon` 默认用它，宿主按十六进制解析。 */
const TOKEN_INK = "#0a0a0a";

export interface IconProps {
	/** lucide 名（`chevron-down`）。苹果平台按 `SF_SYMBOL` 换成符号名。 */
	name: string;
	size?: number;
	/** 线宽（lucide 的 `stroke-width`），默认 2。 */
	weight?: number;
	color?: string;
	/** 苹果平台的符号粗细；默认 `regular`。 */
	symbolWeight?: "regular" | "medium" | "semibold" | "bold";
	style?: import("nsh").ViewStyle;
}

function trace(ctx: CanvasRenderingContext2D, shapes: Shape[]) {
	// lucide 的每条 path 都是「起笔 → 线段/曲线」；直线段用 moveTo/lineTo，
	// 曲线交给 `new Path2D(d)` 让平台自己解析（nsh 的 Path2D 吃 SVG path 数据）。
	for (const shape of shapes) {
		if (shape.k === "path") {
			// 只含 M/L/H/V 的路径自己画，含曲线的交给平台解析。
			if (/[cCsSqQtTaA]/.test(shape.d)) {
				ctx.stroke(new Path2D(shape.d));
			} else {
				const path = new Path2D();
				path.addPath(new Path2D(shape.d));
				ctx.stroke(path);
			}
		}
	}
}

export function Icon(props: IconProps) {
	const size = () => props.size ?? 16;
	/** SF Symbol 的 `color` 只接受十六进制（宿主按 `#rrggbb` 解析），所以默认给前景色。 */
	const color = () => props.color ?? TOKEN_INK;
	/** 实心品牌标（GitHub）：没有 SF Symbol，两个平台都画路径。 */
	const filled = FILLED[props.name];
	// 实心品牌标没有 SF Symbol：苹果平台也照画路径，保证是同一个标。
	const symbol = filled ? undefined : SF_SYMBOL[props.name];

	const lucide = (
		<Canvas
			style={{ width: size(), height: size(), ...props.style }}
			draw={(ctx) => {
				const k = size() / 24;
				ctx.save();
				ctx.scale(k, k);
				if (filled) {
					// 品牌标（GitHub）：`fill=currentColor` 的实心图形，不描边。
					ctx.fillStyle = color();
					ctx.fill(new Path2D(filled));
				} else {
					ctx.lineWidth = (props.weight ?? 2) / k;
					ctx.lineCap = "round";
					ctx.lineJoin = "round";
					ctx.strokeStyle = color();
					trace(ctx, GLYPHS[props.name] ?? []);
				}
				ctx.restore();
			}}
		/>
	);

	return (
		<If
			when={isApple() && !!symbol}
			else={
				isApple() ? (
					<Canvas
						style={{ width: size(), height: size(), ...props.style }}
						draw={(ctx) => {
							ctx.save();
							ctx.strokeStyle = color();
							ctx.lineWidth = 1.6;
							ctx.beginPath();
							ctx.arc(size() / 2, size() / 2, size() / 2 - 1, 0, Math.PI * 2);
							ctx.stroke();
							ctx.restore();
						}}
					/>
				) : (
					lucide
				)
			}
		>
			<SFSymbol
				name={symbol ?? ""}
				color={color()}
				pointSize={size()}
				weight={props.symbolWeight ?? "regular"}
				style={{ width: size(), height: size(), ...props.style }}
			/>
		</If>
	);
}

/**
 * 页头的 lucide 标志（Fumadocs 用 lucide 的 `book` 造型做 favicon 之外的标识）；
 * 这里按截图画：圆形描边 + 主题色渐变的书页。纯 Canvas，跨平台一致。
 */
export function BrandMark(props: { size?: number }) {
	const size = () => props.size ?? 20;
	return (
		<Canvas
			style={{ width: size(), height: size() }}
			draw={(ctx) => {
				const r = size() / 2;
				const gradient = ctx.createLinearGradient(0, 0, size(), size());
				gradient.addColorStop(0.45, "#f5f5f5");
				gradient.addColorStop(1, "#171717");
				ctx.save();
				ctx.fillStyle = gradient;
				ctx.beginPath();
				ctx.arc(r, r, r - 0.5, 0, Math.PI * 2);
				ctx.fill();
				ctx.strokeStyle = "#171717";
				ctx.lineWidth = 1;
				ctx.stroke();
				ctx.restore();
			}}
		/>
	);
}

/** 侧栏底部的滚动条指示（假滚动条，与截图一致）。 */
export function ScrollRail(props: { height: number }) {
	return (
		<View
			style={{
				width: 6,
				height: props.height,
				borderRadius: 3,
				backgroundColor: "rgba(204,204,204,0.5)",
			}}
		/>
	);
}

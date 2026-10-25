// Icon —— 线性图标：宿主有原生 SF Symbol 组件就走系统字形，否则画 lucide 路径。
//
// 平台分流（2026-10-24 人工指示苹果平台用系统符号；2026-10-25 修正分流键）：
//   分流键是**宿主探针**（shared/components 的 `PallyComponentsCapability`，
//   `hasNative("PallySFSymbol")`），不是 `platform.os`——`nsh run` 开发宿主在
//   macOS 上也不注册原生组件，按平台分流图标会全空白。宿主真注册了
//   `PallySFSymbol`（Pally 宿主 ⌥⌘G 打开画廊）才走 SF Symbol；否则
//   （开发宿主 / Web / 老系统）一律 `<Canvas>` + `Path2D` 画 lucide（`lucide.ts`）。
//
// 两条路的**尺寸与颜色由调用方给同一组值**，所以换宿主时布局不跳。

import { Canvas, Path2D, type CanvasRenderingContext2D } from "nsh/canvas";
import { View } from "nsh";
import { nativeComponent } from "nsh/native";
import { hasNative } from "../../../shared/components/src/native";
import { FILLED, GLYPHS, SF_SYMBOL, type Shape } from "./lucide";

/** 宿主原生 SF Symbol（`apps/desktop/src/chrome.rs` / `apps/mobile/Pally/PallyGlassComponents.swift`）。 */
const SFSymbol = nativeComponent<
	{ name: string; color: string; pointSize: number; weight: string },
	{}
>("PallySFSymbol", { props: ["name", "color", "pointSize", "weight"] });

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
	// `path` 用 lucide 原文的 SVG `d`（`new Path2D(d)` 原生解析）；其余四种
	// 形状用 `Path2D` 的构建方法画（roundRect / arc / moveTo / lineTo——见
	// canvas.d.ts 的 CanvasPath），不拼字符串（2026-10-25 两轮修复：第一轮
	// 只画 path 一种，circle/rect/line 全丢；第二轮拼的 SVG 弧线字符串仍有
	// 解析风险，改为方法构建）。
	for (const shape of shapes) {
		if (shape.k === "path") {
			ctx.stroke(new Path2D(shape.d));
			continue;
		}
		const path = new Path2D();
		if (shape.k === "circle") {
			path.moveTo(shape.cx + shape.r, shape.cy);
			path.arc(shape.cx, shape.cy, shape.r, 0, Math.PI * 2);
		} else if (shape.k === "rect") {
			path.roundRect(shape.x, shape.y, shape.w, shape.h, shape.rx ?? 0);
		} else if (shape.k === "line") {
			path.moveTo(shape.x1, shape.y1);
			path.lineTo(shape.x2, shape.y2);
		} else {
			shape.points.forEach(([px, py], i) =>
				i === 0 ? path.moveTo(px, py) : path.lineTo(px, py),
			);
			if (shape.k === "polygon") path.closePath();
		}
		ctx.stroke(path);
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
					// 线宽按 24 视框的单位给（外层已 scale(k)，设备像素自动跟随）。
					ctx.lineWidth = props.weight ?? 2;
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
			when={!!symbol && hasNative("PallySFSymbol")}
			else={lucide}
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

// 套件 · 图表 —— MermaidDiagram。
//
// Mermaid 源码 → 图。常见图型（flowchart / sequenceDiagram / pie）由
// `kit-mermaid.ts` 解析成图模型，再用 `<Canvas>` + `Path2D` 在 NSH 里原生画出来
// —— 不依赖 WebView，桌面与 dev host / iOS 同一套。原生没覆盖的图型
// （classDiagram / gantt / stateDiagram …）仍交给宿主 `PallyDiagram`
// （ADR-0035：壳内 WKWebView + vendored Pele，覆盖 Mermaid 全语法）；
// 没有宿主时退回代码块 + 一行说明。
//
// 数据面（与 PallyMap 同构）：
// - 模块 → 宿主：单一 prop `state`（JSON：`code` / `dark` / `idPrefix`）；
// - 宿主 → 模块：`error` 事件（Pele 的报错文案），模块据此显示说明而非空白。

import {
	Canvas,
	Path2D,
	Text,
	View,
	nativeComponent,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsgo";
import { hasNative } from "../native";
import { space, text } from "./tokens";
import { T, TShadow } from "./kit";
import { SHADCN_CHART_COLORS } from "./kit-charts";
import {
	layoutMermaid,
	parseMermaidSource,
	type DiagramPalette,
	type DiagramPrim,
	type Measure,
	type MermaidModel,
} from "./kit-mermaid";

/** 宿主 WebView 图表（ADR-0035）：整份状态走单一 `state` prop，渲染失败回 `error`。 */
const PallyDiagramHost = nativeComponent<
	{ state: string },
	{ error: string }
>("PallyDiagram", { props: ["state"], events: ["error"] });

export interface MermaidDiagramProps {
	/** Mermaid 源码（flowchart / sequenceDiagram / …）；支持静态字符串或响应式访问器。 */
	code: string | (() => string);
	/** 容器高度（点）；图表等比缩放进容器。 */
	height?: number;
	/** 深色外观（宿主页面据此切主题变量）。 */
	dark?: boolean;
	/** 渲染失败时的回调（Pele 的报错文案）。 */
	onError?: (message: string) => void;
	/** 卡片标题；缺省「图表」，支持静态字符串或响应式访问器。 */
	title?: string | (() => string);
}

const resolveText = (value: string | (() => string) | undefined, fallback = ""): string =>
	typeof value === "function" ? value() : (value ?? fallback);

/** 宿主侧的状态载荷。 */
const hostState = (props: MermaidDiagramProps) =>
	JSON.stringify({
		code: resolveText(props.code),
		dark: props.dark === true,
		idPrefix: "pally",
	});

// ---------------------------------------------------------------------------
// 原生绘制（无宿主时的 Canvas 通路）
// ---------------------------------------------------------------------------

/** 画布字体：与套件正文同一套族名（`px` 会被 Canvas 变换等比缩放）。 */
function fontFor(size: number, weight: string): string {
	return `${weight} ${size}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif`;
}

function diagramPalette(): DiagramPalette {
	return {
		fg: T.foreground,
		muted: T.muted,
		border: T.border,
		surface: T.surface,
		surfaceAlt: T.surfaceSecondary,
		accent: T.accent,
		accentSoft: T.accentSoft,
		onAccent: T.accentFg,
		groupFill: T.hoverTint,
		groupBorder: T.border,
		series: SHADCN_CHART_COLORS,
	};
}

/** 执行一条绘制图元（图元由 `kit-mermaid.ts` 的布局产出）。 */
function paintPrim(ctx: CanvasRenderingContext2D, prim: DiagramPrim): void {
	switch (prim.k) {
		case "rect": {
			ctx.beginPath();
			if (prim.r > 0) ctx.roundRect(prim.x, prim.y, prim.w, prim.h, prim.r);
			else ctx.rect(prim.x, prim.y, prim.w, prim.h);
			if (prim.fill) {
				ctx.fillStyle = prim.fill;
				ctx.fill();
			}
			if (prim.stroke) {
				ctx.strokeStyle = prim.stroke;
				ctx.lineWidth = prim.lw ?? 1;
				ctx.setLineDash(prim.dash ?? []);
				ctx.stroke();
				ctx.setLineDash([]);
			}
			break;
		}
		case "ellipse": {
			ctx.beginPath();
			ctx.ellipse(prim.x, prim.y, prim.rx, prim.ry, 0, 0, Math.PI * 2);
			if (prim.fill) {
				ctx.fillStyle = prim.fill;
				ctx.fill();
			}
			if (prim.stroke) {
				ctx.strokeStyle = prim.stroke;
				ctx.lineWidth = prim.lw ?? 1;
				ctx.stroke();
			}
			break;
		}
		case "poly": {
			ctx.beginPath();
			prim.points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
			if (prim.closed !== false) ctx.closePath();
			if (prim.fill) {
				ctx.fillStyle = prim.fill;
				ctx.fill();
			}
			if (prim.stroke) {
				ctx.strokeStyle = prim.stroke;
				ctx.lineWidth = prim.lw ?? 1;
				ctx.stroke();
			}
			break;
		}
		case "path": {
			const path = new Path2D(prim.d);
			if (prim.fill) {
				ctx.fillStyle = prim.fill;
				ctx.fill(path);
			}
			if (prim.stroke) {
				ctx.strokeStyle = prim.stroke;
				ctx.lineWidth = prim.lw ?? 1;
				ctx.setLineDash(prim.dash ?? []);
				ctx.stroke(path);
				ctx.setLineDash([]);
			}
			break;
		}
		case "line": {
			ctx.beginPath();
			ctx.moveTo(prim.x1, prim.y1);
			ctx.lineTo(prim.x2, prim.y2);
			ctx.strokeStyle = prim.stroke;
			ctx.lineWidth = prim.lw ?? 1;
			ctx.setLineDash(prim.dash ?? []);
			ctx.stroke();
			ctx.setLineDash([]);
			break;
		}
		case "text": {
			ctx.font = fontFor(prim.size, prim.weight);
			ctx.textAlign = prim.align;
			ctx.textBaseline = "middle";
			ctx.fillStyle = prim.color;
			ctx.fillText(prim.text, prim.x, prim.y);
			break;
		}
		case "arrow": {
			const back = prim.angle + Math.PI;
			ctx.beginPath();
			ctx.moveTo(prim.x, prim.y);
			ctx.lineTo(prim.x + Math.cos(back - 0.4) * prim.size, prim.y + Math.sin(back - 0.4) * prim.size);
			ctx.lineTo(prim.x + Math.cos(back + 0.4) * prim.size, prim.y + Math.sin(back + 0.4) * prim.size);
			ctx.closePath();
			ctx.fillStyle = prim.color;
			ctx.fill();
			break;
		}
		case "slice": {
			ctx.beginPath();
			ctx.moveTo(prim.x, prim.y);
			ctx.arc(prim.x, prim.y, prim.r, prim.a0, prim.a1);
			ctx.closePath();
			ctx.fillStyle = prim.fill;
			ctx.fill();
			break;
		}
	}
}

/** 原生图表：布局按自然尺寸算，再等比缩放进画布（最多放大 1.6 倍）。 */
function NativeDiagram(props: { model: () => MermaidModel; height: number; title: () => string }) {
	const draw = (ctx: CanvasRenderingContext2D, size: CanvasSize) => {
		const measure: Measure = (value, fontSize, weight) => {
			ctx.font = fontFor(fontSize, weight);
			return ctx.measureText(value).width;
		};
		const layout = layoutMermaid(props.model(), measure, diagramPalette());
		ctx.clearRect(0, 0, size.width, size.height);
		if (!(layout.width > 0) || !(layout.height > 0)) return;
		// 上一次绘制可能留下虚线样式；每次重画前清掉。
		ctx.setLineDash([]);
		const inset = 16;
		const scale = Math.min(
			Math.max(0.2, (size.width - inset * 2) / layout.width),
			Math.max(0.2, (size.height - inset * 2) / layout.height),
			1.5,
		);
		ctx.save();
		ctx.translate(
			Math.max(inset, (size.width - layout.width * scale) / 2),
			Math.max(inset, (size.height - layout.height * scale) / 2),
		);
		ctx.scale(scale, scale);
		for (const prim of layout.prims) paintPrim(ctx, prim);
		ctx.restore();
	};
	return (
		<View
			style={{
				width: "100%",
				height: props.height,
				borderRadius: 14,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				overflow: "hidden",
				gap: 0,
			}}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingHorizontal: space.x4,
					paddingVertical: space.x2_5,
					borderBottomWidth: 1,
					borderBottomColor: T.surfaceSeparator,
				}}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
					{props.title()}
				</Text>
			</View>
			<Canvas style={{ flex: 1, width: "100%" }} draw={draw} />
		</View>
	);
}

/** 源码兜底：原生不认识的图类型（或解析失败）按代码块显示 + 一行说明。 */
function DiagramFallback(props: { code: () => string; height?: number; title: () => string }) {
	return (
		<View
			style={{
				width: "100%",
				height: props.height ?? 320,
				borderRadius: 14,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				overflow: "hidden",
				gap: 0,
			}}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingHorizontal: space.x4,
					paddingVertical: space.x2_5,
					borderBottomWidth: 1,
					borderBottomColor: T.surfaceSeparator,
				}}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
					{props.title()}
				</Text>
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>
					该图类型暂未原生绘制，以下为源码
				</Text>
			</View>
			<View style={{ flex: 1, padding: space.x3, minWidth: 0 }}>
				<Text
					style={{
						fontSize: 12,
						lineHeight: 18,
						fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
						color: T.muted,
					}}
				>
					{props.code()}
				</Text>
			</View>
		</View>
	);
}

export function MermaidDiagram(props: MermaidDiagramProps) {
	const height = props.height ?? 320;
	const code = () => resolveText(props.code);
	const title = () => resolveText(props.title, "图表");
	const model = () => parseMermaidSource(code());
	return (
		<View style={{ width: "100%", minWidth: 0 }}>
			<If
				when={model() !== null}
				else={
					<HostDiagram
						code={code}
						height={height}
						dark={props.dark}
						title={title}
						onError={props.onError}
					/>
				}
			>
				<NativeDiagram model={() => model()!} height={height} title={title} />
			</If>
		</View>
	);
}

/** 宿主图表（原生引擎没覆盖的图型）：`PallyDiagram`，没有宿主时源码兜底。 */
function HostDiagram(props: MermaidDiagramProps) {
	const height = props.height ?? 320;
	const code = () => resolveText(props.code);
	const title = () => resolveText(props.title, "图表");
	return (
		<If
			when={hasNative("PallyDiagram")}
			else={<DiagramFallback code={code} height={height} title={title} />}
		>
			<PallyDiagramHost
				state={hostState(props)}
				onError={(data: string) => {
					try {
						const parsed = JSON.parse(data) as { message?: string };
						props.onError?.(parsed.message ?? "图表渲染失败");
					} catch {
						props.onError?.("图表渲染失败");
					}
				}}
				style={{ width: "100%", height }}
			/>
		</If>
	);
}

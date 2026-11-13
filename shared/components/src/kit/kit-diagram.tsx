// 套件 · 图表 —— MermaidDiagram。
//
// Mermaid 源码 → SVG。渲染由宿主承担（ADR-0035，`PallyDiagram` 组件）：
// NSH 没有 SVG 渲染能力（只有 Canvas / Path2D），Mermaid 的完整语法也画不完，
// 宿主 WKWebView 里跑 vendored 的 Pele（obsidianmd/pele，MIT，同步渲染，
// 零运行时依赖），页面不拉远程脚本、不访问 loopback / 密钥。
//
// 宿主没注册（dev host / iOS / 老系统）时走 TSX 兜底：源码按代码块样式显示，
// 上方一行提示「宿主不支持图表渲染」。不猜、不装渲染。
//
// 数据面（与 PallyMap 同构）：
// - 模块 → 宿主：单一 prop `state`（JSON：`code` / `dark` / `idPrefix`）；
// - 宿主 → 模块：`error` 事件（Pele 的报错文案），模块据此显示说明而非空白。

import { Text, View, nativeComponent } from "nsh";
import { hasNative } from "../native";
import { space, text } from "./tokens";
import { T, TShadow } from "./kit";

/** 宿主 WebView 图表（ADR-0035）：整份状态走单一 `state` prop，渲染失败回 `error`。 */
const PallyDiagramHost = nativeComponent<
	{ state: string },
	{ error: string }
>("PallyDiagram", { props: ["state"], events: ["error"] });

export interface MermaidDiagramProps {
	/** Mermaid 源码（flowchart / sequenceDiagram / …）。 */
	code: string;
	/** 容器高度（点）；图表自适应宽度，超出容器高度时宿主页面内滚动。 */
	height?: number;
	/** 深色外观（宿主页面据此切主题变量）。 */
	dark?: boolean;
	/** 渲染失败时的回调（Pele 的报错文案）。 */
	onError?: (message: string) => void;
	/** 卡片标题；缺省「图表」。 */
	title?: string;
}

/** 宿主侧的状态载荷。 */
const hostState = (props: MermaidDiagramProps, error: () => string | null) =>
	JSON.stringify({
		code: props.code,
		dark: props.dark === true,
		idPrefix: "pally",
	});

/** TSX 兜底：代码块样式显示源码 + 一行说明（不装渲染）。 */
function DiagramFallback(props: { code: string; height?: number; title?: string }) {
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
					{props.title ?? "图表"}
				</Text>
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>
					宿主不支持图表渲染，以下为源码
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
					{props.code}
				</Text>
			</View>
		</View>
	);
}

export function MermaidDiagram(props: MermaidDiagramProps) {
	const error = () => null as string | null;
	return (
		<View style={{ width: "100%", minWidth: 0 }}>
			<If when={hasNative("PallyDiagram")} else={<DiagramFallback code={props.code} height={props.height} title={props.title} />}>
				<PallyDiagramHost
					state={hostState(props, error)}
					onError={(data: string) => {
						try {
							const parsed = JSON.parse(data) as { message?: string };
							props.onError?.(parsed.message ?? "图表渲染失败");
						} catch {
							props.onError?.("图表渲染失败");
						}
					}}
					style={{ width: "100%", height: props.height ?? 320 }}
				/>
			</If>
		</View>
	);
}

// 底部浮动工具条 —— 画布工具（选中 / 抓手）、卡片三端档、缩放、聚焦返回。
//
// Figma 的习惯：缩放住在画布角落，这里按用户指示把**工具切换也放底部**——
// 顶部不再有工具栏。胶囊浮在画布底缘居中，渲染顺序在抓手覆盖层之后，
// 所以抓手档下它仍可点。聚焦某组件时左端给「返回画布」。

import { Button } from "nsh/base";
import { Text, View, type Signal } from "nsh";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { DEVICE_SIZE_ORDER, DEVICE_SIZE_SPEC, galleryDeviceSize, setDeviceSize } from "./card-size";
import { zoomPercent, type CanvasTool, type Viewport } from "./canvas-base";

export interface CanvasToolbarProps {
	tool: () => CanvasTool;
	onTool: (tool: CanvasTool) => void;
	viewport: Signal<Viewport>;
	onZoom: (factor: number) => void;
	onFit: () => void;
	/** 当前页有没有卡片帧（有才给三端档切换）。 */
	hasCards: () => boolean;
	/** 聚焦的组件 id（"" = 未聚焦）；聚焦时左端给返回钮。 */
	focused: () => string;
	focusedLabel: () => string;
	onCloseFocus: () => void;
}

const TOOL_STYLES = (active: boolean) => ({
	width: 30,
	height: 30,
	alignItems: "center" as const,
	justifyContent: "center" as const,
	borderRadius: radius.md,
	backgroundColor: active ? color.rowActive : "transparent",
	borderWidth: 1,
	borderColor: active ? "rgba(13,153,255,0.6)" : "transparent",
});

export function CanvasToolbar(props: CanvasToolbarProps) {
	const focused = () => props.focused() !== "";
	return (
		<View style={{ position: "absolute", left: 0, right: 0, bottom: 14, alignItems: "center", pointerEvents: "box-none" }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingHorizontal: space.x2_5,
					paddingVertical: space.x1_5,
					borderRadius: 999,
					backgroundColor: color.popover,
					borderWidth: 1,
					borderColor: color.border,
					boxShadow: "0 8px 24px -8px rgba(0,0,0,0.18)",
				}}
			>
				<If when={focused()}>
					<Button
						onPress={() => props.onCloseFocus()}
						accessibilityLabel="返回画布"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x1_5,
							height: 30,
							paddingHorizontal: space.x2_5,
							borderRadius: radius.md,
							backgroundColor: color.rowActive,
						}}
						hoverStyle={{ backgroundColor: color.accent }}
					>
						<Icons name="arrow-left" size={14} color={color.foreground} />
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: color.foreground, numberOfLines: 1 }}>
							{props.focusedLabel()}
						</Text>
					</Button>
				</If>

				{/* 工具：选中 / 抓手 */}
				<Button
					onPress={() => props.onTool("select")}
					accessibilityLabel="选中工具"
					selected={props.tool() === "select"}
					style={TOOL_STYLES(props.tool() === "select")}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="mouse-pointer-2" size={16} color={props.tool() === "select" ? color.foreground : color.iconMuted} />
				</Button>
				<Button
					onPress={() => props.onTool("hand")}
					accessibilityLabel="抓手工具"
					selected={props.tool() === "hand"}
					style={TOOL_STYLES(props.tool() === "hand")}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="hand" size={16} color={props.tool() === "hand" ? color.foreground : color.iconMuted} />
				</Button>

				{/* 卡片三端档：只有卡片页显示 */}
				<If when={props.hasCards()}>
					<View style={{ width: 1, height: 20, backgroundColor: color.border }} />
					{DEVICE_SIZE_ORDER.map((size) => (
						<Button
							onPress={() => setDeviceSize(size)}
							accessibilityLabel={`画布 ${DEVICE_SIZE_SPEC[size].label}`}
							selected={galleryDeviceSize() === size}
							style={{
								height: 28,
								paddingHorizontal: space.x2,
								alignItems: "center",
								justifyContent: "center",
								borderRadius: radius.md,
								backgroundColor: galleryDeviceSize() === size ? color.rowActive : "transparent",
							}}
							hoverStyle={{ backgroundColor: color.accent }}
						>
							<Icons name={DEVICE_SIZE_SPEC[size].icon} size={13} color={galleryDeviceSize() === size ? color.foreground : color.iconMuted} />
							<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: galleryDeviceSize() === size ? color.foreground : color.mutedForeground }}>
								{DEVICE_SIZE_SPEC[size].label}
							</Text>
						</Button>
					))}
				</If>

				<View style={{ width: 1, height: 20, backgroundColor: color.border }} />

				{/* 缩放簇 */}
				<Button
					onPress={() => props.onZoom(0.9)}
					accessibilityLabel="缩小"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="minus" size={15} color={color.icon} />
				</Button>
				<Button
					onPress={() => props.onZoom(1 / props.viewport().scale)}
					accessibilityLabel={`缩放 ${String(zoomPercent(props.viewport()))}%，点按回到 100%`}
					style={{ minWidth: 48, height: 24, alignItems: "center", justifyContent: "center", borderRadius: radius.sm }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: color.secondaryForeground, numberOfLines: 1 }}>
						{`${String(zoomPercent(props.viewport()))}%`}
					</Text>
				</Button>
				<Button
					onPress={() => props.onZoom(1.1)}
					accessibilityLabel="放大"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="plus" size={15} color={color.icon} />
				</Button>
				<Button
					onPress={() => props.onFit()}
					accessibilityLabel="适配页面"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="maximize-2" size={15} color={color.icon} />
				</Button>
			</View>
		</View>
	);
}

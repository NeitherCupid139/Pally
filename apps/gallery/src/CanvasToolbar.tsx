// 底部浮动工具条 —— 画布工具（选中 / 抓手）与缩放，全部用套件件
// （ToggleButton 组 + StyledButton）。卡片三端档已按人工指示挪去右栏
// （Inspector 的套件 Tabs），不再住这里。
//
// Figma 的习惯：缩放住在画布角落。胶囊浮在画布底缘居中，渲染顺序在抓手
// 覆盖层之后，所以抓手档下它仍可点。聚焦某组件时左端给「返回画布」。

import { View, type Signal } from "nsh";
import { color, space } from "../../../shared/components/src/kit/tokens";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { ToggleButton } from "../../../shared/components/src/kit/kit-buttons";
import { zoomPercent, type CanvasTool, type Viewport } from "./canvas-base";

export interface CanvasToolbarProps {
	tool: () => CanvasTool;
	onTool: (tool: CanvasTool) => void;
	viewport: Signal<Viewport>;
	onZoom: (factor: number) => void;
	onFit: () => void;
	/** 聚焦的组件 id（"" = 未聚焦）；聚焦时左端给返回钮。 */
	focused: () => string;
	focusedLabel: () => string;
	onCloseFocus: () => void;
}

/** 连体按钮组的 1px 分隔线（与 ToggleButtonGroup 同款）。 */
function GroupSeparator() {
	return <View style={{ width: 1, height: "50%", backgroundColor: "rgba(24,24,27,0.15)", alignSelf: "center" }} />;
}

export function CanvasToolbar(props: CanvasToolbarProps) {
	const focused = () => props.focused() !== "";
	return (
		<View style={{ position: "absolute", left: 0, right: 0, bottom: 14, alignItems: "center", pointerEvents: "box-none" }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingHorizontal: space.x2,
					paddingVertical: space.x1_5,
					borderRadius: 999,
					backgroundColor: color.popover,
					borderWidth: 1,
					borderColor: color.border,
					boxShadow: "0 8px 24px -8px rgba(0,0,0,0.18)",
				}}
			>
				<If when={focused()}>
					<StyledButton
						label={props.focusedLabel}
						icon="arrow-left"
						size="sm"
						onPress={() => props.onCloseFocus()}
					/>
				</If>

				{/* 工具：选中 / 抓手（连体切换组） */}
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<ToggleButton
						icon="mouse-pointer-2"
						iconOnly
						label="选中工具"
						ghost
						size="sm"
						inGroup
						first
						selected={() => props.tool() === "select"}
						onToggle={() => props.onTool("select")}
					/>
					<GroupSeparator />
					<ToggleButton
						icon="hand"
						iconOnly
						label="抓手工具"
						ghost
						size="sm"
						inGroup
						last
						selected={() => props.tool() === "hand"}
						onToggle={() => props.onTool("hand")}
					/>
				</View>

				{/* 缩放簇：− / 百分比（点按回 100%）/ + / 适配 */}
				<StyledButton icon="minus" iconOnly label="缩小" variant={4} size="sm" onPress={() => props.onZoom(0.9)} />
				<StyledButton
					label={() => `${String(zoomPercent(props.viewport()))}%`}
					variant={4}
					size="sm"
					onPress={() => props.onZoom(1 / props.viewport().scale)}
				/>
				<StyledButton icon="plus" iconOnly label="放大" variant={4} size="sm" onPress={() => props.onZoom(1.1)} />
				<StyledButton icon="maximize-2" iconOnly label="适配页面" variant={4} size="sm" onPress={() => props.onFit()} />
			</View>
		</View>
	);
}

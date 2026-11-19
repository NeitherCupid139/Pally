// 居中舞台 —— 100% 原比例直接展示当前组件的全部真实形态，所有实例皆可直接上手交互：
//
// - 无无限画布缩放/抓手干扰，无多余卡片外框；
// - 直接铺开当前组件的全部形态（`DEMOS[id]`），不依赖右栏属性编辑；
// - 卡片类、宽组件及移动端（402pt）按对应端宽排版，普通组件按内容自然居中。

import { Text, View } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls";
import { navItemOf, type Preview } from "./nav";
import { DEMOS } from "./demos";
import { cardSlotWidth, galleryDeviceSize, isCardPage } from "./card-size";

const MOBILE_WIDTH = 402;

/** 需要较宽展示空间的组件（表格 / 日历 / 图表 / 全文排版等）。 */
const WIDE_IDS: ReadonlySet<string> = new Set([
	"kit-table", "kit-calendar", "kit-range-calendar", "kit-chart", "markdown", "icons",
	"kit-color-picker", "kit-map", "kit-form", "kit-list-box", "kit-combo-box",
	"kit-autocomplete", "kit-typography", "kit-pagination", "kit-scroll-shadow",
	"kit-accordion", "kit-thinking", "kit-taskrows", "kit-input-otp", "kit-input-group",
	"action-node",
]);

export interface StageProps {
	/** 当前选中的组件 id。 */
	activeId: () => string;
	/** 端档：移动端 / 桌面端。 */
	preview: () => Preview;
	/** 舞台背景色（空串 = 主题默认背景）。 */
	canvasBg: () => string;
}

export function CanvasStage(props: StageProps) {
	const item = () => navItemOf(props.activeId());

	// 宽度约束：移动端统一 402pt，卡片按自身 small/medium 真实尺寸自然居中，宽件给 720pt。
	const containerWidth = (): number | undefined => {
		const id = props.activeId();
		if (props.preview() === "mobile") return MOBILE_WIDTH;
		if (isCardPage(id)) return undefined;
		if (id.startsWith("m-")) return MOBILE_WIDTH;
		if (WIDE_IDS.has(id)) return 720;
		return undefined;
	};

	const renderContent = () => {
		const id = props.activeId();
		const entry = item();
		// 移动端且组件有专属移动形态（nav.ts `mobile: "m-*"`）→ 展示移动形态
		if (props.preview() === "mobile" && entry?.mobile && DEMOS[entry.mobile]) {
			return DEMOS[entry.mobile]!();
		}
		const demo = DEMOS[id];
		return demo ? demo() : (
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>暂无示例</Text>
		);
	};

	const bg = () => props.canvasBg() || color.background;

	return (
		<View style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: bg() }}>
			{/* 100% 原比例居中舞台（无多余外框，直接铺开当前组件全部形态） */}
			<ScrollShadow
				style={{ flex: 1, minHeight: 0 }}
				edge={bg()}
				contentStyle={{
					flexGrow: 1,
					alignItems: "center",
					justifyContent: "center",
					padding: space.x6,
				}}
			>
				<View
					style={{
						width: containerWidth(),
						maxWidth: "100%",
						alignItems: containerWidth() ? "stretch" : "flex-start",
					}}
				>
					<Each of={[{ k: `${props.activeId()}:${props.preview()}` }]} key={(r) => r.k}>
						{() => renderContent()}
					</Each>
				</View>
			</ScrollShadow>
		</View>
	);
}

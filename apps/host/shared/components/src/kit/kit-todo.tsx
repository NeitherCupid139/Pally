// TodoCard —— 待办清单卡：复用主页「提醒事项」小组件的冰蓝卡片风格 + 圆角白条条目。
//
// 数据由调用方给（任务结果里的 ```todo 围栏，见 `shared/ui/src/card-directive.ts`）：
// 条目来自 `reminders_list` 工具结果或用户原话，组件只渲染，不增删、不改完成态。
//
// 视觉规格与 `shared/ui/src/components/home/tiles.tsx` 的 `RemindersTile` 统一：
// 1. 卡片底色：浅色档 `#F2F7FF` + 1px `rgba(0,122,255,0.12)` 冰蓝描边（深色档对应深蓝灰）；
//    圆角 24，`small`（300×300）单列最多展示 3 条，`medium`（600×300）双列网格展示；
// 2. 顶行：左侧蓝色圆角清单徽标 + 标题，右侧胶囊计数（`N 项待办` / `全部完成`）；
// 3. 条目：每条独立纯白圆角条（`borderRadius: 14`、`rgba(255,255,255,0.9)`），
//    左侧 18px 勾选圈（未完成空心描边，已完成 `#007AFF` 实心蓝底白勾 + 删除线弱置）；
// 4. 底脚：超出条数提示与来源说明（`footer`）。

import {
	Scroll,
	Text,
	View,
	colorScheme,
	type ViewStyle,
} from "nsgo";
import { Icons } from "../Icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 清单里的一行。 */
export interface TodoItem {
	/** 要做的事。 */
	text: string;
	/** 备注 / 截止等补充（「今天 15:00」「周五前」）。 */
	note?: string;
	/** 是否已完成（缺省 = 未完成）。 */
	done?: boolean;
}

export interface TodoCardProps {
	/** 清单标题（提醒事项 / 今天的待办…）。 */
	title: string;
	/** 清单行，至少一条。 */
	items: TodoItem[];
	/** 页脚备注（「3 条来自提醒事项」这类来源说明）。 */
	footer?: string;
	/** 卡片规格：small（300×300）/ medium（600×300），兼容 s / m。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

interface TodoPalette {
	tint: string;
	tintRing: string;
	title: string;
	rowBg: string;
	rowDoneBg: string;
	text: string;
	textDone: string;
	note: string;
	ring: string;
	checkBg: string;
	accent: string;
	pillBg: string;
	pillFg: string;
	successBg: string;
	successFg: string;
	footer: string;
}

const TODO_LIGHT: TodoPalette = {
	tint: "#F2F7FF",
	tintRing: "rgba(0,122,255,0.12)",
	title: "rgba(0,0,0,0.72)",
	rowBg: "rgba(255,255,255,0.92)",
	rowDoneBg: "rgba(255,255,255,0.62)",
	text: "#141414",
	textDone: "rgba(0,0,0,0.35)",
	note: "rgba(0,0,0,0.45)",
	ring: "rgba(0,0,0,0.18)",
	checkBg: "rgba(255,255,255,0.92)",
	accent: "#007AFF",
	pillBg: "#EBF3FF",
	pillFg: "#007AFF",
	successBg: "#DFF0E4",
	successFg: "#1F8A47",
	footer: "rgba(0,0,0,0.42)",
};

const TODO_DARK: TodoPalette = {
	tint: "#131C2B",
	tintRing: "rgba(59,130,246,0.22)",
	title: "rgba(255,255,255,0.88)",
	rowBg: "rgba(255,255,255,0.08)",
	rowDoneBg: "rgba(255,255,255,0.04)",
	text: "#F3F4F6",
	textDone: "rgba(255,255,255,0.38)",
	note: "rgba(255,255,255,0.52)",
	ring: "rgba(255,255,255,0.28)",
	checkBg: "rgba(255,255,255,0.06)",
	accent: "#0A84FF",
	pillBg: "rgba(10,132,255,0.18)",
	pillFg: "#60A5FA",
	successBg: "rgba(52,211,153,0.18)",
	successFg: "#6EE7B7",
	footer: "rgba(255,255,255,0.45)",
};

const TD: TodoPalette = new Proxy({} as TodoPalette, {
	get: (_target, key) => (colorScheme() === "dark" ? TODO_DARK : TODO_LIGHT)[key as keyof TodoPalette],
});

const CARD: ViewStyle = {
	width: 300,
	maxWidth: "100%",
	borderRadius: 24,
	padding: 18,
	overflow: "hidden",
};

/** 提醒事项圆形徽标（与主页小组件 AppTile 同尺寸 22×22 风格一致）。 */
function TodoBadge() {
	return (
		<View
			style={{
				width: 22,
				height: 22,
				borderRadius: 6,
				backgroundColor: TD.accent,
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
			}}
		>
			<Icons name="list-checks" size={13} strokeWidth={2.3} color="#FFFFFF" />
		</View>
	);
}

/** 条目左侧勾选圈：未完成为空心细环，已完成为系统蓝实心底 + 白勾。 */
function CheckCircle(props: { done: boolean }) {
	return (
		<View
			style={{
				width: 18,
				height: 18,
				borderRadius: 999,
				borderWidth: props.done ? 0 : 1.5,
				borderColor: TD.ring,
				backgroundColor: props.done ? TD.accent : TD.checkBg,
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
			}}
		>
			<If when={props.done}>
				<Icons name="check" size={11} strokeWidth={3} color="#FFFFFF" />
			</If>
		</View>
	);
}

/** 单条待办：纯白圆角条，左勾右文。 */
function TodoItemRow(props: { item: TodoItem; wide: boolean }) {
	const done = !!props.item.done;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
				backgroundColor: done ? TD.rowDoneBg : TD.rowBg,
				borderRadius: 14,
				paddingHorizontal: 12,
				paddingVertical: 9,
				flexBasis: props.wide ? "47%" : undefined,
				flexGrow: props.wide ? 1 : undefined,
				minWidth: 0,
			}}
		>
			<CheckCircle done={done} />
			<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
				<Text
					style={{
						numberOfLines: 1,
						fontSize: 13,
						lineHeight: 18,
						fontWeight: "500",
						color: done ? TD.textDone : TD.text,
						textDecorationLine: done ? "line-through" : "none",
					}}
				>
					{props.item.text}
				</Text>
				<If when={!!props.item.note}>
					<Text
						style={{
							numberOfLines: 1,
							fontSize: 11,
							lineHeight: 15,
							color: TD.note,
						}}
					>
						{props.item.note}
					</Text>
				</If>
			</View>
		</View>
	);
}

export function TodoCard(props: TodoCardProps) {
	const items = props.items;
	const done = items.reduce((n, item) => n + (item.done ? 1 : 0), 0);
	const open = items.length - done;
	const complete = items.length > 0 && open === 0;

	const medium = isMediumWidget(props.size);
	const shown = () => (medium ? items : items.slice(0, 3));
	const hidden = () => items.length - shown().length;
	const hasFooter = () => hidden() > 0 || !!props.footer;

	return (
		<View
			testID={props.testID ?? "todo-card"}
			role="group"
			accessibilityLabel={`待办 ${props.title}，共 ${items.length} 项，已完成 ${done} 项`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: TD.tint,
				borderWidth: 1,
				borderColor: TD.tintRing,
				flexDirection: "column",
			}}
		>
			{/* 顶行：图标 + 标题 + 状态胶囊（与 RemindersTile 同构） */}
			<View
				style={{
					marginBottom: 12,
					height: 28,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
				}}
			>
				<TodoBadge />
				<Text
					style={{
						numberOfLines: 1,
						minWidth: 0,
						flex: 1,
						fontSize: 14,
						fontWeight: "600",
						letterSpacing: -0.2,
						color: TD.title,
					}}
				>
					{props.title}
				</Text>
				<View
					style={{
						borderRadius: 999,
						backgroundColor: complete ? TD.successBg : TD.pillBg,
						paddingHorizontal: 8,
						paddingVertical: 2,
						flexShrink: 0,
					}}
				>
					<Text
						style={{
							fontSize: 11,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							color: complete ? TD.successFg : TD.pillFg,
						}}
					>
						{complete ? "全部完成" : `${open} 项待办`}
					</Text>
				</View>
			</View>

			{/* 条目区：small 单列最多 3 条；medium 双列网格可滚动 */}
			<Scroll
				scrollbar={false}
				style={{ flex: 1, minHeight: 0 }}
				contentStyle={{ gap: 8 }}
			>
				<View
					style={{
						flexDirection: medium ? "row" : "column",
						flexWrap: medium ? "wrap" : "nowrap",
						gap: 8,
					}}
				>
					{shown().map((item) => (
						<TodoItemRow item={item} wide={medium} />
					))}
				</View>
			</Scroll>

			{/* 底脚：剩余折叠提示 + 来源备注 */}
			<If when={hasFooter()}>
				<View
					style={{
						marginTop: 8,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						gap: 8,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: TD.footer, numberOfLines: 1 }}>
						{hidden() > 0 ? `还有 ${hidden()} 项` : ""}
					</Text>
					<If when={!!props.footer}>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: 11,
								lineHeight: 15,
								textAlign: "right",
								color: TD.footer,
								numberOfLines: 1,
							}}
						>
							{props.footer}
						</Text>
					</If>
				</View>
			</If>
		</View>
	);
}

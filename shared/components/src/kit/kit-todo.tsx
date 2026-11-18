// TodoCard —— 待办清单卡：Apple 小组件式的暖色纸面 + 环形进度 + 独立条目块。
//
// 数据由调用方给（任务结果里的 ```todo 围栏，见 `shared/ui/src/card-directive.ts`）：
// 条目来自 `reminders_list` 工具结果或用户原话，组件只渲染，不增删、不改完成态。
// 已完成项划线弱置，未完成项在前——顺序由解析层保证，这里按传入顺序画。
//
// 视觉按「真实小组件」而不是「网页列表」定：
// 1. 纸面是一层暖色斜向渐变 + 右上角柔光（两层叠在卡面上，不是纯色底），
//    浅色档偏奶油橙、深色档偏深棕，两档的墨色 / 描边 / 条目底各自成套。
// 2. 右上角是**环形进度**（`Canvas` 自绘：底环 + 柔光弧 + 实弧，环心是百分比），
//    完成度由条目确定性算出，模型不写。
// 3. 条目各自一块圆角浅底，竖向 11、块间 8——不画密集分隔线，行距留白；
//    未完成是空心环（下一项描边加粗提亮），已完成是实心橙底白勾 + 划线。
// 4. 卡脚是一条发丝线 + 状态胶囊（还剩 N 项 / 全部完成）+ 来源说明（footer）。
//
// 颜色沿用 `T` 的深浅两档思路，但这里单独一套暖色，读取时按当前 appearance 取档。

import {
	Canvas,
	Scroll,
	Text,
	View,
	colorScheme,
	signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 清单里的一行。 */
export interface TodoItem {
	/** 要做的事。 */
	text: string;
	/** 备注 / 截止等补充（「周五前」「超市 A3 货架」）。 */
	note?: string;
	/** 是否已完成（缺省 = 未完成）。 */
	done?: boolean;
}

export interface TodoCardProps {
	/** 清单标题（今天的待办 / 采购清单…）。 */
	title: string;
	/** 清单行，至少一条。 */
	items: TodoItem[];
	/** 页脚备注（「3 条来自提醒事项」这类来源说明）。 */
	footer?: string;
	/** 卡片规格：小 2×2（半宽：收紧排布、只露前 2 项）/ 中 4×2（整宽：
	 *  两列排条目）。缺省 = 应用里的常规卡（仍按宽度自适应）。 */
	size?: "s" | "m";
	width?: number;
	testID?: string;
}

/** 卡面色板：暖纸 + 墨色 + 描边 + 条目底，深浅各一档。 */
interface TodoPalette {
	/** 渐变的兜底色（宿主不认 `backgroundImage` 时露出来的仍是暖纸）。 */
	paper: string;
	paperGradient: string;
	/** 右上角柔光层。 */
	glow: string;
	ink: string;
	inkSoft: string;
	inkDone: string;
	accent: string;
	accentDeep: string;
	accentSoft: string;
	/** 进度环的柔光弧。 */
	accentGlow: string;
	track: string;
	tile: string;
	tileBorder: string;
	tileDone: string;
	tileDoneBorder: string;
	checkBg: string;
	checkRing: string;
	hairline: string;
	cardBorder: string;
	cardShadow: string;
	success: string;
	successDeep: string;
	successSoft: string;
}

const TODO_LIGHT: TodoPalette = {
	paper: "#FFF4E9",
	paperGradient: "linear-gradient(165deg, #FFF9F3 0%, #FFEEDF 44%, #F9DCC8 100%)",
	glow: "radial-gradient(ellipse at 92% 2%, rgba(255,255,255,0.95), rgba(255,255,255,0) 62%)",
	ink: "#3A2318",
	inkSoft: "#8C6A54",
	inkDone: "#A98D79",
	accent: "#E2683C",
	accentDeep: "#B54A24",
	accentSoft: "rgba(226,104,60,0.14)",
	accentGlow: "rgba(226,104,60,0.16)",
	track: "rgba(150,95,64,0.18)",
	tile: "rgba(255,255,255,0.66)",
	tileBorder: "rgba(190,130,90,0.16)",
	tileDone: "rgba(255,255,255,0.34)",
	tileDoneBorder: "rgba(190,130,90,0.08)",
	checkBg: "rgba(255,255,255,0.92)",
	checkRing: "rgba(150,95,64,0.42)",
	hairline: "rgba(150,95,64,0.16)",
	cardBorder: "rgba(255,255,255,0.72)",
	cardShadow:
		"0 1px 2px rgba(90,45,20,0.06), 0 10px 28px -10px rgba(90,45,20,0.22), 0 0 0 1px rgba(150,95,64,0.10)",
	success: "#2F9E63",
	successDeep: "#1F7A4A",
	successSoft: "rgba(47,158,99,0.15)",
};

const TODO_DARK: TodoPalette = {
	paper: "#241812",
	paperGradient: "linear-gradient(165deg, #2E2019 0%, #261A14 48%, #1B110C 100%)",
	glow: "radial-gradient(ellipse at 92% 2%, rgba(255,168,112,0.22), rgba(255,168,112,0) 62%)",
	ink: "#FBEBE0",
	inkSoft: "#C6A692",
	inkDone: "#93796A",
	accent: "#FF9460",
	accentDeep: "#FFB891",
	accentSoft: "rgba(255,148,96,0.18)",
	accentGlow: "rgba(255,148,96,0.28)",
	track: "rgba(255,190,150,0.16)",
	tile: "rgba(255,255,255,0.07)",
	tileBorder: "rgba(255,205,170,0.12)",
	tileDone: "rgba(255,255,255,0.03)",
	tileDoneBorder: "rgba(255,205,170,0.06)",
	checkBg: "rgba(255,255,255,0.12)",
	checkRing: "rgba(255,205,170,0.5)",
	hairline: "rgba(255,205,170,0.14)",
	cardBorder: "rgba(255,205,170,0.16)",
	cardShadow:
		"0 1px 2px rgba(0,0,0,0.4), 0 12px 30px -12px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,205,170,0.08)",
	success: "#48C97F",
	successDeep: "#8BE3AF",
	successSoft: "rgba(72,201,127,0.2)",
};

/** 读取时按当前 appearance 取浅 / 深档（与 `T` 同一条响应式路径）。 */
const TD: TodoPalette = new Proxy({} as TodoPalette, {
	get: (_target, key) => (colorScheme() === "dark" ? TODO_DARK : TODO_LIGHT)[key as keyof TodoPalette],
});

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 28,
	overflow: "hidden",
};

const GLOW: ViewStyle = {
	position: "absolute",
	left: 0,
	top: 0,
	right: 0,
	height: 220,
};

const HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-start",
	gap: 14,
	paddingHorizontal: 20,
	paddingTop: 20,
	paddingBottom: 14,
};

const TITLE: TextStyle = {
	fontSize: 21,
	lineHeight: 27,
	fontWeight: "700",
	letterSpacing: -0.3,
	numberOfLines: 2,
};

const CAPTION: TextStyle = {
	marginTop: 5,
	fontSize: 11.5,
	lineHeight: 16,
	fontWeight: "500",
	fontVariant: ["tabular-nums"],
	numberOfLines: 1,
};

const ITEM_TEXT: TextStyle = {
	fontSize: 14,
	lineHeight: 20,
	fontWeight: "500",
	numberOfLines: 2,
};

const ITEM_NOTE: TextStyle = {
	marginTop: 2,
	fontSize: 11.5,
	lineHeight: 16,
	numberOfLines: 1,
};

/** 环形进度：底环 + 柔光弧 + 实弧，环心百分比（由条目确定性算出）。 */
function ProgressRing(props: { ratio: number; percent: number; complete: boolean; size: number }) {
	const stroke = props.size >= 50 ? 6 : 5;
	const r = (props.size - stroke) / 2 - 3;
	const cx0 = props.size / 2;
	const color = () => (props.complete ? TD.success : TD.accent);
	return (
		<View style={{ width: props.size, height: props.size, flexShrink: 0 }}>
			<Canvas
				style={{ width: props.size, height: props.size }}
				draw={(cx) => {
					cx.lineCap = "round";
					cx.lineWidth = stroke;
					cx.strokeStyle = TD.track;
					cx.beginPath();
					cx.arc(cx0, cx0, r, 0, Math.PI * 2);
					cx.stroke();
					const ratio = Math.max(0, Math.min(1, props.ratio));
					if (ratio <= 0) return;
					const start = -Math.PI / 2;
					const end = start + Math.PI * 2 * ratio;
					// 柔光弧：同一条弧用更宽的半透明描边垫在下面，环形才有组件的发光感。
					cx.lineWidth = stroke + 5;
					cx.strokeStyle = props.complete ? TD.successSoft : TD.accentGlow;
					cx.beginPath();
					cx.arc(cx0, cx0, r, start, end);
					cx.stroke();
					cx.lineWidth = stroke;
					cx.strokeStyle = color();
					cx.beginPath();
					cx.arc(cx0, cx0, r, start, end);
					cx.stroke();
				}}
			/>
			<View
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: props.size,
					height: props.size,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Text
					style={{
						fontSize: props.size >= 50 ? 14 : 11,
						lineHeight: props.size >= 50 ? 17 : 14,
						fontWeight: "700",
						letterSpacing: -0.4,
						fontVariant: ["tabular-nums"],
						color: props.complete ? TD.successDeep : TD.ink,
					}}
				>
					{`${props.percent}%`}
				</Text>
			</View>
		</View>
	);
}

/** 条目开头的勾选圈：未完成是空心环（下一项提亮加粗），已完成是实心橙底白勾。 */
function CheckBox(props: { done: boolean; next: boolean; size: number }) {
	return (
		<View
			style={{
				width: props.size,
				height: props.size,
				marginTop: 0.5,
				flexShrink: 0,
				borderRadius: 999,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: props.done ? TD.accent : TD.checkBg,
				borderWidth: props.next && !props.done ? 2 : 1.5,
				borderColor: props.done ? TD.accent : props.next ? TD.accent : TD.checkRing,
			}}
		>
			<If when={props.done}>
				<Icons name="check" size={props.size >= 20 ? 12 : 10} strokeWidth={3.2} color="#ffffff" />
			</If>
		</View>
	);
}

export function TodoCard(props: TodoCardProps) {
	const items = props.items;
	const done = items.reduce((n, item) => n + (item.done ? 1 : 0), 0);
	const open = items.length - done;
	const percent = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
	const complete = items.length > 0 && open === 0;
	const firstOpen = items.findIndex((item) => !item.done);

	/** 实测宽度：中档整宽时条目两列排，窄屏（手机预览）仍单列。 */
	const measured = signal(0);
	const compact = () => props.size === "s";
	const wide = () => props.size === "m" && measured() >= 560;
	const padX = () => (compact() ? 16 : 20);
	/** 小档只露前两项：2×2 是「一眼看完」的规格，剩下的交给「还有 N 项」。 */
	const shown = () => (compact() ? items.slice(0, 2) : items);
	const hidden = () => items.length - shown().length;

	return (
		<View
			testID={props.testID ?? "todo-card"}
			role="group"
			accessibilityLabel={`待办 ${props.title}，共 ${items.length} 项，已完成 ${done} 项`}
			onLayout={({ bounds }) => measured.set(bounds.size.width)}
			style={{
				...CARD,
				width: props.width ?? (props.size ? "100%" : 336),
				borderRadius: compact() ? 22 : 28,
				backgroundColor: TD.paper,
				backgroundImage: TD.paperGradient,
				borderWidth: 1,
				borderColor: TD.cardBorder,
				boxShadow: TD.cardShadow,
			}}
		>
			{/* 右上角柔光：垫在内容下面，只负责纸面的层次 */}
			<View style={{ ...GLOW, height: compact() ? 180 : 220, backgroundImage: TD.glow }} />

			{/* 头：标题 + 完成统计，右侧环形进度 */}
			<View
				style={{
					...HEADER,
					gap: compact() ? 12 : 14,
					paddingHorizontal: padX(),
					paddingTop: compact() ? 16 : 20,
					paddingBottom: compact() ? 12 : 14,
				}}
			>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text
						style={{
							...TITLE,
							fontSize: compact() ? 16 : 21,
							lineHeight: compact() ? 22 : 27,
							color: TD.ink,
						}}
					>
						{props.title}
					</Text>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<View style={{ width: compact() ? 4 : 5, height: compact() ? 4 : 5, borderRadius: 999, backgroundColor: complete ? TD.success : TD.accent }} />
						<Text
							style={{
								...CAPTION,
								fontSize: compact() ? 11 : 11.5,
								color: TD.inkSoft,
							}}
						>
							{`${done} / ${items.length} 已完成`}
						</Text>
					</View>
				</View>
				<ProgressRing
					ratio={items.length > 0 ? done / items.length : 0}
					percent={percent}
					complete={complete}
					size={compact() ? 44 : 58}
				/>
			</View>

			{/* 清单：一块一条，圆角浅底，靠留白而不是分隔线分组；
			    中档整宽（≥ 560）改两列排，小档只露前两项 */}
			<Scroll
				scrollbar={false}
				style={{ maxHeight: compact() ? 176 : 268 }}
				contentStyle={{ paddingHorizontal: padX() }}
			>
				<View
					style={{
						flexDirection: wide() ? "row" : "column",
						flexWrap: wide() ? "wrap" : "nowrap",
						gap: compact() ? 7 : 8,
					}}
				>
					{shown().map((item, index) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "flex-start",
								gap: compact() ? 9 : 11,
								paddingHorizontal: compact() ? 10 : 13,
								paddingVertical: compact() ? 9 : 11,
								borderRadius: compact() ? 14 : 16,
								flexBasis: wide() ? "47%" : undefined,
								flexGrow: wide() ? 1 : undefined,
								minWidth: 0,
								backgroundColor: item.done ? TD.tileDone : TD.tile,
								borderWidth: 1,
								borderColor: item.done ? TD.tileDoneBorder : TD.tileBorder,
							}}
						>
							<CheckBox done={!!item.done} next={index === firstOpen} size={compact() ? 18 : 21} />
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text
									style={{
										...ITEM_TEXT,
										fontSize: compact() ? 12.5 : 14,
										lineHeight: compact() ? 17 : 20,
										color: item.done ? TD.inkDone : TD.ink,
										textDecorationLine: item.done ? "line-through" : "none",
									}}
								>
									{item.text}
								</Text>
								<If when={!!item.note}>
									<Text
										style={{
											...ITEM_NOTE,
											fontSize: compact() ? 11 : 11.5,
											color: TD.inkSoft,
										}}
									>
										{item.note}
									</Text>
								</If>
							</View>
						</View>
					))}
				</View>
				<If when={hidden() > 0}>
					<Text style={{ paddingTop: 6, fontSize: 11, lineHeight: 15, color: TD.inkSoft }}>
						{`还有 ${hidden()} 项`}
					</Text>
				</If>
			</Scroll>

			{/* 脚：发丝线 + 状态胶囊 + 来源说明（小档空间留给清单，只留胶囊） */}
			<View
				style={{
					paddingHorizontal: padX(),
					paddingTop: compact() ? 12 : 14,
					paddingBottom: compact() ? 14 : 18,
				}}
			>
				<View style={{ height: 1, marginBottom: compact() ? 10 : 12, backgroundColor: TD.hairline }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 5,
							paddingHorizontal: compact() ? 8 : 9,
							paddingVertical: compact() ? 3 : 4,
							borderRadius: 999,
							flexShrink: 0,
							backgroundColor: complete ? TD.successSoft : TD.accentSoft,
						}}
					>
						<If
							when={!complete}
							else={<Icons name="check" size={11} strokeWidth={3} color={TD.successDeep} />}
						>
							<Icons name="list-checks" size={11} color={TD.accentDeep} />
						</If>
						<Text
							style={{
								fontSize: compact() ? 10.5 : 11,
								lineHeight: compact() ? 14 : 15,
								fontWeight: "600",
								fontVariant: ["tabular-nums"],
								numberOfLines: 1,
								color: complete ? TD.successDeep : TD.accentDeep,
							}}
						>
							{complete ? "全部完成" : `还剩 ${open} 项`}
						</Text>
					</View>
					<If when={!!props.footer && !compact()}>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: 11,
								lineHeight: 15,
								numberOfLines: 1,
								textAlign: "right",
								color: TD.inkSoft,
							}}
						>
							{props.footer}
						</Text>
					</If>
				</View>
			</View>
		</View>
	);
}

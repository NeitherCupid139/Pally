// TodoCard —— 待办清单卡：标题 / 已完成进度 / 清单行。
//
// 数据由调用方给（任务结果里的 ```todo 围栏，见 `shared/ui/src/card-directive.ts`）：
// 条目来自 `reminders_list` 工具结果或用户原话，组件只渲染，不增删、不改完成态。
// 已完成项划线弱置，未完成项在前——顺序由解析层保证，这里按传入顺序画。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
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
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	paddingHorizontal: 16,
	paddingTop: 16,
	paddingBottom: 12,
};

const ICON_TILE: ViewStyle = {
	width: 34,
	height: 34,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
};

const TITLE: TextStyle = {
	fontSize: 15,
	lineHeight: 20,
	fontWeight: "600",
	numberOfLines: 1,
};

const PROGRESS: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontVariant: ["tabular-nums"],
	numberOfLines: 1,
};

const ITEM_TEXT: TextStyle = { fontSize: 13.5, lineHeight: 19, fontWeight: "500", numberOfLines: 2 };
const ITEM_NOTE: TextStyle = { fontSize: 11.5, lineHeight: 16, numberOfLines: 1 };

const CHECK_BOX: ViewStyle = {
	width: 20,
	height: 20,
	borderRadius: 999,
	alignItems: "center",
	justifyContent: "center",
	marginTop: 1,
	flexShrink: 0,
};

const FOOTER: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	numberOfLines: 1,
};

export function TodoCard(props: TodoCardProps) {
	const items = props.items;
	const done = items.reduce((n, item) => n + (item.done ? 1 : 0), 0);
	const open = items.length - done;

	return (
		<View
			testID={props.testID ?? "todo-card"}
			role="group"
			accessibilityLabel={`待办 ${props.title}，共 ${items.length} 项，已完成 ${done} 项`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			<View style={HEADER}>
				<View style={{ ...ICON_TILE, backgroundColor: T.accentSoft }}>
					<Icons name="list-checks" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...TITLE, color: T.foreground }}>{props.title}</Text>
					<Text style={{ ...PROGRESS, color: open > 0 ? T.accentSoftFg : T.successSoftFg }}>
						{open > 0 ? `${open} 项待办` : "全部完成"}
					</Text>
				</View>
			</View>

			<View style={{ height: 1, marginHorizontal: 16, backgroundColor: T.surfaceSeparator }} />

			<Scroll scrollbar={false} style={{ maxHeight: 252 }} contentStyle={{ paddingHorizontal: 16 }}>
				{items.map((item, index) => (
					<View>
						<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 10 }}>
							<View
								style={{
									...CHECK_BOX,
									backgroundColor: item.done ? T.successSoft : "transparent",
									borderWidth: 1.5,
									borderColor: item.done ? T.successSoft : T.separatorTertiary,
								}}
							>
								<If when={!!item.done}>
									<Icons name="check" size={12} color={T.successSoftFg} />
								</If>
							</View>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text
									style={{
										...ITEM_TEXT,
										color: item.done ? T.muted : T.foreground,
										textDecorationLine: item.done ? "line-through" : "none",
									}}
								>
									{item.text}
								</Text>
								<If when={!!item.note}>
									<Text style={{ ...ITEM_NOTE, color: T.muted }}>{item.note}</Text>
								</If>
							</View>
						</View>
						<If when={index < items.length - 1}>
							<View style={{ height: 1, backgroundColor: T.surfaceSeparator }} />
						</If>
					</View>
				))}
			</Scroll>

			<If when={!!props.footer}>
				<View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<Icons name="inbox" size={12} color={T.muted} />
						<Text style={{ ...FOOTER, color: T.muted }}>{props.footer}</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

// WorkoutCard —— 健身卡：训练动作 × 组数次数，总组数由界面累加。
//
// 数据由调用方给（任务结果里的 ```workout 围栏，见 `shared/ui/src/card-directive.ts`）：
// 训练计划是生成型内容（同食谱先例）；**总组数不进围栏**——由本组件在渲染时
// 确定性累加，模型不写「共 N 组」。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface WorkoutItem {
	/** 动作名（「俯身划船」）。 */
	name: string;
	/** 组数（1–20 的整数）。 */
	sets: number;
	/** 次数 / 时长（「8-12」「45 秒」「至力竭」）。 */
	reps: string;
	/** 一句要点（「腰背挺直」）。 */
	note?: string;
}

export interface WorkoutCardProps {
	/** 训练主题（「居家练背」）。 */
	title?: string;
	/** 元信息（时长 / 适合自己的档位）。 */
	meta?: { duration?: string; level?: string };
	/** 动作 1–10 个（解析层保证）。 */
	items: WorkoutItem[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 总组数（纯函数，复制文本与测试共用）：按条目累加。 */
export function workoutTotalSets(items: WorkoutItem[]): number {
	return items.reduce((n, item) => n + item.sets, 0);
}

export function WorkoutCard(props: WorkoutCardProps) {
	const total = workoutTotalSets(props.items);
	const metaParts = [props.meta?.level, props.meta?.duration].filter(Boolean).join(" · ");
	return (
		<View
			testID={props.testID ?? "workout-card"}
			role="group"
			accessibilityLabel={`训练 ${props.title ?? ""}，${props.items.length} 个动作共 ${total} 组`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 总组数角标（界面累加，模型不写） */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="weight" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "训练计划"}
					</Text>
					<If when={metaParts !== ""}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{metaParts}</Text>
					</If>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`共 ${total} 组`}
					</Text>
				</View>
			</View>

			{/* 动作行：组×次（界面拼装）+ 要点 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				{props.items.map((item) => (
					<View style={{ gap: 2 }}>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
							<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1, flex: 1 }}>
								{item.name}
							</Text>
							<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.accentSoftFg, flexShrink: 0 }}>
								{`${item.sets} × ${item.reps}`}
							</Text>
						</View>
						<If when={!!item.note}>
							<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, paddingLeft: 2, numberOfLines: 1 }}>
								{item.note}
							</Text>
						</If>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="weight" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

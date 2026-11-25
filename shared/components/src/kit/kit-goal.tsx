// GoalCard —— 目标进度卡：done / target + 确定性百分比 + 截止日 + 里程碑。
//
// 数据由调用方给（任务结果里的 ```goal 围栏，见 `shared/ui/src/card-directive.ts`）：
// done / target 必须来自用户原话或工具结果（真实来源，同分账先例）；**百分比与
// 剩余天数由本组件在渲染时确定性计算**，模型不写——同倒数日先例。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { daysUntil } from "./kit-countdown";

export interface GoalMilestone {
	label: string;
	/** 只写已确认完成的里程碑（解析层允许缺省）。 */
	done?: boolean;
}

export interface GoalCardProps {
	title: string;
	/** 计量单位（「元」「km」；缺省不显示）。 */
	unit?: string;
	/** 目标值 > 0（解析层保证）。 */
	target: number;
	/** 已完成 ≥ 0（解析层保证）。 */
	done: number;
	/** 截止日（本地时区 ISO `YYYY-MM-DD`；缺省不显示）。 */
	deadline?: string;
	/** 里程碑，0–8 个（解析层保证）。 */
	milestones?: GoalMilestone[];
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

const PERCENT_NUM: TextStyle = {
	fontSize: 44,
	lineHeight: 52,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -1,
};

const PERCENT_UNIT: TextStyle = {
	fontSize: 13,
	lineHeight: 20,
	fontWeight: "600",
};

/** 数值显示：整数原样、小数去掉尾零。 */
function num(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (Number.isInteger(n)) return `${n}`;
	return `${Number(n.toFixed(2))}`;
}

/** 确定性百分比：done / target 四舍五入到整数（可超 100，条形自己钳住）。 */
export function goalPercent(done: number, target: number): number {
	if (!(target > 0) || !Number.isFinite(done) || done < 0) return 0;
	return Math.round((done / target) * 100);
}

export function GoalCard(props: GoalCardProps) {
	const percent = goalPercent(props.done, props.target);
	const unit = props.unit ?? "";
	const ratio = Math.max(0, Math.min(1, percent / 100));
	const left = props.deadline ? daysUntil(props.deadline) : null;
	const reached = props.done >= props.target;

	return (
		<View
			testID={props.testID ?? "goal-card"}
			role="group"
			accessibilityLabel={`目标 ${props.title}，已完成 ${num(props.done)} / ${num(props.target)}${unit ? ` ${unit}` : ""}，${percent}%`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 百分比角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="target" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<If when={!!props.deadline}>
						<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
							{props.deadline}
							<If when={left !== null}>{` · ${left! < 0 ? `已过 ${-left!} 天` : left === 0 ? "就是今天" : `还有 ${left} 天`}`}</If>
						</Text>
					</If>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: reached ? T.successSoft : T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: reached ? T.successSoftFg : T.accentSoftFg }}>
						{`${percent}%`}
					</Text>
				</View>
			</View>

			{/* 主数字 + 进度条：百分比由界面按 done / target 算出，模型没写 */}
			<View style={{ alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
				<Text style={{ ...PERCENT_NUM, color: reached ? T.successSoftFg : T.foreground }}>{percent}</Text>
				<Text style={{ ...PERCENT_UNIT, color: T.muted }}>
					{`已完成 ${num(props.done)} / ${num(props.target)}${unit ? ` ${unit}` : ""}`}
				</Text>
				<View style={{ alignSelf: "stretch", height: 8, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden", marginTop: 10 }}>
					<View style={{ width: `${ratio * 100}%`, height: "100%", borderRadius: 999, backgroundColor: reached ? T.success : T.accent }} />
				</View>
			</View>

			{/* 里程碑：只列已确认完成的打勾 */}
			<If when={(props.milestones?.length ?? 0) > 0}>
				<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
					<Each of={props.milestones ?? []} key={(m) => m.label}>
						{(m) => (
							<View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
								<Icons
									name={m().done ? "circle-check" : "circle"}
									size={13}
									color={m().done ? T.successSoftFg : T.muted}
								/>
								<Text
									style={{
										fontSize: 12.5,
										lineHeight: 18,
										color: m().done ? T.muted : T.foreground,
										flex: 1,
										minWidth: 0,
										numberOfLines: 1,
										textDecorationLine: m().done ? "line-through" : "none",
									}}
								>
									{m().label}
								</Text>
							</View>
						)}
					</Each>
				</View>
			</If>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="percent" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

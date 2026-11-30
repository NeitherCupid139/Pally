// BurnCard —— 运动消耗卡：活动、时长、体重 → 消耗热量。
//
// 数据由调用方给（任务结果里的 ```burn 围栏，见 `shared/ui/src/card-directive.ts`）：
// 活动类型 / 时长（分钟）/ 体重（kg）来自用户原话；**消耗热量不进围栏**——
// 本组件按内置 MET 表（代谢当量）算，模型不写「大约烧了 300 千卡」。
//
// 口径：kcal = MET × 体重(kg) × 时长(小时)（不含运动后过量氧耗的 EPOC 修正）。
// MET 值取自 Compendium of Physical Activities 的常见活动档，**只收录日常活动**，
// 围栏里的活动名必须命中内置表，否则整卡拒绝（同化学元素卡的先例：数据由本机出，
// 模型无从编造）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 内置活动表：键是围栏里的活动名，值是 MET 值与展示名。 */
export const BURN_ACTIVITIES: Record<string, { met: number; label: string }> = {
	walk: { met: 3.5, label: "步行" },
	"walk-fast": { met: 5.0, label: "快走" },
	run: { met: 8.3, label: "跑步" },
	cycle: { met: 6.8, label: "骑行" },
	swim: { met: 5.8, label: "游泳" },
	"strength": { met: 5.0, label: "力量训练" },
	yoga: { met: 2.5, label: "瑜伽" },
	hiit: { met: 8.0, label: "高强度间歇" },
	rope: { met: 11.8, label: "跳绳" },
	ball: { met: 6.5, label: "球类运动" },
	dance: { met: 5.0, label: "跳舞" },
	hike: { met: 6.0, label: "徒步" },
};

export interface BurnCardProps {
	/** 标题（「今天跑了多久」）。 */
	title?: string;
	/** 活动键（必须命中 BURN_ACTIVITIES）。 */
	activity: string;
	/** 时长（分钟，> 0）。 */
	minutes: number;
	/** 体重（kg，> 0）。 */
	weightKg: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 消耗推算（纯函数，复制文本与测试共用）。 */
export interface BurnReport {
	/** 活动展示名。 */
	label: string;
	/** MET 值。 */
	met: number;
	/** 消耗热量（千卡，四舍五入到整数）。 */
	kcal: number;
	/** 每分钟消耗（千卡，1 位小数）。 */
	kcalPerMin: number;
}

/** 消耗推算（纯函数）：活动未知返回 null。 */
export function burnReport(activity: string, minutes: number, weightKg: number): BurnReport | null {
	const hit = BURN_ACTIVITIES[activity];
	if (!hit) return null;
	const kcal = hit.met * weightKg * (minutes / 60);
	return {
		label: hit.label,
		met: hit.met,
		kcal: Math.round(kcal),
		kcalPerMin: Math.round((kcal / minutes) * 10) / 10,
	};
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

export function BurnCard(props: BurnCardProps) {
	const r = burnReport(props.activity, props.minutes, props.weightKg);
	return (
		<View
			testID={props.testID ?? "burn-card"}
			role="group"
			accessibilityLabel={`${r?.label ?? props.activity} ${props.minutes} 分钟消耗约 ${r?.kcal ?? 0} 千卡`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 活动 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.warningSoft }}>
					<Icons name="flame" size={18} color={T.warningSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "运动消耗"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${r?.label ?? props.activity} · ${props.minutes} 分钟 · ${props.weightKg} kg`}
					</Text>
				</View>
			</View>

			{/* 主行：消耗热量 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.warningSoft,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.warningSoftFg }}>消耗热量</Text>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
							<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.warningSoftFg }}>
								{r?.kcal ?? 0}
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.warningSoftFg }}>千卡</Text>
						</View>
					</View>
					<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.warningSoftFg }}>每分钟</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "600", color: T.warningSoftFg }}>
							{`${r?.kcalPerMin ?? 0} 千卡`}
						</Text>
					</View>
				</View>
			</View>

			{/* 口径行：MET 值 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary }}>
					<Icons name="activity" size={13} color={T.muted} />
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{`MET ${r?.met ?? 0} · 按体重与时长推算`}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="flame" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

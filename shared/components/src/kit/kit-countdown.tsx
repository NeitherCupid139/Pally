// CountdownCard —— 倒数日卡：目标日 + 剩余天数。
//
// 数据由调用方给（任务结果里的 ```countdown 围栏，见 `shared/ui/src/card-directive.ts`）：
// 日期来自用户原话（生日 / 考试 / 出发…），剩余天数由本组件按本地时区在渲染时
// **确定性**计算（今天归零、过去显示「已过去」），不引入任何编造值。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface CountdownCardProps {
	/** 倒数的事件名（「考研」「出发去东京」）。 */
	title: string;
	/** 目标日（本地时区 ISO `YYYY-MM-DD`）。 */
	date: string;
	/** 目标日的补充展示（「08:30 开考」）。 */
	time?: string;
	/** 角标（生日 / 截止 / 出发…）。 */
	tag?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const DAY_NUM: TextStyle = {
	fontSize: 44,
	lineHeight: 52,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -1,
};

const DAY_UNIT: TextStyle = {
	fontSize: 13,
	lineHeight: 20,
	fontWeight: "600",
};

/** 解析 `YYYY-MM-DD` 为本地日历日；非法（2 月 30 日等）返回 null。 */
function parseLocalDate(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
	if (!m) return null
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	const at = new Date(y, mo - 1, d);
	return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at : null;
}

/** 今天 0 点到目标 0 点的整天数（负 = 已过去）。 */
export function daysUntil(date: string, now: Date = new Date()): number | null {
	const target = parseLocalDate(date);
	if (!target) return null
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function CountdownCard(props: CountdownCardProps) {
	const left = daysUntil(props.date);
	const past = left !== null && left < 0;
	const today = left === 0;
	// 主数字：未来剩 N 天，过去已 N 天，今天就是 0。
	const num = left === null ? "—" : Math.abs(left);

	return (
		<View
			testID={props.testID ?? "countdown-card"}
			role="group"
			accessibilityLabel={`倒数日 ${props.title}，${props.date}${left === null ? "" : today ? "，就是今天" : past ? `，已过去 ${num} 天` : `，还有 ${num} 天`}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calendar-days" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						{props.date}
						<If when={!!props.time}>{` · ${props.time}`}</If>
					</Text>
				</View>
				<If when={!!props.tag}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0, maxWidth: 96 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: T.accentSoftFg }}>{props.tag}</Text>
					</View>
				</If>
			</View>

			<View style={{ alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 18 }}>
				<If when={today}>
					<Text style={{ ...DAY_NUM, color: T.accentSoftFg }}>今天</Text>
					<Text style={{ ...DAY_UNIT, color: T.muted }}>就是这一天</Text>
				</If>
				<If when={!today}>
					<Text style={{ ...DAY_NUM, color: past ? T.muted : T.foreground }}>{num}</Text>
					<Text style={{ ...DAY_UNIT, color: T.muted }}>{past ? `已过去 ${num} 天` : left === null ? "日期无效" : "天"}</Text>
				</If>
			</View>
		</View>
	);
}

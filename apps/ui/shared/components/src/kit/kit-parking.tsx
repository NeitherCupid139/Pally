// ParkingCard —— 停车费估算卡：停了多久、要付多少。
//
// 数据由调用方给（任务结果里的 ```parking 围栏，见 `shared/ui/src/card-directive.ts`）：
// 入场 / 出场时刻 / 每小时费率 / 免费分钟 / 封顶价都来自用户原话或停车场牌；
// **计费时长与金额不进围栏**——本组件在渲染时算，模型不写「14 块」。
//
// 口径：时长 = 出场 − 入场，出场早于入场按次日（跨夜）；免费时段先扣；
// 之后按半小时计费、不足半小时按半小时（向上取整）；封顶价给了就不超过它。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ParkingCardProps {
	/** 标题（「商场停车」）。 */
	title?: string;
	/** 入场时刻（24 小时制 HH:MM）。 */
	enter: string;
	/** 出场时刻（24 小时制 HH:MM；早于入场按次日）。 */
	exit: string;
	/** 每小时费率（元，0.5–200）。 */
	ratePerHour: number;
	/** 免费时长（分钟，0–240，缺省 0）。 */
	freeMinutes?: number;
	/** 单次封顶（元，可省）。 */
	cap?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数不带小数、小数最多两位。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
}

/** 时长展示：`3 小时 45 分`。 */
export function parkingDurationText(minutes: number): string {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	if (h === 0) return `${m} 分钟`;
	if (m === 0) return `${h} 小时`;
	return `${h} 小时 ${m} 分`;
}

export interface ParkingReport {
	/** 总时长（分钟）。 */
	minutes: number;
	/** 是否跨过午夜。 */
	overnight: boolean;
	/** 扣掉免费时段后的计费分钟。 */
	billableMinutes: number;
	/** 计费的半小时个数（向上取整）。 */
	units: number;
	/** 应付金额（元）。 */
	fee: number;
	/** 封顶是否生效。 */
	capped: boolean;
	/** 免费时长（分钟）。 */
	freeMinutes: number;
}

/** 停车费推算（纯函数，复制文本与测试共用）。 */
export function parkingReport(
	enter: string,
	exit: string,
	ratePerHour: number,
	freeMinutes?: number,
	cap?: number,
): ParkingReport | null {
	if (typeof enter !== "string" || !HH_MM.test(enter)) return null;
	if (typeof exit !== "string" || !HH_MM.test(exit)) return null;
	if (typeof ratePerHour !== "number" || !(ratePerHour >= 0.5) || ratePerHour > 200) return null;
	if (freeMinutes !== undefined && (typeof freeMinutes !== "number" || !Number.isInteger(freeMinutes) || freeMinutes < 0 || freeMinutes > 240)) return null;
	if (cap !== undefined && (typeof cap !== "number" || !(cap > 0) || cap > 20000)) return null;
	const toMin = (t: string) => {
		const parts = t.split(":");
		return Number(parts[0]) * 60 + Number(parts[1]);
	};
	const start = toMin(enter);
	const end = toMin(exit);
	const overnight = end < start;
	const minutes = overnight ? end + 1440 - start : end - start;
	if (minutes <= 0) return null;
	const free = freeMinutes ?? 0;
	const billable = Math.max(0, minutes - free);
	const units = Math.ceil(billable / 30);
	const raw = round2((units * ratePerHour) / 2);
	const fee = cap !== undefined ? Math.min(raw, round2(cap)) : raw;
	return {
		minutes,
		overnight,
		billableMinutes: billable,
		units,
		fee,
		capped: cap !== undefined && raw > cap,
		freeMinutes: free,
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

export function ParkingCard(props: ParkingCardProps) {
	const r = parkingReport(props.enter, props.exit, props.ratePerHour, props.freeMinutes, props.cap);
	return (
		<View
			testID={props.testID ?? "parking-card"}
			role="group"
			accessibilityLabel={`${props.enter} 到 ${props.exit}${r?.overnight ? "（次日）" : ""}，停车 ${r ? parkingDurationText(r.minutes) : "—"}，应付 ${r ? moneyText(r.fee) : "—"} 元`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 时段 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="car" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "停车费"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.enter} → ${props.exit}${r?.overnight ? "（次日）" : ""} · ¥${moneyText(props.ratePerHour)}/小时`}
					</Text>
				</View>
			</View>

			{/* 主行：应付金额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>应付停车费</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>¥</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.fee) : "—"}
						</Text>
					</View>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r
							? `停车 ${parkingDurationText(r.minutes)} · 计 ${r.units} 个半小时${r.capped ? " · 封顶价已生效" : ""}`
							: "时刻格式应为 HH:MM"}
					</Text>
				</View>
			</View>

			{/* 明细：免费 / 计费时长 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>免费时长</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.freeMinutes} 分钟` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>计费时长</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? parkingDurationText(r.billableMinutes) : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="car" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
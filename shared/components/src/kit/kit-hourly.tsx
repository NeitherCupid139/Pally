// HourlyCard —— 时薪换算卡：月薪折算成时薪（劳动法口径）。
//
// 数据由调用方给（任务结果里的 ```hourly 围栏，见 `shared/ui/src/card-directive.ts`）：
// 月薪（与可选的每天工时 / 每月工作天数）来自用户原话；**时薪与日薪不进围栏**
// ——本组件在渲染时算，模型不写「时薪 80 块」。
//
// 口径（劳动与社会保障部 2008 年 3 号文，月计薪天数 21.75 天）：日薪 = 月薪 ÷ 21.75，
// 时薪 = 日薪 ÷ 8；工时 / 天数用户给了才覆盖（每天工时 4–16、每月天数 1–31），
// 脚注明示 21.75 天是月计薪天的法定口径（年 365 天 − 104 天双休 ÷ 12）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface HourlyCardProps {
	/** 标题（「这份 offer」）。 */
	title?: string;
	/** 月薪（元，正数）。 */
	monthly: number;
	/** 每天工时（小时，4–16，缺省 8）。 */
	hoursPerDay?: number;
	/** 每月计薪天数（1–31，缺省 21.75）。 */
	daysPerMonth?: number;
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数不带小数、小数去尾零（同 kit-salary 的 moneyText）。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

export interface HourlyReport {
	/** 时薪（元）。 */
	hourly: number;
	/** 日薪（元）。 */
	daily: number;
	/** 实际用的每天工时（小时）。 */
	hoursPerDay: number;
	/** 实际用的月计薪天数。 */
	daysPerMonth: number;
	/** 时薪展示文本。 */
	hourlyText: string;
	/** 日薪展示文本。 */
	dailyText: string;
}

/** 时薪推算（纯函数，复制文本与测试共用）。缺省按 21.75 天 × 8 小时的法定口径。 */
export function hourlyReport(
	monthly: number,
	hoursPerDay?: number,
	daysPerMonth?: number,
): HourlyReport | null {
	if (typeof monthly !== "number" || !(monthly > 0) || monthly > 1e7) return null;
	const h = hoursPerDay ?? 8;
	const d = daysPerMonth ?? 21.75;
	if (typeof h !== "number" || !(h >= 4) || h > 16) return null;
	if (typeof d !== "number" || !(d >= 1) || d > 31) return null;
	const daily = monthly / d;
	const hourly = daily / h;
	return {
		hourly: round2(hourly),
		daily: round2(daily),
		hoursPerDay: h,
		daysPerMonth: d,
		hourlyText: moneyText(hourly),
		dailyText: moneyText(daily),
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

export function HourlyCard(props: HourlyCardProps) {
	const currency = props.currency ?? "¥";
	const r = hourlyReport(props.monthly, props.hoursPerDay, props.daysPerMonth);
	const custom = props.hoursPerDay !== undefined || props.daysPerMonth !== undefined;
	return (
		<View
			testID={props.testID ?? "hourly-card"}
			role="group"
			accessibilityLabel={`月薪 ${currency}${moneyText(props.monthly)}，时薪约 ${currency}${r?.hourlyText ?? "—"}，日薪 ${currency}${r?.dailyText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 月薪 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="alarm-clock" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "时薪换算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`月薪 ${currency}${moneyText(props.monthly)} · ${r ? `${r.daysPerMonth} 天 × ${r.hoursPerDay} 小时` : "—"}${custom ? "（按你说的）" : ""}`}
					</Text>
				</View>
			</View>

			{/* 主行：时薪 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>时薪约</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.hourlyText ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：日薪 / 每天多干一小时值多少 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>日薪</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r?.dailyText ?? "—"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>加班 1.5 倍时薪</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.hourly * 1.5) : "—"}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="alarm-clock" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

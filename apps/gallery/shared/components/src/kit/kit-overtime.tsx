// OvertimeCard —— 加班费卡：按法定倍数算加班工资。
//
// 数据由调用方给（任务结果里的 ```overtime 围栏，见 `shared/ui/src/card-directive.ts`）：
// 月薪（或直接给时薪）/ 加班小时数 / 加班类型来自用户原话；**加班费金额不进围栏**
// ——本组件在渲染时算，模型不写「应得 360 块」。
//
// 口径（《劳动法》第 44 条法定倍数）：平时 1.5、休息日 2（不能补休时）、
// 法定节假日 3；基数 = 月薪 ÷ 21.75 ÷ 8 的时薪。直接给时薪时以它为基数。
// 休息日按「不能安排补休」口径算 2 倍并在脚注明示。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 加班类型：workday 平时 / restday 休息日 / holiday 法定节假日。 */
export type OvertimeKind = "workday" | "restday" | "holiday";

/** 各类型的法定倍数与文案（纯常量，模型与 UI 同源）。 */
export const OVERTIME_MULTIPLIERS: Record<OvertimeKind, { x: number; label: string }> = {
	workday: { x: 1.5, label: "平时加班" },
	restday: { x: 2, label: "休息日加班" },
	holiday: { x: 3, label: "法定节假日加班" },
};

export interface OvertimeCardProps {
	/** 标题（「这个月的加班」）。 */
	title?: string;
	/** 月薪（元；没直接给时薪时用它折基数）。 */
	monthly?: number;
	/** 时薪（元；给了直接当基数，优先于 monthly）。 */
	hourly?: number;
	/** 加班小时数（0.5–1000）。 */
	hours: number;
	/** 加班类型（缺省 workday）。 */
	kind?: OvertimeKind;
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

export interface OvertimeReport {
	/** 折算用的时薪基数（元）。 */
	base: number;
	/** 法定倍数。 */
	multiplier: number;
	/** 加班费合计（元）。 */
	pay: number;
	/** 类型文案（「平时加班」）。 */
	kindLabel: string;
	/** 合计展示文本。 */
	payText: string;
	/** 三档倍数各自的加班费（1.5 / 2 / 3，同一未取整基数算，供转写对照）。 */
	rates: { x: number; pay: number }[];
}

/** 加班费推算（纯函数，复制文本与测试共用）。 */
export function overtimeReport(
	input: { monthly?: number; hourly?: number; hours: number; kind?: OvertimeKind },
): OvertimeReport | null {
	const { monthly, hourly, kind } = input;
	const hours = input.hours;
	if (typeof hours !== "number" || !(hours > 0) || hours > 1000) return null;
	if (kind !== undefined && !(kind in OVERTIME_MULTIPLIERS)) return null;
	let base: number;
	if (hourly !== undefined) {
		if (typeof hourly !== "number" || !(hourly > 0) || hourly > 10000) return null;
		base = hourly;
	} else if (monthly !== undefined) {
		if (typeof monthly !== "number" || !(monthly > 0) || monthly > 1e7) return null;
		// 基数 = 月薪 ÷ 21.75（计薪天）÷ 8（每天工时）的时薪。
		base = monthly / 21.75 / 8;
	} else {
		return null;
	}
	const m = OVERTIME_MULTIPLIERS[kind ?? "workday"];
	// 金额从**未取整**的基数算：base 只在展示时取整到分，中间取整会把误差放大进总额。
	return {
		base: round2(base),
		multiplier: m.x,
		pay: round2(base * m.x * hours),
		kindLabel: m.label,
		payText: moneyText(round2(base * m.x * hours)),
		rates: [1.5, 2, 3].map((x) => ({ x, pay: round2(base * x * hours) })),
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

export function OvertimeCard(props: OvertimeCardProps) {
	const currency = props.currency ?? "¥";
	const r = overtimeReport({ monthly: props.monthly, hourly: props.hourly, hours: props.hours, kind: props.kind });
	const fromHourly = props.hourly !== undefined;
	return (
		<View
			testID={props.testID ?? "overtime-card"}
			role="group"
			accessibilityLabel={`${r?.kindLabel ?? "加班"} ${props.hours} 小时，加班费约 ${currency}${r?.payText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 输入 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="clock" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "加班费"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${r?.kindLabel ?? "加班"} · ${props.hours} 小时${r ? ` · 基数 ${currency}${moneyText(r.base)}/时` : ""}`}
					</Text>
				</View>
			</View>

			{/* 主行：加班费合计 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{`按 ${r ? `${r.multiplier} 倍` : "—"}算应得`}
					</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.payText ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：三种倍数对照 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					{(["workday", "restday", "holiday"] as OvertimeKind[]).map((k) => (
						<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
							<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
								{OVERTIME_MULTIPLIERS[k].label}
							</Text>
							<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
								{`${r ? `${OVERTIME_MULTIPLIERS[k].x}×` : "—"} ${currency}${r ? moneyText(r.base * OVERTIME_MULTIPLIERS[k].x * props.hours) : ""}`}
							</Text>
						</View>
					))}
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="clock" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

// PowerCard —— 电费估算卡：一件电器一直开着，一个月要花多少电费。
//
// 数据由调用方给（任务结果里的 ```power 围栏，见 `shared/ui/src/card-directive.ts`）：
// 功率 / 每天使用小时 / 电价 / 台数都来自用户原话或工具结果；**耗电量与电费
// 不进围栏**——本组件在渲染时算，模型不写「一个月 72 块」。
//
// 口径：每天用电 = 功率 × 台数 × 小时 ÷ 1000；月按 30 天、年按 365 天；
// 电价缺省 0.6 元/度（居民第一档通行值）；碳排放按 0.5703 kg CO₂/度
// （2022 年全国电网平均排放因子，脚注明示）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface PowerCardProps {
	/** 标题（「空调开一晚」）。 */
	title?: string;
	/** 单台功率（瓦，1–20000）。 */
	watts: number;
	/** 每天使用小时（0.1–24，缺省 8）。 */
	hoursPerDay?: number;
	/** 电价（元/度，0.05–5，缺省 0.6）。 */
	pricePerKwh?: number;
	/** 台数（1–100，缺省 1）。 */
	count?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** 金额展示：整数不带小数、小数最多两位。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
}

/** 电量展示：小量保留两位、大量整数。 */
function kwhText(n: number): string {
	const r = round2(n);
	return n < 10 ? (Number.isInteger(r) ? r.toFixed(1) : String(r)) : String(Math.round(r));
}

export interface PowerReport {
	/** 每天用电（度）。 */
	kwhDay: number;
	/** 每月用电（度）。 */
	kwhMonth: number;
	/** 每年用电（度）。 */
	kwhYear: number;
	/** 每天电费（元）。 */
	costDay: number;
	/** 每月电费（元）。 */
	costMonth: number;
	/** 每年电费（元）。 */
	costYear: number;
	/** 每年碳排放（kg CO₂）。 */
	carbonYear: number;
	/** 是否用了缺省小时 / 电价 / 台数。 */
	estimated: boolean;
}

/** 电费推算（纯函数，复制文本与测试共用）。 */
export function powerReport(
	watts: number,
	hoursPerDay?: number,
	pricePerKwh?: number,
	count?: number,
): PowerReport | null {
	if (typeof watts !== "number" || !(watts >= 1) || watts > 20000) return null;
	if (hoursPerDay !== undefined && (typeof hoursPerDay !== "number" || !(hoursPerDay >= 0.1) || hoursPerDay > 24)) return null;
	if (pricePerKwh !== undefined && (typeof pricePerKwh !== "number" || !(pricePerKwh >= 0.05) || pricePerKwh > 5)) return null;
	if (count !== undefined && (typeof count !== "number" || !Number.isInteger(count) || !(count >= 1) || count > 100)) return null;
	const hours = hoursPerDay ?? 8;
	const price = pricePerKwh ?? 0.6;
	const n = count ?? 1;
	const kwhDay = (watts * n * hours) / 1000;
	const kwhMonth = kwhDay * 30;
	const kwhYear = kwhDay * 365;
	return {
		kwhDay: round2(kwhDay),
		kwhMonth: round2(kwhMonth),
		kwhYear: round2(kwhYear),
		costDay: round2(kwhDay * price),
		costMonth: round2(kwhMonth * price),
		costYear: round2(kwhYear * price),
		carbonYear: round1(kwhYear * 0.5703),
		estimated: hoursPerDay === undefined || pricePerKwh === undefined || count === undefined,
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

export function PowerCard(props: PowerCardProps) {
	const r = powerReport(props.watts, props.hoursPerDay, props.pricePerKwh, props.count);
	const hours = props.hoursPerDay ?? 8;
	const price = props.pricePerKwh ?? 0.6;
	const count = props.count ?? 1;
	return (
		<View
			testID={props.testID ?? "power-card"}
			role="group"
			accessibilityLabel={`${props.watts} 瓦${count > 1 ? ` × ${count} 台` : ""}每天 ${hours} 小时，每月电费约 ${r ? moneyText(r.costMonth) : "—"} 元`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 参数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="zap" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "电费估算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.watts} 瓦${count > 1 ? ` × ${count} 台` : ""} · 每天 ${hours} 小时 · ${price} 元/度`}
					</Text>
				</View>
			</View>

			{/* 主行：每月电费 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每月电费（按 30 天）</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>¥</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.costMonth) : "—"}
						</Text>
					</View>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{`约 ${r ? kwhText(r.kwhMonth) : "—"} 度 · 每天 ${r ? kwhText(r.kwhDay) : "—"} 度`}
					</Text>
				</View>
			</View>

			{/* 明细：每天 / 每年 / 碳排放 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每年电费</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `¥${moneyText(r.costYear)}` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每年碳排放</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.carbonYear} kg` : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="zap" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
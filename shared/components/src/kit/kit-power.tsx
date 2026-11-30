// PowerCard —— 电费估算卡：一件电器一直开着，一个月要花多少电费。
//
// 数据由调用方给（任务结果里的 ```power 围栏，见 `shared/ui/src/card-directive.ts`）：
// 功率 / 每天使用小时 / 电价 / 台数都来自用户原话或工具结果；**耗电量与电费
// 不进围栏**——本组件在渲染时算，模型不写「一个月 72 块」。
//
// 口径：每天用电 = 功率 × 台数 × 小时 ÷ 1000；月按 30 天、年按 365 天；
// 电价缺省 0.6 元/度（居民第一档通行值）；碳排放按 0.5703 kg CO₂/度
// （2022 年全国电网平均排放因子，脚注明示）。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

const AMBER = "#F59E0B";
const GREEN = "#16A34A";

export function PowerCard(props: PowerCardProps) {
	const medium = isMediumWidget(props.size);
	const r = powerReport(props.watts, props.hoursPerDay, props.pricePerKwh, props.count);
	const hours = props.hoursPerDay ?? 8;
	const price = props.pricePerKwh ?? 0.6;
	const count = props.count ?? 1;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const amberFg = () => (colorScheme() === "dark" ? "#FBBF24" : "#B45309");

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "电费估算"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(AMBER, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: amberFg() }}>
					{`${props.watts}W${count > 1 ? ` × ${count}` : ""}`}
				</Text>
			</View>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, color: T.muted }}>每月电费（按 30 天）</Text>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
				<Text style={{ fontSize: 20, lineHeight: 26, fontWeight: "600", color: T.muted }}>¥</Text>
				<Text
					style={{
						...WIDGET_NUM,
						fontSize: medium ? 46 : 42,
						lineHeight: medium ? 52 : 48,
						fontWeight: "600",
						letterSpacing: -1.8,
						color: T.foreground,
						numberOfLines: 1,
					}}
					adjustsFontSizeToFit
				>
					{r ? moneyText(r.costMonth) : "—"}
				</Text>
			</View>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
				{`约 ${r ? kwhText(r.kwhMonth) : "—"} 度 · 每天 ${hours} 小时`}
			</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "power-card"}
			role="group"
			accessibilityLabel={`${props.watts} 瓦${count > 1 ? ` × ${count} 台` : ""}每天 ${hours} 小时，每月电费约 ${r ? moneyText(r.costMonth) : "—"} 元`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{heroBlock}

						{/* 周期对照浅灰槽 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							{[
								["每天电费", r ? `¥${moneyText(r.costDay)}` : "—", r ? `${kwhText(r.kwhDay)} 度` : "—"],
								["每年电费", r ? `¥${moneyText(r.costYear)}` : "—", r ? `${kwhText(r.kwhYear)} 度` : "—"],
							].map(([cap, cost, kwh]) => (
								<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
									<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{cap}</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
										{cost}
									</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, color: T.muted }}>{kwh}</Text>
								</View>
							))}
						</View>

						{/* 底部电价与碳排 */}
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
							<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`${price} 元/度`}
							</Text>
							<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`年碳排 ${r ? `${r.carbonYear} kg` : "—"}`}
							</Text>
						</View>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 月电费大数字 + 电价口径 */}
				<View style={{ width: 232, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? `按 ${price} 元/度 · 0.5703 kg CO₂/度估算`}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：日 / 月 / 年用电明细 + 年碳排放 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between", gap: 8 }}>
					<View style={{ gap: 7 }}>
						{[
							["每天", r ? `${kwhText(r.kwhDay)} 度` : "—", r ? `¥${moneyText(r.costDay)}` : "—", false],
							["每月（30 天）", r ? `${kwhText(r.kwhMonth)} 度` : "—", r ? `¥${moneyText(r.costMonth)}` : "—", true],
							["每年（365 天）", r ? `${kwhText(r.kwhYear)} 度` : "—", r ? `¥${moneyText(r.costYear)}` : "—", false],
						].map(([period, kwh, cost, highlight]) => (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 10,
									paddingVertical: 9,
									paddingLeft: 10,
									paddingRight: 14,
									borderRadius: 12,
									backgroundColor: highlight ? widgetAlpha(AMBER, tintAlpha()) : T.hoverTint,
								}}
							>
								<View style={{ width: 3, height: 22, borderRadius: 2, backgroundColor: highlight ? AMBER : T.separatorTertiary }} />
								<Text style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 18, fontWeight: highlight ? "600" : "500", color: T.foreground }}>
									{period as string}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 12, lineHeight: 16, color: T.muted }}>
									{kwh as string}
								</Text>
								<Text style={{ ...WIDGET_NUM, width: 68, textAlign: "right", fontSize: 14.5, lineHeight: 19, fontWeight: "600", color: highlight ? amberFg() : T.foreground }}>
									{cost as string}
								</Text>
							</View>
						))}
					</View>

					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							paddingVertical: 9,
							paddingHorizontal: 12,
							borderRadius: 12,
							backgroundColor: widgetAlpha(GREEN, tintAlpha()),
						}}
					>
						<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "500", color: T.foreground }}>
							每年碳排放参考
						</Text>
						<Text style={{ ...WIDGET_NUM, fontSize: 13, lineHeight: 17, fontWeight: "600", color: GREEN }}>
							{r ? `${r.carbonYear} kg CO₂` : "—"}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

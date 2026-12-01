// FuelCard —— 油费卡：一趟行程要烧多少油、花多少钱。
//
// 数据由调用方给（任务结果里的 ```fuel 围栏，见 `shared/ui/src/card-directive.ts`）：
// 距离 / 油耗 / 油价都来自用户原话；**所需油量 / 总油费 / 每公里成本不进围栏**
// ——本组件在渲染时算，模型不写「大约 300 块」。
//
// 口径：油量 = 距离 × 油耗 ÷ 100；单价按「元 / 升」，币种只是展示符号。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface FuelCardProps {
	/** 标题（「自驾去杭州」）。 */
	title?: string;
	/** 单程距离（km）。 */
	distanceKm: number;
	/** 油耗（L/100km）。 */
	consumption: number;
	/** 油价（元/L）。 */
	price: number;
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 油费结果（纯函数，复制文本与测试共用）。 */
export interface FuelReport {
	/** 所需油量（L，1 位小数）。 */
	liters: number;
	/** 总油费（元，2 位小数）。 */
	cost: number;
	/** 每公里油费（元，2 位小数）。 */
	perKm: number;
	/** 每百公里油费（元，= 油耗 × 油价，2 位小数）。 */
	per100: number;
	/** 总油费的展示文本（带 2 位小数）。 */
	costText: string;
	/** 油量展示文本（最多 1 位小数）。 */
	litersText: string;
}

/** 油费推算（纯函数）：油量、总费用、每公里与每百公里成本。 */
export function fuelReport(distanceKm: number, consumption: number, price: number): FuelReport | null {
	if (!(distanceKm > 0) || !(consumption > 0) || !(price > 0)) return null;
	const liters = (distanceKm * consumption) / 100;
	const cost = liters * price;
	const round = (n: number, digits: number) => {
		const f = 10 ** digits;
		return Math.round(n * f) / f;
	};
	const fixed = (n: number, digits: number) => round(n, digits).toFixed(digits);
	return {
		liters: round(liters, 1),
		cost: round(cost, 2),
		perKm: round(cost / distanceKm, 2),
		per100: round(consumption * price, 2),
		costText: fixed(cost, 2),
		litersText: String(round(liters, 1)),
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

export function FuelCard(props: FuelCardProps) {
	const currency = props.currency ?? "¥";
	const r = fuelReport(props.distanceKm, props.consumption, props.price);
	return (
		<View
			testID={props.testID ?? "fuel-card"}
			role="group"
			accessibilityLabel={`行程 ${props.distanceKm} 公里，油耗 ${props.consumption}，约需 ${r?.litersText ?? 0} 升油，油费 ${currency}${r?.costText ?? 0}`}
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
					<Icons name="fuel" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "油费估算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.distanceKm} km · ${props.consumption} L/100km · ${currency}${props.price}/L`}
					</Text>
				</View>
			</View>

			{/* 主行：总油费 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>约需油费</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.costText ?? "0.00"}
						</Text>
					</View>
				</View>
			</View>

			{/* 油量 / 每公里 / 每百公里 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>所需油量</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${r?.litersText ?? 0} L`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每公里</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r?.perKm.toFixed(2) ?? "0.00"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每百公里</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r?.per100.toFixed(2) ?? "0.00"}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="fuel" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

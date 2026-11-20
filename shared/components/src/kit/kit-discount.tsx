// DiscountCard —— 折扣满减卡：原价打折 / 满减后实际付多少。
//
// 数据由调用方给（任务结果里的 ```discount 围栏，见 `shared/ui/src/card-directive.ts`）：
// 原价与折扣 / 满减参数来自用户原话；**折后价与省了多少不进围栏**——本组件在渲染
// 时算，模型不写「到手 349 元」。
//
// 口径：折扣 8 折 = 0.8（按 0..1 的小数进围栏）；满减是「满 threshold 减 off」，
// 每满可叠加（满 300 减 40，900 元减 120）。两类可同时给：先折扣后满减，
// 这也是电商通行顺序。叠加上限一次 ≤ 3 档满减。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 金额展示：整数不带小数，小数去掉尾零（349 / 349.5 / 349.55）。 */
function amountText(n: number): string {
	const r = Math.round(n * 100) / 100;
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

export interface DiscountTiers {
	/** 满（元）。 */
	threshold: number;
	/** 减（元）。 */
	off: number;
}

/** 折扣结果（纯函数，复制文本与测试共用）。 */
export interface DiscountReport {
	/** 打折后、满减前的小计。 */
	afterDiscount: number;
	/** 满减合计减免。 */
	tiersOff: number;
	/** 实付（折扣后 − 满减）。 */
	pay: number;
	/** 共省（原价 − 实付）。 */
	saved: number;
	/** 各档满减实际命中（与 tiers 对齐，0 = 没达到门槛）。 */
	tiersHit: number[];
}

/** 折扣与满减推算（纯函数）。 */
export function discountReport(
	original: number,
	discount: number | undefined,
	tiers: DiscountTiers[] | undefined,
): DiscountReport | null {
	if (typeof original !== "number" || !(original > 0)) return null;
	if (discount !== undefined && (typeof discount !== "number" || !(discount > 0) || discount > 1)) return null;
	if (tiers !== undefined) {
		if (!Array.isArray(tiers) || tiers.length > 3) return null;
		for (const tier of tiers) {
			if (!tier || typeof tier.threshold !== "number" || !(tier.threshold > 0)) return null;
			if (typeof tier.off !== "number" || !(tier.off > 0) || tier.off >= tier.threshold) return null;
		}
	}
	const rate = discount ?? 1;
	const afterDiscount = original * rate;
	const list = tiers ?? [];
	// 满减按「每满」可叠加：达到几轮门槛减几轮（floor 后至少 0 轮）。
	const tiersHit = list.map((tier) =>
		tier.threshold > 0 ? Math.floor(afterDiscount / tier.threshold) * tier.off : 0,
	);
	const tiersOff = tiersHit.reduce((sum, off) => sum + off, 0);
	const pay = Math.max(0, afterDiscount - tiersOff);
	return {
		afterDiscount,
		tiersOff,
		pay,
		saved: original - pay,
		tiersHit,
	};
}

export function DiscountCard(props: {
	/** 标题（「这件外套」）。 */
	title?: string;
	/** 原价（元）。 */
	original: number;
	/** 折扣（0.8 = 8 折；可省）。 */
	discount?: number;
	/** 满减（每满 threshold 减 off，最多 3 档；可省）。 */
	tiers?: DiscountTiers[];
	/** 币种符号（「¥」，缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const currency = props.currency ?? "¥";
	const r = discountReport(props.original, props.discount, props.tiers);
	const rate = props.discount ?? 1;
	const rateText = Number.isInteger(rate * 10) ? `${rate * 10} 折` : `${Math.round(rate * 100) / 10} 折`;
	return (
		<View
			testID={props.testID ?? "discount-card"}
			role="group"
			accessibilityLabel={`原价 ${currency}${props.original}${props.discount !== undefined ? `，打 ${rateText}` : ""}，实付 ${r ? amountText(r.pay) : "—"}，省 ${r ? amountText(r.saved) : "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="ticket-percent" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "到手价"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{props.discount !== undefined
							? `原价 ${currency}${amountText(props.original)} · ${rateText}`
							: `原价 ${currency}${amountText(props.original)}`}
					</Text>
				</View>
			</View>

			{/* 主行：实付大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>实付</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? amountText(r.pay) : "—"}
						</Text>
						<If when={r !== null && r.tiersOff > 0}>
							<Text style={{ fontSize: 12, lineHeight: 16, color: T.accentSoftFg }}>
								{`（已减 ${currency}${amountText(r!.tiersOff)}）`}
							</Text>
						</If>
					</View>
				</View>
			</View>

			{/* 明细：省了多少 + 打折后小计 + 满减各档 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.dangerSoftFg, flex: 1, minWidth: 0 }}>
						{"共省"}
					</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.dangerSoftFg, flexShrink: 0 }}>
						{r ? `${currency}${amountText(r.saved)}` : "—"}
					</Text>
				</View>
				<If when={props.discount !== undefined}>
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0 }}>
							{`打 ${rateText} 后`}
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
							{r ? `${currency}${amountText(r.afterDiscount)}` : "—"}
						</Text>
					</View>
				</If>
				{(props.tiers ?? []).map((tier, i) => (
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{`满 ${amountText(tier.threshold)} 减 ${amountText(tier.off)}`}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
							{r && r.tiersHit[i] > 0 ? `× ${Math.round((r.tiersHit[i] / tier.off) * 100) / 100} 轮` : "未达门槛"}
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: r && r.tiersHit[i] > 0 ? T.foreground : T.muted, flexShrink: 0 }}>
							{r ? `− ${currency}${amountText(r.tiersHit[i])}` : "—"}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="ticket-percent" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

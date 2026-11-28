// DiscountCard —— 折扣满减卡：原价 ⇄ 到手实付，由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```discount 围栏，见 `shared/ui/src/card-directive.ts`）：
// 原价与折扣 / 满减参数来自用户原话；**折后价与省了多少不进围栏**——本组件在渲染时算。

import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

function amountText(n: number): string {
	const r = Math.round(n * 100) / 100;
	const str = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
	const [int, dec] = str.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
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

	const ruleParts: string[] = [];
	if (props.discount !== undefined) ruleParts.push(rateText);
	if (props.tiers && props.tiers.length > 0) {
		ruleParts.push(props.tiers.map((t) => `满${t.threshold}减${t.off}`).join(" · "));
	}
	const effPct = r && props.original > 0 ? Math.round((r.pay / props.original) * 100) / 10 : 10;

	return (
		<SwapCard
			testID={props.testID ?? "discount-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`原价 ${currency}${props.original}${props.discount !== undefined ? `，打 ${rateText}` : ""}，实付 ${r ? amountText(r.pay) : "—"}，省 ${r ? amountText(r.saved) : "—"}`}
			from={() => ({
				label: props.title ? `${props.title} · 原价` : "原价",
				value: `${currency}${amountText(props.original)}`,
				subtitle: ruleParts.length > 0 ? ruleParts.join(" · ") : "无叠加优惠",
				badge: { code: "原价", symbol: currency, bg: "#71717A" },
			})}
			to={() => ({
				label: "到手实付",
				value: r ? `${currency}${amountText(r.pay)}` : "—",
				subtitle:
					props.note ??
					(r ? `共省 ${currency}${amountText(r.saved)} · 折合 ${effPct} 折` : "—"),
				badge: { code: "折后", symbol: "%", bg: "#E11D48" },
			})}
		/>
	);
}

// FxCard —— 汇率换算卡：由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```fx 围栏，见 `shared/ui/src/card-directive.ts`）：
// 模型只写请求形状（货币对 + 金额），汇率数值由 CLI 取 ECB 参考汇率补全
// （`apps/cli/src/fx.rs`）。点击中央圆钮可本地翻转兑换方向。

import { SwapCard, swapBadgeColor, type SwapBadge } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

export type FxVariant = 1 | 2 | 3;

export interface FxCardProps {
	/** 源货币 / 资产代码（如 USD、BTC）。 */
	from: string;
	/** 目标货币 / 资产代码（如 CNY、HYPE）。 */
	to: string;
	/** 换算金额。 */
	amount: number;
	/** 换算结果。 */
	converted: number;
	/** 1 源货币兑目标货币的汇率。 */
	rate: number;
	/** 汇率日期（ECB 发布日；缺省不显示）。 */
	date?: string;
	/** 上卡角标文案（默认「支付」）。 */
	payLabel?: string;
	/** 下卡角标文案（默认「获得」）。 */
	receiveLabel?: string;
	/** 上卡底部辅助说明（缺省自动展示换算汇率）。 */
	fromSubtitle?: string;
	/** 下卡底部辅助说明（缺省自动展示反向汇率或参考日期）。 */
	toSubtitle?: string;
	/** 兼容保留字段（统一采用双卡兑换样式）。 */
	variant?: FxVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

interface CurrencyBadgePreset {
	bg: string;
	fg: string;
	symbol: string;
}

const CURRENCY_BADGES: Record<string, CurrencyBadgePreset> = {
	BTC: { bg: "#F7931A", fg: "#FFFFFF", symbol: "₿" },
	ETH: { bg: "#627EEA", fg: "#FFFFFF", symbol: "Ξ" },
	HYPE: { bg: "#0D2B26", fg: "#97FCE4", symbol: "∞" },
	USDT: { bg: "#26A17B", fg: "#FFFFFF", symbol: "₮" },
	USDC: { bg: "#2775CA", fg: "#FFFFFF", symbol: "$" },
	SOL: { bg: "#141418", fg: "#14F195", symbol: "S" },
	USD: { bg: "#16A34A", fg: "#FFFFFF", symbol: "$" },
	CNY: { bg: "#E11D48", fg: "#FFFFFF", symbol: "¥" },
	RMB: { bg: "#E11D48", fg: "#FFFFFF", symbol: "¥" },
	EUR: { bg: "#2563EB", fg: "#FFFFFF", symbol: "€" },
	GBP: { bg: "#7C3AED", fg: "#FFFFFF", symbol: "£" },
	JPY: { bg: "#EA580C", fg: "#FFFFFF", symbol: "¥" },
	HKD: { bg: "#0891B2", fg: "#FFFFFF", symbol: "$" },
	KRW: { bg: "#4F46E5", fg: "#FFFFFF", symbol: "₩" },
	SGD: { bg: "#059669", fg: "#FFFFFF", symbol: "$" },
	AUD: { bg: "#0284C7", fg: "#FFFFFF", symbol: "$" },
	CAD: { bg: "#DC2626", fg: "#FFFFFF", symbol: "$" },
	CHF: { bg: "#DC2626", fg: "#FFFFFF", symbol: "₣" },
	TWD: { bg: "#0D9488", fg: "#FFFFFF", symbol: "$" },
};

function badgeFor(code: string): SwapBadge {
	const upper = code.trim().toUpperCase();
	const preset = CURRENCY_BADGES[upper];
	if (preset) return { code: upper, ...preset };
	return {
		code: upper,
		bg: swapBadgeColor(upper),
		fg: "#FFFFFF",
		symbol: upper.slice(0, 1) || "$",
	};
}

/** 金额格式化：整数去尾零，小数保留合适精度并加千分位。 */
function formatAmount(n: number): string {
	if (!Number.isFinite(n)) return "0";
	const abs = Math.abs(n);
	let fixed: string;
	if (Number.isInteger(n)) {
		fixed = String(n);
	} else if (abs < 1) {
		fixed = n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
	} else if (abs < 1000) {
		fixed = n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
		const parts = fixed.split(".");
		if (parts[1] && parts[1].length === 1) fixed = `${parts[0]}.${parts[1]}0`;
	} else {
		fixed = n.toFixed(2);
	}
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 汇率显示：保留 4 位有效小数。 */
function formatRate(n: number): string {
	if (!Number.isFinite(n) || n <= 0) return "—";
	return n >= 100 ? n.toFixed(2) : n.toFixed(4);
}

export function FxCard(props: FxCardProps) {
	const fromCode = props.from.trim().toUpperCase();
	const toCode = props.to.trim().toUpperCase();
	const invRate = props.rate > 0 ? 1 / props.rate : 0;

	return (
		<SwapCard
			testID={props.testID ?? "fx-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`汇率 ${fromCode} 兑 ${toCode}，${formatAmount(props.amount)} 兑换 ${formatAmount(props.converted)}`}
			from={() => ({
				label: props.payLabel ?? "支付",
				value: formatAmount(props.amount),
				subtitle: props.fromSubtitle ?? `1 ${fromCode} = ${formatRate(props.rate)} ${toCode}`,
				badge: badgeFor(fromCode),
			})}
			to={() => ({
				label: props.receiveLabel ?? "获得",
				value: formatAmount(props.converted),
				subtitle:
					props.toSubtitle ??
					(props.date ? `参考汇率 · ${props.date}` : `1 ${toCode} = ${formatRate(invRate)} ${fromCode}`),
				badge: badgeFor(toCode),
			})}
		/>
	);
}

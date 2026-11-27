// FxCard —— 汇率换算卡：上下双白卡 + 中央悬浮切换圆钮 + 货币徽章胶囊。
//
// 数据由调用方给（任务结果里的 ```fx 围栏，见 `shared/ui/src/card-directive.ts`）：
// 模型只写请求形状（货币对 + 金额），汇率数值由 CLI 取 ECB 参考汇率补全
// （`apps/cli/src/fx.rs`）。组件默认按给定方向展示，点击中间圆钮可本地翻转
// 兑换方向（附带顺滑旋转反馈）。

import {
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type TextStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK, TDuration, TEase } from "./motion";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.03), 0 2px 10px -2px rgba(0,0,0,0.04)";

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

interface CurrencyBadgeStyle {
	bg: string;
	fg: string;
	symbol: string;
}

const CURRENCY_BADGES: Record<string, CurrencyBadgeStyle> = {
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

const FALLBACK_COLORS = [
	"#2563EB",
	"#16A34A",
	"#EA580C",
	"#7C3AED",
	"#0891B2",
	"#E11D48",
];

function badgeFor(code: string): CurrencyBadgeStyle {
	const upper = code.trim().toUpperCase();
	if (CURRENCY_BADGES[upper]) return CURRENCY_BADGES[upper];
	let hash = 0;
	for (let i = 0; i < upper.length; i++) hash = (hash * 31 + upper.charCodeAt(i)) | 0;
	const bg = FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length]!;
	return { bg, fg: "#FFFFFF", symbol: upper.slice(0, 1) || "$" };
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

/** 货币 / 资产胶囊（圆标 + 代码）。 */
function CurrencyPill(props: { code: () => string }) {
	const badge = () => badgeFor(props.code());
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 7,
				height: 34,
				paddingLeft: 5,
				paddingRight: 12,
				borderRadius: 999,
				backgroundColor: T.defaultBg,
				flexShrink: 0,
			}}
		>
			<View
				style={{
					width: 24,
					height: 24,
					borderRadius: 12,
					backgroundColor: badge().bg,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Text
					style={{
						fontSize: 13,
						lineHeight: 15,
						fontWeight: "700",
						color: badge().fg,
					}}
				>
					{badge().symbol}
				</Text>
			</View>
			<Text
				style={{
					fontSize: 14,
					lineHeight: 18,
					fontWeight: "600",
					letterSpacing: 0.2,
					color: T.foreground,
				}}
			>
				{props.code().toUpperCase()}
			</Text>
		</View>
	);
}

/** 单侧兑换面卡（上卡 / 下卡共用同一套版式）。 */
function SwapPane(props: {
	label: string;
	value: () => string;
	subtitle: () => string;
	code: () => string;
	medium: boolean;
}) {
	return (
		<View
			style={{
				flex: 1,
				borderRadius: props.medium ? 26 : 24,
				backgroundColor: T.surface,
				boxShadow: CARD_SHADOW,
				paddingHorizontal: props.medium ? 24 : 20,
				paddingVertical: props.medium ? 18 : 16,
				justifyContent: "space-between",
			}}
		>
			<Text
				style={{
					fontSize: props.medium ? 14 : 13,
					lineHeight: 18,
					fontWeight: "500",
					color: T.muted,
				}}
			>
				{props.label}
			</Text>

			<View
				style={{
					flexDirection: "row",
					alignItems: "flex-end",
					justifyContent: "space-between",
					gap: 12,
				}}
			>
				<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
					<Text
						style={{
							...NUM,
							fontSize: props.medium ? 36 : 30,
							lineHeight: props.medium ? 40 : 34,
							fontWeight: "600",
							letterSpacing: -1.1,
							color: T.foreground,
							numberOfLines: 1,
						}}
						adjustsFontSizeToFit
					>
						{props.value()}
					</Text>
					<Text
						style={{
							...NUM,
							fontSize: props.medium ? 13.5 : 12.5,
							lineHeight: 17,
							color: T.muted,
							numberOfLines: 1,
						}}
					>
						{props.subtitle()}
					</Text>
				</View>

				<CurrencyPill code={props.code} />
			</View>
		</View>
	);
}

export function FxCard(props: FxCardProps) {
	const medium = isMediumWidget(props.size);
	const frame = widgetFrameStyle(props.size, props.width);
	const swapped = signal(false);
	const spin = createAnimatedValue(0);

	effect(() => {
		const target = swapped() ? 1 : 0;
		if (reduceMotion()) {
			spin.set(target);
			return;
		}
		void spin.timing(target, { duration: TDuration.fast, easing: TEase.smoothOut });
	});

	const arrowRotate = spin.interpolate({
		inputRange: [0, 1],
		outputRange: ["180deg", "0deg"],
	});

	const topCode = () => (swapped() ? props.to : props.from);
	const bottomCode = () => (swapped() ? props.from : props.to);
	const topAmount = () => (swapped() ? props.converted : props.amount);
	const bottomAmount = () => (swapped() ? props.amount : props.converted);
	const activeRate = () =>
		swapped() ? (props.rate > 0 ? 1 / props.rate : 0) : props.rate;

	const topSubtitle = () => {
		if (!swapped() && props.fromSubtitle) return props.fromSubtitle;
		if (swapped() && props.toSubtitle) return props.toSubtitle;
		return `1 ${topCode().toUpperCase()} = ${formatRate(activeRate())} ${bottomCode().toUpperCase()}`;
	};

	const bottomSubtitle = () => {
		if (!swapped() && props.toSubtitle) return props.toSubtitle;
		if (swapped() && props.fromSubtitle) return props.fromSubtitle;
		if (props.date) return `参考汇率 · ${props.date}`;
		const inv = activeRate() > 0 ? 1 / activeRate() : 0;
		return `1 ${bottomCode().toUpperCase()} = ${formatRate(inv)} ${topCode().toUpperCase()}`;
	};

	const accessibility = () =>
		`汇率 ${topCode()} 兑 ${bottomCode()}，${formatAmount(topAmount())} 兑换 ${formatAmount(bottomAmount())}`;

	return (
		<View
			testID={props.testID ?? "fx-card"}
			role="group"
			accessibilityLabel={accessibility()}
			style={{
				...frame,
				position: "relative",
				flexDirection: "column",
				gap: 6,
				overflow: "visible",
			}}
		>
			<SwapPane
				label={props.payLabel ?? "支付"}
				value={() => formatAmount(topAmount())}
				subtitle={topSubtitle}
				code={topCode}
				medium={medium}
			/>

			<SwapPane
				label={props.receiveLabel ?? "获得"}
				value={() => formatAmount(bottomAmount())}
				subtitle={bottomSubtitle}
				code={bottomCode}
				medium={medium}
			/>

			{/* 中央悬浮切换圆钮：压在两张白卡的 6pt 缝隙正中，点击翻转方向 */}
			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					top: 0,
					bottom: 0,
					alignItems: "center",
					justifyContent: "center",
					pointerEvents: "box-none",
				}}
			>
				<Button
					onPress={() => swapped.update((v) => !v)}
					accessibilityLabel="翻转兑换方向"
					style={{
						width: 42,
						height: 42,
						borderRadius: 21,
						backgroundColor: T.defaultBg,
						borderWidth: 3,
						borderColor: T.background,
						alignItems: "center",
						justifyContent: "center",
						cursor: "pointer",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={{ backgroundColor: T.defaultHover }}
					activeStyle={{ transform: [{ scale: 0.93 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<View style={{ transform: [{ rotate: arrowRotate }] }}>
						<Icons name="arrow-up" size={18} weight={2.2} color={T.foreground} />
					</View>
				</Button>
			</View>
		</View>
	);
}

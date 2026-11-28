// SwapCard —— 双向换算原型卡：上下双白卡 + 中央悬浮翻转圆钮 + 徽章胶囊。
//
// 从 FxCard 抽象出的通用动态原型组件，支持任意「A ⇄ B」双向换算与多目标切换：
// 汇率（FxCard）、单位换算（ConvertCard）、进制（RadixCard）、Base64（Base64Card）、
// 时间戳（EpochCard）、中文数字（NumCnCard）、价税分离（VatCard）、折扣（DiscountCard）、
// 倍速播放（PlaybackCard）等均作为薄适配层由此原型动态派生。

import {
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK, TDuration, TEase } from "./motion";
import { WIDGET_NUM, isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface SwapBadge {
	/** 胶囊短代码（如 USD、kg、HEX、B64、1.5×）。 */
	code: string;
	/** 圆标符号（1–2 字符，如 $、¥、#、⇄）。 */
	symbol: string;
	/** 圆标背景色。 */
	bg: string;
	/** 圆标前景色（缺省 #FFFFFF）。 */
	fg?: string;
}

export interface SwapSide {
	/** 角标文案（如「支付」「获得」「原值」「换算」）。 */
	label: string;
	/** 主读数（大号展示，自动缩字防溢出）。 */
	value: string;
	/** 底部辅助说明（汇率、公式、差额、字节数等）。 */
	subtitle?: string;
	/** 右侧徽章胶囊。 */
	badge: SwapBadge;
	/** 是否使用等宽字体（适合进制、Base64、时间戳）。 */
	mono?: boolean;
	/** 可选：点击胶囊时切换下一档（多目标派生卡用）。 */
	onBadgePress?: () => void;
	/** 可选：可切换档位总数（>1 时显示切换指示）。 */
	badgeCount?: number;
}

export interface SwapCardProps {
	/** 源侧（默认在上卡）数据，传函数支持响应式更新。 */
	from: () => SwapSide;
	/** 目标侧（默认在下卡）数据，传函数支持响应式更新。 */
	to: () => SwapSide;
	/** 是否允许点击中央圆钮翻转上下两侧（默认 true）。 */
	swappable?: boolean;
	/** 翻转后回调（可选）。 */
	onSwapChange?: (swapped: boolean) => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

const SWAP_PANE_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.9), 0 0 0 1px rgba(0,0,0,0.05), 0 8px 20px -4px rgba(0,0,0,0.07), 0 1px 3px rgba(0,0,0,0.04)";

const FALLBACK_COLORS = [
	"#2563EB",
	"#16A34A",
	"#EA580C",
	"#7C3AED",
	"#0891B2",
	"#E11D48",
];

/** 按短代码稳定哈希出圆标色（未在预设表中的单位/货币兜底用）。 */
export function swapBadgeColor(code: string): string {
	const key = code.trim().toUpperCase();
	let hash = 0;
	for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
	return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length]!;
}

/** 右侧徽章胶囊：圆标 + 代码；若绑定 onBadgePress 则可点击切换档位。 */
function SwapBadgePill(props: {
	badge: () => SwapBadge;
	onPress?: () => void;
	count?: number;
}) {
	const interactive = !!props.onPress && (props.count ?? 0) > 1;
	const inner = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 7,
				height: 34,
				paddingLeft: 5,
				paddingRight: interactive ? 10 : 12,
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
					backgroundColor: props.badge().bg,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Text
					style={{
						fontSize: props.badge().symbol.length > 1 ? 10 : 12.5,
						lineHeight: 15,
						fontWeight: "700",
						color: props.badge().fg ?? "#FFFFFF",
					}}
				>
					{props.badge().symbol}
				</Text>
			</View>
			<Text
				style={{
					fontSize: 13.5,
					lineHeight: 18,
					fontWeight: "600",
					letterSpacing: 0.2,
					color: T.foreground,
					numberOfLines: 1,
				}}
			>
				{props.badge().code}
			</Text>
			<If when={interactive}>
				<Icons name="chevron-down" size={12} color={T.muted} />
			</If>
		</View>
	);

	if (!interactive) return inner;

	return (
		<Button
			onPress={props.onPress}
			accessibilityLabel={`切换目标，当前 ${props.badge().code}`}
			style={{
				borderRadius: 999,
				cursor: "pointer",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ opacity: 0.88 }}
			activeStyle={{ transform: [{ scale: 0.96 }] }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			{inner}
		</Button>
	);
}

/** 单侧换算白卡（上卡 / 下卡共用同一套版式）。 */
function SwapPane(props: { side: () => SwapSide; medium: boolean }) {
	const s = () => props.side();
	const isLong = () => s().value.length > 12;
	const fontSize = () => {
		if (isLong()) return props.medium ? 24 : 20;
		return props.medium ? 36 : 30;
	};
	const lineHeight = () => {
		if (isLong()) return props.medium ? 30 : 25;
		return props.medium ? 40 : 34;
	};

	return (
		<View
			style={{
				flex: 1,
				borderRadius: props.medium ? 26 : 24,
				backgroundColor: T.surface,
				boxShadow: SWAP_PANE_SHADOW,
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
					numberOfLines: 1,
				}}
			>
				{s().label}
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
							...WIDGET_NUM,
							...(s().mono ? { fontFamily: "monospace" } : {}),
							fontSize: fontSize(),
							lineHeight: lineHeight(),
							fontWeight: "600",
							letterSpacing: isLong() ? -0.4 : -1.1,
							color: T.foreground,
							numberOfLines: 1,
						}}
						adjustsFontSizeToFit
					>
						{s().value}
					</Text>
					<If when={!!s().subtitle}>
						<Text
							style={{
								...WIDGET_NUM,
								fontSize: props.medium ? 13.5 : 12.5,
								lineHeight: 17,
								color: T.muted,
								numberOfLines: 1,
							}}
						>
							{s().subtitle}
						</Text>
					</If>
				</View>

				<SwapBadgePill
					badge={() => s().badge}
					onPress={s().onBadgePress}
					count={s().badgeCount}
				/>
			</View>
		</View>
	);
}

export function SwapCard(props: SwapCardProps) {
	const medium = isMediumWidget(props.size);
	const frame = widgetFrameStyle(props.size, props.width);
	const swappable = props.swappable ?? true;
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

	const topSide = () => (swapped() ? props.to() : props.from());
	const bottomSide = () => (swapped() ? props.from() : props.to());

	const toggleSwap = () => {
		if (!swappable) return;
		const next = !swapped();
		swapped.set(next);
		props.onSwapChange?.(next);
	};

	return (
		<View
			testID={props.testID ?? "swap-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${topSide().label} ${topSide().value} 换算 ${bottomSide().value}`}
			style={{
				...frame,
				position: "relative",
				flexDirection: "column",
				gap: 6,
				overflow: "visible",
			}}
		>
			<SwapPane side={topSide} medium={medium} />
			<SwapPane side={bottomSide} medium={medium} />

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
					onPress={toggleSwap}
					accessibilityLabel="翻转换算方向"
					style={{
						width: 42,
						height: 42,
						borderRadius: 21,
						backgroundColor: T.defaultBg,
						borderWidth: 3,
						borderColor: T.background,
						alignItems: "center",
						justifyContent: "center",
						cursor: swappable ? "pointer" : "default",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={swappable ? { backgroundColor: T.defaultHover } : undefined}
					activeStyle={swappable ? { transform: [{ scale: 0.93 }] } : undefined}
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

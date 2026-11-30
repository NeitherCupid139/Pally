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
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK, TDuration, TEase } from "./motion";
import { WIDGET_NUM, isMediumWidget, widgetAlpha, widgetFrameStyle, widgetPalette, widgetSurfaceStyle, type WidgetPalette, type WidgetSizeInput, type WidgetSurface } from "./kit-widget";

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

export interface SwapCompareOption {
	name: string;
	price?: string;
	badge?: string;
	recommended?: boolean;
	metrics: { label: string; value: string; highlight?: boolean }[];
}

export interface SwapCardProps {
	/** 源侧（默认在上卡）数据，传函数支持响应式更新（flip 形态用）。 */
	from?: () => SwapSide;
	/** 目标侧（默认在下卡）数据，传函数支持响应式更新（flip 形态用）。 */
	to?: () => SwapSide;
	/** 是否允许点击中央圆钮翻转上下两侧（默认 true）。 */
	swappable?: boolean;
	/** 翻转后回调（可选）。 */
	onSwapChange?: (swapped: boolean) => void;
	/** 视觉变体：flip（上下双白卡翻转）/ split（左右双白卡对照）/ columns（多方案横向对比）。 */
	variant?: "flip" | "stack" | "split" | "columns";
	/** columns 形态：标题、副标题、多方案列表与结论。 */
	title?: string;
	subtitle?: string;
	accent?: string;
	options?: SwapCompareOption[];
	verdict?: string;
	/** 兼容保留字段（默认统一纯白 light）。 */
	surface?: WidgetSurface;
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
	palette: () => WidgetPalette;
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
				backgroundColor: props.palette().pillBg,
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
					color: props.palette().fg,
					numberOfLines: 1,
				}}
			>
				{props.badge().code}
			</Text>
			<If when={interactive}>
				<Icons name="chevron-down" size={12} color={props.palette().muted} />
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

/** 单侧换算卡（上卡 / 下卡或左卡 / 右卡共用同一套版式）。 */
function SwapPane(props: { side: () => SwapSide; medium: boolean; palette: () => WidgetPalette; forceMono?: boolean }) {
	const s = () => props.side();
	const p = () => props.palette();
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
				backgroundColor: p().bg,
				boxShadow: p().isDark ? p().cardShadow : SWAP_PANE_SHADOW,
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
					color: p().muted,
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
							...(s().mono || props.forceMono || p().mono ? { fontFamily: "monospace" } : {}),
							fontSize: fontSize(),
							lineHeight: lineHeight(),
							fontWeight: "600",
							letterSpacing: isLong() ? -0.4 : -1.1,
							color: p().fg,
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
								color: p().muted,
								numberOfLines: 1,
							}}
						>
							{s().subtitle}
						</Text>
					</If>
				</View>

				<SwapBadgePill
					badge={() => s().badge}
					palette={p}
					onPress={s().onBadgePress}
					count={s().badgeCount}
				/>
			</View>
		</View>
	);
}

export function SwapCard(props: SwapCardProps) {
	const medium = isMediumWidget(props.size);

	// columns 变体：纯白多方案横向对比（融合 CompareCard）
	if (props.variant === "columns" || (props.options && props.options.length > 0 && !props.from)) {
		const accent = props.accent ?? T.accent;
		const visibleOptions = (props.options ?? []).slice(0, medium ? 3 : 2);
		const defaultIdx = Math.max(0, visibleOptions.findIndex((o) => o.recommended));
		const selectedIdx = signal(visibleOptions.length > 0 ? defaultIdx : -1);
		const moveSelection = (delta: number) => {
			if (visibleOptions.length === 0) return;
			const cur = selectedIdx() < 0 ? (delta > 0 ? -1 : 0) : selectedIdx();
			selectedIdx.set(((cur + delta) % visibleOptions.length + visibleOptions.length) % visibleOptions.length);
		};

		return (
			<View
				testID={props.testID ?? "swap-compare-card"}
				role="group"
				accessibilityLabel={props.accessibilityLabel ?? props.title ?? "方案对比"}
				style={{
					...widgetSurfaceStyle(props.size, props.width),
					padding: medium ? 20 : 16,
					justifyContent: "space-between",
					gap: 12,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1, flexShrink: 1 }}>
						{props.title ?? "方案对比"}
					</Text>
					<If when={!!props.subtitle}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1, flexShrink: 0 }}>
							{props.subtitle}
						</Text>
					</If>
				</View>

				<View
					focusable
					onKeyDown={(e: any) => {
						if (e.key === "ArrowRight" || e.key === "Right") moveSelection(1);
						else if (e.key === "ArrowLeft" || e.key === "Left") moveSelection(-1);
						else if (e.key === "Home" && visibleOptions.length > 0) selectedIdx.set(0);
						else if (e.key === "End" && visibleOptions.length > 0) selectedIdx.set(visibleOptions.length - 1);
					}}
					style={{ flex: 1, flexDirection: "row", gap: 10, minHeight: 0 }}
				>
					{visibleOptions.map((opt, idx) => {
						const isSel = () => selectedIdx() === idx;
						return (
							<Button
								role="option"
								accessibilityLabel={`${opt.name}${opt.price ? ` ${opt.price}` : ""}`}
								selected={isSel()}
								onPress={() => selectedIdx.set(idx)}
								style={{
									flex: 1,
									minWidth: 0,
									padding: 12,
									borderRadius: 16,
									backgroundColor: isSel() ? widgetAlpha(accent, 0.08) : T.hoverTint,
									borderWidth: 1.5,
									borderColor: isSel() ? accent : "transparent",
									justifyContent: "space-between",
									gap: 8,
								}}
							>
								<View style={{ gap: 3 }}>
									<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
										<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, numberOfLines: 1, flexShrink: 1 }}>
											{opt.name}
										</Text>
										<If when={!!opt.badge || !!opt.recommended}>
											<View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: widgetAlpha(accent, 0.14), flexShrink: 0 }}>
												<Text style={{ fontSize: 9.5, lineHeight: 12, fontWeight: "700", color: accent }}>
													{opt.badge ?? "推荐"}
												</Text>
											</View>
										</If>
									</View>
									<If when={!!opt.price}>
										<Text style={{ ...WIDGET_NUM, fontSize: 18, lineHeight: 22, fontWeight: "700", color: isSel() ? accent : T.foreground, numberOfLines: 1 }}>
											{opt.price}
										</Text>
									</If>
								</View>

								<View style={{ gap: 5 }}>
									{opt.metrics.slice(0, 3).map((m) => (
										<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
											<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{m.label}</Text>
											<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, fontWeight: m.highlight ? "700" : "600", color: m.highlight ? accent : T.foreground, numberOfLines: 1 }}>
												{m.value}
											</Text>
										</View>
									))}
								</View>
							</Button>
						);
					})}
				</View>

				<If when={!!props.verdict}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
						<Text style={{ fontSize: 11.5, lineHeight: 15, color: T.muted, numberOfLines: 1, flex: 1 }}>{props.verdict}</Text>
					</View>
				</If>
			</View>
		);
	}

	const frame = widgetFrameStyle(props.size, props.width);
	const swappable = props.swappable ?? true;
	const fallbackSide: SwapSide = { label: "", value: "", badge: { code: "--", symbol: "⇄", bg: T.accent } };
	const fromSide = props.from ?? (() => fallbackSide);
	const toSide = props.to ?? (() => fallbackSide);
	const palette = () => widgetPalette("light", fromSide().badge.bg);
	const isSplit = props.variant === "split" && medium;
	const forceMono = false;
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

	const topSide = () => (swapped() ? toSide() : fromSide());
	const bottomSide = () => (swapped() ? fromSide() : toSide());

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
				flexDirection: isSplit ? "row" : "column",
				gap: 6,
				overflow: "visible",
			}}
		>
			<SwapPane side={topSide} medium={medium} palette={palette} forceMono={forceMono} />
			<SwapPane side={bottomSide} medium={medium} palette={palette} forceMono={forceMono} />

			{/* 中央悬浮切换圆钮：压在两张卡的 6pt 缝隙正中，点击翻转方向 */}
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
					selected={swapped()}
					disabled={!swappable}
					style={{
						width: 42,
						height: 42,
						borderRadius: 21,
						backgroundColor: palette().isDark ? "#232329" : T.defaultBg,
						borderWidth: 3,
						borderColor: palette().isDark ? "#0D0D10" : T.background,
						alignItems: "center",
						justifyContent: "center",
						cursor: swappable ? "pointer" : "default",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={swappable ? { backgroundColor: palette().isDark ? "#2E2E36" : T.defaultHover } : undefined}
					activeStyle={swappable ? { transform: [{ scale: 0.93 }] } : undefined}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<View style={{ transform: [{ rotate: arrowRotate }] }}>
						<Icons name={isSplit ? "arrow-left-right" : "arrow-up"} size={18} weight={2.2} color={palette().fg} />
					</View>
				</Button>
			</View>
		</View>
	);
}

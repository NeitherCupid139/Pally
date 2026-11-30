// SpotlightCard —— 氛围头图 + 跨界悬浮日历牌原型卡（EventCard 视觉基因通用化）：
// 顶部淡色渐变氛围头（底边柔和溶入白卡）+ 负边距跨界悬浮的日期/里程碑方牌 + 清晰结论与明细。
//
// 通用动态原型组件，支持任意「重要日子 / 里程碑 / 到达时刻」场景派生：
// 孕周（PregnancyCard）、生日年龄（AgeCard）、到达时刻（EtaCard）均由此派生，
// 与 EventCard 共同构成 Spotlight 家族。

import { Text, View, colorScheme, type JSX } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	WIDGET_PLATE_SHADOW,
	isMediumWidget,
	widgetAlpha,
	widgetPalette,
	widgetSurfaceStyle,
	type WidgetSizeInput,
	type WidgetSurface,
} from "./kit-widget";

export interface SpotlightStat {
	label: string;
	value: string;
	accent?: string;
}

export interface SpotlightCardProps {
	/** 卡片主标题（如「宝宝 · 12 周 + 3」「31 岁」「18:40 到达」）。 */
	title: string;
	/** 标题下方副标题（如「末次月经 2026-05-10」「出发 14:20 · 路上 2 小时」）。 */
	subtitle?: string;
	/** 主题强调色（用于顶部柔光氛围头与悬浮牌顶部小字）。 */
	accent: string;
	/** 跨界悬浮方牌的顶部小字（如「预产」「生日」「到达」）。 */
	plateTop: string;
	/** 跨界悬浮方牌的主字/数字（如「14」「31」「+1」）。 */
	plateMain: string;
	/** 顶行右侧状态胶囊（如「孕中期」「狮子座」「次日」）。 */
	badgeText?: string;
	/** 底部双列或三列关键指标。 */
	stats: SpotlightStat[];
	/** 可选：进度条比例（0..1，Small 放底部指标上方，Medium 放右栏上方）。 */
	progress?: { ratio: number; label: string; value: string };
	/** Medium 右栏可选扩展区（如阶段产检提示、多段路程明细）。 */
	aside?: () => JSX.Element;
	/** 底部备注。 */
	note?: string;
	/** 卡面材质（light / dark / paper / tinted）。 */
	surface?: WidgetSurface;
	/** 视觉变体：calendar（跨界日历牌）/ hero（全幅氛围大字头图）/ badge（圆形勋章牌）。 */
	variant?: "calendar" | "hero" | "badge";
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

const PLATE_SHADOW = WIDGET_PLATE_SHADOW;

export function SpotlightCard(props: SpotlightCardProps) {
	const medium = isMediumWidget(props.size);
	const effectiveSurface: WidgetSurface = props.surface ?? "light";
	const palette = () => widgetPalette(effectiveSurface, props.accent);
	const variant = props.variant ?? "calendar";
	const tintAlpha = () => (palette().isDark ? 0.28 : 0.16);
	const badgeAlpha = () => (palette().isDark ? 0.24 : 0.12);
	const bannerH = variant === "hero" ? (medium ? 112 : 84) : medium ? 92 : 64;

	/** 氛围头图：主题色柔光渐变，底边平滑溶入卡面底色，消除硬切缝 */
	const banner = (
		<View
			style={{
				position: "relative",
				height: bannerH,
				backgroundColor: widgetAlpha(props.accent, variant === "hero" ? tintAlpha() * 1.35 : tintAlpha()),
				overflow: "hidden",
				justifyContent: "flex-end",
				paddingHorizontal: 18,
				paddingBottom: 10,
			}}
			accessibilityElementsHidden
		>
			{/* 装饰柔光圆斑 */}
			<View
				style={{
					position: "absolute",
					right: -24,
					top: -36,
					width: 132,
					height: 132,
					borderRadius: 66,
					backgroundColor: widgetAlpha(props.accent, 0.2),
				}}
			/>
			<View
				style={{
					position: "absolute",
					left: "48%",
					top: "42%",
					width: 10,
					height: 10,
					borderRadius: 5,
					backgroundColor: props.accent,
					boxShadow: `0 0 0 8px ${widgetAlpha(props.accent, 0.2)}`,
				}}
			/>
			<If when={variant === "hero"}>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, zIndex: 1 }}>
					<Text style={{ ...WIDGET_NUM, fontSize: 30, lineHeight: 34, fontWeight: "700", color: props.accent }}>
						{props.plateMain}
					</Text>
					<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", color: palette().muted }}>
						{props.plateTop}
					</Text>
				</View>
			</If>
			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					bottom: 0,
					height: 28,
					backgroundImage: `linear-gradient(to bottom, transparent, ${palette().bg})`,
					pointerEvents: "none",
				}}
			/>
		</View>
	);

	/** 跨界悬浮牌（calendar 方牌 / badge 圆形勋章 / hero 隐藏） */
	const plate =
		variant === "hero" ? null : (
			<View
				style={{
					marginTop: medium ? -26 : -24,
					width: medium ? 50 : 46,
					height: medium ? 50 : 46,
					borderRadius: variant === "badge" ? 25 : 12,
					backgroundColor: palette().isDark ? "#1F1F26" : T.surface,
					borderWidth: variant === "badge" ? 2 : 0,
					borderColor: variant === "badge" ? props.accent : "transparent",
					boxShadow: palette().isDark ? palette().cardShadow : PLATE_SHADOW,
					alignItems: "center",
					justifyContent: "center",
					flexShrink: 0,
				}}
			>
				<Text style={{ fontSize: 10, lineHeight: 13, fontWeight: "600", color: props.accent }}>
					{props.plateTop}
				</Text>
				<Text
					style={{
						...WIDGET_NUM,
						fontSize: props.plateMain.length > 2 ? 15 : 20,
						lineHeight: 23,
						fontWeight: "600",
						marginTop: -1,
						color: palette().fg,
					}}
				>
					{props.plateMain}
				</Text>
			</View>
		);

	const progressBar = (
		<If when={!!props.progress}>
			<View style={{ gap: 5 }}>
				<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, color: palette().muted }}>
						{props.progress?.label ?? ""}
					</Text>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: props.accent }}>
						{props.progress?.value ?? ""}
					</Text>
				</View>
				<View style={{ height: 6, borderRadius: 999, backgroundColor: palette().hoverTint, overflow: "hidden" }}>
					<View
						style={{
							height: 6,
							borderRadius: 999,
							width: `${Math.round(Math.min(1, Math.max(0, props.progress?.ratio ?? 0)) * 100)}%`,
							backgroundColor: props.accent,
						}}
					/>
				</View>
			</View>
		</If>
	);

	const statsRow = (
		<View style={{ flexDirection: "row", gap: 10 }}>
			{props.stats.slice(0, 3).map((st) => (
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 14, color: palette().muted, numberOfLines: 1 }}>
						{st.label}
					</Text>
					<Text
						style={{
							...WIDGET_NUM,
							fontSize: 14,
							lineHeight: 19,
							fontWeight: "600",
							color: st.accent ?? palette().fg,
							numberOfLines: 1,
						}}
					>
						{st.value}
					</Text>
				</View>
			))}
		</View>
	);

	return (
		<View
			testID={props.testID ?? "spotlight-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? props.title}
			style={{
				...widgetSurfaceStyle(props.size, props.width, effectiveSurface, props.accent),
				flexDirection: medium ? "row" : "column",
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, flexDirection: "column" }}>
						{banner}
						<View style={{ flex: 1, paddingHorizontal: 18, paddingBottom: 16, justifyContent: "space-between" }}>
							<View>
								<View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
									{plate}
									<If when={!!props.badgeText}>
										<View
											style={{
												paddingHorizontal: 9,
												paddingVertical: 3,
												borderRadius: 999,
												backgroundColor: widgetAlpha(props.accent, badgeAlpha()),
												marginBottom: 2,
											}}
										>
											<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: props.accent }}>
												{props.badgeText}
											</Text>
										</View>
									</If>
								</View>

								<Text
									style={{
										...WIDGET_NUM,
										marginTop: 10,
										fontSize: 22,
										lineHeight: 27,
										fontWeight: "600",
										letterSpacing: -0.6,
										color: palette().fg,
										numberOfLines: 1,
									}}
									adjustsFontSizeToFit
								>
									{props.title}
								</Text>
								<If when={!!props.subtitle}>
									<Text style={{ ...WIDGET_NUM, marginTop: 3, fontSize: 12, lineHeight: 16, color: palette().muted, numberOfLines: 1 }}>
										{props.subtitle}
									</Text>
								</If>
							</View>

							{progressBar}
							{statsRow}
						</View>
					</View>
				}
			>
				{/* Medium 左栏（EventCard 同款 272px 头图+方牌） */}
				<View style={{ width: 272, flexShrink: 0, flexDirection: "column" }}>
					{banner}
					<View style={{ flex: 1, paddingHorizontal: 20, paddingBottom: 18, justifyContent: "space-between" }}>
						<View>
							<View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
								{plate}
								<If when={!!props.badgeText}>
									<View
										style={{
											paddingHorizontal: 9,
											paddingVertical: 3,
											borderRadius: 999,
											backgroundColor: widgetAlpha(props.accent, badgeAlpha()),
											marginBottom: 2,
										}}
									>
										<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: props.accent }}>
											{props.badgeText}
										</Text>
									</View>
								</If>
							</View>
							<Text
								style={{
									...WIDGET_NUM,
									marginTop: 12,
									fontSize: 24,
									lineHeight: 30,
									fontWeight: "600",
									letterSpacing: -0.6,
									color: palette().fg,
									numberOfLines: 1,
								}}
								adjustsFontSizeToFit
							>
								{props.title}
							</Text>
							<If when={!!props.subtitle}>
								<Text style={{ ...WIDGET_NUM, marginTop: 4, fontSize: 12, lineHeight: 17, color: palette().muted, numberOfLines: 2 }}>
									{props.subtitle}
								</Text>
							</If>
						</View>

						<If when={!!props.note}>
							<Text style={{ fontSize: 11, lineHeight: 15, color: palette().muted, numberOfLines: 1 }}>
								{props.note}
							</Text>
						</If>
					</View>
				</View>

				<View style={{ width: 1, marginVertical: 20, backgroundColor: palette().separator }} />

				{/* Medium 右栏：进度 / 扩展明细 + 关键指标 */}
				<View style={{ flex: 1, minWidth: 0, padding: 20, justifyContent: "space-between" }}>
					<View style={{ gap: 12 }}>
						{progressBar}
						{props.aside ? props.aside() : null}
					</View>
					{statsRow}
				</View>
			</If>
		</View>
	);
}

// ParcelCard —— 快递卡（Apple Widget / 真实物流面单风格）：
// 承运商识别徽标、可复制运单号 + 条形码、起止城市与四段物流进度轨、预计送达看板、
// 票据撕线，以及「最新一条独立高亮卡片 + 历史轨迹轴」。
//
// 数据由调用方给（任务结果里的 ```parcel 围栏，见 `shared/ui/src/card-directive.ts`）：
// 组件只渲染，不取数、不编造轨迹。事件**最新在前**，第一条高亮为当前进度；
// 颜色随状态（揽收 / 运输 / 派送 / 签收 / 异常）与深浅色主题自适应。

import {
	Canvas,
	Clipboard,
	Scroll,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons, type IconsName } from "../Icons";
import { MONO } from "./tokens";
import { T } from "./kit";

/** 一条物流更新（时间 / 描述 / 可选地点）。 */
export interface ParcelEvent {
	/** 承运商给的时间（「11 月 16 日 09:12」）。 */
	time: string;
	/** 这一条发生了什么。 */
	text: string;
	/** 可选地点（转运中心 / 城市）。 */
	place?: string;
}

export interface ParcelCardProps {
	/** 承运商（顺丰速运 / 京东物流 / USPS…）。 */
	carrier: string;
	/** 运单号。 */
	tracking: string;
	/** 当前状态文案（运输中 / 派送中 / 已签收…）。 */
	status: string;
	/** 物流更新，最新在前；至少一条。 */
	events: ParcelEvent[];
	/** 预计送达（「明天 18:00 前」）。 */
	eta?: string;
	/** 寄件地。 */
	from?: string;
	/** 收件地。 */
	to?: string;
	width?: number;
	testID?: string;
}

// ---------------------------------------------------------------------------
// 承运商视觉识别与状态阶段语义
// ---------------------------------------------------------------------------

interface CarrierBrand {
	code: string;
	bg: string;
	fg: string;
	badgeDot?: string;
}

/** 根据承运商名称提取真实世界的品牌色与简写徽标。 */
function resolveCarrierBrand(carrier: string): CarrierBrand {
	const s = carrier.toUpperCase();
	if (s.includes("顺丰") || s.includes("SF")) {
		return { code: "SF", bg: "#18181B", fg: "#FFFFFF", badgeDot: "#E11D48" };
	}
	if (s.includes("京东") || s.includes("JD")) {
		return { code: "JD", bg: "#D91F26", fg: "#FFFFFF" };
	}
	if (s.includes("邮政") || s.includes("EMS")) {
		return { code: "EMS", bg: "#007A4D", fg: "#FFFFFF", badgeDot: "#F59E0B" };
	}
	if (s.includes("菜鸟") || s.includes("CAINIAO")) {
		return { code: "菜鸟", bg: "#1677FF", fg: "#FFFFFF" };
	}
	if (s.includes("中通") || s.includes("ZTO")) {
		return { code: "ZTO", bg: "#0284C7", fg: "#FFFFFF" };
	}
	if (s.includes("圆通") || s.includes("YTO")) {
		return { code: "YTO", bg: "#6D28D9", fg: "#FFFFFF" };
	}
	if (s.includes("韵达") || s.includes("YUNDA")) {
		return { code: "韵达", bg: "#D97706", fg: "#FFFFFF" };
	}
	if (s.includes("申通") || s.includes("STO")) {
		return { code: "STO", bg: "#EA580C", fg: "#FFFFFF" };
	}
	if (s.includes("极兔") || s.includes("J&T")) {
		return { code: "J&T", bg: "#E11D48", fg: "#FFFFFF" };
	}
	if (s.includes("德邦") || s.includes("DEPPON")) {
		return { code: "德邦", bg: "#1E3A8A", fg: "#FBBF24" };
	}
	if (s.includes("DHL")) {
		return { code: "DHL", bg: "#FFCC00", fg: "#D40511" };
	}
	if (s.includes("FEDEX") || s.includes("联邦")) {
		return { code: "FDX", bg: "#4D148C", fg: "#FFFFFF", badgeDot: "#FF6600" };
	}
	if (s.includes("UPS")) {
		return { code: "UPS", bg: "#351C15", fg: "#FFB500" };
	}
	if (s.includes("USPS")) {
		return { code: "USPS", bg: "#004B87", fg: "#FFFFFF" };
	}
	const trimmed = carrier.trim();
	const code = /^[A-Za-z0-9]+/.test(trimmed)
		? trimmed.slice(0, 3).toUpperCase()
		: trimmed.slice(0, 2) || "快递";
	return { code, bg: "#B45309", fg: "#FFFFFF" };
}

type StageTone = "pickup" | "transit" | "delivering" | "delivered" | "exception";

interface StageInfo {
	/** 0: 已揽收, 1: 运输中, 2: 派送中, 3: 已签收 */
	stepIndex: number;
	tone: StageTone;
	icon: IconsName;
}

/** 从状态文案与最新轨迹文本映射出物流所处阶段（纯视觉映射，不篡改原状态文案）。 */
function resolveStage(status: string, latestText?: string): StageInfo {
	const s = `${status} ${latestText ?? ""}`;
	if (/异常|退回|拒收|滞留|延误|失败|丢失/.test(status)) {
		return { stepIndex: 1, tone: "exception", icon: "triangle-alert" };
	}
	if (/签收|送达|已取|代收|完成|妥投|delivered/i.test(status)) {
		return { stepIndex: 3, tone: "delivered", icon: "circle-check" };
	}
	if (/派送|派件|投递|待取|柜|驿站|快递员|out for delivery/i.test(s)) {
		return { stepIndex: 2, tone: "delivering", icon: "navigation" };
	}
	if (/揽收|已收|已发货|打包|出库|picked/i.test(status) && !/到达|发往|转运|中转/.test(s)) {
		return { stepIndex: 0, tone: "pickup", icon: "box" };
	}
	return { stepIndex: 1, tone: "transit", icon: "plane" };
}

interface TonePalette {
	solid: string;
	fg: string;
	softBg: string;
	softBorder: string;
	heroBg: string;
	heroBorder: string;
	cardBg: string;
	cardBorder: string;
	glow: string;
}

function getTonePalette(tone: StageTone, dark: boolean): TonePalette {
	switch (tone) {
		case "delivered":
			return dark
				? {
						solid: "#30D158",
						fg: "#6EE7A5",
						softBg: "rgba(48, 209, 88, 0.16)",
						softBorder: "rgba(48, 209, 88, 0.28)",
						heroBg: "rgba(48, 209, 88, 0.08)",
						heroBorder: "rgba(48, 209, 88, 0.18)",
						cardBg: "rgba(48, 209, 88, 0.11)",
						cardBorder: "rgba(48, 209, 88, 0.24)",
						glow: "rgba(48, 209, 88, 0.28)",
					}
				: {
						solid: "#16A34A",
						fg: "#15803D",
						softBg: "rgba(22, 163, 74, 0.11)",
						softBorder: "rgba(22, 163, 74, 0.22)",
						heroBg: "#F3FAF6",
						heroBorder: "rgba(22, 163, 74, 0.16)",
						cardBg: "#F0FDF4",
						cardBorder: "rgba(22, 163, 74, 0.22)",
						glow: "rgba(22, 163, 74, 0.20)",
					};
		case "delivering":
			return dark
				? {
						solid: "#FF9F0A",
						fg: "#FBBF6E",
						softBg: "rgba(255, 159, 10, 0.18)",
						softBorder: "rgba(255, 159, 10, 0.30)",
						heroBg: "rgba(255, 159, 10, 0.09)",
						heroBorder: "rgba(255, 159, 10, 0.20)",
						cardBg: "rgba(255, 159, 10, 0.12)",
						cardBorder: "rgba(255, 159, 10, 0.26)",
						glow: "rgba(255, 159, 10, 0.30)",
					}
				: {
						solid: "#EA580C",
						fg: "#C2410C",
						softBg: "rgba(234, 88, 12, 0.11)",
						softBorder: "rgba(234, 88, 12, 0.22)",
						heroBg: "#FFF9F2",
						heroBorder: "rgba(234, 88, 12, 0.16)",
						cardBg: "#FFF7ED",
						cardBorder: "rgba(234, 88, 12, 0.22)",
						glow: "rgba(234, 88, 12, 0.20)",
					};
		case "exception":
			return dark
				? {
						solid: "#FF453A",
						fg: "#FF8B8D",
						softBg: "rgba(255, 69, 58, 0.18)",
						softBorder: "rgba(255, 69, 58, 0.30)",
						heroBg: "rgba(255, 69, 58, 0.08)",
						heroBorder: "rgba(255, 69, 58, 0.18)",
						cardBg: "rgba(255, 69, 58, 0.12)",
						cardBorder: "rgba(255, 69, 58, 0.25)",
						glow: "rgba(255, 69, 58, 0.28)",
					}
				: {
						solid: "#DC2626",
						fg: "#B91C1C",
						softBg: "rgba(220, 38, 38, 0.10)",
						softBorder: "rgba(220, 38, 38, 0.22)",
						heroBg: "#FEF6F6",
						heroBorder: "rgba(220, 38, 38, 0.16)",
						cardBg: "#FEF2F2",
						cardBorder: "rgba(220, 38, 38, 0.22)",
						glow: "rgba(220, 38, 38, 0.18)",
					};
		case "pickup":
		case "transit":
		default:
			return dark
				? {
						solid: "#0A84FF",
						fg: "#8EC5FF",
						softBg: "rgba(10, 132, 255, 0.18)",
						softBorder: "rgba(10, 132, 255, 0.32)",
						heroBg: "rgba(10, 132, 255, 0.09)",
						heroBorder: "rgba(10, 132, 255, 0.20)",
						cardBg: "rgba(10, 132, 255, 0.12)",
						cardBorder: "rgba(10, 132, 255, 0.26)",
						glow: "rgba(10, 132, 255, 0.28)",
					}
				: {
						solid: "#007AFF",
						fg: "#0055D4",
						softBg: "rgba(0, 122, 255, 0.10)",
						softBorder: "rgba(0, 122, 255, 0.22)",
						heroBg: "#F4F8FF",
						heroBorder: "rgba(0, 122, 255, 0.15)",
						cardBg: "#F0F6FF",
						cardBorder: "rgba(0, 122, 255, 0.22)",
						glow: "rgba(0, 122, 255, 0.18)",
					};
	}
}

const STEPS: { label: string; icon: IconsName }[] = [
	{ label: "已揽收", icon: "box" },
	{ label: "运输中", icon: "plane" },
	{ label: "派送中", icon: "navigation" },
	{ label: "已签收", icon: "check" },
];

const PERF_DASHES = Array.from({ length: 24 }, (_, i) => i);
const ROUTE_DOTS = Array.from({ length: 7 }, (_, i) => i);

/** 由运单号确定性生成面单条形码纹路，贴合真实快递面单质感。 */
function drawWaybillBarcode(tracking: string, color: string) {
	return (cx: CanvasRenderingContext2D, size: CanvasSize) => {
		cx.clearRect(0, 0, size.width, size.height);
		cx.fillStyle = color;
		let seed = 2166136261;
		for (let i = 0; i < tracking.length; i++) {
			seed ^= tracking.charCodeAt(i);
			seed = Math.imul(seed, 16777619);
		}
		let x = 0;
		let idx = 0;
		while (x < size.width - 2) {
			const h = Math.imul(seed ^ (idx * 2654435761), 1597334677) >>> 0;
			const barW = idx === 0 || x > size.width - 6 ? 1.5 : (h % 3) + 1;
			const gapW = ((h >>> 4) % 2) + 1.2;
			if (x + barW <= size.width) {
				cx.fillRect(x, 0, barW, size.height);
			}
			x += barW + gapW;
			idx++;
		}
	};
}

/** 路由背景微缩路网与航迹底图（类似 Apple Maps 订单追踪组件背景）。 */
function drawRouteBackdrop(accentColor: string, dark: boolean) {
	return (cx: CanvasRenderingContext2D, size: CanvasSize) => {
		const w = size.width;
		const h = size.height;
		cx.clearRect(0, 0, w, h);

		// 柔和网格与道路暗纹
		cx.strokeStyle = dark ? "rgba(255, 255, 255, 0.04)" : "rgba(0, 60, 140, 0.045)";
		cx.lineWidth = 1;
		const step = 22;
		for (let x = step; x < w; x += step) {
			cx.beginPath();
			cx.moveTo(x, 0);
			cx.lineTo(x, h);
			cx.stroke();
		}
		for (let y = step; y < h; y += step) {
			cx.beginPath();
			cx.moveTo(0, y);
			cx.lineTo(w, y);
			cx.stroke();
		}

		// 装饰性弧形干线轨迹
		cx.strokeStyle = accentColor;
		cx.globalAlpha = dark ? 0.14 : 0.1;
		cx.lineWidth = 1.5;
		cx.beginPath();
		cx.moveTo(16, h - 14);
		cx.quadraticCurveTo(w * 0.48, -10, w - 16, h - 18);
		cx.stroke();
		cx.globalAlpha = 1;
	};
}

// ---------------------------------------------------------------------------
// 样式常量
// ---------------------------------------------------------------------------

const CARD: ViewStyle = {
	width: 348,
	maxWidth: "100%",
	borderRadius: 26,
	overflow: "hidden",
};

const HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 12,
	paddingHorizontal: 20,
	paddingTop: 20,
	paddingBottom: 14,
};

const BRAND_SEAL: ViewStyle = {
	width: 42,
	height: 42,
	borderRadius: 13,
	alignItems: "center",
	justifyContent: "center",
	position: "relative",
	flexShrink: 0,
	boxShadow: "0 2px 6px rgba(0,0,0,0.12), inset 0 1px 0 rgba(255,255,255,0.18)",
};

const CARRIER_NAME: TextStyle = {
	fontSize: 16,
	lineHeight: 21,
	fontWeight: "700",
	numberOfLines: 1,
	letterSpacing: -0.2,
};

const TRACKING_BTN: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 5,
	alignSelf: "flex-start",
	marginTop: 3,
	paddingHorizontal: 7,
	paddingVertical: 2.5,
	borderRadius: 7,
	cursor: "pointer",
};

const TRACKING_TEXT: TextStyle = {
	fontFamily: MONO,
	fontSize: 11.5,
	lineHeight: 15,
	numberOfLines: 1,
	fontVariant: ["tabular-nums"],
	letterSpacing: 0.3,
};

const STATUS_BADGE: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 6,
	paddingHorizontal: 11,
	paddingVertical: 6,
	borderRadius: 999,
	flexShrink: 0,
	maxWidth: 132,
};

const STATUS_TEXT: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "700",
	numberOfLines: 1,
};

const HERO_BOX: ViewStyle = {
	position: "relative",
	marginHorizontal: 18,
	borderRadius: 18,
	borderWidth: 1,
	overflow: "hidden",
};

const CITY_NAME: TextStyle = {
	fontSize: 21,
	lineHeight: 26,
	fontWeight: "700",
	letterSpacing: -0.3,
	numberOfLines: 1,
};

const PERF_WRAP: ViewStyle = {
	position: "relative",
	height: 22,
	justifyContent: "center",
	marginTop: 4,
};

const PERF_NOTCH: ViewStyle = {
	position: "absolute",
	top: 3,
	width: 16,
	height: 16,
	borderRadius: 8,
};

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function ParcelCard(props: ParcelCardProps) {
	const events = props.events;
	const latest = events[0];
	const copied = signal(false);
	let copyTimer = 0;

	// 最新节点的呼吸光晕（Apple Live Activity 实时脉冲感；开启减少动态时静止）
	const pulse = createAnimatedValue(1);
	effect(() => {
		if (reduceMotion()) {
			pulse.set(1);
			return;
		}
		void pulse.keyframes([0.85, 1.35, 0.85], {
			duration: 2200,
			iterations: "infinite",
			easing: [0.42, 0, 0.58, 1],
		});
	});

	effect(() => () => {
		if (copyTimer) clearTimeout(copyTimer);
	});

	const onCopyTracking = () => {
		void Clipboard.writeText(props.tracking)
			.then(() => {
				copied.set(true);
				if (copyTimer) clearTimeout(copyTimer);
				copyTimer = setTimeout(() => copied.set(false), 1500) as unknown as number;
			})
			.catch(() => {});
	};

	const isDark = () => colorScheme() === "dark";
	const brand = resolveCarrierBrand(props.carrier);
	const stage = resolveStage(props.status, latest?.text);
	const palette = () => getTonePalette(stage.tone, isDark());
	const hasRoute = !!props.from && !!props.to;

	return (
		<View
			testID={props.testID ?? "parcel-card"}
			role="group"
			accessibilityLabel={`快递 ${props.carrier} ${props.tracking} ${props.status}`}
			style={{
				...CARD,
				width: props.width ?? 348,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.05), 0 12px 36px -6px rgba(0,0,0,0.08), 0 2px 6px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 顶栏：承运商实体印章 + 运单号（点击可复制） + 实时状态胶囊 */}
			<View style={HEADER}>
				<View style={{ ...BRAND_SEAL, backgroundColor: brand.bg }}>
					<Text
						style={{
							fontSize: brand.code.length > 2 ? 11.5 : 14,
							lineHeight: 16,
							fontWeight: "800",
							color: brand.fg,
							letterSpacing: -0.3,
						}}
					>
						{brand.code}
					</Text>
					<If when={!!brand.badgeDot}>
						<View
							style={{
								position: "absolute",
								right: 4,
								top: 4,
								width: 6,
								height: 6,
								borderRadius: 3,
								backgroundColor: brand.badgeDot,
							}}
						/>
					</If>
				</View>

				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...CARRIER_NAME, color: T.foreground }}>{props.carrier}</Text>
					<Button
						onPress={onCopyTracking}
						accessibilityLabel={`复制运单号 ${props.tracking}`}
						style={{
							...TRACKING_BTN,
							backgroundColor: copied() ? palette().softBg : T.surfaceSecondary,
						}}
						hoverStyle={{ backgroundColor: T.defaultHover }}
						activeStyle={{ transform: [{ scale: 0.97 }] }}
					>
						<Text style={{ ...TRACKING_TEXT, color: copied() ? palette().fg : T.muted }}>
							{props.tracking}
						</Text>
						<Icons
							name={copied() ? "check" : "copy"}
							size={11}
							color={copied() ? palette().fg : T.muted}
						/>
						<If when={copied()}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: palette().fg }}>
								已复制
							</Text>
						</If>
					</Button>
				</View>

				<View
					style={{
						...STATUS_BADGE,
						backgroundColor: palette().softBg,
						borderWidth: 1,
						borderColor: palette().softBorder,
					}}
				>
					<View
						style={{
							width: 7,
							height: 7,
							borderRadius: 3.5,
							backgroundColor: palette().solid,
						}}
					/>
					<Text style={{ ...STATUS_TEXT, color: palette().fg }}>{props.status}</Text>
				</View>
			</View>

			{/* 核心看板（Apple Widget 风）：起止城市航迹 + 四段物流进度轨 + 预计送达 & 面单条码 */}
			<View
				style={{
					...HERO_BOX,
					backgroundColor: palette().heroBg,
					borderColor: palette().heroBorder,
				}}
			>
				{/* 背景路网与航迹底图 */}
				<View
					accessibilityElementsHidden
					style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
				>
					<Canvas
						style={{ width: "100%", height: "100%" }}
						draw={drawRouteBackdrop(palette().solid, isDark())}
					/>
				</View>

				<View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14, gap: 14 }}>
					{/* 寄件地 → 收件地（给足空间与字重对比，不再挤成窄灰条） */}
					<If when={hasRoute}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
							<View style={{ flex: 1, minWidth: 0 }}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
									<View
										style={{
											width: 5,
											height: 5,
											borderRadius: 2.5,
											backgroundColor: T.muted,
										}}
									/>
									<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "500", color: T.muted }}>
										寄件地
									</Text>
								</View>
								<Text style={{ ...CITY_NAME, color: T.foreground }}>{props.from}</Text>
							</View>

							{/* 中段航线轨迹指示 */}
							<View
								accessibilityElementsHidden
								style={{
									flex: 1,
									minWidth: 68,
									alignItems: "center",
									justifyContent: "center",
									gap: 5,
								}}
							>
								<View style={{ flexDirection: "row", alignItems: "center", width: "100%", gap: 4 }}>
									<View
										style={{
											width: 6,
											height: 6,
											borderRadius: 3,
											backgroundColor: palette().solid,
										}}
									/>
									<View
										style={{
											flex: 1,
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "space-between",
										}}
									>
										{ROUTE_DOTS.map((_, i) => (
											<View
												style={{
													width: 3,
													height: 1.5,
													borderRadius: 1,
													backgroundColor:
														i <= stage.stepIndex * 2 ? palette().solid : T.separatorTertiary,
												}}
											/>
										))}
									</View>
									<View
										style={{
											width: 26,
											height: 26,
											borderRadius: 13,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: palette().solid,
											boxShadow: `0 2px 8px ${palette().glow}`,
										}}
									>
										<Icons name={stage.icon} size={13} color="#FFFFFF" />
									</View>
									<View
										style={{
											flex: 1,
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "space-between",
										}}
									>
										{ROUTE_DOTS.map((_, i) => (
											<View
												style={{
													width: 3,
													height: 1.5,
													borderRadius: 1,
													backgroundColor:
														stage.stepIndex >= 3 && i <= 6
															? palette().solid
															: T.separatorTertiary,
												}}
											/>
										))}
									</View>
									<View
										style={{
											width: 6,
											height: 6,
											borderRadius: 3,
											borderWidth: 1.5,
											borderColor:
												stage.stepIndex >= 3 ? palette().solid : T.separatorTertiary,
											backgroundColor:
												stage.stepIndex >= 3 ? palette().solid : "transparent",
										}}
									/>
								</View>
							</View>

							<View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
									<Icons name="map-pin" size={10} color={palette().fg} />
									<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: palette().fg }}>
										收件地
									</Text>
								</View>
								<Text style={{ ...CITY_NAME, color: T.foreground, textAlign: "right" }}>
									{props.to}
								</Text>
							</View>
						</View>
					</If>

					{/* 四段式进度条（已揽收 → 运输中 → 派送中 → 已签收） */}
					<View style={{ gap: 6 }} accessibilityElementsHidden>
						<View style={{ flexDirection: "row", gap: 5 }}>
							{STEPS.map((_, idx) => {
								const reached = idx <= stage.stepIndex;
								const active = idx === stage.stepIndex;
								return (
									<View
										style={{
											flex: 1,
											height: 5,
											borderRadius: 999,
											backgroundColor: reached ? palette().solid : T.surfaceSeparator,
											opacity: active ? 1 : reached ? 0.72 : 1,
										}}
									/>
								);
							})}
						</View>
						<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
							{STEPS.map((s, idx) => {
								const active = idx === stage.stepIndex;
								const reached = idx <= stage.stepIndex;
								return (
									<Text
										style={{
											fontSize: 11,
											lineHeight: 15,
											fontWeight: active ? "700" : reached ? "500" : "400",
											color: active ? palette().fg : reached ? T.foreground : T.muted,
										}}
									>
										{s.label}
									</Text>
								);
							})}
						</View>
					</View>

					{/* 预计送达 + 真实面单条码栏 */}
					<If when={!!props.eta}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 10,
								paddingTop: 10,
								borderTopWidth: 1,
								borderTopColor: palette().heroBorder,
							}}
						>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
								<View
									style={{
										width: 26,
										height: 26,
										borderRadius: 8,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: palette().softBg,
									}}
								>
									<Icons name="clock" size={13} color={palette().fg} />
								</View>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>预计送达</Text>
									<Text
										style={{
											fontSize: 13.5,
											lineHeight: 18,
											fontWeight: "700",
											color: T.foreground,
											fontVariant: ["tabular-nums"],
											numberOfLines: 1,
										}}
									>
										{props.eta}
									</Text>
								</View>
							</View>

							{/* 面单条形码（由 tracking 确定性绘制） */}
							<View
								accessibilityElementsHidden
								style={{
									width: 68,
									height: 22,
									opacity: isDark() ? 0.55 : 0.45,
									flexShrink: 0,
								}}
							>
								<Canvas
									style={{ width: 68, height: 22 }}
									draw={drawWaybillBarcode(props.tracking, T.foreground)}
								/>
							</View>
						</View>
					</If>
				</View>
			</View>

			{/* 面单撕线（左右半圆票孔 + 虚线分隔） */}
			<View style={PERF_WRAP} accessibilityElementsHidden>
				<View
					style={{
						...PERF_NOTCH,
						left: -8,
						backgroundColor: T.background,
						boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.05)",
					}}
				/>
				<View
					style={{
						marginHorizontal: 18,
						flexDirection: "row",
						justifyContent: "space-between",
						alignItems: "center",
					}}
				>
					{PERF_DASHES.map(() => (
						<View style={{ width: 5, height: 1, backgroundColor: T.border }} />
					))}
				</View>
				<View
					style={{
						...PERF_NOTCH,
						right: -8,
						backgroundColor: T.background,
						boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.05)",
					}}
				/>
			</View>

			{/* 物流时间轴标题行 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: 20,
					paddingTop: 4,
					paddingBottom: 8,
				}}
			>
				<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "700", color: T.foreground }}>
					物流更新
				</Text>
				<If when={events.length > 0}>
					<Text
						style={{
							fontSize: 11,
							lineHeight: 15,
							color: T.muted,
							fontVariant: ["tabular-nums"],
						}}
					>
						{`${events.length} 条轨迹`}
					</Text>
				</If>
			</View>

			<If when={events.length === 0}>
				<View style={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 22 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted }}>暂无物流更新</Text>
				</View>
			</If>

			<If when={events.length > 0}>
				<Scroll
					scrollbar={false}
					style={{ maxHeight: 280 }}
					contentStyle={{ paddingHorizontal: 18, paddingBottom: 20 }}
				>
					{events.map((event, index) => {
						const current = index === 0;
						const last = index === events.length - 1;

						// 最新一条：独立高亮卡片（带呼吸脉冲点、地点徽章与高对比度排版）
						if (current) {
							return (
								<View style={{ marginBottom: last ? 0 : 14 }}>
									<View
										style={{
											borderRadius: 16,
											paddingHorizontal: 14,
											paddingVertical: 13,
											backgroundColor: palette().cardBg,
											borderWidth: 1,
											borderColor: palette().cardBorder,
											gap: 7,
										}}
									>
										<View
											style={{
												flexDirection: "row",
												alignItems: "center",
												justifyContent: "space-between",
												gap: 8,
											}}
										>
											<View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
												{/* 实时脉冲雷达点 */}
												<View
													style={{
														width: 14,
														height: 14,
														alignItems: "center",
														justifyContent: "center",
													}}
												>
													<View
														style={{
															position: "absolute",
															width: 14,
															height: 14,
															borderRadius: 7,
															backgroundColor: palette().glow,
															transform: [{ scale: pulse }],
														}}
													/>
													<View
														style={{
															width: 7,
															height: 7,
															borderRadius: 3.5,
															backgroundColor: palette().solid,
														}}
													/>
												</View>
												<Text
													style={{
														fontSize: 11.5,
														lineHeight: 16,
														fontWeight: "700",
														color: palette().fg,
														fontVariant: ["tabular-nums"],
														numberOfLines: 1,
													}}
												>
													{event.time}
												</Text>
											</View>

											<If when={!!event.place}>
												<View
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: 3,
														paddingHorizontal: 7,
														paddingVertical: 2,
														borderRadius: 999,
														backgroundColor: palette().softBg,
														flexShrink: 0,
													}}
												>
													<Icons name="map-pin" size={10} color={palette().fg} />
													<Text
														style={{
															fontSize: 11,
															lineHeight: 15,
															fontWeight: "600",
															color: palette().fg,
															numberOfLines: 1,
														}}
													>
														{event.place}
													</Text>
												</View>
											</If>
										</View>

										<Text
											style={{
												fontSize: 14.5,
												lineHeight: 21,
												fontWeight: "600",
												color: T.foreground,
											}}
										>
											{event.text}
										</Text>
									</View>
								</View>
							);
						}

						// 历史轨迹：留白舒展的纵向轴
						return (
							<View style={{ flexDirection: "row", gap: 12, paddingLeft: 6 }}>
								<View style={{ width: 12, alignItems: "center" }}>
									<View
										style={{
											width: 7,
											height: 7,
											borderRadius: 3.5,
											marginTop: 5,
											borderWidth: 1.5,
											borderColor: T.separatorTertiary,
											backgroundColor: T.surface,
										}}
									/>
									<If when={!last}>
										<View
											style={{
												width: 1.5,
												flex: 1,
												marginTop: 4,
												backgroundColor: T.surfaceSeparator,
											}}
										/>
									</If>
								</View>

								<View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 2 : 16, gap: 3 }}>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
										<Text
											style={{
												fontSize: 11.5,
												lineHeight: 16,
												fontVariant: ["tabular-nums"],
												color: T.muted,
												numberOfLines: 1,
											}}
										>
											{event.time}
										</Text>
										<If when={!!event.place}>
											<View
												style={{
													paddingHorizontal: 6,
													paddingVertical: 1,
													borderRadius: 6,
													backgroundColor: T.surfaceSecondary,
												}}
											>
												<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>
													{event.place}
												</Text>
											</View>
										</If>
									</View>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 19,
											color: T.muted,
										}}
									>
										{event.text}
									</Text>
								</View>
							</View>
						);
					})}
				</Scroll>
			</If>
		</View>
	);
}

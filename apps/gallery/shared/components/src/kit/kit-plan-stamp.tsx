// PlanStampCard —— 三档编辑感会员套餐卡（复刻黑/白/黑三联海报风格：
// Free 深曜石像素波纹 / Plus 暖白霞光穹顶主推卡 / Pro 深曜石星芒点阵）。
//
// 职责：纯展示组件（零业务逻辑），不再使用邮票齿孔与邮戳水印；
// 交互状态（选中 / 当前套餐 / 未登录锁定 / 月付或年付）全部通过访问器传入。

import {
	Canvas,
	Text,
	View,
	windowSize,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsgo";
import { Icons } from "../Icons";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";

export type PlanStampTierId = "free" | "plus" | "pro";

export interface PlanStampCallout {
	pos: "tl" | "bl" | "tr" | "br";
	label: string;
	detail: string;
}

export interface PlanStampTier {
	id: PlanStampTierId;
	title: string;
	badge?: string;
	recommended?: boolean;
	monthlyPrice: number;
	yearlyPrice: number;
	annualEquivalentMonthlyPrice: number;
	subtitle: string;
	featuresIntro: string;
	features: string[];
	callouts?: [PlanStampCallout, PlanStampCallout, PlanStampCallout, PlanStampCallout];
}

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

/** 左卡（Free）版面视觉：深曜石底上的虹彩像素波纹矩阵。 */
function drawDiscoverMatrix(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	if (w < 20 || h < 20) return;

	cx.fillStyle = "#090A0D";
	cx.fillRect(0, 0, w, h);

	// 1. 虹彩渐变底（淡紫 → 薄荷白 → 暖桃 → 粉霞）
	const grad = cx.createLinearGradient(0, 0, w, h);
	grad.addColorStop(0, "#7E89E8");
	grad.addColorStop(0.28, "#C6E7D6");
	grad.addColorStop(0.55, "#F6C8AD");
	grad.addColorStop(0.8, "#E7A3BC");
	grad.addColorStop(1, "#D9DCE8");

	const cols = 11;
	const rows = 8;
	const cellW = w / cols;
	const cellH = h / rows;

	// 固定的节奏矩阵（模拟参考图上下两段错落的几何扫描条与负空间缺口）
	const mask: number[][] = [
		[1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1],
		[0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1],
		[1, 0, 1, 0, 1, 1, 1, 1, 1, 0, 1],
		[0, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1],
		[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
		[1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0],
		[1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0],
		[1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 0],
	];

	cx.save();
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			if (!mask[r]?.[c]) continue;
			const x = c * cellW;
			const y = r * cellH;
			// 靠左侧或边缘的条略细，营造光栅扫频感
			const thin = (r + c) % 4 === 0 && (c < 3 || c > 8);
			const bw = thin ? Math.max(2.5, cellW * 0.24) : cellW + 0.6;
			const bh = cellH + 0.6;
			cx.fillStyle = grad;
			cx.fillRect(x, y, bw, bh);
		}
	}

	// 柔和中央柔光，增强金属和纸质感
	const glow = cx.createRadialGradient(w * 0.56, h * 0.36, 4, w * 0.56, h * 0.36, w * 0.58);
	glow.addColorStop(0, "rgba(255, 250, 244, 0.32)");
	glow.addColorStop(1, "rgba(255, 250, 244, 0)");
	cx.fillStyle = glow;
	cx.fillRect(0, 0, w, h);

	// 顶部与底部轻微暗角压边
	const vig = cx.createLinearGradient(0, 0, 0, h);
	vig.addColorStop(0, "rgba(9, 10, 13, 0.36)");
	vig.addColorStop(0.22, "rgba(9, 10, 13, 0)");
	vig.addColorStop(0.8, "rgba(9, 10, 13, 0)");
	vig.addColorStop(1, "rgba(9, 10, 13, 0.42)");
	cx.fillStyle = vig;
	cx.fillRect(0, 0, w, h);
	cx.restore();
}

/** 中卡（Plus）背景视觉：暖白纸底 + 底部橙霞与晴蓝大气穹顶光晕。 */
function drawAuraHorizon(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	if (w < 20 || h < 20) return;

	cx.fillStyle = "#ECECE8";
	cx.fillRect(0, 0, w, h);

	const centerX = w * 0.5;
	const centerY = h * 0.96;
	const maxR = Math.max(w * 0.86, h * 0.56);

	// 1. 外层暖橙霞光弧带
	const coralHalo = cx.createRadialGradient(centerX, centerY, maxR * 0.42, centerX, centerY, maxR);
	coralHalo.addColorStop(0, "rgba(255, 115, 62, 0)");
	coralHalo.addColorStop(0.56, "rgba(255, 118, 66, 0.78)");
	coralHalo.addColorStop(0.76, "rgba(255, 148, 96, 0.42)");
	coralHalo.addColorStop(1, "rgba(236, 236, 232, 0)");
	cx.fillStyle = coralHalo;
	cx.fillRect(0, 0, w, h);

	// 2. 内层电光晴蓝穹顶
	const skyDome = cx.createRadialGradient(centerX, h * 1.02, maxR * 0.08, centerX, h * 0.98, maxR * 0.72);
	skyDome.addColorStop(0, "#1E8EFF");
	skyDome.addColorStop(0.45, "#47A8FF");
	skyDome.addColorStop(0.76, "rgba(130, 206, 255, 0.65)");
	skyDome.addColorStop(1, "rgba(236, 236, 232, 0)");
	cx.fillStyle = skyDome;
	cx.fillRect(0, 0, w, h);
}

/** 右卡（Pro）版面视觉：深曜石精密切格 + 中心放射状星芒点阵。 */
function drawGovernGrid(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	if (w < 20 || h < 20) return;

	cx.fillStyle = "#0B0C10";
	cx.fillRect(0, 0, w, h);

	const gx = w * 0.56;
	const gy = h * 0.52;
	const rad = Math.max(w, h) * 0.54;

	// 1. 底层多色放射光晕（仅从网格缝隙与四角星隙透出）
	const glow = cx.createRadialGradient(gx, gy, 2, gx, gy, rad);
	glow.addColorStop(0, "#FFF1DF");
	glow.addColorStop(0.24, "#F59A84");
	glow.addColorStop(0.52, "#9777D8");
	glow.addColorStop(0.78, "#2C428A");
	glow.addColorStop(1, "rgba(11, 12, 16, 0)");
	cx.fillStyle = glow;
	cx.fillRect(0, 0, w, h);

	// 2. 覆盖深曜石圆角方块阵列：靠近光心圆角更大，缝隙形成发光菱形星点
	const cols = 7;
	const rows = 7;
	const pad = 6;
	const cw = (w - pad * 2) / cols;
	const ch = (h - pad * 2) / rows;

	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			const x = pad + c * cw + 0.7;
			const y = pad + r * ch + 0.7;
			const bw = cw - 1.4;
			const bh = ch - 1.4;
			const dist = Math.hypot(x + bw / 2 - gx, y + bh / 2 - gy);
			const proximity = Math.max(0, 1 - dist / (rad * 0.92));
			const rr = Math.min(bw * 0.44, bh * 0.44, 2 + proximity * 10);

			cx.fillStyle = "#0D0E12";
			cx.beginPath();
			cx.moveTo(x + rr, y);
			cx.lineTo(x + bw - rr, y);
			cx.quadraticCurveTo(x + bw, y, x + bw, y + rr);
			cx.lineTo(x + bw, y + bh - rr);
			cx.quadraticCurveTo(x + bw, y + bh, x + bw - rr, y + bh);
			cx.lineTo(x + rr, y + bh);
			cx.quadraticCurveTo(x, y + bh, x, y + bh - rr);
			cx.lineTo(x, y + rr);
			cx.quadraticCurveTo(x, y, x + rr, y);
			cx.closePath();
			cx.fill();
		}
	}
}

export function PlanStampCard(props: {
	tier: PlanStampTier;
	billingInterval: () => "monthly" | "yearly";
	selected: () => boolean;
	current?: () => boolean;
	locked?: () => boolean;
	compact?: boolean;
	forceLight?: boolean;
	onPress: () => void;
}) {
	const { tier } = props;
	const isCurrent = () => props.current?.() ?? false;
	const isSelected = () => props.selected();
	const isLocked = () => props.locked?.() ?? false;
	const isHero = tier.id === "plus";

	const price = () =>
		props.billingInterval() === "monthly"
			? tier.monthlyPrice
			: tier.annualEquivalentMonthlyPrice;

	const priceTag = () => {
		const p = price();
		if (p === 0) return "US$0 / MO";
		return props.billingInterval() === "yearly" ? `US$${p} / MO · YR` : `US$${p} / MO`;
	};

	const features = () => (props.compact ? tier.features.slice(0, 3) : tier.features.slice(0, 4));
	const artHeight = props.compact ? 116 : 156;

	// 中间主推卡（Plus）：暖白底 + 底部橙蓝霞光穹顶 + 居中深色药丸按钮
	if (isHero) {
		return (
			<View
				onPress={props.onPress}
				role="button"
				accessibilityLabel={`${tier.title} 套餐`}
				style={{
					position: "relative",
					borderRadius: 14,
					backgroundColor: "#ECECE8",
					borderWidth: isSelected() ? 2 : 1,
					borderColor: isSelected() ? "#141518" : "rgba(0, 0, 0, 0.08)",
					boxShadow: isSelected()
						? "0 20px 44px -14px rgba(0, 0, 0, 0.30), 0 0 0 2px rgba(20, 21, 24, 0.14)"
						: "0 14px 36px -14px rgba(0, 0, 0, 0.20)",
					overflow: "hidden",
					opacity: isLocked() ? 0.62 : 1,
					transform: [{ translateY: isSelected() ? -5 : -2 }],
					minHeight: props.compact ? 268 : 344,
					justifyContent: "space-between",
					cursor: "pointer",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ transform: [{ translateY: -6 }] }}
				activeStyle={{ transform: [{ scale: 0.99 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<Canvas
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						pointerEvents: "none",
					}}
					draw={drawAuraHorizon}
				/>

				{/* 顶部极细等宽编号行 */}
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						paddingHorizontal: 16,
						paddingTop: 14,
						gap: 8,
					}}
				>
					<Text
						style={{
							fontFamily: MONO,
							fontSize: 9.5,
							fontWeight: "600",
							letterSpacing: 1.2,
							color: "rgba(18, 19, 22, 0.56)",
						}}
					>
						{tier.title.toUpperCase()}
					</Text>
					<Text
						style={{
							fontFamily: MONO,
							fontSize: 9.5,
							fontWeight: "600",
							letterSpacing: 0.8,
							color: "rgba(18, 19, 22, 0.56)",
						}}
					>
						{priceTag()}
					</Text>
				</View>

				{/* 中央大标题 + 深色药丸选择态 */}
				<View
					style={{
						alignItems: "center",
						paddingHorizontal: 18,
						gap: 10,
					}}
				>
					<Text
						style={{
							fontFamily: MONO,
							fontSize: 9.5,
							fontWeight: "600",
							letterSpacing: 1.1,
							color: "#D94F21",
							textAlign: "center",
						}}
					>
						{"5X USAGE · EVERYDAY"}
					</Text>
					<Text
						style={{
							fontSize: props.compact ? 22 : 26,
							lineHeight: props.compact ? 27 : 31,
							fontWeight: "600",
							letterSpacing: -0.7,
							color: "#111214",
							textAlign: "center",
							fontVariant: ["tabular-nums"],
						}}
					>
						{`${tier.title} · $${price()}/月`}
					</Text>

					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 5,
							paddingHorizontal: 16,
							paddingVertical: 7,
							borderRadius: 999,
							backgroundColor: "#141518",
							marginTop: 2,
						}}
					>
						<If when={isSelected() || isCurrent()}>
							<Icons name="check" size={12} color="#FFFFFF" strokeWidth={2.5} />
						</If>
						<Text style={{ fontSize: 11.5, fontWeight: "600", color: "#FFFFFF" }}>
							{isCurrent()
								? "当前套餐"
								: isLocked()
									? "需登录后选择"
									: isSelected()
										? "已选 Plus"
										: "选择 Plus"}
						</Text>
					</View>
				</View>

				{/* 底部权益摘要，铺在晴蓝光晕之上 */}
				<View
					style={{
						paddingHorizontal: 16,
						paddingBottom: 15,
						gap: 3,
						alignItems: "center",
					}}
				>
					<Text
						style={{
							fontSize: 11,
							lineHeight: 16,
							color: "rgba(15, 22, 34, 0.76)",
							textAlign: "center",
							numberOfLines: 2,
						}}
					>
						{features().join(" · ")}
					</Text>
				</View>
			</View>
		);
	}

	// 左右两张深曜石海报卡（Free 虹彩像素矩阵 / Pro 星芒点阵）
	const rightHeader = () => {
		if (isCurrent()) return "CURRENT";
		if (tier.recommended) return `RECOMMENDED · ${priceTag()}`;
		return priceTag();
	};

	return (
		<View
			onPress={props.onPress}
			role="button"
			accessibilityLabel={`${tier.title} 套餐`}
			style={{
				position: "relative",
				borderRadius: 14,
				backgroundColor: "#0D0E12",
				borderWidth: isSelected() ? 1.8 : 1,
				borderColor: isSelected() ? "rgba(255, 255, 255, 0.68)" : "rgba(255, 255, 255, 0.08)",
				boxShadow: isSelected()
					? "0 18px 38px -12px rgba(0, 0, 0, 0.45), 0 0 0 2px rgba(255, 255, 255, 0.16)"
					: "0 10px 28px -10px rgba(0, 0, 0, 0.30)",
				overflow: "hidden",
				opacity: isLocked() ? 0.58 : 1,
				transform: [{ translateY: isSelected() ? -3 : 0 }],
				minHeight: props.compact ? 268 : 344,
				padding: 16,
				justifyContent: "space-between",
				gap: 12,
				cursor: "pointer",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ transform: [{ translateY: -3 }], borderColor: "rgba(255, 255, 255, 0.28)" }}
			activeStyle={{ transform: [{ scale: 0.99 }] }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			{/* 顶部等宽微标 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 6,
				}}
			>
				<Text
					style={{
						fontFamily: MONO,
						fontSize: 9.5,
						fontWeight: "600",
						letterSpacing: 1.2,
						color: "rgba(255, 255, 255, 0.55)",
					}}
				>
					{tier.title.toUpperCase()}
				</Text>
				<Text
					style={{
						fontFamily: MONO,
						fontSize: 9.5,
						fontWeight: "500",
						letterSpacing: 0.7,
						color: isSelected() ? "#FFFFFF" : "rgba(255, 255, 255, 0.42)",
						numberOfLines: 1,
					}}
				>
					{rightHeader()}
				</Text>
			</View>

			{/* 中部 Canvas 视觉艺术画布 */}
			<View
				style={{
					width: "100%",
					height: artHeight,
					borderRadius: 6,
					overflow: "hidden",
					backgroundColor: "#090A0D",
				}}
			>
				<Canvas
					style={{ width: "100%", height: "100%", pointerEvents: "none" }}
					draw={tier.id === "free" ? drawDiscoverMatrix : drawGovernGrid}
				/>
			</View>

			{/* 底部编辑风标题 + 简洁权益描述 */}
			<View style={{ gap: 6 }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 6 }}>
					<Text
						style={{
							fontSize: props.compact ? 19 : 22,
							lineHeight: props.compact ? 24 : 27,
							fontWeight: "600",
							letterSpacing: -0.5,
							color: "#F5F4F0",
							fontVariant: ["tabular-nums"],
						}}
					>
						{price() === 0 ? `${tier.title}.` : `${tier.title} · $${price()}`}
					</Text>
					<If when={isSelected() || isCurrent() || isLocked()}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 3,
								paddingHorizontal: 7,
								paddingVertical: 2.5,
								borderRadius: 999,
								backgroundColor: isLocked()
									? "rgba(239, 68, 68, 0.18)"
									: "rgba(255, 255, 255, 0.14)",
							}}
						>
							<If when={!isLocked()}>
								<Icons name="check" size={10} color="#FFFFFF" strokeWidth={2.5} />
							</If>
							<Text
								style={{
									fontSize: 10,
									fontWeight: "600",
									color: isLocked() ? "#FCA5A5" : "#FFFFFF",
								}}
							>
								{isCurrent() ? "当前" : isLocked() ? "需登录" : "已选"}
							</Text>
						</View>
					</If>
				</View>
				<Text
					style={{
						fontSize: 11.5,
						lineHeight: 16.5,
						color: "rgba(245, 244, 240, 0.56)",
						numberOfLines: props.compact ? 2 : 3,
					}}
				>
					{features().join(" · ")}
				</Text>
			</View>
		</View>
	);
}

/** 兼容旧引用：三列并排展示三张编辑风会员套餐卡。 */
export function PlanStampShowcase(props: {
	tiers: readonly PlanStampTier[];
	billingInterval: () => "monthly" | "yearly";
	selectedTierId: () => PlanStampTierId;
	currentTierId?: () => PlanStampTierId;
	locked?: (id: PlanStampTierId) => boolean;
	onSelect: (id: PlanStampTierId) => void;
}) {
	return (
		<View
			style={{
				display: "grid",
				gridTemplateColumns: windowSize().width >= 680 ? "repeat(3, 1fr)" : "1fr",
				gap: 14,
				width: "100%",
			}}
		>
			{props.tiers.map((tier) => (
				<PlanStampCard
					tier={tier}
					billingInterval={props.billingInterval}
					selected={() => props.selectedTierId() === tier.id}
					current={() => props.currentTierId?.() === tier.id}
					locked={() => props.locked?.(tier.id) ?? false}
					onPress={() => props.onSelect(tier.id)}
				/>
			))}
		</View>
	);
}

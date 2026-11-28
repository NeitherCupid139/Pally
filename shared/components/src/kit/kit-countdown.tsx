// CountdownCard —— 倒数日卡（DateCard）：目标日 + 剩余天数。
//
// 数据由调用方给（任务结果里的 ```countdown 围栏，见 `shared/ui/src/card-directive.ts`）：
// 日期来自用户原话（生日 / 考试 / 出发…），剩余天数由本组件按本地时区在渲染时
// **确定性**计算（今天归零、过去显示「已过去」），不引入任何编造值。
//
// 视觉规格（精密时计风格，双尺寸统一单一设计）：
// - 深曜石卡面（#111318）+ 右下暖珊瑚晨光晕 + 细微内高光描边；
// - Small（300×300）：顶栏状态胶囊与日期 + 事件标题 + 巨字读数 + 底部 24 格精密刻度条 + 脚注；
// - Medium（600×300）：左栏事件标题 / 完整日期 / 目标周日历条 + 右栏 48 刻度发光环形表盘与巨字读数。

import { Canvas, Text, View, type CanvasRenderingContext2D } from "nsh";
import { Icons } from "../Icons";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type CountdownVariant = 1 | 2 | 3;

export interface CountdownCardProps {
	/** 倒数的事件名（「考研」「出发去东京」）。 */
	title: string;
	/** 目标日（本地时区 ISO `YYYY-MM-DD`）。 */
	date: string;
	/** 目标日的补充展示（「08:30 开考」）。 */
	time?: string;
	/** 角标（生日 / 截止 / 出发…）。 */
	tag?: string;
	/** 保留兼容字段（现已收口为单一设计）。 */
	variant?: CountdownVariant;
	/** 卡片规格：small（300×300）/ medium（600×300），兼容 s / m。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const CARD_BG = "#111318";
const CARD_SHADOW =
	"0 12px 36px -10px rgba(0,0,0,0.42), 0 2px 8px rgba(0,0,0,0.24), inset 0 0 0 1px rgba(255,255,255,0.08)";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEK_LETTERS = ["日", "一", "二", "三", "四", "五", "六"];

interface ToneSpec {
	primary: string;
	secondary: string;
	glowRgba: string;
	pillBg: string;
	pillFg: string;
	caption: string;
}

function toneFor(left: number | null): ToneSpec {
	if (left === 0) {
		return {
			primary: "#34D399",
			secondary: "#6EE7B7",
			glowRgba: "rgba(52, 211, 153, 0.24)",
			pillBg: "rgba(52, 211, 153, 0.16)",
			pillFg: "#6EE7B7",
			caption: "TODAY",
		};
	}
	if (left !== null && left < 0) {
		return {
			primary: "#94A3B8",
			secondary: "#CBD5E1",
			glowRgba: "rgba(148, 163, 184, 0.16)",
			pillBg: "rgba(148, 163, 184, 0.14)",
			pillFg: "#CBD5E1",
			caption: "DAYS AGO",
		};
	}
	return {
		primary: "#FF6B4A",
		secondary: "#FFB347",
		glowRgba: "rgba(255, 107, 74, 0.24)",
		pillBg: "rgba(255, 107, 74, 0.16)",
		pillFg: "#FF9B7D",
		caption: "DAYS LEFT",
	};
}

/** 解析 `YYYY-MM-DD` 为本地日历日；非法（2 月 30 日等）返回 null。 */
function parseLocalDate(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
	if (!m) return null;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	const at = new Date(y, mo - 1, d);
	return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at : null;
}

/** 今天 0 点到目标 0 点的整天数（负 = 已过去）。 */
export function daysUntil(date: string, now: Date = new Date()): number | null {
	const target = parseLocalDate(date);
	if (!target) return null;
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** 目标日往前数 7 天（含目标日），用于 Medium 档左栏周历条。 */
function weekEndingAt(target: Date): Date[] {
	const days: Date[] = [];
	for (let i = 6; i >= 0; i--) {
		days.push(new Date(target.getFullYear(), target.getMonth(), target.getDate() - i));
	}
	return days;
}

/** 根据剩余天数换算表盘/刻度进度（0.08..1）：越临近目标日越接近满格，今天 = 1。 */
function countdownFill(left: number | null): number {
	if (left === null) return 0.12;
	if (left <= 0) return 1;
	// 30 天内按剩余逼近比例填充，超过 30 天按对数衰减保底，视觉层次自然
	if (left <= 30) return Math.max(0.16, 1 - left / 36);
	return Math.max(0.12, 0.22 - Math.min(0.1, (left - 30) / 3650));
}

/** 绘制卡面底层氛围光晕与微弱点阵质感。 */
function drawBackdrop(cx: CanvasRenderingContext2D, w: number, h: number, glowRgba: string, medium: boolean) {
	cx.clearRect(0, 0, w, h);

	// 1. 主氛围柔光（Small 落在右下，Medium 落在右栏表盘背后）
	const gx = medium ? w * 0.78 : w * 0.86;
	const gy = medium ? h * 0.52 : h * 0.88;
	const gr = medium ? Math.max(w, h) * 0.48 : Math.max(w, h) * 0.72;
	const glow = cx.createRadialGradient(gx, gy, 0, gx, gy, gr);
	glow.addColorStop(0, glowRgba);
	glow.addColorStop(0.55, "rgba(255, 179, 71, 0.05)");
	glow.addColorStop(1, "rgba(17, 19, 24, 0)");
	cx.fillStyle = glow;
	cx.fillRect(0, 0, w, h);

	// 2. 顶部极轻的冷白微光，增加表壳立体感
	const topGlow = cx.createLinearGradient(0, 0, 0, h * 0.35);
	topGlow.addColorStop(0, "rgba(255, 255, 255, 0.045)");
	topGlow.addColorStop(1, "rgba(255, 255, 255, 0)");
	cx.fillStyle = topGlow;
	cx.fillRect(0, 0, w, h * 0.35);
}

/** Small 档底部 24 格精密横向刻度条。 */
function HorizonTicks(props: { fill: number; tone: ToneSpec }) {
	const count = 24;
	const lit = Math.max(1, Math.round(props.fill * count));
	return (
		<Canvas
			accessibilityElementsHidden
			style={{ width: "100%", height: 14 }}
			draw={(cx, box) => {
				const w = box.width;
				const h = box.height;
				if (w <= 0 || h <= 0) return;
				cx.clearRect(0, 0, w, h);
				const barW = 3;
				const gap = (w - barW * count) / (count - 1);
				const grad = cx.createLinearGradient(0, 0, w, 0);
				grad.addColorStop(0, props.tone.primary);
				grad.addColorStop(1, props.tone.secondary);
				for (let i = 0; i < count; i++) {
					const x = i * (barW + gap);
					const active = i < lit;
					const isTip = i === lit - 1;
					const barH = isTip ? h : active ? h * 0.72 : h * 0.48;
					const y = (h - barH) / 2;
					cx.fillStyle = active ? grad : "rgba(255,255,255,0.12)";
					cx.beginPath();
					cx.roundRect(x, y, barW, barH, 1.5);
					cx.fill();
				}
			}}
		/>
	);
}

/** Medium 档右侧 48 刻度发光环形表盘。 */
function OrbitalDial(props: {
	fill: number;
	tone: ToneSpec;
	num: string | number;
	unit: string;
	caption: string;
}) {
	const size = 212;
	const ticks = 48;
	const lit = Math.max(2, Math.round(props.fill * ticks));
	const isWord = typeof props.num === "string" && props.num.length >= 2 && props.num !== "—";

	return (
		<View style={{ width: size, height: size, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
			<Canvas
				accessibilityElementsHidden
				style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}
				draw={(cx) => {
					cx.clearRect(0, 0, size, size);
					const mid = size / 2;
					const outerR = mid - 8;
					const innerR = outerR - 11;

					// 外圈底环微弱轨道
					cx.strokeStyle = "rgba(255,255,255,0.05)";
					cx.lineWidth = 1;
					cx.beginPath();
					cx.arc(mid, mid, innerR - 6, 0, Math.PI * 2);
					cx.stroke();

					// 48 根放射精密刻度（12 点钟起顺时针点亮）
					for (let i = 0; i < ticks; i++) {
						const angle = -Math.PI / 2 + (i / ticks) * Math.PI * 2;
						const active = i < lit;
						const isTip = i === lit - 1;
						const r0 = isTip ? innerR - 3 : active ? innerR : innerR + 2;
						const r1 = isTip ? outerR + 2 : outerR;

						const x0 = mid + Math.cos(angle) * r0;
						const y0 = mid + Math.sin(angle) * r0;
						const x1 = mid + Math.cos(angle) * r1;
						const y1 = mid + Math.sin(angle) * r1;

						cx.lineCap = "round";
						cx.lineWidth = isTip ? 3 : active ? 2.2 : 1.5;
						if (active) {
							const ratio = lit > 1 ? i / (lit - 1) : 1;
							cx.strokeStyle = ratio > 0.65 ? props.tone.secondary : props.tone.primary;
						} else {
							cx.strokeStyle = "rgba(255,255,255,0.13)";
						}
						cx.beginPath();
						cx.moveTo(x0, y0);
						cx.lineTo(x1, y1);
						cx.stroke();
					}
				}}
			/>
			{/* 表盘中心读数 */}
			<View style={{ alignItems: "center", justifyContent: "center", gap: 2 }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
					<Text
						style={{
							fontSize: isWord ? 38 : 64,
							lineHeight: isWord ? 44 : 68,
							fontWeight: "700",
							fontVariant: ["tabular-nums"],
							letterSpacing: isWord ? -1 : -3,
							color: "#FFFFFF",
						}}
					>
						{props.num}
					</Text>
					<If when={props.unit !== ""}>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 18,
								fontWeight: "600",
								color: props.tone.pillFg,
							}}
						>
							{props.unit}
						</Text>
					</If>
				</View>
				<Text
					style={{
						fontFamily: MONO,
						fontSize: 10,
						lineHeight: 13,
						fontWeight: "600",
						letterSpacing: 1.4,
						color: "rgba(255,255,255,0.45)",
					}}
				>
					{props.caption}
				</Text>
			</View>
		</View>
	);
}

export function CountdownCard(props: CountdownCardProps) {
	const left = daysUntil(props.date);
	const target = parseLocalDate(props.date);
	const medium = isMediumWidget(props.size);
	const tone = toneFor(left);
	const fill = countdownFill(left);

	const weekday = target ? WEEKDAYS[target.getDay()] : "";
	const shortDate = target
		? `${String(target.getMonth() + 1).padStart(2, "0")}.${String(target.getDate()).padStart(2, "0")}`
		: props.date;
	const fullDate = target
		? `${target.getFullYear()} 年 ${target.getMonth() + 1} 月 ${target.getDate()} 日`
		: props.date;
	const dotted = props.date.replace(/-/g, ".");

	const num: string | number =
		left === null ? "—" : left === 0 ? "今天" : Math.abs(left);
	const unit = left === null || left === 0 ? "" : "天";
	const statusLine =
		left === null
			? "日期无效"
			: left === 0
				? "就是今天"
				: left < 0
					? "已过去"
					: "距离目标日";
	const isWord = typeof num === "string" && num.length >= 2 && num !== "—";

	const accessibility = `倒数日 ${props.title}，${props.date}${
		left === null
			? ""
			: left === 0
				? "，就是今天"
				: left < 0
					? `，已过去 ${Math.abs(left)} 天`
					: `，还有 ${left} 天`
	}`;

	const tagPill = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 6,
				paddingHorizontal: 10,
				paddingVertical: 4,
				borderRadius: 999,
				backgroundColor: tone.pillBg,
				flexShrink: 0,
			}}
		>
			<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone.primary }} />
			<Text
				style={{
					fontSize: 11,
					lineHeight: 14,
					fontWeight: "600",
					letterSpacing: props.tag ? 0.2 : 1.1,
					color: tone.pillFg,
				}}
			>
				{props.tag ?? "COUNTDOWN"}
			</Text>
		</View>
	);

	const week = target ? weekEndingAt(target) : [];

	return (
		<View
			testID={props.testID ?? "countdown-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...widgetFrameStyle(props.size, props.width),
				position: "relative",
				borderRadius: 26,
				backgroundColor: CARD_BG,
				boxShadow: CARD_SHADOW,
				overflow: "hidden",
			}}
		>
			{/* 氛围暖光背景层 */}
			<Canvas
				accessibilityElementsHidden
				style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none" }}
				draw={(cx, box) => {
					if (box.width <= 0 || box.height <= 0) return;
					drawBackdrop(cx, box.width, box.height, tone.glowRgba, medium);
				}}
			/>

			<If
				when={medium}
				else={
					/* Small · 300 × 300 */
					<View style={{ flex: 1, padding: 20, justifyContent: "space-between" }}>
						{/* 顶栏：发光标签胶囊 + 精简日期 */}
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
							{tagPill}
							<Text
								style={{
									fontFamily: MONO,
									fontSize: 11,
									lineHeight: 15,
									fontWeight: "500",
									color: "rgba(255,255,255,0.48)",
								}}
							>
								{weekday ? `${shortDate} ${weekday}` : shortDate}
							</Text>
						</View>

						{/* 中央：事件标题 + 巨字读数 */}
						<View style={{ gap: 2 }}>
							<Text
								style={{
									fontSize: 17,
									lineHeight: 22,
									fontWeight: "600",
									color: "rgba(255,255,255,0.92)",
									numberOfLines: 1,
								}}
							>
								{props.title}
							</Text>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 4 }}>
								<Text
									style={{
										fontSize: isWord ? 48 : 72,
										lineHeight: isWord ? 54 : 76,
										fontWeight: "700",
										fontVariant: ["tabular-nums"],
										letterSpacing: isWord ? -1.5 : -3.5,
										color: "#FFFFFF",
									}}
								>
									{num}
								</Text>
								<If when={unit !== ""}>
									<Text
										style={{
											fontSize: 16,
											lineHeight: 22,
											fontWeight: "600",
											color: tone.pillFg,
										}}
									>
										{unit}
									</Text>
								</If>
							</View>
						</View>

						{/* 底部：24 格精密刻度条 + 日期时间脚注 */}
						<View style={{ gap: 10 }}>
							<HorizonTicks fill={fill} tone={tone} />
							<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
									<Icons name="calendar-days" size={11.5} color="rgba(255,255,255,0.42)" />
									<Text style={{ fontFamily: MONO, fontSize: 11, lineHeight: 15, color: "rgba(255,255,255,0.52)" }}>
										{dotted}
									</Text>
								</View>
								<If when={!!props.time}>
									<Text
										style={{
											fontSize: 11,
											lineHeight: 15,
											color: "rgba(255,255,255,0.45)",
											numberOfLines: 1,
										}}
									>
										{props.time}
									</Text>
								</If>
							</View>
						</View>
					</View>
				}
			>
				{/* Medium · 600 × 300 */}
				<View style={{ flex: 1, flexDirection: "row", alignItems: "center", padding: 24, gap: 24 }}>
					{/* 左栏：标签、事件大标题、完整日期时间 + 底部目标周历条 */}
					<View style={{ flex: 1, minWidth: 0, height: "100%", justifyContent: "space-between" }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
							{tagPill}
							<Text style={{ fontSize: 12, lineHeight: 16, color: "rgba(255,255,255,0.45)" }}>
								{statusLine}
							</Text>
						</View>

						<View style={{ gap: 6 }}>
							<Text
								style={{
									fontSize: 26,
									lineHeight: 32,
									fontWeight: "700",
									letterSpacing: -0.4,
									color: "#FFFFFF",
									numberOfLines: 2,
								}}
							>
								{props.title}
							</Text>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
								<Icons name="calendar-days" size={13} color="rgba(255,255,255,0.48)" />
								<Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(255,255,255,0.62)" }}>
									{weekday ? `${fullDate} · ${weekday}` : fullDate}
								</Text>
								<If when={!!props.time}>
									<Text style={{ fontSize: 13, lineHeight: 18, color: "rgba(255,255,255,0.42)" }}>
										{`· ${props.time}`}
									</Text>
								</If>
							</View>
						</View>

						{/* 目标日所在周的 7 日精简日历条 */}
						<If when={week.length > 0}>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									paddingHorizontal: 10,
									paddingVertical: 8,
									borderRadius: 16,
									backgroundColor: "rgba(255,255,255,0.04)",
									borderWidth: 1,
									borderColor: "rgba(255,255,255,0.06)",
								}}
							>
								{week.map((day) => {
									const isTarget = target !== null && day.getTime() === target.getTime();
									return (
										<View style={{ alignItems: "center", gap: 4, width: 32 }}>
											<Text
												style={{
													fontSize: 9.5,
													lineHeight: 12,
													fontWeight: "500",
													color: isTarget ? tone.pillFg : "rgba(255,255,255,0.38)",
												}}
											>
												{WEEK_LETTERS[day.getDay()]}
											</Text>
											<View
												style={{
													width: 26,
													height: 26,
													borderRadius: 9,
													alignItems: "center",
													justifyContent: "center",
													backgroundColor: isTarget ? tone.primary : "transparent",
												}}
											>
												<Text
													style={{
														fontSize: 12,
														lineHeight: 15,
														fontWeight: isTarget ? "700" : "500",
														fontVariant: ["tabular-nums"],
														color: isTarget ? "#FFFFFF" : "rgba(255,255,255,0.72)",
													}}
												>
													{day.getDate()}
												</Text>
											</View>
										</View>
									);
								})}
							</View>
						</If>
					</View>

					{/* 右栏：48 刻度发光环形表盘 */}
					<OrbitalDial
						fill={fill}
						tone={tone}
						num={num}
						unit={unit}
						caption={tone.caption}
					/>
				</View>
			</If>
		</View>
	);
}

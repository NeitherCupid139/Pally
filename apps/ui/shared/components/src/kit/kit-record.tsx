// RecordCard —— 纯白拟物票据、凭证与里程碑原语卡（融合 ViennaReceipt / BoardingPass / SpotlightCard）：
// 统一 Pally 纯白卡片外壳（彻底移除暗黑外框与发黄纸底），三种专业变体：
//   - receipt：纯白卡内嵌极浅灰展台 + 干净纯白锯齿小票（Canvas 锯齿边 + 虚线 + 等宽单价 + 条形码）
//   - pass：纯白登机牌航段（PVG → NRT）+ 缺口虚线 + 状态徽标 + 条形码
//   - spotlight：淡色渐隐氛围头 + 跨界悬浮日历牌 + 进度条与指标
// 明细行支持点选高亮与方向键切换。

import { Canvas, Scroll, Text, View, colorScheme, signal, type CanvasRenderingContext2D } from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { SpotlightCard, type SpotlightStat } from "./kit-spotlight";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	widgetWellStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface RecordLineItem {
	label: string;
	value: string;
	sub?: string;
}

export interface RecordCardProps {
	title: string;
	subtitle?: string;
	variant?: "receipt" | "pass" | "spotlight";
	accent?: string;
	status?: string;
	/** pass 航段起点 / 终点 */
	fromCode?: string;
	fromLabel?: string;
	toCode?: string;
	toLabel?: string;
	/** receipt / pass 明细行 */
	items?: RecordLineItem[];
	/** Medium 档右侧附加明细（如付款方式 / 分类 / 备注） */
	details?: RecordLineItem[];
	totalLabel?: string;
	totalValue?: string;
	code?: string;
	/** spotlight 专属字段 */
	plateTop?: string;
	plateMain?: string;
	stats?: SpotlightStat[];
	progress?: { ratio: number; label: string; value: string };
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

function drawBarcode(cx: CanvasRenderingContext2D, w: number, h: number, seed: string, color: string) {
	cx.clearRect(0, 0, w, h);
	cx.fillStyle = color;
	let hash = 2166136261;
	for (let i = 0; i < seed.length; i++) {
		hash ^= seed.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	let x = 2;
	let step = 0;
	while (x < w - 3) {
		hash = Math.imul(hash ^ (step * 37), 16777619) >>> 0;
		const barW = (hash % 3) + 1;
		const gap = ((hash >> 3) % 2) + 1.5;
		if ((hash & 1) === 0 || step % 3 === 0) cx.fillRect(x, 0, barW, h);
		x += barW + gap;
		step++;
	}
}

function drawZigZag(cx: CanvasRenderingContext2D, w: number, h: number, top: boolean, fill: string, stroke: string) {
	if (w <= 0 || h <= 0) return;
	cx.clearRect(0, 0, w, h);
	const count = Math.max(8, Math.round(w / 10));
	const step = w / count;
	const tip = top ? 1 : h - 1;
	const base = top ? h : 0;
	cx.fillStyle = fill;
	cx.beginPath();
	cx.moveTo(0, base);
	for (let i = 0; i < count; i++) {
		cx.lineTo(i * step + step / 2, tip);
		cx.lineTo((i + 1) * step, base);
	}
	cx.closePath();
	cx.fill();
	cx.strokeStyle = stroke;
	cx.lineWidth = 0.8;
	cx.beginPath();
	for (let i = 0; i < count; i++) {
		if (i === 0) cx.moveTo(0, base);
		cx.lineTo(i * step + step / 2, tip);
		cx.lineTo((i + 1) * step, base);
	}
	cx.stroke();
}

export function RecordCard(props: RecordCardProps) {
	const variant = props.variant ?? "receipt";
	if (variant === "spotlight") {
		return (
			<SpotlightCard
				title={props.title}
				subtitle={props.subtitle}
				accent={props.accent ?? "#6366F1"}
				plateTop={props.plateTop ?? "DAY"}
				plateMain={props.plateMain ?? "01"}
				badgeText={props.status}
				stats={props.stats ?? []}
				progress={props.progress}
				note={props.note}
				size={props.size}
				width={props.width}
				testID={props.testID ?? "record-spotlight-card"}
				accessibilityLabel={props.accessibilityLabel}
			/>
		);
	}

	const medium = isMediumWidget(props.size);
	const accent = props.accent ?? (variant === "pass" ? "#2563EB" : T.accent);
	const dark = () => colorScheme() === "dark";
	const tintAlpha = () => (dark() ? 0.2 : 0.1);
	const items = props.items ?? [];
	const details = props.details ?? [];
	const isReceipt = variant === "receipt";

	const selectedIdx = signal<number | null>(null);
	const moveSelection = (delta: number) => {
		if (items.length === 0) return;
		const cur = selectedIdx();
		if (cur === null) {
			selectedIdx.set(delta > 0 ? 0 : items.length - 1);
			return;
		}
		selectedIdx.set(((cur + delta) % items.length + items.length) % items.length);
	};

	const tearLine = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginVertical: 4 }} accessibilityElementsHidden>
			{Array.from({ length: medium ? 16 : 14 }).map(() => (
				<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
			))}
		</View>
	);

	const lineList = (
		<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 4 }}>
			<View
				focusable
				onKeyDown={(e: any) => {
					if (e.key === "ArrowDown" || e.key === "Down") moveSelection(1);
					else if (e.key === "ArrowUp" || e.key === "Up") moveSelection(-1);
					else if (e.key === "Home" && items.length > 0) selectedIdx.set(0);
					else if (e.key === "End" && items.length > 0) selectedIdx.set(items.length - 1);
				}}
				style={{ gap: 4 }}
			>
				{items.map((item, idx) => {
					const isSel = () => selectedIdx() === idx;
					return (
						<Button
							role="option"
							selected={isSel()}
							accessibilityLabel={`${item.label} ${item.value}`}
							onPress={() => selectedIdx.set(isSel() ? null : idx)}
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 8,
								paddingHorizontal: 6,
								paddingVertical: 4,
								borderRadius: 8,
								backgroundColor: isSel() ? widgetAlpha(accent, tintAlpha()) : "transparent",
							}}
						>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text
									style={{
										...(isReceipt ? { fontFamily: "monospace" } : {}),
										fontSize: isReceipt ? 11.5 : 12.5,
										lineHeight: 16,
										fontWeight: "500",
										color: T.foreground,
										numberOfLines: 1,
									}}
								>
									{item.label}
								</Text>
								<If when={!!item.sub}>
									<Text style={{ ...WIDGET_NUM, fontSize: 10, lineHeight: 13, color: T.muted, numberOfLines: 1 }}>
										{item.sub}
									</Text>
								</If>
							</View>
							<Text
								style={{
									...WIDGET_NUM,
									...(isReceipt ? { fontFamily: "monospace" } : {}),
									fontSize: isReceipt ? 11.5 : 12.5,
									lineHeight: 16,
									fontWeight: "600",
									color: T.foreground,
									flexShrink: 0,
								}}
							>
								{item.value}
							</Text>
						</Button>
					);
				})}
			</View>
		</Scroll>
	);

	// ── Receipt 变体：纯白卡片内嵌极浅灰微凹展台 + 干净纯白锯齿小票（零黑框） ──
	if (isReceipt) {
		const paperFill = () => (dark() ? "#202024" : "#FFFFFF");
		const paperEdge = () => (dark() ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)");

		const paperSlip = (
			<View style={{ flex: 1, minHeight: 0, ...widgetWellStyle(16), padding: 10 }}>
				<View style={{ flex: 1, minHeight: 0 }}>
					<Canvas style={{ width: "100%", height: 7 }} draw={(cx, box) => drawZigZag(cx, box.width, box.height, true, paperFill(), paperEdge())} />
					<View
						style={{
							flex: 1,
							minHeight: 0,
							backgroundColor: paperFill(),
							borderLeftWidth: 0.5,
							borderRightWidth: 0.5,
							borderColor: paperEdge(),
							paddingHorizontal: 14,
							paddingVertical: 10,
							justifyContent: "space-between",
							gap: 4,
						}}
					>
						<View style={{ alignItems: "center", gap: 2 }}>
							<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 16, fontWeight: "700", letterSpacing: 0.6, color: T.foreground, numberOfLines: 1 }}>
								{props.title}
							</Text>
							<If when={!!props.subtitle}>
								<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 10, lineHeight: 13, color: T.muted, numberOfLines: 1 }}>
									{props.subtitle}
								</Text>
							</If>
						</View>
						{tearLine}
						{lineList}
						<If when={!!props.totalValue}>
							<View>
								{tearLine}
								<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: 4 }}>
									<Text style={{ fontFamily: "monospace", fontSize: 11, fontWeight: "700", color: T.muted }}>
										{props.totalLabel ?? "TOTAL"}
									</Text>
									<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 16, fontWeight: "700", color: T.foreground }}>
										{props.totalValue}
									</Text>
								</View>
							</View>
						</If>
						<If when={!!props.code && !medium}>
							<View style={{ alignItems: "center", paddingTop: 2 }}>
								<Canvas style={{ width: 180, height: 18 }} draw={(cx) => drawBarcode(cx, 180, 18, props.code ?? "PALLY", T.foreground)} />
							</View>
						</If>
					</View>
					<Canvas style={{ width: "100%", height: 7 }} draw={(cx, box) => drawZigZag(cx, box.width, box.height, false, paperFill(), paperEdge())} />
				</View>
			</View>
		);

		return (
			<View
				testID={props.testID ?? "record-receipt-card"}
				role="group"
				accessibilityLabel={props.accessibilityLabel ?? props.title}
				style={{
					...widgetSurfaceStyle(props.size, props.width),
					padding: medium ? 16 : 12,
					flexDirection: medium ? "row" : "column",
					gap: medium ? 18 : 0,
				}}
			>
				<If when={medium} else={paperSlip}>
					<View style={{ width: 292, flexShrink: 0 }}>{paperSlip}</View>
					<View style={{ flex: 1, minWidth: 0, paddingVertical: 6, justifyContent: "space-between" }}>
						<View style={{ gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
								<Text style={{ fontSize: 12, fontWeight: "600", color: T.muted }}>
									{props.totalLabel ?? "实付金额"}
								</Text>
								<If when={!!props.status}>
									<View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: widgetAlpha(accent, tintAlpha()) }}>
										<Text style={{ fontSize: 10.5, fontWeight: "600", color: accent }}>{props.status}</Text>
									</View>
								</If>
							</View>
							<Text style={{ ...WIDGET_NUM, fontSize: 34, lineHeight: 38, fontWeight: "600", letterSpacing: -1.4, color: T.foreground }}>
								{props.totalValue ?? ""}
							</Text>
						</View>

						<View style={{ gap: 6 }}>
							{(details.length > 0 ? details : items.slice(0, 3)).slice(0, 4).map((d) => (
								<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: T.hoverTint }}>
									<Text style={{ fontSize: 11.5, color: T.muted }}>{d.label}</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 12, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>{d.value}</Text>
								</View>
							))}
						</View>

						<If when={!!props.code}>
							<View style={{ alignItems: "center", gap: 2 }}>
								<Canvas style={{ width: 210, height: 22 }} draw={(cx) => drawBarcode(cx, 210, 22, props.code ?? "PALLY", T.foreground)} />
								<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 9.5, letterSpacing: 1.4, color: T.muted }}>{props.code}</Text>
							</View>
						</If>
					</View>
				</If>
			</View>
		);
	}

	// ── Pass 变体：纯白登机牌与凭证 ──
	const passHeader = (
		<View style={{ gap: 10 }}>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 14, lineHeight: 19, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>{props.title}</Text>
					<If when={!!props.subtitle}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.subtitle}</Text>
					</If>
				</View>
				<If when={!!props.status}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: widgetAlpha(accent, tintAlpha()), flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: accent }}>{props.status}</Text>
					</View>
				</If>
			</View>

			<If when={!!props.fromCode || !!props.toCode}>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
					<View>
						<Text style={{ ...WIDGET_NUM, fontSize: 28, lineHeight: 32, fontWeight: "700", letterSpacing: -0.6, color: T.foreground }}>
							{props.fromCode ?? ""}
						</Text>
						<If when={!!props.fromLabel}>
							<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{props.fromLabel}</Text>
						</If>
					</View>
					<View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
						<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
						<Icons name="plane" size={16} color={accent} />
						<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
					</View>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ ...WIDGET_NUM, fontSize: 28, lineHeight: 32, fontWeight: "700", letterSpacing: -0.6, color: T.foreground }}>
							{props.toCode ?? ""}
						</Text>
						<If when={!!props.toLabel}>
							<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{props.toLabel}</Text>
						</If>
					</View>
				</View>
			</If>
		</View>
	);

	const barcodeFooter = (
		<If when={!!props.code}>
			<View style={{ alignItems: "center", gap: 3 }}>
				<Canvas style={{ width: 210, height: 24 }} draw={(cx) => drawBarcode(cx, 210, 24, props.code ?? "PALLY", T.foreground)} />
				<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 9.5, letterSpacing: 1.4, color: T.muted }}>{props.code}</Text>
			</View>
		</If>
	);

	return (
		<View
			testID={props.testID ?? "record-pass-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? props.title}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 18 : 8,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, minHeight: 0, justifyContent: "space-between", gap: 6 }}>
						{passHeader}
						{tearLine}
						{lineList}
						{barcodeFooter}
					</View>
				}
			>
				<View style={{ width: 256, flexShrink: 0, justifyContent: "space-between" }}>
					{passHeader}
					{barcodeFooter}
				</View>
				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flex: 1, minWidth: 0, minHeight: 0, justifyContent: "space-between", gap: 8 }}>
					{lineList}
					<If when={!!props.note}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.note}</Text>
					</If>
				</View>
			</If>
		</View>
	);
}

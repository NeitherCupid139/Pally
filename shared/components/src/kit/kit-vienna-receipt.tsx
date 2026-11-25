// ViennaReceipt —— 维也纳打印店风格的票据 UI（带锯齿撕边纸质小票 + 双栏暗色信息卡）。
//
// 1:1 复刻自 Receipt UI HTML 原型：
//  1. 主暗色框架（.app-frame）：圆角 20px，暗黑底色，柔和高投影。
//  2. 纸质小票（.receipt）：象牙白底色（#f8f8f6）、墨黑文字（#222222）、等宽字体；
//     顶部与底部各 6px 三角锯齿边（Canvas 矢量绘制）；中部横向半透明折痕；
//     虚线分隔、商品行（带数量与单价二级缩进）、NET/VAT/TOTAL 合计、付款卡号、
//     条形码（Canvas 绘制）与页脚。
//  3. 底部两栏卡片（.cards-grid）：
//     - Amount 卡片：大号金额（28px）、EUR 胶囊徽标、Net、VAT、报税说明。
//     - Details 卡片：分类、付款日期、供应商联系人（dim）、项目（link）、备注。

import {
	Canvas,
	Scroll,
	Text,
	View,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type DimensionValue,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 数据定义
// ---------------------------------------------------------------------------

export interface VrLineItem {
	qty: number;
	name: string;
	unitPrice?: number;
	total?: number;
	taxMark?: string;
}

export interface VrPayment {
	method: string;
	amount: number;
	cardMask?: string;
	mode?: string;
	authCode?: string;
	terminal?: string;
	status?: string;
}

export interface VrDetailItem {
	label: string;
	value: string;
	style?: "normal" | "dim" | "link";
}

export interface VrReceiptData {
	store: string;
	address?: string;
	website?: string;
	vatNo?: string;
	receiptNo: string;
	tillNo?: string;
	date: string;
	time?: string;
	servedBy?: string;
	items: VrLineItem[];
	net: number;
	taxLabel: string;
	taxAmount: number;
	total: number;
	currency: string;
	payment: VrPayment;
	barcode: string;
	footerTitle?: string;
	footerSub?: string;
	vatNote?: string;
	details: VrDetailItem[];
}

// ---------------------------------------------------------------------------
// 调色板（严格对齐原 HTML 的 CSS 变量）
// ---------------------------------------------------------------------------

const PALETTE = {
	bgFrame: "#141414",
	bgCard: "#1b1b1d",
	borderCard: "#2a2a2d",
	textPrimary: "#f5f5f7",
	textMuted: "#8e8e93",
	textDim: "#636366",
	accentBlue: "#6495ed",
	badgeBg: "#262629",
	badgeBorder: "#353538",
	paperBg: "#f6f5f0",
	paperInk: "#222222",
	paperSub: "#3a3a3a",
	paperFootSub: "#444444",
	paperDashed: "#888888",
	paperEdge: "rgba(0, 0, 0, 0.1)",
} as const;

// ---------------------------------------------------------------------------
// 样式定义
// ---------------------------------------------------------------------------

const MONO = "monospace";

const RECEIPT_CONTAINER: ViewStyle = {
	width: 316,
	maxWidth: "100%",
};

const PAPER_BODY: ViewStyle = {
	backgroundColor: PALETTE.paperBg,
	borderLeftWidth: 1,
	borderRightWidth: 1,
	borderColor: PALETTE.paperEdge,
	paddingHorizontal: 20,
	paddingTop: 18,
	paddingBottom: 16,
};

const ZIG_CANVAS_H = 12;
const ZIG_TEETH_H = 7;

const ZIG_CANVAS: ViewStyle = {
	width: "100%",
	height: ZIG_CANVAS_H,
};

const DASHED_LINE: ViewStyle = {
	height: 1,
	borderTopWidth: 1,
	borderStyle: "dashed",
	borderTopColor: PALETTE.paperDashed,
	marginVertical: 10,
};

const ROW: ViewStyle = {
	flexDirection: "row",
	justifyContent: "space-between",
	alignItems: "baseline",
};

const paperFont = (overrides?: Partial<TextStyle>): TextStyle => ({
	fontFamily: MONO,
	fontSize: 11,
	lineHeight: 16,
	color: PALETTE.paperInk,
	fontVariant: ["tabular-nums"],
	...overrides,
});

// 条形码数据（精确复制 SVG viewBox="0 0 220 36" 里的 50 根条码）
const BAR_SEGMENTS: [number, number][] = [
	[2, 2], [6, 1], [9, 3], [14, 1], [17, 2], [22, 4], [28, 1], [31, 2],
	[36, 3], [41, 1], [44, 2], [49, 1], [52, 4], [58, 2], [62, 1], [66, 3],
	[71, 2], [76, 1], [79, 3], [84, 2], [89, 1], [92, 4], [98, 1], [102, 2],
	[106, 3], [111, 1], [114, 2], [119, 3], [124, 1], [128, 2], [132, 4],
	[138, 1], [142, 2], [146, 3], [151, 1], [155, 2], [159, 1], [163, 4],
	[169, 2], [173, 1], [177, 3], [182, 2], [186, 1], [190, 3], [195, 2],
	[200, 1], [204, 3], [209, 2], [213, 1], [216, 2],
];

const drawBarcode = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	cx.fillStyle = PALETTE.paperInk;
	const scale = size.width / 220;
	for (const [x, w] of BAR_SEGMENTS) {
		cx.fillRect(x * scale, 0, Math.max(w * scale, 1), size.height);
	}
};

const drawZigTop = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	const count = Math.max(1, Math.round(size.width / 10));
	const step = size.width / count;
	const baseY = size.height;
	const peakY = size.height - ZIG_TEETH_H;

	cx.save();
	cx.shadowColor = "rgba(0, 0, 0, 0.14)";
	cx.shadowBlur = 4;
	cx.shadowOffsetY = -1;
	cx.fillStyle = PALETTE.paperBg;
	cx.beginPath();
	cx.moveTo(0, baseY);
	for (let i = 0; i < count; i++) {
		const x0 = i * step;
		cx.lineTo(x0 + step / 2, peakY);
		cx.lineTo(x0 + step, baseY);
	}
	cx.closePath();
	cx.fill();
	cx.restore();

	cx.strokeStyle = PALETTE.paperEdge;
	cx.lineWidth = 1;
	cx.lineJoin = "round";
	cx.beginPath();
	cx.moveTo(0.5, baseY);
	for (let i = 0; i < count; i++) {
		const x0 = i * step;
		cx.lineTo(x0 + step / 2, peakY);
		cx.lineTo(x0 + step - (i === count - 1 ? 0.5 : 0), baseY);
	}
	cx.stroke();
};

const drawZigBottom = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	const count = Math.max(1, Math.round(size.width / 10));
	const step = size.width / count;
	const tipY = ZIG_TEETH_H;

	cx.save();
	cx.shadowColor = "rgba(0, 0, 0, 0.18)";
	cx.shadowBlur = 5;
	cx.shadowOffsetY = 2;
	cx.fillStyle = PALETTE.paperBg;
	cx.beginPath();
	cx.moveTo(0, 0);
	for (let i = 0; i < count; i++) {
		const x0 = i * step;
		cx.lineTo(x0 + step / 2, tipY);
		cx.lineTo(x0 + step, 0);
	}
	cx.closePath();
	cx.fill();
	cx.restore();

	cx.strokeStyle = PALETTE.paperEdge;
	cx.lineWidth = 1;
	cx.lineJoin = "round";
	cx.beginPath();
	cx.moveTo(0.5, 0);
	for (let i = 0; i < count; i++) {
		const x0 = i * step;
		cx.lineTo(x0 + step / 2, tipY);
		cx.lineTo(x0 + step - (i === count - 1 ? 0.5 : 0), 0);
	}
	cx.stroke();
};

const fmt = (n: number) => n.toFixed(2);

// ---------------------------------------------------------------------------
// 组件本体
// ---------------------------------------------------------------------------

export function ViennaReceipt(props: {
	data: VrReceiptData;
	size?: WidgetSizeInput;
	width?: DimensionValue;
	testID?: string;
}) {
	const medium = isMediumWidget(props.size);
	const d = props.data;

	return (
		<View
			testID={props.testID ?? "receipt-ui"}
			role="group"
			accessibilityLabel={`${d.store} 的小票`}
			style={[RECEIPT_CONTAINER, widgetFrameStyle(props.size, typeof props.width === "number" ? props.width : undefined)]}
		>
			{/* 顶部锯齿边缘 */}
			<Canvas style={ZIG_CANVAS} draw={drawZigTop} />

			{/* 纸质小票正文 */}
			<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ ...PAPER_BODY, paddingHorizontal: medium ? 24 : 18, paddingVertical: 14 }}>
				{/* 抬头 */}
				<View style={{ alignItems: "center", marginBottom: 12 }}>
					<Text
						style={paperFont({
							fontSize: 13.5,
							fontWeight: "700",
							letterSpacing: 0.5,
							marginBottom: 3,
						})}
					>
						{d.store}
					</Text>
					<If when={!!d.address}>
						<Text style={paperFont({ fontSize: 10.5, color: PALETTE.paperSub })}>
							{d.address}
						</Text>
					</If>
					<If when={!!d.website}>
						<Text style={paperFont({ fontSize: 10.5, color: PALETTE.paperSub })}>
							{d.website}
						</Text>
					</If>
					<If when={!!d.vatNo}>
						<Text style={paperFont({ fontSize: 10.5, color: PALETTE.paperSub })}>
							{d.vatNo}
						</Text>
					</If>
				</View>

				<View style={DASHED_LINE} />

				{/* 编号与日期 */}
				<View style={ROW}>
					<Text style={paperFont()}>{d.receiptNo}</Text>
					<If when={!!d.tillNo}>
						<Text style={paperFont()}>{d.tillNo}</Text>
					</If>
				</View>
				<View style={ROW}>
					<Text style={paperFont()}>{d.date}</Text>
					<If when={!!d.time}>
						<Text style={paperFont()}>{d.time}</Text>
					</If>
				</View>
				<If when={!!d.servedBy}>
					<Text style={paperFont()}>{d.servedBy}</Text>
				</If>

				<View style={DASHED_LINE} />

				{/* 商品列表 */}
				<Each of={d.items} key={(item, i) => `${item.name}-${i}`}>
					{(item) => {
						const it = item();
						const itemTotal = it.total ?? (it.qty * (it.unitPrice ?? 0));
						const mark = it.taxMark ? ` ${it.taxMark}` : "";

						// 如果没有单价或是单行商品
						if (it.unitPrice === undefined || it.qty === 1) {
							return (
								<View style={[ROW, { marginBottom: 5 }]}>
									<Text style={paperFont()}>{`${it.qty} x ${it.name}`}</Text>
									<Text style={paperFont()}>{`${fmt(itemTotal)}${mark}`}</Text>
								</View>
							);
						}

						return (
							<View style={{ marginBottom: 5 }}>
								<Text style={paperFont()}>{`${it.qty} x ${it.name}`}</Text>
								<View style={[ROW, { paddingLeft: 22 }]}>
									<Text style={paperFont()}>{`@ ${fmt(it.unitPrice)}`}</Text>
									<Text style={paperFont()}>{`${fmt(itemTotal)}${mark}`}</Text>
								</View>
							</View>
						);
					}}
				</Each>

				{/* 折痕与总计 */}
				<View
					style={{
						position: "relative",
						marginHorizontal: -20,
						paddingHorizontal: 20,
						paddingTop: 8,
						marginVertical: 10,
						backgroundImage:
							"linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.02) 43%, rgba(0,0,0,0) 100%)",
					}}
				>
					<View style={[DASHED_LINE, { marginTop: 0 }]} />
					<View style={ROW}>
						<Text style={paperFont()}>NET</Text>
						<Text style={paperFont()}>{fmt(d.net)}</Text>
					</View>
					<View style={ROW}>
						<Text style={paperFont()}>{d.taxLabel}</Text>
						<Text style={paperFont()}>{fmt(d.taxAmount)}</Text>
					</View>
					<View style={[ROW, { marginTop: 4 }]}>
						<Text style={paperFont({ fontSize: 13, fontWeight: "700" })}>
							{`TOTAL ${d.currency}`}
						</Text>
						<Text style={paperFont({ fontSize: 13, fontWeight: "700" })}>
							{fmt(d.total)}
						</Text>
					</View>
					<If when={!!d.vatNote}>
						<Text
							style={paperFont({
								fontSize: 10,
								lineHeight: 14,
								marginTop: 8,
								color: PALETTE.paperFootSub,
							})}
						>
							{d.vatNote}
						</Text>
					</If>
				</View>

				<View style={DASHED_LINE} />

				{/* 支付卡信息 */}
				<View style={ROW}>
					<Text style={paperFont()}>{d.payment.method}</Text>
					<Text style={paperFont()}>{fmt(d.payment.amount)}</Text>
				</View>
				<If when={!!d.payment.cardMask || !!d.payment.mode}>
					<View style={ROW}>
						<Text style={paperFont()}>{d.payment.cardMask ?? ""}</Text>
						<Text style={paperFont()}>{d.payment.mode ?? ""}</Text>
					</View>
				</If>
				<If when={!!d.payment.authCode || !!d.payment.terminal}>
					<View style={ROW}>
						<Text style={paperFont()}>{`AUTH ${d.payment.authCode ?? ""}`}</Text>
						<Text style={paperFont()}>{`TERMINAL ${d.payment.terminal ?? ""}`}</Text>
					</View>
				</If>
				<If when={!!d.payment.status}>
					<Text style={paperFont()}>{d.payment.status}</Text>
				</If>

				<View style={DASHED_LINE} />

				{/* 附加明细（Project / PO / Note 一类；label 左、value 右，link 划重点色） */}
				<If when={d.details.length > 0}>
					<View>
						<Each of={d.details} key={(item, i) => `${item.label}-${i}`}>
							{(item) => {
								const it = item();
								return (
									<View style={[ROW, { marginBottom: 4 }]}>
										<Text style={paperFont({ fontSize: 10.5, color: PALETTE.paperSub })}>
											{it.label}
										</Text>
										<Text
											style={paperFont({
												fontSize: 10.5,
												fontWeight: it.style === "dim" ? "400" : "500",
												color:
													it.style === "dim"
														? PALETTE.paperFootSub
														: it.style === "link"
															? PALETTE.accentBlue
															: PALETTE.paperInk,
											})}
										>
											{it.value}
										</Text>
									</View>
								);
							}}
						</Each>
					</View>
					<View style={DASHED_LINE} />
				</If>

				{/* 条形码区域 */}
				<View style={{ marginVertical: 14, alignItems: "center" }}>
					<Canvas style={{ width: "100%", height: 36 }} draw={drawBarcode} />
					<Text
						style={paperFont({
							fontSize: 10.5,
							letterSpacing: 1,
							marginTop: 5,
							color: "#333333",
							textAlign: "center",
						})}
					>
						{d.barcode}
					</Text>
				</View>

				{/* 底部感谢与保留说明 */}
				<View style={{ alignItems: "center", marginTop: 10 }}>
					<If when={!!d.footerTitle}>
						<Text
							style={paperFont({
								fontSize: 11,
								fontWeight: "700",
								letterSpacing: 0.3,
								textAlign: "center",
							})}
						>
							{d.footerTitle}
						</Text>
					</If>
					<If when={!!d.footerSub}>
						<Text
							style={paperFont({
								fontSize: 10.5,
								color: PALETTE.paperFootSub,
								textAlign: "center",
							})}
						>
							{d.footerSub}
						</Text>
					</If>
				</View>
			</Scroll>

			{/* 底部锯齿边缘 */}
			<Canvas style={ZIG_CANVAS} draw={drawZigBottom} />
		</View>
	);
}

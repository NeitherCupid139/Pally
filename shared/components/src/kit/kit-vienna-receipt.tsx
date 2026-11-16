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
	Text,
	View,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type DimensionValue,
	type TextStyle,
	type ViewStyle,
} from "nsh";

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
	paperBg: "#f8f8f6",
	paperInk: "#222222",
	paperSub: "#3a3a3a",
	paperFootSub: "#444444",
	paperDashed: "#888888",
} as const;

// ---------------------------------------------------------------------------
// 样式定义
// ---------------------------------------------------------------------------

const MONO = "monospace";

const APP_FRAME: ViewStyle = {
	borderRadius: 20,
	backgroundColor: PALETTE.bgFrame,
	paddingTop: 40,
	paddingBottom: 20,
	paddingHorizontal: 24,
	boxShadow: "0 30px 60px rgba(0, 0, 0, 0.28)",
};

const RECEIPT_STAGE: ViewStyle = {
	alignItems: "center",
	marginBottom: 36,
};

const RECEIPT_CONTAINER: ViewStyle = {
	width: 316,
	maxWidth: "100%",
	boxShadow: "0 18px 40px rgba(0, 0, 0, 0.55)",
};

const PAPER_BODY: ViewStyle = {
	backgroundColor: PALETTE.paperBg,
	paddingHorizontal: 20,
	paddingTop: 22,
	paddingBottom: 20,
};

const ZIG_CANVAS: ViewStyle = {
	width: "100%",
	height: 6,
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
	cx.fillStyle = PALETTE.paperBg;
	const step = 10;
	cx.beginPath();
	cx.moveTo(0, size.height);
	for (let x = 0; x <= size.width + step; x += step) {
		cx.lineTo(x + step / 2, 0);
		cx.lineTo(x + step, size.height);
	}
	cx.closePath();
	cx.fill();
};

const drawZigBottom = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	cx.fillStyle = PALETTE.paperBg;
	const step = 10;
	cx.beginPath();
	cx.moveTo(0, 0);
	for (let x = 0; x <= size.width + step; x += step) {
		cx.lineTo(x + step / 2, size.height);
		cx.lineTo(x + step, 0);
	}
	cx.closePath();
	cx.fill();
};

const fmt = (n: number) => n.toFixed(2);

// ---------------------------------------------------------------------------
// 组件本体
// ---------------------------------------------------------------------------

export function ViennaReceipt(props: {
	data: VrReceiptData;
	width?: DimensionValue;
	testID?: string;
}) {
	const d = props.data;

	return (
		<View
			testID={props.testID ?? "receipt-ui"}
			role="group"
			accessibilityLabel={`${d.store} 的小票`}
			style={[APP_FRAME, { width: props.width ?? 560 }]}
		>
			{/* 顶部小票展示区 */}
			<View style={RECEIPT_STAGE}>
				<View style={RECEIPT_CONTAINER}>
					{/* 顶部锯齿边缘 */}
					<Canvas style={ZIG_CANVAS} draw={drawZigTop} />

					{/* 纸质小票正文 */}
					<View style={PAPER_BODY}>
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
					</View>

					{/* 底部锯齿边缘 */}
					<Canvas style={ZIG_CANVAS} draw={drawZigBottom} />
				</View>
			</View>

			{/* 底部两栏信息卡片 */}
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
				{/* 左侧 Amount 卡片 */}
				<View
					style={{
						flex: 1,
						minWidth: 220,
						backgroundColor: PALETTE.bgCard,
						borderWidth: 1,
						borderColor: PALETTE.borderCard,
						borderRadius: 12,
						overflow: "hidden",
					}}
				>
					<View
						style={{
							paddingHorizontal: 16,
							paddingVertical: 12,
							borderBottomWidth: 1,
							borderBottomColor: PALETTE.borderCard,
						}}
					>
						<Text style={{ fontSize: 12.5, fontWeight: "500", color: PALETTE.textMuted }}>
							Amount
						</Text>
					</View>
					<View style={{ padding: 16 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
								paddingBottom: 16,
								borderBottomWidth: 1,
								borderStyle: "dashed",
								borderBottomColor: PALETTE.borderCard,
								marginBottom: 14,
							}}
						>
							<Text
								style={{
									fontSize: 28,
									fontWeight: "500",
									color: PALETTE.textPrimary,
									letterSpacing: -0.5,
								}}
							>
								{fmt(d.total)}
							</Text>
							<View
								style={{
									backgroundColor: PALETTE.badgeBg,
									borderWidth: 1,
									borderColor: PALETTE.badgeBorder,
									paddingHorizontal: 7,
									paddingVertical: 2,
									borderRadius: 5,
								}}
							>
								<Text
									style={{
										fontSize: 11,
										fontWeight: "600",
										color: PALETTE.textMuted,
										letterSpacing: 0.5,
									}}
								>
									{d.currency}
								</Text>
							</View>
						</View>

						<View style={[ROW, { marginBottom: 10 }]}>
							<Text style={{ fontSize: 13, color: PALETTE.textMuted }}>Net</Text>
							<Text style={{ fontSize: 13, fontWeight: "500", color: PALETTE.textPrimary }}>
								{fmt(d.net)}
							</Text>
						</View>
						<View style={[ROW, { marginBottom: 10 }]}>
							<Text style={{ fontSize: 13, color: PALETTE.textMuted }}>VAT</Text>
							<Text style={{ fontSize: 13, fontWeight: "500", color: PALETTE.textPrimary }}>
								{fmt(d.taxAmount)}
							</Text>
						</View>
						<If when={!!d.vatNote}>
							<Text style={{ marginTop: 16, fontSize: 12, color: PALETTE.textMuted }}>
								{d.vatNote}
							</Text>
						</If>
					</View>
				</View>

				{/* 右侧 Details 卡片 */}
				<View
					style={{
						flex: 1,
						minWidth: 220,
						backgroundColor: PALETTE.bgCard,
						borderWidth: 1,
						borderColor: PALETTE.borderCard,
						borderRadius: 12,
						overflow: "hidden",
					}}
				>
					<View
						style={{
							paddingHorizontal: 16,
							paddingVertical: 12,
							borderBottomWidth: 1,
							borderBottomColor: PALETTE.borderCard,
						}}
					>
						<Text style={{ fontSize: 12.5, fontWeight: "500", color: PALETTE.textMuted }}>
							Details
						</Text>
					</View>
					<View style={{ padding: 16 }}>
						<Each of={d.details} key={(item, i) => `${item.label}-${i}`}>
							{(item, index) => {
								const it = item();
								const isLast = index() === d.details.length - 1;
								const valColor =
									it.style === "dim"
										? PALETTE.textDim
										: it.style === "link"
											? PALETTE.accentBlue
											: PALETTE.textPrimary;
								return (
									<View style={[ROW, { marginBottom: isLast ? 0 : 10 }]}>
										<Text style={{ fontSize: 13, color: PALETTE.textMuted }}>
											{it.label}
										</Text>
										<Text
											style={{
												fontSize: 13,
												fontWeight: it.style === "dim" ? "400" : "500",
												color: valColor,
											}}
										>
											{it.value}
										</Text>
									</View>
								);
							}}
						</Each>
					</View>
				</View>
			</View>
		</View>
	);
}

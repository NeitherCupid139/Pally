// JapaneseReceipt —— 日式小票复刻（レシート）。
//
// 这是一个纯静态的展示组件：纸质底、上下锯齿撕边、虚线分隔、点线引导的价格行、
// 含税小计 / 合计 / 找零、星级分隔与条码。没有过渡动效契约，故不引入动画常量；
// 斜放（-1.2deg）与纸张阴影是静态样式。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状
// 决定的适配：
//  1. CSS 的 `repeating-linear-gradient` 锯齿撕边与 CSS 条码在 NSH 里没有等价
//     背景图，改用 `<Canvas>` 画三角齿与竖条（一次性绘制，不跑时钟）。
//     `drop-shadow` 在 NSH 的 `filter` 里支持，保留原值。
//  2. 原页面字体 DotGothic16 是 Google Fonts 的网点字，仓库不引入外部字体
//     （AGENTS.md 铁律 7）：票面用系统日文字族 `Hiragino Sans`，字号 / 字距 /
//     字重按原样式保留。
//  3. 小票是「纸张」主题，颜色来自纸本身（米白 / 墨色），不属于设计系统的
//     `--stage-*` 舞台变量；这里作为内容色保留（同 kit-weather 的天空渐变）。
//  4. 点线引导行用 `borderBottom` 的 `dotted` 档，虚线分隔用 `dashed` 档；
//     它们都是 NSH `ViewStyle` 支持的原生边框样式，不是用字面量拼出来的。
//  5. 组件只渲染：票面数据由调用方给（画廊的示例数据只存在于 `apps/gallery`）。

import {
	Canvas,
	Text,
	View,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type TextStyle,
	type ViewStyle,
} from "nsh";

// ---------------------------------------------------------------------------
// 数据类型
// ---------------------------------------------------------------------------

export interface RcItem {
	name: string;
	/** 税込单价（日元）。 */
	price: number;
}

export interface RcTax {
	label: string;
	/** 该税率档的对象额。 */
	amount: number;
	/** 税率（0.10 / 0.08）。 */
	rate: number;
	/** 该档的消费税。 */
	tax: number;
}

export interface RcData {
	store: string;
	tagline: string;
	address: string;
	tel: string;
	datetime: string;
	regNo: string;
	items: RcItem[];
	tax: RcTax[];
	/** お預り（收受金额）。 */
	paid: number;
	/** 结语，`\n` 分行。 */
	message: string;
	barcode: string;
}

// ---------------------------------------------------------------------------
// 纸张配色 / 排版
// ---------------------------------------------------------------------------

const RC = {
	paper: "#fbf7ec",
	paper2: "#f5efdf",
	ink: "#2b2b2b",
	softInk: "rgba(0,0,0,0.55)",
	dotInk: "rgba(0,0,0,0.4)",
	bar: "#222222",
} as const;

const FONT = "Hiragino Sans";
const ZAG_H = 11;
const ZAG_STEP = 12;

const yen = (n: number): string => `¥${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

// ---------------------------------------------------------------------------
// 样式
// ---------------------------------------------------------------------------

const RC_WRAP: ViewStyle = {
	width: 360,
	rotate: "-1.2deg",
	filter: "drop-shadow(0 12px 18px rgba(60,45,20,0.35))",
};

const RC_BODY: ViewStyle = {
	position: "relative",
	paddingTop: 26,
	paddingHorizontal: 22,
	paddingBottom: 30,
	backgroundImage: `linear-gradient(180deg, ${RC.paper}, ${RC.paper2})`,
};

const RC_SHADE: ViewStyle = {
	position: "absolute",
	left: 0,
	right: 0,
	top: 0,
	bottom: 0,
	backgroundImage: "radial-gradient(ellipse, rgba(0,0,0,0.035), rgba(0,0,0,0) 60%)",
	pointerEvents: "none",
};

const RC_TEXT: TextStyle = {
	fontFamily: FONT,
	fontSize: 13,
	lineHeight: 21,
	letterSpacing: 0.5,
	color: RC.ink,
};

const RC_CENTER: ViewStyle = { alignItems: "center" };
const RC_STORE: TextStyle = {
	...RC_TEXT,
	fontSize: 20,
	lineHeight: 30,
	fontWeight: "bold",
	letterSpacing: 4,
	textAlign: "center",
};
const RC_SUB: TextStyle = {
	...RC_TEXT,
	fontSize: 11,
	lineHeight: 18,
	opacity: 0.85,
	textAlign: "center",
};
const RC_LEFT_SUB: TextStyle = { ...RC_SUB, textAlign: "left" };

const RC_DASHED: ViewStyle = {
	height: 1.5,
	marginVertical: 10,
	borderTopWidth: 1.5,
	borderStyle: "dashed",
	borderTopColor: RC.softInk,
};

const RC_ROW: ViewStyle = { flexDirection: "row", alignItems: "flex-end", gap: 4 };
const RC_LEADER: ViewStyle = {
	flex: 1,
	marginBottom: 5,
	borderBottomWidth: 1,
	borderBottomColor: RC.dotInk,
	borderStyle: "dotted",
};
const RC_PRICE: TextStyle = { ...RC_TEXT, textAlign: "right" };
const RC_TOTAL: TextStyle = { ...RC_TEXT, fontSize: 17, lineHeight: 26, fontWeight: "bold" };
const RC_BOLD: TextStyle = { ...RC_TEXT, fontWeight: "bold" };

const RC_STARS: TextStyle = {
	...RC_TEXT,
	fontSize: 10,
	lineHeight: 16,
	letterSpacing: 6,
	opacity: 0.7,
	textAlign: "center",
};

const RC_BARCODE: ViewStyle = { width: "100%", height: 52, marginTop: 12, marginBottom: 4 };
const RC_BARCODE_NO: TextStyle = {
	...RC_TEXT,
	fontSize: 12,
	lineHeight: 18,
	letterSpacing: 6,
	textAlign: "center",
};

// ---------------------------------------------------------------------------
// Canvas：锯齿撕边与条码（原 CSS 的 repeating-linear-gradient）
// ---------------------------------------------------------------------------

/** 锯齿：三角齿朝上（顶部）或朝下（底部），纸色填充，缝隙透出舞台。 */
const drawZag = (up: boolean) => (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	cx.fillStyle = RC.paper;
	for (let x = 0; x < size.width + ZAG_STEP; x += ZAG_STEP) {
		cx.beginPath();
		if (up) {
			cx.moveTo(x, ZAG_H);
			cx.lineTo(x + ZAG_STEP / 2, 0);
			cx.lineTo(x + ZAG_STEP, ZAG_H);
		} else {
			cx.moveTo(x, 0);
			cx.lineTo(x + ZAG_STEP / 2, ZAG_H);
			cx.lineTo(x + ZAG_STEP, 0);
		}
		cx.closePath();
		cx.fill();
	}
};

const drawZagTop = drawZag(true);
const drawZagBottom = drawZag(false);

/** 条码：原样式的五段实线宽度，26px 一个循环。 */
const BAR_SEGMENTS: [number, number][] = [
	[0, 2],
	[4, 7],
	[9, 10],
	[14, 18],
	[20, 21],
];

const drawBarcode = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	cx.fillStyle = RC.bar;
	for (let base = 0; base < size.width + 26; base += 26) {
		for (const [a, b] of BAR_SEGMENTS) cx.fillRect(base + a, 0, b - a, size.height);
	}
};

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function JapaneseReceipt(props: { data: RcData; testID?: string }) {
	const data = props.data;
	const subtotal = data.items.reduce((sum, item) => sum + item.price, 0);
	const taxTotal = data.tax.reduce((sum, row) => sum + row.tax, 0);
	const total = subtotal + taxTotal;
	const change = data.paid - total;
	const messageLines = data.message.split("\n");

	return (
		<View
			testID={props.testID ?? "japanese-receipt"}
			role="group"
			accessibilityLabel={`${data.store} 的收据`}
			style={RC_WRAP}
		>
			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagTop} />

			<View style={RC_BODY}>
				<View style={RC_SHADE} />

				<View style={RC_CENTER}>
					<Text style={RC_STORE}>{data.store}</Text>
					<Text style={RC_SUB}>{data.tagline}</Text>
					<Text style={RC_SUB}>{data.address}</Text>
					<Text style={RC_SUB}>{data.tel}</Text>
				</View>

				<View style={RC_DASHED} />
				<Text style={RC_LEFT_SUB}>{data.datetime}</Text>
				<Text style={RC_LEFT_SUB}>{data.regNo}</Text>
				<View style={RC_DASHED} />

				<Each of={data.items} key={(item, i) => `${item.name}-${i}`}>
					{(item) => (
						<View style={RC_ROW}>
							<Text style={RC_TEXT}>{item().name}</Text>
							<View style={RC_LEADER} />
							<Text style={RC_PRICE}>{yen(item().price)}</Text>
						</View>
					)}
				</Each>

				<View style={RC_DASHED} />
				<View style={RC_ROW}>
					<Text style={RC_TEXT}>小計</Text>
					<View style={RC_LEADER} />
					<Text style={RC_PRICE}>{yen(subtotal)}</Text>
				</View>
				<Each of={data.tax} key={(row) => row.label}>
					{(row) => (
						<Text style={RC_SUB}>
							{`【${row().label}】${yen(row().amount)} （消費税 ${yen(row().tax)}）`}
						</Text>
					)}
				</Each>
				<View style={RC_ROW}>
					<Text style={RC_TOTAL}>合計</Text>
					<View style={RC_LEADER} />
					<Text style={RC_TOTAL}>{yen(total)}</Text>
				</View>

				<View style={RC_DASHED} />
				<View style={RC_ROW}>
					<Text style={RC_TEXT}>お預り</Text>
					<View style={RC_LEADER} />
					<Text style={RC_PRICE}>{yen(data.paid)}</Text>
				</View>
				<View style={RC_ROW}>
					<Text style={RC_TEXT}>お釣り</Text>
					<View style={RC_LEADER} />
					<Text style={RC_BOLD}>{yen(change)}</Text>
				</View>

				<Text style={{ ...RC_STARS, marginTop: 10, marginBottom: 10 }}>★ ★ ★ ★ ★ ★ ★ ★</Text>

				<Each of={messageLines} key="index">
					{(line) => <Text style={RC_SUB}>{line()}</Text>}
				</Each>

				<Canvas style={RC_BARCODE} draw={drawBarcode} />
				<Text style={RC_BARCODE_NO}>{data.barcode}</Text>
			</View>

			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagBottom} />
		</View>
	);
}

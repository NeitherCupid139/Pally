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
//  2. 日文票面用 DotGothic16（Google Fonts 的 16px 网点字，OFL 许可随附在
//     应用侧，见 `apps/gallery/src/assets/fonts/`），复刻热敏打印机的点阵效果。
//     NSH 只从应用根目录提供 `/assets/`，外部路径在开发宿主与打包产物里都取不到，
//     所以 .ttf 由消费方应用持有并经 `dotFont` 传入（`import` 时 NSH 在首帧前
//     注册字族，不走网络）；不传则回落到等宽字族。消费账单含简体中文，点阵字
//     缺字会回落，故 `data.font = "mono"` 切到等宽字族：中文等宽、数字对齐。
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

/** 票面固定文案的覆写（缺省为日文原件）；结账单等场景可整体换成中文。 */
export interface RcLabels {
	subtotal?: string;
	total?: string;
	paid?: string;
	change?: string;
	/** 税档行，缺省 `【label】amount （消費税 tax）`。 */
	taxLine?: (row: RcTax) => string;
}

export interface RcData {
	/** 票面字体：`dot`（默认，日文点阵）/ `mono`（等宽，中文账单）。 */
	font?: "dot" | "mono";
	store: string;
	tagline: string;
	address: string;
	tel: string;
	datetime: string;
	regNo: string;
	items: RcItem[];
	tax: RcTax[];
	/** お預り（收受金额）；省略时不渲染实收 / 找零段（消费汇总账单）。 */
	paid?: number;
	/** 结语，`\n` 分行。 */
	message: string;
	barcode: string;
	labels?: RcLabels;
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

const MONO_FONT = "monospace";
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
	fontSize: 13,
	lineHeight: 21,
	letterSpacing: 0.5,
	fontVariant: ["tabular-nums"],
	color: RC.ink,
};

/** 字体按票种切换：日文原件用点阵字，消费账单用等宽字（CJK 覆盖全、数字对齐）。 */
function makeStyles(fontFamily: string) {
	const text: TextStyle = { ...RC_TEXT, fontFamily };
	const sub: TextStyle = {
		...text,
		fontSize: 11,
		lineHeight: 18,
		opacity: 0.85,
		textAlign: "center",
	};
	const store: TextStyle = {
		...text,
		fontSize: 20,
		lineHeight: 30,
		fontWeight: "bold",
		letterSpacing: 2,
		textAlign: "center",
	};
	const leftSub: TextStyle = { ...sub, textAlign: "left" };
	const price: TextStyle = { ...text, textAlign: "right" };
	const total: TextStyle = { ...text, fontSize: 17, lineHeight: 26, fontWeight: "bold" };
	const bold: TextStyle = { ...text, fontWeight: "bold" };
	const stars: TextStyle = {
		...text,
		fontSize: 10,
		lineHeight: 16,
		letterSpacing: 6,
		opacity: 0.7,
		textAlign: "center",
	};
	const barcodeNo: TextStyle = {
		...text,
		fontSize: 12,
		lineHeight: 18,
		letterSpacing: 6,
		textAlign: "center",
	};
	return { text, store, sub, leftSub, price, total, bold, stars, barcodeNo };
}

const RC_CENTER: ViewStyle = { alignItems: "center" };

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

const RC_BARCODE: ViewStyle = { width: "100%", height: 52, marginTop: 12, marginBottom: 4 };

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

export type RcDataInput = RcData | (() => RcData);

export function JapaneseReceipt(props: {
	data: RcDataInput;
	/** 点阵字族（由消费方 `import` .ttf 得到）；缺省等宽。 */
	dotFont?: string;
	testID?: string;
}) {
	/** 访问器让票面随数据源重算；静态调用方传对象即可。 */
	const data = () => (typeof props.data === "function" ? props.data() : props.data);
	const S = makeStyles(data().font === "mono" ? MONO_FONT : (props.dotFont ?? MONO_FONT));
	const labels = () => data().labels ?? {};
	const subtotal = () => data().items.reduce((sum, item) => sum + item.price, 0);
	const taxTotal = () => data().tax.reduce((sum, row) => sum + row.tax, 0);
	const total = () => subtotal() + taxTotal();
	const change = () => (data().paid ?? 0) - total();
	const taxLine = (row: RcTax) =>
		(labels().taxLine ??
			((r: RcTax) => `【${r.label}】${yen(r.amount)} （消費税 ${yen(r.tax)}）`))(row);
	const messageLines = () => data().message.split("\n");

	return (
		<View
			testID={props.testID ?? "japanese-receipt"}
			role="group"
			accessibilityLabel={`${data().store} 的收据`}
			style={RC_WRAP}
		>
			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagTop} />

			<View style={RC_BODY}>
				<View style={RC_SHADE} />

				<View style={RC_CENTER}>
					<Text style={S.store}>{data().store}</Text>
					<Text style={S.sub}>{data().tagline}</Text>
					<Text style={S.sub}>{data().address}</Text>
					<Text style={S.sub}>{data().tel}</Text>
				</View>

				<View style={RC_DASHED} />
				<Text style={S.leftSub}>{data().datetime}</Text>
				<Text style={S.leftSub}>{data().regNo}</Text>
				<View style={RC_DASHED} />

				<Each of={data().items} key={(item, i) => `${item.name}-${i}`}>
					{(item) => (
						<View style={RC_ROW}>
							<Text style={S.text}>{item().name}</Text>
							<View style={RC_LEADER} />
							<Text style={S.price}>{yen(item().price)}</Text>
						</View>
					)}
				</Each>

				<View style={RC_DASHED} />
				<View style={RC_ROW}>
					<Text style={S.text}>{labels().subtotal ?? "小計"}</Text>
					<View style={RC_LEADER} />
					<Text style={S.price}>{yen(subtotal())}</Text>
				</View>
				<Each of={data().tax} key={(row) => row.label}>
					{(row) => <Text style={S.sub}>{taxLine(row())}</Text>}
				</Each>
				<View style={RC_ROW}>
					<Text style={S.total}>{labels().total ?? "合計"}</Text>
					<View style={RC_LEADER} />
					<Text style={S.total}>{yen(total())}</Text>
				</View>

				<If when={data().paid !== undefined}>
					<View style={RC_DASHED} />
					<View style={RC_ROW}>
						<Text style={S.text}>{labels().paid ?? "お預り"}</Text>
						<View style={RC_LEADER} />
						<Text style={S.price}>{yen(data().paid ?? 0)}</Text>
					</View>
					<View style={RC_ROW}>
						<Text style={S.text}>{labels().change ?? "お釣り"}</Text>
						<View style={RC_LEADER} />
						<Text style={S.bold}>{yen(change())}</Text>
					</View>
				</If>

				<Text style={{ ...S.stars, marginTop: 10, marginBottom: 10 }}>★ ★ ★ ★ ★ ★ ★ ★</Text>

				<Each of={messageLines()} key="index">
					{(line) => <Text style={S.sub}>{line()}</Text>}
				</Each>

				<Canvas style={RC_BARCODE} draw={drawBarcode} />
				<Text style={S.barcodeNo}>{data().barcode}</Text>
			</View>

			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagBottom} />
		</View>
	);
}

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
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { EASE_ARRIVAL } from "./motion";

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

// ---------------------------------------------------------------------------
// 消费账单（SpendReceipt）—— WeatherCard 式的「活」小票
// ---------------------------------------------------------------------------

// 数据契约与 WeatherCard 同构（`days` 进、`onSelect` 出、日期切换在卡片自己
// 里面），换一天时整票重印；纸感 / 锯齿撕边 / 点线引导 / 等宽打印字 / 条码
// 是小票的特色，原样保留。中文账单固定走等宽字（`MONO_FONT`）：点阵字缺
// 简体字形会回落，反而破坏列对齐（同静态票 `font: "mono"` 的理由）。
//
// 动效契约（数值逐条落地在 RC_MOTION）：
//  [Feed header]   220ms / EASE_ARRIVAL / 票头自上进纸
//  [Print rows]    260ms / EASE_ARRIVAL / 55ms 逐行错峰（热敏打印头）
//  [Totals roll]   行印完接续；结语与条码再错一拍
//  [Tab pill]      250ms / cubic-bezier(0.22,1,0.36,1)（同 WeatherCard 标签）
//  [Paper resize]  240ms / easeInEaseOut（宿主 LayoutAnimation 补纸张长度）
//  [Tab press]     scale .99 / 150ms

/** 一天的账单。所有数字都必须来自真实数据，组件不造数；合计 / 对比结语 /
 * 条码由组件从 `items` 算出。 */
export interface RcBillItem {
	/** 支出名（早餐 · 便利店）。 */
	label: string;
	/** 金额（日元）。 */
	price: number;
}

export interface RcBillDay {
	/** 切换标签短名（今天 / 昨天）。 */
	tab: string;
	/** 日期全称（2026年11月07日）。 */
	date: string;
	/** 星期字（土）；缺省不显示括注。 */
	weekday?: string;
	/** 账单编号；缺省按日期数字 + 合计推出。 */
	billNo?: string;
	/** 当天支出。 */
	items: RcBillItem[];
	/** 对比基准（前一天）的合计与称呼，都给了才出「比昨天少花…」结语。 */
	prevTotal?: number;
	prevLabel?: string;
}

const RC_MOTION = {
	feedDur: 220,
	printDur: 260,
	printStagger: 55,
	printTravel: 8,
	pillDur: 250,
	pillEase: [0.22, 1, 0.36, 1] as [number, number, number, number],
	resizeDur: 240,
	pressScale: 0.99,
	pressDur: 150,
} as const;

/** 标签条：纸面里凹进去的一条控制带，墨色胶囊滑动指示。 */
const RC_TABS: ViewStyle = {
	position: "relative",
	flexDirection: "row",
	alignItems: "center",
	gap: 3,
	padding: 3,
	marginBottom: 14,
	borderRadius: 12,
	backgroundColor: "rgba(0,0,0,0.06)",
};

const RC_TAB_MUTED: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "600",
	letterSpacing: 1,
	fontFamily: MONO_FONT,
	fontVariant: ["tabular-nums"],
	color: RC.softInk,
};
const RC_TAB_ACTIVE: TextStyle = { ...RC_TAB_MUTED, color: RC.paper };

export function SpendReceipt(props: {
	/** 逐日账单（真实数据）。 */
	days: RcBillDay[];
	/** 初始选中的下标。 */
	initial?: number;
	/** 用户切到某天时回调。 */
	onSelect?: (index: number) => void;
	testID?: string;
}) {
	const days = props.days;
	if (days.length === 0) return <View testID={props.testID} style={RC_WRAP} />;
	// 只有一天时没有可切换的内容，不渲染标签条。
	const tabbed = days.length > 1;
	const still = reduceMotion();
	const initial = Math.min(Math.max(props.initial ?? 0, 0), days.length - 1);
	const active = signal(initial);
	const S = makeStyles(MONO_FONT);
	const tabLabel = (d: RcBillDay) => `${d.date}${d.weekday ? `（${d.weekday}）` : ""}`;

	// 胶囊指示器：挂在首个标签内（inset 0 + translateX，与标签同一原点——
	// absolute 的 left 从 padding 盒算起，挂标签条上会差一个内边距）。
	const origins = days.map(() => signal<number | null>(null));
	const pillX = createAnimatedValue(0);
	const tone = days.map((_, i) => createAnimatedValue(i === initial ? 1 : 0));
	let pillMounted = false;

	// 换一天 = 整票重印：gen 单调递增，Each 按 key 重建票面内容、动画随挂载起播。
	const gen = signal(0);
	let genCounter = 0;
	let current = initial;

	effect(() => {
		const i = active();
		const xs = origins.map((o) => o());
		if (xs.every((x) => x !== null)) {
			const x = xs[i]! - xs[0]!;
			if (!pillMounted) {
				pillX.set(x);
				pillMounted = true;
			} else if (still) pillX.set(x);
			else void pillX.timing(x, { duration: RC_MOTION.pillDur, easing: RC_MOTION.pillEase });
		}
		if (i === current) return;
		const previous = current;
		current = i;
		[previous, i].forEach((k) => {
			const target = k === i ? 1 : 0;
			if (still) tone[k].set(target);
			else void tone[k].timing(target, { duration: RC_MOTION.pillDur, easing: RC_MOTION.pillEase });
		});
		if (!still) {
			LayoutAnimation.configureNext({ duration: RC_MOTION.resizeDur, update: { type: "easeInEaseOut" } });
		}
		gen.set(++genCounter);
	});

	const billTotal = (d: RcBillDay) => d.items.reduce((sum, item) => sum + item.price, 0);
	const billNo = (d: RcBillDay, total: number) =>
		d.billNo ?? `${d.date.replace(/\D/g, "").slice(0, 8)}${String(total).padStart(4, "0")}`;
	const compareLine = (d: RcBillDay, total: number) => {
		if (d.prevTotal === undefined || !d.prevLabel) return null;
		const diff = total - d.prevTotal;
		if (diff === 0) return `与${d.prevLabel}持平。`;
		return `比${d.prevLabel}${diff < 0 ? "少" : "多"}花了 ${yen(Math.abs(diff))}。`;
	};

	const select = (i: number) => {
		if (i === active()) return;
		active.set(i);
		props.onSelect?.(i);
	};

	// -- 标签条（常驻）：胶囊滑动 + 墨色 / 纸色文字交叉淡入 --
	const tab = (d: RcBillDay, i: number) => (
		<View
			style={{ flex: 1, position: "relative" }}
			onLayout={({ bounds }) => {
				if (origins[i]() !== bounds.origin.x) origins[i].set(bounds.origin.x);
			}}
		>
			{i === 0 && (
				<View
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						top: 0,
						bottom: 0,
						borderRadius: 9,
						backgroundColor: RC.ink,
						transform: [{ translateX: pillX }],
						pointerEvents: "none",
					}}
				/>
			)}
			<Button
				onPress={() => select(i)}
				accessibilityLabel={tabLabel(d)}
				role="tab"
				selected={active() === i}
				activeStyle={still ? {} : { transform: [{ scale: RC_MOTION.pressScale }] }}
				style={{
					height: 30,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: 9,
					transitionProperty: "transform",
					transitionDuration: RC_MOTION.pressDur,
				}}
			>
				<View style={{ position: "relative" }}>
					<Text style={RC_TAB_MUTED}>{d.tab}</Text>
					<Text
						accessibilityElementsHidden
						style={[RC_TAB_ACTIVE, { position: "absolute", left: 0, top: 0, opacity: tone[i] }]}
					>
						{d.tab}
					</Text>
				</View>
			</Button>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "spend-receipt"}
			role="group"
			accessibilityLabel={`${tabLabel(days[active()])} 的消费账单`}
			style={RC_WRAP}
		>
			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagTop} />

			<View style={RC_BODY}>
				<View style={RC_SHADE} />

				{tabbed && <View style={RC_TABS} role="tablist">{days.map(tab)}</View>}

				<Each of={[gen()]} key={(g) => g}>
					{() => {
						const d = days[active()];
						const total = billTotal(d);
						const cmp = compareLine(d, total);
						const no = billNo(d, total);

						// 热敏打印：一段内容 = 一次自上进纸；商品行逐行错峰。
						const feed = (delay: number) => {
							const m = createMotion();
							if (!still) {
								void m.play({
									duration: RC_MOTION.printDur,
									delay,
									easing: EASE_ARRIVAL,
									keyframes: { opacity: [0, 1], translateY: [-RC_MOTION.printTravel, 0] },
								});
							}
							return m.style;
						};
						const headerStyle = feed(0);
						const rowStyles = d.items.map((_, i) => feed(RC_MOTION.printStagger * (i + 1) + 40));
						const totalsDelay = 40 + RC_MOTION.printStagger * (d.items.length + 1);
						const totalsStyle = feed(totalsDelay);
						const footerStyle = feed(totalsDelay + RC_MOTION.printStagger);

						return (
							<View>
								<View style={headerStyle}>
									<View style={RC_CENTER}>
										<Text style={S.store}>消费账单</Text>
										<Text style={S.sub}>PALLY · 消费汇总</Text>
										<Text style={S.sub}>{tabLabel(d)}</Text>
										<Text style={S.sub}>{`共 ${d.items.length} 笔支出`}</Text>
									</View>

									<View style={RC_DASHED} />
									<Text style={S.leftSub}>统计区间 00:00 – 23:59</Text>
									<Text style={S.leftSub}>{`账单编号 ${no}`}</Text>
									<View style={RC_DASHED} />
								</View>

								<Each of={d.items} key={(item, i) => `${item.label}-${i}`}>
									{(item, index) => (
										<View style={[RC_ROW, rowStyles[index()]]}>
											<Text style={S.text}>{item().label}</Text>
											<View style={RC_LEADER} />
											<Text style={S.price}>{yen(item().price)}</Text>
										</View>
									)}
								</Each>

								<View style={totalsStyle}>
									<View style={RC_DASHED} />
									<View style={RC_ROW}>
										<Text style={S.text}>小计</Text>
										<View style={RC_LEADER} />
										<Text style={S.price}>{yen(total)}</Text>
									</View>
									<View style={RC_ROW}>
										<Text style={S.total}>合计</Text>
										<View style={RC_LEADER} />
										<Text style={S.total}>{yen(total)}</Text>
									</View>
								</View>

								<View style={footerStyle}>
									<Text style={{ ...S.stars, marginTop: 10, marginBottom: 10 }}>★ ★ ★ ★ ★ ★ ★ ★</Text>
									<Text style={S.sub}>{`以上是${d.tab}的全部支出。`}</Text>
									<If when={!!cmp}>
										<Text style={S.sub}>{cmp}</Text>
									</If>

									<Canvas style={RC_BARCODE} draw={drawBarcode} />
									<Text style={S.barcodeNo}>{`${no}${String(total).padStart(4, "0")}`}</Text>
								</View>
							</View>
						);
					}}
				</Each>
			</View>

			<Canvas style={{ width: "100%", height: ZAG_H }} draw={drawZagBottom} />
		</View>
	);
}

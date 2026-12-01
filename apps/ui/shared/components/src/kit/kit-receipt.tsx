// JapaneseReceipt / SpendReceipt —— Kit surface 卡里的收据与消费账单。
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
	type DimensionValue,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { T, TShadow } from "./kit";
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK } from "./motion";

// 数据类型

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

// 样式

const MONO_FONT = "monospace";
const yen = (n: number): string => `¥${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

const RC_CARD: ViewStyle = {
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const surfaceCard = (width: DimensionValue = 360): ViewStyle => ({
	...RC_CARD,
	width,
	backgroundColor: T.surface,
	boxShadow: TShadow.surface,
});

const RC_BODY: ViewStyle = {
	paddingHorizontal: 16,
	paddingTop: 16,
	paddingBottom: 20,
};

const RC_TEXT: TextStyle = {
	fontSize: 13,
	lineHeight: 21,
	letterSpacing: 0.5,
	fontVariant: ["tabular-nums"],
};

const ink = (style: TextStyle): TextStyle => ({ ...style, color: T.foreground });
const soft = (style: TextStyle): TextStyle => ({ ...style, color: T.muted });
const inverse = (style: TextStyle): TextStyle => ({ ...style, color: T.background });

function makeStyles(fontFamily: string) {
	const text: TextStyle = { ...RC_TEXT, fontFamily };
	const sub: TextStyle = { ...text, fontSize: 11, lineHeight: 18, textAlign: "center" };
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
};

const dashed = (): ViewStyle => ({ ...RC_DASHED, borderTopColor: T.surfaceSeparator });

const RC_ROW: ViewStyle = { flexDirection: "row", alignItems: "flex-end", gap: 4 };

const RC_LEADER: ViewStyle = {
	flex: 1,
	marginBottom: 5,
	borderBottomWidth: 1,
	borderStyle: "dotted",
};

const leader = (): ViewStyle => ({ ...RC_LEADER, borderBottomColor: T.separator });

const RC_BARCODE: ViewStyle = { width: "100%", height: 52, marginTop: 12, marginBottom: 4 };

const BAR_SEGMENTS: [number, number][] = [
	[0, 2],
	[4, 7],
	[9, 10],
	[14, 18],
	[20, 21],
];

const drawBarcode = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
	cx.clearRect(0, 0, size.width, size.height);
	cx.fillStyle = T.foreground;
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
	/** 卡片宽度，默认 360。 */
	width?: DimensionValue;
	testID?: string;
}) {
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
			style={surfaceCard(props.width)}
		>
			<View style={RC_BODY}>
				<View style={RC_CENTER}>
					<Text style={ink(S.store)}>{data().store}</Text>
					<Text style={soft(S.sub)}>{data().tagline}</Text>
					<Text style={soft(S.sub)}>{data().address}</Text>
					<Text style={soft(S.sub)}>{data().tel}</Text>
				</View>

				<View style={dashed()} />
				<Text style={soft(S.leftSub)}>{data().datetime}</Text>
				<Text style={soft(S.leftSub)}>{data().regNo}</Text>
				<View style={dashed()} />

				<Each of={data().items} key={(item, i) => `${item.name}-${i}`}>
					{(item) => (
						<View style={RC_ROW}>
							<Text style={ink(S.text)}>{item().name}</Text>
							<View style={leader()} />
							<Text style={ink(S.price)}>{yen(item().price)}</Text>
						</View>
					)}
				</Each>

				<View style={dashed()} />
				<View style={RC_ROW}>
					<Text style={ink(S.text)}>{labels().subtotal ?? "小計"}</Text>
					<View style={leader()} />
					<Text style={ink(S.price)}>{yen(subtotal())}</Text>
				</View>
				<Each of={data().tax} key={(row) => row.label}>
					{(row) => <Text style={soft(S.sub)}>{taxLine(row())}</Text>}
				</Each>
				<View style={RC_ROW}>
					<Text style={ink(S.total)}>{labels().total ?? "合計"}</Text>
					<View style={leader()} />
					<Text style={ink(S.total)}>{yen(total())}</Text>
				</View>

				<If when={data().paid !== undefined}>
					<View style={dashed()} />
					<View style={RC_ROW}>
						<Text style={ink(S.text)}>{labels().paid ?? "お預り"}</Text>
						<View style={leader()} />
						<Text style={ink(S.price)}>{yen(data().paid ?? 0)}</Text>
					</View>
					<View style={RC_ROW}>
						<Text style={ink(S.text)}>{labels().change ?? "お釣り"}</Text>
						<View style={leader()} />
						<Text style={ink(S.bold)}>{yen(change())}</Text>
					</View>
				</If>

				<Text style={{ ...soft(S.stars), marginTop: 10, marginBottom: 10 }}>★ ★ ★ ★ ★ ★ ★ ★</Text>

				<Each of={messageLines()} key="index">
					{(line) => <Text style={soft(S.sub)}>{line()}</Text>}
				</Each>

				<Canvas style={RC_BARCODE} draw={drawBarcode} />
				<Text style={soft(S.barcodeNo)}>{data().barcode}</Text>
			</View>
		</View>
	);
}

// 消费账单（SpendReceipt）

/** 一天的账单。所有数字都必须来自真实数据，组件不造数；合计 / 对比结语 / 条码由组件从 `items` 算出。 */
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

const RC_TABS: ViewStyle = {
	position: "relative",
	flexDirection: "row",
	alignItems: "center",
	gap: 3,
	padding: 3,
	marginBottom: 14,
	borderRadius: 12,
};

const RC_TAB_MUTED: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "600",
	letterSpacing: 1,
	fontFamily: MONO_FONT,
	fontVariant: ["tabular-nums"],
};
const RC_TAB_ACTIVE: TextStyle = { ...RC_TAB_MUTED };

export function SpendReceipt(props: {
	/** 逐日账单（真实数据）。 */
	days: RcBillDay[];
	/** 初始选中的下标。 */
	initial?: number;
	/** 用户切到某天时回调。 */
	onSelect?: (index: number) => void;
	/** 卡片宽度，默认 360。 */
	width?: DimensionValue;
	testID?: string;
}) {
	const days = props.days;
	if (days.length === 0) return <View testID={props.testID} style={surfaceCard(props.width)} />;
	const tabbed = days.length > 1;
	const still = reduceMotion();
	const initial = Math.min(Math.max(props.initial ?? 0, 0), days.length - 1);
	const active = signal(initial);
	const S = makeStyles(MONO_FONT);
	const tabLabel = (d: RcBillDay) => `${d.date}${d.weekday ? `（${d.weekday}）` : ""}`;

	// 胶囊指示器挂在首个标签内，absolute 的 left 从 padding 盒算起。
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
						backgroundColor: T.foreground,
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
				style={{
					...MOTION_FEEDBACK,
					height: 30,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: 9,
					transitionDuration: RC_MOTION.pressDur,
				}}
				hoverStyle={{ backgroundColor: T.hoverTint }}
				activeStyle={still ? {} : { transform: [{ scale: RC_MOTION.pressScale }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<View style={{ position: "relative" }}>
					<Text style={soft(RC_TAB_MUTED)}>{d.tab}</Text>
					<Text
						accessibilityElementsHidden
						style={[
							inverse(RC_TAB_ACTIVE),
							{ position: "absolute", left: 0, top: 0, opacity: tone[i] },
						]}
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
			style={surfaceCard(props.width)}
		>
			<View style={RC_BODY}>
				{tabbed && (
					<View style={{ ...RC_TABS, backgroundColor: T.defaultBg }} role="tablist">
						{days.map(tab)}
					</View>
				)}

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
										<Text style={ink(S.store)}>消费账单</Text>
										<Text style={soft(S.sub)}>PALLY · 消费汇总</Text>
										<Text style={soft(S.sub)}>{tabLabel(d)}</Text>
										<Text style={soft(S.sub)}>{`共 ${d.items.length} 笔支出`}</Text>
									</View>

									<View style={dashed()} />
									<Text style={soft(S.leftSub)}>统计区间 00:00 – 23:59</Text>
									<Text style={soft(S.leftSub)}>{`账单编号 ${no}`}</Text>
									<View style={dashed()} />
								</View>

								<Each of={d.items} key={(item, i) => `${item.label}-${i}`}>
									{(item, index) => (
										<View style={[RC_ROW, rowStyles[index()]]}>
											<Text style={ink(S.text)}>{item().label}</Text>
											<View style={leader()} />
											<Text style={ink(S.price)}>{yen(item().price)}</Text>
										</View>
									)}
								</Each>

								<View style={totalsStyle}>
									<View style={dashed()} />
									<View style={RC_ROW}>
										<Text style={ink(S.text)}>小计</Text>
										<View style={leader()} />
										<Text style={ink(S.price)}>{yen(total)}</Text>
									</View>
									<View style={RC_ROW}>
										<Text style={ink(S.total)}>合计</Text>
										<View style={leader()} />
										<Text style={ink(S.total)}>{yen(total)}</Text>
									</View>
								</View>

								<View style={footerStyle}>
									<Text style={{ ...soft(S.stars), marginTop: 10, marginBottom: 10 }}>
										★ ★ ★ ★ ★ ★ ★ ★
									</Text>
									<Text style={soft(S.sub)}>{`以上是${d.tab}的全部支出。`}</Text>
									<If when={!!cmp}>
										<Text style={soft(S.sub)}>{cmp}</Text>
									</If>

									<Canvas style={RC_BARCODE} draw={drawBarcode} />
									<Text style={soft(S.barcodeNo)}>{`${no}${String(total).padStart(4, "0")}`}</Text>
								</View>
							</View>
						);
					}}
				</Each>
			</View>
		</View>
	);
}

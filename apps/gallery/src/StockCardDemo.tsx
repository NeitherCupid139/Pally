// 画廊里的 Stock Candle Chart 活示例（股市卡）。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-stock.tsx`
// 的组件只负责渲染。生成器按原示例同一套参数（固定种子，四个周期各自
// 可复现）：1H / 1D / 1W / 1M，各 24 根，末价同为 4812.40。

import { Text, View, signal } from "nsh";
import { StockCard, type StockCandle, type StockPeriod } from "../../../shared/components/src/kit/kit-stock";
import { color } from "../../../shared/components/src/kit/tokens";

/** 末价（四个周期共用）。 */
const END = 4812.4;
/** 每个周期的蜡烛数。 */
const N = 24;
const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const DAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
/** 原示例的固定「现在」：2025-03-31 12:00（周一）。 */
const END_DATE = new Date(2025, 2, 31, 12, 0);

interface Spec {
	/** 整段涨跌幅（比例）。 */
	chg: number;
	/** 每根的波动幅度。 */
	vol: number;
	/** 一个周期覆盖的毫秒数。 */
	span: number;
	caption: string;
	/** tab 文案（周期键保持 1H / 1D / 1W / 1M 不变）。 */
	label: string;
	seed: number;
}

const SPECS: Record<string, Spec> = {
	"1H": { chg: 0.0062, vol: 0.0016, span: 36e5, caption: "过去一小时", label: "1时", seed: 3 },
	"1D": { chg: 0.024, vol: 0.006, span: 864e5, caption: "过去一天", label: "1日", seed: 7 },
	"1W": { chg: -0.031, vol: 0.014, span: 6048e5, caption: "过去一周", label: "1周", seed: 11 },
	"1M": { chg: 0.128, vol: 0.03, span: 2592e6, caption: "过去一个月", label: "1月", seed: 19 },
};

/** mulberry32：与原示例逐位一致的确定性随机。 */
function rng(seed: number): () => number {
	let a = seed;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** 一个周期的 24 根蜡烛：末根收在 END。 */
function gen(spec: Spec): StockCandle[] {
	const r = rng(spec.seed);
	const start = END / (1 + spec.chg);
	const out: StockCandle[] = [];
	let prev = start;
	for (let i = 0; i < N; i++) {
		const base = start * (1 + (spec.chg * (i + 1)) / N);
		const c = i === N - 1 ? END : base + (r() - 0.5) * 2 * spec.vol * start;
		const o = prev;
		const h = Math.max(o, c) + r() * spec.vol * start * 0.6;
		const l = Math.min(o, c) - r() * spec.vol * start * 0.6;
		out.push({ o, c, h, l });
		prev = c;
	}
	return out;
}

const pad2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

/** 每根蜡烛的时间标签（擦洗时显示）。 */
function timeLabel(key: string, i: number): string {
	const span = SPECS[key].span;
	const d = new Date(END_DATE.getTime() - ((N - 1 - i) * span) / N);
	const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
	if (key === "1H" || key === "1D") return hm;
	if (key === "1W") return `${DAYS[d.getDay()]}, ${hm}`;
	return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

const PERIODS: StockPeriod[] = Object.keys(SPECS).map((key) => {
	const candles = gen(SPECS[key]);
	return {
		key,
		label: SPECS[key].label,
		caption: SPECS[key].caption,
		change: SPECS[key].chg,
		candles,
		labels: candles.map((_, i) => timeLabel(key, i)),
	};
});

export function StockCardDemo() {
	const picked = signal("1D");
	const caption = () => PERIODS.find((p) => p.key === picked())?.caption ?? "";
	const label = () => PERIODS.find((p) => p.key === picked())?.label ?? "";
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<StockCard
				name="Nova"
				pair="NVA / USD"
				price={END}
				periods={PERIODS}
				onPeriodChange={(key) => picked.set(key)}
				testID="stock-card"
			/>
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`切周期看蜡烛变形；在图上移动指针逐根读取收盘价与时间。当前：${label()}（${caption()}）`}
			</Text>
		</View>
	);
}

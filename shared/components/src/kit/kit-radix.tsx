// RadixCard —— 进制卡：由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```radix 围栏，见 `shared/ui/src/card-directive.ts`）：
// 数值与原进制来自用户原话；**各进制表示与位宽不进围栏**——本组件在渲染时算，
// 点击下卡进制胶囊可在十六 / 二 / 八 / 十进制间动态切换。

import { signal } from "nsgo";
import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

export interface RadixCardProps {
	/** 数值（安全整数）。 */
	value: number;
	/** 原进制（2–36，缺省 10）。 */
	base?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 一行进制表示（纯函数，复制文本与测试共用）。 */
export interface RadixRow {
	/** 进制基数。 */
	base: number;
	/** 展示名（「二进制」「原进制 (7)」）。 */
	label: string;
	/** 该进制下的表示（负数带 -；二进制按 4 位分组）。 */
	text: string;
	/** 是否是用户给的口径（原进制行加 accent）。 */
	origin: boolean;
}

/** 安全整数上限。 */
export const MAX_RADIX_VALUE = 9_007_199_254_740_991;

/** 二进制按 4 位分组（低位对齐，负号除外）。 */
function groupBinary(digits: string): string {
	const rem = digits.length % 4;
	let out = rem > 0 ? digits.slice(0, rem) : "";
	for (let i = rem; i < digits.length; i += 4) {
		out += `${out ? " " : ""}${digits.slice(i, i + 4)}`;
	}
	return out;
}

/** 各进制表示（纯函数）：固定给二 / 八 / 十 / 十六，原进制不是这四个时加一行。 */
export function radixRows(value: number, base = 10): RadixRow[] | null {
	if (!Number.isInteger(value) || Math.abs(value) > MAX_RADIX_VALUE) return null;
	if (!Number.isInteger(base) || base < 2 || base > 36) return null;
	const sign = value < 0 ? "-" : "";
	const digits = (b: number) => `${sign}${Math.abs(value).toString(b)}`;
	const rows: RadixRow[] = [
		{ base: 2, label: "二进制", text: `${sign}${groupBinary(Math.abs(value).toString(2))}`, origin: base === 2 },
		{ base: 8, label: "八进制", text: digits(8), origin: base === 8 },
		{ base: 10, label: "十进制", text: digits(10), origin: base === 10 },
		{ base: 16, label: "十六进制", text: digits(16), origin: base === 16 },
	];
	if (base !== 2 && base !== 8 && base !== 10 && base !== 16) {
		rows.push({ base, label: `原进制 (${base})`, text: digits(base), origin: true });
	}
	return rows;
}

/** 二进制位宽（符号位不算；纯函数，复制文本与测试共用）。 */
export function radixBitLength(value: number): number | null {
	if (!Number.isInteger(value) || Math.abs(value) > MAX_RADIX_VALUE) return null;
	if (value === 0) return 1;
	return Math.abs(value).toString(2).length;
}

const BASE_META: Record<number, { code: string; symbol: string; bg: string }> = {
	2: { code: "BIN", symbol: "01", bg: "#0D9488" },
	8: { code: "OCT", symbol: "8", bg: "#D97706" },
	10: { code: "DEC", symbol: "10", bg: "#2563EB" },
	16: { code: "HEX", symbol: "0x", bg: "#7C3AED" },
};

function metaOf(base: number) {
	return BASE_META[base] ?? { code: `B${base}`, symbol: `${base}`, bg: "#4F46E5" };
}

export function RadixCard(props: RadixCardProps) {
	const base = props.base ?? 10;
	const rows = radixRows(props.value, base) ?? [];
	const bits = radixBitLength(props.value);
	const originRow = rows.find((r) => r.origin) ?? rows[0];
	// 目标进制列表：把原进制排除后，优先十六进制 / 二进制 / 八进制 / 十进制
	const targets = rows.filter((r) => !r.origin).sort((a, b) => {
		const order = [16, 2, 10, 8];
		return order.indexOf(a.base) - order.indexOf(b.base);
	});
	const targetIdx = signal(0);
	const activeTarget = () => targets[targetIdx() % Math.max(1, targets.length)] ?? originRow;
	const cycleTarget = () => targetIdx.update((i) => (i + 1) % Math.max(1, targets.length));

	return (
		<SwapCard
			testID={props.testID ?? "radix-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`数值 ${props.value} 的二进制、八进制、十进制与十六进制表示${bits ? `，位宽 ${bits} 位` : ""}`}
			from={() => {
				const m = metaOf(base);
				return {
					label: originRow ? originRow.label : `${base} 进制`,
					value: originRow ? originRow.text.toUpperCase() : "—",
					subtitle: bits ? `位宽 ${bits} bit` : props.note,
					mono: true,
					badge: { code: m.code, symbol: m.symbol, bg: m.bg },
				};
			}}
			to={() => {
				const t = activeTarget();
				const m = metaOf(t?.base ?? 16);
				const val = t ? (t.base === 16 ? t.text.toUpperCase() : t.text) : "—";
				return {
					label: t ? `${t.label}（点胶囊切换）` : "目标进制",
					value: val,
					subtitle: props.note ?? (t?.base === 16 ? `0x${val}` : t?.base === 2 ? `0b${val.replace(/\s+/g, "")}` : `Base ${t?.base ?? ""}`),
					mono: true,
					badge: { code: m.code, symbol: m.symbol, bg: m.bg },
					onBadgePress: targets.length > 1 ? cycleTarget : undefined,
					badgeCount: targets.length,
				};
			}}
		/>
	);
}

// NumCnCard —— 中文数字卡：由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```numcn 围栏，见 `shared/ui/src/card-directive.ts`）：
// 数值来自用户原话；**中文数字与大写金额不进围栏**——本组件在渲染时按
// 内置万进制规则转写，点击下卡胶囊可在「中文 / 大写 / 人民币」间动态切换。

import { signal } from "nsgo";
import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

/** 数字位（0–9）。 */
const DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
/** 节内位权（十 / 百 / 千）。 */
const INNER = ["", "十", "百", "千"];
/** 大写变体（人民币凭证口径）。 */
const DIGITS_UPPER = ["零", "壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖"];
const INNER_UPPER = ["", "拾", "佰", "仟"];

export interface NumCnCardProps {
	/** 数值（安全整数或 ≤ 2 位小数；上限 1e16）。 */
	value: number;
	/** 币种符号（给「¥」才出人民币大写行）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 中文数字结果（纯函数，复制文本与测试共用）。 */
export interface NumCnReport {
	/** 普通中文数字（「十二万三千」）。 */
	cn: string;
	/** 大写数字（「壹拾贰万叁仟」）。 */
	cnUpper: string;
	/** 人民币大写金额（「人民币叁佰贰拾元整」）；currency 未给时为 null。 */
	rmb: string | null;
}

function innerGroup(num: number, digits: string[], inner: string[]): string {
	const parts: string[] = [];
	let zeroPending = false;
	let wrote = false;
	for (let weight = 3; weight >= 0; weight--) {
		const digit = Math.floor(num / 10 ** weight) % 10;
		if (digit === 0) {
			if (wrote) zeroPending = true;
			continue;
		}
		if (zeroPending) {
			parts.push(digits[0]);
			zeroPending = false;
		}
		parts.push(digit === 1 && weight === 1 && !wrote ? "" : digits[digit]);
		parts.push(inner[weight]);
		wrote = true;
	}
	return num === 0 ? "零" : parts.join("");
}

/** 万进制转写（1e16 内；纯函数）。 */
export function numcnText(value: number, upper = false): string | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	if (value !== Math.round(value) || Math.abs(value) >= 1e16) return null;
	const digits = upper ? DIGITS_UPPER : DIGITS;
	const inner = upper ? INNER_UPPER : INNER;
	const sign = value < 0 ? "负" : "";
	const n = Math.abs(Math.round(value));
	if (n === 0) return `${sign}${digits[0]}`;
	const sections = [n % 10000, Math.floor(n / 10000) % 10000, Math.floor(n / 1e8) % 10000, Math.floor(n / 1e12)];
	const sectionUnits = ["", "万", "亿", "万亿"];
	const out: string[] = [];
	for (let i = sections.length - 1; i >= 0; i--) {
		const s = sections[i];
		if (s === 0) continue;
		if (out.length > 0 && s < 1000) out.push(digits[0]);
		const text = innerGroup(s, digits, inner);
		out.push(text === "零" ? digits[1] + inner[1] : text);
		out.push(sectionUnits[i]);
	}
	return `${sign}${out.join("")}`;
}

/** 人民币大写金额：元 / 角 / 分，角分全无写「整」（纯函数）。 */
export function numcnRmb(value: number): string | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	if (Math.abs(value) >= 1e16) return null;
	const scaled = Math.round(value * 100);
	if (scaled === 0) return "人民币零元整";
	const yuan = Math.floor(Math.abs(scaled) / 100);
	const jiao = Math.floor(Math.abs(scaled) / 10) % 10;
	const fen = Math.abs(scaled) % 10;
	const yuanText = yuan > 0 ? `${numcnText(yuan, true)}元` : "";
	const jiaoText = jiao > 0 ? `${DIGITS_UPPER[jiao]}角` : fen > 0 && yuan > 0 ? "零" : "";
	const fenText = fen > 0 ? `${DIGITS_UPPER[fen]}分` : "";
	const whole = yuanText + jiaoText + fenText;
	return `人民币${whole}${jiao === 0 && fen === 0 ? "整" : ""}`;
}

/** 全量转写（纯函数）：普通 / 大写 / 人民币大写。 */
export function numcnReport(value: number, currency?: string): NumCnReport | null {
	const cn = numcnText(value);
	if (cn === null) return null;
	const upper = numcnText(value, true) ?? "";
	const rmb = currency ? numcnRmb(value) : null;
	if (currency && rmb === null) return null;
	return { cn, cnUpper: upper, rmb };
}

function group(intPart: string): string {
	return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function amountText(n: number): string {
	const r = Math.round(n * 100) / 100;
	const [int, dec] = String(r).split(".");
	return dec ? `${group(int)}.${dec}` : group(int);
}

export function NumCnCard(props: NumCnCardProps) {
	const r = numcnReport(props.value, props.currency);
	const yuanText = amountText(props.value);
	const modeIdx = signal(0);
	const modes = [
		...(r?.rmb
			? [{ code: "金额", symbol: "¥", bg: "#E11D48", label: "人民币大写", value: r.rmb, sub: r.cn }]
			: []),
		{ code: "大写", symbol: "壹", bg: "#DC2626", label: "中文大写", value: r?.cnUpper ?? "—", sub: r?.cn ?? "" },
		{ code: "中文", symbol: "一", bg: "#EA580C", label: "普通中文", value: r?.cn ?? "—", sub: r?.cnUpper ?? "" },
	];
	const active = () => modes[modeIdx() % modes.length]!;
	const nextMode = () => modeIdx.update((i) => (i + 1) % modes.length);

	return (
		<SwapCard
			testID={props.testID ?? "numcn-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`数字 ${yuanText} 的中文是 ${r?.cn ?? "—"}，大写 ${r?.cnUpper ?? "—"}`}
			from={() => ({
				label: "阿拉伯数字",
				value: props.currency ? `${props.currency}${yuanText}` : yuanText,
				subtitle: props.note ?? "万进制四位分组转写",
				badge: { code: "NUM", symbol: "12", bg: "#2563EB" },
			})}
			to={() => {
				const m = active();
				return {
					label: `${m.label}（点胶囊切换）`,
					value: m.value,
					subtitle: m.sub,
					badge: { code: m.code, symbol: m.symbol, bg: m.bg },
					onBadgePress: nextMode,
					badgeCount: modes.length,
				};
			}}
		/>
	);
}

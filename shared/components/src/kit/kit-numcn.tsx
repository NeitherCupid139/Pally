// NumCnCard —— 中文数字卡：阿拉伯数字 → 中文数字与人民币大写。
//
// 数据由调用方给（任务结果里的 ```numcn 围栏，见 `shared/ui/src/card-directive.ts`）：
// 数值来自用户原话；**中文数字与大写金额不进围栏**——本组件在渲染时按
// 内置万进制规则转写，模型不写「拾贰万叁仟」。中文大写的「零」规则
// （连续零只写一个、万位节有零补零、角分全无写「整」）正是最容易写错的
// 确定性转换，全部收在 numcnReport。
//
// 口径：中文数字按万进制四位一组（万 / 亿，不用兆）；大写金额按人民币
// 凭证口径（元 / 角 / 分，小数最多 2 位，角分全无写「整」）；负数带「负」，
// 上限 1e16 之内（万亿级），超出整卡拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

/** 四位一节内的转写（206 = 二百零六；20 = 二十；0012 里的 0 落到后面）。 */
function innerGroup(num: number, digits: string[], inner: string[]): string {
	const parts: string[] = [];
	let zeroPending = false;
	let wrote = false;
	for (let weight = 3; weight >= 0; weight--) {
		const digit = Math.floor(num / 10 ** weight) % 10;
		if (digit === 0) {
			// 已写过位且有零要落，先记一个「零」（连续零只出一个）。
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

/** 万进制转写（1e16 内；纯函数）。核心规则与 resultText 分开便于测试。 */
export function numcnText(value: number, upper = false): string | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	if (value !== Math.round(value) || Math.abs(value) >= 1e16) return null;
	const digits = upper ? DIGITS_UPPER : DIGITS;
	const inner = upper ? INNER_UPPER : INNER;
	const sign = value < 0 ? "负" : "";
	const n = Math.abs(Math.round(value));
	if (n === 0) return `${sign}${digits[0]}`;
	// 按四位一节拆：n = g4亿 | g3万 | g2千 | g1。
	const sections = [n % 10000, Math.floor(n / 10000) % 10000, Math.floor(n / 1e8) % 10000, Math.floor(n / 1e12)];
	// 节权（从低位起）："" / 万 / 亿 / 万亿（亿之上继续按万进制，不引兆）。
	const sectionUnits = ["", "万", "亿", "万亿"];
	const out: string[] = [];
	for (let i = sections.length - 1; i >= 0; i--) {
		const s = sections[i];
		if (s === 0) continue;
		// 高位节存在且低位节不足四位时补「零」（如 1,0020,0000 的「亿零二万」）。
		if (out.length > 0 && s < 1000) out.push(digits[0]);
		const text = innerGroup(s, digits, inner);
		// 亿节为「零」时（如 10 亿的千位百位全 0）直接写一十亿。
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
	// 分有而角无时按凭证口径补「零」（如 1.05 → 壹元零伍分）。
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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 千分位分组（同 kit-distance 的口径；QuickJS 没有 Intl，不赌 toLocaleString）。 */
function group(intPart: string): string {
	return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 原数展示：整数带千分位，小数最多 2 位并去尾零（12300 → 12,300）。 */
function amountText(n: number): string {
	const r = Math.round(n * 100) / 100;
	const [int, dec] = String(r).split(".");
	return dec ? `${group(int)}.${dec}` : group(int);
}

export function NumCnCard(props: NumCnCardProps) {
	const r = numcnReport(props.value, props.currency);
	const yuanText = amountText(props.value);
	return (
		<View
			testID={props.testID ?? "numcn-card"}
			role="group"
			accessibilityLabel={`数字 ${yuanText} 的中文是 ${r?.cn ?? "—"}，大写 ${r?.cnUpper ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 原数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="languages" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						中文数字
					</Text>
					<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
						{yuanText}
					</Text>
				</View>
			</View>

			{/* 主行：普通中文数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>中文数字</Text>
					<Text style={{ fontSize: 22, lineHeight: 30, fontWeight: "700", color: T.accentSoftFg, numberOfLines: 2 }}>
						{r?.cn ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：大写 + 人民币大写 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, flexShrink: 0 }}>大写</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{r?.cnUpper ?? "—"}
					</Text>
				</View>
				<If when={!!r?.rmb}>
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, flexShrink: 0 }}>金额</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{r?.rmb}
						</Text>
					</View>
				</If>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="languages" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

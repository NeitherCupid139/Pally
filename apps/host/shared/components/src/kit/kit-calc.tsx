// CalcCard —— 算式求值卡：把一道算式交给本机算，模型不碰数字。
//
// 数据由调用方给（任务结果里的 ```calc 围栏，见 `shared/ui/src/card-directive.ts`）：
// 围栏里只有表达式与可选的标题 / 单位；**结果不进围栏**——本组件在渲染时算。
// 求值器是内置的白名单递归下降解析器（同 kit-regex「匹配由界面求值」先例）：
// 只认四则运算、括号、百分号与 + - × ÷ ^ 的数学语义，任何越界输入整卡拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 结果展示：整数不带小数；小数最多 6 位有效并去掉尾零（1/3 = 0.333333）。 */
function resultText(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (n === 0) return "0";
	const abs = Math.abs(n);
	// 量级大的整数原样展示（避免科学计数法进卡片）。
	if (Number.isInteger(n) && abs < 1e15) return String(n);
	const text = n.toPrecision(8).replace(/\.?0+$/, "");
	return text === "" || text === "-" ? "0" : text;
}

/** 求值报告（纯函数，复制文本与测试共用）。 */
export interface CalcReport {
	/** 归一化后的表达式（空白折叠）。 */
	expr: string;
	/** 求值结果（有限数）。 */
	value: number;
	/** 结果展示文本（去尾零）。 */
	valueText: string;
}

interface Token {
	kind: "num" | "op" | "lp" | "rp" | "pct";
	text: string;
}

/** 词法：数字（含小数）、四则与幂、括号、百分号。其余字符直接判非法。 */
function tokenize(src: string): Token[] | null {
	const tokens: Token[] = [];
	let i = 0;
	while (i < src.length) {
		const ch = src[i];
		if (ch === " " || ch === "\t") {
			i += 1;
			continue;
		}
		if ((ch >= "0" && ch <= "9") || ch === ".") {
			let j = i;
			let dots = 0;
			while (j < src.length && ((src[j] >= "0" && src[j] <= "9") || src[j] === ".")) {
				if (src[j] === ".") dots += 1;
				j += 1;
			}
			const text = src.slice(i, j);
			// 裸小数点 / 多个点 / 纯点都不是数；负号交给 unary 处理。
			if (dots > 1 || !/\d/.test(text)) return null;
			tokens.push({ kind: "num", text });
			i = j;
			continue;
		}
		if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
			tokens.push({ kind: "op", text: ch });
			i += 1;
			continue;
		}
		if (ch === "(") {
			tokens.push({ kind: "lp", text: ch });
			i += 1;
			continue;
		}
		if (ch === ")") {
			tokens.push({ kind: "rp", text: ch });
			i += 1;
			continue;
		}
		if (ch === "%") {
			tokens.push({ kind: "pct", text: ch });
			i += 1;
			continue;
		}
		return null;
	}
	return tokens.length > 0 ? tokens : null;
}

/** 递归下降求值：expr := term (('+'|'-') term)*；term := unary (('*'|'/') unary)*；
 *  unary := ('-'|'+')* power；power := atom ('^' unary)?；atom := 数字 | '(' expr ')' | 数字 '%'。
 *  百分号按「除以 100」的数学语义（50% = 0.5；200 + 10% = 200.1）。 */
function evaluate(tokens: Token[]): number | null {
	let pos = 0;
	const peek = () => tokens[pos];
	const expr = (): number | null => {
		const first = term();
		if (first === null) return null;
		let value = first;
		while (peek()?.kind === "op" && (peek()?.text === "+" || peek()?.text === "-")) {
			const op = tokens[pos].text;
			pos += 1;
			const next = term();
			if (next === null) return null;
			value = op === "+" ? value + next : value - next;
		}
		return value;
	};
	const term = (): number | null => {
		const first = unary();
		if (first === null) return null;
		let value = first;
		while (peek()?.kind === "op" && (peek()?.text === "*" || peek()?.text === "/")) {
			const op = tokens[pos].text;
			pos += 1;
			const next = unary();
			if (next === null) return null;
			if (op === "/") {
				if (next === 0) return null;
				value = value / next;
			} else {
				value = value * next;
			}
		}
		return value;
	};
	const unary = (): number | null => {
		let sign = 1;
		while (peek()?.kind === "op" && (peek()?.text === "-" || peek()?.text === "+")) {
			if (tokens[pos].text === "-") sign = -sign;
			pos += 1;
		}
		const base = power();
		return base === null ? null : sign * base;
	};
	const power = (): number | null => {
		const base = atom();
		if (base === null) return null;
		if (peek()?.kind === "op" && peek()?.text === "^") {
			pos += 1;
			const exponent = unary();
			if (exponent === null) return null;
			const out = base ** exponent;
			return Number.isFinite(out) ? out : null;
		}
		return base;
	};
	const atom = (): number | null => {
		const t = peek();
		if (!t) return null;
		if (t.kind === "num") {
			pos += 1;
			let value = Number(t.text);
			if (!Number.isFinite(value)) return null;
			while (peek()?.kind === "pct") {
				pos += 1;
				value = value / 100;
			}
			return value;
		}
		if (t.kind === "lp") {
			pos += 1;
			const inner = expr();
			if (inner === null || peek()?.kind !== "rp") return null;
			pos += 1;
			let value = inner;
			while (peek()?.kind === "pct") {
				pos += 1;
				value = value / 100;
			}
			return value;
		}
		return null;
	};
	const out = expr();
	if (out === null || pos !== tokens.length) return null;
	if (!Number.isFinite(out) || Math.abs(out) > 1e15) return null;
	return out;
}

/** 算式求值（纯函数）。表达式只认数字与 + - * / ^ ( ) %，越界整段拒绝。 */
export function calcReport(expr: string): CalcReport | null {
	if (typeof expr !== "string") return null;
	const trimmed = expr.trim();
	if (trimmed === "" || trimmed.length > 120) return null;
	const tokens = tokenize(trimmed);
	if (!tokens) return null;
	const value = evaluate(tokens);
	if (value === null) return null;
	return { expr: trimmed, value, valueText: resultText(value) };
}

export function CalcCard(props: {
	/** 标题（「房贷月供拆开算」）。 */
	title?: string;
	/** 算式（只认数字与 + - * / ^ ( ) %）。 */
	expr: string;
	/** 单位符号（「元」「km」，缺省不带单位）。 */
	unit?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const r = calcReport(props.expr);
	const unitSuffix = props.unit ? ` ${props.unit}` : "";
	return (
		<View
			testID={props.testID ?? "calc-card"}
			role="group"
			accessibilityLabel={`算式 ${props.expr} 等于 ${r?.valueText ?? "—"}${unitSuffix}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 表达式 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calculator" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "算式"}
					</Text>
					<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{r?.expr ?? props.expr}
					</Text>
				</View>
			</View>

			{/* 主行：结果大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>结果</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.valueText ?? "—"}
						</Text>
						<If when={!!props.unit}>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>{props.unit}</Text>
						</If>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="calculator" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

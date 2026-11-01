// OpenUI Lang 运行时 —— 解析器 / 求值器 / 响应式状态机。
//
// 这是 open-intelligent-ui 的核心：模型输出的不是文本，而是一门声明式 UI 语言。
// 本模块只负责**语言层**（tokenize → parse → eval），渲染层在
// `intelligent-ui.tsx`：
//
//   $name = <expr>            // 可写变量（signal，交互后页面自动重算）
//   name  = <expr>            // 只读语句（惰性求值，可互相引用）
//   Component(args...)        // 组件调用（渲染层映射到套件组件）
//   @Function(args...)        // 内置纯函数
//   expr ? a : b              // 条件表达式
//   [a, b, c] / {k: v}        // 数组 / 对象
//   @Each(list, "x", body)    // 把 body 在局部变量 x 下展开
//
// 求值是惰性的：语句只有在被渲染层读到时才计算，读到 `$var` 时读 signal，
// 因此变量的变化会自动被 NSH 的响应式图追踪，无需手动重渲染。

import { signal } from "nsh";

// ---------------------------------------------------------------------------
// AST
// ---------------------------------------------------------------------------

export type UINode =
	| { type: "literal"; value: string | number | boolean | null }
	| { type: "array"; items: UINode[] }
	| { type: "object"; entries: [string, UINode][] }
	| { type: "ident"; name: string }
	| { type: "var"; name: string }
	| { type: "call"; callee: string; args: UINode[] }
	/** 成员访问 `obj.field`（`@Each(rows, "r", Text(r.subject))` 靠它取字段）。 */
	| { type: "member"; object: UINode; field: string }
	| { type: "bin"; op: string; left: UINode; right: UINode }
	| { type: "un"; op: string; operand: UINode }
	| { type: "cond"; test: UINode; then: UINode; else: UINode };

export interface UIStatement {
	name: string;
	isVar: boolean;
	expr: UINode;
}

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

interface Token {
	type: "string" | "number" | "ident" | "op" | "fn" | "eof";
	value: string;
}

const OPS = ["==", "!=", ">=", "<=", "&&", "||"];
const SINGLE = "+-*/%<>!?:,()[]{}=.";

function tokenize(src: string): Token[] {
	const out: Token[] = [];
	let i = 0;

	while (i < src.length) {
		const ch = src[i]!;

		// 空白
		if (/\s/.test(ch)) {
			i++;
			continue;
		}

		// 行注释
		if (ch === "/" && src[i + 1] === "/") {
			while (i < src.length && src[i] !== "\n") i++;
			continue;
		}

		// 字符串
		if (ch === '"') {
			let j = i + 1;
			let text = "";
			while (j < src.length) {
				const c = src[j]!;
				if (c === "\\") {
					const n = src[j + 1];
					if (n === "n") text += "\n";
					else if (n === "t") text += "\t";
					else if (n === "r") text += "\r";
					else text += n ?? "";
					j += 2;
				} else if (c === '"') {
					j++;
					break;
				} else {
					text += c;
					j++;
				}
			}
			out.push({ type: "string", value: text });
			i = j;
			continue;
		}

		// 数字
		if (/[0-9]/.test(ch)) {
			let j = i;
			while (j < src.length && /[0-9]/.test(src[j]!)) j++;
			if (src[j] === "." && /[0-9]/.test(src[j + 1] ?? "")) {
				j++;
				while (j < src.length && /[0-9]/.test(src[j]!)) j++;
			}
			out.push({ type: "number", value: src.slice(i, j) });
			i = j;
			continue;
		}

		// 内置函数 @Name
		if (ch === "@") {
			let j = i + 1;
			while (j < src.length && /[A-Za-z0-9_]/.test(src[j]!)) j++;
			out.push({ type: "fn", value: src.slice(i + 1, j) });
			i = j;
			continue;
		}

		// 标识符 / $变量
		if (/[A-Za-z_$]/.test(ch)) {
			let j = i;
			while (j < src.length && /[A-Za-z0-9_$]/.test(src[j]!)) j++;
			out.push({ type: "ident", value: src.slice(i, j) });
			i = j;
			continue;
		}

		// 双字符运算符
		const two = src.slice(i, i + 2);
		if (OPS.includes(two)) {
			out.push({ type: "op", value: two });
			i += 2;
			continue;
		}

		// 单字符运算符
		if (SINGLE.includes(ch)) {
			out.push({ type: "op", value: ch });
			i++;
			continue;
		}

		// 未知字符：跳过（宽容）
		i++;
	}

	out.push({ type: "eof", value: "" });
	return out;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

class Parser {
	constructor(private tokens: Token[]) {}

	private pos = 0;

	private peek(): Token {
		return this.tokens[this.pos] ?? { type: "eof", value: "" };
	}

	private next(): Token {
		const t = this.peek();
		this.pos++;
		return t;
	}

	private atOp(value: string): boolean {
		const t = this.peek();
		return t.type === "op" && t.value === value;
	}

	private eatOp(value: string): boolean {
		if (this.atOp(value)) {
			this.pos++;
			return true;
		}
		return false;
	}

	private expectOp(value: string): void {
		if (!this.eatOp(value)) {
			throw new Error(`OpenUI Lang: 期望 "${value}"，实际 "${this.peek().value}"`);
		}
	}

	parseProgram(): UIStatement[] {
		const out: UIStatement[] = [];
		while (this.peek().type !== "eof") {
			const nameTok = this.next();
			if (nameTok.type !== "ident") {
				throw new Error(`OpenUI Lang: 期望语句名，实际 "${nameTok.value}"`);
			}
			this.expectOp("=");
			const expr = this.parseExpression();
			const isVar = nameTok.value.startsWith("$");
			out.push({
				name: isVar ? nameTok.value.slice(1) : nameTok.value,
				isVar,
				expr,
			});
		}
		return out;
	}

	private parseExpression(): UINode {
		return this.parseTernary();
	}

	private parseTernary(): UINode {
		const test = this.parseBinary(0);
		if (this.eatOp("?")) {
			const then = this.parseExpression();
			this.expectOp(":");
			const alt = this.parseExpression();
			return { type: "cond", test, then, else: alt };
		}
		return test;
	}

	private parseBinary(minPrec: number): UINode {
		let left = this.parseUnary();
		for (;;) {
			const token = this.peek();
			if (token.type !== "op") break;
			const prec = BINARY_PREC[token.value];
			if (prec === undefined || prec < minPrec) break;
			this.pos++;
			const right = this.parseBinary(prec + 1);
			left = { type: "bin", op: token.value, left, right };
		}
		return left;
	}

	private parseUnary(): UINode {
		if (this.eatOp("-")) {
			return { type: "un", op: "-", operand: this.parseUnary() };
		}
		if (this.eatOp("!")) {
			return { type: "un", op: "!", operand: this.parseUnary() };
		}
		return this.parsePrimary();
	}

	private parsePrimary(): UINode {
		// 原子后面可以跟一串 `.field`（成员访问只在对象上生效，其余求值为 undefined）。
		let node = this.parseAtom();
		while (this.atOp(".")) {
			this.next();
			const fieldTok = this.next();
			node = { type: "member", object: node, field: fieldTok.value };
		}
		return node;
	}

	private parseAtom(): UINode {
		const token = this.peek();

		if (token.type === "number") {
			this.next();
			return { type: "literal", value: Number(token.value) };
		}
		if (token.type === "string") {
			this.next();
			return { type: "literal", value: token.value };
		}
		if (token.type === "fn") {
			this.next();
			const args = this.parseArgs();
			return { type: "call", callee: `@${token.value}`, args };
		}
		if (token.type === "ident") {
			this.next();
			const name = token.value;
			if (this.atOp("(")) {
				const args = this.parseArgs();
				return { type: "call", callee: name, args };
			}
			if (name === "true") return { type: "literal", value: true };
			if (name === "false") return { type: "literal", value: false };
			if (name === "null") return { type: "literal", value: null };
			if (name.startsWith("$")) return { type: "var", name: name.slice(1) };
			return { type: "ident", name };
		}
		if (this.atOp("(")) {
			this.next();
			const expr = this.parseExpression();
			this.expectOp(")");
			return expr;
		}
		if (this.atOp("[")) {
			this.next();
			const items: UINode[] = [];
			while (!this.atOp("]") && this.peek().type !== "eof") {
				items.push(this.parseExpression());
				if (!this.eatOp(",")) break;
			}
			this.expectOp("]");
			return { type: "array", items };
		}
		if (this.atOp("{")) {
			this.next();
			const entries: [string, UINode][] = [];
			while (!this.atOp("}") && this.peek().type !== "eof") {
				const keyTok = this.next();
				const key =
					keyTok.type === "string" || keyTok.type === "ident"
						? keyTok.value
						: String(keyTok.value);
				this.expectOp(":");
				entries.push([key, this.parseExpression()]);
				if (!this.eatOp(",")) break;
			}
			this.expectOp("}");
			return { type: "object", entries };
		}

		// 缺省：空字面量
		this.next();
		return { type: "literal", value: null };
	}

	private parseArgs(): UINode[] {
		this.expectOp("(");
		const args: UINode[] = [];
		while (!this.atOp(")") && this.peek().type !== "eof") {
			args.push(this.parseExpression());
			if (!this.eatOp(",")) break;
		}
		this.expectOp(")");
		return args;
	}
}

const BINARY_PREC: Record<string, number> = {
	"||": 1,
	"&&": 2,
	"==": 3,
	"!=": 3,
	">": 4,
	"<": 4,
	">=": 4,
	"<=": 4,
	"+": 5,
	"-": 5,
	"*": 6,
	"/": 6,
	"%": 6,
};

/** 解析一门 OpenUI Lang 程序。解析失败时抛错（渲染层会展示错误）。 */
export function parseUI(source: string): UIStatement[] {
	return new Parser(tokenize(source)).parseProgram();
}

// ---------------------------------------------------------------------------
// 作用域
// ---------------------------------------------------------------------------

export type UIScope = Record<string, unknown> | null | undefined;

// ---------------------------------------------------------------------------
// 运行时
// ---------------------------------------------------------------------------

export type UIAction =
	| { type: "assistant"; message: string; context?: unknown }
	| { type: "openUrl"; url: string }
	| { type: "clipboard"; text: string }
	| { type: "notice"; message: string };

interface RuntimeVar {
	get: () => unknown;
	set: (value: unknown) => void;
	initial: unknown;
}

export class UIRuntime {
	readonly statements = new Map<string, UINode>();
	readonly vars = new Map<string, RuntimeVar>();
	readonly names: string[] = [];
	onAction?: (action: UIAction) => void;

	constructor(source: string) {
		const parsed = parseUI(source);

		// 先登记所有语句与变量声明，再初始化变量（初始化值可能引用别的变量）。
		for (const stmt of parsed) {
			this.names.push(stmt.name);
			if (stmt.isVar) {
				this.statements.set(stmt.name, stmt.expr);
			} else {
				this.statements.set(stmt.name, stmt.expr);
			}
		}

		// 变量初始化：按声明顺序求值。
		for (const stmt of parsed) {
			if (!stmt.isVar) continue;
			const initial = this.eval(stmt.expr);
			const s = signal<unknown>(initial);
			this.vars.set(stmt.name, {
				get: s as unknown as () => unknown,
				set: (value: unknown) => (s as unknown as { set: (v: unknown) => void }).set(value),
				initial,
			});
		}
	}

	has(name: string): boolean {
		return this.statements.has(name);
	}

	/** 变量的当前值（响应式）。 */
	varValue(name: string): unknown {
		const v = this.vars.get(name);
		return v ? v.get() : undefined;
	}

	setVar(name: string, value: unknown): void {
		this.vars.get(name)?.set(value);
	}

	resetVar(name: string): void {
		const v = this.vars.get(name);
		if (v) v.set(v.initial);
	}

	/** 求值一个 AST 节点。scope 是 @Each 提供的局部变量。 */
	eval(node: UINode, scope?: UIScope): unknown {
		switch (node.type) {
			case "literal":
				return node.value;

			case "array":
				return node.items.map((item) => this.eval(item, scope));

			case "object": {
				const out: Record<string, unknown> = {};
				for (const [key, value] of node.entries) {
					out[key] = this.eval(value, scope);
				}
				return out;
			}

			case "ident": {
				if (scope && node.name in scope) return scope[node.name];
				const target = this.statements.get(node.name);
				if (target) return this.eval(target, scope);
				return undefined;
			}

			case "var":
				return this.varValue(node.name);

			case "call":
				return this.evalCall(node, scope);

			case "member": {
				const target = this.eval(node.object, scope);
				if (target === null || target === undefined || typeof target !== "object") return undefined;
				return (target as Record<string, unknown>)[node.field];
			}

			case "bin":
				return this.evalBinary(node.op, this.eval(node.left, scope), this.eval(node.right, scope));

			case "un": {
				const value = this.eval(node.operand, scope);
				return node.op === "-" ? -toNumber(value) : !truthy(value);
			}

			case "cond":
				return truthy(this.eval(node.test, scope))
					? this.eval(node.then, scope)
					: this.eval(node.else, scope);
		}
	}

	private evalCall(node: Extract<UINode, { type: "call" }>, scope?: UIScope): unknown {
		// @Each 需要局部作用域，单独处理。
		if (node.callee === "@Each") {
			return this.evalEach(node, scope);
		}

		// 组件：返回一个可渲染的虚拟节点描述（渲染层负责组装）。
		if (!node.callee.startsWith("@")) {
			return { __ui: true, name: node.callee, node, scope };
		}

		// 动作类函数在渲染期不求值（由按钮的 onPress 调用 runAction）。
		if (ACTION_FUNCTIONS.has(node.callee)) {
			return { __action: true, name: node.callee, node, scope };
		}

		const fn = FUNCTIONS[node.callee.slice(1)];
		if (!fn) return null;
		try {
			return fn(node.args.map((arg) => this.eval(arg, scope)), this, scope);
		} catch {
			return null;
		}
	}

	private evalEach(node: Extract<UINode, { type: "call" }>, scope?: UIScope): unknown[] {
		const list = this.eval(node.args[0]!, scope);
		const varNode = node.args[1];
		const body = node.args[2];
		if (!body || !Array.isArray(list)) return [];
		const varName =
			varNode && varNode.type === "literal" && typeof varNode.value === "string"
				? varNode.value
				: "item";
		return list.map((item, index) => {
			const child: UIScope = { ...(scope ?? {}), [varName]: item, i: index };
			return this.eval(body, child);
		});
	}

	private evalBinary(op: string, left: unknown, right: unknown): unknown {
		switch (op) {
			case "+":
				if (typeof left === "string" || typeof right === "string") {
					return `${left ?? ""}${right ?? ""}`;
				}
				return toNumber(left) + toNumber(right);
			case "-":
				return toNumber(left) - toNumber(right);
			case "*":
				return toNumber(left) * toNumber(right);
			case "/": {
				const divisor = toNumber(right);
				return divisor === 0 ? null : toNumber(left) / divisor;
			}
			case "%": {
				const divisor = toNumber(right);
				return divisor === 0 ? null : toNumber(left) % divisor;
			}
			case "==":
				return sameValue(left, right);
			case "!=":
				return !sameValue(left, right);
			case ">":
				return toNumber(left) > toNumber(right);
			case "<":
				return toNumber(left) < toNumber(right);
			case ">=":
				return toNumber(left) >= toNumber(right);
			case "<=":
				return toNumber(left) <= toNumber(right);
			case "&&":
				return truthy(left) && truthy(right);
			case "||":
				return truthy(left) || truthy(right);
			default:
				return null;
		}
	}

	/** 执行一个动作节点（@Set / @Reset / @ToAssistant / @OpenUrl / @CopyToClipboard）。 */
	runAction(node: UINode, scope?: UIScope): void {
		if (node.type !== "call") return;
		switch (node.callee) {
			case "@Set": {
				const target = node.args[0];
				if (target && target.type === "var") {
					const values = node.args.slice(1).map((arg) => this.eval(arg, scope));
					const value = values.length > 1 ? values : values[0];
					this.setVar(target.name, value);
				}
				break;
			}
			case "@Reset":
				for (const arg of node.args) {
					if (arg.type === "var") this.resetVar(arg.name);
				}
				break;
			case "@ToAssistant": {
				const message = String(this.eval(node.args[0]!, scope) ?? "");
				const context = node.args[1] ? this.eval(node.args[1], scope) : undefined;
				this.onAction?.({ type: "assistant", message, context });
				break;
			}
			case "@OpenUrl": {
				const url = String(this.eval(node.args[0]!, scope) ?? "");
				this.onAction?.({ type: "openUrl", url });
				break;
			}
			case "@CopyToClipboard": {
				const text = String(this.eval(node.args[0]!, scope) ?? "");
				this.onAction?.({ type: "clipboard", text });
				break;
			}
			default:
				break;
		}
	}
}

// ---------------------------------------------------------------------------
// 求值辅助
// ---------------------------------------------------------------------------

export function truthy(value: unknown): boolean {
	if (value === null || value === undefined || value === false) return false;
	if (typeof value === "number") return value !== 0 && !Number.isNaN(value);
	if (typeof value === "string") return value.length > 0;
	if (Array.isArray(value)) return value.length > 0;
	return true;
}

export function toNumber(value: unknown): number {
	if (typeof value === "number") return Number.isFinite(value) ? value : 0;
	if (typeof value === "boolean") return value ? 1 : 0;
	if (typeof value === "string" && value.trim() !== "") {
		const n = Number(value);
		return Number.isFinite(n) ? n : 0;
	}
	return 0;
}

function sameValue(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a === "number" && typeof b === "number") return a === b;
	return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------------------
// 内置函数
// ---------------------------------------------------------------------------

type UIFn = (args: unknown[], runtime: UIRuntime, scope?: UIScope) => unknown;

const ACTION_FUNCTIONS = new Set([
	"@Set",
	"@Reset",
	"@ToAssistant",
	"@OpenUrl",
	"@CopyToClipboard",
]);

const num = toNumber;
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

function clampNumber(v: number, min: number, max: number): number {
	return Math.min(Math.max(v, Math.min(min, max)), Math.max(min, max));
}

function fmtNumber(value: number, kind?: unknown, decimals?: unknown, currency?: unknown): string {
	const k = typeof kind === "string" ? kind : "number";
	const d =
		typeof decimals === "number" && Number.isFinite(decimals)
			? Math.min(Math.max(Math.trunc(decimals), 0), 10)
			: undefined;
	const code = typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency)
		? currency.toUpperCase()
		: "USD";

	try {
		if (k === "percent") {
			const text = d === undefined ? String(value) : value.toFixed(d);
			return `${text}%`;
		}
		if (k === "compact") {
			return value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: d ?? 1 });
		}
		if (k === "currency") {
			return value.toLocaleString("en-US", {
				style: "currency",
				currency: code,
				minimumFractionDigits: d ?? 0,
				maximumFractionDigits: d ?? 2,
			});
		}
		return value.toLocaleString("en-US", {
			minimumFractionDigits: 0,
			maximumFractionDigits: d ?? 2,
		});
	} catch {
		return String(value);
	}
}

function mixColor(a: unknown, b: unknown, t: unknown): string {
	const parse = (hex: unknown): [number, number, number] => {
		const text = String(hex ?? "").replace("#", "");
		const full =
			text.length === 3
				? text.split("").map((c) => c + c).join("")
				: text.padEnd(6, "0").slice(0, 6);
		const n = parseInt(full, 16);
		return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	};
	const [r1, g1, b1] = parse(a);
	const [r2, g2, b2] = parse(b);
	const f = clampNumber(num(t), 0, 1);
	const r = Math.round(r1 + (r2 - r1) * f);
	const g = Math.round(g1 + (g2 - g1) * f);
	const bl = Math.round(b1 + (b2 - b1) * f);
	return `rgb(${r},${g},${bl})`;
}

function formatDate(value: unknown, style?: unknown): string {
	const d = new Date(String(value ?? ""));
	if (Number.isNaN(d.getTime())) return str(value);
	const s = typeof style === "string" ? style : "medium";
	try {
		if (s === "short") return d.toLocaleDateString("en-US", { month: "numeric", day: "numeric" });
		if (s === "long") {
			return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
		}
		return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
	} catch {
		return d.toDateString();
	}
}

const FUNCTIONS: Record<string, UIFn> = {
	// 数值
	Round: (a) => Math.round(num(a[0]) * 10 ** num(a[1]) ) / 10 ** num(a[1]),
	Floor: (a) => Math.floor(num(a[0])),
	Ceil: (a) => Math.ceil(num(a[0])),
	Abs: (a) => Math.abs(num(a[0])),
	Pow: (a) => Math.pow(num(a[0]), num(a[1])),
	Sqrt: (a) => Math.sqrt(Math.max(0, num(a[0]))),
	Min: (a) => Math.min(...a.map(num)),
	Max: (a) => Math.max(...a.map(num)),
	Clamp: (a) => clampNumber(num(a[0]), num(a[1]), num(a[2])),
	Percent: (a) => (num(a[1]) === 0 ? 0 : (num(a[0]) / num(a[1])) * 100),
	Sum: (a) => (Array.isArray(a[0]) ? a[0].reduce((s: number, v) => s + num(v), 0) : num(a[0])),
	Average: (a) => {
		const list = Array.isArray(a[0]) ? a[0] : a;
		return list.length === 0 ? 0 : list.reduce((s: number, v) => s + num(v), 0) / list.length;
	},
	Random: (a) => {
		const lo = Math.min(num(a[0]), num(a[1]));
		const hi = Math.max(num(a[0]), num(a[1]));
		return a[2] ? Math.floor(lo + Math.random() * (hi - lo + 1)) : lo + Math.random() * (hi - lo);
	},

	// 文本
	Format: (a) => fmtNumber(num(a[0]), a[1], a[2], a[3]),
	Join: (a) => (Array.isArray(a[0]) ? a[0].map(str).join(str(a[1] ?? ", ")) : str(a[0])),
	Split: (a) => str(a[0]).split(str(a[1] ?? ",")),
	Replace: (a) => str(a[0]).split(str(a[1])).join(str(a[2])),
	Capitalize: (a) => {
		const s = str(a[0]);
		return s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1);
	},
	Upper: (a) => str(a[0]).toUpperCase(),
	Lower: (a) => str(a[0]).toLowerCase(),
	Length: (a) => (Array.isArray(a[0]) ? a[0].length : str(a[0]).length),
	Truncate: (a) => {
		const s = str(a[0]);
		const n = num(a[1]);
		return s.length <= n ? s : `${s.slice(0, Math.max(0, n))}…`;
	},
	Default: (a) => (a[0] === null || a[0] === undefined || a[0] === "" ? a[1] : a[0]),
	Plural: (a) => `${num(a[0])} ${num(a[0]) === 1 ? str(a[1]) : str(a[2] ?? `${str(a[1])}s`)}`,

	// 列表
	Count: (a) => (Array.isArray(a[0]) ? a[0].length : 0),
	First: (a) => (Array.isArray(a[0]) ? a[0][0] ?? null : null),
	Last: (a) => (Array.isArray(a[0]) ? a[0][a[0].length - 1] ?? null : null),
	At: (a) => (Array.isArray(a[0]) ? a[0][num(a[1])] ?? null : null),
	Append: (a) => (Array.isArray(a[0]) ? [...a[0], a[1]] : [a[1]]),
	Prepend: (a) => (Array.isArray(a[0]) ? [a[1], ...a[0]] : [a[1]]),
	Concat: (a) => (Array.isArray(a[0]) && Array.isArray(a[1]) ? [...a[0], ...a[1]] : []),
	Remove: (a) => {
		const list = Array.isArray(a[0]) ? a[0] : [];
		const field = str(a[1]);
		return list.filter((item) => {
			const value =
				field === "" ? item : item && typeof item === "object" ? (item as Record<string, unknown>)[field] : item;
			return !sameValue(value, a[2]);
		});
	},
	Toggle: (a) => {
		const list = Array.isArray(a[0]) ? a[0] : [];
		return list.some((x) => sameValue(x, a[1])) ? list.filter((x) => !sameValue(x, a[1])) : [...list, a[1]];
	},
	Includes: (a) => {
		if (typeof a[0] === "string") return a[0].includes(str(a[1]));
		return Array.isArray(a[0]) ? a[0].some((x) => sameValue(x, a[1])) : false;
	},
	Filter: (a) => {
		const list = Array.isArray(a[0]) ? a[0] : [];
		const field = str(a[1]);
		const op = str(a[2] || "==");
		const target = a[3];
		return list.filter((item) => {
			const value =
				field === "" ? item : item && typeof item === "object" ? (item as Record<string, unknown>)[field] : item;
			switch (op) {
				case "==":
					return sameValue(value, target);
				case "!=":
					return !sameValue(value, target);
				case ">":
					return num(value) > num(target);
				case "<":
					return num(value) < num(target);
				case ">=":
					return num(value) >= num(target);
				case "<=":
					return num(value) <= num(target);
				case "includes":
					return typeof value === "string" ? value.includes(str(target)) : false;
				default:
					return false;
			}
		});
	},
	Map: (a) => {
		const list = Array.isArray(a[0]) ? a[0] : [];
		const field = str(a[1]);
		return list.map((item) =>
			field === "" ? item : item && typeof item === "object" ? (item as Record<string, unknown>)[field] : item,
		);
	},
	Sort: (a) => {
		const list = Array.isArray(a[0]) ? [...a[0]] : [];
		const field = str(a[1]);
		const read = (item: unknown) =>
			field === "" ? item : item && typeof item === "object" ? (item as Record<string, unknown>)[field] : item;
		return list.sort((x, y) => {
			const vx = read(x);
			const vy = read(y);
			if (typeof vx === "number" && typeof vy === "number") return vx - vy;
			return str(vx).localeCompare(str(vy));
		});
	},
	Range: (a) => {
		const start = num(a[0]);
		const end = num(a[1]);
		const out: number[] = [];
		if (a.length < 2) {
			for (let i = 0; i < start; i++) out.push(i);
		} else {
			for (let i = start; i < end; i++) out.push(i);
		}
		return out;
	},

	// 日期
	Today: () => new Date().toISOString().slice(0, 10),
	Now: () => Date.now(),
	FormatDate: (a) => formatDate(a[0], a[1]),
	AddDays: (a) => {
		const d = new Date(String(a[0] ?? ""));
		if (Number.isNaN(d.getTime())) return str(a[0]);
		d.setDate(d.getDate() + num(a[1]));
		return d.toISOString().slice(0, 10);
	},
	AddMonths: (a) => {
		const d = new Date(String(a[0] ?? ""));
		if (Number.isNaN(d.getTime())) return str(a[0]);
		d.setMonth(d.getMonth() + num(a[1]));
		return d.toISOString().slice(0, 10);
	},
	DaysBetween: (a) => {
		const d1 = new Date(String(a[0] ?? ""));
		const d2 = new Date(String(a[1] ?? ""));
		return Math.round((d2.getTime() - d1.getTime()) / 86400000);
	},

	// 颜色
	MixColor: (a) => mixColor(a[0], a[1], a[2]),
};

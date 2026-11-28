// UI4A-NSH 纯 AST 解释器（零 eval / 零 new Function，100% 兼容 NSH 正式版与测试版 QuickJS 沙箱）。
//
// 支持完整的 UI4A-NSH TSX 语法子集：
// - import { ... } from "$pally/ui" | "nsh"（严格白名单）
// - export default function Name() { ... }
// - const / let / return / if-else / 语句块
// - 箭头函数、数组/对象字面量、成员访问与下标、函数调用（含 .map/.filter/.find 等安全数组方法）
// - 常用运算符（+ - * / % === !== < <= > >= && || ?? ! ? :）与模板字符串
// - JSX 元素、自闭合标签、Fragment、布尔简写、动态表达式与自动响应式 getter 包装
// - 步数上限保护（防死循环）+ 原型链/危险键访问拦截

export type HFn = (tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]) => unknown;

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_STEPS = 8000;

type Env = Map<string, unknown>;

interface EvalCtx {
	h: HFn;
	frag: unknown;
	steps: number;
}

function tick(ctx: EvalCtx) {
	ctx.steps++;
	if (ctx.steps > MAX_STEPS) throw new Error("UI4A 执行步数超出安全上限");
}

function lookup(envs: Env[], name: string): unknown {
	for (let i = envs.length - 1; i >= 0; i--) {
		if (envs[i]!.has(name)) return envs[i]!.get(name);
	}
	if (name === "undefined") return undefined;
	if (name === "Math") return Math;
	if (name === "Number") return Number;
	if (name === "String") return String;
	if (name === "Boolean") return Boolean;
	if (name === "Array") return Array;
	if (name === "Object") return { keys: Object.keys, values: Object.values, entries: Object.entries };
	throw new Error(`未定义标识符 "${name}"`);
}

function assign(envs: Env[], name: string, value: unknown): unknown {
	for (let i = envs.length - 1; i >= 0; i--) {
		if (envs[i]!.has(name)) {
			envs[i]!.set(name, value);
			return value;
		}
	}
	throw new Error(`无法给未声明变量 "${name}" 赋值`);
}

// ---------------------------------------------------------------------------
// AST 节点定义
// ---------------------------------------------------------------------------

type Stmt =
	| { kind: "var"; name: string; init: Expr }
	| { kind: "return"; arg: Expr | null }
	| { kind: "if"; test: Expr; consequent: Stmt; alternate: Stmt | null }
	| { kind: "block"; body: Stmt[] }
	| { kind: "expr"; expr: Expr };

type Expr =
	| { kind: "lit"; value: unknown }
	| { kind: "id"; name: string }
	| { kind: "array"; items: Expr[] }
	| { kind: "object"; entries: Array<{ key: string; value: Expr }> }
	| { kind: "member"; obj: Expr; prop: string; computed: false }
	| { kind: "member"; obj: Expr; prop: Expr; computed: true }
	| { kind: "call"; callee: Expr; args: Expr[] }
	| { kind: "unary"; op: string; arg: Expr }
	| { kind: "binary"; op: string; left: Expr; right: Expr }
	| { kind: "cond"; test: Expr; consequent: Expr; alternate: Expr }
	| { kind: "assign"; name: string; value: Expr }
	| { kind: "arrow"; params: string[]; body: Expr | Stmt[] }
	| { kind: "jsx"; tag: string | null; props: Array<{ name: string; value: Expr }>; children: Expr[] };

// ---------------------------------------------------------------------------
// 递归下降解析器（TSX 源码 → Stmt[]）
// ---------------------------------------------------------------------------

class Parser {
	private i = 0;
	private readonly n: number;

	constructor(private readonly src: string) {
		this.n = src.length;
	}

	parseProgram(): { body: Stmt[]; exportName: string } {
		const body: Stmt[] = [];
		let exportName = "";
		this.skipWS();
		while (this.i < this.n) {
			if (this.matchKeyword("export")) {
				this.skipWS();
				if (this.matchKeyword("default")) {
					this.skipWS();
					if (this.matchKeyword("function")) {
						this.skipWS();
						const name = this.readIdent() || "__default__";
						exportName = name;
						body.push(this.parseFunctionDecl(name));
					} else {
						exportName = "__default__";
						const expr = this.parseExpr();
						this.matchChar(";");
						body.push({ kind: "var", name: exportName, init: expr });
					}
				} else if (this.matchKeyword("function")) {
					this.skipWS();
					const name = this.readIdent();
					if (!exportName) exportName = name;
					body.push(this.parseFunctionDecl(name));
				} else {
					body.push(this.parseStmt());
				}
			} else if (this.matchKeyword("function")) {
				this.skipWS();
				const name = this.readIdent();
				body.push(this.parseFunctionDecl(name));
			} else {
				body.push(this.parseStmt());
			}
			this.skipWS();
		}
		if (!exportName) throw new Error("UI4A TSX 需要导出默认组件（export default function ...）");
		return { body, exportName };
	}

	private parseFunctionDecl(name: string): Stmt {
		this.skipWS();
		const params = this.parseParamList();
		this.skipWS();
		// 跳过可选返回类型 `: JSX.Element`
		if (this.peek() === ":") {
			this.i++;
			this.skipTypeAnnotation();
		}
		this.skipWS();
		const stmts = this.parseBlockStmts();
		return { kind: "var", name, init: { kind: "arrow", params, body: stmts } };
	}

	private parseParamList(): string[] {
		this.expectChar("(");
		const params: string[] = [];
		this.skipWS();
		while (this.i < this.n && this.peek() !== ")") {
			const name = this.readIdent();
			if (!name) throw new Error(`函数参数语法错误（位置 ${this.i}）`);
			params.push(name);
			this.skipWS();
			if (this.peek() === "?") {
				this.i++;
				this.skipWS();
			}
			if (this.peek() === ":") {
				this.i++;
				this.skipTypeAnnotation();
			}
			this.skipWS();
			if (this.peek() === ",") {
				this.i++;
				this.skipWS();
			}
		}
		this.expectChar(")");
		return params;
	}

	private skipTypeAnnotation() {
		let depth = 0;
		while (this.i < this.n) {
			const ch = this.peek();
			if (ch === "<" || ch === "(" || ch === "[") depth++;
			else if (ch === ">" || ch === ")" || ch === "]") {
				if (depth === 0) break;
				depth--;
			} else if (depth === 0 && (ch === "," || ch === "=" || ch === "{" || ch === ";" || ch === "\n")) {
				break;
			}
			this.i++;
		}
	}

	private parseBlockStmts(): Stmt[] {
		this.expectChar("{");
		const stmts: Stmt[] = [];
		this.skipWS();
		while (this.i < this.n && this.peek() !== "}") {
			stmts.push(this.parseStmt());
			this.skipWS();
		}
		this.expectChar("}");
		return stmts;
	}

	private parseStmt(): Stmt {
		this.skipWS();
		if (this.peek() === "{") return { kind: "block", body: this.parseBlockStmts() };
		if (this.matchKeyword("const") || this.matchKeyword("let")) {
			this.skipWS();
			const name = this.readIdent();
			if (!name) throw new Error(`变量名无效（位置 ${this.i}）`);
			this.skipWS();
			if (this.peek() === ":") {
				this.i++;
				this.skipTypeAnnotation();
				this.skipWS();
			}
			this.expectChar("=");
			const init = this.parseExpr();
			this.matchChar(";");
			return { kind: "var", name, init };
		}
		if (this.matchKeyword("return")) {
			this.skipWS();
			if (this.peek() === ";" || this.peek() === "}") {
				this.matchChar(";");
				return { kind: "return", arg: null };
			}
			const arg = this.parseExpr();
			this.matchChar(";");
			return { kind: "return", arg };
		}
		if (this.matchKeyword("if")) {
			this.skipWS();
			this.expectChar("(");
			const test = this.parseExpr();
			this.expectChar(")");
			const consequent = this.parseStmt();
			this.skipWS();
			let alternate: Stmt | null = null;
			if (this.matchKeyword("else")) alternate = this.parseStmt();
			return { kind: "if", test, consequent, alternate };
		}
		const expr = this.parseExpr();
		this.matchChar(";");
		return { kind: "expr", expr };
	}

	private parseExpr(): Expr {
		return this.parseAssignOrArrow();
	}

	private parseAssignOrArrow(): Expr {
		this.skipWS();
		// 尝试解析箭头函数 `(a, b) => ...` 或 `x => ...`
		const saved = this.i;
		const arrow = this.tryParseArrow();
		if (arrow) return arrow;
		this.i = saved;

		const left = this.parseConditional();
		this.skipWS();
		if (this.peek() === "=" && this.src[this.i + 1] !== "=") {
			if (left.kind !== "id") throw new Error("仅支持给局部变量赋值");
			this.i++;
			const value = this.parseAssignOrArrow();
			return { kind: "assign", name: left.name, value };
		}
		return left;
	}

	private tryParseArrow(): Expr | null {
		const start = this.i;
		let params: string[] = [];
		if (this.peek() === "(") {
			try {
				params = this.parseParamList();
			} catch {
				this.i = start;
				return null;
			}
		} else if (/[A-Za-z_$]/.test(this.peek())) {
			const name = this.readIdent();
			if (!name || name === "true" || name === "false" || name === "null" || name === "return") {
				this.i = start;
				return null;
			}
			params = [name];
		} else {
			return null;
		}
		this.skipWS();
		if (this.src.slice(this.i, this.i + 2) !== "=>") {
			this.i = start;
			return null;
		}
		this.i += 2;
		this.skipWS();
		if (this.peek() === "{") {
			return { kind: "arrow", params, body: this.parseBlockStmts() };
		}
		return { kind: "arrow", params, body: this.parseAssignOrArrow() };
	}

	private parseConditional(): Expr {
		const test = this.parseNullish();
		this.skipWS();
		if (this.peek() === "?" && this.src[this.i + 1] !== "?") {
			this.i++;
			const consequent = this.parseAssignOrArrow();
			this.expectChar(":");
			const alternate = this.parseAssignOrArrow();
			return { kind: "cond", test, consequent, alternate };
		}
		return test;
	}

	private parseNullish(): Expr {
		let left = this.parseOr();
		while (true) {
			this.skipWS();
			if (this.src.slice(this.i, this.i + 2) === "??") {
				this.i += 2;
				left = { kind: "binary", op: "??", left, right: this.parseOr() };
			} else break;
		}
		return left;
	}

	private parseOr(): Expr {
		let left = this.parseAnd();
		while (true) {
			this.skipWS();
			if (this.src.slice(this.i, this.i + 2) === "||") {
				this.i += 2;
				left = { kind: "binary", op: "||", left, right: this.parseAnd() };
			} else break;
		}
		return left;
	}

	private parseAnd(): Expr {
		let left = this.parseEquality();
		while (true) {
			this.skipWS();
			if (this.src.slice(this.i, this.i + 2) === "&&") {
				this.i += 2;
				left = { kind: "binary", op: "&&", left, right: this.parseEquality() };
			} else break;
		}
		return left;
	}

	private parseEquality(): Expr {
		let left = this.parseComparison();
		while (true) {
			this.skipWS();
			const s3 = this.src.slice(this.i, this.i + 3);
			const s2 = this.src.slice(this.i, this.i + 2);
			if (s3 === "===" || s3 === "!==") {
				this.i += 3;
				left = { kind: "binary", op: s3, left, right: this.parseComparison() };
			} else if (s2 === "==" || s2 === "!=") {
				this.i += 2;
				left = { kind: "binary", op: s2, left, right: this.parseComparison() };
			} else break;
		}
		return left;
	}

	private parseComparison(): Expr {
		let left = this.parseAdditive();
		while (true) {
			this.skipWS();
			const s2 = this.src.slice(this.i, this.i + 2);
			const ch = this.peek();
			if (s2 === "<=" || s2 === ">=") {
				this.i += 2;
				left = { kind: "binary", op: s2, left, right: this.parseAdditive() };
			} else if ((ch === "<" || ch === ">") && this.src[this.i + 1] !== "=") {
				this.i++;
				left = { kind: "binary", op: ch, left, right: this.parseAdditive() };
			} else break;
		}
		return left;
	}

	private parseAdditive(): Expr {
		let left = this.parseMultiplicative();
		while (true) {
			this.skipWS();
			const ch = this.peek();
			if (ch === "+" || ch === "-") {
				this.i++;
				left = { kind: "binary", op: ch, left, right: this.parseMultiplicative() };
			} else break;
		}
		return left;
	}

	private parseMultiplicative(): Expr {
		let left = this.parseUnary();
		while (true) {
			this.skipWS();
			const ch = this.peek();
			if (ch === "*" || ch === "/" || ch === "%") {
				this.i++;
				left = { kind: "binary", op: ch, left, right: this.parseUnary() };
			} else break;
		}
		return left;
	}

	private parseUnary(): Expr {
		this.skipWS();
		const ch = this.peek();
		if (ch === "!" || ch === "-" || ch === "+") {
			this.i++;
			return { kind: "unary", op: ch, arg: this.parseUnary() };
		}
		return this.parsePostfix();
	}

	private parsePostfix(): Expr {
		let expr = this.parsePrimary();
		while (true) {
			this.skipWS();
			const ch = this.peek();
			if (ch === ".") {
				this.i++;
				const prop = this.readIdent();
				if (!prop) throw new Error(`属性名无效（位置 ${this.i}）`);
				expr = { kind: "member", obj: expr, prop, computed: false };
			} else if (ch === "[") {
				this.i++;
				const prop = this.parseExpr();
				this.expectChar("]");
				expr = { kind: "member", obj: expr, prop, computed: true };
			} else if (ch === "(") {
				this.i++;
				const args: Expr[] = [];
				this.skipWS();
				while (this.i < this.n && this.peek() !== ")") {
					args.push(this.parseExpr());
					this.skipWS();
					if (this.peek() === ",") {
						this.i++;
						this.skipWS();
					}
				}
				this.expectChar(")");
				expr = { kind: "call", callee: expr, args };
			} else break;
		}
		return expr;
	}

	private parsePrimary(): Expr {
		this.skipWS();
		const ch = this.peek();
		if (ch === "<") return this.parseJSX();
		if (ch === "(") {
			this.i++;
			const expr = this.parseExpr();
			this.expectChar(")");
			return expr;
		}
		if (ch === "[") {
			this.i++;
			const items: Expr[] = [];
			this.skipWS();
			while (this.i < this.n && this.peek() !== "]") {
				items.push(this.parseExpr());
				this.skipWS();
				if (this.peek() === ",") {
					this.i++;
					this.skipWS();
				}
			}
			this.expectChar("]");
			return { kind: "array", items };
		}
		if (ch === "{") {
			this.i++;
			const entries: Array<{ key: string; value: Expr }> = [];
			this.skipWS();
			while (this.i < this.n && this.peek() !== "}") {
				let key: string;
				if (this.peek() === '"' || this.peek() === "'") {
					key = this.readString();
				} else {
					key = this.readIdent();
				}
				if (!key) throw new Error(`对象键名无效（位置 ${this.i}）`);
				this.skipWS();
				if (this.peek() === ":") {
					this.i++;
					const value = this.parseExpr();
					entries.push({ key, value });
				} else {
					entries.push({ key, value: { kind: "id", name: key } });
				}
				this.skipWS();
				if (this.peek() === ",") {
					this.i++;
					this.skipWS();
				}
			}
			this.expectChar("}");
			return { kind: "object", entries };
		}
		if (ch === '"' || ch === "'") return { kind: "lit", value: this.readString() };
		if (ch === "`") return this.parseTemplate();
		if (/[0-9]/.test(ch)) return { kind: "lit", value: this.readNumber() };
		const id = this.readIdent();
		if (id === "true") return { kind: "lit", value: true };
		if (id === "false") return { kind: "lit", value: false };
		if (id === "null") return { kind: "lit", value: null };
		if (id) return { kind: "id", name: id };
		throw new Error(`无法解析表达式（位置 ${this.i}：${this.src.slice(this.i, this.i + 16)}）`);
	}

	private parseTemplate(): Expr {
		this.i++; // skip `
		let acc: Expr = { kind: "lit", value: "" };
		let chunk = "";
		while (this.i < this.n && this.peek() !== "`") {
			if (this.src[this.i] === "\\" && this.i + 1 < this.n) {
				chunk += this.src[this.i + 1];
				this.i += 2;
				continue;
			}
			if (this.src.slice(this.i, this.i + 2) === "${") {
				if (chunk) {
					acc = { kind: "binary", op: "+", left: acc, right: { kind: "lit", value: chunk } };
					chunk = "";
				}
				this.i += 2;
				const expr = this.parseExpr();
				this.expectChar("}");
				acc = { kind: "binary", op: "+", left: acc, right: expr };
				continue;
			}
			chunk += this.src[this.i++];
		}
		this.expectChar("`");
		if (chunk) acc = { kind: "binary", op: "+", left: acc, right: { kind: "lit", value: chunk } };
		return acc;
	}

	private parseJSX(): Expr {
		this.expectChar("<");
		if (this.peek() === ">") {
			this.i++;
			const children = this.parseJSXChildren("");
			return { kind: "jsx", tag: null, props: [], children };
		}
		const tag = this.readJSXTagName();
		if (!tag) throw new Error("JSX 标签名无效");
		const props: Array<{ name: string; value: Expr }> = [];
		while (this.i < this.n) {
			this.skipWS();
			if (this.src.slice(this.i, this.i + 2) === "/>") {
				this.i += 2;
				return { kind: "jsx", tag, props, children: [] };
			}
			if (this.peek() === ">") {
				this.i++;
				break;
			}
			const attr = this.readJSXAttrName();
			if (!attr) throw new Error(`JSX 属性语法错误（位置 ${this.i}）`);
			this.skipWS();
			if (this.peek() !== "=") {
				props.push({ name: attr, value: { kind: "lit", value: true } });
				continue;
			}
			this.i++;
			this.skipWS();
			if (this.peek() === '"' || this.peek() === "'") {
				props.push({ name: attr, value: { kind: "lit", value: this.readString() } });
			} else if (this.peek() === "{") {
				this.i++;
				const val = this.parseExpr();
				this.expectChar("}");
				props.push({ name: attr, value: val });
			} else {
				throw new Error(`JSX 属性 ${attr} 值无效`);
			}
		}
		const children = this.parseJSXChildren(tag);
		return { kind: "jsx", tag, props, children };
	}

	private parseJSXChildren(expectedTag: string): Expr[] {
		const children: Expr[] = [];
		while (this.i < this.n) {
			if (this.src.slice(this.i, this.i + 2) === "</") {
				this.i += 2;
				const closeTag = this.readJSXTagName();
				this.skipWS();
				this.expectChar(">");
				if (expectedTag && closeTag && closeTag !== expectedTag) {
					throw new Error(`JSX 标签不匹配：期望 </${expectedTag}>，实际 </${closeTag}>`);
				}
				return children;
			}
			if (this.peek() === "<") {
				children.push(this.parseJSX());
				continue;
			}
			if (this.peek() === "{") {
				this.i++;
				this.skipWS();
				if (this.peek() !== "}") {
					children.push(this.parseExpr());
				}
				this.expectChar("}");
				continue;
			}
			const start = this.i;
			while (this.i < this.n && this.peek() !== "<" && this.peek() !== "{") this.i++;
			const text = this.src.slice(start, this.i).replace(/\s+/g, " ").trim();
			if (text) children.push({ kind: "lit", value: text });
		}
		throw new Error(`JSX 标签 <${expectedTag}> 未闭合`);
	}

	private peek(): string {
		return this.src[this.i] ?? "";
	}

	private skipWS() {
		while (this.i < this.n) {
			const ch = this.src[this.i]!;
			if (/\s/.test(ch)) {
				this.i++;
				continue;
			}
			if (ch === "/" && this.src[this.i + 1] === "/") {
				while (this.i < this.n && this.src[this.i] !== "\n") this.i++;
				continue;
			}
			if (ch === "/" && this.src[this.i + 1] === "*") {
				this.i += 2;
				while (this.i < this.n && !(this.src[this.i] === "*" && this.src[this.i + 1] === "/")) this.i++;
				this.i += 2;
				continue;
			}
			break;
		}
	}

	private matchChar(ch: string): boolean {
		this.skipWS();
		if (this.peek() === ch) {
			this.i++;
			return true;
		}
		return false;
	}

	private expectChar(ch: string) {
		this.skipWS();
		if (this.peek() !== ch) {
			throw new Error(`期望字符 '${ch}'（位置 ${this.i}，实际 '${this.peek() || "EOF"}'）`);
		}
		this.i++;
	}

	private matchKeyword(kw: string): boolean {
		this.skipWS();
		if (!this.src.startsWith(kw, this.i)) return false;
		const next = this.src[this.i + kw.length] ?? "";
		if (/[A-Za-z0-9_$]/.test(next)) return false;
		this.i += kw.length;
		return true;
	}

	private readIdent(): string {
		this.skipWS();
		const start = this.i;
		if (this.i < this.n && /[A-Za-z_$]/.test(this.src[this.i]!)) {
			this.i++;
			while (this.i < this.n && /[A-Za-z0-9_$]/.test(this.src[this.i]!)) this.i++;
		}
		return this.src.slice(start, this.i);
	}

	private readJSXTagName(): string {
		const start = this.i;
		while (this.i < this.n && /[A-Za-z0-9_$.]/.test(this.src[this.i]!)) this.i++;
		return this.src.slice(start, this.i);
	}

	private readJSXAttrName(): string {
		const start = this.i;
		while (this.i < this.n && /[A-Za-z0-9_$-]/.test(this.src[this.i]!)) this.i++;
		return this.src.slice(start, this.i);
	}

	private readString(): string {
		const quote = this.src[this.i++]!;
		let out = "";
		while (this.i < this.n && this.src[this.i] !== quote) {
			if (this.src[this.i] === "\\" && this.i + 1 < this.n) {
				const esc = this.src[this.i + 1]!;
				out += esc === "n" ? "\n" : esc === "t" ? "\t" : esc;
				this.i += 2;
				continue;
			}
			out += this.src[this.i++];
		}
		this.expectChar(quote);
		return out;
	}

	private readNumber(): number {
		const start = this.i;
		while (this.i < this.n && /[0-9.]/.test(this.src[this.i]!)) this.i++;
		return Number(this.src.slice(start, this.i));
	}
}

// ---------------------------------------------------------------------------
// AST 求值器
// ---------------------------------------------------------------------------

interface ReturnSignal {
	readonly __return: true;
	readonly value: unknown;
}

function isReturn(v: unknown): v is ReturnSignal {
	return typeof v === "object" && v !== null && "__return" in (v as Record<string, unknown>);
}

function hasCallExpr(expr: Expr): boolean {
	switch (expr.kind) {
		case "call":
			return true;
		case "member":
			return hasCallExpr(expr.obj) || (expr.computed && hasCallExpr(expr.prop));
		case "unary":
			return hasCallExpr(expr.arg);
		case "binary":
			return hasCallExpr(expr.left) || hasCallExpr(expr.right);
		case "cond":
			return hasCallExpr(expr.test) || hasCallExpr(expr.consequent) || hasCallExpr(expr.alternate);
		case "array":
			return expr.items.some(hasCallExpr);
		case "object":
			return expr.entries.some((e) => hasCallExpr(e.value));
		default:
			return false;
	}
}

function evalStmts(stmts: Stmt[], envs: Env[], ctx: EvalCtx): unknown {
	for (const stmt of stmts) {
		const res = evalStmt(stmt, envs, ctx);
		if (isReturn(res)) return res;
	}
	return undefined;
}

function evalStmt(stmt: Stmt, envs: Env[], ctx: EvalCtx): unknown {
	tick(ctx);
	switch (stmt.kind) {
		case "var": {
			const val = evalExpr(stmt.init, envs, ctx);
			envs[envs.length - 1]!.set(stmt.name, val);
			return undefined;
		}
		case "return":
			return { __return: true, value: stmt.arg ? evalExpr(stmt.arg, envs, ctx) : undefined } satisfies ReturnSignal;
		case "if":
			if (evalExpr(stmt.test, envs, ctx)) return evalStmt(stmt.consequent, envs, ctx);
			if (stmt.alternate) return evalStmt(stmt.alternate, envs, ctx);
			return undefined;
		case "block": {
			const childEnv: Env = new Map();
			return evalStmts(stmt.body, [...envs, childEnv], ctx);
		}
		case "expr":
			evalExpr(stmt.expr, envs, ctx);
			return undefined;
	}
}

function evalExpr(expr: Expr, envs: Env[], ctx: EvalCtx): unknown {
	tick(ctx);
	switch (expr.kind) {
		case "lit":
			return expr.value;
		case "id":
			return lookup(envs, expr.name);
		case "array":
			return expr.items.map((item) => evalExpr(item, envs, ctx));
		case "object": {
			const obj: Record<string, unknown> = Object.create(null);
			for (const entry of expr.entries) {
				if (FORBIDDEN_KEYS.has(entry.key)) throw new Error(`禁止使用受限对象键 "${entry.key}"`);
				obj[entry.key] = evalExpr(entry.value, envs, ctx);
			}
			return obj;
		}
		case "member": {
			const obj = evalExpr(expr.obj, envs, ctx) as Record<string, unknown> | null | undefined;
			if (obj === null || obj === undefined) return undefined;
			const key = expr.computed ? String(evalExpr(expr.prop, envs, ctx)) : expr.prop;
			if (FORBIDDEN_KEYS.has(key)) throw new Error(`禁止访问受限属性 "${key}"`);
			const val = obj[key];
			return typeof val === "function" ? val.bind(obj) : val;
		}
		case "call": {
			const callee = evalExpr(expr.callee, envs, ctx);
			if (typeof callee !== "function") throw new Error("目标不是可调用函数");
			const args = expr.args.map((a) => evalExpr(a, envs, ctx));
			return callee(...args);
		}
		case "unary": {
			const v = evalExpr(expr.arg, envs, ctx);
			if (expr.op === "!") return !v;
			if (expr.op === "-") return -Number(v);
			if (expr.op === "+") return +Number(v);
			return v;
		}
		case "binary": {
			if (expr.op === "&&") return evalExpr(expr.left, envs, ctx) && evalExpr(expr.right, envs, ctx);
			if (expr.op === "||") return evalExpr(expr.left, envs, ctx) || evalExpr(expr.right, envs, ctx);
			if (expr.op === "??") {
				const l = evalExpr(expr.left, envs, ctx);
				return l !== null && l !== undefined ? l : evalExpr(expr.right, envs, ctx);
			}
			const l = evalExpr(expr.left, envs, ctx) as number & string;
			const r = evalExpr(expr.right, envs, ctx) as number & string;
			switch (expr.op) {
				case "+": return l + r;
				case "-": return Number(l) - Number(r);
				case "*": return Number(l) * Number(r);
				case "/": return Number(l) / Number(r);
				case "%": return Number(l) % Number(r);
				case "===": return l === r;
				case "!==": return l !== r;
				case "==": return l == r;
				case "!=": return l != r;
				case "<": return l < r;
				case "<=": return l <= r;
				case ">": return l > r;
				case ">=": return l >= r;
				default: return undefined;
			}
		}
		case "cond":
			return evalExpr(expr.test, envs, ctx)
				? evalExpr(expr.consequent, envs, ctx)
				: evalExpr(expr.alternate, envs, ctx);
		case "assign":
			return assign(envs, expr.name, evalExpr(expr.value, envs, ctx));
		case "arrow": {
			const captured = [...envs];
			return (...args: unknown[]) => {
				const local: Env = new Map();
				expr.params.forEach((p, idx) => local.set(p, args[idx]));
				const callCtx: EvalCtx = { h: ctx.h, frag: ctx.frag, steps: 0 };
				if (Array.isArray(expr.body)) {
					const res = evalStmts(expr.body, [...captured, local], callCtx);
					return isReturn(res) ? res.value : undefined;
				}
				return evalExpr(expr.body, [...captured, local], callCtx);
			};
		}
		case "jsx": {
			const tagVal = expr.tag === null ? ctx.frag : lookup(envs, expr.tag);
			const propsObj: Record<string, unknown> | null = expr.props.length > 0 ? Object.create(null) : null;
			if (propsObj) {
				for (const p of expr.props) {
					const isHandler = /^on[A-Z]/.test(p.name) || p.name === "key" || p.name === "style";
					if (!isHandler && p.value.kind !== "arrow" && hasCallExpr(p.value)) {
						const captured = [...envs];
						const propExpr = p.value;
						propsObj[p.name] = () => evalExpr(propExpr, captured, { h: ctx.h, frag: ctx.frag, steps: 0 });
					} else {
						propsObj[p.name] = evalExpr(p.value, envs, ctx);
					}
				}
			}
			const children = expr.children.map((ch) => {
				if (ch.kind !== "jsx" && ch.kind !== "arrow" && hasCallExpr(ch)) {
					const captured = [...envs];
					return () => evalExpr(ch, captured, { h: ctx.h, frag: ctx.frag, steps: 0 });
				}
				return evalExpr(ch, envs, ctx);
			});
			return ctx.h(tagVal, propsObj, ...children);
		}
	}
}

/** 在纯 AST 沙箱中执行剥离 import 后的 UI4A-NSH TSX 源码，返回默认导出的组件函数。 */
export function runUI4AProgram(
	strippedTsx: string,
	scope: Record<string, unknown>,
	h: HFn,
	frag: unknown,
): () => unknown {
	const parser = new Parser(strippedTsx);
	const { body, exportName } = parser.parseProgram();
	const rootEnv: Env = new Map(Object.entries(scope));
	const ctx: EvalCtx = { h, frag, steps: 0 };
	evalStmts(body, [rootEnv], ctx);
	const exported = rootEnv.get(exportName);
	if (typeof exported !== "function") {
		throw new Error("UI4A 默认导出必须是组件函数");
	}
	return exported as () => unknown;
}

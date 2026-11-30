// VaultCard —— 纯白拟物内容槽与操作原语卡（融合 SnippetCard / GitDiffCard / PasswordCard / QrCard / CIDR / 快捷键）：
// 统一 Pally 纯白卡片外壳 + 顶栏标题与胶囊 + 中央极浅冷灰内陷内容槽（Well）+ 底部规则胶囊与操作按钮。
// 支持条目点选复制与键盘漫游，零突兀大黑块或花哨背景。

import { Canvas, Clipboard, Scroll, Text, View, colorScheme, signal, type CanvasRenderingContext2D } from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import { encodeQr, type QrMatrix } from "./qr-encode";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	widgetWellStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface VaultDiffLine {
	text: string;
	kind?: "add" | "del" | "ctx";
}

export interface VaultKVEntry {
	key: string;
	value: string;
	accent?: string;
	/** 可选：左侧小色点（兼容色值/状态类键值对）。 */
	dot?: string;
}

export interface VaultCardProps {
	title: string;
	/** 右上角语言/长度/类型胶囊（如 TS、diff、16 位、CIDR）。 */
	badge?: string;
	/** 胶囊强调色（默认 Pally accent 蓝）。 */
	accent?: string;
	/** 内容形态：code（代码）/ diff（增删对比）/ secret（密码与密钥）/ kv（键值参数）/ qr（二维码）。 */
	variant?: "code" | "diff" | "secret" | "kv" | "qr";
	/** code / secret / qr 对应的核心文本内容。 */
	content?: string;
	/** secret / qr 槽顶部的极简副说明（如「本机离线生成 · 不出本机」）。 */
	caption?: string;
	/** diff 形态的行数组。 */
	lines?: VaultDiffLine[];
	/** kv 形态的键值对数组。 */
	entries?: VaultKVEntry[];
	/** 可选规则/标签胶囊（如密码字符集「大写 / 小写 / 数字」）。 */
	chips?: string[];
	/** 主复制按钮文案（缺省「复制」）。 */
	copyLabel?: string;
	/** 可选次要操作按钮（如密码「换一个」）。 */
	secondaryLabel?: string;
	onSecondaryPress?: () => void;
	/** 底部脚注备注。 */
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

/** 极简确定性词法分词：在纯白浅灰代码槽里提供克制的语法色，不引任何第三方高亮库。 */
interface CodeToken {
	text: string;
	kind: "kw" | "str" | "num" | "cmt" | "plain";
}

const KW_RE = /^(?:const|let|var|function|return|export|import|from|type|interface|if|else|for|while|async|await|fn|pub|struct|impl|enum|match|def|class|true|false|null|undefined)$/;

function tokenizeLine(line: string): CodeToken[] {
	const trimmed = line.trimStart();
	if (trimmed.startsWith("//") || trimmed.startsWith("#")) {
		return [{ text: line, kind: "cmt" }];
	}
	const out: CodeToken[] = [];
	const re = /(["'`])(?:\\.|(?!\1).)*\1|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[^\s"'`A-Za-z0-9_]+|\s+/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(line)) !== null) {
		const text = m[0];
		if (text[0] === '"' || text[0] === "'" || text[0] === "`") {
			out.push({ text, kind: "str" });
		} else if (/^\d/.test(text)) {
			out.push({ text, kind: "num" });
		} else if (KW_RE.test(text)) {
			out.push({ text, kind: "kw" });
		} else {
			out.push({ text, kind: "plain" });
		}
	}
	return out.length > 0 ? out : [{ text: " ", kind: "plain" }];
}

function tokenColor(kind: CodeToken["kind"], dark: boolean): string {
	switch (kind) {
		case "kw":
			return dark ? "#818CF8" : "#4338CA";
		case "str":
			return dark ? "#34D399" : "#047857";
		case "num":
			return dark ? "#FBBF24" : "#B45309";
		case "cmt":
			return dark ? "#71717A" : "#9CA3AF";
		default:
			return dark ? "#E4E4E7" : "#1F2937";
	}
}

function drawQr(cx: CanvasRenderingContext2D, w: number, h: number, matrix: QrMatrix, fg: string) {
	cx.clearRect(0, 0, w, h);
	const side = Math.min(w, h);
	const quiet = 2;
	const cell = side / (matrix.size + quiet * 2);
	const ox = (w - side) / 2 + quiet * cell;
	const oy = (h - side) / 2 + quiet * cell;
	cx.fillStyle = fg;
	for (let r = 0; r < matrix.size; r++) {
		const row = matrix.modules[r]!;
		for (let c = 0; c < matrix.size; c++) {
			if (row[c]) {
				cx.fillRect(ox + c * cell, oy + r * cell, Math.ceil(cell), Math.ceil(cell));
			}
		}
	}
}

export function VaultCard(props: VaultCardProps) {
	const medium = isMediumWidget(props.size);
	const variant = props.variant ?? "code";
	const accent = props.accent ?? (variant === "secret" ? "#16A34A" : "#2563EB");
	const dark = () => colorScheme() === "dark";
	const tintAlpha = () => (dark() ? 0.2 : 0.1);

	const copied = signal(false);
	const copiedKey = signal<string | null>(null);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;

	const copyText = (text: string, key?: string) => {
		if (!text) return;
		void Clipboard.writeText(text).then(() => {
			if (key) copiedKey.set(key);
			else copied.set(true);
			if (resetTimer) clearTimeout(resetTimer);
			resetTimer = setTimeout(() => {
				copied.set(false);
				copiedKey.set(null);
			}, 1500);
		});
	};

	const copyPayload = () => {
		if (props.content) return props.content;
		if (props.lines?.length) {
			return props.lines.map((l) => `${l.kind === "add" ? "+" : l.kind === "del" ? "-" : " "} ${l.text}`).join("\n");
		}
		if (props.entries?.length) {
			return props.entries.map((e) => `${e.key}: ${e.value}`).join("\n");
		}
		return "";
	};

	const kvSelectedIdx = signal<number | null>(null);
	const moveKv = (delta: number) => {
		const n = props.entries?.length ?? 0;
		if (n === 0) return;
		const cur = kvSelectedIdx();
		if (cur === null) {
			kvSelectedIdx.set(delta > 0 ? 0 : n - 1);
			return;
		}
		kvSelectedIdx.set(((cur + delta) % n + n) % n);
	};

	const codeLines = () => (props.content ?? "").split("\n");
	const qrMatrix = (): QrMatrix | null => {
		if (variant !== "qr" || !props.content) return null;
		try {
			return encodeQr(props.content);
		} catch {
			return null;
		}
	};

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
				<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1, flexShrink: 1 }}>
					{props.title}
				</Text>
				<If when={!!props.badge}>
					<View
						style={{
							paddingHorizontal: 7,
							paddingVertical: 2,
							borderRadius: 999,
							backgroundColor: widgetAlpha(accent, tintAlpha()),
							flexShrink: 0,
						}}
					>
						<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: accent }}>
							{props.badge}
						</Text>
					</View>
				</If>
			</View>

			<If when={variant !== "secret"}>
				<Button
					onPress={() => copyText(copyPayload())}
					accessibilityLabel={copied() ? "已复制" : (props.copyLabel ?? "复制")}
					style={{
						height: 26,
						paddingHorizontal: 10,
						borderRadius: 999,
						flexDirection: "row",
						alignItems: "center",
						gap: 4,
						backgroundColor: copied() ? T.successSoft : T.hoverTint,
						flexShrink: 0,
						cursor: "pointer",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={{ backgroundColor: copied() ? T.successSoft : T.defaultBg }}
					activeStyle={{ transform: [{ scale: 0.96 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<Icons name={copied() ? "check" : "copy"} size={11.5} color={copied() ? T.successSoftFg : T.foreground} />
					<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: copied() ? T.successSoftFg : T.foreground }}>
						{copied() ? "已复制" : (props.copyLabel ?? "复制")}
					</Text>
				</Button>
			</If>
		</View>
	);

	const chipsRow = (
		<If when={!!props.chips && props.chips.length > 0}>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
				{(props.chips ?? []).map((chip) => (
					<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.hoverTint }}>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{chip}</Text>
					</View>
				))}
			</View>
		</If>
	);

	const secretActions = (
		<View style={{ flexDirection: "row", gap: 8 }}>
			<Button
				onPress={() => copyText(copyPayload())}
				accessibilityLabel={props.copyLabel ?? "复制"}
				style={{
					flex: 1,
					minWidth: 0,
					height: 36,
					borderRadius: 999,
					paddingHorizontal: 14,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					backgroundColor: copied() ? "#16A34A" : T.accent,
					cursor: "pointer",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: copied() ? "#16A34A" : T.accentHover }}
				activeStyle={{ transform: [{ scale: 0.98 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<Icons name={copied() ? "check" : "copy"} size={13.5} color="#FFFFFF" />
				<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: "#FFFFFF" }}>
					{copied() ? "已复制" : (props.copyLabel ?? "复制内容")}
				</Text>
			</Button>
			<If when={!!props.onSecondaryPress}>
				<Button
					onPress={props.onSecondaryPress}
					accessibilityLabel={props.secondaryLabel ?? "换一个"}
					style={{
						flexShrink: 0,
						height: 36,
						borderRadius: 999,
						paddingHorizontal: 14,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 5,
						backgroundColor: T.hoverTint,
						cursor: "pointer",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={{ backgroundColor: T.defaultBg }}
					activeStyle={{ transform: [{ scale: 0.98 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<Icons name="rotate-ccw" size={13} color={T.foreground} />
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: T.foreground }}>
						{props.secondaryLabel ?? "换一个"}
					</Text>
				</Button>
			</If>
		</View>
	);

	const stageWell = (
		<View
			style={{
				flex: 1,
				minHeight: 0,
				...widgetWellStyle(14),
				padding: variant === "qr" ? 12 : 12,
				justifyContent: variant === "secret" || variant === "qr" ? "center" : "flex-start",
				alignItems: variant === "qr" ? "center" : "stretch",
				overflow: "hidden",
			}}
		>
			{variant === "secret" ? (
				<View style={{ gap: 6 }}>
					<If when={!!props.caption}>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{props.caption}</Text>
					</If>
					<Text
						style={{
							...WIDGET_NUM,
							fontFamily: "monospace",
							fontSize: medium ? 20 : 17,
							lineHeight: medium ? 28 : 24,
							fontWeight: "600",
							letterSpacing: 0.4,
							color: T.foreground,
							numberOfLines: 2,
						}}
					>
						{props.content ?? ""}
					</Text>
				</View>
			) : variant === "qr" ? (
				<View style={{ alignItems: "center", gap: 8 }}>
					{(() => {
						const m = qrMatrix();
						const qrDim = medium ? 168 : 156;
						return m ? (
							<View
								style={{
									padding: 10,
									borderRadius: 16,
									backgroundColor: "#FFFFFF",
									boxShadow: "0 2px 10px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.04)",
								}}
							>
								<Canvas
									style={{ width: qrDim, height: qrDim }}
									draw={(cx) => drawQr(cx, qrDim, qrDim, m, "#18181B")}
								/>
							</View>
						) : (
							<Text style={{ fontSize: 12, color: T.muted }}>内容过长，无法生成二维码</Text>
						);
					})()}
					<If when={!!props.caption}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
							{props.caption}
						</Text>
					</If>
				</View>
			) : (
				<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: variant === "kv" ? 6 : 3 }}>
					{variant === "diff" ? (
						(props.lines ?? []).map((line, i) => {
							const isAdd = line.kind === "add";
							const isDel = line.kind === "del";
							const bg = isAdd
								? widgetAlpha("#10B981", dark() ? 0.18 : 0.1)
								: isDel
									? widgetAlpha("#EF4444", dark() ? 0.18 : 0.09)
									: "transparent";
							const fg = isAdd
								? (dark() ? "#34D399" : "#047857")
								: isDel
									? (dark() ? "#F87171" : "#B91C1C")
									: T.foreground;
							return (
								<View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: bg }}>
									<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 11, lineHeight: 17, color: T.muted, width: 16, textAlign: "right" }}>
										{i + 1}
									</Text>
									<Text style={{ fontFamily: "monospace", fontSize: 11.5, lineHeight: 17, fontWeight: "700", color: fg, width: 10 }}>
										{isAdd ? "+" : isDel ? "-" : " "}
									</Text>
									<Text style={{ fontFamily: "monospace", fontSize: 11.5, lineHeight: 17, color: fg, flex: 1 }}>
										{line.text}
									</Text>
								</View>
							);
						})
					) : variant === "kv" ? (
						<View
							focusable
							onKeyDown={(e: any) => {
								if (e.key === "ArrowDown" || e.key === "Down") {
									moveKv(1);
									return;
								}
								if (e.key === "ArrowUp" || e.key === "Up") {
									moveKv(-1);
									return;
								}
								if (e.key === "Home" && (props.entries?.length ?? 0) > 0) {
									kvSelectedIdx.set(0);
									return;
								}
								if (e.key === "End" && (props.entries?.length ?? 0) > 0) {
									kvSelectedIdx.set((props.entries?.length ?? 1) - 1);
									return;
								}
								if (e.key === "Enter" || e.key === " ") {
									const idx = kvSelectedIdx();
									const entry = idx !== null ? props.entries?.[idx] : undefined;
									if (entry) copyText(entry.value, `${idx}:${entry.key}`);
								}
							}}
							style={{ gap: 6 }}
						>
							{(props.entries ?? []).map((entry, idx) => {
								const id = `${idx}:${entry.key}`;
								const isSel = () => kvSelectedIdx() === idx;
								return (
									<Button
										role="option"
										accessibilityLabel={`${entry.key} ${entry.value}`}
										selected={isSel()}
										onPress={() => {
											kvSelectedIdx.set(idx);
											copyText(entry.value, id);
										}}
										style={{
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "space-between",
											gap: 10,
											paddingHorizontal: 10,
											paddingVertical: 7,
											borderRadius: 10,
											backgroundColor: isSel() ? widgetAlpha(entry.accent ?? accent, tintAlpha() * 1.4) : T.surface,
											boxShadow: "0 1px 2px rgba(0,0,0,0.03), 0 0 0 1px rgba(0,0,0,0.03)",
										}}
									>
										<View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 0 }}>
											<If when={!!entry.dot}>
												<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: entry.dot, borderWidth: 0.5, borderColor: "rgba(0,0,0,0.12)" }} />
											</If>
											<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "500", color: T.muted }}>
												{entry.key}
											</Text>
										</View>
										<Text
											style={{
												...WIDGET_NUM,
												fontFamily: "monospace",
												fontSize: 12,
												lineHeight: 16,
												fontWeight: "600",
												color: copiedKey() === id ? "#16A34A" : (entry.accent ?? T.foreground),
												numberOfLines: 1,
												flexShrink: 1,
											}}
										>
											{copiedKey() === id ? "已复制 ✓" : entry.value}
										</Text>
									</Button>
								);
							})}
						</View>
					) : (
						codeLines().map((line, i) => {
							const tokens = tokenizeLine(line);
							return (
								<View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
									<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 11, lineHeight: 18, color: T.muted, opacity: 0.65, width: 18, textAlign: "right", flexShrink: 0 }}>
										{i + 1}
									</Text>
									<View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap" }}>
										{tokens.map((tok) => (
											<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 18, fontWeight: tok.kind === "kw" ? "600" : "400", color: tokenColor(tok.kind, dark()) }}>
												{tok.text}
											</Text>
										))}
									</View>
								</View>
							);
						})
					)}
				</Scroll>
			)}
		</View>
	);

	// secret / qr 在 Medium 下自动切为左右分栏（与 PasswordCard 一致），其余用通栏舞台更适合代码与 Diff 阅读
	const splitMedium = medium && (variant === "secret" || variant === "qr");

	return (
		<View
			testID={props.testID ?? "vault-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title}${props.badge ? ` ${props.badge}` : ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: splitMedium ? "row" : "column",
				gap: splitMedium ? 20 : 10,
			}}
		>
			<If
				when={splitMedium}
				else={
					<View style={{ flex: 1, minHeight: 0, gap: 10, justifyContent: "space-between" }}>
						{topBar}
						{stageWell}
						{chipsRow}
						<If when={variant === "secret"}>{secretActions}</If>
						<If when={!!props.note && variant !== "secret"}>
							<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
								{props.note}
							</Text>
						</If>
					</View>
				}
			>
				{/* Medium 左栏：标题、标签规则与说明 */}
				<View style={{ width: 220, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{chipsRow}
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? props.caption ?? "点击即可复制使用"}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：内容凹槽 + 操作按钮 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between", gap: 12 }}>
					{stageWell}
					<If when={variant === "secret"}>{secretActions}</If>
				</View>
			</If>
		</View>
	);
}

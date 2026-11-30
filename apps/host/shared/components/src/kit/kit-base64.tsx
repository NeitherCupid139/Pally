// Base64Card —— 编码转换卡：文本 ⇄ Base64，由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```base64 围栏，见 `shared/ui/src/card-directive.ts`）：
// 原文与方向（encode / decode）来自用户原话；**编码结果不进围栏**——本组件在渲染
// 时用内置编码器算出，点击中央圆钮可双向对照。

import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

export interface Base64CardProps {
	/** 标题（「这段内容的 Base64」）。 */
	title?: string;
	/** 原文（编码方向）或待解码串（解码方向）。 */
	text: string;
	/** 方向：encode 把原文编成 Base64；decode 把 Base64 解回原文。 */
	mode: "encode" | "decode";
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** UTF-8 字节序列（不含 BOM）。 */
function utf8Bytes(text: string): number[] {
	const bytes: number[] = [];
	for (const ch of text) {
		const cp = ch.codePointAt(0) ?? 0;
		if (cp < 0x80) {
			bytes.push(cp);
		} else if (cp < 0x800) {
			bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
		} else if (cp < 0x10000) {
			bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
		} else {
			bytes.push(
				0xf0 | (cp >> 18),
				0x80 | ((cp >> 12) & 0x3f),
				0x80 | ((cp >> 6) & 0x3f),
				0x80 | (cp & 0x3f),
			);
		}
	}
	return bytes;
}

/** UTF-8 字节 → 字符串（严格：非法序列返回 null）。 */
function utf8Decode(bytes: number[]): string | null {
	let out = "";
	for (let i = 0; i < bytes.length; ) {
		const b = bytes[i];
		let cp: number;
		let size: number;
		if (b < 0x80) {
			cp = b;
			size = 1;
		} else if ((b & 0xe0) === 0xc0) {
			cp = b & 0x1f;
			size = 2;
		} else if ((b & 0xf0) === 0xe0) {
			cp = b & 0x0f;
			size = 3;
		} else if ((b & 0xf8) === 0xf0) {
			cp = b & 0x07;
			size = 4;
		} else {
			return null;
		}
		if (i + size > bytes.length) return null;
		for (let k = 1; k < size; k++) {
			const cont = bytes[i + k];
			if ((cont & 0xc0) !== 0x80) return null;
			cp = (cp << 6) | (cont & 0x3f);
		}
		if (size === 2 && cp < 0x80) return null;
		if (size === 3 && cp < 0x800) return null;
		if (size === 4 && cp < 0x10000) return null;
		if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return null;
		out += String.fromCodePoint(cp);
		i += size;
	}
	return out;
}

/** 文本 → Base64（标准字母表 + `=` 补位）。 */
export function encodeBase64(text: string): string {
	const bytes = utf8Bytes(text);
	let out = "";
	for (let i = 0; i < bytes.length; i += 3) {
		const b0 = bytes[i];
		const b1 = bytes[i + 1];
		const b2 = bytes[i + 2];
		out += B64[b0 >> 2];
		out += B64[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
		out += b1 === undefined ? "=" : B64[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
		out += b2 === undefined ? "=" : B64[b2 & 0x3f];
	}
	return out;
}

/** Base64 → 文本。非法输入返回 null（解析层据此整卡拒绝）。 */
export function decodeBase64(text: string): string | null {
	const clean = text.replace(/[\s]/g, "");
	if (clean.length === 0) return "";
	if (clean.length % 4 !== 0) return null;
	const bytes: number[] = [];
	for (let i = 0; i < clean.length; i += 4) {
		const chunk = clean.slice(i, i + 4);
		const values: number[] = [];
		let padding = 0;
		for (const ch of chunk) {
			if (ch === "=") {
				padding++;
				values.push(0);
				continue;
			}
			if (padding > 0) return null;
			const idx = B64.indexOf(ch);
			if (idx < 0) return null;
			values.push(idx);
		}
		if (padding > 2) return null;
		const [c0, c1, c2, c3] = values;
		bytes.push((c0 << 2) | (c1 >> 4));
		if (padding < 2) bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2));
		if (padding < 1) bytes.push(((c2 & 0x03) << 6) | c3);
	}
	return utf8Decode(bytes);
}

/** 转换结果（纯函数，复制文本与测试共用）。 */
export interface Base64Result {
	/** 转换后的文本。 */
	value: string;
	/** 原始字节数（UTF-8）。 */
	bytes: number;
}

export function Base64Card(props: Base64CardProps) {
	const decode = props.mode === "decode";
	const value = decode ? (decodeBase64(props.text) ?? "") : encodeBase64(props.text);
	const inBytes = utf8Bytes(props.text).length;
	const outBytes = utf8Bytes(value).length;

	return (
		<SwapCard
			testID={props.testID ?? "base64-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`Base64 ${decode ? "解码" : "编码"}，结果由界面本机算出`}
			from={() => ({
				label: props.title ? `${props.title} · ${decode ? "Base64" : "原文"}` : decode ? "Base64 输入" : "原文",
				value: props.text || "（空）",
				subtitle: `${inBytes} 字节 · UTF-8`,
				mono: true,
				badge: decode
					? { code: "B64", symbol: "64", bg: "#6366F1" }
					: { code: "TXT", symbol: "Aa", bg: "#18181B" },
			})}
			to={() => ({
				label: decode ? "解出原文" : "Base64 结果",
				value: value || "（空）",
				subtitle: props.note ?? `${outBytes} 字节 · 本机离线转换`,
				mono: true,
				badge: decode
					? { code: "TXT", symbol: "Aa", bg: "#18181B" }
					: { code: "B64", symbol: "64", bg: "#6366F1" },
			})}
		/>
	);
}

// RadixCard —— 进制卡：一个整数在二 / 八 / 十 / 十六进制下的样子。
//
// 数据由调用方给（任务结果里的 ```radix 围栏，见 `shared/ui/src/card-directive.ts`）：
// 数值与原进制来自用户原话；**各进制表示与位宽不进围栏**——本组件在渲染时算，
// 模型不写「0xFF」。
//
// 口径：只收安全整数（|v| ≤ Number.MAX_SAFE_INTEGER，超出整卡拒绝）；二进制按
// 4 位分组展示，负数带符号。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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
	/** 是否是用户给的口径（原进制行加accent）。 */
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
	const digits = (base: number) => `${sign}${Math.abs(value).toString(base)}`;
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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function RadixCard(props: RadixCardProps) {
	const base = props.base ?? 10;
	const rows = radixRows(props.value, base);
	const bits = radixBitLength(props.value);
	return (
		<View
			testID={props.testID ?? "radix-card"}
			role="group"
			accessibilityLabel={`数值 ${props.value} 的二进制、八进制、十进制与十六进制表示${bits ? `，位宽 ${bits} 位` : ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 数值 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="binary" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{`${props.value}${base !== 10 ? ` (${base} 进制)` : ""}`}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>
						{bits ? `位宽 ${bits} 位` : ""}
					</Text>
				</View>
			</View>

			{/* 四行进制表示 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				{(rows ?? []).map((row) => (
					<View
						style={{
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 9,
							backgroundColor: row.origin ? T.accentSoft : T.surfaceSecondary,
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}
					>
						<Text
							style={{
								fontSize: 11,
								lineHeight: 15,
								color: row.origin ? T.accentSoftFg : T.muted,
								width: 64,
								flexShrink: 0,
							}}
						>
							{row.label}
						</Text>
						<Text
							style={{ ...NUM, fontSize: 14, lineHeight: 19, fontWeight: "600", color: row.origin ? T.accentSoftFg : T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}
						>
							{row.text}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="binary" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

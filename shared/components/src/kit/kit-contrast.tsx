// ContrastCard —— 颜色对比度卡：这对前景 / 背景色过不过 WCAG。
//
// 数据由调用方给（任务结果里的 ```contrast 围栏，见 `shared/ui/src/card-directive.ts`）：
// 两个十六进制颜色来自用户原话；**对比度与各档通过与否不进围栏**——本组件在
// 渲染时按 WCAG 2.x 相对亮度公式算，模型不写「对比度 12.6」。
//
// 口径：sRGB 通道线性化后按 0.2126R + 0.7152G + 0.0722B 求相对亮度，
// 对比度 = (亮 + 0.05) ÷ (暗 + 0.05)；正文 AA 4.5 / AAA 7，
// 大字（≥ 18.66px 粗体或 ≥ 24px）AA 3 / AAA 4.5。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ContrastCardProps {
	/** 标题（「正文配色」）。 */
	title?: string;
	/** 前景色（#RGB 或 #RRGGBB）。 */
	fg: string;
	/** 背景色（#RGB 或 #RRGGBB）。 */
	bg: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 归一成 `#RRGGBB`（大写）；格式不合法返回 null。 */
export function normalizeHex(value: string): string | null {
	if (typeof value !== "string") return null;
	const s = value.trim();
	if (!/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(s)) return null;
	const h = s.slice(1).toUpperCase();
	if (h.length === 3) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
	return `#${h}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function channelLuminance(v: number): number {
	const c = v / 255;
	return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** `#RRGGBB` → WCAG 相对亮度（0–1）；非法颜色返回 null。 */
export function relativeLuminance(hex: string): number | null {
	const h = normalizeHex(hex);
	if (h === null) return null;
	const r = channelLuminance(parseInt(h.slice(1, 3), 16));
	const g = channelLuminance(parseInt(h.slice(3, 5), 16));
	const b = channelLuminance(parseInt(h.slice(5, 7), 16));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface ContrastReport {
	/** 前景色（归一后）。 */
	fg: string;
	/** 背景色（归一后）。 */
	bg: string;
	/** 对比度（保留两位小数）。 */
	ratio: number;
	/** 正文 AA（≥ 4.5）。 */
	aaNormal: boolean;
	/** 正文 AAA（≥ 7）。 */
	aaaNormal: boolean;
	/** 大字 AA（≥ 3）。 */
	aaLarge: boolean;
	/** 大字 AAA（≥ 4.5）。 */
	aaaLarge: boolean;
	/** 整体最高档：AAA / AA / AA Large / Fail。 */
	level: "AAA" | "AA" | "AA Large" | "Fail";
}

/** 对比度推算（纯函数，复制文本与测试共用）。 */
export function contrastReport(fg: string, bg: string): ContrastReport | null {
	const f = normalizeHex(fg);
	const b = normalizeHex(bg);
	if (f === null || b === null) return null;
	const lf = relativeLuminance(f);
	const lb = relativeLuminance(b);
	if (lf === null || lb === null) return null;
	const lighter = Math.max(lf, lb);
	const darker = Math.min(lf, lb);
	const raw = (lighter + 0.05) / (darker + 0.05);
	const aaNormal = raw >= 4.5;
	const aaaNormal = raw >= 7;
	const aaLarge = raw >= 3;
	const aaaLarge = raw >= 4.5;
	const level = aaaNormal ? "AAA" : aaNormal ? "AA" : aaLarge ? "AA Large" : "Fail";
	return { fg: f, bg: b, ratio: round2(raw), aaNormal, aaaNormal, aaLarge, aaaLarge, level };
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

const CHECKS: { key: "aaNormal" | "aaaNormal" | "aaLarge" | "aaaLarge"; label: string; min: string }[] = [
	{ key: "aaNormal", label: "正文 AA", min: "≥ 4.5" },
	{ key: "aaaNormal", label: "正文 AAA", min: "≥ 7" },
	{ key: "aaLarge", label: "大字 AA", min: "≥ 3" },
	{ key: "aaaLarge", label: "大字 AAA", min: "≥ 4.5" },
];

export function ContrastCard(props: ContrastCardProps) {
	const r = contrastReport(props.fg, props.bg);
	const levelColor = r?.level === "Fail" ? T.dangerSoftFg : T.successSoftFg;
	const levelBg = r?.level === "Fail" ? T.dangerSoft : T.successSoft;
	return (
		<View
			testID={props.testID ?? "contrast-card"}
			role="group"
			accessibilityLabel={
				r
					? `对比度 ${r.ratio} 比 1，${r.level === "Fail" ? "未达到 WCAG 要求" : `达到 ${r.level}`}`
					: "颜色格式不合法"
			}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 两个色值 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="contrast" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "颜色对比度"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${r?.fg ?? props.fg} 文字 / ${r?.bg ?? props.bg} 背景`}
					</Text>
				</View>
			</View>

			{/* 主行：实色预览 + 对比度 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: r?.bg ?? "#FFFFFF",
						borderWidth: 1,
						borderColor: T.surfaceSeparator,
					}}
				>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
						<Text style={{ fontSize: 32, lineHeight: 38, fontWeight: "700", color: r?.fg ?? "#000000" }}>Aa</Text>
						<Text style={{ fontSize: 12, lineHeight: 17, color: r?.fg ?? "#000000" }}>
							这段正文用的就是这对颜色
						</Text>
					</View>
				</View>
			</View>

			<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 10 }}>
				<Text style={{ ...NUM, fontSize: 26, lineHeight: 32, fontWeight: "700", color: T.foreground }}>
					{r ? `${r.ratio.toFixed(2)}` : "—"}
					<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "500", color: T.muted }}>{" : 1"}</Text>
				</Text>
				<View style={{ flex: 1 }} />
				<View style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: levelBg }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: levelColor }}>
						{r ? (r.level === "Fail" ? "不达标" : r.level) : "—"}
					</Text>
				</View>
			</View>

			{/* 四档判定 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<Each of={CHECKS} key={(c) => c.key}>
					{(c) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
							<View
								style={{
									width: 16,
									height: 16,
									borderRadius: 8,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: r?.[c().key] ? T.successSoft : T.dangerSoft,
								}}
							>
								<Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "700", color: r?.[c().key] ? T.successSoftFg : T.dangerSoftFg }}>
									{r?.[c().key] ? "✓" : "✕"}
								</Text>
							</View>
							<Text style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 17, color: T.foreground }}>{c().label}</Text>
							<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted }}>{c().min}</Text>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="contrast" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 3 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
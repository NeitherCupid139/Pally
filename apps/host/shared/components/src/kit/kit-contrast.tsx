// ContrastCard —— 颜色对比度卡：由 GaugeCard 精密弧形仪表盘原型派生。
//
// 数据由调用方给（任务结果里的 ```contrast 围栏，见 `shared/ui/src/card-directive.ts`）：
// 前景 / 背景十六进制进围栏，WCAG 2.x 相对亮度与 AA / AAA 判定由本组件推算。

import { Text, View } from "nsgo";
import { T } from "./kit";
import { GaugeCard, type GaugeSegment } from "./kit-gauge";
import type { WidgetSizeInput } from "./kit-widget";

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

const CONTRAST_SEGMENTS: GaugeSegment[] = [
	{ weight: 2, color: "#EC4A4A", label: "不达标", range: "< 3" },
	{ weight: 1.5, color: "#F59E0B", label: "AA Large", range: "3–4.5" },
	{ weight: 2.5, color: "#22C55E", label: "AA", range: "4.5–7" },
	{ weight: 4, color: "#16A34A", label: "AAA", range: "≥ 7" },
];

export function ContrastCard(props: ContrastCardProps) {
	const r = contrastReport(props.fg, props.bg);
	const activeIndex = !r || r.level === "Fail" ? 0 : r.level === "AA Large" ? 1 : r.level === "AA" ? 2 : 3;
	// 对数压缩映射 1..21 到 0..1，让 3 / 4.5 / 7 落在直观刻度位置
	const pos = r ? Math.min(1, Math.log(r.ratio) / Math.log(21)) : 0;

	return (
		<GaugeCard
			testID={props.testID ?? "contrast-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "颜色对比度"}
			valueText={r ? r.ratio.toFixed(2) : "—"}
			unit=": 1"
			subtitle={`${r?.fg ?? props.fg} / ${r?.bg ?? props.bg}`}
			position={pos}
			segments={CONTRAST_SEGMENTS}
			activeIndex={activeIndex}
			badgeText={r ? (r.level === "Fail" ? "不达标" : r.level) : "—"}
			minLabel="1:1"
			maxLabel="21:1"
			note={props.note ?? "WCAG 2.x 相对亮度对比度"}
			accessibilityLabel={
				r
					? `对比度 ${r.ratio} 比 1，${r.level === "Fail" ? "未达到 WCAG 要求" : `达到 ${r.level}`}`
					: "颜色格式不合法"
			}
			metrics={[
				{ label: "大字 AA", value: r?.aaLarge ? "通过" : "未过", accent: r?.aaLarge ? "#16A34A" : "#EC4A4A" },
				{ label: "正文 AA", value: r?.aaNormal ? "通过" : "未过", accent: r?.aaNormal ? "#16A34A" : "#EC4A4A" },
				{ label: "正文 AAA", value: r?.aaaNormal ? "通过" : "未过", accent: r?.aaaNormal ? "#16A34A" : "#EC4A4A" },
			]}
			aside={() => (
				<View style={{ gap: 10 }}>
					{/* 实色前景/背景实时样本预览 */}
					<View
						style={{
							borderRadius: 14,
							paddingHorizontal: 16,
							paddingVertical: 14,
							backgroundColor: r?.bg ?? "#FFFFFF",
							borderWidth: 1,
							borderColor: T.surfaceSeparator,
							gap: 4,
						}}
					>
						<Text style={{ fontSize: 28, lineHeight: 34, fontWeight: "700", color: r?.fg ?? "#000000" }}>
							Aa 配色样本
						</Text>
						<Text style={{ fontSize: 12, lineHeight: 17, color: r?.fg ?? "#000000" }}>
							这段正文预览的是 {r?.fg ?? props.fg} 在 {r?.bg ?? props.bg} 上的实际可读性。
						</Text>
					</View>
				</View>
			)}
		/>
	);
}

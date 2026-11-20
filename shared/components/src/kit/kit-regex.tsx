// RegexCard —— 正则卡：pattern / 标志 / 示例进围栏（生成型内容，同代码片段先例），
// **匹配结果不进围栏**——UI 用同一正则在示例上确定性求值。
//
// 数据由调用方给（任务结果里的 ```regex 围栏，见 `shared/ui/src/card-directive.ts`）：
// 解析层已编译过 pattern（语法错整卡拒绝），组件里的 try/catch 只是兜底。
// 求值口径（regexMatches，导出给 card-text 的确定性转写共用）：
//   全局匹配（自动加 g），零宽命中跳过推进 lastIndex，防死循环；
//   命中段在卡上高亮，未命中的示例整行给「不匹配」态。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface RegexCardProps {
	/** 正则表达式（解析层保证可编译）。 */
	pattern: string;
	/** 标志字符（i / m / s / u / d 的子集；缺省无标志）。 */
	flags?: string;
	/** 测试示例 1–6 条（允许空串）。 */
	samples: string[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface RegexMatchSpan {
	/** 命中起点（含）。 */
	start: number
	/** 命中终点（不含）。 */
	end: number
}

export interface RegexSampleResult {
	/** 示例原文。 */
	sample: string
	/** 命中段列表（顺序、互不重叠）。 */
	spans: RegexMatchSpan[]
	/** 命中处数（0 = 不匹配）。 */
	count: number
}

/** 单条示例的确定性求值：导出给转写层共用，界面与复制文本同一结论。 */
export function regexMatches(pattern: string, flags: string | undefined, sample: string): RegexSampleResult {
	const spans: RegexMatchSpan[] = [];
	try {
		const re = new RegExp(pattern, `${flags ?? ""}g`);
		let last = 0;
		for (let m = re.exec(sample); m !== null; m = re.exec(sample)) {
			const start = m.index;
			const end = start + m[0].length;
			// 零宽命中（a* 在字符串末尾也命中一次空串）不进命中段也不算数，
			// 推进一格避免 lastIndex 不动造成死循环。
			if (m[0].length > 0 && end > last) {
				spans.push({ start, end });
				last = end;
			}
			if (re.lastIndex === m.index) re.lastIndex += 1;
		}
	} catch {
		// 解析层已保证可编译；运行期再失败（极端反向引用之类）按不匹配处理。
	}
	return { sample, spans, count: spans.length };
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

/** 代码区的固定深底：与代码片段同口径——「内容色」不随主题切换。 */
const CODE_BG = "#1B1D22";
const CODE_FG = "#E6E8EC";
const MATCH_BG = "rgba(35,173,118,0.32)";

export function RegexCard(props: RegexCardProps) {
	// 组件体只跑一次：条目在挂载时固定（解析层保证），逐条一次性求值即可。
	const results = props.samples.map((sample) => regexMatches(props.pattern, props.flags, sample));
	const total = results.reduce((n, r) => n + r.count, 0);

	const segments = (r: RegexSampleResult) => {
		const out: { text: string; hit: boolean }[] = [];
		let cursor = 0;
		for (const span of r.spans) {
			if (span.start > cursor) out.push({ text: r.sample.slice(cursor, span.start), hit: false });
			out.push({ text: r.sample.slice(span.start, span.end), hit: true });
			cursor = span.end;
		}
		if (cursor < r.sample.length) out.push({ text: r.sample.slice(cursor), hit: false });
		return out;
	};

	return (
		<View
			testID={props.testID ?? "regex-card"}
			role="group"
			accessibilityLabel={`正则测试 ${props.pattern}，示例 ${props.samples.length} 条，匹配结果由界面求值`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 命中总数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="regex" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						正则测试
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{props.flags ? `标志 ${props.flags}` : "无标志"} · 匹配由界面在示例上求值
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`命中 ${total}`}
					</Text>
				</View>
			</View>

			{/* 表达式行：深底等宽，与代码片段同语言 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 12, backgroundColor: CODE_BG, paddingHorizontal: 12, paddingVertical: 9 }}>
					<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 17, color: CODE_FG, numberOfLines: 2 }}>
						{`/${props.pattern}/${props.flags ?? ""}`}
					</Text>
				</View>
			</View>

			{/* 示例行：命中段高亮、未命中给灰态；空串示例原样显示（占位符） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				{results.map((r) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
							borderRadius: 10,
							backgroundColor: CODE_BG,
							paddingHorizontal: 12,
							paddingVertical: 8,
						}}
					>
							<If
								when={r.count > 0}
								else={<Icons name="circle-x" size={13} color="rgba(230,232,236,0.45)" />}
							>
								<Icons name="circle-check" size={13} color="#3FCE8F" />
							</If>
							<View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap" }}>
								<If when={r.sample.length === 0}>
									<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 17, color: "rgba(230,232,236,0.45)" }}>
										（空字符串）
									</Text>
								</If>
								<EachSegment segments={segments(r)} />
							</View>
							<Text style={{ ...NUM, fontSize: 10.5, lineHeight: 15, color: r.count > 0 ? "#3FCE8F" : "rgba(230,232,236,0.45)", flexShrink: 0 }}>
								{`${r.count} 处`}
							</Text>
						</View>
					))}
				</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="regex" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

/** 命中段切片：命中给绿底，其余原色（Each 的 key 用下标 + 是否命中）。 */
function EachSegment(props: { segments: { text: string; hit: boolean }[] }) {
	return (
		<Each of={props.segments} key={(s) => `${s.hit}:${s.text}`}>
			{(s) => (
				<Text
					style={{
						fontFamily: "monospace",
						fontSize: 12,
						lineHeight: 17,
						color: s().hit ? "#EAF7F0" : CODE_FG,
						backgroundColor: s().hit ? MATCH_BG : undefined,
						borderRadius: 3,
					}}
				>
					{s().text}
				</Text>
			)}
		</Each>
	);
}

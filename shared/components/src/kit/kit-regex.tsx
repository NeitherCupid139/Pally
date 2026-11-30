// RegexCard —— 正则卡：pattern / 标志 / 示例进围栏（生成型内容，同代码片段先例），
// **匹配结果不进围栏**——UI 用同一正则在示例上确定性求值。
//
// 数据由调用方给（任务结果里的 ```regex 围栏，见 `shared/ui/src/card-directive.ts`）：
// 解析层已编译过 pattern（语法错整卡拒绝），组件里的 try/catch 只是兜底。
// 求值口径（regexMatches，导出给 card-text 的确定性转写共用）：
//   全局匹配（自动加 g），零宽命中跳过推进 lastIndex，防死循环；
//   命中段在卡上高亮，未命中的示例整行给「不匹配」态。

import { Scroll, Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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
	start: number;
	/** 命中终点（不含）。 */
	end: number;
}

export interface RegexSampleResult {
	/** 示例原文。 */
	sample: string;
	/** 命中段列表（顺序、互不重叠）。 */
	spans: RegexMatchSpan[];
	/** 命中处数（0 = 不匹配）。 */
	count: number;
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
			if (m[0].length > 0 && end > last) {
				spans.push({ start, end });
				last = end;
			}
			if (re.lastIndex === m.index) re.lastIndex += 1;
		}
	} catch {
		// 解析层已保证可编译；运行期再失败按不匹配处理。
	}
	return { sample, spans, count: spans.length };
}

const CODE_BG = "#18181B";
const CODE_FG = "#E6E8EC";
const HIT_GREEN = "#16A34A";

export function RegexCard(props: RegexCardProps) {
	const medium = isMediumWidget(props.size);
	const results = props.samples.map((sample) => regexMatches(props.pattern, props.flags, sample));
	const total = results.reduce((n, r) => n + r.count, 0);
	const matchedSamples = results.filter((r) => r.count > 0).length;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.11);
	const matchBg = () => widgetAlpha(HIT_GREEN, colorScheme() === "dark" ? 0.3 : 0.18);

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

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground }}>
				正则测试
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: total > 0 ? widgetAlpha(HIT_GREEN, tintAlpha()) : T.hoverTint,
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: total > 0 ? HIT_GREEN : T.muted }}>
					{`命中 ${total}`}
				</Text>
			</View>
		</View>
	);

	const patternBox = (
		<View style={{ borderRadius: 12, backgroundColor: CODE_BG, paddingHorizontal: 12, paddingVertical: 10 }}>
			<Text style={{ fontFamily: "monospace", fontSize: 12.5, lineHeight: 18, color: CODE_FG, numberOfLines: medium ? 3 : 2 }}>
				{`/${props.pattern}/${props.flags ?? ""}`}
			</Text>
		</View>
	);

	const sampleList = (
		<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 6 }}>
			{results.map((r) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
						borderRadius: 10,
						backgroundColor: T.hoverTint,
						paddingVertical: 7,
						paddingLeft: 8,
						paddingRight: 10,
					}}
				>
					<View
						style={{
							width: 3,
							height: 18,
							borderRadius: 2,
							backgroundColor: r.count > 0 ? HIT_GREEN : T.separatorTertiary,
						}}
					/>
					<View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap" }}>
						<If when={r.sample.length === 0}>
							<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 17, color: T.muted }}>
								（空字符串）
							</Text>
						</If>
						<EachSegment segments={segments(r)} matchBg={matchBg()} />
					</View>
					<Text
						style={{
							...WIDGET_NUM,
							fontSize: 11,
							lineHeight: 15,
							fontWeight: "600",
							color: r.count > 0 ? HIT_GREEN : T.muted,
							flexShrink: 0,
						}}
					>
						{`${r.count} 处`}
					</Text>
				</View>
			))}
		</Scroll>
	);

	return (
		<View
			testID={props.testID ?? "regex-card"}
			role="group"
			accessibilityLabel={`正则测试 ${props.pattern}，示例 ${props.samples.length} 条，匹配结果由界面求值`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 10,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, minHeight: 0, gap: 10 }}>
						{topBar}
						{patternBox}
						{sampleList}
					</View>
				}
			>
				{/* Medium 左栏：标题 + 表达式深色槽 + 统计 */}
				<View style={{ width: 232, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{patternBox}
					<View style={{ gap: 8 }}>
						<View style={{ flexDirection: "row", gap: 12 }}>
							{[
								["命中示例", `${matchedSamples} / ${results.length}`],
								["标志", props.flags || "无"],
							].map(([cap, val]) => (
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{cap}</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 14.5, lineHeight: 20, fontWeight: "600", color: T.foreground }}>
										{val}
									</Text>
								</View>
							))}
						</View>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
							{props.note ?? "全局模式（g）由本机实时求值"}
						</Text>
					</View>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：测试示例与行内高亮 */}
				<View style={{ flex: 1, minWidth: 0, minHeight: 0, gap: 8 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
							测试示例
						</Text>
						<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
							{`共 ${results.length} 条`}
						</Text>
					</View>
					{sampleList}
				</View>
			</If>
		</View>
	);
}

/** 命中段切片：命中给柔和绿底，其余正文色。 */
function EachSegment(props: { segments: { text: string; hit: boolean }[]; matchBg: string }) {
	return (
		<Each of={props.segments} key={(s, i) => `${i}:${s.hit}:${s.text}`}>
			{(s) => (
				<Text
					style={{
						fontFamily: "monospace",
						fontSize: 12,
						lineHeight: 17,
						fontWeight: s().hit ? "600" : "400",
						color: s().hit ? HIT_GREEN : T.foreground,
						backgroundColor: s().hit ? props.matchBg : undefined,
						borderRadius: 3,
					}}
				>
					{s().text}
				</Text>
			)}
		</Each>
	);
}

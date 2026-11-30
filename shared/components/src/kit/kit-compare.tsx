// CompareCard —— 对比卡：2–4 个备选的优缺点 + 一句话结论。
//
// 数据由调用方给（任务结果里的 ```compare 围栏，见 `shared/ui/src/card-directive.ts`）：
// 优缺点与结论就是模型自己给出的回答（生成型内容），组件只排版，不评优劣、不改分数。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface CompareOption {
	name: string;
	tagline?: string;
	pros: string[];
	cons: string[];
	/** 推荐分 0–10（缺省不显示）。 */
	score?: number;
}

export interface CompareCardProps {
	title: string;
	options: CompareOption[];
	/** 一句话结论（缺省不显示）。 */
	verdict?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NAME: TextStyle = {
	fontSize: 14.5,
	lineHeight: 20,
	fontWeight: "600",
};

const POINT: TextStyle = {
	fontSize: 12.5,
	lineHeight: 18,
};

const POINT_ICON: ViewStyle = {
	width: 16,
	height: 16,
	borderRadius: 999,
	alignItems: "center",
	justifyContent: "center",
	marginTop: 1,
	flexShrink: 0,
};

export function CompareCard(props: CompareCardProps) {
	const two = props.options.length === 2;
	return (
		<View
			testID={props.testID ?? "compare-card"}
			role="group"
			accessibilityLabel={`对比 ${props.title}，${props.options.map((o) => o.name).join("、")}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="sliders-horizontal" size={18} color={T.accentSoftFg} />
				</View>
				<Text style={{ ...NAME, color: T.foreground, fontSize: 15, flex: 1, minWidth: 0 , numberOfLines: 1}}>
					{props.title}
				</Text>
			</View>

			{/* 备选：2 个并排，3 个以上纵向（每块上下分优点 / 缺点两行） */}
			<View
				style={{
					flexDirection: two ? "row" : "column",
					gap: 8,
					paddingHorizontal: 12,
				}}
			>
				{props.options.map((o, index) => (
					<View
						style={{
							flex: two ? 1 : undefined,
							minWidth: 0,
							borderRadius: 14,
							backgroundColor: T.surfaceSecondary,
							paddingHorizontal: 12,
							paddingTop: 10,
							paddingBottom: 12,
							gap: 8,
						}}
					>
						{/* 名 + 分 */}
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							<Text style={{ ...NAME, color: T.foreground, flexShrink: 1 , numberOfLines: 1}}>
								{o.name}
							</Text>
							<If when={o.score !== undefined}>
								<View style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 0 }}>
									<Icons name="star" size={11} color={T.warningSoftFg} />
									<Text style={{ fontSize: 11.5, lineHeight: 16, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.warningSoftFg }}>
										{o.score!.toFixed(1)}
									</Text>
								</View>
							</If>
						</View>
						<If when={!!o.tagline}>
							<Text style={{ ...POINT, color: T.muted, marginTop: -4 , numberOfLines: 1}}>
								{o.tagline}
							</Text>
						</If>
						{/* 优点 */}
						<Each of={o.pros} key={(p, i) => `${index}-p-${i}`}>
							{(line) => (
								<View style={{ flexDirection: "row", gap: 7, alignItems: "flex-start" }}>
									<View style={{ ...POINT_ICON, backgroundColor: T.successSoft }}>
										<Icons name="check" size={10} color={T.successSoftFg} />
									</View>
									<Text style={{ ...POINT, color: T.foreground, flex: 1, minWidth: 0 }}>{line()}</Text>
								</View>
							)}
						</Each>
						{/* 缺点 */}
						<Each of={o.cons} key={(c, i) => `${index}-c-${i}`}>
							{(line) => (
								<View style={{ flexDirection: "row", gap: 7, alignItems: "flex-start" }}>
									<View style={{ ...POINT_ICON, backgroundColor: T.dangerSoft }}>
										<Icons name="x" size={10} color={T.dangerSoftFg} />
									</View>
									<Text style={{ ...POINT, color: T.muted, flex: 1, minWidth: 0 }}>{line()}</Text>
								</View>
							)}
						</Each>
					</View>
				))}
			</View>

			{/* 结论 */}
			<If when={!!props.verdict}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ flexDirection: "row", gap: 8, borderRadius: 14, backgroundColor: T.accentSoft, paddingHorizontal: 12, paddingVertical: 10 }}>
						<Icons name="sparkles" size={13} color={T.accentSoftFg} />
						<Scroll scrollbar={false} style={{ maxHeight: 96 }} contentStyle={{ flex: 1, minWidth: 0 }}>
							<Text style={{ ...POINT, color: T.accentSoftFg }}>{props.verdict}</Text>
						</Scroll>
					</View>
				</View>
			</If>
			<If when={!props.verdict}>
				<View style={{ height: 12 }} />
			</If>
		</View>
	);
}

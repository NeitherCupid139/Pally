// TimelineCard —— 时间线卡：里程碑 / 计划 / 流程的竖向节点列表。
//
// 数据由调用方给（任务结果里的 ```timeline 围栏，见 `shared/ui/src/card-directive.ts`）：
// 时间线就是模型自己给出的编排（生成型内容，同行程先例），组件只排版，
// 不校验日期语义、不推算「还剩几天」。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色轨道：固定深色卡，节点圆点 + 细轨道，完成态用绿点；
//   2 横向步进：白色卡，节点横排成可滑动的步骤条；
//   3 变更日志：白色卡，日期列 + 条目行，只有发丝线，没有轨道。

import { Scroll, Text, View } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type TimelineVariant = 1 | 2 | 3;

/** 时间线节点：date 是展示文本（「11-20」「Q1」「第 3 周」都行），done 只写
 * 已经确认完成的节点。 */
export interface TimelineStep {
	date: string;
	label: string;
	desc?: string;
	done?: boolean;
}

export interface TimelineCardProps {
	title: string;
	/** 节点按时间顺序，2–12 个（解析层保证）。 */
	items: TimelineStep[];
	/** 脚注备注（编排口径等）。 */
	note?: string;
	/** 设计档：1 深色轨道（默认）/ 2 横向步进 / 3 变更日志。 */
	variant?: TimelineVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";
const INK_DONE = "#3ddc84";
const INK_DONE_FG = "#0b2b1b";
const INK_NEXT = "#5b9dff";

export function TimelineCard(props: TimelineCardProps) {
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const doneCount = props.items.filter((s) => s.done).length;
	const total = props.items.length;
	const firstOpen = props.items.findIndex((s) => !s.done);
	const accessibility = `时间线 ${props.title}，${total} 个节点`;
	const progress = total === 0 ? 0 : doneCount / total;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "timeline-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{props.title}
					</Text>
					<Text style={{ fontFamily: MONO, fontSize: 10.5, lineHeight: 15, color: T.muted, flexShrink: 0 }}>
						{`${doneCount}/${total}`}
					</Text>
				</View>

				<Scroll horizontal scrollbar={false} style={{ maxWidth: "100%", marginTop: 18 }}>
					<View style={{ flexDirection: "row", gap: 0 }}>
						{props.items.map((step, index) => {
							const done = !!step.done;
							const next = index === firstOpen;
							const last = index === props.items.length - 1;
							return (
								<View style={{ width: 94, paddingRight: last ? 0 : 8 }}>
									{/* 步骤条：圆点 + 到下一个节点的细线 */}
									<View style={{ flexDirection: "row", alignItems: "center", height: 12 }}>
										<View
											style={{
												width: 10,
												height: 10,
												borderRadius: 999,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: done ? T.foreground : T.surface,
												borderWidth: done ? 0 : next ? 2 : 1,
												borderColor: next ? T.accent : T.separatorTertiary,
											}}
										>
											<If when={done}>
												<Icons name="check" size={7} color={T.accentFg} weight={3} />
											</If>
										</View>
										<If when={!last}>
											<View style={{ flex: 1, height: 1, marginLeft: 4, backgroundColor: done ? T.foreground : T.surfaceSeparator }} />
										</If>
									</View>
									<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted, paddingTop: 10 }}>
										{step.date}
									</Text>
									<Text
										style={{
											fontSize: 12,
											lineHeight: 16,
											fontWeight: "600",
											paddingTop: 2,
											color: done ? T.muted : T.foreground,
											numberOfLines: 2,
										}}
									>
										{step.label}
									</Text>
									<If when={!!step.desc}>
										<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 2, numberOfLines: 2 }}>
											{step.desc}
										</Text>
									</If>
								</View>
							);
						})}
					</View>
				</Scroll>

				<If when={!!props.note}>
					<View style={{ height: 1, marginTop: 18, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "timeline-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flexShrink: 0 }}>
						{`${doneCount} / ${total} 完成`}
					</Text>
				</View>
				<View style={{ height: 2, borderRadius: 1, backgroundColor: T.surfaceSecondary, marginTop: 12 }}>
					<View style={{ width: `${Math.round(progress * 100)}%`, height: 2, borderRadius: 1, backgroundColor: T.accent }} />
				</View>

				<View style={{ marginTop: 6 }}>
					{props.items.map((step, index) => {
						const done = !!step.done;
						const last = index === props.items.length - 1;
						return (
							<View
								style={{
									flexDirection: "row",
									alignItems: "flex-start",
									gap: 14,
									paddingVertical: 12,
									borderBottomWidth: last ? 0 : 1,
									borderBottomColor: T.surfaceSeparator,
								}}
							>
								<Text
									style={{
										fontFamily: MONO,
										width: 62,
										fontSize: 10,
										lineHeight: 16,
										color: done ? T.muted : T.foreground,
										flexShrink: 0,
									}}
								>
									{step.date}
								</Text>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text
										style={{
											fontSize: 13.5,
											lineHeight: 18,
											fontWeight: "600",
											color: done ? T.muted : T.foreground,
											numberOfLines: 1,
										}}
									>
										{step.label}
									</Text>
									<If when={!!step.desc}>
										<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted, paddingTop: 2, numberOfLines: 2 }}>
											{step.desc}
										</Text>
									</If>
								</View>
								<If when={done}>
									<Icons name="check" size={13} color={T.accentSoftFg} weight={2.5} />
								</If>
							</View>
						);
					})}
				</View>

				<If when={!!props.note}>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, paddingTop: 10, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	// 1 · 深色轨道
	return (
		<View
			testID={props.testID ?? "timeline-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				padding: 24,
				borderRadius: 24,
				backgroundColor: INK,
				boxShadow: DARK_SHADOW,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
				<Text style={{ flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 21, fontWeight: "600", color: INK_FG, numberOfLines: 1 }}>
					{props.title}
				</Text>
				<Text style={{ fontFamily: MONO, fontSize: 10.5, lineHeight: 15, color: INK_MUTED, flexShrink: 0 }}>
					{`${doneCount}/${total}`}
				</Text>
			</View>

			<Scroll scrollbar={false} style={{ maxHeight: 236, marginTop: 8 }} contentStyle={{ paddingTop: 10 }}>
				{props.items.map((step, index) => {
					const done = !!step.done;
					const next = index === firstOpen;
					const last = index === props.items.length - 1;
					return (
						<View style={{ flexDirection: "row", gap: 12 }}>
							<View style={{ alignItems: "center", width: 14, flexShrink: 0 }}>
								<View
									style={{
										width: 14,
										height: 14,
										borderRadius: 999,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: done ? INK_DONE : "transparent",
										borderWidth: done ? 0 : next ? 2 : 1.5,
										borderColor: next ? INK_NEXT : "rgba(250,250,250,0.22)",
									}}
								>
									<If when={done}>
										<Icons name="check" size={8} color={INK_DONE_FG} weight={3} />
									</If>
								</View>
								<If when={!last}>
									<View style={{ width: 1, flex: 1, minHeight: 18, backgroundColor: INK_LINE }} />
								</If>
							</View>
							<View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 4 : 18, paddingTop: 1 }}>
								<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: next ? INK_NEXT : INK_FAINT }}>
									{step.date}
								</Text>
								<Text
									style={{
										fontSize: 13.5,
										lineHeight: 18,
										fontWeight: "600",
										color: done ? INK_MUTED : INK_FG,
										paddingTop: 1,
									}}
								>
									{step.label}
								</Text>
								<If when={!!step.desc}>
									<Text style={{ fontSize: 11, lineHeight: 16, color: INK_MUTED, paddingTop: 2 }}>{step.desc}</Text>
								</If>
							</View>
						</View>
					);
				})}
			</Scroll>

			<If when={!!props.note}>
				<View style={{ height: 1, marginTop: 8, marginBottom: 10, backgroundColor: INK_LINE }} />
				<Text style={{ fontSize: 10.5, lineHeight: 15, color: INK_MUTED, numberOfLines: 1 }}>{props.note}</Text>
			</If>
		</View>
	);
}

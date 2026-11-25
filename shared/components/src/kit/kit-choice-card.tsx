// ChoiceCard —— 统一推荐 / 审批 / 提问卡。
//
// 融合原 RecommendationCard（24px 大圆角白卡、多层轻影、首选正文 + 16px 圆角备选抽屉）
// 与 AskCard（无默认推荐时直接平铺 16px 圆角选项行、单选自动前进、多选等待确认、
// 可选自定义输入与多题滚动题号）。三种形态共享同一视觉壳与结态卡片。

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type DimensionValue,
	type JSX,
	type LengthValue,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { StyledButton, T } from "./kit";
import { Input as KitInput } from "./kit-forms";
import { EASE_TRAVEL, FOCUS_RING, MOTION_COLOR, MOTION_FEEDBACK, enterMotion } from "./motion";
import { createSelection } from "../../../uisdk/src";

/** 推荐 / 审批模式的候选项。 */
export interface ChoiceRecommendation {
	/** 候选标识（换选中项时正文重挂的 key）。 */
	key: string;
	/** 正文：字符串按正文样式渲染；元素原样放进正文区（行内标签由调用方组合）。 */
	body: JSX.Element | string;
	/** 抽屉里的一行短句。 */
	short: string;
	/** 主动作文案。 */
	cta: string;
	/** 主动作档位（`BUTTON_VARIANTS` 下标），缺省 0「主要」。 */
	ctaVariant?: number;
}

/** 提问模式的单道题（无默认推荐，直接平铺 16px 圆角选项行或文本输入）。 */
export interface ChoiceQuestion {
	q: string;
	type: "radio" | "check" | "text";
	/** 选项列表（`type === "text"` 时可省）。 */
	options?: string[];
	/** 选项下方是否提供「其他答案…」自由输入框；默认有选项时开启。 */
	allowCustom?: boolean;
	/** 自定义输入或纯文本题的占位文案。 */
	placeholder?: string;
}

export interface ChoiceLabels {
	/** 备选钮文案（推荐模式）。 */
	alternatives: string;
	/** 抽屉小标题（推荐模式）。 */
	otherOptions: string;
	/** 已采纳态文案（推荐模式）。 */
	accepted: string;
	/** 跳过钮文案（提问模式）。 */
	skip: string;
	/** 下一步文案（多题提问模式）。 */
	continue: string;
	/** 提交文案（提问模式最后一题）。 */
	send: string;
	/** 其他答案输入占位（提问模式）。 */
	customPlaceholder: string;
	/** 提问提交后的结态标题。 */
	submittedTitle: string;
	/** 提问提交后的结态说明。 */
	submittedNote: string;
	/** 重新开始文案。 */
	startOver: string;
}

const DEFAULT_LABELS: ChoiceLabels = {
	alternatives: "备选方案",
	otherOptions: "其他方案",
	accepted: "已采纳",
	skip: "跳过",
	continue: "继续",
	send: "发送",
	customPlaceholder: "其他答案…",
	submittedTitle: "已提交",
	submittedNote: "你的选择已发送。",
	startOver: "重新选择",
};

export interface ChoiceCardProps {
	/** 卡片标题（推荐 / 审批 / 结态模式使用；提问模式可由每题 `q` 提供）。 */
	title?: string;
	/** 推荐 / 审批候选清单；第一项作为默认推荐展示，其余收纳在备选抽屉。 */
	options?: ChoiceRecommendation[];
	/** 无默认推荐的提问清单（1 题或多题）；直接平铺 16px 圆角选项行。 */
	questions?: ChoiceQuestion[];
	/** 无候选且无提问时的一句补充说明（已处理 / 结态）。 */
	note?: string;
	labels?: Partial<ChoiceLabels>;
	/** 推荐模式主动作触发。 */
	onAccept?: (option: ChoiceRecommendation) => void;
	/** 推荐模式主动作禁用态（例如审批提交中）。 */
	ctaDisabled?: () => boolean;
	/** 推荐模式次动作（如审批卡的「拒绝」钮，放在主动作左侧）。 */
	secondaryAction?: {
		label: string | (() => string);
		variant?: number;
		disabled?: () => boolean;
		onPress: (option: ChoiceRecommendation) => void;
	};
	/** 推荐模式错误提示（显示在正文与操作栏之间）。 */
	error?: () => string | null;
	/** 推荐模式点击主动作后是否进入绿色「已采纳」态；结果由宿主处置时传 false。 */
	markAccepted?: boolean;
	/** 提问模式提交回调：answers 为题序 → 选中下标，custom 为题序 → 自定义文本。 */
	onSubmitted?: (answers: Record<number, number[]>, custom: Record<number, string>) => void;
	onAnswerChange?: (questionIndex: number, answer: number[]) => void;
	/** 提问模式是否显示「跳过」钮；默认多题时开启，单题关闭。 */
	skippable?: boolean;
	/** 提问提交后是否允许点「重新选择」重填；默认 true。 */
	resettable?: boolean;
	/** 卡片宽度，默认铺满所在列（100%）。 */
	width?: DimensionValue;
	/** 宽度上限；缺省跟 width（数字宽度就是它本身，否则 380）。 */
	maxWidth?: LengthValue;
	initialSelected?: number;
	testID?: string;
}

// ---------------------------------------------------------------------------
// 统一视觉壳（与原 RecommendationCard 规格一致）
// ---------------------------------------------------------------------------

const CC_MOTION = {
	drawer: 240,
	slide: 280,
	roll: 320,
	autoAdvance: 440,
} as const;

const CC_ROLL_H = 16;

const CC_CARD: ViewStyle = {
	borderRadius: 24,
	overflow: "hidden",
	boxShadow:
		"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
};

function cardStyle(width: DimensionValue, maxWidth: LengthValue): ViewStyle {
	return { ...CC_CARD, width, maxWidth };
}

const CC_BODY: ViewStyle = { padding: 16, gap: 8 };
const CC_MIN: ViewStyle = { minHeight: 44 };
const CC_TITLE: TextStyle = { fontSize: 14, lineHeight: 20, fontWeight: "500" };
const CC_TEXT: TextStyle = { fontSize: 13, lineHeight: 21 };
const CC_NOTE: TextStyle = { fontSize: 13, lineHeight: 20 };

const CC_DRAWER: ViewStyle = { paddingHorizontal: 8, paddingVertical: 8 };
const CC_DRAWER_TITLE: TextStyle = {
	fontSize: 11,
	lineHeight: 16,
	fontWeight: "500",
	paddingHorizontal: 8,
	paddingBottom: 4,
};

const CC_OPTIONS_LIST: ViewStyle = { gap: 4 };

const CC_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	width: "100%",
	minHeight: 36,
	paddingHorizontal: 10,
	paddingVertical: 7,
	borderRadius: 16,
};

const CC_BOX: ViewStyle = {
	width: 16,
	height: 16,
	alignItems: "center",
	justifyContent: "center",
	flexShrink: 0,
};

const CC_ROW_TEXT: TextStyle = {
	flex: 1,
	minWidth: 0,
	fontSize: 13,
	lineHeight: 18,
};

const CC_DRAWER_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	width: "100%",
	minHeight: 32,
	paddingHorizontal: 8,
	paddingVertical: 6,
	borderRadius: 16,
};

const CC_DRAWER_ROW_TEXT: TextStyle = {
	flex: 1,
	minWidth: 0,
	fontSize: 12.5,
	lineHeight: 17,
	numberOfLines: 1,
};

const CC_FOOTER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	paddingHorizontal: 16,
	paddingBottom: 16,
};

const CC_FOOTER_END: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "flex-end",
	gap: 8,
	paddingHorizontal: 16,
	paddingBottom: 16,
};

const CC_STEPS: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 4 };
const CC_NAV: ViewStyle = {
	width: 22,
	height: 22,
	alignItems: "center",
	justifyContent: "center",
	borderRadius: 8,
};
const CC_COUNTER: TextStyle = {
	fontSize: 12,
	lineHeight: CC_ROLL_H,
	fontWeight: "500",
	fontVariant: ["tabular-nums"],
};
const CC_ACTIONS: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 8 };

/** 题号里程表：多题提问时在底栏左侧滚数字。 */
function RollingCounter(props: { index: () => number; total: number; still: boolean }) {
	const y = createAnimatedValue(0);
	const pair = signal({ top: props.index() + 1, bottom: props.index() + 1 });
	let last = props.index();

	effect(() => {
		const now = props.index();
		if (now === last) return;
		const previous = last;
		last = now;
		if (props.still) {
			y.set(0);
			pair.set({ top: now + 1, bottom: now + 1 });
			return;
		}
		const forward = now > previous;
		pair.set(
			forward
				? { top: previous + 1, bottom: now + 1 }
				: { top: now + 1, bottom: previous + 1 },
		);
		y.set(forward ? 0 : -CC_ROLL_H);
		void y.timing(forward ? -CC_ROLL_H : 0, { duration: CC_MOTION.roll, easing: EASE_TRAVEL });
	});

	return (
		<View style={{ flexDirection: "row", alignItems: "center", height: CC_ROLL_H }}>
			<View style={{ width: 16, height: CC_ROLL_H, overflow: "hidden", alignItems: "center" }}>
				<View style={{ transform: [{ translateY: y }] }}>
					<Text style={{ ...CC_COUNTER, color: T.muted }}>{`${pair().top}`}</Text>
					<Text style={{ ...CC_COUNTER, color: T.muted }}>{`${pair().bottom}`}</Text>
				</View>
			</View>
			<Text style={{ ...CC_COUNTER, color: T.muted }}>{`/ ${props.total}`}</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 提问模式子视图（平铺 16px 圆角选项行 + 可选多题步进）
// ---------------------------------------------------------------------------

function QuestionChoiceCard(props: {
	questions: ChoiceQuestion[];
	labels: ChoiceLabels;
	onSubmitted?: (answers: Record<number, number[]>, custom: Record<number, string>) => void;
	onAnswerChange?: (questionIndex: number, answer: number[]) => void;
	skippable: boolean;
	resettable: boolean;
	width: DimensionValue;
	maxWidth: LengthValue;
	testID: string;
}) {
	const still = reduceMotion();
	const questions = props.questions;
	const multiStep = questions.length > 1;

	const qi = signal(0);
	const answers = signal<Record<number, number[]>>({});
	const custom = signal<Record<number, string>>({});
	const submitted = signal(false);
	const dir = signal(1);

	let timer: ReturnType<typeof setTimeout> | undefined;
	const clearTimer = () => {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	};
	effect(() => () => clearTimer());

	const last = () => qi() === questions.length - 1;
	const currentQuestion = () => questions[qi()]!;
	const picked = () => answers()[qi()] ?? [];
	const hasAnswer = () => picked().length > 0 || !!custom()[qi()]?.trim();

	const submitAll = () => {
		clearTimer();
		props.onSubmitted?.(answers(), custom());
		if (!still) {
			LayoutAnimation.configureNext({
				duration: CC_MOTION.drawer,
				update: { type: "easeInEaseOut" },
			});
		}
		submitted.set(true);
	};

	const goTo = (next: number) => {
		clearTimer();
		const target = Math.min(Math.max(next, 0), questions.length - 1);
		if (target === qi()) return;
		dir.set(target > qi() ? 1 : -1);
		if (!still) {
			LayoutAnimation.configureNext({
				duration: CC_MOTION.slide,
				update: { type: "easeInEaseOut" },
			});
		}
		qi.set(target);
	};

	const advance = () => {
		if (last()) submitAll();
		else goTo(qi() + 1);
	};

	/**
	 * 选项选择交给 uisdk 的 selection（对齐 ui-sdk.dev 的 `createSelection`）：
	 * `mode` 是访问器，同一张卡里 radio / check 题各自生效；答案是选中下标的
	 * 映射，单选自动前进与自定义输入的清空仍留在这层。
	 */
	const selection = createSelection({
		items: () => (currentQuestion().options ?? []).map((_, index) => ({ id: String(index) })),
		mode: () => (currentQuestion().type === "check" ? "multiple" : "single"),
		onSelectionChange: (ids) => {
			const question = currentQuestion();
			const next = ids.map((id) => Number(id)).filter((index) => Number.isFinite(index));
			answers.update((all) => ({ ...all, [qi()]: next }));
			props.onAnswerChange?.(qi(), next);
			if (question.type === "radio") {
				custom.update((all) => ({ ...all, [qi()]: "" }));
				clearTimer();
				timer = setTimeout(() => {
					timer = undefined;
					if (last()) submitAll();
					else goTo(qi() + 1);
				}, CC_MOTION.autoAdvance);
			}
		},
	});
	// 切题 / 重填 / 外部答案变化：把答案同步进选中态，不回调 `onSelectionChange`。
	effect(() => selection.setSelected((answers()[qi()] ?? []).map(String)));

	const toggleOption = (index: number) => selection.select(String(index));

	const skip = () => {
		if (last()) submitAll();
		else goTo(qi() + 1);
	};

	const reset = () => {
		clearTimer();
		if (!still) {
			LayoutAnimation.configureNext({
				duration: CC_MOTION.drawer,
				update: { type: "easeInEaseOut" },
			});
		}
		qi.set(0);
		answers.set({});
		custom.set({});
		dir.set(1);
		submitted.set(false);
	};

	return (
		<View
			testID={props.testID}
			role="group"
			accessibilityLabel={currentQuestion().q}
			style={{
				...cardStyle(props.width, props.maxWidth),
				backgroundColor: T.surface,
			}}
		>
			<If
				when={submitted()}
				else={
					<View>
						<View style={CC_BODY}>
							<Each of={[qi()]} key={(step) => step}>
								{() => {
									const enter = enterMotion(dir() * 8, CC_MOTION.slide);
									const question = currentQuestion();
									const opts = question.options ?? [];
									const showCustom =
										question.type === "text" ||
										(opts.length > 0 && question.allowCustom !== false);
									return (
										<View style={[{ gap: 10 }, enter.style]}>
											<Text style={{ ...CC_TITLE, color: T.foreground }}>
												{question.q}
											</Text>

											<If when={opts.length > 0}>
												<View style={CC_OPTIONS_LIST}>
													<Each of={opts} key="index">
														{(option, index) => {
															const i = index();
															const on = () => selection.isSelected(String(i));
															return (
																<Button
																	onPress={() => toggleOption(i)}
																	accessibilityLabel={option()}
																	style={{
																		...CC_ROW,
																		backgroundColor: on()
																			? T.defaultSoft
																			: "transparent",
																		...MOTION_FEEDBACK,
																	}}
																	hoverStyle={{ backgroundColor: T.defaultSoft }}
																	activeStyle={
																		still
																			? {}
																			: { transform: [{ scale: 0.995 }] }
																	}
																	focusStyle={{ boxShadow: FOCUS_RING }}
																>
																	<View
																		style={{
																			...CC_BOX,
																			borderRadius:
																				question.type === "radio" ? 999 : 5,
																			backgroundColor: on()
																				? T.foreground
																				: "transparent",
																			borderWidth: on() ? 0 : 1.5,
																			borderColor: T.separatorTertiary,
																			...MOTION_COLOR,
																		}}
																	>
																		<If
																			when={question.type === "radio"}
																			else={
																				<Icons
																					name="check"
																					size={11}
																					color={
																						on()
																							? T.surface
																							: "transparent"
																					}
																					strokeWidth={3}
																				/>
																			}
																		>
																			<View
																				style={{
																					width: 6,
																					height: 6,
																					borderRadius: 999,
																					backgroundColor: T.surface,
																					transform: [
																						{ scale: on() ? 1 : 0 },
																					],
																					...MOTION_FEEDBACK,
																				}}
																			/>
																		</If>
																	</View>
																	<Text
																		style={{
																			...CC_ROW_TEXT,
																			color: T.foreground,
																			opacity: on() ? 1 : 0.78,
																			...MOTION_COLOR,
																		}}
																	>
																		{option()}
																	</Text>
																</Button>
															);
														}}
													</Each>
												</View>
											</If>

											<If when={showCustom}>
												<KitInput
													value={() => custom()[qi()] ?? ""}
													onChange={(next) => {
														custom.update((all) => ({ ...all, [qi()]: next }));
														if (question.type === "radio") {
															answers.update((all) => ({ ...all, [qi()]: [] }));
														}
													}}
													submitBehavior="submit"
													onSubmit={() => {
														if (hasAnswer()) advance();
													}}
													placeholder={
														question.placeholder ?? props.labels.customPlaceholder
													}
													secondary
												/>
											</If>
										</View>
									);
								}}
							</Each>
						</View>

						<View style={multiStep ? CC_FOOTER : CC_FOOTER_END}>
							<If when={multiStep}>
								<View style={CC_STEPS}>
									<Button
										onPress={() => {
											if (qi() > 0) goTo(qi() - 1);
										}}
										accessibilityLabel="上一题"
										style={{
											...CC_NAV,
											...MOTION_FEEDBACK,
											opacity: qi() > 0 ? 1 : 0.3,
										}}
										hoverStyle={qi() > 0 ? { backgroundColor: T.defaultSoft } : {}}
										activeStyle={
											qi() > 0 && !still ? { transform: [{ scale: 0.95 }] } : {}
										}
										focusStyle={qi() > 0 ? { boxShadow: FOCUS_RING } : {}}
									>
										<Icons name="chevron-up" size={14} color={T.muted} />
									</Button>
									<RollingCounter index={qi} total={questions.length} still={still} />
									<Button
										onPress={() => {
											if (!last()) goTo(qi() + 1);
										}}
										accessibilityLabel="下一题"
										style={{
											...CC_NAV,
											...MOTION_FEEDBACK,
											opacity: last() ? 0.3 : 1,
										}}
										hoverStyle={last() ? {} : { backgroundColor: T.defaultSoft }}
										activeStyle={
											!last() && !still ? { transform: [{ scale: 0.95 }] } : {}
										}
										focusStyle={last() ? {} : { boxShadow: FOCUS_RING }}
									>
										<Icons name="chevron-down" size={14} color={T.muted} />
									</Button>
								</View>
							</If>

							<View style={CC_ACTIONS}>
								<If when={props.skippable}>
									<StyledButton
										label={props.labels.skip}
										variant={2}
										size="sm"
										onPress={skip}
									/>
								</If>
								<StyledButton
									label={() => (last() ? props.labels.send : props.labels.continue)}
									variant={0}
									size="sm"
									disabled={() => !hasAnswer()}
									onPress={advance}
								/>
							</View>
						</View>
					</View>
				}
			>
				<View>
					<View style={CC_BODY}>
						<Text style={{ ...CC_TITLE, color: T.foreground }}>
							{props.labels.submittedTitle}
						</Text>
						<Text style={{ ...CC_NOTE, color: T.muted }}>{props.labels.submittedNote}</Text>
					</View>
					<If when={props.resettable}>
						<View style={CC_FOOTER_END}>
							<StyledButton
								label={props.labels.startOver}
								variant={2}
								size="sm"
								onPress={reset}
							/>
						</View>
					</If>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 主组件：ChoiceCard
// ---------------------------------------------------------------------------

export function ChoiceCard(props: ChoiceCardProps) {
	const labels: ChoiceLabels = { ...DEFAULT_LABELS, ...(props.labels ?? {}) };
	const width: DimensionValue = props.width ?? "100%";
	const maxWidth: LengthValue =
		props.maxWidth ?? (typeof props.width === "number" ? props.width : 380);
	const testID = props.testID ?? "choice-card";

	const questions = props.questions ?? [];
	if (questions.length > 0) {
		return (
			<QuestionChoiceCard
				questions={questions}
				labels={labels}
				onSubmitted={props.onSubmitted}
				onAnswerChange={props.onAnswerChange}
				skippable={props.skippable ?? questions.length > 1}
				resettable={props.resettable !== false}
				width={width}
				maxWidth={maxWidth}
				testID={testID}
			/>
		);
	}

	const options = props.options ?? [];
	const still = reduceMotion();
	const maxIndex = Math.max(0, options.length - 1);
	const selected = signal(Math.min(Math.max(props.initialSelected ?? 0, 0), maxIndex));
	const open = signal(false);
	const accepted = signal(false);

	const active = () => options[selected()] ?? options[0];
	const others = () =>
		options.map((option, i) => ({ option, i })).filter((entry) => entry.i !== selected());

	const pick = (index: number) => {
		selected.set(index);
		accepted.set(false);
	};

	const toggleOpen = () => {
		if (!still) {
			LayoutAnimation.configureNext({
				duration: CC_MOTION.drawer,
				update: { type: "easeInEaseOut" },
			});
		}
		open.update((current) => !current);
	};

	const confirm = () => {
		props.onAccept?.(active());
		if (props.markAccepted !== false) accepted.set(true);
	};

	const title = props.title ?? "";

	return (
		<View
			testID={testID}
			role="group"
			accessibilityLabel={title}
			style={{
				...cardStyle(width, maxWidth),
				backgroundColor: T.surface,
			}}
		>
			<View style={CC_BODY}>
				<Text style={{ ...CC_TITLE, color: T.foreground }}>{title}</Text>

				{/* 无候选（已处理 / 结态）：只出一句说明 */}
				<If when={options.length === 0}>
					<If when={!!props.note}>
						<Text style={{ ...CC_NOTE, color: T.muted }}>{props.note ?? ""}</Text>
					</If>
				</If>

				{/* 正文：换候选时重挂，入场动效才有因 */}
				<If when={options.length > 0}>
					<Each of={[active().key]} key={(key) => key}>
						{() => {
							const enter = enterMotion(4, 180);
							const body = active().body;
							return (
								<View style={[CC_MIN, enter.style]}>
									<If when={typeof body === "string"} else={body as JSX.Element}>
										<Text style={{ ...CC_TEXT, color: T.foreground, opacity: 0.75 }}>
											{body as string}
										</Text>
									</If>
								</View>
							);
						}}
					</Each>
				</If>
			</View>

			{/* 备选抽屉：多于一个候选才有；展开高度交给 LayoutAnimation */}
			<If when={options.length > 1}>
				<If when={open()}>
					<View style={{ ...CC_DRAWER, backgroundColor: T.surface }}>
						<Text style={{ ...CC_DRAWER_TITLE, color: T.muted }}>{labels.otherOptions}</Text>
						<Each of={others()} key={(entry) => entry.option.key}>
							{(entry) => {
								const enter = enterMotion(4, 200);
								const option = () => entry().option;
								return (
									<View style={enter.style}>
										<Button
											onPress={() => pick(entry().i)}
											accessibilityLabel={option().short}
											style={{ ...CC_DRAWER_ROW, ...MOTION_FEEDBACK }}
											hoverStyle={{ backgroundColor: T.defaultSoft }}
											activeStyle={
												still ? {} : { transform: [{ scale: 0.995 }] }
											}
											focusStyle={{ boxShadow: FOCUS_RING }}
										>
											<Text style={{ ...CC_DRAWER_ROW_TEXT, color: T.foreground }}>
												{option().short}
											</Text>
										</Button>
									</View>
								);
							}}
						</Each>
					</View>
				</If>
			</If>

			<If when={!!props.error?.()}>
				<View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
					<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.danger }}>
						{props.error?.() ?? ""}
					</Text>
				</View>
			</If>

			<If when={options.length > 0}>
				<View style={CC_FOOTER_END}>
					<If when={options.length > 1}>
						<StyledButton
							label={labels.alternatives}
							variant={2}
							size="sm"
							onPress={toggleOpen}
						/>
					</If>
					<If when={!!props.secondaryAction}>
						<StyledButton
							label={props.secondaryAction!.label}
							variant={props.secondaryAction!.variant ?? 2}
							size="sm"
							disabled={props.secondaryAction!.disabled}
							onPress={() => props.secondaryAction!.onPress(active())}
						/>
					</If>
					<StyledButton
						label={() => (accepted() ? labels.accepted : active().cta)}
						variant={active().ctaVariant ?? 0}
						disabled={props.ctaDisabled}
						override={
							accepted()
								? {
										fg: T.successFg,
										bg: T.success,
										hover: T.successHover,
										pressed: T.successHover,
									}
								: undefined
						}
						size="sm"
						onPress={confirm}
					/>
				</View>
			</If>
		</View>
	);
}

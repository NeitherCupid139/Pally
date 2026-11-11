// AskCard —— 逐题问答卡：一次一题，单选自动前进、多选等待，题号像里程表滚动（NSH 复刻）。

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";
import { Input as KitInput } from "./kit-forms";
import { EASE_TRAVEL, FOCUS_RING, MOTION_COLOR, MOTION_FEEDBACK, enterMotion } from "./motion";

export interface AskQuestion {
	q: string;
	type: "radio" | "check";
	options: string[];
}

export interface AskLabels {
	skip: string;
	continue: string;
	send: string;
	customPlaceholder: string;
	sentMessage: string;
	reopen: string;
	startOver: string;
}

const DEFAULT_LABELS: AskLabels = {
	skip: "跳过",
	continue: "继续",
	send: "发送",
	customPlaceholder: "其他答案…",
	sentMessage: "答案已发送",
	reopen: "打开提问卡",
	startOver: "重新开始",
};

export interface AskCardProps {
	questions: AskQuestion[];
	labels?: Partial<AskLabels>;
	/** 索引 = 题序，值 = 选中的选项下标；自定义答案按题序单独带出。 */
	onSubmitted?: (answers: Record<number, number[]>, custom: Record<number, string>) => void;
	onAnswerChange?: (questionIndex: number, answer: number[]) => void;
	resettable?: boolean;
	testID?: string;
}

const AC_MOTION = {
	slide: 320,
	roll: 350,
	autoAdvance: 480,
	pill: 220,
} as const;

const AC_ROW_H = 30;
const AC_ROW_GAP = 4;
const AC_ROLL_H = 16;

const AC_CARD: ViewStyle = { width: "100%", maxWidth: 320, borderRadius: 20, overflow: "hidden" };
const AC_BODY: ViewStyle = { padding: 16 };
const AC_QUESTION: ViewStyle = { gap: 10 };
const AC_HEADING: TextStyle = { fontSize: 14, lineHeight: 20, fontWeight: "500", paddingRight: 34 };
const AC_OPTIONS: ViewStyle = { position: "relative", gap: AC_ROW_GAP };
const AC_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 6,
	height: AC_ROW_H,
	paddingHorizontal: 6,
	borderRadius: 8,
};
const AC_BOX: ViewStyle = { width: 16, height: 16, alignItems: "center", justifyContent: "center" };
const AC_OPTION_TEXT: TextStyle = { fontSize: 13, lineHeight: 18, flex: 1, minWidth: 0 };
/* 关闭钮 = Kit CloseButton（24×24 自带态），这里只负责绝对定位。 */
const AC_CLOSE: ViewStyle = {
	position: "absolute",
	right: 9,
	top: 9,
	zIndex: 1,
};
const AC_FOOTER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	paddingHorizontal: 16,
	paddingBottom: 16,
};
const AC_STEPS: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 4 };
const AC_NAV: ViewStyle = { width: 18, height: 18, alignItems: "center", justifyContent: "center", borderRadius: 5 };
const AC_COUNTER: TextStyle = { fontSize: 12, lineHeight: AC_ROLL_H, fontWeight: "500", fontVariant: ["tabular-nums"] };
const AC_ACTIONS: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 6 };
const AC_SENT: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 6,
	height: 30,
	paddingLeft: 4,
	paddingRight: 10,
	borderRadius: 999,
};
const AC_SENT_DOT: ViewStyle = { width: 18, height: 18, borderRadius: 999, alignItems: "center", justifyContent: "center" };
const AC_SENT_TEXT: TextStyle = { fontSize: 12.5, fontWeight: "500" };

/** 题号里程表：两行数字叠在 1em 高的窗口里，前进向上滚、后退向下滚。 */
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
		pair.set(forward ? { top: previous + 1, bottom: now + 1 } : { top: now + 1, bottom: previous + 1 });
		y.set(forward ? 0 : -AC_ROLL_H);
		void y.timing(forward ? -AC_ROLL_H : 0, { duration: AC_MOTION.roll, easing: EASE_TRAVEL });
	});

	return (
		<View style={{ flexDirection: "row", alignItems: "center", height: AC_ROLL_H }}>
			<View style={{ width: 20, height: AC_ROLL_H, overflow: "hidden" }}>
				<View style={{ transform: [{ translateY: y }] }}>
					<Text style={{ ...AC_COUNTER, color: T.muted }}>{`${pair().top}`}</Text>
					<Text style={{ ...AC_COUNTER, color: T.muted }}>{`${pair().bottom}`}</Text>
				</View>
			</View>
			<Text style={{ ...AC_COUNTER, color: T.muted }}>{` / ${props.total}`}</Text>
		</View>
	);
}

export function AskCard(props: AskCardProps) {
	const labels: AskLabels = { ...DEFAULT_LABELS, ...(props.labels ?? {}) };
	const still = reduceMotion();
	const questions = props.questions;
	const cardEnter = enterMotion(8, 380);
	const sentEnter = enterMotion(6, 260);

	const qi = signal(0);
	const answers = signal<Record<number, number[]>>({});
	const custom = signal<Record<number, string>>({});
	const sent = signal(false);
	const open = signal(true);
	const dir = signal(1);
	const hovered = signal<number | null>(null);

	const pillY = createAnimatedValue(0);
	const pillOpacity = createAnimatedValue(0);
	effect(() => {
		const h = hovered();
		if (h === null) {
			if (still) pillOpacity.set(0);
			else void pillOpacity.timing(0, { duration: 140, easing: "ease" });
			return;
		}
		const target = h * (AC_ROW_H + AC_ROW_GAP);
		if (still) {
			pillY.set(target);
			pillOpacity.set(1);
		} else {
			void pillY.timing(target, { duration: AC_MOTION.pill, easing: EASE_TRAVEL });
			void pillOpacity.timing(1, { duration: 140, easing: "ease" });
		}
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	const clearTimer = () => {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	};
	effect(() => () => clearTimer());

	const last = () => qi() === questions.length - 1;
	const picked = () => answers()[qi()] ?? [];
	const hasAnswer = () => picked().length > 0 || !!custom()[qi()]?.trim();

	const send = () => {
		clearTimer();
		props.onSubmitted?.(answers(), custom());
		sent.set(true);
	};

	const goTo = (next: number) => {
		clearTimer();
		const target = Math.min(Math.max(next, 0), questions.length - 1);
		if (target === qi()) return;
		dir.set(target > qi() ? 1 : -1);
		hovered.set(null);
		if (!still) {
			LayoutAnimation.configureNext({ duration: AC_MOTION.slide, update: { type: "easeInEaseOut" } });
		}
		qi.set(target);
	};

	const advance = () => {
		if (last()) send();
		else goTo(qi() + 1);
	};

	const toggle = (index: number) => {
		const question = questions[qi()];
		const current = answers()[qi()] ?? [];
		const next =
			question.type === "radio"
				? [index]
				: current.includes(index)
					? current.filter((item) => item !== index)
					: [...current, index];
		answers.update((all) => ({ ...all, [qi()]: next }));
		props.onAnswerChange?.(qi(), next);
		if (question.type === "radio") {
			custom.update((all) => ({ ...all, [qi()]: "" }));
			clearTimer();
			timer = setTimeout(() => {
				timer = undefined;
				if (last()) send();
				else goTo(qi() + 1);
			}, AC_MOTION.autoAdvance);
		}
	};

	const reset = () => {
		clearTimer();
		qi.set(0);
		answers.set({});
		custom.set({});
		sent.set(false);
		open.set(true);
		dir.set(1);
		hovered.set(null);
	};

	const skip = () => {
		if (last()) {
			clearTimer();
			open.set(false);
		} else goTo(qi() + 1);
	};

	return (
		<View testID={props.testID ?? "ask-card"} style={{ alignItems: "flex-start" }}>
			<If
				when={open()}
				else={
					/* 重新打开 = 套件幽灵档文字钮。 */
					<StyledButton label={labels.reopen} variant={4} size="sm" onPress={() => open.set(true)} />
				}
			>
				<If
					when={sent()}
					else={
						<View
							role="group"
							accessibilityLabel="提问卡"
							style={[
								AC_CARD,
								{ backgroundColor: T.surface, boxShadow: TShadow.surface },
								cardEnter.style,
							]}
						>
							{/* 关闭 = Kit CloseButton（自带悬停/按压/焦点态），外壳只定位。 */}
							<View style={AC_CLOSE}>
								<CloseButton label="关闭" onPress={() => open.set(false)} />
							</View>

							<View style={AC_BODY}>
								<Each of={[qi()]} key={(q) => q}>
									{() => {
										const enter = enterMotion(dir() * 12, AC_MOTION.slide);
										const question = questions[qi()];
										return (
											<View style={[AC_QUESTION, enter.style]}>
												<Text style={{ ...AC_HEADING, color: T.foreground }}>{question.q}</Text>
												<View style={AC_OPTIONS} onMouseLeave={() => hovered.set(null)}>
													<View
														style={{
															position: "absolute",
															left: 0,
															right: 0,
															top: 0,
															height: AC_ROW_H,
															borderRadius: 8,
															backgroundColor: T.hoverTint,
															opacity: pillOpacity,
															transform: [{ translateY: pillY }],
															pointerEvents: "none",
														}}
													/>
												<Each of={question.options} key="index">
													{/* 选项行保持手绘：套件 RadioGroup/CheckboxGroup 是表单字段
														语义，表达不了 hover 药丸高亮 + 单选自动前进这组交互
														（这正是本组件的签名），行内指示圈/方块一并自绘。 */}
													{(option, index) => {
															const i = index();
															const on = () => picked().includes(i);
															return (
																<View
																	onMouseEnter={() => hovered.set(i)}
																	onMouseLeave={() => hovered.set(null)}
																>
																	<Button
																		onPress={() => toggle(i)}
																		accessibilityLabel={option()}
																		style={{ ...AC_ROW, ...MOTION_FEEDBACK }}
																		hoverStyle={{}}
																		activeStyle={still ? {} : { transform: [{ scale: 0.99 }] }}
																		focusStyle={{ boxShadow: FOCUS_RING }}
																	>
																		<View
																			style={{
																				...AC_BOX,
																				borderRadius: question.type === "radio" ? 999 : 5,
																				backgroundColor: on() ? T.foreground : "transparent",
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
																						size={12}
																						color={on() ? T.surface : "transparent"}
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
																						transform: [{ scale: on() ? 1 : 0 }],
																						...MOTION_FEEDBACK,
																					}}
																				/>
																			</If>
																		</View>
																		<Text
																			style={{
																				...AC_OPTION_TEXT,
																				color: on() ? T.foreground : T.muted,
																				...MOTION_COLOR,
																			}}
																		>
																			{option()}
																		</Text>
																	</Button>
																</View>
															);
														}}
													</Each>
													<View
														onMouseEnter={() => hovered.set(question.options.length)}
														onMouseLeave={() => hovered.set(null)}
													>
													{/* 其他答案 = Kit Input（secondary 档：平底无影，离行内式最近）。
														回车经原生 onSubmit 透传提交，与页脚前进/提交同动作；用
														submitBehavior 而非拦按键，Shift+Return 换行才不会被吃掉。 */}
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
														placeholder={labels.customPlaceholder}
														secondary
													/>
													</View>
												</View>
											</View>
										);
									}}
								</Each>
							</View>

							<View style={AC_FOOTER}>
								<View style={AC_STEPS}>
									{/* 上一题/下一题保持手绘：18×18 的仪表级小钮，套件最小档
										StyledButton sm 也有 32——塞进来整个页脚会胖一圈。 */}
									<Button
										onPress={() => {
											if (qi() > 0) goTo(qi() - 1);
										}}
										accessibilityLabel="上一题"
										style={{ ...AC_NAV, ...MOTION_FEEDBACK, opacity: qi() > 0 ? 1 : 0.3 }}
										hoverStyle={qi() > 0 ? { backgroundColor: T.hoverTint } : {}}
										activeStyle={qi() > 0 && !still ? { transform: [{ scale: 0.95 }] } : {}}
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
										style={{ ...AC_NAV, ...MOTION_FEEDBACK, opacity: last() ? 0.3 : 1 }}
										hoverStyle={last() ? {} : { backgroundColor: T.hoverTint }}
										activeStyle={!last() && !still ? { transform: [{ scale: 0.95 }] } : {}}
										focusStyle={last() ? {} : { boxShadow: FOCUS_RING }}
									>
										<Icons name="chevron-down" size={14} color={T.muted} />
									</Button>
								</View>

								<View style={AC_ACTIONS}>
									<StyledButton label={labels.skip} variant={4} size="sm" onPress={skip} />
									{/* 继续/发送 = 套件主档：禁用（没答）与按压反馈都在套件里，
										原来手写的 ⏎ 提示砍掉（StyledButton 无尾槽）。 */}
									<StyledButton
										label={() => (last() ? labels.send : labels.continue)}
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
					<View style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, sentEnter.style]}>
						<View style={{ ...AC_SENT, backgroundColor: T.successSoft }}>
							<View style={{ ...AC_SENT_DOT, backgroundColor: T.success }}>
								<Icons name="check" size={11} color="#ffffff" strokeWidth={3} />
							</View>
							<Text style={{ ...AC_SENT_TEXT, color: T.successSoftFg }}>{labels.sentMessage}</Text>
						</View>
						<If when={props.resettable !== false}>
							{/* 重新开始 = 套件幽灵档。 */}
							<StyledButton label={labels.startOver} variant={4} size="sm" onPress={reset} />
						</If>
					</View>
				</If>
			</If>
		</View>
	);
}

const DEMO_QUESTIONS: AskQuestion[] = [
	{
		q: "首批要上几种口味？",
		type: "radio",
		options: ["三种（核心线）", "五种（全系列）", "只做一款招牌"],
	},
	{
		q: "要备哪些配料？",
		type: "check",
		options: ["巧克力豆", "华夫脆", "彩糖粒"],
	},
	{
		q: "先进哪个渠道？",
		type: "radio",
		options: ["餐车", "商超冷柜", "冰淇淋店"],
	},
];

export function AskCardDemo() {
	return (
		<View style={{ alignItems: "flex-start" }}>
			<AskCard questions={DEMO_QUESTIONS} testID="ask-card" />
		</View>
	);
}

// RecommendationCard —— 推荐卡：卡里给一条推荐，抽屉可换候选，主动作确认。
//
// 复刻自外部设计稿（React + Tailwind），落到 NSH（[nsh.dev](https://nsh.dev/)）
// 时只有能力边界上的差异：
// 1. 没有 CSS / DOM（AGENTS.md 铁律 3 / 7）：圆角 / 影 / 内距逐条翻成内联
//    `ViewStyle`，颜色一律走 kit 令牌（`T`），深浅色一起翻。
// 2. 抽屉展开原稿走 `grid-template-rows: 0fr → 1fr`；NSH 没有 grid，容器高度
//    交给宿主 `LayoutAnimation`（240ms easeInEaseOut），内容用 `enterMotion` 淡入。
// 3. 换候选时正文重挂 —— 与 WeatherCard 切预报日同一手法（`Each of={[key]}`）。
// 4. 正文里的行内小标签（原稿的 EntityChip / ValuePill）由调用方用 Kit 的
//    `Chip` 自己组合；本组件只管卡、抽屉与脚注。开「减少动态效果」时全部直切。
//
// 规格（桌面档）：卡宽上限 380、圆角 24、surface 底 + surface 影；
// 正文区 p 16，标题 14/20 medium，正文 13/21、前景 75%、最小高 44；
// 抽屉一条 border-top 分隔线 + p 8，行最小高 32、圆角 16、悬停 defaultSoft；
// 脚注 px 16 pb 16：左「三格信号条 + 档位名」，右「备选钮 + 主动作」。
// 信号条三格各宽 4 高 10 圆角 999 间距 2，点亮数 = signal（0–3）。

import {
	LayoutAnimation,
	Text,
	View,
	reduceMotion,
	signal,
	type JSX,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { enterMotion, FOCUS_RING, MOTION_COLOR, MOTION_FEEDBACK } from "./motion";
import { StyledButton, T } from "./kit";

/** 信号条的语义色档；实际色值在读取时按当前主题解析。 */
export type RecommendationTone = "success" | "warning" | "danger" | "accent" | "muted";

const toneOf = (tone: RecommendationTone): string => {
	const palette: Record<RecommendationTone, string> = {
		success: T.success,
		warning: T.warning,
		danger: T.danger,
		accent: T.accent,
		muted: T.muted,
	};
	return palette[tone];
};

export interface RecommendationOption {
	/** 候选标识（换选中项时正文重挂的 key）。 */
	key: string;
	/** 正文：字符串按正文样式渲染；元素原样放进正文区（行内标签由调用方组合）。 */
	body: JSX.Element | string;
	/** 抽屉里的一行短句。 */
	short: string;
	/** 信号强度 0–3，点亮几格。 */
	signal: number;
	/** 信号条色档，缺省 muted。 */
	tone?: RecommendationTone;
	/** 档位名（高置信 / 待复核 / 无信号）。 */
	label: string;
	/** 主动作文案。 */
	cta: string;
	/** 主动作档位（`BUTTON_VARIANTS` 下标），缺省 0「主要」。 */
	ctaVariant?: number;
}

export interface RecommendationLabels {
	/** 备选钮文案。 */
	alternatives: string;
	/** 抽屉小标题。 */
	otherOptions: string;
	/** 已采纳态文案。 */
	accepted: string;
}

const DEFAULT_LABELS: RecommendationLabels = {
	alternatives: "备选方案",
	otherOptions: "其他方案",
	accepted: "已采纳",
};

export interface RecommendationCardProps {
	title: string;
	/** 候选清单；空表示只出标题（任务已决的审批）。 */
	options?: RecommendationOption[];
	/** 无候选时的一句补充说明。 */
	note?: string;
	labels?: Partial<RecommendationLabels>;
	/** 主动作触发：宿主据此下发意图，卡不替宿主做决定。 */
	onAccept?: (option: RecommendationOption) => void;
	/** 主动作点后是否进入「已采纳」态；结果由宿主处置时传 false。 */
	markAccepted?: boolean;
	initialSelected?: number;
	testID?: string;
}

// ---------------------------------------------------------------------------
// 静态几何：主题色一律在 JSX 里现读，深浅色切换才会跟着变
// ---------------------------------------------------------------------------

const RC_CARD: ViewStyle = {
	width: "100%",
	maxWidth: 380,
	borderRadius: 24,
	overflow: "hidden",
	boxShadow:
		"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
};

const RC_BODY: ViewStyle = { padding: 16, gap: 6 };
const RC_MIN: ViewStyle = { minHeight: 44 };
const RC_TITLE: TextStyle = { fontSize: 14, lineHeight: 20, fontWeight: "500" };
const RC_TEXT: TextStyle = { fontSize: 13, lineHeight: 21 };
const RC_NOTE: TextStyle = { fontSize: 13, lineHeight: 20 };

const RC_DIVIDER: ViewStyle = { height: 1 };
const RC_DRAWER: ViewStyle = { paddingHorizontal: 8, paddingVertical: 8 };
const RC_DRAWER_TITLE: TextStyle = {
	fontSize: 11,
	lineHeight: 16,
	fontWeight: "500",
	paddingHorizontal: 6,
	paddingBottom: 4,
};

const RC_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	width: "100%",
	minHeight: 32,
	paddingHorizontal: 6,
	paddingVertical: 6,
	borderRadius: 16,
};

const RC_ROW_TEXT: TextStyle = { flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 17, numberOfLines: 1 };
const RC_ROW_TAG: TextStyle = { fontSize: 11, lineHeight: 15, flexShrink: 0 };

const RC_FOOTER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	paddingHorizontal: 16,
	paddingBottom: 16,
};

const RC_FOOT_LEFT: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 8 };
const RC_FOOT_LABEL: TextStyle = { fontSize: 12.5, lineHeight: 17, fontWeight: "500" };
const RC_FOOT_RIGHT: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 8 };

const RC_METER: ViewStyle = { flexDirection: "row", alignItems: "flex-end", gap: 2 };
const RC_BAR: ViewStyle = { width: 4, height: 10, borderRadius: 999 };

// ---------------------------------------------------------------------------
// 三格信号条
// ---------------------------------------------------------------------------

/** 点亮数 = signal（0–3）；未点亮那几格走分隔线色。 */
function Meter(props: { signal: number; tone: RecommendationTone }) {
	return (
		<View style={RC_METER}>
			<Each of={[0, 1, 2]} key={(bar) => bar}>
				{(bar) => (
					<View
						style={{
							...RC_BAR,
							...MOTION_COLOR,
							backgroundColor: bar() < props.signal ? toneOf(props.tone) : T.separatorTertiary,
						}}
					/>
				)}
			</Each>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function RecommendationCard(props: RecommendationCardProps) {
	const labels: RecommendationLabels = { ...DEFAULT_LABELS, ...(props.labels ?? {}) };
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
			LayoutAnimation.configureNext({ duration: 240, update: { type: "easeInEaseOut" } });
		}
		open.update((current) => !current);
	};

	const confirm = () => {
		props.onAccept?.(active());
		if (props.markAccepted !== false) accepted.set(true);
	};

	return (
		<View
			testID={props.testID ?? "recommendation-card"}
			role="group"
			accessibilityLabel={props.title}
			style={{ ...RC_CARD, backgroundColor: T.surface }}
		>
			<View style={RC_BODY}>
				<Text style={{ ...RC_TITLE, color: T.foreground }}>{props.title}</Text>

				{/* 无候选（任务已决的审批）：只出一句话 */}
				<If when={options.length === 0}>
					<If when={!!props.note}>
						<Text style={{ ...RC_NOTE, color: T.muted }}>{props.note ?? ""}</Text>
					</If>
				</If>

				{/* 正文：换候选时重挂，入场动效才有因 */}
				<If when={options.length > 0}>
					<Each of={[active().key]} key={(key) => key}>
						{() => {
							const enter = enterMotion(4, 180);
							const body = active().body;
							return (
								<View style={[RC_MIN, enter.style]}>
									<If
										when={typeof body === "string"}
										else={body as JSX.Element}
									>
										<Text style={{ ...RC_TEXT, color: T.foreground, opacity: 0.75 }}>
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
				<View style={{ ...RC_DIVIDER, backgroundColor: T.surfaceSeparator }} />
				<If when={open()}>
					<View style={{ ...RC_DRAWER, backgroundColor: T.surface }}>
						<Text style={{ ...RC_DRAWER_TITLE, color: T.muted }}>{labels.otherOptions}</Text>
						<Each of={others()} key={(entry) => entry.option.key}>
							{(entry) => {
								const enter = enterMotion(4, 200);
								const option = () => entry().option;
								return (
									<View style={enter.style}>
										<Button
											onPress={() => pick(entry().i)}
											accessibilityLabel={`${option().short}，${option().label}`}
											style={{ ...RC_ROW, ...MOTION_FEEDBACK }}
											hoverStyle={{ backgroundColor: T.defaultSoft }}
											activeStyle={still ? {} : { transform: [{ scale: 0.995 }] }}
											focusStyle={{ boxShadow: FOCUS_RING }}
										>
											<Meter signal={option().signal} tone={option().tone ?? "muted"} />
											<Text style={{ ...RC_ROW_TEXT, color: T.foreground }}>
												{option().short}
											</Text>
											<Text style={{ ...RC_ROW_TAG, color: T.muted }}>{option().label}</Text>
										</Button>
									</View>
								);
							}}
						</Each>
					</View>
				</If>
			</If>

			<If when={options.length > 0}>
				<View style={RC_FOOTER}>
					<View style={RC_FOOT_LEFT}>
						<Meter signal={active().signal} tone={active().tone ?? "muted"} />
						<Text style={{ ...RC_FOOT_LABEL, color: T.foreground, opacity: 0.75 }}>
							{active().label}
						</Text>
					</View>

					<View style={RC_FOOT_RIGHT}>
						<If when={options.length > 1}>
							<StyledButton
								label={labels.alternatives}
								variant={2}
								size="sm"
								onPress={toggleOpen}
							/>
						</If>
						<StyledButton
							label={() => (accepted() ? labels.accepted : active().cta)}
							variant={active().ctaVariant ?? 0}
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
				</View>
			</If>
		</View>
	);
}

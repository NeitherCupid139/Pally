// CreateAssistantCard —— 创建助理引导卡片（波浪式动态 Bot 头像气泡群）。
//
// 视觉结构：
// - small（300 × 300）：上方错落排布 7 个圆润柔和的 Bot 头像气泡（顶部边缘自然裁切），
//   下方左对齐标题、简短说明与蓝色「创建助理 >」操作链接。
// - medium（600 × 300）：双栏布局——左栏文案与操作，右栏 9 个动态 Bot 头像气泡群。
//
// 行波（Traveling Wave）动效：
// - 以每个气泡的圆心坐标 (cx, cy) 向对角波向向量 (cos θ, sin θ) 投影并归一化到 u ∈ [0, 1]；
// - 每一轮换装由一道沿对角线扫过的行波驱动：各气泡按 delay = u * sweepMs 依次迎来波峰微胀 →
//   顺势收拢至波谷 → 在波谷切换全新不重复的 Bot 肖像、表情、粉彩底色与能力角标 → 借波势弹性回弹；
// - 点击任意气泡则以该气泡为中心向外发起一道同心涟漪波（按欧氏距离计算相位延迟）；
// - 自动尊重系统「减少动态效果」（reduceMotion）。

import {
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedValue,
} from "nsh";
import { Icons, type IconsName } from "../Icons";
import type { AgentFacePortrait } from "./agent-face";
import { AGENT_FACE_STATES, type AgentFaceMood, type AgentFaceState } from "./agent-face-eyes";
import { AgentHead3D } from "./agent-head-3d";
import { AGENT_CHARACTER_IDS } from "./agent-head-characters";
import { FOCUS_RING, MOTION_FEEDBACK, TEase } from "./motion";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface CreateAssistantCardProps {
	/** 卡片尺寸：small（300 × 300）或 medium（600 × 300）。 */
	size?: WidgetSizeInput;
	/** @deprecated 已切换为多色 3D 物件头像，保留可选字段以兼容旧调用方。 */
	portraits?: readonly AgentFacePortrait[];
	/** 主标题。 */
	title?: string;
	/** 辅助说明文案。 */
	description?: string;
	/** 底部操作链接文案。 */
	actionLabel?: string;
	/** 点击「创建助理」操作时的回调。 */
	onAction?: () => void;
	/** 两轮波浪之间的间隔（ms），默认 3600ms。 */
	intervalMs?: number;
	/** 波浪扫过整组气泡的耗时（ms），默认 520ms。 */
	sweepMs?: number;
	testID?: string;
}

interface BubbleSlot {
	x: number;
	y: number;
	d: number;
	/** 是否挂能力角标（被边缘大幅裁切的顶角气泡不挂，保持视觉干净）。 */
	badge: boolean;
}

interface BubbleState {
	portraitIndex: number;
	state: AgentFaceState;
	mood: AgentFaceMood;
	tint: string;
	badgeBg: string;
	badgeIcon: IconsName;
}

/** 柔和粉彩气泡底色池（薄荷绿 / 暖黄 / 淡紫 / 天蓝 / 柔桃 / 浅粉）。 */
const BUBBLE_TINTS = [
	"#BDF0A8",
	"#FFE15A",
	"#E2D6FF",
	"#A9E0FF",
	"#FFD4A8",
	"#FFC8DC",
	"#C4F2E3",
	"#D6E4FF",
] as const;

/** 助理能力角标池（白描边圆徽标，贴在气泡右下角）。 */
const BADGE_POOL: readonly { bg: string; icon: IconsName }[] = [
	{ bg: "#0A84FF", icon: "sparkles" },
	{ bg: "#FF9500", icon: "mail" },
	{ bg: "#3B5BDB", icon: "calendar" },
	{ bg: "#22A355", icon: "check" },
	{ bg: "#AF52DE", icon: "code" },
	{ bg: "#FF3B30", icon: "bell" },
	{ bg: "#0EA5E9", icon: "globe" },
	{ bg: "#1C1C1E", icon: "terminal" },
];

/** small（300 × 300）上方气泡区布局（高 156px，顶部边缘自然裁切）。 */
const SMALL_SLOTS: readonly BubbleSlot[] = [
	{ x: 74, y: -30, d: 56, badge: true },
	{ x: 202, y: -32, d: 54, badge: true },
	{ x: 270, y: -12, d: 50, badge: false },
	{ x: 54, y: 34, d: 70, badge: true },
	{ x: 136, y: 2, d: 66, badge: true },
	{ x: 218, y: 22, d: 64, badge: true },
	{ x: 138, y: 74, d: 72, badge: true },
];

/** medium（600 × 300）右侧气泡区布局（320 × 300，顶部与右侧边缘自然裁切）。 */
const MEDIUM_SLOTS: readonly BubbleSlot[] = [
	{ x: 24, y: -34, d: 66, badge: true },
	{ x: 132, y: -36, d: 64, badge: true },
	{ x: 234, y: -24, d: 66, badge: false },
	{ x: 10, y: 56, d: 84, badge: true },
	{ x: 110, y: 36, d: 80, badge: true },
	{ x: 212, y: 56, d: 82, badge: true },
	{ x: 50, y: 164, d: 82, badge: true },
	{ x: 156, y: 140, d: 90, badge: true },
	{ x: 262, y: 166, d: 74, badge: false },
];

/** 波浪传播角：约 35°（从左上角斜向右下角扫过）。 */
const WAVE_ANGLE_RAD = (35 * Math.PI) / 180;

function slotCenter(slot: BubbleSlot): [number, number] {
	return [slot.x + slot.d / 2, slot.y + slot.d / 2];
}

/** 计算每个气泡沿指定方向角的归一化波相位 u ∈ [0, 1]。 */
function directionalWavePhases(slots: readonly BubbleSlot[], angleRad: number): number[] {
	const cos = Math.cos(angleRad);
	const sin = Math.sin(angleRad);
	const raw = slots.map((slot) => {
		const [cx, cy] = slotCenter(slot);
		return cx * cos + cy * sin;
	});
	const min = Math.min(...raw);
	const max = Math.max(...raw);
	const span = Math.max(1, max - min);
	return raw.map((p) => (p - min) / span);
}

/** 计算以指定气泡为震源的径向涟漪相位 u ∈ [0, 1]。 */
function radialWavePhases(slots: readonly BubbleSlot[], originIdx: number): number[] {
	const [ox, oy] = slotCenter(slots[originIdx]!);
	const raw = slots.map((slot) => {
		const [cx, cy] = slotCenter(slot);
		return Math.hypot(cx - ox, cy - oy);
	});
	const max = Math.max(1, ...raw);
	return raw.map((d) => d / max);
}

/** 气泡换装时的脸：六个上游状态轮转，完成那张带开心弧。 */
const BUBBLE_FACES: readonly { state: AgentFaceState; mood: AgentFaceMood }[] = AGENT_FACE_STATES.map(
	(state) => ({ state, mood: state === "done" ? "happy" : "neutral" }),
);
function pickFace(seed: number): { state: AgentFaceState; mood: AgentFaceMood } {
	return BUBBLE_FACES[seed % BUBBLE_FACES.length] ?? BUBBLE_FACES[0]!;
}

function BubbleNode(props: {
	slot: BubbleSlot;
	state: () => BubbleState;
	scale: AnimatedValue;
	opacity: AnimatedValue;
	onPop: () => void;
}) {
	const { slot } = props;
	const badgeSize = Math.round(Math.max(20, Math.min(28, slot.d * 0.34)));
	const badgeIconSize = Math.round(badgeSize * 0.52);
	const faceSize = Math.round(slot.d * 0.88);

	return (
		<View
			role="button"
			accessibilityLabel="触发气泡波浪换装"
			onPress={props.onPop}
			style={{
				position: "absolute",
				left: slot.x,
				top: slot.y,
				width: slot.d,
				height: slot.d,
				opacity: props.opacity,
				transform: [{ scale: props.scale }],
				cursor: "pointer",
			}}
		>
			<View
				style={{
					width: slot.d,
					height: slot.d,
					borderRadius: slot.d / 2,
					backgroundColor: props.state().tint,
					overflow: "hidden",
					alignItems: "center",
					justifyContent: "center",
					boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
				}}
			>
				<AgentHead3D
					size={faceSize}
					character={AGENT_CHARACTER_IDS[props.state().portraitIndex % AGENT_CHARACTER_IDS.length]}
					state={props.state().state}
					mood={props.state().mood}
					animated={false}
					interactive={false}
				/>
			</View>
			<If when={slot.badge}>
				<View
					style={{
						position: "absolute",
						right: -2,
						bottom: -2,
						width: badgeSize,
						height: badgeSize,
						borderRadius: badgeSize / 2,
						backgroundColor: props.state().badgeBg,
						borderWidth: 2.5,
						borderColor: "#FFFFFF",
						alignItems: "center",
						justifyContent: "center",
						boxShadow: "0 2px 6px rgba(0,0,0,0.14)",
					}}
				>
					<Icons name={props.state().badgeIcon} size={badgeIconSize} color="#FFFFFF" strokeWidth={2.4} />
				</View>
			</If>
		</View>
	);
}

export function CreateAssistantCard(props: CreateAssistantCardProps) {
	const medium = isMediumWidget(props.size);
	const slots = medium ? MEDIUM_SLOTS : SMALL_SLOTS;
	const portraitCount = AGENT_CHARACTER_IDS.length;
	const still = reduceMotion();
	const defaultPhases = directionalWavePhases(slots, WAVE_ANGLE_RAD);

	// 每个槽位独立维护当前展示的 Bot 形象与动画值
	const slotStates = slots.map((_, i) =>
		signal<BubbleState>({
			portraitIndex: i % portraitCount,
			...pickFace(i * 3),
			tint: BUBBLE_TINTS[i % BUBBLE_TINTS.length]!,
			badgeBg: BADGE_POOL[i % BADGE_POOL.length]!.bg,
			badgeIcon: BADGE_POOL[i % BADGE_POOL.length]!.icon,
		}),
	);
	const scales = slots.map(() => createAnimatedValue(1));
	const opacities = slots.map(() => createAnimatedValue(1));
	const timers = new Set<ReturnType<typeof setTimeout>>();

	let waveEpoch = 0;
	let waveRunning = false;

	const schedule = (fn: () => void, ms: number) => {
		const id = setTimeout(() => {
			timers.delete(id);
			fn();
		}, ms);
		timers.add(id);
	};

	/** 为整轮波浪预计算一套全新且互不重复的 Bot 形象组合（保证每个槽位都换新面孔）。 */
	const buildNextWaveStates = (): BubbleState[] => {
		waveEpoch += 1;
		const offset = (waveEpoch * 5) % portraitCount;
		const prevPortraits = slotStates.map((s) => s().portraitIndex);
		const used = new Set<number>();

		return slots.map((_, i) => {
			const prev = slotStates[i]!();
			let candidate = (offset + i) % portraitCount;
			for (let step = 0; step < portraitCount; step++) {
				const pick = (offset + i + step) % portraitCount;
				if (!used.has(pick) && (portraitCount <= slots.length || pick !== prevPortraits[i])) {
					candidate = pick;
					break;
				}
			}
			used.add(candidate);

			const tintIdx = (waveEpoch * 3 + i) % BUBBLE_TINTS.length;
			const nextTint =
				BUBBLE_TINTS[tintIdx] === prev.tint
					? BUBBLE_TINTS[(tintIdx + 1) % BUBBLE_TINTS.length]!
					: BUBBLE_TINTS[tintIdx]!;
			const badge = BADGE_POOL[(waveEpoch * 2 + i) % BADGE_POOL.length]!;
			return {
				portraitIndex: candidate,
				...pickFace(waveEpoch * 7 + i * 3),
				tint: nextTint,
				badgeBg: badge.bg,
				badgeIcon: badge.icon,
			};
		});
	};

	/** 发起一道扫过整组气泡的行波或同心涟漪波。 */
	const triggerWave = (phases: readonly number[]) => {
		if (waveRunning || portraitCount <= 1) return;
		const nextStates = buildNextWaveStates();

		if (still) {
			nextStates.forEach((st, i) => slotStates[i]!.set(st));
			return;
		}

		waveRunning = true;
		const sweepMs = props.sweepMs ?? 520;
		const dipMs = 280;
		const riseMs = 460;

		slots.forEach((_, i) => {
			const delay = Math.round((phases[i] ?? 0) * sweepMs);
			const sc = scales[i]!;
			const op = opacities[i]!;

			schedule(() => {
				// 1. 波峰轻胀再顺势收拢至波谷（避免生硬突然消失）
				void sc.keyframes([1, 1.12, 0.22], {
					duration: dipMs,
					easing: TEase.inOut,
				});
				void op.keyframes([1, 1, 0.14], {
					duration: dipMs - 20,
					easing: TEase.inOut,
				});

				// 2. 波谷处静默替换为新 Bot 形象，再借波势弹性舒展回弹
				schedule(() => {
					slotStates[i]!.set(nextStates[i]!);
					void sc.keyframes([0.22, 1.1, 0.97, 1], {
						duration: riseMs,
						easing: TEase.smoothOut,
					});
					void op.timing(1, {
						duration: 240,
						easing: TEase.out,
					});
				}, dipMs - 10);
			}, delay);
		});

		schedule(() => {
			waveRunning = false;
		}, sweepMs + dipMs + riseMs + 60);
	};

	// 定时沿对角方向扫过一道波浪（首轮稍作停顿后启动，让初见画面先稳定呈现）
	effect(() => {
		if (still || portraitCount <= 1) return;
		const period = props.intervalMs ?? 3600;
		const firstTimer = setTimeout(() => {
			timers.delete(firstTimer);
			triggerWave(defaultPhases);
		}, 1400);
		timers.add(firstTimer);

		const interval = setInterval(() => {
			triggerWave(defaultPhases);
		}, period);

		return () => {
			clearInterval(interval);
			for (const t of timers) clearTimeout(t);
			timers.clear();
		};
	});

	const title = () => props.title ?? "创建你的专属助理";
	const description = () =>
		props.description ??
		(medium
			? "自由挑选形象、设定职责与常用应用，马上开始为你处理日程、邮件与各种待办。"
			: "挑个形象、定好职责与常用应用，马上开始帮你打理日常琐事。");
	const actionLabel = () => props.actionLabel ?? "创建助理";

	const actionLink = (
		<View
			role="button"
			accessibilityLabel={actionLabel()}
			onPress={() => props.onAction?.()}
			style={{
				alignSelf: "flex-start",
				flexDirection: "row",
				alignItems: "center",
				gap: 3,
				paddingVertical: 4,
				paddingHorizontal: 2,
				borderRadius: 8,
				cursor: "pointer",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ opacity: 0.72 }}
			activeStyle={{ transform: [{ scale: 0.97 }] }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<Text
				style={{
					fontSize: medium ? 14.5 : 13.5,
					fontWeight: "600",
					color: "#0890FF",
					letterSpacing: -0.1,
				}}
			>
				{actionLabel()}
			</Text>
			<Icons name="chevron-right" size={medium ? 15 : 14} color="#0890FF" strokeWidth={2.4} />
		</View>
	);

	const bubbleCluster = (
		<View
			style={{
				position: "relative",
				overflow: "hidden",
				...(medium ? { flex: 1, height: 300 } : { width: "100%", height: 156 }),
			}}
		>
			{slots.map((slot, i) => (
				<BubbleNode
					slot={slot}
					state={() => slotStates[i]!()}
					scale={scales[i]!}
					opacity={opacities[i]!}
					onPop={() => triggerWave(radialWavePhases(slots, i))}
				/>
			))}
		</View>
	);

	return (
		<View
			testID={props.testID}
			style={[
				widgetFrameStyle(props.size),
				{
					borderRadius: 28,
					backgroundColor: "#FFFFFF",
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.06)",
					boxShadow: "0 12px 36px -14px rgba(0,0,0,0.14), 0 1px 4px rgba(0,0,0,0.04)",
					flexDirection: medium ? "row" : "column",
				},
			]}
		>
			{medium ? (
				<>
					<View
						style={{
							width: 280,
							height: "100%",
							paddingLeft: 28,
							paddingRight: 16,
							paddingVertical: 28,
							justifyContent: "space-between",
						}}
					>
						<View
							style={{
								alignSelf: "flex-start",
								flexDirection: "row",
								alignItems: "center",
								gap: 5,
								paddingHorizontal: 10,
								paddingVertical: 5,
								borderRadius: 999,
								backgroundColor: "rgba(8,144,255,0.09)",
							}}
						>
							<Icons name="sparkles" size={12} color="#0890FF" strokeWidth={2.2} />
							<Text style={{ fontSize: 11.5, fontWeight: "600", color: "#0890FF" }}>
								Pally 助理
							</Text>
						</View>

						<View style={{ gap: 10 }}>
							<Text
								style={{
									fontSize: 23,
									fontWeight: "700",
									lineHeight: 29,
									letterSpacing: -0.5,
									color: "#050505",
								}}
							>
								{title()}
							</Text>
							<Text
								style={{
									fontSize: 13.5,
									lineHeight: 20,
									color: "rgba(0,0,0,0.52)",
								}}
							>
								{description()}
							</Text>
						</View>

						{actionLink}
					</View>
					{bubbleCluster}
				</>
			) : (
				<>
					{bubbleCluster}
					<View
						style={{
							flex: 1,
							paddingHorizontal: 22,
							paddingTop: 2,
							paddingBottom: 20,
							justifyContent: "flex-end",
							gap: 6,
						}}
					>
						<Text
							style={{
								fontSize: 19,
								fontWeight: "700",
								lineHeight: 24,
								letterSpacing: -0.4,
								color: "#050505",
							}}
						>
							{title()}
						</Text>
						<Text
							style={{
								fontSize: 12.5,
								lineHeight: 18,
								color: "rgba(0,0,0,0.52)",
								numberOfLines: 2,
							}}
						>
							{description()}
						</Text>
						<View style={{ paddingTop: 4 }}>{actionLink}</View>
					</View>
				</>
			)}
		</View>
	);
}

// SnapshotToolbar —— transitions.dev Community 的 "Snapshot Toolbar" 复刻
// （https://transitions.dev/studio.html?id=clE2LSYT73E）。
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时，下面这些是仓库现状决定的
// 适配（与 `kit-weather.tsx` / `kit-crypto.tsx` 同一条路径），不是对原组件动效的简化：
//  1. 没有 CSS / DOM：样式是内联 `ViewStyle`；一次性过渡换成
//     `createAnimatedValue().timing()`，按下 / 悬停走 `activeStyle` / `hoverStyle` 与
//     `transitionProperty`；`prefers-reduced-motion` 走 NSH 的 `reduceMotion()`。
//  2. `filter` 不参与原生过渡（`transition_properties` 里 0 位）：图标交换与字母变形的
//     blur 用「清晰层 + 模糊层交叉淡入」叠出来；颜色过渡用两枚静态色图标交叉淡入
//     （`Icons.color` 是静态字符串，不能补间），与 kit-weather 的标签图标同一做法。
//  3. `width` 不能绑动画节点：模式胶囊的三个 tab 等宽 40，宽度恒定、只补间
//     `translateX`；文字变形的宽度交给宿主 `LayoutAnimation`（240ms，带 shrink delay）。
//  4. 工具提示的宽度/位移：外层补间 `translateX`（160ms），内层用 `translate: "-50% 0"`
//     以自身宽度居中，宽度变化交给 `LayoutAnimation`（160ms 具名曲线，同 C-74 的先例）。
//  5. `--stage-*` 映射到 Pally 令牌（`SN_STAGE`）。工具条的深色 chrome（#151515 底、
//     白色前景、蓝色 Snap）由同一批令牌派生（`SN`）；黑色 backdrop 是原示例的舞台，
//     在这里落成一块局部深色舞台（不是全屏 fixed），画廊才能正常展示。
//  6. 图标用仓库已钉住的 lucide 子集（`icons-used.ts`，140 个）。原示例的
//     app-window / square-dashed / scan 等字形不在其中，而重跑图标生成器需要联网；
//     这里取最接近的 monitor / square / focus / maximize-2 / pointer，形状语义不变。
//  7. 组件只做展示与本地状态；`onSnap` / `onModeChange` / `onClose` 交给调用方。
//
// 原 CSS 的 `@motion` 契约（数值逐条落地在 `SN_MOTION` / `SN_EASE`）：
//   [Mode pill] 250ms / cubic-bezier(0.22,1,0.36,1)
//   [Menu open] 250ms / 同曲线 / scale .97→1；[Menu close] 150ms / scale .99
//   [Label morph] 180ms / 同曲线 / rise 3px / blur 2px / stagger 35ms / resize 240ms /
//                 shrink lag 60ms
//   [Icon swap] 250ms / ease-in-out / start scale .25 / blur 2px
//   [Tooltip] in 150ms ease-out delay 80ms / out 50ms ease-out / scale .98 / travel 160ms
//   [Button press] 150ms / cubic-bezier(0.22,1,0.36,1)（close .95 / mode .95 / opt .97 / cap .97）

import {
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type AnimatedValue,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons, type IconsName } from "../Icons";
import { T } from "./kit";

// ---------------------------------------------------------------------------
// 动效常量
// ---------------------------------------------------------------------------

type SnBezier = [number, number, number, number];

export const SN_EASE = {
	/** cubic-bezier(0.22, 1, 0.36, 1) —— tabs / dropdown / morph / press / tooltip move */
	smoothOut: [0.22, 1, 0.36, 1] as SnBezier,
	/** CSS ease-in-out —— icon swap */
	easeInOut: [0.42, 0, 0.58, 1] as SnBezier,
	/** CSS ease-out —— tooltip in / out */
	easeOut: [0, 0, 0.58, 1] as SnBezier,
} as const;

export const SN_MOTION = {
	tabsDur: 250,
	tabsEase: SN_EASE.smoothOut,
	menuOpenDur: 250,
	menuCloseDur: 150,
	menuPreScale: 0.97,
	menuClosingScale: 0.99,
	menuEase: SN_EASE.smoothOut,
	morphDur: 180,
	morphResizeDur: 240,
	morphBlur: 2,
	morphStagger: 35,
	morphRise: 3,
	morphShrinkLag: 60,
	morphEase: SN_EASE.smoothOut,
	iconSwapDur: 250,
	iconSwapBlur: 2,
	iconSwapStartScale: 0.25,
	iconSwapEase: SN_EASE.easeInOut,
	pressScale: 0.99,
	pressDur: 150,
	pressEase: SN_EASE.smoothOut,
	ttInDur: 150,
	ttOutDur: 50,
	ttScale: 0.98,
	ttDelay: 80,
	ttMoveDur: 160,
	ttMoveEase: SN_EASE.smoothOut,
	ttInEase: SN_EASE.easeOut,
	ttOutEase: SN_EASE.easeOut,
	/** Snap 结果停留 1.6s 后自动回到 Snap。 */
	snapHold: 1600,
} as const;

// ---------------------------------------------------------------------------
// 主题映射：--stage-* → Pally 令牌
// ---------------------------------------------------------------------------

/** 原组件外部的七个舞台变量，映射到 `kit.tsx::T`。 */
export const SN_STAGE = {
	/** --stage-bg */
	bg: T.background,
	/** --stage-fg */
	fg: T.foreground,
	/** --stage-muted */
	muted: T.muted,
	/** --stage-border */
	border: T.border,
	/** --stage-surface */
	surface: T.surface,
	/** --stage-accent */
	accent: T.accent,
	/** --stage-on-accent */
	onAccent: T.accentFg,
} as const;

function hexRgb(hex: string): [number, number, number] {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function alpha(hex: string, a: number): string {
	const [r, g, b] = hexRgb(hex);
	return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function mix(a: string, b: string, t: number): string {
	const [ar, ag, ab] = hexRgb(a);
	const [br, bg, bb] = hexRgb(b);
	const c = (x: number, y: number) => Math.round(x + (y - x) * t);
	return `#${[c(ar, br), c(ag, bg), c(ab, bb)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** 工具条 chrome 的配色（原 CSS 的深色常量，全部换成令牌派生）。 */
const SN = {
	/** 原 `.backdrop` 的纯黑舞台 */
	stage: "#000000",
	/** `.bar` / `.close` 的 #151515 → eclipse */
	bar: T.foreground,
	/** 工具条前景 #fff → snow */
	fg: T.accentFg,
	/** rgba(255,255,255,.5) */
	muted: alpha(T.accentFg, 0.5),
	/** rgba(255,255,255,.8)（mode hover） */
	mutedHot: alpha(T.accentFg, 0.8),
	/** rgba(255,255,255,.14)：分隔线与描边 */
	faint: alpha(T.accentFg, 0.14),
	/** `--seg-fill: rgba(255,255,255,.08)` */
	segFill: alpha(T.accentFg, 0.08),
	/** `--opt-hover-fill: rgba(255,255,255,.03)` */
	optHover: alpha(T.accentFg, 0.03),
	/** 菜单项 hover rgba(255,255,255,.07) */
	itemHover: alpha(T.accentFg, 0.07),
	/** `.menu` 的 #1d1d1d → eclipse 提亮 3% */
	menu: mix(T.foreground, T.accentFg, 0.03),
	/** `--tt-bg: #262626` */
	tip: mix(T.foreground, T.accentFg, 0.06),
	/** Snap 蓝 #0a8cff → 设计系统 accent */
	accent: T.accent,
	/** hover #2398ff → accent-hover */
	accentHover: T.accentHover,
	/** `0 0 18px rgba(10,140,255,.35)` */
	glow: `0 0 18px ${alpha(T.accent, 0.35)}`,
	/** 工具条 / 关闭钮 / 菜单的投影 */
	shadow: "0 8px 32px -4px rgba(0,0,0,0.4)",
} as const;

// ---------------------------------------------------------------------------
// 数据
// ---------------------------------------------------------------------------

interface SnMode {
	label: string;
	icon: IconsName;
}

const MODES: SnMode[] = [
	{ label: "Entire Screen", icon: "monitor" },
	{ label: "Selected Window", icon: "square" },
	{ label: "Selected Portion", icon: "focus" },
];

interface SnOption {
	label: string;
	icon: IconsName;
}

const OPTIONS: SnOption[] = [
	{ label: "Timer", icon: "clock" },
	{ label: "Cursor", icon: "pointer" },
	{ label: "Thumbnail", icon: "image" },
];

// ---------------------------------------------------------------------------
// 样式
// ---------------------------------------------------------------------------

const SN_STAGE_BOX: ViewStyle = {
	position: "relative",
	width: "100%",
	maxWidth: 520,
	minHeight: 320,
	paddingTop: 120,
	paddingBottom: 24,
	paddingHorizontal: 24,
	borderRadius: 28,
	backgroundColor: SN.stage,
	justifyContent: "flex-end",
	alignItems: "center",
	overflow: "visible",
};

const SN_WRAP: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 12, zIndex: 3 };
const SN_BAR: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 8,
	padding: 6,
	borderRadius: 26,
	backgroundColor: SN.bar,
	boxShadow: `inset 0 0 0 0.5px ${SN.faint}, ${SN.shadow}`,
	zIndex: 3,
};
const SN_CLOSE: ViewStyle = {
	width: 47,
	height: 47,
	borderRadius: 24,
	alignItems: "center",
	justifyContent: "center",
	backgroundColor: SN.bar,
	boxShadow: SN.shadow,
	transitionProperty: "transform, background-color",
	transitionDuration: SN_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
	cursor: "pointer",
};
const SN_MODES: ViewStyle = { position: "relative", flexDirection: "row", gap: 4 };
const SN_MODE_SLOT: ViewStyle = { width: 40, height: 40 };
const SN_MODE: ViewStyle = {
	width: 40,
	height: 40,
	borderRadius: 20,
	alignItems: "center",
	justifyContent: "center",
	cursor: "pointer",
	transitionProperty: "transform",
	transitionDuration: SN_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
};
const SN_PILL: ViewStyle = {
	position: "absolute",
	left: 0,
	top: 0,
	height: 40,
	borderRadius: 20,
	backgroundColor: SN.segFill,
	pointerEvents: "none",
};
const SN_SEP: ViewStyle = { width: 2, height: 16, borderRadius: 2, backgroundColor: SN.faint };
const SN_OPT_WRAP: ViewStyle = { position: "relative" };
const SN_OPT: ViewStyle = {
	height: 40,
	paddingLeft: 14,
	paddingRight: 10,
	borderRadius: 20,
	flexDirection: "row",
	alignItems: "center",
	gap: 6,
	cursor: "pointer",
	transitionProperty: "transform, background-color",
	transitionDuration: SN_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
};
const SN_LABEL: TextStyle = { fontSize: 13, lineHeight: 20, fontWeight: "500", color: SN.fg };
const SN_ITEM_LABEL: TextStyle = { fontSize: 13, lineHeight: 20, color: SN.fg };
const SN_MENU: ViewStyle = {
	position: "absolute",
	bottom: "100%",
	left: "50%",
	marginLeft: -84,
	marginBottom: 12,
	width: 168,
	padding: 6,
	borderRadius: 22,
	backgroundColor: SN.menu,
	boxShadow: `inset 0 1px 0 ${alpha(T.accentFg, 0.04)}, inset 0 0 0 1px rgba(196,196,196,0.08), 0 8px 24px rgba(0,0,0,0.4)`,
	zIndex: 4,
};
const SN_ITEM: ViewStyle = {
	width: "100%",
	height: 32,
	paddingLeft: 6,
	paddingRight: 8,
	borderRadius: 16,
	flexDirection: "row",
	alignItems: "center",
	gap: 8,
	cursor: "pointer",
};
const SN_CAP: ViewStyle = {
	height: 40,
	paddingLeft: 10,
	paddingRight: 12,
	borderRadius: 20,
	backgroundColor: SN.accent,
	boxShadow: SN.glow,
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "center",
	gap: 6,
	cursor: "pointer",
	transitionProperty: "transform, background-color, color",
	transitionDuration: SN_MOTION.pressDur,
	transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
};
const SN_TIP_TEXT: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	color: SN.fg,
	numberOfLines: 1,
};
const SN_TIP_BOX: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	justifyContent: "center",
	paddingVertical: 8,
	paddingHorizontal: 12,
	borderRadius: 8,
	backgroundColor: SN.tip,
	boxShadow: `inset 0 1px 0 ${alpha(T.accentFg, 0.04)}, inset 0 0 0 1px rgba(196,196,196,0.08), 0 8px 24px rgba(0,0,0,0.4)`,
};

const FOCUS_ON_DARK: ViewStyle = {
	boxShadow: `0 0 0 2px ${SN.bar}, 0 0 0 4px ${SN.fg}`,
};

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function SnapshotToolbar(props: {
	/** 初始模式下标（0 整个屏幕 / 1 选中窗口 / 2 选中区域）。 */
	initialMode?: number;
	onModeChange?: (index: number) => void;
	/** 按下 Snap 时回调（动画照常播放）。 */
	onSnap?: () => void;
	onClose?: () => void;
	testID?: string;
}) {
	const initial = Math.min(Math.max(props.initialMode ?? 0, 0), MODES.length - 1);
	const mode = signal(initial);
	const hoveredMode = signal<number | null>(null);
	const iconTones = MODES.map((_, i) => createAnimatedValue(i === initial ? 1 : 0));
	const origins = MODES.map(() => signal<number | null>(null));
	const tabW = signal(0);
	const pillX = createAnimatedValue(0);
	let pillMounted = false;

	// 工具提示
	const tipLabel = signal(MODES[initial].label);
	const tipShown = signal(false);
	const tipX = createAnimatedValue(0);
	const tipP = createAnimatedValue(0);
	const tipS = createAnimatedValue(SN_MOTION.ttScale);
	const tipOrigins = MODES.map(() => signal<number | null>(null));

	// Options 菜单
	const menuOpen = signal(false);
	const menuP = createAnimatedValue(0);
	const menuS = createAnimatedValue(SN_MOTION.menuPreScale);
	const options = signal(OPTIONS.map((_, i) => i === 0));

	// Snap
	const snapped = signal(false);
	const snapIcon = createAnimatedValue(0);
	const labelCur = signal("Snap");
	const labPrefix = signal("Snap");
	const labSuffix = signal("");
	const labOld = signal("");
	const labNew = signal("");
	const labGen = signal(0);
	let labTimer = 0;
	let holdTimer = 0;
	let busy = false;

	const still = () => reduceMotion();
	/** 按下缩放；`prefers-reduced-motion: reduce` 下与 CSS 一致：不缩放。 */
	const press = (scale: number): ViewStyle | undefined =>
		still() ? undefined : { transform: [{ scale }] };

	// 模式图标：选中 / 悬停交叉淡入（250ms），替代静态 Icons 颜色补间。
	effect(() => {
		const m = mode();
		const h = hoveredMode();
		const off = still();
		MODES.forEach((_, i) => {
			const target = m === i || h === i ? 1 : 0;
			if (off) iconTones[i].set(target);
			else void iconTones[i].timing(target, { duration: SN_MOTION.tabsDur, easing: SN_MOTION.tabsEase });
		});
	});

	// 模式胶囊：三个等宽 40 的 tab，只补间 translateX。
	effect(() => {
		const i = mode();
		const w = tabW();
		const xs = origins.map((o) => o());
		if (w <= 0 || xs.some((x) => x === null)) return;
		const first = xs[0];
		const here = xs[i];
		if (first === null || here === null) return;
		const x = here - first;
		if (!pillMounted) {
			pillX.set(x);
			pillMounted = true;
			return;
		}
		if (still()) pillX.set(x);
		else void pillX.timing(x, { duration: SN_MOTION.tabsDur, easing: SN_MOTION.tabsEase });
	});

	effect(() => () => {
		clearTimeout(labTimer);
		clearTimeout(holdTimer);
	});

	const selectMode = (i: number) => {
		if (i === mode()) return;
		mode.set(i);
		props.onModeChange?.(i);
	};

	// -- 工具提示：hover 80ms 后 150ms 淡入，离开 50ms 淡出；换 trigger 只挪 160ms。
	const showTip = (i: number) => {
		const c = tipOrigins[i]();
		tipLabel.set(MODES[i].label);
		if (c === null) return;
		const x = c + 20;
		const off = still();
		if (!tipShown()) {
			tipX.set(x);
			if (off) {
				tipP.set(1);
				tipS.set(1);
			} else {
				tipP.set(0);
				tipS.set(SN_MOTION.ttScale);
				void tipP.timing(1, {
					duration: SN_MOTION.ttInDur,
					easing: SN_MOTION.ttInEase,
					delay: SN_MOTION.ttDelay,
				});
				void tipS.timing(1, {
					duration: SN_MOTION.ttInDur,
					easing: SN_MOTION.ttInEase,
					delay: SN_MOTION.ttDelay,
				});
			}
			tipShown.set(true);
			return;
		}
		// 文案宽度变了：宽度交给 LayoutAnimation，位移仍走 160ms 曲线。
		LayoutAnimation.configureNext({ duration: SN_MOTION.ttMoveDur, update: { type: "easeInEaseOut" } });
		if (off) tipX.set(x);
		else void tipX.timing(x, { duration: SN_MOTION.ttMoveDur, easing: SN_MOTION.ttMoveEase });
	};

	const hideTip = () => {
		if (!tipShown()) return;
		tipShown.set(false);
		if (still()) {
			tipP.set(0);
			tipS.set(SN_MOTION.ttScale);
		} else {
			void tipP.timing(0, { duration: SN_MOTION.ttOutDur, easing: SN_MOTION.ttOutEase });
			void tipS.timing(SN_MOTION.ttScale, {
				duration: SN_MOTION.ttOutDur,
				easing: SN_MOTION.ttOutEase,
			});
		}
	};

	// -- Options 菜单
	const openMenu = () => {
		menuOpen.set(true);
		if (still()) {
			menuP.set(1);
			menuS.set(1);
			return;
		}
		menuS.set(SN_MOTION.menuPreScale);
		void menuP.timing(1, { duration: SN_MOTION.menuOpenDur, easing: SN_MOTION.menuEase });
		void menuS.timing(1, { duration: SN_MOTION.menuOpenDur, easing: SN_MOTION.menuEase });
	};

	const closeMenu = () => {
		if (!menuOpen()) return;
		menuOpen.set(false);
		if (still()) {
			menuP.set(0);
			menuS.set(SN_MOTION.menuPreScale);
			return;
		}
		menuS.set(SN_MOTION.menuClosingScale);
		void menuP.timing(0, { duration: SN_MOTION.menuCloseDur, easing: SN_MOTION.menuEase });
		void menuS.timing(SN_MOTION.menuClosingScale, {
			duration: SN_MOTION.menuCloseDur,
			easing: SN_MOTION.menuEase,
		});
	};

	const toggleOption = (i: number) => {
		options.set(options().map((on, k) => (k === i ? !on : on)));
	};

	// -- Snap：文字逐字变形 + 图标交换，1.6s 后回到 Snap。
	const setSnapIcon = (on: boolean) => {
		if (still()) snapIcon.set(on ? 1 : 0);
		else if (on) void snapIcon.timing(1, { duration: SN_MOTION.iconSwapDur, easing: SN_MOTION.iconSwapEase });
		else void snapIcon.timing(0, { duration: SN_MOTION.iconSwapDur, easing: SN_MOTION.iconSwapEase });
	};

	const morphLabel = (next: string) => {
		const prev = labelCur();
		if (prev === next) return;
		let a = 0;
		while (a < prev.length && a < next.length && prev[a] === next[a]) a++;
		let b = 0;
		while (b < prev.length - a && b < next.length - a && prev[prev.length - 1 - b] === next[next.length - 1 - b]) b++;
		const oldSeg = prev.slice(a, prev.length - b);
		const newSeg = next.slice(a, next.length - b);
		const shrinking = newSeg.length < oldSeg.length;
		const shrinkDelay = shrinking
			? Math.min(
					SN_MOTION.morphShrinkLag,
					SN_MOTION.morphDur + SN_MOTION.morphStagger * Math.max(oldSeg.length - 1, 0),
				)
			: 0;
		clearTimeout(labTimer);
		labelCur.set(next);
		labPrefix.set(next.slice(0, a));
		labSuffix.set(next.slice(next.length - b));
		if (still()) {
			labOld.set("");
			labNew.set("");
			return;
		}
		labOld.set(oldSeg);
		labNew.set(newSeg);
		LayoutAnimation.configureNext({
			duration: SN_MOTION.morphResizeDur,
			update: { type: "easeInEaseOut", delay: shrinkDelay },
		});
		labGen.set(labGen() + 1);
		const total =
			Math.max(
				SN_MOTION.morphDur + SN_MOTION.morphStagger * Math.max(Math.max(oldSeg.length, newSeg.length) - 1, 0),
				SN_MOTION.morphResizeDur,
			) +
			shrinkDelay +
			40;
		labTimer = setTimeout(() => {
			labOld.set("");
			labNew.set("");
		}, total);
	};

	const snap = () => {
		closeMenu();
		if (busy) return;
		busy = true;
		snapped.set(true);
		setSnapIcon(true);
		morphLabel("Snapped!");
		props.onSnap?.();
		holdTimer = setTimeout(() => {
			snapped.set(false);
			setSnapIcon(false);
			morphLabel("Snap");
			holdTimer = setTimeout(() => {
				busy = false;
			}, SN_MOTION.iconSwapDur + 40);
		}, SN_MOTION.snapHold);
	};

	// -- 变形文字：共同前缀/后缀留在原位，只有变化段逐字进出。
	const labelView = () => (
		<View style={{ flexDirection: "row", alignItems: "baseline" }}>
			<Text style={SN_LABEL}>{labPrefix()}</Text>
			<If when={labOld() !== "" || labNew() !== ""}>
				<View style={{ position: "relative" }}>
					{/* 在流里的是新段：它撑开宽度，LayoutAnimation 才有东西可补间。 */}
					<Each of={[labGen()]} key={(g) => g}>
						{() => {
							const oldChars = labOld().split("");
							const newChars = labNew().split("");
							const pNew = newChars.map((_, i) => {
								const v = createAnimatedValue(0);
								if (!still()) {
									void v.timing(1, {
										duration: SN_MOTION.morphDur,
										delay: i * SN_MOTION.morphStagger,
										easing: SN_MOTION.morphEase,
									});
								}
								return v;
							});
							const pOld = oldChars.map((_, i) => {
								const v = createAnimatedValue(0);
								if (!still()) {
									void v.timing(1, {
										duration: SN_MOTION.morphDur,
										delay: i * SN_MOTION.morphStagger,
										easing: SN_MOTION.morphEase,
									});
								}
								return v;
							});
							return (
								<View>
									<View style={{ flexDirection: "row", alignItems: "baseline" }}>
										{newChars.map((ch, i) => (
											<Text
												style={{
													...SN_LABEL,
													opacity: pNew[i],
													transform: [
														{ translateY: pNew[i].sub(1).mul(-SN_MOTION.morphRise) },
													],
												}}
											>
												{ch}
											</Text>
										))}
									</View>
									{newChars.length > 0 && (
										<View
											accessibilityElementsHidden
											style={{ position: "absolute", left: 0, top: 0, flexDirection: "row" }}
										>
											{newChars.map((ch, i) => (
												<Text
													style={{
														...SN_LABEL,
														opacity: pNew[i].sub(1).mul(-1),
														filter: `blur(${SN_MOTION.morphBlur}px)`,
														transform: [
															{ translateY: pNew[i].sub(1).mul(-SN_MOTION.morphRise) },
														],
													}}
												>
													{ch}
												</Text>
											))}
										</View>
									)}
									<If when={oldChars.length > 0}>
										<View
											accessibilityElementsHidden
											style={{ position: "absolute", left: 0, top: 0, flexDirection: "row" }}
										>
											{oldChars.map((ch, i) => (
												<Text
													style={{
														...SN_LABEL,
														opacity: pOld[i].sub(1).mul(-1),
														transform: [
															{ translateY: pOld[i].sub(1).mul(SN_MOTION.morphRise) },
														],
													}}
												>
													{ch}
												</Text>
											))}
										</View>
									</If>
								</View>
							);
						}}
					</Each>
				</View>
			</If>
			<Text style={SN_LABEL}>{labSuffix()}</Text>
		</View>
	);

	const captureIcon = (which: 0 | 1) => {
		const p = which === 0 ? snapIcon.sub(1).mul(-1) : snapIcon;
		const scale = p.mul(1 - SN_MOTION.iconSwapStartScale).add(SN_MOTION.iconSwapStartScale);
		const name: IconsName = which === 0 ? "maximize-2" : "check";
		return (
			<View style={{ width: 20, height: 20 }}>
				<View style={{ position: "absolute", left: 0, top: 0, opacity: p, transform: [{ scale }] }}>
					<Icons name={name} size={20} color={SN.fg} weight={2.2} />
				</View>
				<View
					accessibilityElementsHidden
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						opacity: p.sub(1).mul(-1),
						filter: `blur(${SN_MOTION.iconSwapBlur}px)`,
						transform: [{ scale }],
					}}
				>
					<Icons name={name} size={20} color={SN.fg} weight={2.2} />
				</View>
			</View>
		);
	};

	return (
		<View testID={props.testID ?? "snapshot-toolbar"} style={SN_STAGE_BOX} role="group" accessibilityLabel="截图工具条">
			{/* 点菜单以外的舞台区域收起菜单（原 document click 的局部等价）。 */}
			<If when={menuOpen()}>
				<View
					onPress={closeMenu}
					style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 2 }}
				/>
			</If>

			<View style={SN_WRAP}>
				<Button
					onPress={() => props.onClose?.()}
					accessibilityLabel="Close"
					style={SN_CLOSE}
					activeStyle={press(0.95)}
					focusStyle={FOCUS_ON_DARK}
				>
					<Icons name="x" size={18} color={SN.fg} weight={1.8} />
				</Button>

				<View style={SN_BAR}>
					<View style={SN_MODES} role="tablist" accessibilityLabel="Capture mode" onMouseLeave={hideTip}>
						<View style={{ ...SN_PILL, width: tabW(), transform: [{ translateX: pillX }] }} />
						{MODES.map((m, i) => (
							<View
								style={SN_MODE_SLOT}
								onLayout={({ bounds }) => {
									if (origins[i]() !== bounds.origin.x) origins[i].set(bounds.origin.x);
									if (tabW() !== bounds.size.width) tabW.set(bounds.size.width);
									if (tipOrigins[i]() !== bounds.origin.x) tipOrigins[i].set(bounds.origin.x);
								}}
								onMouseEnter={() => {
									hoveredMode.set(i);
									showTip(i);
								}}
								onMouseLeave={() => {
									if (hoveredMode() === i) hoveredMode.set(null);
								}}
							>
								<Button
									role="tab"
									selected={mode() === i}
									onPress={() => selectMode(i)}
									accessibilityLabel={m.label}
									style={SN_MODE}
									activeStyle={press(0.95)}
									focusStyle={FOCUS_ON_DARK}
								>
									<View style={{ width: 20, height: 20 }}>
										<View
											style={{
												position: "absolute",
												left: 0,
												top: 0,
												opacity: iconTones[i].sub(1).mul(-1),
											}}
										>
											<Icons name={m.icon} size={20} color={SN.muted} weight={1.5} />
										</View>
										<View style={{ position: "absolute", left: 0, top: 0, opacity: iconTones[i] }}>
											<Icons name={m.icon} size={20} color={SN.fg} weight={1.5} />
										</View>
									</View>
								</Button>
							</View>
						))}

						{/* 工具提示：外层补间 x，内层以自身宽度居中。 */}
						<View
							style={{
								pointerEvents: "none",
								position: "absolute",
								bottom: "100%",
								left: 0,
								marginBottom: 14,
								zIndex: 3,
								transform: [{ translateX: tipX }],
							}}
						>
							<View
								style={{
									...SN_TIP_BOX,
									translate: "-50% 0",
									opacity: tipP,
									transform: [{ scale: tipS }],
								}}
							>
								<Text style={SN_TIP_TEXT}>{tipLabel()}</Text>
							</View>
						</View>
					</View>

					<View style={SN_SEP} />

					<View style={SN_OPT_WRAP}>
						<Button
							onPress={() => (menuOpen() ? closeMenu() : openMenu())}
							accessibilityLabel="Options"
							style={{
								...SN_OPT,
								backgroundColor: menuOpen() ? SN.segFill : "transparent",
							}}
							hoverStyle={menuOpen() ? {} : { backgroundColor: SN.optHover }}
							activeStyle={press(0.97)}
							focusStyle={FOCUS_ON_DARK}
						>
							<Text style={SN_LABEL}>Options</Text>
							<Icons name="chevron-down" size={16} color={SN.muted} weight={2} />
						</Button>

						<View
							role="menu"
							style={{
								...SN_MENU,
								opacity: menuP,
								transform: [{ scale: menuS }],
								pointerEvents: menuOpen() ? "auto" : "none",
							}}
						>
							{OPTIONS.map((o, i) => {
								const on = options()[i];
								return (
									<Button
										role="menuitemcheckbox"
										selected={on}
										onPress={() => toggleOption(i)}
										accessibilityLabel={`${o.label} ${on ? "已开启" : "已关闭"}`}
										style={SN_ITEM}
										hoverStyle={{ backgroundColor: SN.itemHover }}
										activeStyle={press(0.99)}
										focusStyle={FOCUS_ON_DARK}
									>
										<View style={{ width: 16, height: 16 }}>
											<Icons name={o.icon} size={16} color={SN.muted} weight={2.25} />
										</View>
										<Text style={{ ...SN_ITEM_LABEL, flex: 1 }}>{o.label}</Text>
										<View
											style={{
												width: 16,
												height: 16,
												opacity: on ? 1 : 0,
												transitionProperty: "opacity",
												transitionDuration: SN_MOTION.pressDur,
												transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
											}}
										>
											<Icons name="check" size={16} color={SN.fg} weight={3} />
										</View>
									</Button>
								);
							})}
						</View>
					</View>

					<Button
						onPress={snap}
						accessibilityLabel={snapped() ? "Snapped" : "Snap"}
						style={SN_CAP}
						hoverStyle={{ backgroundColor: SN.accentHover }}
						activeStyle={press(0.97)}
						focusStyle={FOCUS_ON_DARK}
					>
						<View style={{ width: 20, height: 20 }}>
							{captureIcon(0)}
							{captureIcon(1)}
						</View>
						{labelView()}
					</Button>
				</View>
			</View>
		</View>
	);
}

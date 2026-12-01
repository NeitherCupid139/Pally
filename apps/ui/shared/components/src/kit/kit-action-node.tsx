// kit-action-node.tsx —— ActionFan：操作沿卡片圆角展开成扇。
//
// 自画廊 ActionNode（自动化流程节点卡，操作悬停才展开）提炼的**扇形机构**：
// 圆钮平时藏在卡片后面（zIndex 0 压在卡下），悬停容器沿四分之一圆弧滑出到
// 角上落点——弹簧驱动、逐颗错峰。卡片 / 气泡由调用方给（children），操作钮
// 由 `acts` 给（每颗是一个 reactive 节点，一般 = ActionFanButton / Kit
// StyledButton 的 iconOnly 档）。消息行的复制 / 贴纸 / 编辑用它（2026-11-15
// 人工指示）；画廊演示仍是独立的一份完整卡（含卡内容与组员头像），不进套件。
//
// 与画廊原实现的差异（仓库现状决定，逐条同画廊适配注释）：
// 1. 状态走 `signal` / `effect`，弹簧是 signal + rAF；`reduceMotion()` 时
//    直达落点、无错峰。
// 2. 指针 enter / out = `onMouseEnter` / `onMouseLeave`（NSH 的 mouseleave
//    已含「离开本视图及子视图 / 窗口」语义）；触屏没有 hover → 扇**常开**
//    （与消息工具区旧触屏行为「常显」同口径）。
// 3. 角落支持四档（`tl` / `tr` / `bl` / `br`）：默认上侧两档；传入 `viewport`
//    时按气泡上下边在当前可视区的可见性动态落角（上角可见落上角，仅下角可见
//    落下角，上下两边均被遮住则不出现）。
// 4. 只留一个命中矩形（demo 原是两块拼的 L 形——卡面区域反正被 zIndex 1 的
//    卡自己盖住，一块等价）。

import { Overlay, View, createAnimatedValue, effect, platform, reduceMotion, signal, type JSX, type ViewRef } from "nsgo";
import { Button } from "nsgo/base";
import { FOCUS_RING, MOTION_FEEDBACK, TDuration, TEase, createExitPresence } from "./motion";
import { Icons, type IconsName } from "../Icons";
import { T } from "./kit";

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 圆钮直径（= StyledButton md 档的 36×36）。 */
const DOT = 36;
const R = DOT / 2;
/** 相邻落点的弧长间隔。 */
const SPACING = DOT + 12;
/** 错峰节拍（满档 stagger 时的相邻延迟）。 */
const BEAT = 64;

export const springOf = (tune: number) => ({
	k: 0.08 + (tune / 100) * 0.16,
	d: 0.62 + (tune / 100) * 0.2,
});

/** 弧长 s → 角上落点（相对右上角点：0 = 角点正上 `off`，len = 角点正右
 *  `corner`，中间沿四分之一圆弧）。其他角做 x 镜像。 */
function ride(s: number, corner: number, off: number) {
	const arc = Math.max(0.001, corner + off);
	const len = (arc * Math.PI) / 2;
	if (s <= 0) {
		return { x: -corner + s, y: -off };
	}
	if (s >= len) {
		return { x: off, y: corner + (s - len) };
	}
	const th = Math.PI / 2 - s / arc;
	return {
		x: -corner + arc * Math.cos(th),
		y: corner - arc * Math.sin(th),
	};
}

/** 藏进卡后所需的深度（对角距离再留余量）：角越小藏得越深。 */
const hideAt = (corner: number) =>
	corner >= R + 2
		? corner * Math.SQRT2
		: Math.max(R * Math.SQRT2 + 2, corner * Math.SQRT2 + corner + 2);

const gapPx = (reach: number) => 6 + (clamp(reach, 20, 40) / 100) * 24;

export type ActionFanCorner = "tl" | "tr" | "bl" | "br";

export interface ActionFanViewport {
	/** 可视区顶边（surface / page 坐标系，含顶部遮挡）。 */
	top: number;
	/** 可视区底边（surface / page 坐标系，含底部遮挡）。 */
	bottom: number;
}

export interface ActionFanScrollSource {
	/** 当前是否处于滚动中（滚动期间不弹出浮层，避免 Overlay 与原生列表帧差抖动）。 */
	isScrolling: () => boolean;
	/** 订阅滚动起止事件（仅在指针悬停或扇展开时订阅，平时零开销）。 */
	subscribe: (listener: (phase: "start" | "end") => void) => () => void;
}

/**
 * 根据气泡纵坐标区间与当前可视区决定 ActionFan 落角：
 * - 上边在可视区内 → 上角（`tr` / `tl`）；
 * - 上边被遮住、下边在可视区内 → 下角（`br` / `bl`）；
 * - 上下两边都被遮住（正看长气泡中段）→ `null`（不出现）。
 */
export function resolveActionFanCorner(
	baseCorner: "tl" | "tr",
	rect: { top: number; bottom: number },
	viewport: ActionFanViewport,
): ActionFanCorner | null {
	if (
		!Number.isFinite(viewport.top) ||
		!Number.isFinite(viewport.bottom) ||
		viewport.bottom <= viewport.top
	) {
		return baseCorner;
	}
	const topVisible = rect.top >= viewport.top && rect.top <= viewport.bottom;
	const bottomVisible = rect.bottom >= viewport.top && rect.bottom <= viewport.bottom;
	if (topVisible) return baseCorner;
	if (bottomVisible) return baseCorner === "tl" ? "bl" : "br";
	return null;
}

export interface ActionFanAct {
	/** 稳定 id（testID / 键）。 */
	id: string
	label: string
	/** 按钮节点（reactive 访问器）：反馈态（复制成功换图标等）由节点自己管；
	 *  `close()` 收起扇——点完即走的动作（复制 / 编辑）当场调，要续交互的
	 *  （贴纸选择器）不调。可选接收 `setPinned` 以便有弹出菜单时锁住扇面。 */
	node: (close: () => void, setPinned?: (pinned: boolean) => void) => JSX.Element
	/** 弹窗/选择器打开时返回 true，扇形保持展开不收起 */
	pinned?: () => boolean
}

/** 操作扇：children = 卡片 / 气泡（zIndex 1）；圆钮平时压在它后面，悬停沿
 *  角上圆弧展开（触屏常开）。`corner` 相对 children：`tl` / `bl` = 左侧
 *  （用户消息）、`tr` / `br` = 右侧（助手消息 / 卡片）。传入 `viewport` 时
 *  按当前视角自动在同侧上角 / 下角间切换，上下均被遮住时不出现。 */
export function ActionFan(props: {
	/** 卡片 / 气泡（扇钮的宿主；zIndex 1 压在待命圆钮上）。 */
	children: JSX.Element
	acts: ActionFanAct[]
	corner?: ActionFanCorner
	/** 排列模式：
	 * - "fan"：沿圆角弧线展开（适合高卡片）
	 * - "row"：在气泡旁水平展开
	 * - "below"：在气泡下方水平展开（完全落在当前行容器内，不会被原生 List 相邻行的气泡遮挡，也不受长气泡右侧空间限制） */
	layout?: "fan" | "row" | "below"
	/** "below" 模式下与操作钮同行排布的附带元信息（如时间戳）。 */
	meta?: JSX.Element
	/** 弧的张口（20–40，越大离卡越远）。 */
	reach?: number
	/** 弹簧劲度档（0–100）。 */
	bounce?: number
	/** 错峰档（0–100）。 */
	stagger?: number
	/** children 的圆角（落点弧贴着它绕）。 */
	cornerRadius?: number
	/** 外部指定的常开锁定信号（如弹窗/选择器激活态）。 */
	pinned?: () => boolean
	/** 扇面展开/收起状态变化通知（便于外层容器临时抬高 zIndex）。 */
	onOpenChange?: (open: boolean) => void
	/** 可视区纵坐标区间（提供时启用视角自适应落角；上下均被遮住时不出现）。 */
	viewport?: () => ActionFanViewport | null
	/** 滚动容器状态源（与 viewport 配合：滚动期间立即隐藏防抖动，停稳后重测可见角）。 */
	scrollSource?: ActionFanScrollSource
}) {
	const reach = props.reach ?? 25;
	const bounce = props.bounce ?? 20;
	const stagger = props.stagger ?? 55;
	const c = clamp(props.cornerRadius ?? 20, 0, 32);
	// 1–4 颗都成扇：单颗正落在 45° 对角线上（卡片消息的复制扇只有一颗）。
	const n = clamp(Math.round(props.acts.length), 1, 4);
	const still = reduceMotion();
	const touch = platform.os === "ios" || platform.os === "android";

	const internalPinned = signal(false);
	const isPinned = () =>
		!!(props.pinned?.() || internalPinned() || props.acts.some((a) => a.pinned?.()));

	const on = signal(touch);
	// 原生 UI 线程动画值：避免每帧通过 JS signal 重建按钮子树导致卡顿与无法点击。
	const anims = Array.from({ length: n }, () => createAnimatedValue(touch ? 1 : 0));
	// 出现从容、收势绵软（2026-11-23 人工指示：原弹簧起手过猛，按钮像「弹」出来，
	// 气泡上的操作扇显得生硬）。劲度降一档、阻尼提到临界附近，落点不过冲；
	// 淡入拉长到动画中段，按钮是「浮」出来而不是「闪」出来。
	const openStiffness = 120 + clamp(bounce, 0, 100) * 0.8;
	const openDamping = 23 - clamp(bounce, 0, 100) * 0.03;
	const openGap = still ? 0 : (clamp(stagger, 0, 100) / 100) * BEAT;
	const closeGap = still ? 0 : (clamp(stagger, 0, 100) / 100) * 22;

	let timers: number[] = [];
	let prevOn: boolean | null = null;
	effect(() => {
		timers.forEach(clearTimeout);
		timers = [];
		const isOn = on();
		// 首次挂载且初始为收起态时，anims 已是 0：跳过无意义的定时器和原生 timing(0) 风暴
		// （20 条可见消息 × 4 颗按钮原本会在进会话/滚动复用时瞬间排 80 个定时器）。
		if (prevOn === null) {
			prevOn = isOn;
			if (!isOn) return;
		} else if (prevOn === isOn) {
			return;
		}
		prevOn = isOn;
		props.onOpenChange?.(isOn);
		const gap = isOn ? openGap : closeGap;
		for (let i = 0; i < n; i += 1) {
			const place = isOn ? i : n - 1 - i;
			const atMs = gap * place;
			const run = () => {
				if (still) {
					anims[i].set(isOn ? 1 : 0);
				} else if (isOn) {
					void anims[i].spring(1, { stiffness: openStiffness, damping: openDamping });
				} else {
					void anims[i].timing(0, { duration: TDuration.quick, easing: TEase.smoothOut });
				}
			};
			if (atMs <= 0) run();
			else timers.push(setTimeout(run, atMs));
		}
		return () => {
			timers.forEach(clearTimeout);
			timers = [];
		};
	});

	const baseCorner: ActionFanCorner = props.corner ?? "tr";
	const isLeft = baseCorner === "tl" || baseCorner === "bl";
	const horizontalBase: "tl" | "tr" = isLeft ? "tl" : "tr";
	/** 当前视角下的目标落角；`lastCorner` 保留最近一次有效落角，收起动画期间不跳角。 */
	const resolvedCorner = signal<ActionFanCorner | null>(baseCorner);
	const lastCorner = signal<ActionFanCorner>(baseCorner);
	const atBottom = () => lastCorner() === "bl" || lastCorner() === "br";
	const hostRef = signal<ViewRef | null>(null);

	let leaveTimer: number | null = null;
	/** 分别记录指针是否在宿主气泡内 / 扇层按钮内：桌面端 fan 模式用根层 Overlay 承载
	 *  以避开原生 List 行间裁切与遮挡，气泡与扇层不再是父子视图，分开维护状态才能
	 *  在两者之间移动时不误收起。 */
	let bubbleIn = false;
	let fanIn = false;
	const pointerIn = () => bubbleIn || fanIn;
	const cancelLeave = () => {
		if (leaveTimer !== null) {
			clearTimeout(leaveTimer);
			leaveTimer = null;
		}
	};

	const isBelow = props.layout === "below";
	const isRow = props.layout === "row";

	/** 滚动中强制隐藏 Overlay（零延迟卸载，避免原生 List 滚动时浮层追帧抖动）。 */
	const scrollHidden = signal(false);

	let measureSeq = 0;
	const syncCorner = (openIfVisible: boolean) => {
		if (touch || isBelow) return;
		if (props.scrollSource?.isScrolling()) return;
		const vp = props.viewport?.();
		if (!vp) {
			resolvedCorner.set(baseCorner);
			lastCorner.set(baseCorner);
			if (openIfVisible && pointerIn()) on.set(true);
			return;
		}
		const node = hostRef();
		if (!node) return;
		const seq = ++measureSeq;
		void node.measure().then((m) => {
			if (seq !== measureSeq) return;
			if (props.scrollSource?.isScrolling()) return;
			if (!m) return;
			const rect = {
				top: m.pagePosition.y,
				bottom: m.pagePosition.y + m.bounds.size.height,
			};
			const next = resolveActionFanCorner(horizontalBase, rect, vp);
			resolvedCorner.set(next);
			if (next !== null) {
				lastCorner.set(next);
				if (openIfVisible && pointerIn()) on.set(true);
			} else if (!isPinned()) {
				on.set(false);
			}
		});
	};

	let unsubScroll: (() => void) | null = null;
	const updateScrollSub = () => {
		const need = !touch && !isBelow && !!props.scrollSource && (pointerIn() || on());
		if (need && !unsubScroll) {
			unsubScroll = props.scrollSource!.subscribe((phase) => {
				if (phase === "start") {
					if (isPinned()) return;
					measureSeq += 1;
					cancelLeave();
					scrollHidden.set(true);
					if (on()) on.set(false);
					anims.forEach((a) => a.set(0));
					return;
				}
				// 滚动停稳后再测量一次静止气泡，指针仍停在气泡上时按可见角平滑展开。
				scrollHidden.set(false);
				if (pointerIn()) {
					syncCorner(true);
				} else {
					updateScrollSub();
				}
			});
		} else if (!need && unsubScroll) {
			unsubScroll();
			unsubScroll = null;
		}
	};
	effect(() => {
		void on();
		updateScrollSub();
	});
	effect(() => () => {
		if (unsubScroll) {
			unsubScroll();
			unsubScroll = null;
		}
	});

	const scheduleClose = () => {
		if (touch) return;
		if (isPinned()) return;
		cancelLeave();
		// 边缘离开防抖（220ms）：避免指针在气泡边缘与外置操作钮之间移动时闪烁，同时保持收起响应干脆。
		leaveTimer = setTimeout(() => {
			if (!isPinned() && !pointerIn()) {
				on.set(false);
				updateScrollSub();
			}
			leaveTimer = null;
		}, 220);
	};

	const handleEnter = () => {
		bubbleIn = true;
		cancelLeave();
		updateScrollSub();
		if (touch) return;
		if (!isBelow && props.scrollSource?.isScrolling()) {
			scrollHidden.set(true);
			return;
		}
		scrollHidden.set(false);
		if (props.viewport && !isBelow) {
			syncCorner(true);
		} else {
			on.set(true);
		}
	};

	const handleLeave = () => {
		bubbleIn = false;
		updateScrollSub();
		scheduleClose();
	};

	const handleFanEnter = () => {
		fanIn = true;
		cancelLeave();
		updateScrollSub();
		if (!touch && resolvedCorner() !== null) on.set(true);
	};

	const handleFanLeave = () => {
		fanIn = false;
		updateScrollSub();
		scheduleClose();
	};

	// 监听锁定状态（如贴纸选择器 / 更多菜单打开）：打开时指针会移入独立 Overlay，
	// 外层气泡可能收不到 mouseleave，因此锁定时先清掉指针标记（若之后指针真回到
	// 气泡或扇钮上，onMouseEnter 会重新置 true），避免浮层关闭后按钮卡死常驻。
	let wasPinned = false;
	effect(() => {
		const pinned = isPinned();
		if (pinned) {
			bubbleIn = false;
			fanIn = false;
			cancelLeave();
			on.set(true);
		} else if (wasPinned && !pinned) {
			cancelLeave();
			leaveTimer = setTimeout(() => {
				if (!isPinned() && !pointerIn()) {
					on.set(false);
					updateScrollSub();
				}
				leaveTimer = null;
			}, 140);
		}
		wasPinned = pinned;
		return () => {
			cancelLeave();
		};
	});

	const off = gapPx(reach) + R;
	const mid = ((c + off) * Math.PI) / 4;
	const ROW_GAP = 6;
	const ROW_Y = R + 2;
	const spotsTop = isRow
		? Array.from({ length: n }, (_, i) => {
			const x = ROW_GAP + R + i * (DOT + ROW_GAP);
			return { x: isLeft ? -x : x, y: ROW_Y };
		})
		: Array.from({ length: n }, (_, i) =>
			ride(mid + (i - (n - 1) / 2) * SPACING, c, off),
		).map((s) => (isLeft ? { x: -s.x, y: s.y } : s));
	const spotsBottom = spotsTop.map((s) => ({ x: s.x, y: -s.y }));

	const deep = hideAt(c) / Math.SQRT2;
	const hidTop = isRow
		? { x: isLeft ? R : -R, y: ROW_Y }
		: isLeft ? { x: deep, y: deep } : { x: -deep, y: deep };
	const hidBottom = { x: hidTop.x, y: -hidTop.y };

	// 扇层外接盒："row" 模式严格限制在 y ∈ [0, 40] 内（不向上探出到上一行气泡里）；
	// "fan" 模式含 16pt 余量，确保所有扇钮都在父视图命中范围内可正常点击。
	// 下角盒是上角盒的严格垂直镜像（boxBottom.d - boxBottom.t === boxTop.d - boxTop.t）。
	const BLEED = 16;
	const boxTop = isRow
		? spotsTop.reduce(
			(b, s) => ({
				l: Math.min(b.l, s.x - R - 8),
				r: Math.max(b.r, s.x + R + 8),
				t: 0,
				d: Math.max(b.d, s.y + R + 2),
			}),
			{ l: Math.min(0, hidTop.x - R), r: Math.max(0, hidTop.x + R), t: 0, d: ROW_Y + R + 2 },
		)
		: spotsTop.reduce(
			(b, s) => ({
				l: Math.min(b.l, s.x - R - BLEED),
				r: Math.max(b.r, s.x + R + BLEED),
				t: Math.min(b.t, s.y - R - BLEED),
				d: Math.max(b.d, s.y + R + BLEED),
			}),
			{ l: Math.min(0, hidTop.x - R), r: Math.max(0, hidTop.x + R), t: Math.min(0, hidTop.y - R), d: Math.max(0, hidTop.y + R) },
		);
	const boxBottom = { l: boxTop.l, r: boxTop.r, t: -boxTop.d, d: -boxTop.t };
	const boxW = boxTop.r - boxTop.l;
	const boxH = boxTop.d - boxTop.t;

	const fanBoxPos = () => {
		const bottom = atBottom();
		const b = bottom ? boxBottom : boxTop;
		return {
			...(isLeft ? { left: b.l } : { right: -b.r }),
			...(bottom ? { bottom: -b.d } : { top: b.t }),
			width: boxW,
			height: boxH,
		};
	};

	const closeFan = () => {
		if (!isPinned()) {
			bubbleIn = false;
			fanIn = false;
			cancelLeave();
			on.set(false);
			updateScrollSub();
		}
	};

	const usePortal = !touch && !isBelow;
	const topAnchor = signal<ViewRef | null>(null);
	const bottomAnchor = signal<ViewRef | null>(null);
	let lastAnchor: ViewRef | null = null;
	const activeAnchor = () => {
		const node = atBottom() ? bottomAnchor() : topAnchor();
		if (node) lastAnchor = node;
		return node ?? lastAnchor;
	};
	const fanPresence = createExitPresence(
		() => usePortal && on() && !scrollHidden() && !!(atBottom() ? bottomAnchor() : topAnchor()),
		{ duration: still ? 0 : Math.ceil(TDuration.quick + closeGap * n + 40) },
	);

	// 预先构造每颗按钮的原生插值轨道（上/下两角各一份 y 轨道），按钮节点只挂载一次、动画期间绝不重建。
	const items = props.acts.slice(0, n).map((a, i) => {
		const spotT = spotsTop[i];
		const spotB = spotsBottom[i];
		const anim = anims[i];
		return {
			a,
			tx: anim.interpolate({ inputRange: [0, 1], outputRange: [hidTop.x, spotT.x] }),
			tyTop: isBelow
				? anim.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] })
				: anim.interpolate({ inputRange: [0, 1], outputRange: [hidTop.y, spotT.y] }),
			tyBottom: anim.interpolate({ inputRange: [0, 1], outputRange: [hidBottom.y, spotB.y] }),
			sc: anim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }),
			op: usePortal
				? anim.interpolate({ inputRange: [0, 0.25, 0.65, 1], outputRange: [0, 0, 1, 1] })
				: anim.interpolate({ inputRange: [0, 0.32, 1], outputRange: [0, 1, 1] }),
		};
	});

	if (isBelow) {
		const alignRight = isLeft;
		return (
			<View
				style={{ position: "relative", zIndex: on() ? 20 : undefined }}
				onMouseEnter={handleEnter}
				onMouseLeave={handleLeave}
			>
				<View style={{ position: "relative", zIndex: 1 }}>{props.children}</View>
				{/* 占位条只撑开本行高度（width: 0 不拉宽短气泡），按钮完全落在当前行容器内，
				    避免原生 List 虚拟化下被相邻消息气泡遮挡。 */}
				<View
					style={{
						position: "relative",
						height: DOT,
						marginTop: 4,
						width: 0,
						alignSelf: alignRight ? "flex-end" : "flex-start",
					}}
				>
					<View
						onMouseEnter={handleFanEnter}
						onMouseLeave={handleFanLeave}
						style={{
							position: "absolute",
							top: -4,
							paddingTop: 4,
							...(alignRight ? { right: 0 } : { left: 0 }),
							flexDirection: "row",
							alignItems: "center",
							gap: 6,
							height: DOT + 4,
							zIndex: on() ? 2 : 0,
							pointerEvents: on() ? "auto" : "none",
						}}
					>
						{alignRight ? props.meta : null}
						{items.map(({ a, tyTop, sc, op }) => (
							<View
								testID={`action-fan-${a.id}`}
								accessibilityElementsHidden={!on()}
								style={{
									width: DOT,
									height: DOT,
									flexShrink: 0,
									opacity: op,
									translate: [0, tyTop],
									scale: sc,
								} as any}
							>
								{a.node(closeFan, (v) => internalPinned.set(v))}
							</View>
						))}
						{!alignRight ? props.meta : null}
					</View>
				</View>
			</View>
		);
	}

	if (usePortal) {
		return (
			<View
				ref={(node) => hostRef.set(node)}
				style={{ position: "relative", zIndex: on() ? 20 : undefined }}
				onMouseEnter={handleEnter}
				onMouseLeave={handleLeave}
			>
				<View style={{ position: "relative", zIndex: 1 }}>{props.children}</View>
				{/* 上角与下角锚点分别与 boxTop 上沿 / boxBottom 下沿像素级对齐：
				    上角向下铺（placement="bottom"），下角向上铺（placement="top"），避免 Overlay 贴边误翻。 */}
				<View
					ref={(node) => topAnchor.set(node)}
					style={{
						position: "absolute",
						...(isLeft ? { left: boxTop.l } : { right: -boxTop.r }),
						top: boxTop.t,
						width: boxW,
						height: 1,
						pointerEvents: "none",
					}}
				/>
				<View
					ref={(node) => bottomAnchor.set(node)}
					style={{
						position: "absolute",
						...(isLeft ? { left: boxBottom.l } : { right: -boxBottom.r }),
						bottom: -boxBottom.d,
						width: boxW,
						height: 1,
						pointerEvents: "none",
					}}
				/>
				<If when={fanPresence.mounted() && !scrollHidden()}>
					<Overlay
						anchor={activeAnchor() as any}
						placement={atBottom() ? "top" : "bottom"}
						align="start"
						offset={-1}
						margin={0}
						style={{
							width: boxW,
							height: boxH,
							pointerEvents: "box-none",
						}}
					>
						<View
							style={{
								position: "relative",
								width: boxW,
								height: boxH,
								pointerEvents: "box-none",
							}}
						>
							{items.map(({ a, tx, tyTop, tyBottom, sc, op }) => (
								<View
									testID={`action-fan-${a.id}`}
									accessibilityElementsHidden={!on()}
									onMouseEnter={handleFanEnter}
									onMouseLeave={handleFanLeave}
									style={{
										position: "absolute",
										left: -boxTop.l,
										top: atBottom() ? -boxBottom.t : -boxTop.t,
										width: DOT,
										height: DOT,
										marginTop: -R,
										marginLeft: -R,
										opacity: op,
										translate: [tx, atBottom() ? tyBottom : tyTop],
										scale: sc,
										pointerEvents: on() ? "auto" : "none",
									} as any}
								>
									{a.node(closeFan, (v) => internalPinned.set(v))}
								</View>
							))}
						</View>
					</Overlay>
				</If>
			</View>
		);
	}

	return (
		<View
			ref={(node) => hostRef.set(node)}
			style={{ position: "relative", zIndex: on() ? 20 : undefined }}
			onMouseEnter={handleEnter}
			onMouseLeave={handleLeave}
		>
			{/* 卡 / 气泡：zIndex 1 压在扇层上——待命圆钮藏在它后面，滑出才露头。 */}
			<View style={{ position: "relative", zIndex: 1 }}>{props.children}</View>
			<View
				onMouseEnter={handleFanEnter}
				onMouseLeave={handleFanLeave}
				style={{
					position: "absolute",
					zIndex: on() ? 2 : 0,
					backgroundColor: on() ? "rgba(0,0,0,0.001)" : undefined,
					pointerEvents: on() ? "auto" : "none",
					...fanBoxPos(),
				}}
			>
				{items.map(({ a, tx, tyTop, tyBottom, sc, op }) => (
					<View
						testID={`action-fan-${a.id}`}
						accessibilityElementsHidden={!on()}
						style={{
							position: "absolute",
							left: -boxTop.l,
							top: atBottom() ? -boxBottom.t : -boxTop.t,
							width: DOT,
							height: DOT,
							marginTop: -R,
							marginLeft: -R,
							opacity: op,
							translate: [tx, atBottom() ? tyBottom : tyTop],
							scale: sc,
						} as any}
					>
						{a.node(closeFan, (v) => internalPinned.set(v))}
					</View>
				))}
			</View>
		</View>
	);
}

/** 扇钮的标准样子：三级档实底（`defaultBg` 底，悬停 / 按下 / 焦点环都是套件
 *  行为；2026-11-15 人工指示：不用描边透明档）36×36，与扇形几何对齐。反馈态
 *  （复制成功换图标 / 变绿等）由调用方给访问器——`icon` / `label` / `color`
 *  都收访问器。 */
/** 扇钮图标切换动效：图标名或颜色变化时（如放大 ↔ 缩小、复制 → 已复制），
 *  旧图标缩放淡出、新图标带轻微弹性缩放淡入；reduceMotion 下直切。 */
function AnimatedFanIcon(props: {
	icon: IconsName | (() => IconsName)
	color?: () => string | undefined
}) {
	const readIcon = (): IconsName =>
		typeof props.icon === "function" ? props.icon() : props.icon;
	const readColor = (): string => props.color?.() ?? T.muted;

	const current = signal<{ name: IconsName; color: string }>({
		name: readIcon(),
		color: readColor(),
	});
	const previous = signal<{ name: IconsName; color: string } | null>(null);
	const inOpacity = createAnimatedValue(1);
	const inScale = createAnimatedValue(1);
	const outOpacity = createAnimatedValue(0);
	const outScale = createAnimatedValue(0.45);
	let clearTimer: ReturnType<typeof setTimeout> | null = null;

	effect(() => {
		const nextName = readIcon();
		const nextColor = readColor();
		const cur = current();
		if (nextName === cur.name && nextColor === cur.color) return;

		if (clearTimer !== null) {
			clearTimeout(clearTimer);
			clearTimer = null;
		}

		if (reduceMotion()) {
			previous.set(null);
			current.set({ name: nextName, color: nextColor });
			inOpacity.set(1);
			inScale.set(1);
			outOpacity.set(0);
			return;
		}

		previous.set(cur);
		current.set({ name: nextName, color: nextColor });

		outOpacity.set(1);
		outScale.set(1);
		void outOpacity.timing(0, { duration: TDuration.quick, easing: TEase.out });
		void outScale.timing(0.45, { duration: TDuration.quick, easing: TEase.out });

		inOpacity.set(0);
		inScale.set(0.42);
		void inOpacity.timing(1, { duration: TDuration.fast, easing: TEase.smoothOut });
		void inScale.timing(1, { duration: 280, easing: TEase.toggle });

		clearTimer = setTimeout(() => {
			previous.set(null);
			clearTimer = null;
		}, 290);
	});

	effect(() => () => {
		if (clearTimer !== null) {
			clearTimeout(clearTimer);
			clearTimer = null;
		}
	});

	return (
		<View style={{ width: 16, height: 16, position: "relative", alignItems: "center", justifyContent: "center" }}>
			<If when={previous() !== null}>
				<View
					accessibilityElementsHidden
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: 16,
						height: 16,
						alignItems: "center",
						justifyContent: "center",
						opacity: outOpacity,
						transform: [{ scale: outScale }],
					}}
				>
					<Icons name={previous()!.name} size={16} weight={2} color={previous()!.color} />
				</View>
			</If>
			<View
				style={{
					width: 16,
					height: 16,
					alignItems: "center",
					justifyContent: "center",
					opacity: inOpacity,
					transform: [{ scale: inScale }],
				}}
			>
				<Icons name={current().name} size={16} weight={2} color={current().color} />
			</View>
		</View>
	);
}

export function ActionFanButton(props: {
	label: string | (() => string)
	icon: IconsName | (() => IconsName)
	/** 缺省 muted 墨色；复制成功的绿 / 失败的红从这里给。 */
	color?: () => string | undefined
	disabled?: boolean | (() => boolean)
	onPress?: () => void
}) {
	const off = () => (typeof props.disabled === "function" ? props.disabled() : !!props.disabled);
	const label = () => (typeof props.label === "function" ? props.label() : props.label);
	return (
		<Button
			accessibilityLabel={label()}
			onPress={() => {
				if (!off()) props.onPress?.();
			}}
			style={{
				width: DOT,
				height: DOT,
				borderRadius: DOT / 2,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: T.surface,
				borderWidth: 1,
				borderColor: T.border,
				// 无投影（2026-11-22 人工指示）：气泡上方的操作钮不需要阴影，白底 + 描边足够。
				opacity: off() ? 0.5 : 1,
				...MOTION_FEEDBACK,
			}}
			hoverStyle={off() ? {} : { backgroundColor: T.defaultBg }}
			activeStyle={off() ? {} : { backgroundColor: T.defaultHover, transform: [{ scale: 0.94 }] }}
			focusStyle={off() ? {} : { boxShadow: FOCUS_RING }}
		>
			<AnimatedFanIcon icon={props.icon} color={props.color} />
		</Button>
	);
}

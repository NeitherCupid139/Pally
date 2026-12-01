// AgentScreen —— 助理屏幕（实时查看）：收起态是一张带框的画面，悬停浮出
// 「打开」药丸，按下展开成全屏查看器——可以「教它一个任务」（开始录制）、
// 收起（录制继续跑，卡上留红色 REC 角标）与结束。
//
// 复刻自外部设计稿（React + Tailwind），落到 NSH（[nsh.dev](https://nsh.dev/)）
// 的差异只有能力边界：
// 1. 没有 CSS / DOM（AGENTS.md 铁律 3 / 7）：`aspect-[2964/1856]` → `aspectRatio`，
//    `rounded-window` / `shadow-card` / `cursor-pointer` 逐条翻成内联样式。
// 2. 父悬停连带子元素（原稿的 `group-hover/screen:`）NSH 没有：悬停信号由
//    `onMouseEnter` / `onMouseLeave` 驱动，遮罩与「打开」药丸随之淡入。
// 3. 展开查看器原稿 `createPortal(..., document.body)`；这里用层 1 的 `Overlay`
//    （根 surface 的 fixed 盒），ESC 走 `onCancel`。
// 4. 画面只吃图片：NSH 没有 `<video>`，原稿的 mp4 / webm 流不在本轮范围，
//    传视频地址也退回仿真窗口。不给 `src` 时画一张仿真 macOS 窗口（原稿的
//    `FauxWindow`），不摆假截图。
// 5. 指针用 `Canvas` + `Path2D` 画（NSH 没有 SVG）：路径等于原稿那条 macOS
//    箭头的直线段近似。开「减少动态效果」时入场直落位、REC 圆点不呼吸。
//
// 规格（桌面档）：收起卡宽上限 340、画面比例 2964:1856、圆角 10；
// 悬停遮罩 rgba(17,19,24,0.18)、「打开」药丸 accent 底 32 高；标签 13/18 medium。
// 查看器：面板圆角 16、p 8（顶 0）、overlay 影；标题栏 44 高，左「名字 + REC
// 药丸」、右「教它一个任务 / 结束 + 收起」；画面圆角 8，图片按视口 contain。

import {
	Canvas,
	Image,
	Overlay,
	Path2D,
	Text,
	View,
	createMotion,
	effect,
	reduceMotion,
	signal,
	windowSize,
	type DimensionValue,
	type Easing,
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { MONO } from "./tokens";
import { DemoBlock, Spinner, StyledButton, T, TShadow } from "./kit";
import { FOCUS_RING, loopValue, MOTION_FEEDBACK, MOTION_REVEAL } from "./motion";

// ---------------------------------------------------------------------------
// 动效常量：原 CSS 的自定义属性逐条落地
// ---------------------------------------------------------------------------

/** 原稿三条曲线同为 cubic-bezier(0.23,1,0.32,1)/ease-out 档。 */
const AS_MOTION = {
	/** 收起卡入场：`fade-up 380ms`。 */
	fadeUp: { duration: 380, lift: 10 },
	/** 查看器面板入场：`pop-in 240ms`。 */
	popIn: { duration: 240, lift: 6 },
	/** 背景幕：`fade-in 180ms`。 */
	backdrop: 180,
	/** REC 圆点：`records-pulse 1.1s`。 */
	pulse: 1100,
} as const;

const AS_EASE: Easing = [0.23, 1, 0.32, 1];

/** 原稿 `aspect-[2964/1856]`：整屏截图按原比例展示，不裁切。 */
const AS_ASPECT = 2964 / 1856;

/** macOS 交通灯（仿真窗口，与主题无关）。 */
const LIGHTS: string[] = ["#FF5F57", "#FEBC2E", "#28C840"];

/** 骨架列表四行的线宽（原稿 w-2/5、w-1/2、w-1/3、w-2/5）。 */
const ROW_WIDTHS: DimensionValue[] = ["40%", "50%", "33%", "40%"];

/** 悬停浮起影（原稿 hover:shadow-raised）。 */
const RAISED_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 12px 32px -6px rgba(0,0,0,0.12), 0 2px 6px 0 rgba(0,0,0,0.05)";

/** 套件令牌里的 surface 影（Proxy，渲染时读，切主题才跟着变）。 */
const surfaceShadow = () => TShadow.surface;

/** macOS 指针箭头的直线段近似（24 网格，与原稿同一起点与走向）。 */
const CURSOR_D = "M4 4.7 L20.7 10.5 L14.6 12.1 L13.2 13.5 L11.6 19.6 Z";

/** `mm:ss`。 */
function fmt(total: number): string {
	const m = Math.floor(total / 60);
	const s = total % 60;
	return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// 画面里的零件
// ---------------------------------------------------------------------------

/** macOS 指针：黑箭头 + 白描边（原稿的 `CursorSvg`，这里用 Canvas 画）。 */
function CursorArrow(props: { size?: number }) {
	const size = props.size ?? 30;
	return (
		<Canvas
			style={{ width: size, height: size }}
			draw={(ctx) => {
				ctx.save();
				ctx.scale(size / 24, size / 24);
				const path = new Path2D(CURSOR_D);
				ctx.fillStyle = "#111318";
				ctx.fill(path);
				ctx.lineWidth = 1.4;
				ctx.lineJoin = "round";
				ctx.strokeStyle = "#ffffff";
				ctx.stroke(path);
				ctx.restore();
			}}
		/>
	);
}

/** 「教它一个任务」的录制图标：一圈环 + 实心点（原稿的圆点图标）。 */
function RecordGlyph(props: { color: string }) {
	return (
		<View
			style={{
				width: 15,
				height: 15,
				borderRadius: 999,
				borderWidth: 1.4,
				borderColor: props.color,
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<View style={{ width: 5, height: 5, borderRadius: 999, backgroundColor: props.color }} />
		</View>
	);
}

/** 录制中：红底白字的 REC 药丸（时刻是 tabular 数字，不跳宽）。 */
function RecBadge(props: { seconds: () => number; solid?: boolean }) {
	const pulse = loopValue(0, { from: 0.35, to: 1, duration: AS_MOTION.pulse });
	const dot = <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#ffffff", opacity: pulse }} />;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 6,
				paddingLeft: 6,
				paddingRight: 8,
				paddingVertical: 2,
				borderRadius: 999,
				backgroundColor: props.solid ? T.danger : T.dangerSoft,
			}}
		>
			{dot}
			<Text
				style={{
					fontSize: 11.5,
					lineHeight: 16,
					fontWeight: "500",
					fontVariant: ["tabular-nums"],
					color: props.solid ? "#ffffff" : T.danger,
				}}
			>
				{`REC ${fmt(props.seconds())}`}
			</Text>
		</View>
	);
}

/** 连接中：黑底转圈 + 一行提示（原稿的 `LoadingScreen`）。 */
function LoadingScreen() {
	return (
		<View
			style={{
				width: "100%",
				height: "100%",
				backgroundColor: "#000000",
				alignItems: "center",
				justifyContent: "center",
				gap: 10,
			}}
		>
			<Spinner size={26} color="#ffffff" />
			<Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(255,255,255,0.7)" }}>
				正在连接助理屏幕
			</Text>
		</View>
	);
}

/** 没有真实画面时顶替的一张仿真 macOS 窗口；只画骨架，不摆假站点。 */
function FauxWindow() {
	return (
		<View style={{ width: "100%", height: "100%", flexDirection: "column", backgroundColor: T.surface }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 6,
					paddingHorizontal: 10,
					paddingVertical: 6,
					backgroundColor: T.surfaceSecondary,
					borderBottomWidth: 1,
					borderBottomColor: T.separator,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
					<Each of={LIGHTS} key={(light) => light}>
						{(light) => (
							<View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: light() }} />
						)}
					</Each>
				</View>
				<View
					style={{
						marginLeft: 4,
						flexDirection: "row",
						alignItems: "center",
						gap: 6,
						borderTopLeftRadius: 6,
						borderTopRightRadius: 6,
						backgroundColor: T.surface,
						paddingHorizontal: 8,
						paddingVertical: 4,
					}}
				>
					<View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: T.accentSoft }} />
					<View style={{ width: 56, height: 6, borderRadius: 999, backgroundColor: T.separatorTertiary }} />
				</View>
			</View>

			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					paddingHorizontal: 10,
					paddingVertical: 6,
					borderBottomWidth: 1,
					borderBottomColor: T.separator,
				}}
			>
				<Icons name="chevron-left" size={12} color={T.muted} />
				<Icons name="chevron-right" size={12} color={T.muted} />
				<View
					style={{
						flex: 1,
						minWidth: 0,
						alignItems: "center",
						borderRadius: 999,
						backgroundColor: T.defaultSoft,
						paddingHorizontal: 10,
						paddingVertical: 3,
					}}
				>
					<Text style={{ fontSize: 9, fontFamily: MONO, color: T.muted, numberOfLines: 1 }}>
						localhost
					</Text>
				</View>
			</View>

			<View style={{ flex: 1, flexDirection: "column", gap: 10, padding: 12, overflow: "hidden" }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: T.accentSoft }} />
					<View style={{ width: 48, height: 6, borderRadius: 999, backgroundColor: T.separatorTertiary }} />
					<View style={{ marginLeft: "auto", width: 48, height: 16, borderRadius: 999, backgroundColor: T.surfaceSecondary }} />
				</View>

				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
						borderRadius: 8,
						backgroundColor: T.surfaceSecondary,
						padding: 8,
					}}
				>
					<View style={{ flex: 1, height: 12, borderRadius: 999, backgroundColor: T.surface }} />
					<View style={{ width: 36, height: 12, borderRadius: 999, backgroundColor: T.accent }} />
				</View>

				<Each of={ROW_WIDTHS} key={(width, i) => i}>
					{(width) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
							<View style={{ width: 24, height: 24, borderRadius: 999, backgroundColor: T.accentSoft }} />
							<View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
								<View style={{ width: width(), height: 6, borderRadius: 999, backgroundColor: T.separatorTertiary }} />
								<View style={{ width: "60%", height: 6, borderRadius: 999, backgroundColor: T.separator }} />
							</View>
						</View>
					)}
				</Each>
			</View>
		</View>
	);
}

/** 画面：给了图片就铺满（cover），否则仿真窗口。视频地址不在本轮范围。 */
function ScreenMedia(props: { src?: string }) {
	return (
		<If when={!!props.src && !/\.(mp4|webm|mov|m4v)(\?|$)/i.test(props.src ?? "")} else={<FauxWindow />}>
			<Image
				src={props.src}
				style={{ width: "100%", height: "100%", objectFit: "cover" }}
			/>
		</If>
	);
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export interface AgentScreenProps {
	/** 助理名；卡下标签与查看器标题用它。收字符串或访问器（面板里跟当前助理变）。 */
	agentName?: string | (() => string);
	/** 真实画面（图片地址）。缺省画一张仿真窗口；视频地址同样退回仿真窗口。 */
	src?: string;
	/** 连接中：黑底转圈 + 一行提示，且不可展开（原稿的 Loading 档）。 */
	loading?: boolean;
	/** 收起卡宽上限，默认 340。 */
	maxWidth?: number;
	/** 「教它一个任务」录制意图：由宿主页面接到 CLI 录制会话，组件只表达意图。 */
	onStartRecording?: () => void;
	onStopRecording?: () => void;
	testID?: string;
}

export function AgentScreen(props: AgentScreenProps) {
	const still = reduceMotion();
	const open = signal(false);
	const recording = signal(false);
	const secs = signal(0);
	const hovered = signal(false);
	const cursor = signal<{ x: number; y: number } | null>(null);

	const name = () => (typeof props.agentName === "function" ? props.agentName() : props.agentName ?? "Agent");

	// 录制计时：收起查看器也照走（状态在卡上，不在浮层里）。
	effect(() => {
		if (!recording()) return;
		const timer = setInterval(() => secs.update((s) => s + 1), 1000);
		return () => clearInterval(timer);
	});

	const startRecording = () => {
		secs.set(0);
		recording.set(true);
		props.onStartRecording?.();
	};
	const endRecording = () => {
		recording.set(false);
		secs.set(0);
		props.onStopRecording?.();
	};

	const fadeUp = createMotion({
		enter: { keyframes: { opacity: [0, 1], translateY: [AS_MOTION.fadeUp.lift, 0] }, duration: AS_MOTION.fadeUp.duration, easing: AS_EASE },
	});
	const popIn = createMotion({
		enter: { keyframes: { opacity: [0, 1], translateY: [AS_MOTION.popIn.lift, 0] }, duration: AS_MOTION.popIn.duration, easing: AS_EASE },
	});
	const backdropIn = createMotion({
		enter: { keyframes: { opacity: [0, 1] }, duration: AS_MOTION.backdrop, easing: AS_EASE },
	});

	/** 查看器里画面的盒子：按视口收，图片按 contain，仿真窗口按原比例。 */
	const mediaBox = () => {
		const vp = windowSize();
		const maxW = Math.min(960, vp.width * 0.9);
		const maxH = Math.max(120, vp.height - 150);
		if (props.src) return { width: Math.round(maxW), height: Math.round(maxH) };
		const width = Math.round(Math.min(maxW, maxH * AS_ASPECT));
		return { width, height: Math.round(width / AS_ASPECT) };
	};

	const collapseButton = (
		<Button
			accessibilityLabel="收起"
			onPress={() => open.set(false)}
			style={{ width: 28, height: 28, borderRadius: 999, alignItems: "center", justifyContent: "center", ...MOTION_FEEDBACK }}
			hoverStyle={{ backgroundColor: T.defaultBg }}
			activeStyle={still ? {} : { transform: [{ scale: 0.96 }] }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<Icons name="minimize-2" size={15} color={T.muted} />
		</Button>
	);

	return (
		<View
			testID={props.testID ?? "agent-screen"}
			role="group"
			accessibilityLabel={`${name()}的屏幕`}
			style={{ width: "100%", maxWidth: props.maxWidth ?? 340, ...fadeUp.style }}
		>
			{/* ── 收起卡：悬停 / 按压只作用在这个窗口框上 ── */}
			<View
				onMouseEnter={() => hovered.set(true)}
				onMouseLeave={() => hovered.set(false)}
				style={{ width: "100%" }}
			>
				<Button
					accessibilityLabel={props.loading ? `${name()}的屏幕，连接中` : `打开${name()}的屏幕`}
					disabled={props.loading}
					onPress={() => open.set(true)}
					style={{
						position: "relative",
						width: "100%",
						aspectRatio: "2964/1856",
						overflow: "hidden",
						borderRadius: 10,
						backgroundColor: T.surfaceSecondary,
						boxShadow: surfaceShadow(),
						cursor: props.loading ? "default" : "pointer",
						...MOTION_FEEDBACK,
					} as any}
					hoverStyle={props.loading ? {} : { boxShadow: RAISED_SHADOW }}
					activeStyle={props.loading || still ? {} : { transform: [{ scale: 0.985 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<If when={!!props.loading} else={<ScreenMedia src={props.src} />}>
						<LoadingScreen />
					</If>

					{/* 收起态的装饰指针：原稿固定停在 42% / 53% */}
					<If when={!props.loading}>
						<View style={{ position: "absolute", left: "42%", top: "53%", pointerEvents: "none" }}>
							<CursorArrow />
						</View>
					</If>

					{/* 悬停遮罩 + 「打开」药丸（原稿的 group-hover 档） */}
					<If when={!props.loading}>
						<View
							style={{
								position: "absolute",
								left: 0,
								right: 0,
								top: 0,
								bottom: 0,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: hovered() ? "rgba(17,19,24,0.18)" : "rgba(17,19,24,0)",
								...MOTION_FEEDBACK,
							}}
						>
							<View
								style={{
									...MOTION_REVEAL,
									opacity: hovered() ? 1 : 0,
									transform: [{ translateY: hovered() ? 0 : 4 }],
								}}
							>
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 6,
										height: 32,
										paddingHorizontal: 12,
										borderRadius: 999,
										backgroundColor: T.accent,
									}}
								>
									<Icons name="maximize-2" size={14} color={T.accentFg} />
									<Text style={{ fontSize: 14, fontWeight: "500", color: T.accentFg }}>打开</Text>
								</View>
							</View>
						</View>
					</If>

					{/* 收起后录制还在跑：卡上留一枚红 REC 角标 */}
					<If when={recording()}>
						<View style={{ position: "absolute", right: 8, top: 8 }}>
							<RecBadge seconds={() => secs()} solid />
						</View>
					</If>
				</Button>
			</View>

			<Text
				style={{
					marginTop: 10,
					paddingHorizontal: 2,
					fontSize: 13,
					lineHeight: 18,
					fontWeight: "500",
					color: T.foreground,
					numberOfLines: 1,
				}}
			>
				{`${name()}的屏幕`}
			</Text>

			{/* ── 展开查看器：Overlay 承载（根 surface 的 fixed 盒） ── */}
			<If when={open()}>
				<Overlay onCancel={() => open.set(false)}>
					<View
						style={{
							width: windowSize().width,
							height: windowSize().height,
							alignItems: "center",
							justifyContent: "center",
							padding: 24,
						}}
					>
						<View
							onPress={() => open.set(false)}
							style={{
								position: "absolute",
								left: 0,
								right: 0,
								top: 0,
								bottom: 0,
								backgroundColor: T.backdrop,
								...backdropIn.style,
							}}
						/>

						<View
							style={{
								position: "relative",
								flexDirection: "column",
								overflow: "hidden",
								borderRadius: 16,
								backgroundColor: T.surface,
								boxShadow: surfaceShadow(),
								padding: 8,
								paddingTop: 0,
								...popIn.style,
							}}
						>
							{/* 标题栏：名字与 REC 在最左，控制在最右 */}
							<View
								style={{
									height: 44,
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									gap: 12,
									paddingHorizontal: 6,
								}}
							>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 }}>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 18,
											fontWeight: "600",
											color: T.foreground,
											numberOfLines: 1,
										}}
									>
										{name()}
									</Text>
									<If when={recording()}>
										<RecBadge seconds={() => secs()} />
									</If>
								</View>

								<View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
									<If
										when={recording()}
										else={
											<StyledButton
												label="教它一个任务"
												variant={2}
												size="sm"
												lead={<RecordGlyph color={T.foreground} />}
												onPress={startRecording}
											/>
										}
									>
										<Button
											accessibilityLabel="结束录制"
											onPress={endRecording}
											style={{
												flexDirection: "row",
												alignItems: "center",
												gap: 6,
												height: 27,
												paddingLeft: 10,
												paddingRight: 12,
												borderRadius: 999,
												backgroundColor: T.danger,
												...MOTION_FEEDBACK,
											}}
											hoverStyle={{ backgroundColor: T.dangerHover }}
											activeStyle={still ? {} : { transform: [{ scale: 0.96 }] }}
											focusStyle={{ boxShadow: FOCUS_RING }}
										>
											<View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "#ffffff" }} />
											<Text style={{ fontSize: 13, fontWeight: "500", color: "#ffffff" }}>结束</Text>
										</Button>
									</If>
									{collapseButton}
								</View>
							</View>

							{/* 画面：盒内藏原生指针，换成跟随鼠标的箭头 */}
							<View
								onMouseMove={(e) => cursor.set({ x: e.position.x, y: e.position.y })}
								onMouseLeave={() => cursor.set(null)}
								style={{
									position: "relative",
									overflow: "hidden",
									borderRadius: 8,
									backgroundColor: T.surfaceSecondary,
									cursor: props.loading ? "default" : "none",
									...mediaBox(),
								}}
							>
								<If when={!!props.loading} else={<ScreenMedia src={props.src} />}>
									<LoadingScreen />
								</If>
								<If when={!!cursor() && !props.loading}>
									<View
										style={{
											position: "absolute",
											left: cursor()?.x ?? 0,
											top: cursor()?.y ?? 0,
											pointerEvents: "none",
											zIndex: 10,
										}}
									>
										<CursorArrow />
									</View>
								</If>
							</View>
						</View>
					</View>
				</Overlay>
			</If>
		</View>
	);
}

export function AgentScreenDemo() {
	return (
		<View style={{ gap: 20 }}>
			<DemoBlock title="收起 / 悬停出「打开」">
				<AgentScreen agentName="Pally" testID="agent-screen-demo" />
			</DemoBlock>
			<DemoBlock title="连接中">
				<AgentScreen agentName="Pally" loading testID="agent-screen-loading" />
			</DemoBlock>
		</View>
	);
}

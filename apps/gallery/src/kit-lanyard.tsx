// 套件 · 挂绳工牌（LanyardBadge）—— Vercel「Ship 互动工牌」（React Three Fiber
// + rapier 物理 + MeshLine 挂绳 + 镭射卡面）的 NSH 复刻。
//
// NSH 没有 WebGL/shader，观感与交互用原生通道等价复刻：
//   挂绳 = `<Canvas>` 贝塞尔曲线，端点读拖拽动画值（原生逐帧重绘，不经 JS）；
//   物理 = 抓住卡片在锚点圆内拖动，松手位置/倾角带初速度 spring 回弹，
//          摆角节点绑在水平位移上——回弹时卡片绕挂点荡回，即钟摆；
//   镭射 = 卡面上一块超尺寸 conic 彩虹层缓慢自转（screen 混合、低透明度）；
//   高光 = 斜向光带渐变（对应原版 Environment 的 Lightformer 光条）。
// 卡面内容（名字 / 职能 / 头像 / 主题色）全部开放给调用方——Onboarding 最后
// 一步把它当「入职工牌」用。

import { Canvas, PanResponder, Text, View, signal, type JSX } from "nsh";
import { createAnimatedValue } from "nsh";
import { space } from "./tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { DemoBlock } from "./kit";

/** 挂绳工牌：挂在挂绳上的身份卡。抓住卡片拖动（甩动时挂绳跟随、卡面微倾），
 *  松手后回弹归位；卡面有缓慢流动的镭射光泽。 */
export function LanyardBadge(props: {
	/** 卡面主名（默认 "Alex"）。 */
	name?: string;
	/** 名字下的职能说明。 */
	role?: string;
	/** 卡面头像槽；不传画首字母圆徽。 */
	avatar?: JSX.Element;
	/** 主题色（头像光晕 / 头像底），默认 Pally 蓝。 */
	accent?: string;
	/** 舞台尺寸（默认 420×520）。 */
	width?: number;
	height?: number;
}) {
	const W = props.width ?? 420;
	const H = props.height ?? 520;
	const CARD_W = 212;
	const CARD_H = 300;
	// 锚点固定在舞台顶边中点；卡片静止位、相对静止位的最大位移（锚点圆）
	const AX = W / 2;
	const REST_Y = 170;
	const ROPE = 110;

	// 注意：名字 / 职能 / 主题色不提成本体常量——组件体只跑一次，`const name =
	// props.name` 是挂载快照，调用方（Onboarding 边打字边换名）后续的 props
	// 变化就丢了；全部在 JSX 表达式里现读 `props.x` 保持响应式。

	// 拖拽位移（相对静止位）与两个倾角：动画值驱动挂绳 Canvas 与卡片
	// transform，松手 spring 归位（style 里的派生值会冻结，动画值是
	// NSH 的连续驱动通道）
	const ox = createAnimatedValue(0);
	const oy = createAnimatedValue(0);
	const tiltX = createAnimatedValue(0);
	const tiltY = createAnimatedValue(0);
	const dragging = signal(false);
	const touched = signal(false);

	// 镭射层：无限 keyframes 不会 resolve，返回值直接忽略
	const holo = createAnimatedValue(0);
	void holo.keyframes([0, 360], { duration: 14000, iterations: "infinite", easing: "linear" });
	const holoSpin = holo.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] });

	// 摆角：绕挂点（transformOrigin 50% 0%）随水平位移偏转——ox spring 归位时
	// 卡片荡回来，就是钟摆
	const swing = ox.interpolate({
		inputRange: [-ROPE, 0, ROPE],
		outputRange: ["-28deg", "0deg", "28deg"],
	});
	const rotX = tiltX.interpolate({ inputRange: [-10, 10], outputRange: ["-10deg", "10deg"] });
	const rotY = tiltY.interpolate({ inputRange: [-12, 12], outputRange: ["-12deg", "12deg"] });

	const settle = () => {
		void ox.spring(0, { stiffness: 70, damping: 9 });
		void oy.spring(0, { stiffness: 70, damping: 9 });
		void tiltX.spring(0, { stiffness: 120, damping: 12 });
		void tiltY.spring(0, { stiffness: 120, damping: 12 });
	};

	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onPanResponderGrant: () => {
			dragging.set(true);
			touched.set(true);
		},
		onPanResponderMove: (_e, g) => {
			let x = g.dx;
			let y = g.dy;
			// 绳约束的近似：位移夹在静止位为圆心的锚点圆内，底部不出舞台
			const d = Math.hypot(x, y);
			if (d > ROPE) {
				x = (x / d) * ROPE;
				y = (y / d) * ROPE;
			}
			const yMax = H - CARD_H - REST_Y - 16;
			if (y > yMax) y = yMax;
			ox.set(x);
			oy.set(y);
			// 甩动时卡面微倾（角度随拖拽速度，松手弹回）
			tiltX.set(Math.max(-10, Math.min(10, g.vy * 6)));
			tiltY.set(Math.max(-12, Math.min(12, g.vx * 6)));
		},
		onPanResponderRelease: (_e, g) => {
			dragging.set(false);
			void ox.spring(0, { velocity: g.vx * 1000, stiffness: 70, damping: 9 });
			void oy.spring(0, { velocity: g.vy * 1000, stiffness: 70, damping: 9 });
			void tiltX.spring(0, { stiffness: 120, damping: 12 });
			void tiltY.spring(0, { stiffness: 120, damping: 12 });
		},
		onPanResponderTerminate: () => {
			dragging.set(false);
			settle();
		},
	});

	// 挂绳：锚点 → 卡顶中心的贝塞尔（两个控制点随位移收放，绳身向下垂）。
	// 节点算术读 ox/oy，拖拽时平台原生逐帧重放，不跑 JS。
	const strap = (
		<Canvas
			pointerEvents="none"
			style={{ position: "absolute", left: 0, top: 0, width: W, height: H, zIndex: 1 }}
			draw={(cx) => {
				const px = ox.add(AX);
				const py = oy.add(REST_Y);
				cx.beginPath();
				cx.moveTo(AX, -24);
				cx.bezierCurveTo(
					ox.mul(0.2).add(AX),
					py.mul(0.42),
					ox.mul(0.65).add(AX),
					py.mul(0.85),
					px,
					py,
				);
				cx.lineCap = "round";
				cx.strokeStyle = "#17181c";
				cx.lineWidth = 13;
				cx.shadowColor = "rgba(0,0,0,0.5)";
				cx.shadowBlur = 10;
				cx.shadowOffsetY = 6;
				cx.stroke();
				cx.shadowColor = "transparent";
				cx.strokeStyle = "rgba(255,255,255,0.16)";
				cx.lineWidth = 3;
				cx.stroke();
			}}
		/>
	);

	// 金属夹扣：卡顶与挂绳的衔接（叠在绳端上方）
	const clip = (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				left: (CARD_W - 34) / 2,
				top: -11,
				width: 34,
				height: 20,
				borderRadius: 6,
				backgroundImage: "linear-gradient(180deg, #e9eaec, #9a9da3)",
				boxShadow: "0 4px 10px rgba(0,0,0,0.45)",
				alignItems: "center",
				justifyContent: "center",
				zIndex: 3,
			}}
		>
			<View style={{ width: 18, height: 3, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.3)" }} />
		</View>
	);

	return (
		<View
			style={{
				width: W,
				height: H,
				borderRadius: 24,
				backgroundColor: "#08090b",
				overflow: "hidden",
				alignSelf: "center",
			}}
		>
			{/* 两条斜向光带（浅糊的白色长条，在卡面上拉出高光） */}
			<View
				pointerEvents="none"
				style={{
					position: "absolute",
					left: W * 0.08,
					top: -H * 0.3,
					width: 88,
					height: H * 1.7,
					transform: [{ rotate: "26deg" }],
					backgroundImage:
						"linear-gradient(90deg, transparent, rgba(255,255,255,0.09), transparent)",
					filter: "blur(5px)",
				}}
			/>
			<View
				pointerEvents="none"
				style={{
					position: "absolute",
					right: W * 0.14,
					top: -H * 0.3,
					width: 46,
					height: H * 1.7,
					transform: [{ rotate: "26deg" }],
					backgroundImage:
						"linear-gradient(90deg, transparent, rgba(255,255,255,0.06), transparent)",
					filter: "blur(4px)",
				}}
			/>

			{strap}

			{/* 卡片：外层位移 + 绕挂点摆动，内层 3D 微倾（圆心在卡中心） */}
			<View
				pointerEvents="box-none"
				style={{
					position: "absolute",
					left: AX - CARD_W / 2,
					top: REST_Y,
					width: CARD_W,
					height: CARD_H,
					zIndex: 2,
					transform: [{ translateX: ox }, { translateY: oy }, { rotate: swing }],
					transformOrigin: "50% 0%",
				}}
			>
				{clip}
				<View
					{...pan.panHandlers}
					style={[
						{
							width: "100%",
							height: "100%",
							borderRadius: 18,
							overflow: "hidden",
							backgroundColor: "#0d0e12",
							boxShadow: "0 34px 70px -22px rgba(0,0,0,0.85), 0 0 0 1px rgba(255,255,255,0.1)",
							transform: [{ perspective: 900 }, { rotateX: rotX }, { rotateY: rotY }],
						},
						dragging() ? { cursor: "grabbing" as const } : { cursor: "grab" as const },
					]}
				>
					{/* 镭射层：超尺寸 conic 彩虹缓慢自转（screen 混合、低透明度） */}
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							left: -CARD_W * 0.55,
							top: -CARD_H * 0.55,
							width: CARD_W * 2.1,
							height: CARD_H * 2.1,
							opacity: 0.16,
							mixBlendMode: "screen",
							backgroundImage:
								"conic-gradient(from 0deg, #ff5f6d, #ffc371, #9be15d, #00e3ae, #5ee7df, #7f7fd5, #e14eda, #ff5f6d)",
							transform: [{ rotate: holoSpin }],
						}}
					/>
					{/* 斜向高光条（卡面自带的反光） */}
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							left: 0,
							top: 0,
							right: 0,
							bottom: 0,
							backgroundImage:
								"linear-gradient(115deg, transparent 22%, rgba(255,255,255,0.09) 40%, transparent 54%, rgba(255,255,255,0.05) 66%, transparent 80%)",
						}}
					/>

					{/* 卡面内容 */}
					<View
						style={{
							flex: 1,
							alignItems: "center",
							paddingTop: 18,
							paddingHorizontal: 18,
							paddingBottom: 14,
						}}
					>
						{/* 穿孔槽 */}
						<View
							style={{
								width: 44,
								height: 8,
								borderRadius: 999,
								backgroundColor: "rgba(255,255,255,0.1)",
								boxShadow: "inset 0 1px 3px rgba(0,0,0,0.6)",
							}}
						/>

						{/* 品牌行 */}
						<View
							style={{
								marginTop: 14,
								alignSelf: "stretch",
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
							}}
						>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
								<Icons name="sparkle" size={13} color="rgba(255,255,255,0.85)" />
								<Text
									style={{
										fontSize: 11,
										fontWeight: "700",
										letterSpacing: 1.5,
										color: "rgba(255,255,255,0.85)",
									}}
								>
									PALLY
								</Text>
							</View>
							<View
								style={{
									backgroundColor: "rgba(255,255,255,0.09)",
									borderRadius: 999,
									paddingHorizontal: 7,
									paddingVertical: 2,
								}}
							>
								<Text
									style={{
										fontSize: 9.5,
										fontWeight: "600",
										letterSpacing: 0.8,
										color: "rgba(255,255,255,0.6)",
									}}
								>
									2026
								</Text>
							</View>
						</View>

						{/* 头像（带主题色光晕）或首字母圆徽 */}
						<If
							when={!!props.avatar}
							else={
								<View
									style={{
										marginTop: 20,
										width: 84,
										height: 84,
										borderRadius: 999,
										alignItems: "center",
										justifyContent: "center",
										backgroundImage: `radial-gradient(circle at 35% 30%, ${props.accent ?? "#0485f7"}, #0b0c10 85%)`,
										boxShadow: "0 0 0 1px rgba(255,255,255,0.14) inset",
									}}
								>
									<Text style={{ fontSize: 34, fontWeight: "700", color: "#fff" }}>
										{(props.name ?? "Alex").trim().charAt(0) || "A"}
									</Text>
								</View>
							}
						>
							<View style={{ marginTop: 12, alignItems: "center", justifyContent: "center" }}>
								<View
									pointerEvents="none"
									style={{
										position: "absolute",
										width: 150,
										height: 150,
										borderRadius: 999,
										backgroundColor: props.accent ?? "#0485f7",
										opacity: 0.35,
										filter: "blur(28px)",
									}}
								/>
								{props.avatar}
							</View>
						</If>

						<Text
							numberOfLines={1}
							adjustsFontSizeToFit
							minimumFontScale={0.6}
							style={{
								marginTop: 14,
								maxWidth: CARD_W - 36,
								fontSize: 24,
								fontWeight: "700",
								letterSpacing: -0.4,
								color: "#f4f4f5",
								textAlign: "center",
							}}
						>
							{props.name ?? "Alex"}
						</Text>
						<Text
							numberOfLines={1}
							style={{
								marginTop: 4,
								maxWidth: CARD_W - 36,
								fontSize: 11.5,
								letterSpacing: 0.4,
								color: "rgba(255,255,255,0.55)",
								textAlign: "center",
							}}
						>
							{props.role ?? "AI PARTNER"}
						</Text>

						<View style={{ flex: 1 }} />

						{/* 底部：工号 + 条形码 */}
						<View
							style={{
								alignSelf: "stretch",
								borderTopWidth: 1,
								borderTopColor: "rgba(255,255,255,0.1)",
								paddingTop: 10,
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
							}}
						>
							<View style={{ gap: 2 }}>
								<Text
									style={{
										fontSize: 8.5,
										fontWeight: "700",
										letterSpacing: 0.8,
										color: "rgba(255,255,255,0.5)",
									}}
								>
									NO. 0001 · ON DUTY
								</Text>
								<Text style={{ fontSize: 8, color: "rgba(255,255,255,0.3)" }}>
									PALLY DESKTOP AGENT
								</Text>
							</View>
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 2,
									height: 16,
									paddingHorizontal: 4,
								}}
							>
								{[3, 1, 2, 4, 1, 2, 3, 1, 4, 2, 1, 3].map((w, i) => (
									<View
										style={{
											width: w,
											height: "100%",
											backgroundColor:
												i % 2 === 0 ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.4)",
											borderRadius: 0.5,
										}}
									/>
								))}
							</View>
						</View>
					</View>
				</View>
			</View>

			{/* 引导提示：第一次抓起后收起 */}
			<If when={!touched()}>
				<View
					pointerEvents="none"
					style={{
						position: "absolute",
						left: 0,
						right: 0,
						bottom: 14,
						alignItems: "center",
						zIndex: 3,
					}}
				>
					<Text style={{ fontSize: 12, color: "rgba(255,255,255,0.35)" }}>
						抓住它，甩一甩
					</Text>
				</View>
			</If>
		</View>
	);
}

export function LanyardBadgeDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="默认">
				<View style={{ paddingVertical: space.x4, alignItems: "center" }}>
					<LanyardBadge />
				</View>
			</DemoBlock>
			<DemoBlock title="传入名字、职能与主题色">
				<View style={{ paddingVertical: space.x4, alignItems: "center" }}>
					<LanyardBadge name="Alex" role="销售序列 · 外联跟进" accent="#8b5cf6" />
				</View>
			</DemoBlock>
		</View>
	);
}

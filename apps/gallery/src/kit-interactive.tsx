// 套件 · 互动与动效 —— Carousel（轮播走马灯）/ Flashcard（翻转卡片）/
// Timer（倒计时器）/ Celebration（彩屑庆祝动效）。
//
// 对应 open-intelligent-ui 的交互原语：
// - Carousel：横向滚动卡片组，带步进箭头与指示圆点；
// - Flashcard：正面提问 / 背面解答翻转卡，带卡片计数与双面切换；
// - Timer：带环形/线条进度的倒计时组件，支持播放 / 暂停 / 重置；
// - Celebration：Canvas 物理模拟彩屑迸发与飘落动效。

import { Canvas, Path2D, Scroll, Text, View, effect, signal, type CanvasRenderingContext2D, type DimensionValue, type JSX } from "nsh";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";

// ---------------------------------------------------------------------------
// Carousel（走马灯）
// ---------------------------------------------------------------------------

export interface CarouselProps<T = unknown> {
	items: T[];
	renderItem?: (item: T, index: number) => JSX.Element;
	itemWidth?: number;
	gap?: number;
	height?: number;
	showArrows?: boolean;
	showDots?: boolean;
	width?: number | DimensionValue;
}

export function Carousel<T = unknown>(props: CarouselProps<T>) {
	const activeIndex = signal(0);
	const count = () => props.items.length;
	const gap = () => props.gap ?? 12;

	const prev = () => {
		if (activeIndex() > 0) activeIndex.set(activeIndex() - 1);
	};
	const next = () => {
		if (activeIndex() < count() - 1) activeIndex.set(activeIndex() + 1);
	};

	const current = () => props.items[activeIndex()];
	const arrow = (dir: -1 | 1) => (
		<View
			role="button"
			onPress={dir < 0 ? prev : next}
			style={{
				width: 32,
				height: 32,
				borderRadius: 16,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				borderWidth: 1,
				borderColor: T.border,
				alignItems: "center",
				justifyContent: "center",
				opacity: dir < 0 ? (activeIndex() > 0 ? 1 : 0.35) : activeIndex() < count() - 1 ? 1 : 0.35,
			}}
		>
			<Icons name={dir < 0 ? "chevron-left" : "chevron-right"} size={16} color={T.foreground} />
		</View>
	);

	// 一次只呈现当前卡（多卡横排 + 横向 Scroll 在 NSH 里会因零宽而整片不渲染）。
	return (
		<View style={{ width: props.width ?? "100%", gap: space.x3 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2, width: "100%" }}>
				<If when={props.showArrows !== false && count() > 1}>{arrow(-1)}</If>
				<View
					style={{
						flex: 1,
						minHeight: 140,
						borderRadius: 14,
						borderWidth: 1,
						borderColor: T.border,
						backgroundColor: T.surface,
					}}
				>
					{props.renderItem ? props.renderItem(current(), activeIndex()) : null}
				</View>
				<If when={props.showArrows !== false && count() > 1}>{arrow(1)}</If>
			</View>

			<If when={props.showDots !== false && count() > 1}>
				<View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 }}>
					<Each of={props.items} key={(item, i) => i}>
						{(_, idx) => {
							const isCurrent = () => idx() === activeIndex();
							return (
								<View
									role="button"
									onPress={() => activeIndex.set(idx())}
									style={{
										width: isCurrent() ? 18 : 6,
										height: 6,
										borderRadius: 3,
										backgroundColor: isCurrent() ? T.accent : T.defaultHover,
									}}
								/>
							);
						}}
					</Each>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Flashcard（翻转闪卡）
// ---------------------------------------------------------------------------

export interface FlashcardProps {
	front: string | JSX.Element;
	back: string | JSX.Element;
	tag?: string;
	hint?: string;
	counter?: string;
	flipped?: boolean | (() => boolean);
	onFlip?: () => void;
	width?: number | DimensionValue;
	height?: number;
}

export function Flashcard(props: FlashcardProps) {
	const internalFlipped = signal(false);

	const isFlipped = () => {
		if (typeof props.flipped === "function") return props.flipped();
		if (typeof props.flipped === "boolean") return props.flipped;
		return internalFlipped();
	};

	const toggle = () => {
		if (props.onFlip) {
			props.onFlip();
		} else {
			internalFlipped.set(!internalFlipped());
		}
	};

	return (
		<View
			role="button"
			onPress={toggle}
			style={{
				width: props.width ?? 340,
				height: props.height ?? 210,
				borderRadius: 20,
				borderWidth: 1.5,
				borderColor: isFlipped() ? T.accent : T.border,
				backgroundColor: isFlipped() ? "#fafcff" : T.surface,
				padding: space.x5,
				boxShadow: TShadow.overlay,
				justifyContent: "space-between",
				alignItems: "stretch",
			}}
		>
			{/* 顶栏：标签与计数 / 状态指示 */}
			<View
				style={{
					flexDirection: "row",
					justifyContent: "space-between",
					alignItems: "center",
					width: "100%",
				}}
			>
				<View
					style={{
						paddingHorizontal: 8,
						paddingVertical: 3,
						borderRadius: 6,
						backgroundColor: isFlipped() ? T.accentSoft : T.defaultBg,
					}}
				>
					<Text
						style={{
							fontSize: text.xs.size,
							fontWeight: "600",
							color: isFlipped() ? T.accentSoftFg : T.muted,
						}}
					>
						{isFlipped() ? "解答" : props.tag ?? "问题"}
					</Text>
				</View>

				<If when={Boolean(props.counter)}>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						{props.counter ?? ""}
					</Text>
				</If>
			</View>

			{/* 正中内容 */}
			<View
				style={{
					flex: 1,
					justifyContent: "center",
					alignItems: "center",
					paddingHorizontal: space.x2,
				}}
			>
				<If
					when={isFlipped()}
					else={
						typeof props.front === "string" ? (
							<Text
								style={{
									fontSize: text.lg.size,
									fontWeight: "600",
									color: T.foreground,
									textAlign: "center",
									lineHeight: 26,
								}}
							>
								{props.front}
							</Text>
						) : (
							(props.front as JSX.Element)
						)
					}
				>
					{typeof props.back === "string" ? (
						<Text
							style={{
								fontSize: text.base.size,
								color: T.foreground,
								textAlign: "center",
								lineHeight: 24,
							}}
						>
							{props.back}
						</Text>
					) : (
						(props.back as JSX.Element)
					)}
				</If>
			</View>

			{/* 底栏：翻转提示 */}
			<View
				style={{
					flexDirection: "row",
					justifyContent: "center",
					alignItems: "center",
					gap: 6,
					width: "100%",
				}}
			>
				<Icons name="rotate-ccw" size={13} color={T.muted} />
				<Text style={{ fontSize: text.xs.size, color: T.muted }}>
					{isFlipped() ? "点击翻回正面" : props.hint ?? "点击查看解答"}
				</Text>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Timer（倒计时器）
// ---------------------------------------------------------------------------

export interface TimerProps {
	seconds: number;
	label?: string;
	autoStart?: boolean;
	onFinish?: () => void;
	width?: number | DimensionValue;
}

export function Timer(props: TimerProps) {
	const initial = props.seconds || 60;
	const timeLeft = signal(initial);
	const running = signal(props.autoStart ?? false);

	effect(() => {
		if (!running()) return;
		const timer = setInterval(() => {
			if (timeLeft() <= 1) {
				timeLeft.set(0);
				running.set(false);
				clearInterval(timer);
				props.onFinish?.();
			} else {
				timeLeft.set(timeLeft() - 1);
			}
		}, 1000);

		return () => clearInterval(timer);
	});

	const minutes = () => Math.floor(timeLeft() / 60);
	const seconds = () => timeLeft() % 60;
	const formatted = () =>
		`${String(minutes()).padStart(2, "0")}:${String(seconds()).padStart(2, "0")}`;

	const progress = () => (initial > 0 ? timeLeft() / initial : 0);

	return (
		<View
			style={{
				width: props.width ?? 280,
				borderRadius: 16,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surface,
				padding: space.x4,
				boxShadow: TShadow.surface,
				alignItems: "center",
				gap: space.x3,
			}}
		>
			<If when={Boolean(props.label)}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
					{props.label ?? ""}
				</Text>
			</If>

			{/* 环形进度与剩余时间 */}
			<View
				style={{
					width: 120,
					height: 120,
					position: "relative",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Canvas
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: 120,
						height: 120,
					}}
					draw={(ctx) => {
						const w = ctx.canvas.width;
						const h = ctx.canvas.height;
						const cx = w / 2;
						const cy = h / 2;
						const r = cx - 8;

						ctx.clearRect(0, 0, w, h);

						// 背景底环
						ctx.strokeStyle = T.defaultBg;
						ctx.lineWidth = 6;
						ctx.beginPath();
						ctx.arc(cx, cy, r, 0, Math.PI * 2);
						ctx.stroke();

						// 进度环
						const p = progress();
						if (p > 0) {
							ctx.strokeStyle = p < 0.2 ? T.danger : T.accent;
							ctx.lineWidth = 6;
							ctx.lineCap = "round";
							ctx.beginPath();
							ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2, false);
							ctx.stroke();
						}
					}}
				/>

				<Text
					style={{
						fontSize: 26,
						fontWeight: "700",
						fontFamily: "monospace",
						color: timeLeft() < 10 ? T.danger : T.foreground,
					}}
				>
					{formatted()}
				</Text>
			</View>

			{/* 控制按钮组 */}
			<View style={{ flexDirection: "row", gap: space.x2 }}>
				<StyledButton
					label={running() ? "暂停" : timeLeft() === 0 ? "重新开始" : "开始"}
					icon={running() ? "pause" : "play"}
					variant={running() ? 1 : 0}
					size="sm"
					onPress={() => {
						if (timeLeft() === 0) {
							timeLeft.set(initial);
							running.set(true);
						} else {
							running.set(!running());
						}
					}}
				/>
				<StyledButton
					label="重置"
					icon="rotate-ccw"
					variant={4}
					size="sm"
					onPress={() => {
						running.set(false);
						timeLeft.set(initial);
					}}
				/>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Celebration（庆祝彩屑粒子动效）
// ---------------------------------------------------------------------------

interface ConfettiParticle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	color: string;
	rotation: number;
	vRot: number;
	shape: "rect" | "circle";
}

export interface CelebrationProps {
	active?: boolean | (() => boolean);
	count?: number;
	height?: number;
	width?: number | DimensionValue;
}

export function Celebration(props: CelebrationProps) {
	const height = () => props.height ?? 160;
	const count = props.count ?? 50;

	const colors = ["#0285ff", "#17a34a", "#eab308", "#f97316", "#a855f7", "#ec4899", "#22d3ee"];

	const particles = signal<ConfettiParticle[]>([]);
	const running = signal(false);

	const burst = () => {
		const list: ConfettiParticle[] = [];
		for (let i = 0; i < count; i++) {
			list.push({
				x: 150 + (Math.random() - 0.5) * 40,
				y: 30 + Math.random() * 20,
				vx: (Math.random() - 0.5) * 8,
				vy: -(Math.random() * 6 + 3),
				size: Math.random() * 5 + 4,
				color: colors[Math.floor(Math.random() * colors.length)],
				rotation: Math.random() * Math.PI * 2,
				vRot: (Math.random() - 0.5) * 0.2,
				shape: Math.random() > 0.4 ? "rect" : "circle",
			});
		}
		particles.set(list);
		running.set(true);
	};

	// 初始或 props 激活时触发
	effect(() => {
		const act = typeof props.active === "function" ? props.active() : props.active;
		if (act) burst();
	});

	// 动画物理演进循环
	effect(() => {
		if (!running()) return;
		const timer = setInterval(() => {
			const curr = particles();
			if (curr.length === 0) {
				running.set(false);
				return;
			}

			let alive = false;
			const nextList = curr.map((p) => {
				const nextY = p.y + p.vy;
				const nextVy = p.vy + 0.25; // 重力加速度
				const nextX = p.x + p.vx * 0.98; // 空气阻力
				if (nextY < height() + 20) alive = true;
				return {
					...p,
					x: nextX,
					y: nextY,
					vy: nextVy,
					rotation: p.rotation + p.vRot,
				};
			});

			if (!alive) {
				running.set(false);
				particles.set([]);
			} else {
				particles.set(nextList);
			}
		}, 30);

		return () => clearInterval(timer);
	});

	return (
		<View
			style={{
				width: props.width ?? "100%",
				height: height(),
				position: "relative",
				borderRadius: 16,
				backgroundColor: "transparent",
				overflow: "hidden",
			}}
		>
			<Canvas
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: "100%",
					height: height(),
				}}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					ctx.clearRect(0, 0, w, h);

					const list = particles();
					for (const p of list) {
						ctx.save();
						ctx.translate(p.x, p.y);
						ctx.rotate(p.rotation);
						ctx.fillStyle = p.color;

						if (p.shape === "rect") {
							ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.5);
						} else {
							ctx.beginPath();
							ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
							ctx.fill();
						}
						ctx.restore();
					}
				}}
			/>

			{/* 触发演示按钮 */}
			<View
				style={{
					position: "absolute",
					bottom: 12,
					left: 0,
					right: 0,
					alignItems: "center",
				}}
			>
				<StyledButton
					label="点燃庆祝动效 🎉"
					variant={0}
					size="sm"
					onPress={burst}
				/>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 演示组件
// ---------------------------------------------------------------------------

export function CarouselDemo() {
	const sampleCards = [
		{
			title: "里斯本热罗尼莫斯修道院",
			tag: "文化遗产",
			desc: "曼努埃尔式建筑杰作，1498 年达伽马出航前曾在此祈祷。",
		},
		{
			title: "贝伦塔水上要塞",
			tag: "地标",
			desc: "矗立在特茹河口的防御堡垒，是大航海时代航海家的出发点。",
		},
		{
			title: "圣胡斯塔升降机",
			tag: "观景点",
			desc: "新哥特式铸铁塔楼，顶部露台可 360 度俯瞰庞巴尔下城与罗西奥广场。",
		},
	];

	return (
		<DemoBlock title="Carousel 走马灯">
			<Carousel
				items={sampleCards}
				itemWidth={260}
				height={140}
				renderItem={(item) => (
					<View style={{ padding: space.x3, gap: space.x2 }}>
						<View
							style={{
								paddingHorizontal: 6,
								paddingVertical: 2,
								borderRadius: 4,
								backgroundColor: T.accentSoft,
								alignSelf: "flex-start",
							}}
						>
							<Text style={{ fontSize: text.xs.size, color: T.accentSoftFg, fontWeight: "600" }}>
								{item.tag}
							</Text>
						</View>
						<Text style={{ alignSelf: "flex-start", fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							{item.title}
						</Text>
						<Text style={{ alignSelf: "flex-start", fontSize: text.xs.size, color: T.muted }}>
							{item.desc}
						</Text>
					</View>
				)}
			/>
		</DemoBlock>
	);
}

export function FlashcardDemo() {
	return (
		<DemoBlock title="Flashcard 翻转闪卡">
			<View style={{ flexDirection: "row", gap: space.x4, flexWrap: "wrap" }}>
				<Flashcard
					front="什么是 GDP 中的消费（Consumption）支出？"
					back="个人和家庭在耐用品、非耐用品以及服务上的支出总和，通常占现代经济体产出的大部分。"
					tag="宏观经济学"
					counter="卡片 1 / 10"
				/>
			</View>
		</DemoBlock>
	);
}

export function TimerDemo() {
	return (
		<DemoBlock title="Timer 倒计时器">
			<Timer seconds={180} label="意面烹饪计时器" />
		</DemoBlock>
	);
}

export function CelebrationDemo() {
	return (
		<DemoBlock title="Celebration 庆祝彩屑">
			<Celebration height={160} />
		</DemoBlock>
	);
}

export function InteractiveDemo() {
	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<CarouselDemo />
			<FlashcardDemo />
			<TimerDemo />
			<CelebrationDemo />
		</View>
	);
}

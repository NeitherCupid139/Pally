// LoginCard —— 品牌动效登录卡片（顶部品牌抬头 + 中部无缝横向跑马灯图标 + 底部全宽胶囊按钮）。
//
// 视觉与动效规格：
// - 竖卡（圆角 28、纸面浅底、1px 柔边与柔和阴影），顶部居中 Pally 助理徽标 + 字标；
// - 中部通栏裁切槽内排列 6 枚圆润高饱和矢量图标（个人助理 / 安全审批 / 工具执行 / 贴心对话 / 智能规划 / 本地运行），
//   两份拷贝构成无缝水平跑马灯（原生 keyframes 在 UI 线程循环，零 JS 帧回调），两份拷贝共享各自相位错峰的上下微浮
//   与轻微摆角；点击单枚图标可弹性轻跳；
// - 底部双色加粗标语 + 全宽胶囊 OAuth 按钮（首颗深色实底、其余浅底描边，已登录态高亮绿底）+
//   跳过 / 继续 / 登录中等待与取消反馈；所有动态状态均收访问器，组件本身零业务逻辑。

import {
	Canvas,
	Path2D,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	type AnimatedValue,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type JSX,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { StyledButton, T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK, TEase } from "./motion";

export interface LoginCardProvider {
	id: string;
	label: string;
	/** 已登录命中该渠道时显示的文案（缺省沿用 `${label} · 已登录`）。 */
	activeLabel?: string;
	/** 胶囊视觉档位：`dark` 深色实底，`light` 浅底描边（默认）。 */
	tone?: "dark" | "light";
	/** 左侧品牌徽标工厂；不传时按内置 `github` / `google` / `microsoft` 矢量标兜底。 */
	lead?: (ctx: { dark: () => boolean; active: () => boolean }) => JSX.Element;
}

export interface LoginCardProps {
	/** 可选的登录方式列表（按传入顺序渲染为全宽胶囊按钮）。 */
	providers: readonly LoginCardProvider[];
	/** 当前已登录的渠道 id（用于高亮对应胶囊）。 */
	activeProviderId?: () => string | null;
	/** 当前已登录邮箱（非空时展示已登录徽标、账户行与主「继续」按钮）。 */
	signedInEmail?: () => string | null;
	/** 是否正在等待浏览器授权回调。 */
	pending?: () => boolean;
	/** 是否可重新打开已发起的浏览器授权页。 */
	hasPrompt?: () => boolean;
	/** 错误提示文案。 */
	error?: () => string | null;
	/** 选择某个登录渠道。 */
	onSelectProvider: (id: string) => void;
	/** 点击「继续」或「跳过登录，继续」。 */
	onContinue?: () => void;
	/** 点击「切换账户」退出当前账号。 */
	onSignOut?: () => void;
	/** 点击「重新打开浏览器」。 */
	onReopen?: () => void;
	/** 点击「取消登录」。 */
	onCancel?: () => void;
	/** 卡片最大宽度（默认 480）。 */
	maxWidth?: number;
	/** 顶部品牌名（默认 "Pally"）。 */
	brandName?: string;
	/** 底部双色标题前缀（默认 "登录账号，让 "）。 */
	headlinePrefix?: string;
	/** 底部双色标题高亮词（默认 "Pally"）。 */
	headlineAccent?: string;
	/** 底部双色标题后缀（默认 "\n随时随地同步协作。"）。 */
	headlineSuffix?: string;
	/** 已登录主按钮文案（默认 "继续"）。 */
	continueLabel?: string;
	/** 未登录跳过按钮文案（默认 "跳过登录，继续"）。 */
	skipLabel?: string;
	testID?: string;
}

const ICON_SIZE = 76;
const ICON_GAP = 28;
const SLOT_STEP = ICON_SIZE + ICON_GAP;
const ICON_COUNT = 6;
const SET_WIDTH = ICON_COUNT * SLOT_STEP;

// ---------------------------------------------------------------------------
// 矢量路径缓存（懒构建 Path2D，仅使用 arc / bezierCurveTo / quadraticCurveTo）
// ---------------------------------------------------------------------------

interface CachedPaths {
	emblemHead: Path2D;
	emblemEarLeft: Path2D;
	emblemEarRight: Path2D;
	emblemEyeLeft: Path2D;
	emblemEyeRight: Path2D;
	botHead: Path2D;
	botEarLeft: Path2D;
	botEarRight: Path2D;
	botEyeLeft: Path2D;
	botEyeRight: Path2D;
	shield: Path2D;
	gearTooth: Path2D;
	bubbleBody: Path2D;
	bubbleTail: Path2D;
	bubbleEyeLeft: Path2D;
	bubbleEyeRight: Path2D;
	sparkle: Path2D;
	termBody: Path2D;
	termCursor: Path2D;
}

let cachedPaths: CachedPaths | null = null;

function buildCapsule(x: number, y: number, w: number, h: number): Path2D {
	const r = w / 2;
	const p = new Path2D();
	p.arc(x + r, y + r, r, Math.PI, 0);
	p.lineTo(x + w, y + h - r);
	p.arc(x + r, y + h - r, r, 0, Math.PI);
	p.closePath();
	return p;
}

function buildRoundedRect(x: number, y: number, w: number, h: number, r: number): Path2D {
	const rr = Math.min(r, w / 2, h / 2);
	const p = new Path2D();
	p.moveTo(x + rr, y);
	p.lineTo(x + w - rr, y);
	p.quadraticCurveTo(x + w, y, x + w, y + rr);
	p.lineTo(x + w, y + h - rr);
	p.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
	p.lineTo(x + rr, y + h);
	p.quadraticCurveTo(x, y + h, x, y + h - rr);
	p.lineTo(x, y + rr);
	p.quadraticCurveTo(x, y, x + rr, y);
	p.closePath();
	return p;
}

function getPaths(): CachedPaths {
	if (cachedPaths) return cachedPaths;

	// 顶部品牌标：Pally 萌眼助理徽标（基于 28×28 视框）
	const emblemHead = buildRoundedRect(4.5, 8.2, 19, 16.2, 7.2);
	const emblemEarLeft = buildRoundedRect(2.0, 13.4, 3.6, 6.2, 1.8);
	const emblemEarRight = buildRoundedRect(22.4, 13.4, 3.6, 6.2, 1.8);
	const emblemEyeLeft = buildCapsule(8.8, 13.4, 3.0, 5.8);
	const emblemEyeRight = buildCapsule(16.2, 13.4, 3.0, 5.8);

	// 1. 亮蓝 Pally 个人助理头像（以 (0, 0) 为中心，绘制前先平移旋转）
	const botHead = buildRoundedRect(-25.5, -17.5, 51, 43, 18.5);
	const botEarLeft = buildRoundedRect(-31.5, -2.5, 9, 15.5, 4.5);
	const botEarRight = buildRoundedRect(22.5, -2.5, 9, 15.5, 4.5);
	const botEyeLeft = buildCapsule(-13.2, -4.5, 7.4, 15.2);
	const botEyeRight = buildCapsule(5.8, -4.5, 7.4, 15.2);

	// 2. 翠绿圆润安全审批护盾（基于 76×76 视框）
	const shield = new Path2D();
	shield.moveTo(38, 10);
	shield.quadraticCurveTo(50, 10, 61, 16.5);
	shield.quadraticCurveTo(64.5, 18.6, 64.5, 23);
	shield.bezierCurveTo(64.5, 43, 55.5, 57.5, 41.2, 65.5);
	shield.quadraticCurveTo(38, 67.4, 34.8, 65.5);
	shield.bezierCurveTo(20.5, 57.5, 11.5, 43, 11.5, 23);
	shield.quadraticCurveTo(11.5, 18.6, 15, 16.5);
	shield.quadraticCurveTo(26, 10, 38, 10);
	shield.closePath();

	// 3. 亮紫圆润六齿齿轮（单齿围绕 (0, 0) 旋转复用）
	const gearTooth = buildRoundedRect(-7.2, -30, 14.4, 60, 7.2);

	// 4. 糖果粉萌眼对话气泡（以 (0, 0) 为中心，绘制前先平移旋转）
	const bubbleBody = buildRoundedRect(-28, -22, 56, 42, 19);
	const bubbleTail = new Path2D();
	bubbleTail.moveTo(-18, 14);
	bubbleTail.quadraticCurveTo(-24, 23.5, -25.5, 26.5);
	bubbleTail.quadraticCurveTo(-26.5, 28.5, -23.5, 28);
	bubbleTail.quadraticCurveTo(-13, 25.5, -5, 19);
	bubbleTail.closePath();
	const bubbleEyeLeft = buildCapsule(-11.5, -8, 6.2, 13.5);
	const bubbleEyeRight = buildCapsule(5.3, -8, 6.2, 13.5);

	// 5. 暖金 AI 星芒（基于 76×76 视框）
	const sparkle = new Path2D();
	sparkle.moveTo(36, 12);
	sparkle.quadraticCurveTo(39, 12, 40, 16);
	sparkle.quadraticCurveTo(42, 32, 58, 35);
	sparkle.quadraticCurveTo(63, 36, 63, 40);
	sparkle.quadraticCurveTo(63, 44, 58, 45);
	sparkle.quadraticCurveTo(42, 48, 40, 64);
	sparkle.quadraticCurveTo(39, 68, 36, 68);
	sparkle.quadraticCurveTo(33, 68, 32, 64);
	sparkle.quadraticCurveTo(30, 48, 14, 45);
	sparkle.quadraticCurveTo(9, 44, 9, 40);
	sparkle.quadraticCurveTo(9, 36, 14, 35);
	sparkle.quadraticCurveTo(30, 32, 32, 16);
	sparkle.quadraticCurveTo(33, 12, 36, 12);
	sparkle.closePath();

	// 6. 天蓝本地终端窗口（以 (0, 0) 为中心，绘制前先平移旋转）
	const termBody = buildRoundedRect(-28, -22, 56, 44, 14);
	const termCursor = buildRoundedRect(1, 9.5, 14.5, 5.2, 2.6);

	cachedPaths = {
		emblemHead,
		emblemEarLeft,
		emblemEarRight,
		emblemEyeLeft,
		emblemEyeRight,
		botHead,
		botEarLeft,
		botEarRight,
		botEyeLeft,
		botEyeRight,
		shield,
		gearTooth,
		bubbleBody,
		bubbleTail,
		bubbleEyeLeft,
		bubbleEyeRight,
		sparkle,
		termBody,
		termCursor,
	};
	return cachedPaths;
}

// ---------------------------------------------------------------------------
// Canvas 绘制函数
// ---------------------------------------------------------------------------

function drawBrandEmblem(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	const paths = getPaths();
	cx.save();
	cx.scale(w / 28, h / 28);

	// 顶部天线与暖金圆珠
	cx.strokeStyle = "#1467DB";
	cx.lineWidth = 2.2;
	cx.lineCap = "round";
	cx.beginPath();
	cx.moveTo(14, 8.6);
	cx.lineTo(14, 4.6);
	cx.stroke();

	cx.fillStyle = "#FFB423";
	cx.beginPath();
	cx.arc(14, 3.6, 2.6, 0, Math.PI * 2);
	cx.fill();

	// 两侧圆耳
	cx.fillStyle = "#1467DB";
	cx.fill(paths.emblemEarLeft);
	cx.fill(paths.emblemEarRight);

	// 圆润主体与白色萌眼
	cx.fillStyle = "#1D82F6";
	cx.fill(paths.emblemHead);
	cx.fillStyle = "#FFFFFF";
	cx.fill(paths.emblemEyeLeft);
	cx.fill(paths.emblemEyeRight);

	cx.restore();
}

function drawMarqueeIcon(index: number, cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	const paths = getPaths();
	cx.save();
	cx.scale(w / ICON_SIZE, h / ICON_SIZE);

	switch (index) {
		case 0: {
			// 个人助理：亮蓝圆润助理头像 + 暖金天线珠
			cx.save();
			cx.translate(38, 40);
			cx.rotate(-0.06);
			cx.strokeStyle = "#1467DB";
			cx.lineWidth = 5.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(0, -17);
			cx.lineTo(0, -25.5);
			cx.stroke();
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, -27.5, 6.0, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#1467DB";
			cx.fill(paths.botEarLeft);
			cx.fill(paths.botEarRight);
			cx.fillStyle = "#1D82F6";
			cx.fill(paths.botHead);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.botEyeLeft);
			cx.fill(paths.botEyeRight);
			cx.restore();
			break;
		}
		case 1: {
			// 安全审批：翠绿圆润护盾 + 白色对勾
			cx.fillStyle = "#34C992";
			cx.fill(paths.shield);
			cx.save();
			cx.clip(paths.shield);
			cx.fillStyle = "#25B680";
			cx.fillRect(38, 8, 30, 62);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 7.2;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(25.5, 38.5);
			cx.lineTo(34.5, 47.5);
			cx.lineTo(51.5, 29.5);
			cx.stroke();
			break;
		}
		case 2: {
			// 工具执行：亮紫圆润六齿齿轮
			cx.save();
			cx.translate(38, 38);
			cx.fillStyle = "#8E5CF6";
			for (let k = 0; k < 3; k++) {
				cx.save();
				cx.rotate((k * Math.PI) / 3);
				cx.fill(paths.gearTooth);
				cx.restore();
			}
			cx.beginPath();
			cx.arc(0, 0, 21.5, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#7C3AED";
			cx.beginPath();
			cx.arc(0, 0, 14.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, 0, 8.8, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case 3: {
			// 贴心对话：糖果粉萌眼对话气泡
			cx.save();
			cx.translate(38, 37);
			cx.rotate(-0.08);
			cx.fillStyle = "#F571B6";
			cx.fill(paths.bubbleBody);
			cx.fill(paths.bubbleTail);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.bubbleEyeLeft);
			cx.fill(paths.bubbleEyeRight);
			cx.restore();
			break;
		}
		case 4: {
			// 智能规划：暖金 AI 星芒
			cx.fillStyle = "#FFB423";
			cx.fill(paths.sparkle);
			cx.fillStyle = "#FDE047";
			cx.beginPath();
			cx.arc(58, 18, 5.5, 0, Math.PI * 2);
			cx.fill();
			break;
		}
		case 5: {
			// 本地运行：天蓝圆润终端窗口 >_
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.06);
			cx.fillStyle = "#38BDF8";
			cx.fill(paths.termBody);
			cx.save();
			cx.clip(paths.termBody);
			cx.fillStyle = "#0EA5E9";
			cx.fillRect(-30, -24, 60, 15.5);
			cx.restore();
			cx.fillStyle = "#E0F2FE";
			for (const dotX of [-16.5, -10, -3.5]) {
				cx.beginPath();
				cx.arc(dotX, -15, 2.2, 0, Math.PI * 2);
				cx.fill();
			}
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.4;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(-15.5, -1);
			cx.lineTo(-6.5, 5.5);
			cx.lineTo(-15.5, 12);
			cx.stroke();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.termCursor);
			cx.restore();
			break;
		}
	}

	cx.restore();
}

function drawGoogleMark(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	const cx0 = w / 2;
	const cy0 = h / 2;
	const r = Math.min(w, h) * 0.36;
	cx.lineWidth = Math.max(2.6, w * 0.16);
	cx.lineCap = "butt";

	// 红（上段）
	cx.strokeStyle = "#EB4335";
	cx.beginPath();
	cx.arc(cx0, cy0, r, -Math.PI * 0.78, -Math.PI * 0.18);
	cx.stroke();
	// 黄（左段）
	cx.strokeStyle = "#FBBC05";
	cx.beginPath();
	cx.arc(cx0, cy0, r, Math.PI * 0.78, Math.PI * 1.22);
	cx.stroke();
	// 绿（下段）
	cx.strokeStyle = "#34A853";
	cx.beginPath();
	cx.arc(cx0, cy0, r, Math.PI * 0.15, Math.PI * 0.78);
	cx.stroke();
	// 蓝（右弧 + 横杠）
	cx.strokeStyle = "#4285F4";
	cx.beginPath();
	cx.arc(cx0, cy0, r, -0.02, Math.PI * 0.19);
	cx.stroke();
	cx.fillStyle = "#4285F4";
	const barH = Math.max(2.4, h * 0.15);
	cx.fillRect(cx0 - 0.5, cy0 - barH / 2, r + cx.lineWidth * 0.45, barH);
}

function drawMicrosoftMark(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	const pad = w * 0.12;
	const gap = w * 0.08;
	const sq = (w - pad * 2 - gap) / 2;
	const tiles: [number, number, string][] = [
		[pad, pad, "#F25325"],
		[pad + sq + gap, pad, "#80BC06"],
		[pad, pad + sq + gap, "#05A6F0"],
		[pad + sq + gap, pad + sq + gap, "#FEBA08"],
	];
	for (const [x, y, fill] of tiles) {
		cx.fillStyle = fill;
		cx.fillRect(x, y, sq, sq);
	}
}

function DefaultProviderLead(props: { id: string; dark: () => boolean; active: () => boolean }) {
	const color = () => (props.active() ? "#166534" : props.dark() ? "#FFFFFF" : "#141416");
	return (
		<View style={{ width: 20, height: 20, alignItems: "center", justifyContent: "center" }}>
			{props.id === "google" ? (
				<Canvas style={{ width: 19, height: 19 }} draw={drawGoogleMark} />
			) : props.id === "microsoft" ? (
				<Canvas style={{ width: 19, height: 19 }} draw={drawMicrosoftMark} />
			) : props.id === "github" ? (
				<Icons name="github" size={19} color={color()} />
			) : (
				<Icons name="globe" size={18} color={color()} />
			)}
		</View>
	);
}

// ---------------------------------------------------------------------------
// 中部无缝横向跑马灯
// ---------------------------------------------------------------------------

const MARQUEE_LABELS = [
	"个人助理",
	"安全审批",
	"工具执行",
	"贴心对话",
	"智能规划",
	"本地运行",
] as const;

function LoginCardMarquee() {
	const still = reduceMotion();
	const scrollX = createAnimatedValue(0);
	const bobs = Array.from({ length: ICON_COUNT }, () => createAnimatedValue(0));
	const tilts = Array.from({ length: ICON_COUNT }, () => createAnimatedValue(0));
	const pops = Array.from({ length: ICON_COUNT * 2 }, () => createAnimatedValue(1));

	const tiltDegs = tilts.map((t) =>
		t.interpolate({ inputRange: [-1, 1], outputRange: ["-5deg", "5deg"] }),
	);

	if (!still) {
		void scrollX.keyframes([0, -SET_WIDTH], {
			duration: 15000,
			iterations: "infinite",
			easing: "linear",
		});
		for (let i = 0; i < ICON_COUNT; i++) {
			void bobs[i]!.keyframes([0, -4, 4, 0], {
				duration: 2400 + i * 120,
				delay: i * 260,
				iterations: "infinite",
				easing: TEase.inOut,
			});
			void tilts[i]!.keyframes(i % 2 === 0 ? [0, -1, 1, 0] : [0, 1, -1, 0], {
				duration: 2800 + i * 160,
				delay: i * 210,
				iterations: "infinite",
				easing: TEase.inOut,
			});
		}
	}

	effect(() => () => {
		void scrollX.stop();
		for (const v of bobs) void v.stop();
		for (const v of tilts) void v.stop();
		for (const v of pops) void v.stop();
	});

	const popIcon = (slotIdx: number) => {
		if (still) return;
		const pop = pops[slotIdx];
		if (!pop) return;
		void pop.keyframes([1, 1.15, 0.96, 1], {
			duration: 360,
			easing: TEase.smoothOut,
		});
	};

	const renderIconSlot = (copy: number, iconIdx: number) => {
		const slotIdx = copy * ICON_COUNT + iconIdx;
		const bobY = bobs[iconIdx]!;
		const rotate = tiltDegs[iconIdx]!;
		const popScale = pops[slotIdx]!;
		const drawFn = (cx: CanvasRenderingContext2D, size: CanvasSize) =>
			drawMarqueeIcon(iconIdx, cx, size);

		return (
			<View
				role="button"
				accessibilityLabel={MARQUEE_LABELS[iconIdx] ?? "功能图标"}
				onPress={() => popIcon(slotIdx)}
				style={{
					width: ICON_SIZE,
					height: ICON_SIZE,
					flexShrink: 0,
					alignItems: "center",
					justifyContent: "center",
					cursor: "pointer",
					transform: [
						{ translateY: bobY },
						{ rotate },
						{ scale: popScale },
					],
				}}
			>
				<Canvas style={{ width: ICON_SIZE, height: ICON_SIZE }} draw={drawFn} />
			</View>
		);
	};

	return (
		<View
			style={{
				width: "100%",
				height: 96,
				overflow: "hidden",
				position: "relative",
				marginTop: 30,
				marginBottom: 28,
			}}
		>
			<View
				style={{
					position: "absolute",
					left: -22,
					top: 0,
					bottom: 0,
					width: SET_WIDTH * 2,
					flexDirection: "row",
					alignItems: "center",
					gap: ICON_GAP,
					transform: [{ translateX: scrollX }],
				}}
			>
				{[0, 1].map((copy) =>
					Array.from({ length: ICON_COUNT }, (_, idx) => renderIconSlot(copy, idx)),
				)}
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// LoginCard 主体
// ---------------------------------------------------------------------------

export function LoginCard(props: LoginCardProps) {
	const isDarkScheme = () => colorScheme() === "dark";
	const cardBg = () => (isDarkScheme() ? "#1C1C1F" : "#FAFAFA");
	const cardBorder = () => (isDarkScheme() ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)");
	const inkColor = () => (isDarkScheme() ? "#F5F5F7" : "#1D2432");
	const mutedColor = () => (isDarkScheme() ? "rgba(255,255,255,0.58)" : "rgba(0,0,0,0.52)");

	const activeId = () => props.activeProviderId?.() ?? null;
	const signedEmail = () => props.signedInEmail?.() ?? null;
	const isPending = () => !!props.pending?.();
	const hasPrompt = () => !!props.hasPrompt?.();
	const errorText = () => props.error?.() ?? null;
	const isSignedIn = () => signedEmail() !== null || activeId() !== null;

	const brandName = () => props.brandName ?? "Pally";
	const headlinePrefix = () => props.headlinePrefix ?? "登录账号，让 ";
	const headlineAccent = () => props.headlineAccent ?? "Pally";
	const headlineSuffix = () => props.headlineSuffix ?? "\n随时随地同步协作。";
	const continueLabel = () => props.continueLabel ?? "继续";
	const skipLabel = () => props.skipLabel ?? "跳过登录，继续";

	return (
		<View
			testID={props.testID}
			style={{
				width: props.maxWidth ?? 480,
				maxWidth: "100%",
				borderRadius: 28,
				overflow: "hidden",
				backgroundColor: cardBg(),
				borderWidth: 1,
				borderColor: cardBorder(),
				boxShadow: "0 14px 36px -14px rgba(0,0,0,0.14), 0 2px 6px rgba(0,0,0,0.04)",
			}}
		>
			{/* 顶部居中品牌抬头 */}
			<View
				style={{
					paddingTop: 26,
					paddingHorizontal: 26,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 8,
				}}
			>
				<Canvas style={{ width: 28, height: 28 }} draw={drawBrandEmblem} />
				<Text
					style={{
						fontSize: 19,
						fontWeight: "700",
						letterSpacing: -0.4,
						color: inkColor(),
					}}
				>
					{brandName()}
				</Text>
				<If when={isSignedIn()}>
					<View
						style={{
							marginLeft: 2,
							paddingHorizontal: 8,
							paddingVertical: 2,
							borderRadius: 999,
							backgroundColor: "rgba(31,138,71,0.12)",
						}}
					>
						<Text style={{ fontSize: 11.5, fontWeight: "600", color: "#1F8A47" }}>
							已登录
						</Text>
					</View>
				</If>
			</View>

			{/* 中部通栏无缝跑马灯 */}
			<LoginCardMarquee />

			{/* 底部双色加粗标语 */}
			<View style={{ paddingHorizontal: 26 }}>
				<Text
					style={{
						fontSize: 22,
						lineHeight: 30,
						fontWeight: "700",
						letterSpacing: -0.4,
						color: inkColor(),
					}}
				>
					{headlinePrefix()}
					<Text style={{ color: "#1D82F6", fontWeight: "700" }}>
						{headlineAccent()}
					</Text>
					{headlineSuffix()}
				</Text>
			</View>

			{/* 全宽胶囊登录按钮与状态区 */}
			<View
				style={{
					paddingHorizontal: 26,
					paddingTop: 18,
					paddingBottom: 24,
					gap: 10,
				}}
			>
				<Each of={props.providers} key={(p) => p.id}>
					{(item) => {
						const p = item();
						const active = () => activeId() === p.id;
						const darkTone = () => p.tone === "dark" && !active();
						const label = () =>
							isPending()
								? "在浏览器中完成登录…"
								: active()
									? (p.activeLabel ?? `${p.label} · 已登录`)
									: p.label;

						const bg = () => {
							if (active()) return "#ECFDF3";
							if (darkTone()) return isDarkScheme() ? "#101013" : "#141416";
							return isDarkScheme() ? "rgba(255,255,255,0.08)" : "#F6F6F7";
						};
						const hoverBg = () => {
							if (active()) return "#DCFCE7";
							if (darkTone()) return isDarkScheme() ? "#1F1F24" : "#242428";
							return isDarkScheme() ? "rgba(255,255,255,0.13)" : "#EFEFF1";
						};
						const pressedBg = () => {
							if (active()) return "#D1FAE5";
							if (darkTone()) return "#09090B";
							return isDarkScheme() ? "rgba(255,255,255,0.18)" : "#E7E7EA";
						};
						const fg = () => {
							if (active()) return "#166534";
							if (darkTone()) return "#FFFFFF";
							return isDarkScheme() ? "#F5F5F7" : "#141416";
						};
						const borderColor = () => {
							if (active()) return "rgba(31,138,71,0.28)";
							if (darkTone()) return isDarkScheme() ? "rgba(255,255,255,0.16)" : "transparent";
							return isDarkScheme() ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)";
						};

						return (
							<Button
								accessibilityLabel={label()}
								onPress={() => {
									if (!isPending()) props.onSelectProvider(p.id);
								}}
								style={{
									width: "100%",
									height: 46,
									borderRadius: 999,
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "center",
									gap: 10,
									paddingHorizontal: 18,
									backgroundColor: bg(),
									borderWidth: active() || !darkTone() || isDarkScheme() ? 1 : 0,
									borderColor: borderColor(),
									opacity: isPending() ? 0.55 : 1,
									...MOTION_FEEDBACK,
								}}
								hoverStyle={isPending() ? {} : { backgroundColor: hoverBg() }}
								activeStyle={
									isPending()
										? {}
										: { backgroundColor: pressedBg(), transform: [{ scale: 0.98 }] }
								}
								focusStyle={isPending() ? {} : { boxShadow: FOCUS_RING }}
							>
								{p.lead ? (
									p.lead({ dark: darkTone, active })
								) : (
									<DefaultProviderLead
										id={p.id}
										dark={darkTone}
										active={active}
									/>
								)}
								<Text
									style={{
										fontSize: 15,
										fontWeight: "600",
										color: fg(),
									}}
								>
									{label()}
								</Text>
							</Button>
						);
					}}
				</Each>

				{/* 等待浏览器回调 */}
				<If when={isPending()}>
					<View style={{ gap: 8, paddingTop: 2 }}>
						<Text
							style={{
								fontSize: 12,
								lineHeight: 17,
								color: mutedColor(),
								textAlign: "center",
							}}
						>
							已在浏览器打开 Pally 登录页；完成授权后自动继续。
						</Text>
						<If when={hasPrompt()}>
							<View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
								<StyledButton
									label="重新打开浏览器"
									variant={3}
									size="sm"
									onPress={props.onReopen}
								/>
								<StyledButton
									label="取消登录"
									variant={4}
									size="sm"
									onPress={props.onCancel}
								/>
							</View>
						</If>
					</View>
				</If>

				{/* 错误信息 */}
				<If when={errorText() !== null}>
					<Text
						style={{
							fontSize: 12.5,
							lineHeight: 18,
							color: "#B42318",
							textAlign: "center",
						}}
					>
						{errorText() ?? ""}
					</Text>
				</If>

				{/* 已登录态：账号邮箱 + 切换账户 + 主「继续」胶囊 */}
				<If when={isSignedIn()}>
					<View style={{ gap: 10, paddingTop: 2 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								gap: 8,
							}}
						>
							<Text
								style={{
									flex: 1,
									fontSize: 12.5,
									color: mutedColor(),
									numberOfLines: 1,
								}}
							>
								{signedEmail() ?? ""}
							</Text>
							<If when={!!props.onSignOut}>
								<StyledButton
									label="切换账户"
									variant={4}
									size="sm"
									onPress={props.onSignOut}
								/>
							</If>
						</View>
						<If when={!!props.onContinue}>
							<Button
								accessibilityLabel={continueLabel()}
								onPress={() => props.onContinue?.()}
								style={{
									width: "100%",
									height: 44,
									borderRadius: 999,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: T.accent,
									...MOTION_FEEDBACK,
								}}
								hoverStyle={{ backgroundColor: T.accentHover }}
								activeStyle={{
									backgroundColor: T.accentHover,
									transform: [{ scale: 0.98 }],
								}}
								focusStyle={{ boxShadow: FOCUS_RING }}
							>
								<Text
									style={{
										fontSize: 15,
										fontWeight: "600",
										color: T.accentFg,
									}}
								>
									{continueLabel()}
								</Text>
							</Button>
						</If>
					</View>
				</If>

				{/* 未登录态：居中跳过胶囊按钮 */}
				<If when={!isSignedIn() && !!props.onContinue}>
					<Button
						accessibilityLabel={skipLabel()}
						onPress={() => props.onContinue?.()}
						style={{
							alignSelf: "center",
							height: 36,
							paddingHorizontal: 16,
							borderRadius: 999,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: "transparent",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{
							backgroundColor: isDarkScheme()
								? "rgba(255,255,255,0.08)"
								: "rgba(0,0,0,0.05)",
						}}
						activeStyle={{ transform: [{ scale: 0.98 }] }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<Text
							style={{
								fontSize: 13,
								fontWeight: "500",
								color: mutedColor(),
							}}
						>
							{skipLabel()}
						</Text>
					</Button>
				</If>
			</View>
		</View>
	);
}

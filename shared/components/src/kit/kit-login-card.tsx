// LoginCard —— 品牌动效登录卡片（顶部品牌抬头 + 中部无缝横向跑马灯图标 + 底部全宽胶囊按钮）。
//
// 视觉与动效规格：
// - 竖卡（圆角 28、纸面浅底、1px 柔边与柔和阴影），顶部居中 Pally 击掌双色徽标 + 字标；
// - 中部通栏裁切槽内排列 6 枚圆润高饱和矢量图标，两份拷贝构成无缝水平跑马灯（原生 keyframes
//   在 UI 线程循环，零 JS 帧回调），两份拷贝共享各自相位错峰的上下微浮与轻微摆角；点击单枚图标可弹性轻跳；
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
	/** 卡片最大宽度（默认 360）。 */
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
	emblemLeft: Path2D;
	emblemRight: Path2D;
	planeBody: Path2D;
	planeCrease: Path2D;
	globeCircle: Path2D;
	globeLand1: Path2D;
	globeLand2: Path2D;
	globeLand3: Path2D;
	globeLand4: Path2D;
	arrow: Path2D;
	heart: Path2D;
	eyeLeft: Path2D;
	eyeRight: Path2D;
	sparkle: Path2D;
	cloud: Path2D;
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

function getPaths(): CachedPaths {
	if (cachedPaths) return cachedPaths;

	// 顶部品牌标：双色击掌剪影（基于 28×28 视框）
	const emblemLeft = new Path2D();
	emblemLeft.moveTo(6.2, 23.2);
	emblemLeft.bezierCurveTo(4.2, 18.4, 5.2, 11.4, 7.2, 8.6);
	emblemLeft.quadraticCurveTo(8.5, 6.8, 10.3, 8.2);
	emblemLeft.lineTo(13.6, 13.8);
	emblemLeft.bezierCurveTo(15.2, 16.4, 15.0, 21.0, 12.2, 23.4);
	emblemLeft.quadraticCurveTo(8.8, 25.4, 6.2, 23.2);
	emblemLeft.closePath();

	const emblemRight = new Path2D();
	emblemRight.moveTo(15.6, 23.8);
	emblemRight.bezierCurveTo(12.2, 22.0, 11.6, 17.4, 12.4, 12.6);
	emblemRight.lineTo(13.8, 7.6);
	emblemRight.quadraticCurveTo(14.6, 5.4, 16.9, 6.2);
	emblemRight.bezierCurveTo(19.6, 7.2, 22.2, 13.8, 21.8, 19.8);
	emblemRight.quadraticCurveTo(21.0, 24.8, 15.6, 23.8);
	emblemRight.closePath();

	// 1. 蓝色斜飞纸飞机（基于 76×76 视框）
	const planeBody = new Path2D();
	planeBody.moveTo(59, 13);
	planeBody.quadraticCurveTo(69, 9, 64, 19);
	planeBody.lineTo(46, 61);
	planeBody.quadraticCurveTo(42, 69, 37, 61);
	planeBody.lineTo(31, 46);
	planeBody.quadraticCurveTo(30, 44, 28, 43);
	planeBody.lineTo(14, 38);
	planeBody.quadraticCurveTo(6, 34, 14, 30);
	planeBody.closePath();

	const planeCrease = new Path2D();
	planeCrease.moveTo(29, 44);
	planeCrease.lineTo(61, 15);
	planeCrease.lineTo(38, 52);
	planeCrease.quadraticCurveTo(34, 51, 29, 44);
	planeCrease.closePath();

	// 2. 翠绿地球 + 4 块圆润大陆
	const globeCircle = new Path2D();
	globeCircle.arc(38, 38, 30, 0, Math.PI * 2);

	const globeLand1 = new Path2D();
	globeLand1.moveTo(11, 20);
	globeLand1.quadraticCurveTo(20, 12, 30, 15);
	globeLand1.quadraticCurveTo(34, 21, 29, 28);
	globeLand1.quadraticCurveTo(23, 35, 14, 33);
	globeLand1.quadraticCurveTo(8, 28, 11, 20);
	globeLand1.closePath();

	const globeLand2 = new Path2D();
	globeLand2.moveTo(45, 13);
	globeLand2.quadraticCurveTo(58, 11, 66, 21);
	globeLand2.quadraticCurveTo(68, 32, 56, 34);
	globeLand2.quadraticCurveTo(46, 33, 44, 23);
	globeLand2.quadraticCurveTo(42, 16, 45, 13);
	globeLand2.closePath();

	const globeLand3 = new Path2D();
	globeLand3.moveTo(29, 42);
	globeLand3.quadraticCurveTo(42, 38, 49, 47);
	globeLand3.quadraticCurveTo(50, 58, 39, 65);
	globeLand3.quadraticCurveTo(29, 64, 26, 53);
	globeLand3.quadraticCurveTo(25, 45, 29, 42);
	globeLand3.closePath();

	const globeLand4 = new Path2D();
	globeLand4.moveTo(8, 44);
	globeLand4.quadraticCurveTo(17, 42, 20, 51);
	globeLand4.quadraticCurveTo(21, 60, 13, 64);
	globeLand4.quadraticCurveTo(6, 56, 8, 44);
	globeLand4.closePath();

	// 3. 亮紫圆润弧形转发箭头
	const arrow = new Path2D();
	arrow.moveTo(11, 56);
	arrow.bezierCurveTo(12, 31, 26, 26, 45, 27);
	arrow.lineTo(45, 21);
	arrow.quadraticCurveTo(45, 13, 52, 18);
	arrow.lineTo(63, 29);
	arrow.quadraticCurveTo(69, 34, 63, 39);
	arrow.lineTo(52, 50);
	arrow.quadraticCurveTo(45, 55, 45, 47);
	arrow.lineTo(45, 42);
	arrow.bezierCurveTo(30, 41, 22, 46, 16, 58);
	arrow.quadraticCurveTo(12, 62, 11, 56);
	arrow.closePath();

	// 4. 糖果粉萌眼爱心（以 (0, 0) 为中心，绘制前先旋转微倾）
	const heart = new Path2D();
	heart.moveTo(0, -13);
	heart.bezierCurveTo(5, -26, 27, -26, 29, -7);
	heart.bezierCurveTo(31, 10, 12, 22, 0, 29);
	heart.bezierCurveTo(-12, 22, -31, 10, -29, -7);
	heart.bezierCurveTo(-27, -26, -5, -26, 0, -13);
	heart.closePath();

	const eyeLeft = buildCapsule(-8.5, -7, 5.4, 12);
	const eyeRight = buildCapsule(3.1, -7, 5.4, 12);

	// 5. 暖金 AI 星芒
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

	// 6. 天蓝同步云朵
	const cloud = new Path2D();
	cloud.arc(23, 44, 14, Math.PI * 0.5, Math.PI * 1.56);
	cloud.arc(38, 31, 17, Math.PI * 1.08, Math.PI * 1.94);
	cloud.arc(53, 45, 13, Math.PI * 1.55, Math.PI * 0.5);
	cloud.lineTo(23, 58);
	cloud.closePath();

	cachedPaths = {
		emblemLeft,
		emblemRight,
		planeBody,
		planeCrease,
		globeCircle,
		globeLand1,
		globeLand2,
		globeLand3,
		globeLand4,
		arrow,
		heart,
		eyeLeft,
		eyeRight,
		sparkle,
		cloud,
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

	cx.fillStyle = "#FACC15";
	cx.fill(paths.emblemLeft);

	cx.fillStyle = "#F472B6";
	cx.fill(paths.emblemRight);

	// 顶部三条放射小短线
	cx.strokeStyle = "#F59E0B";
	cx.lineWidth = 1.6;
	cx.lineCap = "round";
	cx.beginPath();
	cx.moveTo(9.2, 4.6);
	cx.lineTo(8.4, 2.5);
	cx.moveTo(12.2, 3.8);
	cx.lineTo(12.4, 1.5);
	cx.stroke();

	cx.strokeStyle = "#F472B6";
	cx.beginPath();
	cx.moveTo(15.2, 4.3);
	cx.lineTo(16.2, 2.3);
	cx.stroke();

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
			cx.fillStyle = "#1D82F6";
			cx.fill(paths.planeBody);
			cx.fillStyle = "#1467DB";
			cx.fill(paths.planeCrease);
			break;
		}
		case 1: {
			cx.fillStyle = "#34C992";
			cx.fill(paths.globeCircle);
			cx.save();
			cx.clip(paths.globeCircle);
			cx.fillStyle = "#1D9468";
			cx.fill(paths.globeLand1);
			cx.fill(paths.globeLand2);
			cx.fill(paths.globeLand3);
			cx.fill(paths.globeLand4);
			cx.restore();
			break;
		}
		case 2: {
			cx.fillStyle = "#8E5CF6";
			cx.fill(paths.arrow);
			break;
		}
		case 3: {
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.1);
			cx.fillStyle = "#F571B6";
			cx.fill(paths.heart);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.eyeLeft);
			cx.fill(paths.eyeRight);
			cx.restore();
			break;
		}
		case 4: {
			cx.fillStyle = "#FFB423";
			cx.fill(paths.sparkle);
			cx.fillStyle = "#FDE047";
			cx.beginPath();
			cx.arc(58, 18, 5.5, 0, Math.PI * 2);
			cx.fill();
			break;
		}
		case 5: {
			cx.fillStyle = "#38BDF8";
			cx.fill(paths.cloud);
			cx.fillStyle = "#FFFFFF";
			for (const dotX of [26, 38, 50]) {
				cx.beginPath();
				cx.arc(dotX, 44, 3.6, 0, Math.PI * 2);
				cx.fill();
			}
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
	"消息直达",
	"全球协同",
	"一键转发",
	"贴心陪伴",
	"智能灵感",
	"云端同步",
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
				width: "100%",
				maxWidth: props.maxWidth ?? 360,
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
					paddingTop: 24,
					paddingHorizontal: 22,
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
			<View style={{ paddingHorizontal: 22 }}>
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
					<Text style={{ color: "#F472B6", fontWeight: "700" }}>
						{headlineAccent()}
					</Text>
					{headlineSuffix()}
				</Text>
			</View>

			{/* 全宽胶囊登录按钮与状态区 */}
			<View
				style={{
					paddingHorizontal: 22,
					paddingTop: 18,
					paddingBottom: 22,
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

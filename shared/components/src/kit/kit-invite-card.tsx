// InviteCard —— 邀请卡片（顶部轨道头像与链环徽标 + 中部可复制邀请链接胶囊 + 底部多渠道快捷分享）。
//
// 视觉与交互规格：
// - 外层纯白圆角卡片（borderRadius 34、1px 轻描边与柔和悬浮影），内嵌顶部浅灰圆角主视觉区（borderRadius 24）；
// - 主视觉区右上角为黑色圆形关闭按钮，背景绘制两条细腻轨道弧线，沿轨道漂浮 4 枚白边圆形头像（含景深微虚化层次）
//   与 1 枚双色链环悬浮白圆徽标；支持自然微幅呼吸漂浮与点击轻弹（自动尊重 reduceMotion）；
// - 中部为胶囊形邀请链接框，右侧提供双叠方块复制按钮，点击写入系统剪贴板并切换为绿色已复制反馈；
// - 底部为五枚高清 Canvas 绘制的圆角方形应用图标（Email / iMessage / LinkedIn / X / WhatsApp），悬停轻抬、点击回弹。

import {
	Canvas,
	Clipboard,
	Image,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type ImageAsset,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { FOCUS_RING, MOTION_FEEDBACK, TEase } from "./motion";

export type InviteShareChannelId =
	| "email"
	| "imessage"
	| "linkedin"
	| "x"
	| "whatsapp";

export interface InviteShareChannel {
	id: InviteShareChannelId;
	label: string;
}

export interface InviteCardProps {
	/** 主视觉区标题（默认 "邀请"）。 */
	title?: string;
	/** 主视觉区说明文案（默认 "将此链接发送给好友或团队成员，\n方便他们快速加入协作。"）。 */
	description?: string;
	/** 中部链接区标签（默认 "你的邀请链接"）。 */
	linkLabel?: string;
	/** 邀请链接地址（默认 "https://pally.local/invite/6329103"）。 */
	link?: string;
	/** 底部渠道区标签（默认 "分享到"）。 */
	shareLabel?: string;
	/** 可选自定义头像图片列表（最多 4 张，缺省使用内置矢量人像）。 */
	avatars?: readonly ImageAsset[];
	/** 可选自定义分享渠道列表（默认 Email / iMessage / LinkedIn / X / WhatsApp）。 */
	channels?: readonly InviteShareChannel[];
	/** 卡片宽度（默认 420）。 */
	width?: number;
	/** 是否显示右上角关闭按钮（默认 true）。 */
	closable?: boolean;
	/** 点击右上角关闭按钮时触发。 */
	onClose?: () => void;
	/** 复制链接成功时触发。 */
	onCopy?: (link: string) => void;
	/** 点击某个分享渠道时触发。 */
	onShare?: (channel: InviteShareChannelId) => void;
	testID?: string;
}

const DEFAULT_CHANNELS: readonly InviteShareChannel[] = [
	{ id: "email", label: "Email" },
	{ id: "imessage", label: "iMessage" },
	{ id: "linkedin", label: "LinkedIn" },
	{ id: "x", label: "X" },
	{ id: "whatsapp", label: "WhatsApp" },
];

// ---------------------------------------------------------------------------
// Canvas 绘图辅助（仅使用基础路径指令，兼容全端宿主）
// ---------------------------------------------------------------------------

function traceRoundedRect(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	const rad = Math.min(r, w / 2, h / 2);
	cx.beginPath();
	cx.moveTo(x + rad, y);
	cx.lineTo(x + w - rad, y);
	cx.quadraticCurveTo(x + w, y, x + w, y + rad);
	cx.lineTo(x + w, y + h - rad);
	cx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
	cx.lineTo(x + rad, y + h);
	cx.quadraticCurveTo(x, y + h, x, y + h - rad);
	cx.lineTo(x, y + rad);
	cx.quadraticCurveTo(x, y, x + rad, y);
	cx.closePath();
}

/** 绘制主视觉区背景上的双层弧形轨道线。 */
function drawHeroOrbits(
	dark: boolean,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 396, h / 258);

	const glow = cx.createRadialGradient(210, 72, 12, 210, 72, 195);
	if (dark) {
		glow.addColorStop(0, "rgba(255, 255, 255, 0.05)");
		glow.addColorStop(1, "rgba(255, 255, 255, 0)");
	} else {
		glow.addColorStop(0, "rgba(255, 255, 255, 0.78)");
		glow.addColorStop(1, "rgba(255, 255, 255, 0)");
	}
	cx.fillStyle = glow;
	cx.fillRect(0, 0, 396, 258);

	const strokeMain = dark ? "rgba(255, 255, 255, 0.11)" : "rgba(0, 0, 0, 0.085)";
	const strokeSub = dark ? "rgba(255, 255, 255, 0.07)" : "rgba(0, 0, 0, 0.055)";

	cx.strokeStyle = strokeMain;
	cx.lineWidth = 1.25;
	cx.beginPath();
	cx.moveTo(164, -6);
	cx.bezierCurveTo(96, 36, 98, 128, 192, 134);
	cx.bezierCurveTo(276, 139, 342, 108, 412, 68);
	cx.stroke();

	cx.strokeStyle = strokeSub;
	cx.lineWidth = 1.05;
	cx.beginPath();
	cx.moveTo(188, -10);
	cx.bezierCurveTo(106, 40, 104, 136, 200, 140);
	cx.bezierCurveTo(286, 144, 352, 114, 414, 78);
	cx.stroke();

	cx.restore();
}

/** 内置 4 枚现代极简矢量人像（暖调柔焦 / 清晰棕发 / 黑白棚拍 / 暖光侧影）。 */
function drawFallbackPortrait(
	variant: number,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 64, h / 64);

	if (variant === 0) {
		const bg = cx.createLinearGradient(0, 0, 64, 64);
		bg.addColorStop(0, "#EFE6DC");
		bg.addColorStop(1, "#D8C6B4");
		cx.fillStyle = bg;
		cx.fillRect(0, 0, 64, 64);

		cx.fillStyle = "#9C7B63";
		cx.beginPath();
		cx.arc(32, 27, 15, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#C9A58B";
		cx.beginPath();
		cx.ellipse(32, 56, 22, 16, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#E7C4A8";
		cx.beginPath();
		cx.ellipse(32, 29, 11, 13, 0, 0, Math.PI * 2);
		cx.fill();
	} else if (variant === 1) {
		const bg = cx.createLinearGradient(0, 0, 0, 64);
		bg.addColorStop(0, "#E7DFD5");
		bg.addColorStop(1, "#D5C9BC");
		cx.fillStyle = bg;
		cx.fillRect(0, 0, 64, 64);

		cx.fillStyle = "#4A2E20";
		cx.beginPath();
		cx.moveTo(16, 56);
		cx.quadraticCurveTo(14, 16, 32, 13);
		cx.quadraticCurveTo(50, 16, 48, 56);
		cx.closePath();
		cx.fill();

		cx.fillStyle = "#2E2A28";
		cx.beginPath();
		cx.ellipse(32, 59, 18, 13, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#E0B495";
		cx.fillRect(28, 39, 8, 9);
		cx.fillStyle = "#F0C8AC";
		cx.beginPath();
		cx.ellipse(32, 30, 10.5, 13, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#4A2E20";
		cx.beginPath();
		cx.moveTo(21, 28);
		cx.quadraticCurveTo(25, 16, 34, 17);
		cx.quadraticCurveTo(27, 21, 22, 30);
		cx.closePath();
		cx.fill();
		cx.beginPath();
		cx.moveTo(43, 28);
		cx.quadraticCurveTo(39, 16, 32, 17);
		cx.quadraticCurveTo(38, 21, 42, 30);
		cx.closePath();
		cx.fill();

		cx.fillStyle = "#3B2820";
		cx.beginPath();
		cx.arc(28, 29.5, 1.35, 0, Math.PI * 2);
		cx.arc(36, 29.5, 1.35, 0, Math.PI * 2);
		cx.fill();
		cx.strokeStyle = "#C17C6B";
		cx.lineWidth = 1.4;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(29.5, 36.2);
		cx.quadraticCurveTo(32, 37.6, 34.5, 36.2);
		cx.stroke();
	} else if (variant === 2) {
		cx.fillStyle = "#EFEFF1";
		cx.fillRect(0, 0, 64, 64);

		cx.fillStyle = "#161618";
		cx.beginPath();
		cx.ellipse(32, 60, 22, 16, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#C7C7CC";
		cx.fillRect(27.5, 39, 9, 9);

		cx.fillStyle = "#2C2C30";
		cx.beginPath();
		cx.ellipse(32, 24, 12, 11.5, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#E1E1E5";
		cx.beginPath();
		cx.ellipse(32, 30, 10, 12.2, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "rgba(44, 44, 48, 0.42)";
		cx.beginPath();
		cx.arc(32, 33, 9.6, 0.15 * Math.PI, 0.85 * Math.PI);
		cx.fill();

		cx.fillStyle = "#1F1F23";
		cx.beginPath();
		cx.arc(28.5, 29, 1.3, 0, Math.PI * 2);
		cx.arc(35.5, 29, 1.3, 0, Math.PI * 2);
		cx.fill();
		cx.strokeStyle = "#3A3A40";
		cx.lineWidth = 1.25;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(29.5, 36);
		cx.quadraticCurveTo(32, 37.2, 34.5, 36);
		cx.stroke();
	} else {
		const bg = cx.createLinearGradient(0, 0, 64, 64);
		bg.addColorStop(0, "#E9EEF2");
		bg.addColorStop(1, "#D2D7DC");
		cx.fillStyle = bg;
		cx.fillRect(0, 0, 64, 64);

		cx.fillStyle = "rgba(255, 250, 240, 0.72)";
		cx.fillRect(38, 0, 26, 64);

		cx.fillStyle = "#526373";
		cx.beginPath();
		cx.ellipse(26, 58, 22, 16, -0.15, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#3B281E";
		cx.beginPath();
		cx.ellipse(30, 26, 12, 12, 0, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#E5B692";
		cx.beginPath();
		cx.ellipse(32, 31, 9.5, 11.5, 0.08, 0, Math.PI * 2);
		cx.fill();

		cx.fillStyle = "#2E2018";
		cx.beginPath();
		cx.arc(35.5, 30.5, 1.3, 0, Math.PI * 2);
		cx.fill();
	}

	cx.restore();
}

/** 绘制悬浮白圆里的双色倾斜链环图标（上环浅灰、下环纯黑）。 */
function drawLinkGlyph(
	dark: boolean,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.translate(w / 2, h / 2);
	cx.rotate((45 * Math.PI) / 180);
	const s = Math.min(w, h) / 48;
	cx.scale(s, s);

	cx.lineCap = "round";
	cx.lineJoin = "round";
	cx.lineWidth = 3.4;

	cx.strokeStyle = dark ? "#8E8E93" : "#8A8A91";
	cx.beginPath();
	cx.moveTo(-2.5, -5.5);
	cx.lineTo(-9.5, -5.5);
	cx.arc(-9.5, 0, 5.5, -Math.PI / 2, Math.PI / 2, true);
	cx.lineTo(-2.5, 5.5);
	cx.stroke();

	cx.strokeStyle = dark ? "#F5F5F7" : "#111114";
	cx.beginPath();
	cx.moveTo(2.5, -5.5);
	cx.lineTo(9.5, -5.5);
	cx.arc(9.5, 0, 5.5, -Math.PI / 2, Math.PI / 2, false);
	cx.lineTo(2.5, 5.5);
	cx.stroke();

	cx.strokeStyle = dark ? "#D4D4D8" : "#111114";
	cx.beginPath();
	cx.moveTo(-5.2, 0);
	cx.lineTo(5.2, 0);
	cx.stroke();

	cx.restore();
}

/** 绘制胶囊右侧双叠圆角方块复制图标（后方浅灰、前方纯黑）。 */
function drawCopyGlyph(
	dark: boolean,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 24, h / 24);

	traceRoundedRect(cx, 9.5, 9.5, 10.5, 10.5, 2.6);
	cx.fillStyle = dark ? "#71717A" : "#9CA3AF";
	cx.fill();

	traceRoundedRect(cx, 4, 4, 10.5, 10.5, 2.6);
	cx.fillStyle = dark ? "#F4F4F5" : "#111114";
	cx.fill();

	cx.restore();
}

/** 绘制底部 5 枚圆角方形分享渠道图标（64×64 基准视框）。 */
function drawShareAppIcon(
	channel: InviteShareChannelId,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 64, h / 64);

	switch (channel) {
		case "email": {
			traceRoundedRect(cx, 0, 0, 64, 64, 15);
			const g = cx.createLinearGradient(0, 0, 0, 64);
			g.addColorStop(0, "#3CA2FF");
			g.addColorStop(1, "#0B6DF4");
			cx.fillStyle = g;
			cx.fill();

			traceRoundedRect(cx, 12, 19, 40, 26, 4.5);
			cx.fillStyle = "#FFFFFF";
			cx.fill();

			cx.strokeStyle = "rgba(11, 109, 244, 0.22)";
			cx.lineWidth = 1.6;
			cx.beginPath();
			cx.moveTo(14, 43);
			cx.lineTo(27.5, 31.5);
			cx.moveTo(50, 43);
			cx.lineTo(36.5, 31.5);
			cx.stroke();

			cx.strokeStyle = "#177CF7";
			cx.lineWidth = 2.4;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(13.5, 21);
			cx.lineTo(32, 35.5);
			cx.lineTo(50.5, 21);
			cx.stroke();
			break;
		}

		case "imessage": {
			traceRoundedRect(cx, 0, 0, 64, 64, 15);
			const g = cx.createLinearGradient(0, 0, 0, 64);
			g.addColorStop(0, "#66F172");
			g.addColorStop(1, "#14C537");
			cx.fillStyle = g;
			cx.fill();

			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.ellipse(32, 30.5, 20.5, 16.5, 0, 0, Math.PI * 2);
			cx.fill();

			cx.beginPath();
			cx.moveTo(19, 41);
			cx.quadraticCurveTo(16.5, 48.5, 12.5, 50.2);
			cx.quadraticCurveTo(21, 49.5, 26.5, 45.2);
			cx.closePath();
			cx.fill();
			break;
		}

		case "linkedin": {
			traceRoundedRect(cx, 0, 0, 64, 64, 15);
			const g = cx.createLinearGradient(0, 0, 0, 64);
			g.addColorStop(0, "#1275CC");
			g.addColorStop(1, "#0A5CA8");
			cx.fillStyle = g;
			cx.fill();

			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(19.5, 19.5, 3.8, 0, Math.PI * 2);
			cx.fill();

			traceRoundedRect(cx, 16.1, 26.5, 6.8, 21.5, 1.4);
			cx.fill();

			traceRoundedRect(cx, 27.5, 26.5, 6.6, 21.5, 1.4);
			cx.fill();

			cx.beginPath();
			cx.moveTo(33.5, 32);
			cx.bezierCurveTo(35.5, 26.8, 40.5, 25.6, 44.5, 26.8);
			cx.bezierCurveTo(48.8, 28.1, 50.5, 31.8, 50.5, 37.2);
			cx.lineTo(50.5, 46.6);
			cx.quadraticCurveTo(50.5, 48, 49.1, 48);
			cx.lineTo(45.1, 48);
			cx.quadraticCurveTo(43.7, 48, 43.7, 46.6);
			cx.lineTo(43.7, 37.8);
			cx.bezierCurveTo(43.7, 33.9, 42.1, 32.1, 39.2, 32.1);
			cx.bezierCurveTo(36.2, 32.1, 34.1, 34.2, 34.1, 37.8);
			cx.lineTo(34.1, 46.6);
			cx.closePath();
			cx.fill();
			break;
		}

		case "x": {
			traceRoundedRect(cx, 0, 0, 64, 64, 15);
			const g = cx.createLinearGradient(0, 0, 0, 64);
			g.addColorStop(0, "#1D1D20");
			g.addColorStop(1, "#060608");
			cx.fillStyle = g;
			cx.fill();

			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.moveTo(15.5, 15.5);
			cx.lineTo(25.2, 15.5);
			cx.lineTo(48.5, 48.5);
			cx.lineTo(38.8, 48.5);
			cx.closePath();
			cx.fill();

			cx.fillStyle = "#0C0C0E";
			cx.beginPath();
			cx.moveTo(19.6, 18.2);
			cx.lineTo(23.6, 18.2);
			cx.lineTo(44.4, 45.8);
			cx.lineTo(40.4, 45.8);
			cx.closePath();
			cx.fill();

			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 3.2;
			cx.lineCap = "butt";
			cx.beginPath();
			cx.moveTo(46.2, 15.8);
			cx.lineTo(17.5, 48.2);
			cx.stroke();
			break;
		}

		case "whatsapp": {
			traceRoundedRect(cx, 0, 0, 64, 64, 15);
			const g = cx.createLinearGradient(0, 0, 0, 64);
			g.addColorStop(0, "#5DF175");
			g.addColorStop(1, "#14C439");
			cx.fillStyle = g;
			cx.fill();

			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 3.4;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.arc(32.5, 31.2, 17, 0.78 * Math.PI, 2.52 * Math.PI);
			cx.stroke();

			cx.beginPath();
			cx.moveTo(19.2, 42.2);
			cx.lineTo(15.2, 49.2);
			cx.lineTo(23.5, 46.4);
			cx.stroke();

			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.moveTo(25.2, 22.8);
			cx.quadraticCurveTo(23.6, 23.2, 23.2, 25.2);
			cx.bezierCurveTo(22.6, 28.8, 25.4, 34.4, 29.8, 37.8);
			cx.bezierCurveTo(33.4, 40.5, 37.6, 41.6, 40.2, 40.6);
			cx.quadraticCurveTo(41.8, 39.8, 41.8, 37.9);
			cx.lineTo(41.5, 35.8);
			cx.quadraticCurveTo(41.3, 34.8, 40.1, 34.3);
			cx.lineTo(37.4, 33.3);
			cx.quadraticCurveTo(36.3, 32.9, 35.6, 33.7);
			cx.lineTo(34.5, 34.9);
			cx.bezierCurveTo(32.3, 33.9, 30.1, 31.8, 29.1, 29.5);
			cx.lineTo(30.3, 28.3);
			cx.quadraticCurveTo(31.1, 27.6, 30.7, 26.5);
			cx.lineTo(29.7, 23.9);
			cx.quadraticCurveTo(29.2, 22.6, 27.9, 22.6);
			cx.closePath();
			cx.fill();
			break;
		}
	}

	traceRoundedRect(cx, 0.5, 0.5, 63, 63, 14.5);
	cx.strokeStyle = "rgba(255, 255, 255, 0.16)";
	cx.lineWidth = 1;
	cx.stroke();

	cx.restore();
}

// ---------------------------------------------------------------------------
// 悬浮轨道节点布局（基准宽 396 × 高 258）
// ---------------------------------------------------------------------------

interface OrbitAvatarSpec {
	x: number;
	y: number;
	size: number;
	blurred?: boolean;
	bobDuration: number;
	bobDelay: number;
}

const ORBIT_AVATARS: readonly OrbitAvatarSpec[] = [
	{ x: 132, y: 12, size: 54, blurred: true, bobDuration: 3400, bobDelay: 0 },
	{ x: 112, y: 84, size: 58, bobDuration: 3000, bobDelay: 320 },
	{ x: 214, y: 94, size: 58, bobDuration: 3200, bobDelay: 680 },
	{ x: 294, y: 68, size: 58, bobDuration: 2900, bobDelay: 460 },
];

// ---------------------------------------------------------------------------
// InviteCard 主组件
// ---------------------------------------------------------------------------

export function InviteCard(props: InviteCardProps) {
	const isDark = () => colorScheme() === "dark";
	const still = reduceMotion();

	const copied = signal(false);
	const activeChannel = signal<InviteShareChannelId | null>(null);
	const timers = new Set<ReturnType<typeof setTimeout>>();

	const avatarBobs = ORBIT_AVATARS.map(() => createAnimatedValue(0));
	const avatarPops = ORBIT_AVATARS.map(() => createAnimatedValue(1));
	const linkBob = createAnimatedValue(0);
	const linkPop = createAnimatedValue(1);

	if (!still) {
		ORBIT_AVATARS.forEach((spec, i) => {
			void avatarBobs[i]!.keyframes([0, -3.5, 2.5, 0], {
				duration: spec.bobDuration,
				delay: spec.bobDelay,
				iterations: "infinite",
				easing: TEase.inOut,
			});
		});
		void linkBob.keyframes([0, -4, 2, 0], {
			duration: 3100,
			delay: 200,
			iterations: "infinite",
			easing: TEase.inOut,
		});
	}

	effect(() => () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
		for (const v of avatarBobs) void v.stop();
		for (const v of avatarPops) void v.stop();
		void linkBob.stop();
		void linkPop.stop();
	});

	const schedule = (fn: () => void, ms: number) => {
		const id = setTimeout(() => {
			timers.delete(id);
			fn();
		}, ms);
		timers.add(id);
	};

	const linkText = () => props.link ?? "https://pally.local/invite/6329103";
	const titleText = () => props.title ?? "邀请";
	const descText = () =>
		props.description ?? "将此链接发送给好友或团队成员，\n方便他们快速加入协作。";
	const linkLabelText = () => props.linkLabel ?? "你的邀请链接";
	const shareLabelText = () => props.shareLabel ?? "分享到";
	const channels = props.channels ?? DEFAULT_CHANNELS;
	const closable = props.closable !== false;

	const handleCopy = () => {
		const url = linkText();
		void Clipboard.writeText(url);
		copied.set(true);
		if (!still) {
			void linkPop.keyframes([1, 1.12, 0.96, 1], {
				duration: 340,
				easing: TEase.smoothOut,
			});
		}
		props.onCopy?.(url);
		schedule(() => copied.set(false), 1800);
	};

	const handleShare = (channel: InviteShareChannelId) => {
		activeChannel.set(channel);
		props.onShare?.(channel);
		schedule(() => {
			if (activeChannel() === channel) activeChannel.set(null);
		}, 900);
	};

	const popAvatar = (idx: number) => {
		if (still) return;
		void avatarPops[idx]!.keyframes([1, 1.12, 0.95, 1], {
			duration: 360,
			easing: TEase.smoothOut,
		});
	};

	const cardBg = () => (isDark() ? "#1C1C1F" : "#FFFFFF");
	const cardBorder = () => (isDark() ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)");
	const heroBg = () => (isDark() ? "#252529" : "#F5F5F7");
	const inkColor = () => (isDark() ? "#F5F5F7" : "#111114");
	const mutedColor = () => (isDark() ? "rgba(255,255,255,0.60)" : "#68686F");
	const pillBg = () => (isDark() ? "#161619" : "#FFFFFF");
	const pillBorder = () => (isDark() ? "rgba(255,255,255,0.12)" : "#E7E7EB");
	const ringColor = () => (isDark() ? "#2E2E34" : "#FFFFFF");

	return (
		<View
			testID={props.testID}
			style={{
				width: props.width ?? 420,
				maxWidth: "100%",
				borderRadius: 34,
				backgroundColor: cardBg(),
				borderWidth: 1,
				borderColor: cardBorder(),
				boxShadow:
					"0 20px 50px -16px rgba(0, 0, 0, 0.22), 0 4px 12px rgba(0, 0, 0, 0.06)",
				padding: 12,
			}}
		>
			{/* 顶部浅灰主视觉卡 */}
			<View
				style={{
					position: "relative",
					width: "100%",
					height: 258,
					borderRadius: 24,
					backgroundColor: heroBg(),
					overflow: "hidden",
				}}
			>
				<Canvas
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: "100%",
						height: 258,
					}}
					draw={(cx, size) => drawHeroOrbits(isDark(), cx, size)}
				/>

				{ORBIT_AVATARS.map((spec, idx) => {
					const innerSize = spec.size - 10;
					const customAsset = props.avatars?.[idx];
					return (
						<View
							role="button"
							accessibilityLabel={`受邀成员头像 ${idx + 1}`}
							onPress={() => popAvatar(idx)}
							style={{
								position: "absolute",
								left: spec.x,
								top: spec.y,
								width: spec.size,
								height: spec.size,
								borderRadius: spec.size / 2,
								backgroundColor: ringColor(),
								alignItems: "center",
								justifyContent: "center",
								boxShadow:
									"0 8px 20px -6px rgba(0, 0, 0, 0.14), 0 2px 6px rgba(0, 0, 0, 0.06)",
								cursor: "pointer",
								transform: [
									{ translateY: avatarBobs[idx]! },
									{ scale: avatarPops[idx]! },
								],
							}}
						>
							<View
								style={{
									width: innerSize,
									height: innerSize,
									borderRadius: innerSize / 2,
									overflow: "hidden",
									...(spec.blurred ? { filter: "blur(1.4px)", opacity: 0.88 } : {}),
								}}
							>
								{customAsset ? (
									<Image
										src={customAsset}
										resizeMode="cover"
										style={{ width: innerSize, height: innerSize }}
									/>
								) : (
									<Canvas
										style={{ width: innerSize, height: innerSize }}
										draw={(cx, size) => drawFallbackPortrait(idx, cx, size)}
									/>
								)}
							</View>
						</View>
					);
				})}

				{/* 悬浮双色链环徽标 */}
				<View
					role="button"
					accessibilityLabel="复制邀请链接"
					onPress={handleCopy}
					style={{
						position: "absolute",
						left: 226,
						top: 34,
						width: 56,
						height: 56,
						borderRadius: 28,
						backgroundColor: isDark() ? "#2F2F35" : "#FFFFFF",
						alignItems: "center",
						justifyContent: "center",
						boxShadow:
							"0 10px 24px -6px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.06)",
						cursor: "pointer",
						transform: [{ translateY: linkBob }, { scale: linkPop }],
					}}
				>
					<Canvas
						style={{ width: 32, height: 32 }}
						draw={(cx, size) => drawLinkGlyph(isDark(), cx, size)}
					/>
				</View>

				{/* 右上角圆形关闭按钮 */}
				<If when={closable}>
					<Button
						accessibilityLabel="关闭邀请弹窗"
						onPress={() => props.onClose?.()}
						style={{
							position: "absolute",
							top: 12,
							right: 12,
							width: 38,
							height: 38,
							borderRadius: 19,
							backgroundColor: isDark() ? "#F5F5F7" : "#0A0A0C",
							alignItems: "center",
							justifyContent: "center",
							boxShadow: "0 4px 12px rgba(0, 0, 0, 0.16)",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{
							backgroundColor: isDark() ? "#FFFFFF" : "#222226",
							transform: [{ scale: 1.04 }],
						}}
						activeStyle={{ transform: [{ scale: 0.94 }] }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<Icons
							name="x"
							size={18}
							color={isDark() ? "#111114" : "#FFFFFF"}
							strokeWidth={2.2}
						/>
					</Button>
				</If>

				{/* 左下角标题与说明 */}
				<View
					style={{
						position: "absolute",
						left: 20,
						right: 20,
						bottom: 18,
						gap: 6,
					}}
				>
					<Text
						style={{
							fontSize: 19,
							lineHeight: 24,
							fontWeight: "600",
							letterSpacing: -0.35,
							color: inkColor(),
						}}
					>
						{titleText()}
					</Text>
					<Text
						style={{
							fontSize: 14.5,
							lineHeight: 21,
							fontWeight: "400",
							color: mutedColor(),
						}}
					>
						{descText()}
					</Text>
				</View>
			</View>

			{/* 下半区：邀请链接复制框 + 分享渠道 */}
			<View
				style={{
					paddingHorizontal: 14,
					paddingTop: 22,
					paddingBottom: 14,
					gap: 22,
				}}
			>
				{/* 中部：邀请链接胶囊框 */}
				<View style={{ gap: 10 }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
						}}
					>
						<Text
							style={{
								fontSize: 14,
								lineHeight: 19,
								fontWeight: "500",
								color: inkColor(),
							}}
						>
							{linkLabelText()}
						</Text>
						<If when={copied()}>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									fontWeight: "600",
									color: "#16A34A",
								}}
							>
								已复制到剪贴板
							</Text>
						</If>
					</View>

					<View
						style={{
							height: 50,
							borderRadius: 999,
							backgroundColor: pillBg(),
							borderWidth: 1,
							borderColor: copied() ? "rgba(22, 163, 74, 0.45)" : pillBorder(),
							paddingLeft: 18,
							paddingRight: 8,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "space-between",
							gap: 10,
							...MOTION_FEEDBACK,
						}}
					>
						<Text
							numberOfLines={1}
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: 15,
								lineHeight: 20,
								fontWeight: "400",
								color: mutedColor(),
							}}
						>
							{linkText()}
						</Text>
						<Button
							accessibilityLabel={copied() ? "已复制链接" : "复制邀请链接"}
							onPress={handleCopy}
							style={{
								width: 36,
								height: 36,
								borderRadius: 18,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: copied()
									? "rgba(22, 163, 74, 0.12)"
									: "transparent",
								...MOTION_FEEDBACK,
							}}
							hoverStyle={{
								backgroundColor: copied()
									? "rgba(22, 163, 74, 0.16)"
									: isDark()
										? "rgba(255, 255, 255, 0.08)"
										: "rgba(0, 0, 0, 0.05)",
							}}
							activeStyle={{ transform: [{ scale: 0.92 }] }}
							focusStyle={{ boxShadow: FOCUS_RING }}
						>
							<If
								when={copied()}
								else={
									<Canvas
										style={{ width: 20, height: 20 }}
										draw={(cx, size) => drawCopyGlyph(isDark(), cx, size)}
									/>
								}
							>
								<Icons name="check" size={17} color="#16A34A" strokeWidth={2.5} />
							</If>
						</Button>
					</View>
				</View>

				{/* 底部：分享到五枚应用图标 */}
				<View style={{ gap: 12 }}>
					<Text
						style={{
							fontSize: 14,
							lineHeight: 19,
							fontWeight: "500",
							color: inkColor(),
						}}
					>
						{shareLabelText()}
					</Text>

					<View
						style={{
							flexDirection: "row",
							alignItems: "flex-start",
							justifyContent: "space-between",
							gap: 8,
						}}
					>
						{channels.map((ch) => {
							const isSelected = () => activeChannel() === ch.id;
							return (
								<Button
									accessibilityLabel={`通过 ${ch.label} 分享邀请`}
									onPress={() => handleShare(ch.id)}
									style={{
										width: 66,
										alignItems: "center",
										gap: 7,
										backgroundColor: "transparent",
										...MOTION_FEEDBACK,
									}}
									hoverStyle={{ transform: [{ translateY: -2 }, { scale: 1.04 }] }}
									activeStyle={{ transform: [{ scale: 0.94 }] }}
									focusStyle={{ boxShadow: FOCUS_RING }}
								>
									<View
										style={{
											width: 54,
											height: 54,
											borderRadius: 14,
											overflow: "hidden",
											boxShadow: isSelected()
												? "0 0 0 2.5px rgba(4, 133, 247, 0.45), 0 8px 18px -6px rgba(0, 0, 0, 0.18)"
												: "0 6px 16px -6px rgba(0, 0, 0, 0.18), 0 2px 4px rgba(0, 0, 0, 0.06)",
										}}
									>
										<Canvas
											style={{ width: 54, height: 54 }}
											draw={(cx, size) => drawShareAppIcon(ch.id, cx, size)}
										/>
									</View>
									<Text
										numberOfLines={1}
										style={{
											fontSize: 12.5,
											lineHeight: 16,
											fontWeight: isSelected() ? "600" : "400",
											color: isSelected() ? inkColor() : mutedColor(),
											textAlign: "center",
										}}
									>
										{ch.label}
									</Text>
								</Button>
							);
						})}
					</View>
				</View>
			</View>
		</View>
	);
}

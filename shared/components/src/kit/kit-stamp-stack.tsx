// 套件 · 邮票叠卡（StampStack）—— 复刻 Replay 齿孔邮票扇形叠放 + 核验标签 +
// 暗场放大 3D 倾角与斜向网纹全息高光检视组件。
//
// 纯展示与交互组件（零业务逻辑）：
//   · 齿孔轮廓：`<Canvas>` 用精确内凹半圆弧绘制四边邮票齿孔与纸缘暗影；
//   · 三枚邮票：
//       003 深曜石徽标邮票（底部带多色频谱条）
//       002 暖银灰宣言邮票（"Your data stays yours."）
//       001 钴蓝全息拱带邮票（"Replay" + 45° 雕版交叉网纹与随光标游走的金属光泽）
//   · 悬停交互：浮出旋转对齐的 `RL-2026-00X` + `VERIFIED` 双胶囊核验签，其余邮票轻暗；
//   · 暗场检视：点击任意邮票在 `Overlay` 暗场中放大居中，光标移动驱动原生
//               `perspective + rotateX/rotateY` 3D 倾角与实时全息网纹高光，底边浮出频谱条。

import {
	Canvas,
	Overlay,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	windowSize,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type ViewRef,
} from "nsgo";
import { DemoBlock, T } from "./kit";
import {
	TEase,
	TDuration,
	createExitPresence,
} from "./motion";

export type StampVariant = "replay" | "manifesto" | "emblem";

/** 城市地标专属邮票内画（可选；给出时优先替代默认 variant 几何）。 */
export type StampArtwork = "oriental-pearl" | "wukang" | "bund";

export interface StampItem {
	id: string;
	serial: string;
	issued: string;
	verified?: boolean;
	variant: StampVariant;
	/** 城市地标专属内画（如上海三地标：东方明珠 / 武康大楼 / 外滩）。 */
	artwork?: StampArtwork;
	title?: string;
	subtitle?: string;
	/** 001 钴蓝邮票底栏左下微字（可选，缺省使用 Replay 默认文案）。 */
	footerLeft?: string;
	/** 001 钴蓝邮票底栏右下微字（可选，缺省使用 Replay 默认文案）。 */
	footerRight?: string;
	/** 扇形叠放时的静止旋转角（度）。 */
	fanAngle: number;
	/** 扇形叠放时相对舞台中心的水平/垂直偏移（px）。 */
	fanOffsetX: number;
	fanOffsetY: number;
}

export const DEFAULT_STAMPS: StampItem[] = [
	{
		id: "stamp-003",
		serial: "RL-2026-003",
		issued: "003",
		verified: true,
		variant: "emblem",
		title: "Replay Mark",
		fanAngle: -13.5,
		fanOffsetX: -74,
		fanOffsetY: 36,
	},
	{
		id: "stamp-002",
		serial: "RL-2026-002",
		issued: "002",
		verified: true,
		variant: "manifesto",
		title: "Your data\nstays yours.",
		fanAngle: -4.2,
		fanOffsetX: -18,
		fanOffsetY: -6,
	},
	{
		id: "stamp-001",
		serial: "RL-2026-001",
		issued: "001",
		verified: true,
		variant: "replay",
		title: "Replay",
		fanAngle: 7.2,
		fanOffsetX: 66,
		fanOffsetY: -10,
	},
];

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const SERIF = "Georgia, 'Times New Roman', serif";

/** 频谱条配色（与视频底栏及 003 邮票底边一致的多色竖条条码）。 */
const SPECTRUM_BANDS: readonly { color: string; weight: number }[] = [
	{ color: "#1D4D8F", weight: 2.2 },
	{ color: "#367CC4", weight: 2.0 },
	{ color: "#68B5EA", weight: 2.6 },
	{ color: "#9CD4F7", weight: 1.6 },
	{ color: "#58A6DE", weight: 2.1 },
	{ color: "#4C6A2A", weight: 1.8 },
	{ color: "#6A8A36", weight: 2.8 },
	{ color: "#88A84B", weight: 2.2 },
	{ color: "#5C7632", weight: 2.1 },
	{ color: "#7B7D80", weight: 1.9 },
	{ color: "#9EA0A3", weight: 2.6 },
	{ color: "#B8BABE", weight: 2.1 },
	{ color: "#8E9094", weight: 2.3 },
	{ color: "#E6C72E", weight: 1.1 },
	{ color: "#F2DC5D", weight: 0.7 },
	{ color: "#4D9CE0", weight: 1.7 },
	{ color: "#7EC0F2", weight: 1.4 },
	{ color: "#4F6C2B", weight: 2.4 },
	{ color: "#72943C", weight: 2.6 },
	{ color: "#3F5822", weight: 1.9 },
];

/** 绘制频谱竖条条码（供 003 邮票底边与暗场底栏复用）。 */
function drawSpectrumBar(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
) {
	const totalWeight = SPECTRUM_BANDS.reduce((acc, b) => acc + b.weight, 0);
	let cursorX = x;
	for (let i = 0; i < SPECTRUM_BANDS.length; i++) {
		const band = SPECTRUM_BANDS[i]!;
		const bw = (band.weight / totalWeight) * w;
		cx.fillStyle = band.color;
		cx.fillRect(cursorX, y, bw + 0.6, h);
		// 极细竖向纹理切线，营造光学色带质感
		const stripes = Math.max(2, Math.round(bw / 4));
		for (let s = 0; s < stripes; s++) {
			const sx = cursorX + (s / stripes) * bw;
			cx.fillStyle = s % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.09)";
			cx.fillRect(sx, y, Math.max(1, bw / (stripes * 2)), h);
		}
		cursorX += bw;
	}
}

/**
 * 追踪一张四边带规则内凹半圆齿孔的邮票外轮廓路径。
 * 四个角保留方正白齿，齿孔均匀分布在四条边之间。
 */
function traceStampPath(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	notchesX: number,
	notchesY: number,
	toothR: number,
) {
	cx.beginPath();
	cx.moveTo(x, y);

	// 顶边（左 → 右），齿孔向下内凹
	const stepX = w / (notchesX + 1);
	for (let i = 1; i <= notchesX; i++) {
		const nx = x + i * stepX;
		cx.lineTo(nx - toothR, y);
		cx.arc(nx, y, toothR, Math.PI, 0, true);
	}
	cx.lineTo(x + w, y);

	// 右边（上 → 下），齿孔向左内凹
	const stepY = h / (notchesY + 1);
	for (let i = 1; i <= notchesY; i++) {
		const ny = y + i * stepY;
		cx.lineTo(x + w, ny - toothR);
		cx.arc(x + w, ny, toothR, -Math.PI / 2, Math.PI / 2, true);
	}
	cx.lineTo(x + w, y + h);

	// 底边（右 → 左），齿孔向上内凹
	for (let i = notchesX; i >= 1; i--) {
		const nx = x + i * stepX;
		cx.lineTo(nx + toothR, y + h);
		cx.arc(nx, y + h, toothR, 0, Math.PI, true);
	}
	cx.lineTo(x, y + h);

	// 左边（下 → 上），齿孔向右内凹
	for (let i = notchesY; i >= 1; i--) {
		const ny = y + i * stepY;
		cx.lineTo(x, ny + toothR);
		cx.arc(x, ny, toothR, Math.PI / 2, -Math.PI / 2, true);
	}
	cx.closePath();
}

/** 绘制 Replay 三条扫弧徽标（白色方框内的黑色拱带，用于 003 邮票左上角）。 */
function drawEmblemMark(cx: CanvasRenderingContext2D, x: number, y: number, size: number) {
	cx.save();
	cx.fillStyle = "#F7F8FA";
	cx.fillRect(x, y, size, size);

	cx.beginPath();
	cx.rect(x, y, size, size);
	cx.clip();

	// 黑色底拱区
	cx.fillStyle = "#0B0C10";
	cx.beginPath();
	cx.moveTo(x + size * 0.08, y + size);
	cx.quadraticCurveTo(x + size * 0.16, y + size * 0.12, x + size * 0.92, y + size * 0.24);
	cx.lineTo(x + size, y + size);
	cx.closePath();
	cx.fill();

	// 白色切弧丝带（复刻 Replay 标记的三道弧线）
	cx.strokeStyle = "#F7F8FA";
	cx.lineCap = "round";
	const ribbons = [
		{ x0: 0.24, cx1: 0.28, cy1: 0.24, x1: 0.96, y1: 0.24, lw: 0.09 },
		{ x0: 0.44, cx1: 0.48, cy1: 0.34, x1: 1.02, y1: 0.48, lw: 0.085 },
		{ x0: 0.65, cx1: 0.72, cy1: 0.52, x1: 1.04, y1: 0.78, lw: 0.08 },
	];
	for (const r of ribbons) {
		cx.lineWidth = size * r.lw;
		cx.beginPath();
		cx.moveTo(x + size * r.x0, y + size * 1.04);
		cx.quadraticCurveTo(x + size * r.cx1, y + size * r.cy1, x + size * r.x1, y + size * r.y1);
		cx.stroke();
	}
	cx.restore();
}

/**
 * 绘制 001「Replay」钴蓝全息雕版邮票内画：
 * 深钴蓝底 + 45° 雕版交叉网纹 + 扫掠拱形金属丝带 + 随光标游走的全息高光与底栏微字。
 */
function drawReplayArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	lx: number,
	ly: number,
	active: boolean,
	item: StampItem,
) {
	// 1. 深钴蓝底色渐变
	const bg = cx.createLinearGradient(x, y, x + w * 0.85, y + h);
	bg.addColorStop(0, "#102850");
	bg.addColorStop(0.42, "#153D77");
	bg.addColorStop(0.78, "#1B5598");
	bg.addColorStop(1, "#133C73");
	cx.fillStyle = bg;
	cx.fillRect(x, y, w, h);

	// 2. 光源偏移（归一化 lx, ly ∈ [0,1]，仅用于驱动拱带金属反光与微弱斜向环境光，不画圆形光圈）
	const shiftX = (active ? lx - 0.5 : 0.12) * w * 0.55;
	const shiftY = (active ? ly - 0.5 : -0.06) * h * 0.45;
	const spotX = x + w * 0.5 + shiftX;
	const spotY = y + h * 0.5 + shiftY;

	// 3. 扫掠拱形金属丝带（4 条层次错落的宽弧带，带随光标偏移的银青色线性金属反光）
	const drawArchBand = (
		xBottomL: number,
		xBottomR: number,
		ctrlX: number,
		ctrlY: number,
		endX: number,
		endY: number,
		alpha: number,
		metallicBoost: number,
	) => {
		cx.save();
		cx.beginPath();
		cx.moveTo(x + w * xBottomL, y + h * 1.04);
		cx.quadraticCurveTo(x + w * ctrlX, y + h * ctrlY, x + w * endX, y + h * endY);
		cx.quadraticCurveTo(
			x + w * (ctrlX + (xBottomR - xBottomL) * 0.92),
			y + h * (ctrlY + 0.04),
			x + w * xBottomR,
			y + h * 1.04,
		);
		cx.closePath();

		// 丝带金属渐变：高光峰值随光标横向与纵向移动
		const g = cx.createLinearGradient(
			spotX - w * 0.38,
			spotY - h * 0.32,
			spotX + w * 0.42,
			spotY + h * 0.44,
		);
		g.addColorStop(0, `rgba(26, 82, 148, ${0.42 * alpha})`);
		g.addColorStop(0.28, `rgba(98, 178, 232, ${0.68 * alpha})`);
		g.addColorStop(0.5, `rgba(218, 238, 248, ${(0.88 + metallicBoost * 0.12) * alpha})`);
		g.addColorStop(0.66, `rgba(182, 206, 198, ${0.72 * alpha})`);
		g.addColorStop(0.84, `rgba(68, 152, 224, ${0.58 * alpha})`);
		g.addColorStop(1, `rgba(18, 62, 120, ${0.38 * alpha})`);
		cx.fillStyle = g;
		cx.fill();
		cx.restore();
	};

	// 背景最外圈柔和弧面
	drawArchBand(-0.08, 0.16, 0.12, 0.28, 0.68, 0.25, 0.72, 0.0);
	// 主三条高对比金属拱带
	drawArchBand(0.06, 0.25, 0.24, 0.26, 0.80, 0.26, 0.95, 0.2);
	drawArchBand(0.29, 0.47, 0.42, 0.27, 0.94, 0.28, 0.92, 0.15);
	// 右侧折返次级拱带
	drawArchBand(0.76, 0.92, 0.98, 0.42, 0.82, 0.36, 0.88, 0.1);
	drawArchBand(0.88, 1.06, 1.04, 0.56, 0.92, 0.44, 0.76, 0.05);

	// 4. 45° 雕版交叉网纹（全幅均匀压纹 + 轻微亮纹，不带圆形光圈）
	const step = Math.max(3.6, w * 0.0175);
	cx.save();
	cx.beginPath();
	cx.rect(x, y, w, h);
	cx.clip();

	cx.strokeStyle = "rgba(8, 22, 48, 0.34)";
	cx.lineWidth = Math.max(0.7, w * 0.0032);
	cx.beginPath();
	for (let d = -h; d < w + h; d += step) {
		cx.moveTo(x + d, y);
		cx.lineTo(x + d + h, y + h);
		cx.moveTo(x + d + h, y);
		cx.lineTo(x + d, y + h);
	}
	cx.stroke();

	cx.strokeStyle = "rgba(196, 228, 252, 0.14)";
	cx.lineWidth = Math.max(0.6, w * 0.0024);
	cx.beginPath();
	for (let d = -h; d < w + h; d += step) {
		cx.moveTo(x + d + step * 0.5, y);
		cx.lineTo(x + d + step * 0.5 + h, y + h);
	}
	cx.stroke();
	cx.restore();

	// 5. 顶部排版：左上 Replay 衬线标题 + 右上 ISSUED / 001
	const padX = w * 0.075;
	const padY = h * 0.072;

	cx.fillStyle = "rgba(234, 242, 252, 0.94)";
	cx.font = `400 ${Math.round(w * 0.138)}px ${SERIF}`;
	cx.textAlign = "left";
	cx.textBaseline = "top";
	cx.fillText(item.title ?? "Replay", x + padX, y + padY);

	const monoSize = Math.max(7, Math.round(w * 0.036));
	cx.fillStyle = "rgba(216, 232, 250, 0.85)";
	cx.font = `600 ${monoSize}px ${MONO}`;
	cx.textAlign = "right";
	cx.fillText("ISSUED/", x + w - padX, y + padY + w * 0.015);
	cx.fillText(item.issued, x + w - padX, y + padY + w * 0.015 + monoSize * 1.25);

	// 6. 底部极细微缩版式元信息（在大尺寸检视时清晰可读）
	const microSize = Math.max(4.5, w * 0.0165);
	const footerY = y + h - h * 0.068;
	cx.textAlign = "left";
	cx.textBaseline = "top";
	cx.fillStyle = "rgba(206, 228, 250, 0.58)";
	cx.font = `500 ${microSize}px ${MONO}`;
	cx.fillText(item.footerLeft ? "LOCATION" : "PROCESS", x + padX, footerY);
	cx.fillText(
		item.footerLeft ?? "SNAPSHOTS · TIMELINES · VERIFIED · ARCHIVE",
		x + padX,
		footerY + microSize * 1.35,
	);

	// 中间细框标签
	const boxW = w * 0.25;
	const boxH = microSize * 2.5;
	const boxX = x + w * 0.44;
	const boxY = footerY - microSize * 0.15;
	cx.strokeStyle = "rgba(206, 228, 250, 0.38)";
	cx.lineWidth = Math.max(0.6, w * 0.0022);
	cx.strokeRect(boxX, boxY, boxW, boxH);
	cx.textAlign = "center";
	cx.textBaseline = "middle";
	cx.fillStyle = "rgba(218, 236, 255, 0.72)";
	cx.fillText(`${item.serial} // V1.0`, boxX + boxW / 2, boxY + boxH / 2);

	cx.textAlign = "right";
	cx.textBaseline = "top";
	cx.fillStyle = "rgba(206, 228, 250, 0.56)";
	cx.fillText(item.footerRight ? "EDITION" : "CLASSIFICATION", x + w - padX, footerY);
	cx.fillText(
		item.footerRight ?? "PRIVATE // ENCRYPTED",
		x + w - padX,
		footerY + microSize * 1.35,
	);
}

/** 绘制 002「Your data stays yours.」冷银白编辑风邮票内画。 */
function drawManifestoArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	lx: number,
	ly: number,
	active: boolean,
	item: StampItem,
) {
	const bg = cx.createLinearGradient(
		x + (active ? (lx - 0.5) * w * 0.3 : 0),
		y + (active ? (ly - 0.5) * h * 0.3 : 0),
		x + w,
		y + h,
	);
	bg.addColorStop(0, "#EEF0F4");
	bg.addColorStop(0.55, "#E3E6ED");
	bg.addColorStop(1, "#D8DCE5");
	cx.fillStyle = bg;
	cx.fillRect(x, y, w, h);

	// 极淡水印网格线
	cx.strokeStyle = "rgba(22, 28, 42, 0.045)";
	cx.lineWidth = 0.8;
	const padX = w * 0.095;
	cx.beginPath();
	cx.moveTo(x + padX, y + h * 0.54);
	cx.lineTo(x + w - padX, y + h * 0.54);
	cx.stroke();

	// 左上编号
	const monoSize = Math.max(7, Math.round(w * 0.036));
	cx.fillStyle = "rgba(32, 36, 46, 0.56)";
	cx.font = `600 ${monoSize}px ${MONO}`;
	cx.textAlign = "left";
	cx.textBaseline = "top";
	cx.fillText(item.serial, x + padX, y + h * 0.085);

	// 主宣言排版
	const titleSize = Math.round(w * 0.118);
	cx.fillStyle = "#1B1E26";
	cx.font = `500 ${titleSize}px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif`;
	const lines = (item.title ?? "Your data\nstays yours.").split("\n");
	lines.forEach((line, idx) => {
		cx.fillText(line, x + padX, y + h * 0.21 + idx * titleSize * 1.14);
	});

	// 底部编号
	cx.fillStyle = "rgba(32, 36, 46, 0.52)";
	cx.font = `600 ${monoSize}px ${MONO}`;
	cx.fillText(`ISSUED/${item.issued}`, x + padX, y + h - h * 0.1);
}

/** 绘制 003 深曜石徽标邮票内画（左上白标 + 底部频谱条）。 */
function drawEmblemArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	lx: number,
	ly: number,
	active: boolean,
	item: StampItem,
) {
	const bg = cx.createLinearGradient(
		x + (active ? (lx - 0.5) * w * 0.35 : 0),
		y + (active ? (ly - 0.5) * h * 0.35 : 0),
		x + w,
		y + h,
	);
	bg.addColorStop(0, active ? "#15171D" : "#0E1015");
	bg.addColorStop(0.5, "#0A0B0E");
	bg.addColorStop(1, "#07080B");
	cx.fillStyle = bg;
	cx.fillRect(x, y, w, h);

	// 左上角白底弧线徽标
	const padX = w * 0.085;
	const padY = h * 0.075;
	drawEmblemMark(cx, x + padX, y + padY, w * 0.23);

	// 底边多色频谱条
	const barH = Math.max(8, h * 0.044);
	drawSpectrumBar(cx, x, y + h - barH, w, barH);

	// 频谱条上方 ISSUED/003
	const monoSize = Math.max(7, Math.round(w * 0.036));
	cx.fillStyle = "rgba(255, 255, 255, 0.48)";
	cx.font = `600 ${monoSize}px ${MONO}`;
	cx.textAlign = "left";
	cx.textBaseline = "bottom";
	cx.fillText(`ISSUED/${item.issued}`, x + padX, y + h - barH - h * 0.045);
}

/* ------------------------------------------------------------------ 上海地标波点简约邮票内画 */

/** 固定逻辑画布尺寸：所有地标内画均在此坐标系绘制并统一按 `iw / REF_W` 缩放，
 *  确保扇形小图与点击放大后的字号、字距、波点半径与构图比例 100% 一致。 */
const STAMP_REF_W = 280;
const STAMP_REF_H = 368;

/** 绘制波点矩阵：在 `(gridX, gridY, gridW, gridH)` 内按等距网格铺点，
 *  由 `sample(nx, ny)` 返回该格的波点权重 `0..1`（0 仅画极浅底点，>0 按权重放大波点）。 */
function drawDotMatrix(
	cx: CanvasRenderingContext2D,
	gridX: number,
	gridY: number,
	gridW: number,
	gridH: number,
	cols: number,
	rows: number,
	bgDotColor: string,
	fgDotColor: string,
	accentDotColor: string,
	sample: (nx: number, ny: number) => { level: number; accent?: boolean },
) {
	const stepX = gridW / (cols - 1);
	const stepY = gridH / (rows - 1);
	const baseR = Math.min(stepX, stepY) * 0.13;
	const maxR = Math.min(stepX, stepY) * 0.43;

	for (let r = 0; r < rows; r++) {
		const ny = r / (rows - 1);
		const py = gridY + r * stepY;
		for (let c = 0; c < cols; c++) {
			const nx = c / (cols - 1);
			const px = gridX + c * stepX;
			const res = sample(nx, ny);
			if (res.level > 0.01) {
				const radius = baseR + (maxR - baseR) * Math.min(1, res.level);
				cx.fillStyle = res.accent ? accentDotColor : fgDotColor;
				cx.beginPath();
				cx.arc(px, py, radius, 0, Math.PI * 2);
				cx.fill();
			} else {
				cx.fillStyle = bgDotColor;
				cx.beginPath();
				cx.arc(px, py, baseR, 0, Math.PI * 2);
				cx.fill();
			}
		}
	}
}

/** 001 · 东方明珠（无文字纯波点简约风：克莱因蓝平涂底 + 纯白/冰蓝波点矩阵东方明珠塔）。 */
function drawOrientalPearlArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	_lx: number,
	_ly: number,
	_active: boolean,
	_item: StampItem,
) {
	cx.save();
	cx.translate(x, y);
	cx.scale(w / STAMP_REF_W, h / STAMP_REF_H);

	cx.fillStyle = "#1A56D6";
	cx.fillRect(0, 0, STAMP_REF_W, STAMP_REF_H);

	drawDotMatrix(
		cx,
		18,
		20,
		STAMP_REF_W - 36,
		STAMP_REF_H - 40,
		23,
		29,
		"rgba(255, 255, 255, 0.14)",
		"#FFFFFF",
		"#93D5FF",
		(nx, ny) => {
			const dx = nx - 0.5;
			// 发射天线尖顶
			if (ny >= 0.06 && ny < 0.25 && Math.abs(dx) < 0.032) {
				return { level: 0.72 };
			}
			// 太空舱小球
			if (Math.hypot(dx, (ny - 0.28) * 1.15) < 0.068) {
				return { level: 0.9, accent: true };
			}
			// 上球
			if (Math.hypot(dx, (ny - 0.42) * 1.15) < 0.135) {
				return { level: 1.0, accent: Math.abs(ny - 0.42) < 0.024 };
			}
			// 塔身立柱（上球到下球）
			if (ny >= 0.49 && ny <= 0.65 && Math.abs(dx) < 0.056) {
				return { level: 0.78 };
			}
			// 下大球
			if (Math.hypot(dx, (ny - 0.69) * 1.15) < 0.18) {
				return { level: 1.0, accent: Math.abs(ny - 0.69) < 0.026 };
			}
			// 底座斜撑三脚架
			if (ny > 0.77 && ny <= 0.90) {
				const t = (ny - 0.77) / 0.13;
				const legX = 0.07 + t * 0.21;
				if (Math.abs(Math.abs(dx) - legX) < 0.048 || Math.abs(dx) < 0.036) {
					return { level: 0.82 };
				}
			}
			// 黄浦江简约波点水平线
			if (ny >= 0.94 && Math.abs(dx) < 0.42) {
				return { level: 0.45, accent: true };
			}
			return { level: 0 };
		},
	);
	cx.restore();
}

/** 002 · 武康大楼（无文字纯波点简约风：暖象牙平涂纸底 + 陶砖红波点船头立面）。 */
function drawWukangArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	_lx: number,
	_ly: number,
	_active: boolean,
	_item: StampItem,
) {
	cx.save();
	cx.translate(x, y);
	cx.scale(w / STAMP_REF_W, h / STAMP_REF_H);

	cx.fillStyle = "#F5F2EB";
	cx.fillRect(0, 0, STAMP_REF_W, STAMP_REF_H);

	drawDotMatrix(
		cx,
		18,
		20,
		STAMP_REF_W - 36,
		STAMP_REF_H - 40,
		23,
		29,
		"rgba(42, 34, 28, 0.10)",
		"#CF563B",
		"#2C2420",
		(nx, ny) => {
			// 右上角极简暖阳波点圆
			if (Math.hypot(nx - 0.78, (ny - 0.16) * 1.15) < 0.12) {
				return { level: 0.55 };
			}
			// 武康大楼 30° 船头屋脊（中轴 prowX = 0.42）
			const prowX = 0.42;
			const roofY =
				nx >= prowX
					? 0.20 + ((nx - prowX) / 0.52) * 0.11
					: 0.20 + ((prowX - nx) / 0.36) * 0.14;
			if (nx >= 0.08 && nx <= 0.92 && ny >= roofY && ny <= 0.91) {
				// 底层骑楼拱廊（墨色波点）
				if (ny >= 0.77) {
					const arch = Math.sin((nx - prowX) * 26) > 0.35 && ny > 0.81;
					return { level: arch ? 0.25 : 0.92, accent: true };
				}
				// 中段立面规律留白窗格
				const inWinRow = (ny > 0.36 && ny < 0.43) || (ny > 0.50 && ny < 0.57) || (ny > 0.64 && ny < 0.71);
				const inWinCol = Math.abs(((nx - prowX) * 9) % 1) > 0.35 && Math.abs(((nx - prowX) * 9) % 1) < 0.68;
				if (inWinRow && inWinCol && Math.abs(nx - prowX) > 0.05) {
					return { level: 0 };
				}
				// 船头脊线加深强调
				if (Math.abs(nx - prowX) < 0.032) {
					return { level: 1.0, accent: true };
				}
				// 左斜翼略轻，形成极简明暗体块
				return { level: nx < prowX ? 0.72 : 0.96 };
			}
			return { level: 0 };
		},
	);
	cx.restore();
}

/** 003 · 外滩（无文字纯波点简约风：哑光深炭底 + 暖金波点海关钟楼与古典穹顶）。 */
function drawBundArt(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	_lx: number,
	_ly: number,
	_active: boolean,
	_item: StampItem,
) {
	cx.save();
	cx.translate(x, y);
	cx.scale(w / STAMP_REF_W, h / STAMP_REF_H);

	cx.fillStyle = "#16181D";
	cx.fillRect(0, 0, STAMP_REF_W, STAMP_REF_H);

	drawDotMatrix(
		cx,
		18,
		20,
		STAMP_REF_W - 36,
		STAMP_REF_H - 40,
		23,
		29,
		"rgba(255, 255, 255, 0.09)",
		"#E8C468",
		"#FFF4D2",
		(nx, ny) => {
			// 右上极简圆月波点
			if (Math.hypot(nx - 0.79, (ny - 0.16) * 1.15) < 0.10) {
				return { level: 0.9, accent: true };
			}
			// 海关大楼钟楼锥顶
			const towerDx = Math.abs(nx - 0.34);
			if (ny >= 0.16 && ny < 0.29) {
				const halfW = ((ny - 0.16) / 0.13) * 0.10;
				if (towerDx <= halfW) return { level: 0.92 };
			}
			// 钟楼方塔（中间钟面留白）
			if (ny >= 0.29 && ny < 0.56 && towerDx <= 0.105) {
				if (Math.hypot(nx - 0.34, (ny - 0.40) * 1.15) < 0.055) {
					return { level: 0.3, accent: true };
				}
				return { level: 0.96 };
			}
			// 万国建筑底座主体（左侧）
			if (ny >= 0.56 && ny <= 0.80 && nx >= 0.06 && nx <= 0.54) {
				const win = ny > 0.63 && ny < 0.72 && Math.abs((nx * 14) % 1 - 0.5) < 0.18;
				return { level: win ? 0 : 0.88 };
			}
			// 汇丰古典穹顶（右侧）
			const domeDx = nx - 0.74;
			if (ny >= 0.45 && ny < 0.60 && Math.hypot(domeDx, (ny - 0.60) * 1.2) < 0.155) {
				return { level: 0.9, accent: ny < 0.50 };
			}
			if (ny >= 0.60 && ny <= 0.80 && nx >= 0.56 && nx <= 0.94) {
				const win = ny > 0.66 && ny < 0.73 && Math.abs((nx * 14) % 1 - 0.5) < 0.18;
				return { level: win ? 0 : 0.82 };
			}
			// 黄浦江水波波点倒影
			if (ny >= 0.87 && ny <= 0.96) {
				const wave = Math.abs(nx - 0.5) < (ny < 0.92 ? 0.42 : 0.28);
				if (wave) return { level: ny < 0.92 ? 0.55 : 0.38, accent: true };
			}
			return { level: 0 };
		},
	);
	cx.restore();
}

/** 渲染整枚带齿孔的邮票到 Canvas。 */
function drawStampCanvas(
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
	item: StampItem,
	lx: number,
	ly: number,
	active: boolean,
	darkStage: boolean,
	dimmed = false,
) {
	const W = size.width;
	const H = size.height;
	cx.clearRect(0, 0, W, H);
	if (W < 40 || H < 40) return;

	const pad = darkStage ? 6 : 10;
	const sw = W - pad * 2;
	const sh = H - pad * 2;
	const notchesX = 11;
	const notchesY = 14;
	const toothR = sw * 0.0255;

	// 1. 邮票柔和纸影（亮底舞台上提供清晰立体层次）
	if (!darkStage) {
		cx.save();
		cx.translate(0, 5);
		traceStampPath(cx, pad, pad, sw, sh, notchesX, notchesY, toothR);
		cx.fillStyle = "rgba(15, 23, 42, 0.11)";
		cx.fill();
		cx.restore();

		cx.save();
		cx.translate(0, 2);
		traceStampPath(cx, pad, pad, sw, sh, notchesX, notchesY, toothR);
		cx.fillStyle = "rgba(15, 23, 42, 0.08)";
		cx.fill();
		cx.restore();
	}

	// 2. 白色邮票纸基与极细轮廓线
	cx.save();
	traceStampPath(cx, pad, pad, sw, sh, notchesX, notchesY, toothR);
	cx.fillStyle = darkStage ? "#F6F7F9" : "#FAFBFC";
	cx.fill();
	cx.strokeStyle = darkStage ? "rgba(255,255,255,0.22)" : "rgba(15, 23, 42, 0.10)";
	cx.lineWidth = 1;
	cx.stroke();
	cx.restore();

	// 3. 内画区域裁剪与绘制
	const inset = sw * 0.056;
	const ix = pad + inset;
	const iy = pad + inset;
	const iw = sw - inset * 2;
	const ih = sh - inset * 2;

	cx.save();
	cx.beginPath();
	cx.rect(ix, iy, iw, ih);
	cx.clip();

	if (item.artwork === "oriental-pearl") {
		drawOrientalPearlArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	} else if (item.artwork === "wukang") {
		drawWukangArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	} else if (item.artwork === "bund") {
		drawBundArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	} else if (item.variant === "replay") {
		drawReplayArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	} else if (item.variant === "manifesto") {
		drawManifestoArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	} else {
		drawEmblemArt(cx, ix, iy, iw, ih, lx, ly, active, item);
	}

	// 4. 光标驱动斜向全息光泽扫带（三张邮票通用，悬停/检视时呈现高级覆膜折射感）
	if (active) {
		const diag = cx.createLinearGradient(
			ix + (lx - 0.5) * iw * 1.4,
			iy + (ly - 0.5) * ih * 1.4,
			ix + (lx + 0.45) * iw,
			iy + (ly + 0.45) * ih,
		);
		diag.addColorStop(0, "rgba(255,255,255,0)");
		diag.addColorStop(0.44, "rgba(255,255,255,0.03)");
		diag.addColorStop(0.5, "rgba(220,242,255,0.20)");
		diag.addColorStop(0.56, "rgba(255,255,255,0.03)");
		diag.addColorStop(1, "rgba(255,255,255,0)");
		cx.fillStyle = diag;
		cx.fillRect(ix, iy, iw, ih);
	}
	cx.restore();

	// 5. 其余邮票退暗蒙版：严格裁剪在邮票齿孔轮廓内叠加一层浅灰柔雾蒙版，
	//    不降 View 透明度，避免上下叠放的邮票互相透底穿帮。
	if (dimmed && !darkStage) {
		cx.save();
		traceStampPath(cx, pad, pad, sw, sh, notchesX, notchesY, toothR);
		cx.fillStyle = "rgba(245, 246, 248, 0.34)";
		cx.fill();
		cx.restore();
	}
}

/** 悬停时浮现在邮票顶边的双胶囊核验标签（`RL-2026-001` | `● VERIFIED`）。 */
function StampVerifyBadge(props: { item: StampItem; visible: () => boolean }) {
	const show = () => props.visible();
	return (
		<View
			style={{
				position: "absolute",
				top: -22,
				left: 10,
				flexDirection: "row",
				alignItems: "center",
				opacity: show() ? 1 : 0,
				transform: [{ translateY: show() ? 0 : 8 }, { scale: show() ? 1 : 0.94 }],
				transitionProperty: "opacity, transform",
				transitionDuration: TDuration.fast,
				transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
				pointerEvents: "none",
				zIndex: 20,
			}}
		>
			<View
				style={{
					backgroundColor: "#111216",
					paddingHorizontal: 7,
					paddingVertical: 3.5,
					borderTopLeftRadius: 2,
					borderBottomLeftRadius: 2,
					borderWidth: 1,
					borderColor: "#111216",
				}}
			>
				<Text
					style={{
						fontFamily: MONO,
						fontSize: 9.5,
						fontWeight: "600",
						letterSpacing: 0.7,
						color: "#F8FAFC",
					}}
				>
					{props.item.serial}
				</Text>
			</View>
			<If when={props.item.verified !== false}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 4.5,
						backgroundColor: "#FFFFFF",
						paddingHorizontal: 7,
						paddingVertical: 3.5,
						borderTopRightRadius: 2,
						borderBottomRightRadius: 2,
						borderWidth: 1,
						borderLeftWidth: 0,
						borderColor: "rgba(17, 18, 22, 0.24)",
					}}
				>
					<View
						style={{
							width: 5.5,
							height: 5.5,
							borderRadius: 999,
							backgroundColor: "#5C7C32",
						}}
					/>
					<Text
						style={{
							fontFamily: MONO,
							fontSize: 9.5,
							fontWeight: "600",
							letterSpacing: 0.8,
							color: "#1F242D",
						}}
					>
						{"VERIFIED"}
					</Text>
				</View>
			</If>
		</View>
	);
}

interface StampOriginRect {
	centerX: number;
	/** 点击瞬间（含悬停上浮）的中心 Y，作为飞出起点。 */
	centerY: number;
	/** 静止回落（不含悬停上浮）的中心 Y，作为关闭飞回落点，避免落定后下跳 10pt。 */
	restCenterY: number;
	width: number;
	height: number;
}

interface InspectPayload {
	item: StampItem;
	origin: StampOriginRect | null;
}

/** 暗场放大 3D 检视层（Overlay）：支持从被点击邮票的真实位置/尺寸/倾角平滑飞入全屏居中，关闭时原路飞回。 */
function StampInspectOverlay(props: {
	payload: () => InspectPayload | null;
	onClose: () => void;
	/** 飞回动画彻底结束、Overlay 卸载后的回调：此时才恢复原位邮票可见，避免重影。 */
	onExited?: () => void;
}) {
	const open = () => props.payload() !== null;
	const presence = createExitPresence(open, { duration: 310 });
	const lastPayload = signal<InspectPayload | null>(props.payload());

	// 通知外层：Overlay 彻底卸载后再显示原位邮票，实现零重影、零空帧的无缝交接。
	let wasMounted = false;
	effect(() => {
		const mounted = presence.mounted();
		if (wasMounted && !mounted) {
			props.onExited?.();
		}
		wasMounted = mounted;
	});

	// 共享元素 FLIP 过渡动画值：位移、缩放、旋转角 + 遮罩透明度
	const flyX = createAnimatedValue(0);
	const flyY = createAnimatedValue(0);
	const flyScale = createAnimatedValue(1);
	const flyRot = createAnimatedValue(0);
	const backdropAlpha = createAnimatedValue(0);

	// 3D 倾角与全息光标坐标
	const tiltX = createAnimatedValue(0);
	const tiltY = createAnimatedValue(0);
	const pointer = signal({ x: 0.56, y: 0.42, active: false });

	const computeTargetSize = () => {
		const win = windowSize();
		const maxH = Math.max(320, win.height - 110);
		const stampW = Math.min(410, Math.max(250, win.width - 72), Math.round(maxH * 0.76));
		const stampH = Math.round(stampW / 0.76);
		return { win, stampW, stampH };
	};

	const computeOriginDelta = (p: InspectPayload | null, returning = false) => {
		const { win, stampW } = computeTargetSize();
		if (!p) return { dx: 0, dy: 0, sc: 0.72, rot: 0 };
		const rot = p.item.fanAngle;
		if (!p.origin) return { dx: 0, dy: 24, sc: 0.56, rot };
		const targetY = returning ? p.origin.restCenterY : p.origin.centerY;
		const dx = p.origin.centerX - win.width / 2;
		const dy = targetY - win.height / 2;
		const sc = Math.max(0.22, Math.min(0.95, p.origin.width / stampW));
		return { dx, dy, sc, rot };
	};

	effect(() => {
		const cur = props.payload();
		if (!cur) return;
		lastPayload.set(cur);
		tiltX.set(0);
		tiltY.set(0);
		pointer.set({ x: 0.56, y: 0.42, active: false });

		if (reduceMotion()) {
			flyX.set(0);
			flyY.set(0);
			flyScale.set(1);
			flyRot.set(0);
			backdropAlpha.set(1);
			return;
		}

		const { dx, dy, sc, rot } = computeOriginDelta(cur);
		flyX.set(dx);
		flyY.set(dy);
		flyScale.set(sc);
		flyRot.set(rot);
		backdropAlpha.set(0);

		void flyX.timing(0, { duration: 420, easing: TEase.smoothOut });
		void flyY.timing(0, { duration: 420, easing: TEase.smoothOut });
		void flyScale.timing(1, { duration: 420, easing: TEase.smoothOut });
		void flyRot.timing(0, { duration: 420, easing: TEase.smoothOut });
		void backdropAlpha.timing(1, { duration: 300, easing: TEase.smoothOut });
	});

	effect(() => {
		if (!presence.exiting()) return;
		if (reduceMotion()) return;
		const { dx, dy, sc, rot } = computeOriginDelta(lastPayload(), true);
		void tiltX.timing(0, { duration: 220, easing: TEase.smoothOut });
		void tiltY.timing(0, { duration: 220, easing: TEase.smoothOut });
		void flyX.timing(dx, { duration: 300, easing: TEase.smoothOut });
		void flyY.timing(dy, { duration: 300, easing: TEase.smoothOut });
		void flyScale.timing(sc, { duration: 300, easing: TEase.smoothOut });
		void flyRot.timing(rot, { duration: 300, easing: TEase.smoothOut });
		void backdropAlpha.timing(0, { duration: 240, easing: TEase.smoothOut });
	});

	const rotZ = flyRot.interpolate({ inputRange: [-45, 45], outputRange: ["-45deg", "45deg"] });
	const rotX = tiltX.interpolate({ inputRange: [-10, 10], outputRange: ["-10deg", "10deg"] });
	const rotY = tiltY.interpolate({ inputRange: [-10, 10], outputRange: ["-10deg", "10deg"] });

	const settleTilt = () => {
		pointer.set({ x: 0.56, y: 0.42, active: false });
		if (reduceMotion()) {
			tiltX.set(0);
			tiltY.set(0);
			return;
		}
		void tiltX.spring(0, { stiffness: 160, damping: 18 });
		void tiltY.spring(0, { stiffness: 160, damping: 18 });
	};

	return (
		<If when={presence.mounted() && lastPayload() !== null}>
			<Overlay onCancel={props.onClose}>
				<View
					style={{
						position: "relative",
						width: windowSize().width,
						height: windowSize().height,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					{/* 半透明柔和遮罩（与全站 ModalBackdrop 同口径 T.backdrop；zIndex: 0，邮票容器位于 zIndex: 200） */}
					<View
						role="button"
						accessibilityLabel="关闭邮票检视"
						onPress={props.onClose}
						style={[
							{
								position: "absolute",
								top: 0,
								right: 0,
								bottom: 0,
								left: 0,
								zIndex: 0,
								backgroundColor: T.backdrop,
							},
							{ opacity: backdropAlpha },
						]}
					/>

					{/* 中央大号邮票：
					    1. 最外层静态平面容器承接 onMouseMove（避免 3D 倾斜引发命中框抖动）；
					    2. 中层负责 FLIP 2D 位移/缩放/回正；
					    3. 内层独立承担 perspective 在首位的 3D 透视倾角。 */}
					{(() => {
						const { stampW, stampH } = computeTargetSize();

						return (
							<View
								onMouseMove={(e) => {
									if (presence.exiting()) return;
									const nx = Math.max(0, Math.min(1, e.position.x / stampW));
									const ny = Math.max(0, Math.min(1, e.position.y / stampH));
									pointer.set({ x: nx, y: ny, active: true });
									if (!reduceMotion()) {
										tiltY.set((nx - 0.5) * 14);
										tiltX.set((0.5 - ny) * 12);
									}
								}}
								onMouseLeave={settleTilt}
								style={{
									position: "relative",
									zIndex: 200,
									width: stampW,
									height: stampH,
									overflow: "visible",
									cursor: "grab",
								}}
							>
								<View
									style={{
										width: stampW,
										height: stampH,
										overflow: "visible",
										transform: [
											{ translateX: flyX },
											{ translateY: flyY },
											{ scale: flyScale },
											{ rotate: rotZ },
										],
										pointerEvents: "none",
									}}
								>
									<View
										style={{
											width: stampW,
											height: stampH,
											overflow: "visible",
											transform: [
												{ perspective: 1100 },
												{ rotateX: rotX },
												{ rotateY: rotY },
											],
											pointerEvents: "none",
										}}
									>
										<Canvas
											style={{ width: stampW, height: stampH, pointerEvents: "none" }}
											draw={(cx, size) => {
												const it = lastPayload()?.item;
												if (!it) return;
												const p = pointer();
												drawStampCanvas(cx, size, it, p.x, p.y, p.active, false, false);
											}}
										/>
									</View>
								</View>
							</View>
						);
					})()}
				</View>
			</Overlay>
		</If>
	);
}

export interface StampStackProps {
	/** 邮票列表（默认内置 003 / 002 / 001 三枚 Replay 邮票）。 */
	stamps?: StampItem[];
	/** 单枚邮票在扇形舞台中的宽度（默认 204，高度按 0.76 比例自动换算）。 */
	stampWidth?: number;
	/** 舞台宽度（默认满宽；`bare` 模式下可指定紧凑宽度）。 */
	stageWidth?: number;
	/** 舞台高度（默认 420）。 */
	height?: number;
	/** 无底板模式：透明背景、无边框、无底部操作提示，便于嵌入头部或横排布局。 */
	bare?: boolean;
	/** 悬停时是否在邮票顶边浮出核验标签（默认 `true`；推荐页等紧凑场景可传 `false`）。 */
	showVerifyBadge?: boolean;
	/** 点击某枚邮票时的外部通知回调。 */
	onInspect?: (stamp: StampItem) => void;
}

/** 扇形叠放中的单枚邮票子项（独立持有局部光标高光信号与测量句柄）。 */
function FanStampItem(props: {
	stamp: StampItem;
	index: number;
	width: number;
	height: number;
	showVerifyBadge: boolean;
	hoveredId: () => string | null;
	hiddenId: () => string | null;
	onHoverChange: (id: string | null) => void;
	onInspect: (stamp: StampItem, origin: StampOriginRect | null) => void;
}) {
	const localPointer = signal({ x: 0.62, y: 0.44, active: false });
	let viewRef: ViewRef | null = null;
	const isHovered = () => props.hoveredId() === props.stamp.id;
	const someoneElseHovered = () => props.hoveredId() !== null && props.hoveredId() !== props.stamp.id;
	const isHidden = () => props.hiddenId() === props.stamp.id;

	const handlePress = () => {
		const lift = isHovered() ? -10 : 0;
		const ref = viewRef;
		if (!ref) {
			props.onInspect(props.stamp, null);
			return;
		}
		void ref
			.measure()
			.then((m) => {
				if (!m) {
					props.onInspect(props.stamp, null);
					return;
				}
				const restCenterY = m.pagePosition.y + props.height / 2 + props.stamp.fanOffsetY;
				props.onInspect(props.stamp, {
					centerX: m.pagePosition.x + props.width / 2 + props.stamp.fanOffsetX,
					centerY: restCenterY + lift,
					restCenterY,
					width: props.width,
					height: props.height,
				});
			})
			.catch(() => {
				props.onInspect(props.stamp, null);
			});
	};

	return (
		<View
			ref={(el: ViewRef | null) => {
				viewRef = el;
			}}
			role="button"
			accessibilityLabel={`${props.stamp.serial} 邮票`}
			onMouseEnter={() => props.onHoverChange(props.stamp.id)}
			onMouseMove={(e) => {
				const nx = Math.max(0, Math.min(1, e.position.x / props.width));
				const ny = Math.max(0, Math.min(1, e.position.y / props.height));
				localPointer.set({ x: nx, y: ny, active: true });
			}}
			onMouseLeave={() => {
				if (props.hoveredId() === props.stamp.id) props.onHoverChange(null);
				localPointer.set({ x: 0.62, y: 0.44, active: false });
			}}
			onPress={handlePress}
			style={{
				position: "absolute",
				width: props.width,
				height: props.height,
				zIndex: isHovered() ? 10 : props.index + 1,
				opacity: isHidden() ? 0 : 1,
				transform: [
					{ translateX: props.stamp.fanOffsetX },
					{ translateY: props.stamp.fanOffsetY + (isHovered() ? -10 : 0) },
					{ rotate: `${props.stamp.fanAngle}deg` },
					{ scale: isHovered() ? 1.03 : 1 },
				],
				transitionProperty: "transform",
				transitionDuration: TDuration.fast,
				transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
				cursor: "pointer",
			}}
		>
			<If when={props.showVerifyBadge}>
				<StampVerifyBadge item={props.stamp} visible={isHovered} />
			</If>
			<Canvas
				style={{ width: props.width, height: props.height, pointerEvents: "none" }}
				draw={(cx, size) => {
					const p = localPointer();
					drawStampCanvas(
						cx,
						size,
						props.stamp,
						p.x,
						p.y,
						p.active || isHovered(),
						false,
						someoneElseHovered(),
					);
				}}
			/>
		</View>
	);
}

/**
 * 邮票叠卡（StampStack）：
 * 三枚带真实半圆齿孔的邮票扇形叠放；悬停浮出核验签或蒙版退暗，
 * 移动光标触发实时雕版网纹全息反光；点击从原位平滑飞入暗场 3D 倾角检视模式。
 */
export function StampStack(props: StampStackProps) {
	const stamps = () => props.stamps ?? DEFAULT_STAMPS;
	const hoveredId = signal<string | null>(null);
	const inspected = signal<InspectPayload | null>(null);
	/** 正在放大检视或正在飞回原位的邮票 id：直到飞回动画彻底结束才恢复显示，防止回飞途中原位提前出现导致重影。 */
	const hiddenStampId = signal<string | null>(null);
	const bare = props.bare ?? false;
	const showVerifyBadge = props.showVerifyBadge ?? true;
	const STAMP_W = props.stampWidth ?? 204;
	const STAMP_H = Math.round(STAMP_W / 0.76);
	const stageH = props.height ?? (bare ? STAMP_H + 34 : 420);
	const fanW = props.stageWidth ?? (bare ? STAMP_W * 2.05 : 380);
	const fanH = bare ? stageH : 340;

	return (
		<View
			style={{
				position: "relative",
				width: props.stageWidth ?? "100%",
				height: stageH,
				borderRadius: bare ? 0 : 16,
				backgroundColor: bare ? "transparent" : "#F5F6F8",
				borderWidth: bare ? 0 : 1,
				borderColor: bare ? "transparent" : "rgba(15, 23, 42, 0.06)",
				alignItems: "center",
				justifyContent: "center",
				overflow: bare ? "visible" : "hidden",
			}}
		>
			{/* 扇形叠放舞台 */}
			<View
				style={{
					position: "relative",
					width: fanW,
					height: fanH,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				{stamps().map((stamp, idx) => (
					<FanStampItem
						stamp={stamp}
						index={idx}
						width={STAMP_W}
						height={STAMP_H}
						showVerifyBadge={showVerifyBadge}
						hoveredId={hoveredId}
						hiddenId={hiddenStampId}
						onHoverChange={(id) => hoveredId.set(id)}
						onInspect={(s, origin) => {
							hoveredId.set(null);
							hiddenStampId.set(s.id);
							inspected.set({ item: s, origin });
							props.onInspect?.(s);
						}}
					/>
				))}
			</View>

			{/* 底部轻量操作提示（仅独立展示容器模式显示） */}
			<If when={!bare}>
				<Text
					style={{
						position: "absolute",
						bottom: 14,
						fontFamily: MONO,
						fontSize: 10.5,
						letterSpacing: 0.6,
						color: "rgba(15, 23, 42, 0.40)",
						pointerEvents: "none",
					}}
				>
					{"HOVER TO VERIFY · CLICK TO INSPECT"}
				</Text>
			</If>

			<StampInspectOverlay
				payload={inspected}
				onClose={() => inspected.set(null)}
				onExited={() => {
					if (inspected() === null) hiddenStampId.set(null);
				}}
			/>
		</View>
	);
}

/** 画廊活示例。 */
export function StampStackDemo() {
	const lastOpened = signal<string>("悬停查看核验签，点击任意一枚邮票进入暗场 3D 检视");
	return (
		<DemoBlock title="StampStack 邮票叠卡">
			<View style={{ width: "100%", gap: 10 }}>
				<Text style={{ fontSize: 12.5, color: T.muted }}>{lastOpened()}</Text>
				<StampStack
					onInspect={(stamp) =>
						lastOpened.set(`正在检视 ${stamp.serial}（ISSUED/${stamp.issued}）`)
					}
				/>
			</View>
		</DemoBlock>
	);
}

// SoftIcon —— 圆润高饱和软糖风矢量图标集（Canvas Path2D 绘制，76×76 视框等比缩放）。
//
// 源自 LoginCard 跑马灯图标体系，统一复用至登录卡片、设置弹窗侧栏与设置首页等场景。
// 视觉 DNA：饱满大圆角剪影 + 同色系双色分面（+ 极简点睛色）+ 粗胖纯白负形符号 + 轻微俏皮倾角。
// 仅使用基础 Canvas 2D 原语（arc / bezierCurveTo / quadraticCurveTo / lineTo / fillRect），
// Path2D 惰性构建并全局缓存，零外部图片依赖。

import {
	Canvas,
	Path2D,
	View,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type ViewStyle,
} from "nsh";

export type SoftIconName =
	| "assistant"
	| "shield"
	| "gear"
	| "bubble"
	| "sparkle"
	| "terminal"
	| "sliders"
	| "bell"
	| "plug"
	| "lock"
	| "diagnostics"
	| "layers"
	| "info"
	| "home"
	| "tasks"
	| "memory"
	| "comms"
	| "calendar"
	| "folder"
	| "search"
	| "clock"
	| "cloud"
	| "key";

export const SOFT_ICON_NAMES: readonly SoftIconName[] = [
	"assistant",
	"shield",
	"gear",
	"bubble",
	"sparkle",
	"terminal",
	"sliders",
	"bell",
	"plug",
	"lock",
	"diagnostics",
	"layers",
	"info",
	"home",
	"tasks",
	"memory",
	"comms",
	"calendar",
	"folder",
	"search",
	"clock",
	"cloud",
	"key",
] as const;

export const SOFT_ICON_LABELS: Record<SoftIconName, string> = {
	assistant: "个人助理",
	shield: "安全审批",
	gear: "工具执行",
	bubble: "贴心对话",
	sparkle: "智能规划",
	terminal: "本地运行",
	sliders: "通用设置",
	bell: "消息通知",
	plug: "应用连接器",
	lock: "权限中心",
	diagnostics: "诊断与修复",
	layers: "技能模块",
	info: "关于应用",
	home: "主页",
	tasks: "任务",
	memory: "记忆",
	comms: "通讯",
	calendar: "日程日历",
	folder: "工作区",
	search: "搜索探索",
	clock: "定时提醒",
	cloud: "云端同步",
	key: "密钥凭证",
};

const VIEWBOX = 76;

// ---------------------------------------------------------------------------
// Path2D 构造辅助与缓存
// ---------------------------------------------------------------------------

function buildCapsule(x: number, y: number, w: number, h: number): Path2D {
	const r = Math.min(w, h) / 2;
	const p = new Path2D();
	if (h >= w) {
		p.arc(x + r, y + r, r, Math.PI, 0);
		p.lineTo(x + w, y + h - r);
		p.arc(x + r, y + h - r, r, 0, Math.PI);
	} else {
		p.arc(x + r, y + r, r, Math.PI * 0.5, Math.PI * 1.5);
		p.lineTo(x + w - r, y);
		p.arc(x + w - r, y + r, r, -Math.PI * 0.5, Math.PI * 0.5);
	}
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

function buildSoftDiamond(cy: number, halfW: number, halfH: number): Path2D {
	const p = new Path2D();
	p.moveTo(0, cy - halfH);
	p.quadraticCurveTo(halfW * 0.68, cy - halfH * 0.55, halfW, cy);
	p.quadraticCurveTo(halfW * 0.68, cy + halfH * 0.55, 0, cy + halfH);
	p.quadraticCurveTo(-halfW * 0.68, cy + halfH * 0.55, -halfW, cy);
	p.quadraticCurveTo(-halfW * 0.68, cy - halfH * 0.55, 0, cy - halfH);
	p.closePath();
	return p;
}

function buildMiniSparkle(cx: number, cy: number, r: number): Path2D {
	const k = r * 0.24;
	const p = new Path2D();
	p.moveTo(cx, cy - r);
	p.quadraticCurveTo(cx + k, cy - k, cx + r, cy);
	p.quadraticCurveTo(cx + k, cy + k, cx, cy + r);
	p.quadraticCurveTo(cx - k, cy + k, cx - r, cy);
	p.quadraticCurveTo(cx - k, cy - k, cx, cy - r);
	p.closePath();
	return p;
}

interface SoftIconPaths {
	// assistant
	botHead: Path2D;
	botEarLeft: Path2D;
	botEarRight: Path2D;
	botEyeLeft: Path2D;
	botEyeRight: Path2D;
	// shield
	shield: Path2D;
	// gear
	gearTooth: Path2D;
	// bubble
	bubbleBody: Path2D;
	bubbleTail: Path2D;
	bubbleEyeLeft: Path2D;
	bubbleEyeRight: Path2D;
	// sparkle
	sparkle: Path2D;
	// terminal
	termBody: Path2D;
	termCursor: Path2D;
	// sliders
	slidersCard: Path2D;
	// bell
	bellDome: Path2D;
	bellRim: Path2D;
	// plug
	plugBody: Path2D;
	plugPinLeft: Path2D;
	plugPinRight: Path2D;
	plugMark: Path2D;
	// lock
	lockBody: Path2D;
	lockSlot: Path2D;
	// diagnostics
	diagCard: Path2D;
	// layers
	layerBottom: Path2D;
	layerMiddle: Path2D;
	layerTop: Path2D;
	// info
	infoStem: Path2D;
	// home
	homeHouse: Path2D;
	homeDoor: Path2D;
	// tasks
	tasksBoard: Path2D;
	tasksClip: Path2D;
	// memory
	memoryBook: Path2D;
	memoryRibbon: Path2D;
	memoryStar: Path2D;
	// comms
	commsBackBubble: Path2D;
	commsBackTail: Path2D;
	commsFrontBubble: Path2D;
	commsFrontTail: Path2D;
	// calendar
	calCard: Path2D;
	calPinLeft: Path2D;
	calPinRight: Path2D;
	calCells: Path2D[];
	// folder
	folderBack: Path2D;
	folderFront: Path2D;
	// cloud
	cloudBase: Path2D;
	// key
	keyShaft: Path2D;
	keyToothA: Path2D;
	keyToothB: Path2D;
}

let cached: SoftIconPaths | null = null;

function getPaths(): SoftIconPaths {
	if (cached) return cached;

	// 1. assistant：亮蓝圆润助理头像
	const botHead = buildRoundedRect(-25.5, -17.5, 51, 43, 18.5);
	const botEarLeft = buildRoundedRect(-31.5, -2.5, 9, 15.5, 4.5);
	const botEarRight = buildRoundedRect(22.5, -2.5, 9, 15.5, 4.5);
	const botEyeLeft = buildCapsule(-13.2, -4.5, 7.4, 15.2);
	const botEyeRight = buildCapsule(5.8, -4.5, 7.4, 15.2);

	// 2. shield：翠绿圆润护盾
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

	// 3. gear：亮紫六齿齿轮单齿
	const gearTooth = buildRoundedRect(-7.2, -30, 14.4, 60, 7.2);

	// 4. bubble：糖果粉萌眼对话气泡
	const bubbleBody = buildRoundedRect(-28, -22, 56, 42, 19);
	const bubbleTail = new Path2D();
	bubbleTail.moveTo(-18, 14);
	bubbleTail.quadraticCurveTo(-24, 23.5, -25.5, 26.5);
	bubbleTail.quadraticCurveTo(-26.5, 28.5, -23.5, 28);
	bubbleTail.quadraticCurveTo(-13, 25.5, -5, 19);
	bubbleTail.closePath();
	const bubbleEyeLeft = buildCapsule(-11.5, -8, 6.2, 13.5);
	const bubbleEyeRight = buildCapsule(5.3, -8, 6.2, 13.5);

	// 5. sparkle：暖金 AI 星芒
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

	// 6. terminal：天蓝圆润终端窗口
	const termBody = buildRoundedRect(-28, -22, 56, 44, 14);
	const termCursor = buildRoundedRect(1, 9.5, 14.5, 5.2, 2.6);

	// 7. sliders：钢蓝胖圆润控制块（中心对齐）
	const slidersCard = buildRoundedRect(-27, -25, 54, 50, 17);

	// 8. bell：珊瑚红胖圆润铃铛（中心对齐）
	const bellDome = new Path2D();
	bellDome.moveTo(0, -24);
	bellDome.bezierCurveTo(14.5, -24, 21, -14, 21, -1);
	bellDome.lineTo(24, 11.5);
	bellDome.quadraticCurveTo(25.2, 17, 19.5, 17);
	bellDome.lineTo(-19.5, 17);
	bellDome.quadraticCurveTo(-25.2, 17, -24, 11.5);
	bellDome.lineTo(-21, -1);
	bellDome.bezierCurveTo(-21, -14, -14.5, -24, 0, -24);
	bellDome.closePath();
	const bellRim = buildCapsule(-26, 10.5, 52, 9.5);

	// 9. plug：钴蓝胖圆润插头（中心对齐）
	const plugBody = new Path2D();
	plugBody.moveTo(-20, -4);
	plugBody.lineTo(20, -4);
	plugBody.quadraticCurveTo(23.5, -4, 23.5, 0.5);
	plugBody.lineTo(23.5, 6);
	plugBody.bezierCurveTo(23.5, 20, 13, 27, 0, 27);
	plugBody.bezierCurveTo(-13, 27, -23.5, 20, -23.5, 6);
	plugBody.lineTo(-23.5, 0.5);
	plugBody.quadraticCurveTo(-23.5, -4, -20, -4);
	plugBody.closePath();
	const plugPinLeft = buildCapsule(-13.5, -24.5, 8.6, 23);
	const plugPinRight = buildCapsule(4.9, -24.5, 8.6, 23);
	const plugMark = buildCapsule(-8, 6.5, 16, 6.4);

	// 10. lock：薰衣草紫胖圆润挂锁（中心对齐）
	const lockBody = buildRoundedRect(-24.5, -6, 49, 36, 14.5);
	const lockSlot = buildCapsule(-3.6, 9, 7.2, 13);

	// 11. diagnostics：松石绿胖圆润仪表块（中心对齐）
	const diagCard = buildRoundedRect(-27, -26, 54, 52, 17);

	// 12. layers：暖橘三层软糖菱片（中心对齐）
	const layerBottom = buildSoftDiamond(14, 28, 13.5);
	const layerMiddle = buildSoftDiamond(1.5, 28, 13.5);
	const layerTop = buildSoftDiamond(-11, 28, 13.5);

	// 13. info：柔蓝圆润信息竖柱
	const infoStem = buildCapsule(32.8, 34, 10.4, 22.5);

	// 14. home：暖珊瑚橙一体化胖房子（中心对齐）
	const homeHouse = new Path2D();
	homeHouse.moveTo(0, -27.5);
	homeHouse.quadraticCurveTo(3.8, -27.5, 6.8, -25);
	homeHouse.lineTo(26.5, -8.5);
	homeHouse.quadraticCurveTo(30, -5.5, 28.5, -1.5);
	homeHouse.quadraticCurveTo(27.5, 1.5, 24.5, 1.5);
	homeHouse.lineTo(23, 1.5);
	homeHouse.lineTo(23, 17.5);
	homeHouse.quadraticCurveTo(23, 27, 13.5, 27);
	homeHouse.lineTo(-13.5, 27);
	homeHouse.quadraticCurveTo(-23, 27, -23, 17.5);
	homeHouse.lineTo(-23, 1.5);
	homeHouse.lineTo(-24.5, 1.5);
	homeHouse.quadraticCurveTo(-27.5, 1.5, -28.5, -1.5);
	homeHouse.quadraticCurveTo(-30, -5.5, -26.5, -8.5);
	homeHouse.lineTo(-6.8, -25);
	homeHouse.quadraticCurveTo(-3.8, -27.5, 0, -27.5);
	homeHouse.closePath();
	const homeDoor = buildRoundedRect(-8.5, 5.5, 17, 23, 8.5);

	// 15. tasks：亮蓝紫胖清单板（中心对齐）
	const tasksBoard = buildRoundedRect(-24.5, -23, 49, 52, 15.5);
	const tasksClip = buildCapsule(-12.5, -29.5, 25, 12.5);

	// 16. memory：糖果玫粉胖精装书（中心对齐）
	const memoryBook = buildRoundedRect(-24, -27, 48, 54, 15);
	const memoryRibbon = new Path2D();
	memoryRibbon.moveTo(6, -27);
	memoryRibbon.lineTo(17.5, -27);
	memoryRibbon.lineTo(17.5, -5.5);
	memoryRibbon.quadraticCurveTo(17.5, -3, 15.2, -4.5);
	memoryRibbon.lineTo(11.75, -8.5);
	memoryRibbon.lineTo(8.3, -4.5);
	memoryRibbon.quadraticCurveTo(6, -3, 6, -5.5);
	memoryRibbon.closePath();
	const memoryStar = buildMiniSparkle(5.5, 9, 10.5);

	// 17. comms：薄荷青双层叠放胖通讯气泡（中心对齐）
	const commsBackBubble = buildRoundedRect(-8, -24, 36, 29, 13);
	const commsBackTail = new Path2D();
	commsBackTail.moveTo(18, 1);
	commsBackTail.quadraticCurveTo(24, 8, 25, 11);
	commsBackTail.quadraticCurveTo(25.5, 12.8, 22.8, 12.2);
	commsBackTail.quadraticCurveTo(15, 10, 10, 4.5);
	commsBackTail.closePath();
	const commsFrontBubble = buildRoundedRect(-28, -9, 44, 33, 15);
	const commsFrontTail = new Path2D();
	commsFrontTail.moveTo(-18, 20);
	commsFrontTail.quadraticCurveTo(-23.5, 27, -24.8, 29.5);
	commsFrontTail.quadraticCurveTo(-25.5, 31.2, -22.5, 30.6);
	commsFrontTail.quadraticCurveTo(-13.5, 28.5, -7, 23);
	commsFrontTail.closePath();

	// 18. calendar：珊瑚红胖圆润日历 + 2×3 圆角日历格（中心对齐）
	const calCard = buildRoundedRect(-26.5, -21, 53, 47, 15.5);
	const calPinLeft = buildCapsule(-15.5, -27, 7.6, 12.5);
	const calPinRight = buildCapsule(7.9, -27, 7.6, 12.5);
	const calCells: Path2D[] = [];
	for (const rowY of [-0.5, 11.5]) {
		for (const colX of [-17.5, -4.5, 8.5]) {
			calCells.push(buildRoundedRect(colX, rowY, 9, 8.5, 3.6));
		}
	}

	// 19. folder：暖金胖圆润文件夹（中心对齐）
	const folderBack = new Path2D();
	folderBack.moveTo(-27, -15);
	folderBack.quadraticCurveTo(-27, -24, -18, -24);
	folderBack.lineTo(-6, -24);
	folderBack.quadraticCurveTo(-1, -24, 2, -19.5);
	folderBack.lineTo(5, -16);
	folderBack.lineTo(18, -16);
	folderBack.quadraticCurveTo(27, -16, 27, -7);
	folderBack.lineTo(27, 15);
	folderBack.quadraticCurveTo(27, 24, 18, 24);
	folderBack.lineTo(-18, 24);
	folderBack.quadraticCurveTo(-27, 24, -27, 15);
	folderBack.closePath();
	const folderFront = buildRoundedRect(-27, -10.5, 54, 34.5, 13.5);

	// 20. cloud：天蓝胖圆润云朵底胶囊（与三个大圆自然融合，零衔接尖角）
	const cloudBase = buildCapsule(-28, 1, 56, 22);

	// 21. key：暖金胖圆润钥匙（中心对齐）
	const keyShaft = buildCapsule(-4, -6, 33, 12);
	const keyToothA = buildCapsule(11, 2, 8.2, 12.5);
	const keyToothB = buildCapsule(20.5, 2, 8.2, 9.5);

	cached = {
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
		slidersCard,
		bellDome,
		bellRim,
		plugBody,
		plugPinLeft,
		plugPinRight,
		plugMark,
		lockBody,
		lockSlot,
		diagCard,
		layerBottom,
		layerMiddle,
		layerTop,
		infoStem,
		homeHouse,
		homeDoor,
		tasksBoard,
		tasksClip,
		memoryBook,
		memoryRibbon,
		memoryStar,
		commsBackBubble,
		commsBackTail,
		commsFrontBubble,
		commsFrontTail,
		calCard,
		calPinLeft,
		calPinRight,
		calCells,
		folderBack,
		folderFront,
		cloudBase,
		keyShaft,
		keyToothA,
		keyToothB,
	};
	return cached;
}

// ---------------------------------------------------------------------------
// 绘制函数
// ---------------------------------------------------------------------------

export function drawSoftIcon(
	name: SoftIconName,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	const paths = getPaths();
	cx.save();
	cx.scale(w / VIEWBOX, h / VIEWBOX);

	switch (name) {
		case "assistant": {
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
		case "shield": {
			// 安全审批：翠绿圆润护盾 + 白色粗对勾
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
		case "gear": {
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
		case "bubble": {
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
		case "sparkle": {
			// 智能规划：暖金 AI 星芒
			cx.fillStyle = "#FFB423";
			cx.fill(paths.sparkle);
			cx.fillStyle = "#FDE047";
			cx.beginPath();
			cx.arc(58, 18, 5.5, 0, Math.PI * 2);
			cx.fill();
			break;
		}
		case "terminal": {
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
		case "sliders": {
			// 通用设置：钢蓝胖圆角控制块 + 粗胖纯白双滑轨与圆球
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#7B8DA4";
			cx.fill(paths.slidersCard);
			cx.save();
			cx.clip(paths.slidersCard);
			cx.fillStyle = "#64768E";
			cx.fillRect(0, -28, 32, 56);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.8;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-15.5, -9);
			cx.lineTo(15.5, -9);
			cx.moveTo(-15.5, 9);
			cx.lineTo(15.5, 9);
			cx.stroke();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(7.5, -9, 6.8, 0, Math.PI * 2);
			cx.arc(-7.5, 9, 6.8, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "bell": {
			// 消息通知：珊瑚红胖圆润铃铛 + 暖金大铃舌
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.08);
			cx.fillStyle = "#EB4343";
			cx.beginPath();
			cx.arc(0, -24.5, 5.6, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 21, 7.6, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FF5B5B";
			cx.fill(paths.bellDome);
			cx.save();
			cx.clip(paths.bellDome);
			cx.fillStyle = "#EB4343";
			cx.fillRect(0, -26, 28, 46);
			cx.restore();
			cx.fillStyle = "#FF6E6E";
			cx.fill(paths.bellRim);
			cx.restore();
			break;
		}
		case "plug": {
			// 连接器：钴蓝胖圆润插头 + 浅蓝双插脚 + 纯白胶囊标记
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.36);
			cx.fillStyle = "#7AB4FF";
			cx.fill(paths.plugPinLeft);
			cx.fill(paths.plugPinRight);
			cx.strokeStyle = "#1C64E0";
			cx.lineWidth = 7.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(0, 24);
			cx.lineTo(0, 33);
			cx.stroke();
			cx.fillStyle = "#2E7CF6";
			cx.fill(paths.plugBody);
			cx.save();
			cx.clip(paths.plugBody);
			cx.fillStyle = "#1C64E0";
			cx.fillRect(0, -6, 28, 36);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.plugMark);
			cx.restore();
			break;
		}
		case "lock": {
			// 权限中心：薰衣草紫胖圆润挂锁 + 纯白大钥匙孔
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.05);
			cx.strokeStyle = "#B794F6";
			cx.lineWidth = 8.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -11, 13.5, Math.PI, 0);
			cx.lineTo(13.5, -2);
			cx.moveTo(-13.5, -11);
			cx.lineTo(-13.5, -2);
			cx.stroke();
			cx.fillStyle = "#8E5CF6";
			cx.fill(paths.lockBody);
			cx.save();
			cx.clip(paths.lockBody);
			cx.fillStyle = "#7C3AED";
			cx.fillRect(0, -8, 28, 42);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, 8.5, 6.2, 0, Math.PI * 2);
			cx.fill();
			cx.fill(paths.lockSlot);
			cx.restore();
			break;
		}
		case "diagnostics": {
			// 诊断与修复：松石绿胖圆润仪表块 + 纯白粗脉冲折线
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#20C5B2";
			cx.fill(paths.diagCard);
			cx.save();
			cx.clip(paths.diagCard);
			cx.fillStyle = "#12AD9B";
			cx.fillRect(0, -28, 32, 56);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 6.6;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(-18, 2);
			cx.lineTo(-9, 2);
			cx.lineTo(-3.5, -12.5);
			cx.lineTo(4.5, 13.5);
			cx.lineTo(10, -1);
			cx.lineTo(18, -1);
			cx.stroke();
			cx.restore();
			break;
		}
		case "layers": {
			// 技能：暖橘三层软糖叠片
			cx.save();
			cx.translate(38, 38);
			cx.fillStyle = "#EA580C";
			cx.fill(paths.layerBottom);
			cx.fillStyle = "#FB923C";
			cx.fill(paths.layerMiddle);
			cx.fillStyle = "#FDBA74";
			cx.fill(paths.layerTop);
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, -11, 5.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "info": {
			// 关于：柔蓝圆润大圆 + 粗胖纯白 i
			cx.fillStyle = "#5B8AF7";
			cx.beginPath();
			cx.arc(38, 38, 28, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(38, 38, 28, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#4371E8";
			cx.fillRect(38, 8, 32, 60);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(38, 23, 5.6, 0, Math.PI * 2);
			cx.fill();
			cx.fill(paths.infoStem);
			break;
		}
		case "home": {
			// 主页：暖珊瑚橙胖房子 + 纯白圆拱门
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.05);
			cx.fillStyle = "#FF7A45";
			cx.fill(paths.homeHouse);
			cx.save();
			cx.clip(paths.homeHouse);
			cx.fillStyle = "#F05E28";
			cx.fillRect(0, -30, 34, 62);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.homeDoor);
			cx.restore();
			cx.restore();
			break;
		}
		case "tasks": {
			// 任务：亮蓝紫胖清单板 + 暖金夹扣 + 纯白极简任务行
			cx.save();
			cx.translate(38, 39);
			cx.rotate(0.06);
			cx.fillStyle = "#4C82F7";
			cx.fill(paths.tasksBoard);
			cx.save();
			cx.clip(paths.tasksBoard);
			cx.fillStyle = "#356BE6";
			cx.fillRect(0, -26, 28, 58);
			cx.restore();
			cx.fillStyle = "#FFB423";
			cx.fill(paths.tasksClip);
			// 两行极简纯白圆点 + 粗横杠
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-11.5, -2.5, 4.4, 0, Math.PI * 2);
			cx.arc(-11.5, 12.5, 4.4, 0, Math.PI * 2);
			cx.fill();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 6.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-1, -2.5);
			cx.lineTo(13.5, -2.5);
			cx.moveTo(-1, 12.5);
			cx.lineTo(13.5, 12.5);
			cx.stroke();
			cx.restore();
			break;
		}
		case "memory": {
			// 记忆：糖果玫粉胖精装书 + 暖金书签 + 纯白闪光星
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.07);
			cx.fillStyle = "#F06595";
			cx.fill(paths.memoryBook);
			cx.save();
			cx.clip(paths.memoryBook);
			cx.fillStyle = "#D6336C";
			cx.fillRect(-26, -30, 14.5, 60);
			cx.restore();
			cx.fillStyle = "#FFB423";
			cx.fill(paths.memoryRibbon);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.memoryStar);
			cx.restore();
			break;
		}
		case "comms": {
			// 通讯：薄荷青双层叠放胖气泡 + 三颗纯白大圆点
			cx.save();
			cx.translate(38, 37);
			cx.rotate(-0.04);
			// 后方深青气泡
			cx.fillStyle = "#0EA5B7";
			cx.fill(paths.commsBackBubble);
			cx.fill(paths.commsBackTail);
			// 前方亮薄荷青胖气泡
			cx.fillStyle = "#22C7D6";
			cx.fill(paths.commsFrontBubble);
			cx.fill(paths.commsFrontTail);
			// 三颗纯白圆润消息点
			cx.fillStyle = "#FFFFFF";
			for (const dotX of [-16, -6, 4]) {
				cx.beginPath();
				cx.arc(dotX, 7.5, 3.6, 0, Math.PI * 2);
				cx.fill();
			}
			cx.restore();
			break;
		}
		case "calendar": {
			// 日程日历：珊瑚红胖日历 + 深红顶栏 + 纯白短扣环 + 2×3 圆角方格（暖金高亮今日）
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.05);
			cx.fillStyle = "#FF6B6B";
			cx.fill(paths.calCard);
			cx.save();
			cx.clip(paths.calCard);
			cx.fillStyle = "#E84343";
			cx.fillRect(-30, -24, 60, 17);
			cx.restore();
			// 顶部两颗圆润挂环
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.calPinLeft);
			cx.fill(paths.calPinRight);
			// 下方 2×3 胖圆角日历格，最后一格用暖金高亮今日
			for (let i = 0; i < paths.calCells.length; i++) {
				cx.fillStyle = i === 5 ? "#FFB423" : "#FFFFFF";
				cx.fill(paths.calCells[i]!);
			}
			cx.restore();
			break;
		}
		case "folder": {
			// 工作区：暖金胖圆润文件夹 + 纯白胶囊标记
			cx.save();
			cx.translate(38, 39);
			cx.rotate(0.05);
			cx.fillStyle = "#F59E0B";
			cx.fill(paths.folderBack);
			cx.fillStyle = "#FFB92E";
			cx.fill(paths.folderFront);
			cx.save();
			cx.clip(paths.folderFront);
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -12, 30, 40);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 6;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-11, 7);
			cx.lineTo(11, 7);
			cx.stroke();
			cx.restore();
			break;
		}
		case "search": {
			// 搜索探索：晴空蓝胖圆润放大镜 + 纯白大镜面
			cx.strokeStyle = "#1467DB";
			cx.lineWidth = 11;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(49, 49);
			cx.lineTo(61, 61);
			cx.stroke();
			cx.fillStyle = "#2E8BF7";
			cx.beginPath();
			cx.arc(34, 34, 22.5, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(34, 34, 12.5, 0, Math.PI * 2);
			cx.fill();
			break;
		}
		case "clock": {
			// 定时提醒：亮紫胖圆润大圆表 + 粗胖纯白指针 + 暖金圆轴
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#9B6BFF";
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#804DF2";
			cx.fillRect(0, -30, 32, 60);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 7.2;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(0, -14.5);
			cx.lineTo(0, 1);
			cx.lineTo(13, 1);
			cx.stroke();
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 1, 4.5, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "cloud": {
			// 云端同步：双层蓬松天蓝云朵 + 粗胖纯白向上同步箭头
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.03);
			// 后方微深天蓝小云泡（营造双色层次）
			cx.fillStyle = "#0EA5E9";
			cx.beginPath();
			cx.arc(14, -7, 13, 0, Math.PI * 2);
			cx.arc(20, 4, 10, 0, Math.PI * 2);
			cx.fill();
			// 主云朵（胶囊底座 + 三个饱满大圆自然融合）
			cx.fillStyle = "#38BDF8";
			cx.fill(paths.cloudBase);
			cx.beginPath();
			cx.arc(-13, 3, 13.5, 0, Math.PI * 2);
			cx.arc(1.5, -6.5, 16.5, 0, Math.PI * 2);
			cx.arc(15.5, 5, 12.5, 0, Math.PI * 2);
			cx.fill();
			// 中央粗胖纯白向上同步箭头
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 6;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(0, 14.5);
			cx.lineTo(0, -4.5);
			cx.moveTo(-9, 3.5);
			cx.lineTo(0, -5.5);
			cx.lineTo(9, 3.5);
			cx.stroke();
			cx.restore();
			break;
		}
		case "key": {
			// 密钥凭证：暖金胖圆润大钥匙 + 纯白圆孔
			cx.save();
			cx.translate(36, 39);
			cx.rotate(-0.55);
			cx.fillStyle = "#F59E0B";
			cx.fill(paths.keyShaft);
			cx.fill(paths.keyToothA);
			cx.fill(paths.keyToothB);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(-11, 0, 16, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-14, 0, 6.6, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
	}

	cx.restore();
}

// ---------------------------------------------------------------------------
// SoftIcon 独立组件
// ---------------------------------------------------------------------------

export function SoftIcon(props: {
	name: SoftIconName;
	/** 渲染边长（pt），默认 30。 */
	size?: number;
	style?: ViewStyle;
	accessibilityLabel?: string;
}) {
	const size = () => props.size ?? 30;
	const draw = (cx: CanvasRenderingContext2D, canvasSize: CanvasSize) =>
		drawSoftIcon(props.name, cx, canvasSize);

	return (
		<View
			accessibilityLabel={props.accessibilityLabel ?? SOFT_ICON_LABELS[props.name]}
			style={[
				{
					width: size(),
					height: size(),
					flexShrink: 0,
					alignItems: "center",
					justifyContent: "center",
				},
				props.style,
			]}
		>
			<Canvas style={{ width: size(), height: size() }} draw={draw} />
		</View>
	);
}

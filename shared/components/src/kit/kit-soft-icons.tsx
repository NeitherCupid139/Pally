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
	| "key"
	| "mail"
	| "paperplane"
	| "document"
	| "bookmark"
	| "link"
	| "code"
	| "chart"
	| "globe"
	| "device"
	| "bolt"
	| "camera"
	| "image"
	| "mic"
	| "headphones"
	| "music"
	| "video"
	| "palette"
	| "user"
	| "heart"
	| "star"
	| "pin"
	| "compass"
	| "wallet"
	| "bag"
	| "gift"
	| "bulb"
	| "rocket"
	| "weather-sun"
	| "weather-cloud"
	| "weather-rain"
	| "weather-storm";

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
	"mail",
	"paperplane",
	"document",
	"bookmark",
	"link",
	"code",
	"chart",
	"globe",
	"device",
	"bolt",
	"camera",
	"image",
	"mic",
	"headphones",
	"music",
	"video",
	"palette",
	"user",
	"heart",
	"star",
	"pin",
	"compass",
	"wallet",
	"bag",
	"gift",
	"bulb",
	"rocket",
	"weather-sun",
	"weather-cloud",
	"weather-rain",
	"weather-storm",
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
	mail: "邮件收件",
	paperplane: "快速发送",
	document: "文档笔记",
	bookmark: "书签标记",
	link: "网页链接",
	code: "代码开发",
	chart: "数据分析",
	globe: "网络浏览",
	device: "设备连接",
	bolt: "快捷自动化",
	camera: "拍照视觉",
	image: "图片相册",
	mic: "语音输入",
	headphones: "音频朗读",
	music: "音乐媒体",
	video: "视频影音",
	palette: "外观主题",
	user: "个人资料",
	heart: "收藏喜欢",
	star: "精选置顶",
	pin: "位置标记",
	compass: "探索发现",
	wallet: "账单钱包",
	bag: "购物清单",
	gift: "权益礼遇",
	bulb: "灵感创意",
	rocket: "发布启动",
	"weather-sun": "晴天太阳",
	"weather-cloud": "多云云朵",
	"weather-rain": "雨天云雨",
	"weather-storm": "雷阵雨",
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

function buildSoftStar(outerR: number, innerR: number, roundRatio = 0.28): Path2D {
	const pts: Array<[number, number]> = [];
	for (let i = 0; i < 10; i++) {
		const angle = -Math.PI / 2 + (i * Math.PI) / 5;
		const r = i % 2 === 0 ? outerR : innerR;
		pts.push([Math.cos(angle) * r, Math.sin(angle) * r]);
	}
	const p = new Path2D();
	for (let i = 0; i < 10; i++) {
		const prev = pts[(i + 9) % 10]!;
		const curr = pts[i]!;
		const next = pts[(i + 1) % 10]!;
		const inX = curr[0] + (prev[0] - curr[0]) * roundRatio;
		const inY = curr[1] + (prev[1] - curr[1]) * roundRatio;
		const outX = curr[0] + (next[0] - curr[0]) * roundRatio;
		const outY = curr[1] + (next[1] - curr[1]) * roundRatio;
		if (i === 0) {
			p.moveTo(inX, inY);
		} else {
			p.lineTo(inX, inY);
		}
		p.quadraticCurveTo(curr[0], curr[1], outX, outY);
	}
	p.closePath();
	return p;
}

function buildSoftCloud(
	xL: number,
	yL: number,
	rL: number,
	xT: number,
	yT: number,
	rT: number,
	xR: number,
	yR: number,
	rR: number,
): Path2D {
	const outerAngles = (
		ax: number,
		ay: number,
		ar: number,
		bx: number,
		by: number,
		br: number,
	): [number, number] => {
		const dx = bx - ax;
		const dy = by - ay;
		const d = Math.hypot(dx, dy);
		const base = Math.atan2(dy, dx);
		const alphaA = Math.acos(Math.max(-1, Math.min(1, (ar * ar + d * d - br * br) / (2 * ar * d))));
		const alphaB = Math.acos(Math.max(-1, Math.min(1, (br * br + d * d - ar * ar) / (2 * br * d))));
		return [base - alphaA, Math.atan2(-dy, -dx) + alphaB];
	};

	const [angLToT, angTFromL] = outerAngles(xL, yL, rL, xT, yT, rT);
	const [angTToR, angRFromT] = outerAngles(xT, yT, rT, xR, yR, rR);

	const p = new Path2D();
	p.arc(xL, yL, rL, Math.PI / 2, angLToT, false);
	p.arc(xT, yT, rT, angTFromL, angTToR, false);
	p.arc(xR, yR, rR, angRFromT, Math.PI / 2, false);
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
	// mail
	mailBody: Path2D;
	// paperplane
	planeBody: Path2D;
	// document
	docPage: Path2D;
	docFold: Path2D;
	// bookmark
	bookmarkRibbon: Path2D;
	bookmarkStar: Path2D;
	// link
	linkRingLeft: Path2D;
	linkRingRight: Path2D;
	// code
	codeCard: Path2D;
	// chart
	chartCard: Path2D;
	chartBarLeft: Path2D;
	chartBarMid: Path2D;
	chartBarRight: Path2D;
	// device
	deviceBody: Path2D;
	deviceScreen: Path2D;
	deviceSpeaker: Path2D;
	// bolt
	boltShape: Path2D;
	// camera
	camBump: Path2D;
	camBody: Path2D;
	// image
	imgCard: Path2D;
	imgHillBack: Path2D;
	imgHillFront: Path2D;
	// mic
	micHead: Path2D;
	micSlotTop: Path2D;
	micSlotBot: Path2D;
	// headphones
	hpCupLeft: Path2D;
	hpCupRight: Path2D;
	hpPadLeft: Path2D;
	hpPadRight: Path2D;
	// music
	musicBeam: Path2D;
	// video
	videoCard: Path2D;
	videoPlay: Path2D;
	// palette
	paletteBody: Path2D;
	// user
	userBody: Path2D;
	// heart
	heartShape: Path2D;
	// star
	starShape: Path2D;
	// pin
	pinBody: Path2D;
	// compass
	compassNorth: Path2D;
	compassSouth: Path2D;
	// wallet
	walletFlap: Path2D;
	walletBody: Path2D;
	walletClasp: Path2D;
	// bag
	bagBody: Path2D;
	// gift
	giftBase: Path2D;
	giftLid: Path2D;
	giftRibbonV: Path2D;
	// bulb
	bulbGlass: Path2D;
	bulbBase: Path2D;
	// rocket
	rocketBody: Path2D;
	rocketFinLeft: Path2D;
	rocketFinRight: Path2D;
	// weather
	wxSunRayMain: Path2D;
	wxSunRaySub: Path2D;
	wxCloud: Path2D;
	wxRainCloud: Path2D;
	wxRainDrop: Path2D;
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

	// 22. mail：晴空蓝胖圆润信封
	const mailBody = buildRoundedRect(-27, -20, 54, 40, 14);

	// 23. paperplane：晴空蓝胖圆润纸飞机
	const planeBody = new Path2D();
	planeBody.moveTo(-22, -5);
	planeBody.lineTo(18, -21);
	planeBody.quadraticCurveTo(26, -24, 23, -16);
	planeBody.lineTo(9, 21);
	planeBody.quadraticCurveTo(6, 28, 0.5, 22);
	planeBody.lineTo(-6, 9);
	planeBody.lineTo(-21, 3);
	planeBody.quadraticCurveTo(-28, 0, -22, -5);
	planeBody.closePath();

	// 24. document：亮蓝胖圆角文档页 + 折角
	const docPage = new Path2D();
	docPage.moveTo(-10, -27);
	docPage.lineTo(6, -27);
	docPage.quadraticCurveTo(10.5, -27, 13.5, -24);
	docPage.lineTo(20.5, -17);
	docPage.quadraticCurveTo(23, -14.5, 23, -10);
	docPage.lineTo(23, 14);
	docPage.quadraticCurveTo(23, 27, 10, 27);
	docPage.lineTo(-10, 27);
	docPage.quadraticCurveTo(-23, 27, -23, 14);
	docPage.lineTo(-23, -14);
	docPage.quadraticCurveTo(-23, -27, -10, -27);
	docPage.closePath();
	const docFold = new Path2D();
	docFold.moveTo(7, -27);
	docFold.lineTo(7, -17);
	docFold.quadraticCurveTo(7, -11, 13, -11);
	docFold.lineTo(23, -11);
	docFold.lineTo(23, -27);
	docFold.closePath();

	// 25. bookmark：钴蓝紫胖圆角书签
	const bookmarkRibbon = new Path2D();
	bookmarkRibbon.moveTo(-8, -27);
	bookmarkRibbon.lineTo(8, -27);
	bookmarkRibbon.quadraticCurveTo(20, -27, 20, -15);
	bookmarkRibbon.lineTo(20, 20);
	bookmarkRibbon.quadraticCurveTo(20, 27.5, 13.5, 23.5);
	bookmarkRibbon.lineTo(2.5, 16.5);
	bookmarkRibbon.quadraticCurveTo(0, 15, -2.5, 16.5);
	bookmarkRibbon.lineTo(-13.5, 23.5);
	bookmarkRibbon.quadraticCurveTo(-20, 27.5, -20, 20);
	bookmarkRibbon.lineTo(-20, -15);
	bookmarkRibbon.quadraticCurveTo(-20, -27, -8, -27);
	bookmarkRibbon.closePath();
	const bookmarkStar = buildMiniSparkle(0, -5, 10.5);

	// 26. link：靛蓝紫双环互扣链接
	const linkRingLeft = buildRoundedRect(-24, -10.5, 26, 21, 10.5);
	const linkRingRight = buildRoundedRect(-2, -10.5, 26, 21, 10.5);

	// 27. code：靛蓝紫胖圆角代码块
	const codeCard = buildRoundedRect(-27, -24, 54, 48, 16);

	// 28. chart：翡翠绿胖圆角数据卡 + 三柱
	const chartCard = buildRoundedRect(-27, -25, 54, 50, 17);
	const chartBarLeft = buildCapsule(-16.5, 0, 8.6, 15);
	const chartBarMid = buildCapsule(-4.3, -13, 8.6, 28);
	const chartBarRight = buildCapsule(7.9, -6, 8.6, 21);

	// 29. device：钴蓝胖圆润手机设备
	const deviceBody = buildRoundedRect(-19.5, -28, 39, 56, 12.5);
	const deviceScreen = buildRoundedRect(-12.5, -14.5, 25, 28, 6);
	const deviceSpeaker = buildCapsule(-5.5, -22.5, 11, 3.6);

	// 30. bolt：暖金胖圆角闪电
	const boltShape = new Path2D();
	boltShape.moveTo(1, -24.5);
	boltShape.quadraticCurveTo(6.5, -29.5, 8.5, -22.5);
	boltShape.lineTo(5, -6);
	boltShape.lineTo(14.5, -6);
	boltShape.quadraticCurveTo(21.5, -6, 17, 0);
	boltShape.lineTo(-1, 24.5);
	boltShape.quadraticCurveTo(-6.5, 29.5, -8.5, 22.5);
	boltShape.lineTo(-5, 6);
	boltShape.lineTo(-14.5, 6);
	boltShape.quadraticCurveTo(-21.5, 6, -17, 0);
	boltShape.closePath();

	// 31. camera：糖果粉胖圆润相机
	const camBump = buildRoundedRect(-12, -25.5, 24, 12, 6);
	const camBody = buildRoundedRect(-27, -17.5, 54, 41, 14.5);

	// 32. image：翠绿胖圆角相框 + 双山峰
	const imgCard = buildRoundedRect(-27, -24, 54, 48, 15.5);
	const imgHillBack = new Path2D();
	imgHillBack.moveTo(-2, 26);
	imgHillBack.quadraticCurveTo(12, -2, 29, 26);
	imgHillBack.closePath();
	const imgHillFront = new Path2D();
	imgHillFront.moveTo(-29, 26);
	imgHillFront.quadraticCurveTo(-8, -8, 14, 26);
	imgHillFront.closePath();

	// 33. mic：珊瑚红胖胶囊麦克风
	const micHead = buildCapsule(-12.5, -26, 25, 36);
	const micSlotTop = buildCapsule(-5.5, -16, 11, 4.6);
	const micSlotBot = buildCapsule(-5.5, -7.5, 11, 4.6);

	// 34. headphones：亮紫胖头戴耳机
	const hpCupLeft = buildRoundedRect(-27, -2, 14, 23, 7);
	const hpCupRight = buildRoundedRect(13, -2, 14, 23, 7);
	const hpPadLeft = buildCapsule(-15.5, 0, 7, 19);
	const hpPadRight = buildCapsule(8.5, 0, 7, 19);

	// 35. music：洋红粉胖双连音符顶梁
	const musicBeam = new Path2D();
	musicBeam.moveTo(-7, -19.5);
	musicBeam.lineTo(19, -24.5);
	musicBeam.quadraticCurveTo(23.5, -25.3, 23.5, -20.5);
	musicBeam.lineTo(23.5, -13);
	musicBeam.quadraticCurveTo(23.5, -10.5, 19.5, -9.8);
	musicBeam.lineTo(-5.5, -5);
	musicBeam.quadraticCurveTo(-10, -4.2, -10, -9);
	musicBeam.lineTo(-10, -16);
	musicBeam.quadraticCurveTo(-10, -19, -7, -19.5);
	musicBeam.closePath();

	// 36. video：暖珊瑚橙胖圆角播放块 + 圆角播放三角
	const videoCard = buildRoundedRect(-27.5, -22, 55, 44, 15.5);
	const videoPlay = new Path2D();
	videoPlay.moveTo(-7.5, -10.5);
	videoPlay.quadraticCurveTo(-7.5, -14.5, -3.5, -12.2);
	videoPlay.lineTo(11.5, -3.2);
	videoPlay.quadraticCurveTo(15.2, -1, 15.2, 0);
	videoPlay.quadraticCurveTo(15.2, 1, 11.5, 3.2);
	videoPlay.lineTo(-3.5, 12.2);
	videoPlay.quadraticCurveTo(-7.5, 14.5, -7.5, 10.5);
	videoPlay.closePath();

	// 37. palette：薰衣草紫胖圆润调色盘
	const paletteBody = new Path2D();
	paletteBody.moveTo(0, -26.5);
	paletteBody.bezierCurveTo(16, -26.5, 27.5, -15, 27.5, -1);
	paletteBody.bezierCurveTo(27.5, 7, 21.5, 10.5, 15, 10.5);
	paletteBody.bezierCurveTo(9, 10.5, 7, 14.5, 9.5, 19.5);
	paletteBody.bezierCurveTo(11.5, 23.5, 7.5, 26.5, 0.5, 26.5);
	paletteBody.bezierCurveTo(-15.5, 26.5, -27.5, 15, -27.5, 0);
	paletteBody.bezierCurveTo(-27.5, -15, -15.5, -26.5, 0, -26.5);
	paletteBody.closePath();

	// 38. user：晴空蓝胖圆润肩膀
	const userBody = new Path2D();
	userBody.moveTo(-24, 21);
	userBody.bezierCurveTo(-24, 6, -14, 2, 0, 2);
	userBody.bezierCurveTo(14, 2, 24, 6, 24, 21);
	userBody.quadraticCurveTo(24, 27, 17, 27);
	userBody.lineTo(-17, 27);
	userBody.quadraticCurveTo(-24, 27, -24, 21);
	userBody.closePath();

	// 39. heart：草莓红胖圆润爱心
	const heartShape = new Path2D();
	heartShape.moveTo(0, -12);
	heartShape.bezierCurveTo(6, -24, 26.5, -23.5, 26.5, -5.5);
	heartShape.bezierCurveTo(26.5, 9, 12, 19.5, 2.8, 25);
	heartShape.quadraticCurveTo(0, 26.8, -2.8, 25);
	heartShape.bezierCurveTo(-12, 19.5, -26.5, 9, -26.5, -5.5);
	heartShape.bezierCurveTo(-26.5, -23.5, -6, -24, 0, -12);
	heartShape.closePath();

	// 40. star：暖金饱满圆润五角星
	const starShape = buildSoftStar(28.5, 15.2, 0.3);

	// 41. pin：珊瑚红胖圆润定位针
	const pinBody = new Path2D();
	pinBody.moveTo(0, -28.5);
	pinBody.bezierCurveTo(15, -28.5, 23, -18, 23, -5.5);
	pinBody.bezierCurveTo(23, 8.5, 9.5, 20.5, 2.8, 26.2);
	pinBody.quadraticCurveTo(0, 28.5, -2.8, 26.2);
	pinBody.bezierCurveTo(-9.5, 20.5, -23, 8.5, -23, -5.5);
	pinBody.bezierCurveTo(-23, -18, -15, -28.5, 0, -28.5);
	pinBody.closePath();

	// 42. compass：松石绿指南针双半菱形指针
	const compassNorth = new Path2D();
	compassNorth.moveTo(0, -17.5);
	compassNorth.quadraticCurveTo(2.4, -17.5, 3.6, -13);
	compassNorth.lineTo(7.5, 0);
	compassNorth.lineTo(-7.5, 0);
	compassNorth.lineTo(-3.6, -13);
	compassNorth.quadraticCurveTo(-2.4, -17.5, 0, -17.5);
	compassNorth.closePath();
	const compassSouth = new Path2D();
	compassSouth.moveTo(0, 17.5);
	compassSouth.quadraticCurveTo(2.4, 17.5, 3.6, 13);
	compassSouth.lineTo(7.5, 0);
	compassSouth.lineTo(-7.5, 0);
	compassSouth.lineTo(-3.6, 13);
	compassSouth.quadraticCurveTo(-2.4, 17.5, 0, 17.5);
	compassSouth.closePath();

	// 43. wallet：翠绿胖圆润钱包
	const walletFlap = buildRoundedRect(-24, -24, 44, 18, 9);
	const walletBody = buildRoundedRect(-27, -16, 54, 40, 14);
	const walletClasp = buildCapsule(6, -3.5, 23, 15);

	// 44. bag：暖橘胖圆润购物袋
	const bagBody = new Path2D();
	bagBody.moveTo(-12, -13);
	bagBody.lineTo(12, -13);
	bagBody.quadraticCurveTo(23, -13, 24, -2);
	bagBody.lineTo(26, 13);
	bagBody.quadraticCurveTo(27, 25, 15, 25);
	bagBody.lineTo(-15, 25);
	bagBody.quadraticCurveTo(-27, 25, -26, 13);
	bagBody.lineTo(-24, -2);
	bagBody.quadraticCurveTo(-23, -13, -12, -13);
	bagBody.closePath();

	// 45. gift：糖果粉胖礼物盒
	const giftBase = buildRoundedRect(-23.5, -6, 47, 30, 11);
	const giftLid = buildRoundedRect(-27, -17, 54, 15, 7);
	const giftRibbonV = buildRoundedRect(-5, -17, 10, 41, 3);

	// 46. bulb：暖金胖圆润灯泡
	const bulbGlass = new Path2D();
	bulbGlass.moveTo(0, -28);
	bulbGlass.bezierCurveTo(14.5, -28, 22, -18, 22, -6);
	bulbGlass.bezierCurveTo(22, 3.5, 13.5, 8.5, 11.5, 14.5);
	bulbGlass.quadraticCurveTo(10.5, 18, 7, 18);
	bulbGlass.lineTo(-7, 18);
	bulbGlass.quadraticCurveTo(-10.5, 18, -11.5, 14.5);
	bulbGlass.bezierCurveTo(-13.5, 8.5, -22, 3.5, -22, -6);
	bulbGlass.bezierCurveTo(-22, -18, -14.5, -28, 0, -28);
	bulbGlass.closePath();
	const bulbBase = buildCapsule(-10.5, 19.5, 21, 8.2);

	// 47. rocket：珊瑚橙胖圆润火箭
	const rocketBody = new Path2D();
	rocketBody.moveTo(0, -27.5);
	rocketBody.bezierCurveTo(10, -20, 15, -6, 14, 12);
	rocketBody.quadraticCurveTo(13.5, 18.5, 7, 18.5);
	rocketBody.lineTo(-7, 18.5);
	rocketBody.quadraticCurveTo(-13.5, 18.5, -14, 12);
	rocketBody.bezierCurveTo(-15, -6, -10, -20, 0, -27.5);
	rocketBody.closePath();
	const rocketFinLeft = new Path2D();
	rocketFinLeft.moveTo(-11, 2);
	rocketFinLeft.quadraticCurveTo(-22, 7, -22, 16.5);
	rocketFinLeft.quadraticCurveTo(-22, 20.5, -17.5, 19.5);
	rocketFinLeft.lineTo(-10, 17);
	rocketFinLeft.closePath();
	const rocketFinRight = new Path2D();
	rocketFinRight.moveTo(11, 2);
	rocketFinRight.quadraticCurveTo(22, 7, 22, 16.5);
	rocketFinRight.quadraticCurveTo(22, 20.5, 17.5, 19.5);
	rocketFinRight.lineTo(10, 17);
	rocketFinRight.closePath();

	// 48–51. weather：晴 / 多云 / 雨 / 雷阵雨软糖风天气图标
	const wxSunRayMain = buildCapsule(-4.1, -30.5, 8.2, 9.4);
	const wxSunRaySub = buildCapsule(-3.7, -29.1, 7.4, 8.0);
	const wxCloud = buildSoftCloud(-15.5, 10, 12, -2, 0.5, 15.2, 14, 10, 12);
	const wxRainCloud = buildSoftCloud(-15.5, 0, 11.5, -1.5, -8.5, 14.5, 14, 0, 11.5);
	const wxRainDrop = new Path2D();
	wxRainDrop.moveTo(0, -7.2);
	wxRainDrop.bezierCurveTo(3.8, -2.2, 5.0, 1.0, 5.0, 3.2);
	wxRainDrop.arc(0, 3.2, 5.0, 0, Math.PI);
	wxRainDrop.bezierCurveTo(-5.0, 1.0, -3.8, -2.2, 0, -7.2);
	wxRainDrop.closePath();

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
		mailBody,
		planeBody,
		docPage,
		docFold,
		bookmarkRibbon,
		bookmarkStar,
		linkRingLeft,
		linkRingRight,
		codeCard,
		chartCard,
		chartBarLeft,
		chartBarMid,
		chartBarRight,
		deviceBody,
		deviceScreen,
		deviceSpeaker,
		boltShape,
		camBump,
		camBody,
		imgCard,
		imgHillBack,
		imgHillFront,
		micHead,
		micSlotTop,
		micSlotBot,
		hpCupLeft,
		hpCupRight,
		hpPadLeft,
		hpPadRight,
		musicBeam,
		videoCard,
		videoPlay,
		paletteBody,
		userBody,
		heartShape,
		starShape,
		pinBody,
		compassNorth,
		compassSouth,
		walletFlap,
		walletBody,
		walletClasp,
		bagBody,
		giftBase,
		giftLid,
		giftRibbonV,
		bulbGlass,
		bulbBase,
		rocketBody,
		rocketFinLeft,
		rocketFinRight,
		wxSunRayMain,
		wxSunRaySub,
		wxCloud,
		wxRainCloud,
		wxRainDrop,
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
		case "mail": {
			// 邮件收件：晴空蓝胖圆润信封 + 深天蓝顶盖 + 粗白折痕 + 暖金火漆圆点
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.05);
			cx.fillStyle = "#38BDF8";
			cx.fill(paths.mailBody);
			cx.save();
			cx.clip(paths.mailBody);
			cx.fillStyle = "#0EA5E9";
			cx.beginPath();
			cx.moveTo(-29, -20);
			cx.lineTo(0, 5);
			cx.lineTo(29, -20);
			cx.closePath();
			cx.fill();
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 6.0;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(-17.5, -9.5);
			cx.lineTo(0, 4.5);
			cx.lineTo(17.5, -9.5);
			cx.stroke();
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 4.5, 5.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "paperplane": {
			// 快速发送：晴空蓝胖圆润纸飞机 + 深蓝折翼阴影 + 纯白折痕
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.04);
			cx.fillStyle = "#2E8BF7";
			cx.fill(paths.planeBody);
			cx.save();
			cx.clip(paths.planeBody);
			cx.fillStyle = "#1467DB";
			cx.beginPath();
			cx.moveTo(26, -24);
			cx.lineTo(-8, 10);
			cx.lineTo(14, 30);
			cx.closePath();
			cx.fill();
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-4.5, 6.5);
			cx.lineTo(11, -9);
			cx.stroke();
			cx.restore();
			break;
		}
		case "document": {
			// 文档笔记：亮蓝胖圆角文档页 + 冰蓝折角 + 纯白粗横杠
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#4C82F7";
			cx.fill(paths.docPage);
			cx.save();
			cx.clip(paths.docPage);
			cx.fillStyle = "#356BE6";
			cx.fillRect(0, -28, 26, 58);
			cx.fillStyle = "#93C5FD";
			cx.fill(paths.docFold);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.6;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-12, -5);
			cx.lineTo(3, -5);
			cx.moveTo(-12, 5.5);
			cx.lineTo(12, 5.5);
			cx.moveTo(-12, 16);
			cx.lineTo(7, 16);
			cx.stroke();
			cx.restore();
			break;
		}
		case "bookmark": {
			// 书签标记：钴蓝紫胖丝带书签 + 纯白闪光星
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#5B6EF5";
			cx.fill(paths.bookmarkRibbon);
			cx.save();
			cx.clip(paths.bookmarkRibbon);
			cx.fillStyle = "#4353E0";
			cx.fillRect(0, -29, 24, 60);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.bookmarkStar);
			cx.restore();
			break;
		}
		case "link": {
			// 网页链接：靛蓝紫双环互扣胖链环
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.72);
			cx.lineWidth = 9.2;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.strokeStyle = "#4F46E5";
			cx.stroke(paths.linkRingRight);
			cx.strokeStyle = "#818CF8";
			cx.stroke(paths.linkRingLeft);
			// 重绘右环上沿交错段，呈现立体互扣感
			cx.strokeStyle = "#4F46E5";
			cx.beginPath();
			cx.moveTo(4, -10.5);
			cx.lineTo(13.5, -10.5);
			cx.stroke();
			cx.restore();
			break;
		}
		case "code": {
			// 代码开发：靛蓝紫胖圆角代码块 + 纯白尖括号 + 暖金斜杠
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#6366F1";
			cx.fill(paths.codeCard);
			cx.save();
			cx.clip(paths.codeCard);
			cx.fillStyle = "#4F46E5";
			cx.fillRect(0, -26, 30, 52);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.8;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(-10, -8.5);
			cx.lineTo(-18, 0);
			cx.lineTo(-10, 8.5);
			cx.moveTo(10, -8.5);
			cx.lineTo(18, 0);
			cx.lineTo(10, 8.5);
			cx.stroke();
			cx.strokeStyle = "#FDE047";
			cx.beginPath();
			cx.moveTo(2.8, -10.5);
			cx.lineTo(-2.8, 10.5);
			cx.stroke();
			cx.restore();
			break;
		}
		case "chart": {
			// 数据分析：翡翠绿胖圆角数据卡 + 三根粗胖柱状条（暖金高亮中柱）
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#10B981";
			cx.fill(paths.chartCard);
			cx.save();
			cx.clip(paths.chartCard);
			cx.fillStyle = "#059669";
			cx.fillRect(0, -28, 30, 56);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.chartBarLeft);
			cx.fill(paths.chartBarRight);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.chartBarMid);
			cx.restore();
			break;
		}
		case "globe": {
			// 网络浏览：碧海青胖圆地球 + 纯白经纬弧线
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.06);
			cx.fillStyle = "#06B6D4";
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#0891B2";
			cx.fillRect(0, -30, 30, 60);
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.6;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-28, 0);
			cx.lineTo(28, 0);
			cx.moveTo(-25, -12.5);
			cx.quadraticCurveTo(0, -7, 25, -12.5);
			cx.moveTo(-25, 12.5);
			cx.quadraticCurveTo(0, 7, 25, 12.5);
			cx.moveTo(0, -28);
			cx.bezierCurveTo(-15.5, -14, -15.5, 14, 0, 28);
			cx.moveTo(0, -28);
			cx.bezierCurveTo(15.5, -14, 15.5, 14, 0, 28);
			cx.stroke();
			cx.restore();
			cx.restore();
			break;
		}
		case "device": {
			// 设备连接：钴蓝胖圆润手机 + 纯白屏幕 + 暖金底键
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.06);
			cx.fillStyle = "#3B82F6";
			cx.fill(paths.deviceBody);
			cx.save();
			cx.clip(paths.deviceBody);
			cx.fillStyle = "#2563EB";
			cx.fillRect(0, -30, 22, 60);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.deviceSpeaker);
			cx.fill(paths.deviceScreen);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 20.5, 3.8, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "bolt": {
			// 快捷自动化：暖金胖圆角闪电 + 明黄高光点
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.boltShape);
			cx.save();
			cx.clip(paths.boltShape);
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -30, 26, 60);
			cx.restore();
			cx.fillStyle = "#FDE047";
			cx.beginPath();
			cx.arc(20, -18, 4.4, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "camera": {
			// 拍照视觉：糖果粉胖相机 + 纯白大镜头环 + 暖金闪光点
			cx.save();
			cx.translate(38, 40);
			cx.rotate(-0.05);
			cx.fillStyle = "#EC4899";
			cx.fill(paths.camBump);
			cx.fillStyle = "#F472B6";
			cx.fill(paths.camBody);
			cx.save();
			cx.clip(paths.camBody);
			cx.fillStyle = "#EC4899";
			cx.fillRect(0, -20, 30, 46);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, 3, 13.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#DB2777";
			cx.beginPath();
			cx.arc(0, 3, 7.0, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-2.5, 0.5, 2.3, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(16.5, -9, 3.6, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "image": {
			// 图片相册：翠绿胖相框 + 暖金太阳 + 纯白圆润双山峰
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#34C992";
			cx.fill(paths.imgCard);
			cx.save();
			cx.clip(paths.imgCard);
			cx.fillStyle = "#25B680";
			cx.fillRect(0, -26, 30, 52);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(11.5, -9.5, 6.4, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#CCFBF1";
			cx.fill(paths.imgHillBack);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.imgHillFront);
			cx.restore();
			cx.restore();
			break;
		}
		case "mic": {
			// 语音输入：珊瑚红胖胶囊麦克风 + 纯白声波槽 + U 型托架
			cx.save();
			cx.translate(38, 37);
			cx.rotate(-0.04);
			cx.strokeStyle = "#EB4343";
			cx.lineWidth = 6.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -2, 19.5, 0.08 * Math.PI, 0.92 * Math.PI);
			cx.stroke();
			cx.beginPath();
			cx.moveTo(0, 17.5);
			cx.lineTo(0, 26.5);
			cx.moveTo(-10.5, 26.5);
			cx.lineTo(10.5, 26.5);
			cx.stroke();
			cx.fillStyle = "#FF5B5B";
			cx.fill(paths.micHead);
			cx.save();
			cx.clip(paths.micHead);
			cx.fillStyle = "#E53E3E";
			cx.fillRect(0, -28, 16, 40);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.micSlotTop);
			cx.fill(paths.micSlotBot);
			cx.restore();
			break;
		}
		case "headphones": {
			// 音频朗读：亮紫胖头戴耳机 + 暖金内耳垫
			cx.save();
			cx.translate(38, 40);
			cx.rotate(-0.04);
			cx.strokeStyle = "#8E5CF6";
			cx.lineWidth = 8.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -2, 21.5, Math.PI, 0);
			cx.stroke();
			cx.fillStyle = "#FFB423";
			cx.fill(paths.hpPadLeft);
			cx.fill(paths.hpPadRight);
			cx.fillStyle = "#9B6BFF";
			cx.fill(paths.hpCupLeft);
			cx.fillStyle = "#7C3AED";
			cx.fill(paths.hpCupRight);
			cx.restore();
			break;
		}
		case "music": {
			// 音乐媒体：洋红粉胖双连音符 + 纯白高光点
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.06);
			cx.strokeStyle = "#F43F5E";
			cx.lineWidth = 7.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(-6.5, -14);
			cx.lineTo(-6.5, 14);
			cx.stroke();
			cx.strokeStyle = "#E11D48";
			cx.beginPath();
			cx.moveTo(19.5, -19);
			cx.lineTo(19.5, 9);
			cx.stroke();
			cx.fillStyle = "#F43F5E";
			cx.fill(paths.musicBeam);
			cx.save();
			cx.clip(paths.musicBeam);
			cx.fillStyle = "#E11D48";
			cx.fillRect(6, -28, 22, 26);
			cx.restore();
			cx.fillStyle = "#F43F5E";
			cx.beginPath();
			cx.arc(-14, 14, 11.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#E11D48";
			cx.beginPath();
			cx.arc(12, 9, 11.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-16.5, 11.5, 3.2, 0, Math.PI * 2);
			cx.arc(9.5, 6.5, 3.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "video": {
			// 视频影音：暖珊瑚橙胖圆角播放块 + 纯白圆角播放三角
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#FF7A45";
			cx.fill(paths.videoCard);
			cx.save();
			cx.clip(paths.videoCard);
			cx.fillStyle = "#EA580C";
			cx.fillRect(0, -24, 30, 48);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.videoPlay);
			cx.restore();
			break;
		}
		case "palette": {
			// 外观主题：薰衣草紫胖圆润调色盘 + 四颗高饱和颜料点 + 纯白拇指孔
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.06);
			cx.fillStyle = "#B779F7";
			cx.fill(paths.paletteBody);
			cx.save();
			cx.clip(paths.paletteBody);
			cx.fillStyle = "#9333EA";
			cx.fillRect(0, -28, 30, 56);
			cx.restore();
			const dots: Array<[number, number, string]> = [
				[-13, -7, "#FF5B5B"],
				[-3, -15.5, "#FFB423"],
				[10, -13, "#34C992"],
				[15.5, -1, "#38BDF8"],
			];
			for (const [dx, dy, color] of dots) {
				cx.fillStyle = color;
				cx.beginPath();
				cx.arc(dx, dy, 4.8, 0, Math.PI * 2);
				cx.fill();
			}
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-9.5, 10.5, 5.6, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "user": {
			// 个人资料：晴空蓝双色胖圆润人像
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.04);
			cx.fillStyle = "#3B82F6";
			cx.beginPath();
			cx.arc(0, -12, 13.5, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(0, -12, 13.5, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#2563EB";
			cx.fillRect(0, -28, 16, 30);
			cx.restore();
			cx.fillStyle = "#3B82F6";
			cx.fill(paths.userBody);
			cx.save();
			cx.clip(paths.userBody);
			cx.fillStyle = "#2563EB";
			cx.fillRect(0, 0, 26, 30);
			cx.restore();
			cx.restore();
			break;
		}
		case "heart": {
			// 收藏喜欢：草莓红胖圆润爱心 + 纯白高光弧
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.06);
			cx.fillStyle = "#FF4D6D";
			cx.fill(paths.heartShape);
			cx.save();
			cx.clip(paths.heartShape);
			cx.fillStyle = "#E11D48";
			cx.fillRect(0, -28, 30, 58);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(-11.5, -6.5, 7, Math.PI * 1.08, Math.PI * 1.48);
			cx.stroke();
			cx.restore();
			break;
		}
		case "star": {
			// 精选置顶：暖金饱满圆润五角星 + 纯白中心圆点
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.06);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.starShape);
			cx.save();
			cx.clip(paths.starShape);
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -32, 32, 64);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, 1.5, 5.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "pin": {
			// 位置标记：珊瑚红胖圆润定位针 + 纯白大圆孔
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.05);
			cx.fillStyle = "#FF5B5B";
			cx.fill(paths.pinBody);
			cx.save();
			cx.clip(paths.pinBody);
			cx.fillStyle = "#E53E3E";
			cx.fillRect(0, -30, 26, 62);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, -6.5, 9.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "compass": {
			// 探索发现：松石绿胖圆指南针 + 暖金/纯白双色指针
			cx.save();
			cx.translate(38, 38);
			cx.rotate(-0.05);
			cx.fillStyle = "#20C5B2";
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(0, 0, 27.5, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#12AD9B";
			cx.fillRect(0, -30, 30, 60);
			cx.restore();
			cx.rotate(0.65);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.compassNorth);
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.compassSouth);
			cx.fillStyle = "#12AD9B";
			cx.beginPath();
			cx.arc(0, 0, 3.2, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "wallet": {
			// 账单钱包：翠绿胖圆润钱包 + 纯白搭扣带 + 暖金圆纽扣
			cx.save();
			cx.translate(38, 39);
			cx.rotate(-0.05);
			cx.fillStyle = "#1FA876";
			cx.fill(paths.walletFlap);
			cx.fillStyle = "#34C992";
			cx.fill(paths.walletBody);
			cx.save();
			cx.clip(paths.walletBody);
			cx.fillStyle = "#25B680";
			cx.fillRect(0, -18, 30, 44);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.fill(paths.walletClasp);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(13.5, 4, 4.4, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "bag": {
			// 购物清单：暖橘胖圆润购物袋 + 纯白微笑弧线提扣
			cx.save();
			cx.translate(38, 40);
			cx.rotate(0.05);
			cx.strokeStyle = "#EA580C";
			cx.lineWidth = 7.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -13, 11.5, Math.PI, 0);
			cx.stroke();
			cx.fillStyle = "#FB923C";
			cx.fill(paths.bagBody);
			cx.save();
			cx.clip(paths.bagBody);
			cx.fillStyle = "#EA580C";
			cx.fillRect(0, -15, 30, 42);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -1.5, 10.5, 0.14 * Math.PI, 0.86 * Math.PI);
			cx.stroke();
			cx.restore();
			break;
		}
		case "gift": {
			// 权益礼遇：糖果粉胖礼物盒 + 暖金丝带与双耳蝴蝶结
			cx.save();
			cx.translate(38, 41);
			cx.rotate(-0.05);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(-9, -21, 7.2, 0, Math.PI * 2);
			cx.arc(9, -21, 7.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(-9, -21, 2.8, 0, Math.PI * 2);
			cx.arc(9, -21, 2.8, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#F571B6";
			cx.fill(paths.giftBase);
			cx.save();
			cx.clip(paths.giftBase);
			cx.fillStyle = "#E04F9A";
			cx.fillRect(0, -8, 26, 36);
			cx.restore();
			cx.fillStyle = "#FF85C4";
			cx.fill(paths.giftLid);
			cx.save();
			cx.clip(paths.giftLid);
			cx.fillStyle = "#F571B6";
			cx.fillRect(0, -19, 30, 19);
			cx.restore();
			cx.fillStyle = "#FFB423";
			cx.fill(paths.giftRibbonV);
			cx.restore();
			break;
		}
		case "bulb": {
			// 灵感创意：暖金胖圆润灯泡 + 钢蓝灯座 + 纯白高光弧
			cx.save();
			cx.translate(38, 37);
			cx.rotate(0.05);
			cx.fillStyle = "#475569";
			cx.beginPath();
			cx.arc(0, 26.5, 5.2, 0, Math.PI);
			cx.fill();
			cx.fillStyle = "#64748B";
			cx.fill(paths.bulbBase);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.bulbGlass);
			cx.save();
			cx.clip(paths.bulbGlass);
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -30, 26, 50);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 5.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, -6, 11.5, Math.PI * 1.06, Math.PI * 1.46);
			cx.stroke();
			cx.restore();
			break;
		}
		case "rocket": {
			// 发布启动：珊瑚橙胖圆润火箭 + 靛蓝尾翼 + 纯白舷窗 + 暖金尾焰
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.72);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 22, 7.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#FDE047";
			cx.beginPath();
			cx.arc(0, 24.5, 4.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#6366F1";
			cx.fill(paths.rocketFinLeft);
			cx.fillStyle = "#4F46E5";
			cx.fill(paths.rocketFinRight);
			cx.fillStyle = "#FF6B4A";
			cx.fill(paths.rocketBody);
			cx.save();
			cx.clip(paths.rocketBody);
			cx.fillStyle = "#E84343";
			cx.fillRect(0, -30, 18, 52);
			cx.restore();
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(0, -4, 7.2, 0, Math.PI * 2);
			cx.fill();
			cx.fillStyle = "#38BDF8";
			cx.beginPath();
			cx.arc(0, -4, 3.8, 0, Math.PI * 2);
			cx.fill();
			cx.restore();
			break;
		}
		case "weather-sun": {
			// 晴天太阳：暖金胖圆润双色日轮 + 8 瓣错落圆胶囊光芒 + 纯白高光弧
			cx.save();
			cx.translate(38, 38);
			cx.rotate(0.06);
			for (let k = 0; k < 8; k++) {
				cx.save();
				cx.rotate((k * Math.PI) / 4);
				const main = k % 2 === 0;
				cx.fillStyle = main ? "#FFB423" : "#F59E0B";
				cx.fill(main ? paths.wxSunRayMain : paths.wxSunRaySub);
				cx.restore();
			}
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(0, 0, 17.4, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(0, 0, 17.4, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -19, 21, 38);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.8;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(0, 0, 10.8, Math.PI * 1.08, Math.PI * 1.46);
			cx.stroke();
			cx.restore();
			break;
		}
		case "weather-cloud": {
			// 多云云朵：右上探出暖金双色太阳 + 前景天蓝双色胖云朵 + 纯白高光弧
			cx.save();
			cx.translate(38, 40);
			cx.rotate(-0.04);
			cx.fillStyle = "#FFB423";
			cx.beginPath();
			cx.arc(13.5, -13.5, 13.5, 0, Math.PI * 2);
			cx.fill();
			cx.save();
			cx.beginPath();
			cx.arc(13.5, -13.5, 13.5, 0, Math.PI * 2);
			cx.clip();
			cx.fillStyle = "#F59E0B";
			cx.fillRect(13.5, -28, 16, 30);
			cx.restore();
			cx.fillStyle = "#38BDF8";
			cx.fill(paths.wxCloud);
			cx.save();
			cx.clip(paths.wxCloud);
			cx.fillStyle = "#0EA5E9";
			cx.fillRect(0, -20, 30, 46);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.4;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(-2, 0.5, 9.6, Math.PI * 1.1, Math.PI * 1.48);
			cx.stroke();
			cx.restore();
			break;
		}
		case "weather-rain": {
			// 雨天云雨：钴蓝双色胖雨云 + 纯白高光弧 + 三颗错落天蓝软糖雨滴
			cx.save();
			cx.translate(38, 33);
			cx.rotate(-0.04);
			cx.fillStyle = "#3B82F6";
			cx.fill(paths.wxRainCloud);
			cx.save();
			cx.clip(paths.wxRainCloud);
			cx.fillStyle = "#2563EB";
			cx.fillRect(0, -28, 30, 44);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(-1.5, -8.5, 9.2, Math.PI * 1.1, Math.PI * 1.48);
			cx.stroke();
			const drops: Array<[number, number, string]> = [
				[-13, 22, "#38BDF8"],
				[0, 26, "#38BDF8"],
				[13, 22, "#0EA5E9"],
			];
			for (const [dx, dy, color] of drops) {
				cx.save();
				cx.translate(dx, dy);
				cx.rotate(0.18);
				cx.fillStyle = color;
				cx.fill(paths.wxRainDrop);
				cx.restore();
			}
			cx.restore();
			break;
		}
		case "weather-storm": {
			// 雷阵雨：钢蓝双色胖雷云 + 纯白高光弧 + 粗胖暖金双色闪电
			cx.save();
			cx.translate(38, 33);
			cx.rotate(-0.04);
			cx.fillStyle = "#8496AD";
			cx.fill(paths.wxRainCloud);
			cx.save();
			cx.clip(paths.wxRainCloud);
			cx.fillStyle = "#64768E";
			cx.fillRect(0, -28, 30, 44);
			cx.restore();
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.2;
			cx.lineCap = "round";
			cx.beginPath();
			cx.arc(-1.5, -8.5, 9.2, Math.PI * 1.1, Math.PI * 1.48);
			cx.stroke();
			cx.save();
			cx.translate(0.5, 19.5);
			cx.scale(0.6, 0.6);
			cx.fillStyle = "#FFB423";
			cx.fill(paths.boltShape);
			cx.save();
			cx.clip(paths.boltShape);
			cx.fillStyle = "#F59E0B";
			cx.fillRect(0, -30, 26, 60);
			cx.restore();
			cx.restore();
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

// ProgBot —— 程序化 bot 头像引擎：没有素材、没有动画库，每一帧都是算出来的。
//
// 复刻自解析文章「一个不用任何动画库的角色动画引擎」描述的机制（2026-11-08）。
// 原引擎是 SVG + DOM diff；NSH 没有 SVG/DOM，全部落 `<Canvas>` 逐帧重绘。
// 忠实于机制、不冒充数据：clip 的关键帧数值是按文章描述的手法**手拟的同类
// 数据**（原文用的提取数据 grok-recipes.json 并不公开），缓动超界、洗牌、
// 三颗装饰弹簧的参数按文章给出的 ω/ζ 原值。
//
//  1. 身体 = 一个圆，不做形状 morph：只有 squash / zoom / poke 三种整体形变。
//  2. 眼睛不是贴在身上的形状，是「挖出来的洞」：眼廓子路径并进圆的 path，
//     `fill(path, "evenodd")` 一次成型——洞里透出的是卡面背景。眼廓点在球面
//     切平面上采样 → 随头部姿态旋转（pitch/yaw 两级旋转）→ 正交投影回屏幕；
//     转到 z≤0 的点沿轮廓圆贴平（地平线弧），整只眼转到背面（z < 阈值）就
//     消失。靠近边缘的眼被球面几何自然压窄——深度系数是投影的产物，不是手调。
//     表情全部由眼廓参数给出（宽/高/圆度/倾角/眼睑/闭合弧/心形/叉形/视线
//     偏置），换表情时旧眼闭合、新眼再睁开，任意两种眼神之间都能平滑过场。
//  3. 编排 = 手工关键帧 clip：y / rot / squash / zoom / lids 五条轨道，相邻
//     关键帧各带一条独立三次贝塞尔缓动（牛顿迭代解 x(t) 再取 y；y 允许超出
//     [0,1]——起点下潜、终点过冲的「肉感」正来自超界）。idle 池种子化洗牌 +
//     随机相位起播，待机不重复。状态切换走 0.35s 的 bridge（有死线的时刻表，
//     结束那一帧起播新 clip——这正是编排用贝塞尔不用弹簧的原因）。
//  4. 弹簧 = 手写半隐式欧拉、120Hz 固定子步，只调 ω/ζ 两参数。三颗装饰弹簧
//     各回答一个问题：amount（ω=14，装饰在不在）、swap（ω=11，装饰换人了没，
//     静止值是 1）、spin（ω=14，进场掷硬币 ±π 累加、退出同向再补 π = 整圈
//     不留残角）；外加视线 yaw/pitch 与 poke 回弹。
//  5. 眨眼不是独立调度器：clip 内嵌的 blink 事件展开成 lids 关键帧
//     （0.09s 闭合、0.06s 保持、0.12s 睁开），命令式 blink() 走同一三角曲线，
//     lids 取 min 不叠加。blink 时眼睑把眼睛纵向压成细 stadium，不是捏没。
//  6. 帧循环复用 OneTimeCode 口径：frame 信号 + performance.now() 算 dt；
//     reduceMotion() 时只画一帧静态姿态，不起循环。

import {
	Canvas,
	Path2D,
	Text,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type ViewRef,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";

/* ══ 小工具 ══════════════════════════════════════════════════════════════ */

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 三次贝塞尔缓动（与 CSS cubic-bezier 同算法）：牛顿迭代解 x(t)，再取 y。 */
const easeMemo = new Map<string, (x: number) => number>();
const easeOf = (b: readonly number[]) => {
	const key = b.join(",");
	let fn = easeMemo.get(key);
	if (!fn) {
		const [x1, y1, x2, y2] = b;
		const cx = 3 * x1,
			bx = 3 * (x2 - x1) - cx,
			ax = 1 - cx - bx;
		const cy = 3 * y1,
			by = 3 * (y2 - y1) - cy,
			ay = 1 - cy - by;
		const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
		const sy = (t: number) => ((ay * t + by) * t + cy) * t;
		const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
		fn = (x: number) => {
			let t = x < 0 ? 0 : x > 1 ? 1 : x;
			for (let i = 0; i < 8; i++) {
				const e = sx(t) - x;
				if (Math.abs(e) < 1e-5) break;
				const d = dx(t);
				if (Math.abs(d) < 1e-6) break;
				t -= e / d;
			}
			return sy(t < 0 ? 0 : t > 1 ? 1 : t);
		};
		easeMemo.set(key, fn);
	}
	return fn;
};

/** 半隐式欧拉弹簧，120Hz 固定子步。返回是否已静止。 */
type Spring = { x: number; v: number; target: number; w: number; z: number };
const spring = (x: number, w: number, z: number): Spring => ({ x, v: 0, target: x, w, z });
const stepSpring = (s: Spring, dt: number) => {
	let t = dt;
	while (t > 0) {
		const h = Math.min(1 / 120, t);
		s.v += (-2 * s.z * s.w * s.v - s.w * s.w * (s.x - s.target)) * h;
		s.x += s.v * h;
		t -= h;
	}
	if (Math.abs(s.x - s.target) < 1e-3 && Math.abs(s.v) < 1e-3) {
		s.x = s.target;
		s.v = 0;
		return true;
	}
	return false;
};

/* ══ 表情注册表：全部表情都是眼廓参数的组合 ═════════════════════════════ */

type Pt = [number, number];

/** 单只眼的切平面参数。w/h 单位是 R；tilt 为切平面内旋转，dx/dy 为平移。 */
type EyeStyle = {
	kind: "lens" | "arc" | "heart" | "cross";
	w: number;
	h: number;
	round?: number;
	thick?: number;
	tilt?: number;
	dx?: number;
	dy?: number;
	lid?: number;
};

const EXPR_LIST = [
	["calm", "平静"],
	["happy", "开心"],
	["surprised", "惊讶"],
	["thinking", "思考"],
	["suspicious", "狐疑"],
	["angry", "生气"],
	["sleepy", "困倦"],
	["wink", "俏皮"],
	["loved", "心动"],
	["dizzy", "发晕"],
	["smug", "竖眼"],
] as const;
type ExprName = (typeof EXPR_LIST)[number][0];

/** side=1 是右眼。倾角取 ±，保证左右镜像：正值 = 内眼角下压。 */
const EXPRESSIONS: Record<ExprName, (side: 1 | -1) => EyeStyle> = {
	calm: () => ({ kind: "lens", w: 0.155, h: 0.1, round: 0.65 }),
	happy: () => ({ kind: "arc", w: 0.135, h: 0.062, thick: 0.04 }),
	surprised: () => ({ kind: "lens", w: 0.115, h: 0.132, round: 1, dy: 0.012 }),
	thinking: (s) => ({ kind: "lens", w: 0.145, h: 0.08, round: 0.6, lid: 0.55, dx: -s * 0.008, dy: 0.018 }),
	suspicious: (s) => ({ kind: "lens", w: 0.14, h: 0.075, round: 0.55, tilt: -s * 0.1, lid: 0.45, dx: -0.012 }),
	angry: (s) => ({ kind: "lens", w: 0.145, h: 0.072, round: 0.5, tilt: s * 0.3, dy: 0.008 }),
	sleepy: (s) => ({ kind: "lens", w: 0.15, h: 0.095, round: 0.6, tilt: -s * 0.07, lid: 0.2, dy: -0.012 }),
	wink: (s) =>
		s > 0 ? { kind: "arc", w: 0.13, h: 0.05, thick: 0.038 } : { kind: "lens", w: 0.155, h: 0.1, round: 0.65 },
	loved: () => ({ kind: "heart", w: 0.125, h: 0.115 }),
	dizzy: () => ({ kind: "cross", w: 0.115, h: 0.115, thick: 0.042 }),
	smug: (s) => ({ kind: "lens", w: 0.062, h: 0.155, round: 0.85, tilt: -s * 0.22 }),
};

/* 心形眼：经典心形参数曲线归一成单位心（尖朝下），再按 w/h 缩放。 */
const HEART_PTS = (() => {
	const raw: Pt[] = [];
	const M = 48;
	for (let i = 0; i < M; i++) {
		const t = (i / M) * TAU;
		raw.push([
			16 * Math.pow(Math.sin(t), 3),
			13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t),
		]);
	}
	let minX = Infinity,
		maxX = -Infinity,
		minY = Infinity,
		maxY = -Infinity;
	for (const [x, y] of raw) {
		minX = Math.min(minX, x);
		maxX = Math.max(maxX, x);
		minY = Math.min(minY, y);
		maxY = Math.max(maxY, y);
	}
	const mx = (minX + maxX) / 2,
		my = (minY + maxY) / 2;
	const s = 1 / Math.max((maxX - minX) / 2, (maxY - minY) / 2);
	return raw.map(([x, y]) => [(x - mx) * s, (y - my) * s] as Pt);
})();

/** 叉形眼：把 12 点的十字轮廓转 45°。 */
const crossOutline = (arm: number, thick: number) => {
	const c = Math.SQRT1_2;
	return (
		[
			[thick, arm],
			[thick, thick],
			[arm, thick],
			[arm, -thick],
			[thick, -thick],
			[thick, -arm],
			[-thick, -arm],
			[-thick, -thick],
			[-arm, -thick],
			[-arm, thick],
			[-thick, thick],
			[-thick, arm],
		] as Pt[]
	).map(([x, y]) => [(x - y) * c, (x + y) * c] as Pt);
};

const EYE_PTS = 22;

/** 圆润透镜（squircle，round=1 退化成椭圆）；lids 把它纵向压成细 stadium。 */
const lensOutline = (halfW: number, halfH: number, round: number, lids: number) => {
	const h = halfH * (0.14 + 0.86 * lids); // 闭合 ≠ 捏没
	return Array.from({ length: EYE_PTS }, (_, j) => {
		const a = (j / EYE_PTS) * TAU;
		const cu = Math.cos(a),
			si = Math.sin(a);
		const sgn = (v: number) => (v < 0 ? -1 : 1);
		return [
			halfW * sgn(cu) * Math.pow(Math.abs(cu), round),
			h * sgn(si) * Math.pow(Math.abs(si), round),
		] as Pt;
	});
};

/** 闭合眼：沿抛物线上缘跑一条中间厚、两端收尖的带子。 */
const arcOutline = (halfW: number, amp: number, thick: number) => {
	const M = 14;
	const top: Pt[] = [];
	const bot: Pt[] = [];
	for (let j = 0; j <= M; j++) {
		const u = -1 + (2 * j) / M;
		const x = u * halfW;
		const y = amp * (1 - u * u);
		const t = (thick * Math.sqrt(Math.max(0, 1 - u * u))) / 2;
		top.push([x, y + t]);
		bot.push([x, y - t]);
	}
	return [...top, ...bot.reverse()];
};

/** 表情 → 切平面眼廓点（单位 R）。倾角先转形状，再平移到表情给的位置。 */
const eyePoints = (eye: (side: 1 | -1) => EyeStyle, side: 1 | -1, R: number, lids: number) => {
	const s = eye(side);
	const l = clamp01(lids * (s.lid ?? 1));
	const v = 0.14 + 0.86 * l; // 闭合时纵向压扁（心形 / 叉形也适用）
	const w = s.w * R;
	const h = s.h * R;
	const raw =
		s.kind === "arc"
			? arcOutline(w, h, (s.thick ?? 0.035) * R * l)
			: s.kind === "heart"
				? HEART_PTS.map(([x, y]) => [x * w, y * h * v] as Pt)
				: s.kind === "cross"
					? crossOutline(w, (s.thick ?? 0.04) * R).map(([x, y]) => [x, y * v] as Pt)
					: lensOutline(w, h, s.round ?? 0.65, l);
	const tilt = s.tilt ?? 0;
	const ct = Math.cos(tilt),
		st = Math.sin(tilt);
	const dx = (s.dx ?? 0) * R;
	const dy = (s.dy ?? 0) * R;
	return raw.map(([x, y]) => [x * ct - y * st + dx, x * st + y * ct + dy] as Pt);
};

/* ══ 关键帧 clip：五条轨道，段间独立贝塞尔 ═══════════════════════════════ */

type KF = [number, number, readonly number[]]; // [t(0..1), value, bezier]
type Clip = { dur: number; y?: KF[]; rot?: KF[]; squash?: KF[]; zoom?: KF[]; lids?: KF[]; blinks?: number[] };

const E_IO: readonly number[] = [0.42, 0, 0.58, 1];
const E_MEAT: readonly number[] = [0.87, -0.08, 0.3, 1.02]; // y 超界：下潜 + 过冲

const CLIP_POOLS: Record<string, Clip[]> = {
	idle: [
		{
			dur: 3.4,
			y: [
				[0, 0, E_IO],
				[0.45, -7, E_IO],
				[1, 0, E_IO],
			],
			rot: [
				[0, 0, E_IO],
				[0.5, 2.5, E_IO],
				[1, 0, E_IO],
			],
			zoom: [
				[0, 1, E_IO],
				[1, 1, E_IO],
			],
			blinks: [0.42],
		},
		{
			dur: 2.8,
			y: [
				[0, 0, E_IO],
				[0.3, -4, E_IO],
				[0.7, -2, E_IO],
				[1, 0, E_IO],
			],
			rot: [
				[0, 0, E_IO],
				[0.35, -3.5, E_IO],
				[0.8, 1.5, E_IO],
				[1, 0, E_IO],
			],
			squash: [
				[0, 0, E_IO],
				[0.5, 0.06, E_MEAT],
				[1, 0, E_IO],
			],
			zoom: [
				[0, 1, E_IO],
				[0.5, 0.965, E_MEAT],
				[1, 1, E_IO],
			],
			blinks: [0.18],
		},
		{
			dur: 4.4,
			y: [
				[0, 0, E_IO],
				[0.55, -5, E_IO],
				[1, 0, E_IO],
			],
			rot: [
				[0, 0, E_IO],
				[0.3, 4, E_IO],
				[0.72, 3.4, E_IO],
				[1, 0, E_IO],
			],
			zoom: [
				[0, 1, E_IO],
				[1, 1, E_IO],
			],
			blinks: [0.47, 0.54], // 一组双眨
		},
	],
	listen: [
		{
			dur: 2.2,
			y: [
				[0, 0, E_IO],
				[0.5, -3, E_IO],
				[1, 0, E_IO],
			],
			rot: [
				[0, 0, E_IO],
				[0.5, 1.5, E_IO],
				[1, 0, E_IO],
			],
			zoom: [
				[0, 1, E_IO],
				[0.4, 1.045, E_IO],
				[1, 1.02, E_IO],
			],
			blinks: [0.6],
		},
	],
};

const trackAt = (track: KF[] | undefined, u: number, fallback: number) => {
	if (!track || track.length === 0) return fallback;
	if (u <= track[0]![0]) return track[0]![1];
	const last = track[track.length - 1]!;
	if (u >= last[0]) return last[1];
	for (let i = 0; i < track.length - 1; i++) {
		const a = track[i]!;
		const b = track[i + 1]!;
		if (u >= a[0] && u <= b[0]) {
			const span = b[0] - a[0] || 1;
			return lerp(a[1], b[1], easeOf(a[2])((u - a[0]) / span));
		}
	}
	return fallback;
};

/** 种子化 PRNG（mulberry32）：洗牌与相位都从它出，「随机的外表」可复现。 */
const mulberry32 = (seed: number) => () => {
	seed |= 0;
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* ══ 3D：眼在球面上 ══════════════════════════════════════════════════════ */

type V3 = [number, number, number];
const rotZY = (v: V3, yaw: number, pitch: number): V3 => {
	// 先 pitch（绕 X），再 yaw（绕 Y）——y-up、z 朝观者
	const [x, y, z] = v;
	const cp = Math.cos(pitch),
		sp = Math.sin(pitch);
	const y1 = y * cp - z * sp;
	const z1 = y * sp + z * cp;
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw);
	return [x * cy + z1 * sy, y1, -x * sy + z1 * cy];
};
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0],
];
const norm3 = (v: V3): V3 => {
	const l = Math.hypot(v[0], v[1], v[2]) || 1;
	return [v[0] / l, v[1] / l, v[2] / l];
};

/** 眼睛基向量：两眼经度 ±az、纬度 0，切平面基一次算好。 */
const AZ = 0.34;
const eyeBase = (side: 1 | -1) => {
	const e0 = norm3([Math.sin(AZ * side), 0.04, Math.cos(AZ * side)]);
	const tx = norm3(cross([0, 1, 0], e0));
	const ty = norm3(cross(e0, tx));
	return { side, e0, tx, ty };
};
const EYES = ([1, -1] as const).map(eyeBase);

/* ══ 状态表：功能状态 = 身体让位 + 程序化装饰 ════════════════════════════ */

const STATE_LIST = [
	["idle", "待机"],
	["listening", "聆听"],
	["thinking", "思考"],
	["waiting", "等待"],
	["alerting", "提醒"],
	["finished", "完成"],
] as const;
type StateName = (typeof STATE_LIST)[number][0];
const DECO_OF: Record<StateName, string | null> = {
	idle: null,
	listening: null,
	thinking: "dots",
	waiting: "arc",
	alerting: "mark",
	finished: "check",
};

/* ══ 组件 ════════════════════════════════════════════════════════════════ */

export function ProgBot(props: { size?: number; controls?: boolean } = {}) {
	const size = props.size ?? 320;
	const still = reduceMotion();

	/* 引擎状态（组件体只跑一次，全部收进普通对象）。 */
	const S = {
		/* 表情：旧 → 新，换表情时先闭眼再睁眼（260ms）。 */
		expr: "calm" as ExprName,
		exprPrev: "calm" as ExprName,
		exprAt: 0,
		/* 装饰三弹簧（原值：amount ω=14、swap ω=11、spin ω=14）。 */
		amount: spring(0, 14, 1),
		swap: spring(1, 11, 1),
		spin: spring(0, 14, 1),
		spinDir: 1,
		decoKind: null as string | null,
		decoPrev: null as string | null,
		/* 视线：yaw/pitch 弹簧。 */
		yaw: spring(0, 10, 0.9),
		pitch: spring(0, 10, 0.9),
		/* poke 回弹（欠阻尼给肉感）。 */
		poke: spring(1, 12, 0.55),
		/* clip 播放头。 */
		pool: "idle" as string,
		clipIdx: 0,
		phase: 0,
		startMs: 0,
		bridge: null as { snap: { y: number; rot: number; squash: number; zoom: number }; t0: number } | null,
		bridgePending: false,
		blinkAt: -1,
	};

	/* —— clip 调度：洗牌换条、随机相位起播 —— */
	const rand = mulberry32(7);
	const pickClip = (pool: string, avoid = S.clipIdx) => {
		const clips = CLIP_POOLS[pool]!;
		let i = Math.floor(rand() * clips.length);
		if (clips.length > 1 && i === avoid) i = (i + 1) % clips.length;
		return i;
	};
	const playPool = (pool: string, nowMs: number) => {
		S.pool = pool;
		S.clipIdx = pickClip(pool);
		S.phase = rand();
		S.startMs = nowMs;
	};
	playPool("idle", 0);

	/* —— 状态机 —— */
	const poolFor = (s: StateName) => (s === "listening" ? "listen" : "idle");
	const state = signal<StateName>("idle");
	effect(() => {
		const s = state();
		const kind = DECO_OF[s];
		if (kind === S.decoKind) return;
		S.decoPrev = S.decoKind;
		S.decoKind = kind;
		if (kind) {
			S.spinDir = rand() < 0.5 ? -1 : 1; // 掷硬币选 ±π，累加到目标
			S.spin.target += S.spinDir * Math.PI;
			S.swap.x = 0; // 换人归零重弹（静止值是 1，不是 0）
			S.swap.v = 0;
		} else if (S.decoPrev) {
			S.spin.target += S.spinDir * Math.PI; // 退出同方向再补 π = 一整圈
		}
		S.amount.target = kind ? 1 : 0;
		S.bridgePending = true; // 切换即排 bridge：把当前姿态有死线地接进新一段
		if (poolFor(s) !== S.pool) playPool(poolFor(s), performance.now());
	});

	/* —— 命令式交互 —— */
	const blink = () => {
		S.blinkAt = performance.now();
		wake();
	};
	const poke = () => {
		S.poke.x = 0.86;
		S.poke.v = -2.4;
		blink();
	};

	/* —— 帧循环（OneTimeCode 口径：frame 信号 + performance.now()） —— */
	const frame = signal(0);
	let raf = 0;
	let lastMs = 0;
	const tick = () => {
		const nowMs = performance.now();
		const dt = lastMs ? Math.min(0.05, (nowMs - lastMs) / 1000) : 1 / 60;
		lastMs = nowMs;
		for (const s of [S.amount, S.swap, S.spin, S.yaw, S.pitch, S.poke]) stepSpring(s, dt);
		frame.set(nowMs);
		raf = requestAnimationFrame(tick); // idle clip 永远在播：连续循环就是设计
	};
	const wake = () => {
		if (still || raf) return;
		lastMs = 0;
		raf = requestAnimationFrame(tick);
	};
	effect(() => {
		if (still) frame.set(1); // 静态姿态画一帧
		else wake();
		return () => {
			cancelAnimationFrame(raf);
			raf = 0;
		};
	});

	/* —— 表情切换：记下起播时刻，draw 里闭眼 → 换形 → 睁眼；静态模式直接重绘 —— */
	const expr = signal<ExprName>("calm");
	effect(() => {
		const next = expr();
		if (next === S.expr) return;
		S.exprPrev = S.expr;
		S.expr = next;
		S.exprAt = performance.now();
		if (still) frame.set(performance.now());
	});

	/* —— 指针 → 视线目标（NSH 没有 hover-move：跟手靠 onMouseMove） —— */
	const root = signal<ViewRef | null>(null);
	const onMove = async (pageX: number, pageY: number) => {
		const b = await root()?.measure();
		if (!b) return;
		const nx = clamp01((pageX - b.pagePosition.x) / b.bounds.size.width) * 2 - 1;
		const ny = clamp01((pageY - b.pagePosition.y) / b.bounds.size.height) * 2 - 1;
		S.yaw.target = nx * 0.55;
		S.pitch.target = ny * 0.42;
	};
	const restGaze = () => {
		S.yaw.target = 0;
		S.pitch.target = 0;
	};

	/* —— 每帧几何（读 frame()，Canvas draw 里现调） —— */
	const pose = () => {
		const nowMs = frame();
		// 当前 clip 的局部时间（随机相位起播）
		const clip = CLIP_POOLS[S.pool]![S.clipIdx]!;
		const elapsed = (nowMs - S.startMs) / 1000 + S.phase * clip.dur;
		const u = (elapsed % clip.dur) / clip.dur;
		const live = {
			y: trackAt(clip.y, u, 0),
			rot: trackAt(clip.rot, u, 0),
			squash: trackAt(clip.squash, u, 0),
			zoom: trackAt(clip.zoom, u, 1),
			lids: trackAt(clip.lids, u, 1),
		};
		// bridge 快照：状态切换后第一帧，把当时的姿态定进 0.35s 的合拢段
		if (S.bridgePending) {
			S.bridgePending = false;
			S.bridge = {
				snap: { y: live.y, rot: live.rot, squash: live.squash, zoom: live.zoom },
				t0: nowMs,
			};
		}
		// 内嵌眨眼事件：越过发生点就触发同一三角曲线
		const loops = Math.floor(elapsed / clip.dur);
		if (!still && clip.blinks) {
			for (const b of clip.blinks) {
				const at = S.startMs + (loops + b - S.phase) * clip.dur * 1000;
				if (at > S.blinkAt && at <= nowMs) S.blinkAt = at;
			}
		}
		// bridge：0.35s 有死线的合拢段，把切换瞬间的姿态平滑接进新 clip
		let pose = live;
		if (S.bridge) {
			const bt = (nowMs - S.bridge.t0) / 350;
			if (bt >= 1) S.bridge = null;
			else {
				const e = easeOf(E_IO)(clamp01(bt));
				pose = {
					y: lerp(S.bridge.snap.y, live.y, e),
					rot: lerp(S.bridge.snap.rot, live.rot, e),
					squash: lerp(S.bridge.snap.squash, live.squash, e),
					zoom: lerp(S.bridge.snap.zoom, live.zoom, e),
					lids: live.lids,
				};
			}
		}
		// 命令式 / 内嵌眨眼：0.09 闭、0.06 保持、0.12 睁
		let blinkLids = 1;
		const bd = (nowMs - S.blinkAt) / 1000;
		if (bd >= 0 && bd < 0.27) {
			blinkLids = bd < 0.09 ? 1 - bd / 0.09 : bd < 0.15 ? 0 : (bd - 0.15) / 0.12;
		}
		return { ...pose, lids: Math.min(pose.lids, blinkLids), nowMs, u, elapsed };
	};

	/* —— 画一帧 —— */
	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		const p = pose();
		const W = box.width,
			H = box.height;
		const cxp = W / 2;
		const cyp = H / 2 + 10;
		const R = Math.min(W, H) * 0.3;
		const ink = color.foreground;

		cx.clearRect(0, 0, W, H);

		/* 功能状态：身体缩小让位 + poke 回弹 + zoom 轨道 */
		const give = 1 - 0.22 * clamp01(S.amount.x);
		const scale = give * p.zoom * S.poke.x;
		const squash = p.squash;
		const sx = scale * (1 + squash * 0.6);
		const sy = scale * (1 - squash);
		const rot = (p.rot * Math.PI) / 180 + S.yaw.x * 0.12; // 身体随视线轻微带动
		const oy = p.y + S.pitch.x * 6;

		/* 表情切场：旧眼闭到一半，新眼再睁开；任意两种眼神之间都能过 */
		const et = still ? 1 : clamp01((p.nowMs - S.exprAt) / 260);
		let look = EXPRESSIONS[S.expr]!;
		let exprLid = 1;
		if (et < 1) {
			const e = easeOf(E_IO)(et);
			if (e < 0.5) {
				look = EXPRESSIONS[S.exprPrev]!;
				exprLid = 1 - e * 2;
			} else exprLid = e * 2 - 1;
		}
		/* 功能状态入场时眼睛「退场」（压闭） */
		const eyeVis = 1 - clamp01(S.amount.x) * 0.96;
		const lids = p.lids * eyeVis * exprLid;

		/* 身体：一个圆 + 眼洞，evenodd 一次成型 */
		const path = new Path2D();
		for (let k = 0; k <= 64; k++) {
			const th = (k / 64) * TAU;
			const x = Math.cos(th) * R,
				y = Math.sin(th) * R;
			if (k === 0) path.moveTo(x, y);
			else path.lineTo(x, y);
		}
		path.closePath();

		/* 眼睛：球面投影 + 地平线裁剪 */
		const yaw = S.yaw.x,
			pitch = S.pitch.x;
		for (const base of EYES) {
			const c3 = rotZY(base.e0, yaw, pitch);
			if (c3[2] < 0.1) continue; // 转到背面：沿地平线消失
			const pts = eyePoints(look, base.side, R, lids);
			let started = false;
			for (const [lx, ly] of pts) {
				// 切平面 → 单位球 → 头部旋转 → 正交投影
				const d = norm3([
					base.e0[0] + base.tx[0] * lx + base.ty[0] * ly,
					base.e0[1] + base.tx[1] * lx + base.ty[1] * ly,
					base.e0[2] + base.tx[2] * lx + base.ty[2] * ly,
				]);
				const q = rotZY(d, yaw, pitch);
				let px = q[0],
					py = q[1];
				if (q[2] <= 0.015) {
					// 越过地平线的点贴回轮廓圆
					const n = Math.hypot(px, py) || 1;
					px /= n;
					py /= n;
				}
				const X = px * R,
					Y = -py * R;
				if (!started) {
					path.moveTo(X, Y);
					started = true;
				} else path.lineTo(X, Y);
			}
			path.closePath();
		}
		cx.save();
		cx.translate(cxp, cyp + oy);
		cx.rotate(rot);
		cx.scale(sx, sy);
		cx.fillStyle = ink;
		cx.fill(path, "evenodd");
		cx.restore();

		/* 装饰图元：spin 转身 + swap 交叉淡化（旧 ×(1−swap)，新 ×swap） */
		const amt = clamp01(S.amount.x);
		if (amt > 0.01) {
			const drawDeco = (kind: string, k: number) => {
				cx.save();
				cx.translate(cxp, cyp + oy);
				cx.rotate(S.spin.x * k);
				cx.scale(k, k);
				cx.globalAlpha = k;
				cx.fillStyle = ink;
				cx.strokeStyle = ink;
				cx.lineCap = "round";
				if (kind === "dots") {
					// 思考：三颗点错相位上跳
					for (let i = 0; i < 3; i++) {
						const ph = ((p.nowMs / 1000) * 1.6 + i * 0.22) % 1;
						const dy = -Math.abs(Math.sin(ph * Math.PI)) * 9;
						cx.beginPath();
						cx.arc((i - 1) * 17, -dy, 4.6, 0, TAU);
						cx.fill();
					}
				} else if (kind === "arc") {
					// 等待：旋转的开口弧
					cx.lineWidth = 4.6;
					const a0 = (p.nowMs / 1000) * 2.8 * S.spinDir;
					cx.beginPath();
					cx.arc(0, 0, 15, a0, a0 + 1.9);
					cx.stroke();
				} else if (kind === "mark") {
					// 提醒：叹号脉动
					const pulse = 1 + 0.09 * Math.sin((p.nowMs / 1000) * 7);
					cx.save();
					cx.scale(pulse, pulse);
					cx.beginPath();
					cx.moveTo(0, -22);
					cx.lineTo(0, -2);
					cx.lineWidth = 7;
					cx.stroke();
					cx.beginPath();
					cx.arc(0, 12, 3.8, 0, TAU);
					cx.fill();
					cx.restore();
				} else if (kind === "check") {
					// 完成：勾按进度画出来
					const prog = Math.min(1, amt * 1.25);
					const segs: Pt[] = [
						[-13, 1],
						[-3, 11],
						[15, -9],
					];
					const lens = [Math.hypot(10, 10), Math.hypot(18, 20)];
					const total = lens[0]! + lens[1]!;
					let left = prog * total;
					cx.lineWidth = 6;
					cx.beginPath();
					cx.moveTo(segs[0]![0], segs[0]![1]);
					for (let i = 0; i < 2 && left > 0; i++) {
						const b = segs[i + 1]!;
						const l = Math.min(left, lens[i]!);
						const a = segs[i]!;
						const t = l / lens[i]!;
						cx.lineTo(lerp(a[0], b[0], t), lerp(a[1], b[1], t));
						left -= l;
					}
					cx.stroke();
				}
				cx.restore();
			};
			// swap 交叉淡化：中间没有空态
			if (S.decoPrev && S.swap.x < 0.999) drawDeco(S.decoPrev, 1 - clamp01(S.swap.x));
			if (S.decoKind) drawDeco(S.decoKind, amt * clamp01(S.swap.x));
		}
	};

	/* 演示控制行的小药丸钮。 */
	const pill = (label: string, onPress: () => void, active = false) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 6,
				paddingBottom: 6,
				paddingLeft: 12,
				paddingRight: 12,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
			}}
		>
			<Text style={{ fontSize: 12, color: active ? color.primaryForeground : color.secondaryForeground }}>
				{label}
			</Text>
		</View>
	);

	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<View
				ref={(node) => root.set(node)}
				onMouseMove={(e) => void onMove(e.pagePosition.x, e.pagePosition.y)}
				onMouseLeave={restGaze}
				style={{ width: size, height: size * 0.94, alignItems: "center", justifyContent: "center" }}
			>
				<Canvas style={{ width: size, height: size * 0.94 }} draw={draw} />
			</View>
			{props.controls ? (
				<View style={{ gap: 10, width: size }}>
					<View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
						{STATE_LIST.map(([id, label]) => pill(label, () => state.set(id), state() === id))}
						{pill("戳一下", poke, false)}
					</View>
					<View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
						{EXPR_LIST.map(([id, label]) => pill(label, () => expr.set(id), expr() === id))}
					</View>
					<Text style={{ fontSize: 12, color: color.mutedForeground }}>
						动一动鼠标，它会看你；待机 clip 洗牌轮换不重复。身体只有一个圆，眼睛是从圆上挖出来的洞——表情全靠眼廓参数。
					</Text>
				</View>
			) : null}
		</View>
	);
}

/* ══ 演示 ════════════════════════════════════════════════════════════════ */

export function ProgBotDemo() {
	return <ProgBot controls />;
}

// AgentFaceEyes — 助理的“脸”：open-bot-avatar 的两只墨色眼睛，1:1 复刻。
//
// 上游把脸当成纯数值的形态混合：一只眼睛永远是「药丸 pill / 开心弧 arc / 等待细缝
// slit」三种轮廓按 `{ arc, slit }` 权重逐点混合（`oba/eyes.ts` 照抄自上游 eyes.ts），
// 睁眼高度由眨眼与眯眼算出，视线按定义里的眼距与 `gazeRange` 平移。本文件补齐上游其它
// 两处（motion.ts 的六个状态与 happy 心情、render.ts 的 eyeStates / eyeMark），所以
// 同一组状态画出来的眼睛与 open-bot-avatar 完全一致：
//
// - 状态（state）决定眼型与视线：idle / done 平静游移、thinking 向上、working 盯活、
//   waiting 眯成细缝、blocked 不动；happy 心情把药丸换成开心弧。
// - 眨眼 / 眯眼 / 视线都是 0..1 / -1..1 的数，随状态变化连续变化，不做换图。
//
// 拆分动机：这张脸原来画在 `agent-head-3d.tsx` 的 3D 体积管线里（20 套贴纸多边形 +
// 模块级 Path2D 缓存常驻内存）。现在它是独立组件——需要脸的地方（3D 头顶、画廊预览）
// 都只依赖这里的 40 点轮廓，不再常驻任何逐表情几何；`<AgentFaceEyes>` 也能单独当成
// 平面表情组件用，不牵动 3D 引擎。
//
// 来源：open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar)，
// MIT License，Copyright (c) Dominik Scholz。

import {
  Canvas,
  Path2D,
  View,
  effect,
  lifecycle,
  reduceMotion,
  signal,
  type CanvasRenderingContext2D,
} from "nsh";
import {
  eyePath,
  plainLook,
  type EyeLook,
  type EyeSpot,
} from "./oba/eyes";
import type { AvatarEyes } from "./oba/types";
import {
  EYE_H,
  EYE_W,
  GAZE_X,
  GAZE_Y,
  HAPPY_ARC,
  eyeCenters,
  type GazeRange,
} from "./oba/validate";

/** 上游的六个状态：机器人正在做什么。 */
export type AgentFaceState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";

/** 上游的两种心情：状态之上再改眼型。 */
export type AgentFaceMood = "neutral" | "happy";

export const AGENT_FACE_STATES: readonly AgentFaceState[] = [
  "idle",
  "thinking",
  "working",
  "waiting",
  "blocked",
  "done",
];

export const AGENT_FACE_MOODS: readonly AgentFaceMood[] = ["neutral", "happy"];

/** 状态的中文标签（画廊选择器与无障碍名字用）。 */
export const AGENT_FACE_STATE_LABELS: Readonly<Record<AgentFaceState, string>> = {
  idle: "空闲",
  thinking: "思考",
  working: "干活",
  waiting: "等待",
  blocked: "受阻",
  done: "完成",
};

export const AGENT_FACE_MOOD_LABELS: Readonly<Record<AgentFaceMood, string>> = {
  neutral: "平静",
  happy: "开心",
};

/** 上游的墨色（`DEFAULT_EYE_COLOR`）。 */
export const AGENT_FACE_INK = "#151515";

/** 状态切换时眼型混合的时长（上游 `MOOD_MS`），ms。 */
export const FACE_MORPH_MS = 420;

/** 一帧的眼睛参数（上游 Pose 里跟眼睛有关的字段）。 */
export interface AgentFacePose {
  eyes: EyeLook;
  /** 视线，-1..1 每轴。 */
  gazeX: number;
  gazeY: number;
  /** 0 = 睁开，1 = 完全闭上。 */
  blink: number;
  /** 每只眼睛额外的眯眼，0..1。 */
  squintL: number;
  squintR: number;
}

export type AgentEyeMark =
  | { shape: "pill"; x: number; y: number; width: number; height: number; radius: number }
  | { shape: "arc"; d: string; strokeWidth: number }
  | { shape: "path"; d: string };

/** 一只眼睛这一帧画在哪里：脸平面坐标（100×100 视框单位）。 */
export interface AgentEye {
  /** 中性中心与尺寸。 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 视线偏移。 */
  dx: number;
  dy: number;
  /** 眨眼 / 眯眼后的药丸高度，以及随之向下的位移。 */
  open: number;
  shift: number;
  look: EyeLook;
  /** 纯药丸或纯开心弧（照原样画）；其余形态走混合路径。 */
  plain: "pill" | "arc" | null;
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (u: number) => {
  const x = clamp(u, 0, 1);
  return x * x * (3 - 2 * x);
};

/** 上游 `hashString`：由造型 id 得到稳定种子，同一张脸每次的眨眼 / 游移都一样。 */
export function faceSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Stateless hash noise in [0, 1). */
function noise(seed: number, n: number): number {
  let h = (seed ^ Math.imul(n | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 眨眼闭合 0..1：每 ~4.2 s 一次（带随机偏移，偶尔连眨两下）。 */
export function blinkAt(seed: number, t: number): number {
  const SLOT = 4.2;
  const DUR = 0.19;
  const slot = Math.floor(t / SLOT);
  let closure = 0;
  for (const s of [slot - 1, slot]) {
    const start = s * SLOT + 0.5 + noise(seed, s * 2) * 2.9;
    const starts = noise(seed, s * 2 + 1) > 0.8 ? [start, start + 0.34] : [start];
    for (const b of starts) {
      const u = (t - b) / DUR;
      if (u > 0 && u < 1) closure = Math.max(closure, Math.sin(Math.PI * u));
    }
  }
  return closure;
}

/** 空闲时的游移视线：短停留 + 快速跳视，多数时候居中。 */
export function wanderAt(seed: number, t: number): [number, number] {
  const SLOT = 1.9;
  const s = Math.floor(t / SLOT);
  const target = (k: number): [number, number] => {
    if (noise(seed, 1000 + k * 3) < 0.4) return [0, 0];
    return [(noise(seed, 1001 + k * 3) * 2 - 1) * 0.6, (noise(seed, 1002 + k * 3) * 2 - 1) * 0.35];
  };
  const a = target(s - 1);
  const b = target(s);
  const e = smooth((t - s * SLOT) / 0.16);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e];
}

/** 干活时的视线：从一件事跳到下一件，多数朝下。 */
export function dartAt(seed: number, t: number): [number, number] {
  const SLOT = 0.62;
  const s = Math.floor(t / SLOT);
  const target = (k: number): [number, number] => [
    (noise(seed, 2001 + k * 3) * 2 - 1) * 0.8,
    0.1 + noise(seed, 2002 + k * 3) * 0.5,
  ];
  const a = target(s - 1);
  const b = target(s);
  const e = smooth((t - s * SLOT) / 0.12);
  return [mix(a[0], b[0], e), mix(a[1], b[1], e)];
}

/** 基准眼型：平静是药丸，happy 心情是开心弧。 */
export function faceLook(mood: AgentFaceMood | undefined): EyeLook {
  return { arc: mood === "happy" ? 1 : 0, slit: 0 };
}

/**
 * 一个状态在 `t` 秒时的眼睛参数（上游 STATE_DEFINITIONS 里跟眼睛有关的字段 1:1）。
 * 身体的动作（滚转 / 呼吸 / 飘带）不在这里，3D 头顶仍是自己的动画。
 */
export function facePose(
  state: AgentFaceState | undefined,
  mood: AgentFaceMood | undefined,
  t: number,
  seed: number,
  reducedMotion: boolean,
): AgentFacePose {
  const base = faceLook(mood);
  const wave = (period: number, phase = 0) =>
    reducedMotion ? 0 : Math.sin((TAU * t) / period + phase);
  const look: AgentFacePose = {
    eyes: base,
    gazeX: 0,
    gazeY: 0,
    blink: 0,
    squintL: 0,
    squintR: 0,
  };
  switch (state ?? "idle") {
    case "idle":
    case "done": {
      if (!reducedMotion) {
        look.blink = blinkAt(seed, t);
        [look.gazeX, look.gazeY] = wanderAt(seed, t);
      }
      return look;
    }
    case "thinking": {
      look.gazeX = 0.55 + 0.3 * wave(5.6);
      look.gazeY = -0.8;
      look.squintL = 0.22;
      look.squintR = 0.32 + 0.1 * wave(3.1);
      if (!reducedMotion) look.blink = blinkAt(seed, t * 0.7);
      return look;
    }
    case "working": {
      look.squintL = 0.25;
      look.squintR = 0.25;
      if (reducedMotion) {
        look.gazeX = 0.15;
        look.gazeY = 0.3;
      } else {
        [look.gazeX, look.gazeY] = dartAt(seed, t);
        look.blink = blinkAt(seed, t * 1.3);
      }
      return look;
    }
    case "waiting": {
      look.eyes = { arc: base.arc, slit: 1 - base.arc };
      look.gazeX = 0.5 + 0.15 * wave(8.2);
      look.gazeY = 0.1;
      if (!reducedMotion) look.blink = blinkAt(seed, t * 0.6);
      return look;
    }
    case "blocked":
      return look;
  }
}

/** 两个眼型之间按 0..1 平滑混合（状态切换时的形变，上游 blendPoses 的眼睛部分）。 */
export function blendLooks(a: EyeLook, b: EyeLook, k: number): EyeLook {
  const t = smooth(k);
  return { arc: mix(a.arc, b.arc, t), slit: mix(a.slit, b.slit, t) };
}

/**
 * 两只眼睛这一帧的位置、尺寸与形态：`eyeStates` 1:1。
 * `scale` 是画出来的眼睛倍数（上游 `vol.eyeScale`），`range` 是这只身体允许的视线行程。
 */
export function agentEyes(
  eyes: AvatarEyes,
  scale: number,
  range: GazeRange,
  pose: AgentFacePose,
): [AgentEye, AgentEye] {
  const w = EYE_W * scale;
  const h = EYE_H * scale;
  const dx = pose.gazeX * (pose.gazeX >= 0 ? range.right : range.left) * GAZE_X * scale;
  const dy = pose.gazeY * (pose.gazeY >= 0 ? range.down : range.up) * GAZE_Y * scale;
  const centers = eyeCenters(eyes);
  const plain = plainLook(pose.eyes);
  return ([0, 1] as const).map((i) => {
    const squint = i === 0 ? pose.squintL : pose.squintR;
    const open = Math.max(h * Math.max(0.09, (1 - pose.blink) * (1 - squint * 0.4)), w * 0.55);
    return {
      x: centers[i]![0],
      y: centers[i]![1],
      w,
      h,
      dx,
      dy,
      open,
      shift: (h - open) * 0.18,
      look: pose.eyes,
      plain,
    };
  }) as [AgentEye, AgentEye];
}

/** 开心弧：上游 `happyArc` 的二次贝塞尔（描边、圆头）。 */
function happyArc(e: AgentEye): string {
  const f = (n: number) => {
    const r = Math.round(n * 100) / 100;
    return (Object.is(r, -0) ? 0 : r).toString();
  };
  const ex = e.x + e.dx;
  const ey = e.y + e.dy;
  const hw = e.w * HAPPY_ARC.halfWidth;
  const base = ey + e.h * HAPPY_ARC.base;
  return `M${f(ex - hw)} ${f(base)}Q${f(ex)} ${f(ey - e.h * HAPPY_ARC.peak)} ${f(ex + hw)} ${f(base)}`;
}

/** 一只眼睛这一帧怎么画（脸平面坐标；上游 `eyeMark`）。 */
export function agentEyeMark(e: AgentEye): AgentEyeMark {
  if (e.plain === "arc") return { shape: "arc", d: happyArc(e), strokeWidth: e.w * HAPPY_ARC.stroke };
  if (e.plain === null) {
    const spot: EyeSpot = {
      x: e.x + e.dx,
      y: e.y + e.dy,
      w: e.w,
      h: e.h,
      open: e.open,
      shift: e.shift,
    };
    return { shape: "path", d: eyePath(e.look, spot) };
  }
  const cx = e.x + e.dx;
  const cy = e.y + e.dy + e.shift;
  return {
    shape: "pill",
    x: cx - e.w / 2,
    y: cy - e.open / 2,
    width: e.w,
    height: e.open,
    radius: Math.min(e.w, e.open) / 2,
  };
}

/** 在当前变换下画一只眼睛（画布与 3D 头顶共用这一处上色）。 */
export function paintAgentEye(
  cx: CanvasRenderingContext2D,
  mark: AgentEyeMark,
  ink: string = AGENT_FACE_INK,
) {
  if (mark.shape === "path") {
    cx.fillStyle = ink;
    cx.fill(new Path2D(mark.d));
    return;
  }
  if (mark.shape === "arc") {
    cx.strokeStyle = ink;
    cx.lineWidth = mark.strokeWidth;
    cx.lineCap = "round";
    cx.stroke(new Path2D(mark.d));
    return;
  }
  cx.fillStyle = ink;
  cx.beginPath();
  cx.roundRect(mark.x, mark.y, mark.width, mark.height, mark.radius);
  cx.fill();
}

/** 独立表情的默认眼部规格：100×100 视框居中，间距 16、1.4 倍（上游常见画法）。 */
const STANDALONE_EYES: AvatarEyes = { x: 50, y: 50, spacing: 16, scale: 1.4 };
/** 独立表情的视线行程：身体给了完整行程时的上限。 */
const FULL_RANGE: GazeRange = { left: 1, right: 1, up: 1, down: 1 };

// 多个平铺表情共用一条动画帧回调（与 3D 头顶同一策略，避免每张脸各跑一条 rAF）。
const tickers = new Set<(now: number) => void>();
let sharedRaf = 0;
function runSharedRaf(now: number) {
  sharedRaf = 0;
  for (const fn of tickers) fn(now);
  if (tickers.size > 0) sharedRaf = requestAnimationFrame(runSharedRaf);
}
function registerTicker(fn: (now: number) => void): () => void {
  tickers.add(fn);
  if (sharedRaf === 0) sharedRaf = requestAnimationFrame(runSharedRaf);
  return () => {
    tickers.delete(fn);
    if (tickers.size === 0 && sharedRaf !== 0) {
      cancelAnimationFrame(sharedRaf);
      sharedRaf = 0;
    }
  };
}

/**
 * 平面表情组件：只画这张脸（两只眼睛），不碰 3D 体积。
 * - `state` / `mood`：与 3D 头顶同一套取值，切换时眼型在 420ms 内形变；
 * - `animated`：按状态自己眨眼 / 游移视线 / 眯眼（默认静止，平铺多张时不占帧）；
 * - `eyes` / `ink`：眼部规格与墨色，默认 100×100 视框居中。
 */
export function AgentFaceEyes(props: {
  size?: number;
  state?: AgentFaceState;
  mood?: AgentFaceMood;
  animated?: boolean;
  eyes?: AvatarEyes;
  ink?: string;
  seed?: number;
}) {
  const size = () => props.size ?? 96;
  const still = () => props.animated !== true || reduceMotion();
  const eyes = () => props.eyes ?? STANDALONE_EYES;
  const seed = () => props.seed ?? 7;

  const frame = signal(0);
  let seq = 0;
  let time = 0;
  let startedAt = 0;
  let from = faceLook(props.mood);
  let to = from;
  let morphStart = -1e9;

  const look = (): EyeLook => {
    const k = still() ? 1 : clamp((time * 1000 - morphStart) / FACE_MORPH_MS, 0, 1);
    return k >= 1 ? to : blendLooks(from, to, k);
  };

  let ready = false;
  effect(() => {
    const next = faceLook(props.mood);
    if (!ready) {
      ready = true;
      from = next;
      to = next;
      return;
    }
    if (next.arc === to.arc && next.slit === to.slit) return;
    from = look();
    to = next;
    morphStart = still() ? -1e9 : time * 1000;
    frame.set(++seq);
  });

  effect(() => {
    if (still()) {
      frame.set(++seq);
      return;
    }
    if (lifecycle() !== "active") return;
    let alive = true;
    let stop: (() => void) | null = null;
    const startTimer = setTimeout(() => {
      if (!alive) return;
      startedAt = performance.now();
      let lastDraw = -1e9;
      stop = registerTicker((now) => {
        if (!alive) return;
        time = (now - startedAt) / 1000;
        if (now - lastDraw >= 1000 / 12 - 2) {
          lastDraw = now;
          frame.set(++seq);
        }
      });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(startTimer);
      stop?.();
    };
  });

  const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
    void frame();
    const s = Math.min(box.width, box.height);
    const e = eyes();
    cx.clearRect(0, 0, box.width, box.height);
    cx.save();
    // 独立组件没有身体可参照：按眼距取景（≈1.75 倍眼距），让这张脸填满卡片。
    // 上游的眼睛是按 100 单位全身视框画的，直接铺满同一张画布只会剩两条小竖线。
    cx.translate(box.width / 2, box.height / 2);
    cx.scale(s / (e.spacing * 1.75), s / (e.spacing * 1.75));
    cx.translate(-e.x, -e.y);
    const pose = still()
      ? { eyes: to, gazeX: 0, gazeY: 0, blink: 0, squintL: 0, squintR: 0 }
      : { ...facePose(props.state, props.mood, time, seed(), false), eyes: look() };
    for (const eye of agentEyes(eyes(), eyes().scale, FULL_RANGE, pose)) {
      paintAgentEye(cx, agentEyeMark(eye), props.ink);
    }
    cx.restore();
  };

  return (
    <View style={{ width: size(), height: size() }}>
      <Canvas style={{ width: size(), height: size() }} draw={draw} />
    </View>
  );
}

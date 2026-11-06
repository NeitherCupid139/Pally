// DynamicIsland —— 从 Bencho 的 Dynamic island 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / framer-motion：状态走 `signal`，副作用走 `effect`，`useRef` →
//     普通可变对象。胶囊的形状弹簧（width / height / corner 同一颗）是 JS 逐帧
//     积分——framer 的参数（stiffness 380、damping 34−bounce·16、mass 0.9）按
//     半隐式欧拉折成每帧式（dt 以帧计、h = dt/60 秒），三个尺寸共用同一组
//     系数与同一起振时刻，轨迹成比例，等价于「一颗弹簧驱动三个数」；活动在
//     开着的时候换档（Timer→Music）各自从当前值续弹，正是 framer 按属性
//     各自 spring 的行为。NSH 的 `AnimatedValue.spring()` 原生弹簧只绑
//     transform / 颜色类属性，绑不了 width / height / borderRadius，所以这一颗
//     落在 JS（OneTimeCode.tsx 的 frame 信号同口径），伸缩时整根胶囊逐帧重推导。
//  2. 内容交叉淡化：`AnimatePresence` 的并行交叉（旧的退场、新的 60ms 后进场）
//     翻成两棵树短暂同挂——退场的树挂在 `leave` 信号上播退场动画，140ms 后
//     换播进场动画、320ms 后卸载。blur(6px) 的滤镜 NSH 落不了地
//     （OneTimeCode 的 otp-in 同一款取舍），只留 opacity + scale。
//  3. 图标：lucide-react → 仓库的 lucide 数据表 + `createIcons`（Canvas 画，
//     苹果宿主走 SF Symbol）。`fill="currentColor"` 的实心版里，play / pause 在
//     `icon-base` 的 SOLID 白名单里（实心），plane / phone / skip 画成线稿
//     （weight 2，compact 行本来就用线稿）；挂断电话的 135° 旋转照抄。
//  4. 航班进度与音乐进度条：CSS 的 `width 1s linear` 过渡翻成原生动画值——
//     `scaleX` + `transformOrigin: "0% 50%"`（锚左拉伸），每秒 flown / at 走一档时
//     `av.timing(下一档, { duration: 1000, easing: "linear" })`，飞机的位移是同一个
//     值的 `.mul()` 节点，丝滑与原实现同源。轨道宽由 `onLayout` 实测。
//  5. 律动条（.dyn-bars）：四根原生 keyframes（infinite alternate，负 delay 的
//     错拍 NSH 配置没有，改用各自的时长差实现「没有两张在做同一件事」）；
//     高度 4→16 的生长用 scaleY 锚底（transformOrigin "50% 100%"）。
//  6. 内层按钮与胶囊的嵌套按压：PressEvent 没有 stopPropagation，按 RN 的
//     应答者语义最内层 pressable 胜出（OneTimeCode 的 ok 态盖层同款依赖），
//     无头测试里验过「按暂停不收岛」。
//  7. 令牌：--card / --fill-on / --fill-slab → 套件的 color.popover /
//     color.cardForeground（白色岛在用，映射同 OneTimeCode.tsx 的 OTP_T）；
//     --font-ui 不设（宿主系统字）；--p 是组件自己算的进度，不是令牌。
//     黑岛的色值（#e09a12 / #30d158 / #64d2ff / #ff6fa0）是 Bencho 调过的
//     写死色，照抄；白岛按原 CSS 的对应档换。
//  8. AVATARS / ART：Bencho 的照片与 mount.jpg 不随许可旅行——指向画廊已在
//     授网清单里的演示图源（ActionNode.tsx 同一批 host，见 nsh.json 的
//     capabilities.network）。加载失败由底下那层色面兜着。
//  9. 不进生产路径：与同一批 Bencho 复刻并列放在 `apps/gallery/src/`，
//     独立条目（HeroUI 没有对应组件，不适用并入先例）。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import {
  Image, Text, View, createAnimatedValue, createMotion, effect, reduceMotion, signal,
  type Easing, type JSX, type MotionFrame, type MotionSpec,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";
/* [Pally] fill-slab / fill-on 的令牌映射同 OneTimeCode.tsx 的 OTP_T：
   白色岛的底与墨走套件的 popover / cardForeground。 */
import { clamp } from "./ActionNode";

/* ── inlined from lab/spring ──────────────────────── */
/* ── one spring, for everything that settles ───────────────
   The maths was already on this bench twice, copied by hand:
   Humidity's wheel and Brightness's column both accumulate
   velocity toward a target, damp it, and snap when both the
   delta and the velocity fall under 0.02. Two copies is a
   coincidence; five would be a policy, so it comes out here
   before the elastic blocks are written against it.

   The two shipped copies are deliberately NOT refactored onto
   this. They work, they are tuned, and rewriting the innards
   of two live components to prove a point about duplication
   is how a good afternoon becomes a bad one. This is the one
   new code uses.

   Frames, not milliseconds. `dt` is expressed in sixtieths of
   a second and the damping is RAISED to it rather than
   multiplied by it, so a dropped frame decays the same amount
   of energy as the two frames it replaced. Multiplying is the
   version that makes a spring behave differently on a busy
   page, which is the hardest kind of bug to see.

   The loop parks itself the moment the value has settled.
   CLAUDE.md is not complimentary about the one permanent
   requestAnimationFrame already on this bench and there is no
   case for five more. */
/* [Pally] 原实现内联了 lab/spring 却没有用到它的弹簧——胶囊真正用的
   是 framer 的参数。这里保留这条注释（它是本块弹簧积分的出处），
   积分本身按文件头第 1 条折成半隐式欧拉。 */

/* Read once, the way the wheel and the pill nav do. A
   preference, not a live input. */
/* [Pally] `window.matchMedia` → NSH 的 `reduceMotion()`，仓库的
   「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();

/* AVATARS was Bencho's own pictures, which is not licensed
   to travel. Point this at yours. */
/* [Pally] 指向画廊已授网的演示图源（ActionNode.tsx 同一批 host）。 */
const AVATARS: Record<string, string> = {
  mara: "https://img.heroui.chat/image/avatar?w=400&h=400&u=3",
};
/* the music cover: the same mountain Code reveal draws, so the
   bench reuses one picture rather than shipping another */
/* [Pally] 本地没有 mount.jpg 这张资源：封面取授网清单里的演示图。 */
const ART = "https://heroui-assets.nyc3.cdn.digitaloceanspaces.com/avatars/blue.jpg";

/* [Pally] lucide-react 的七个字形 → 仓库数据表 + createIcons。
   实心版只有 play / pause（SOLID 白名单），plane / phone / skip 线稿近似
   （文件头第 3 条）。 */
const IslIcons = createIcons({
  timer: ICONS.timer,
  plane: ICONS.plane,
  phone: ICONS.phone,
  play: ICONS.play,
  pause: ICONS.pause,
  "skip-back": ICONS["skip-back"],
  "skip-forward": ICONS["skip-forward"],
} as const);

/* ══ Dynamic island ═══════════════════════════════════════
   A black pill at the top of a phone that holds a live
   activity. Press it and it grows into the full activity;
   press again and it tucks back into the pill. Which activity
   is running — a timer, a call, music or a flight — is set by the
   block: each is its own card on the wall, the same island under it.

   ── THE SHAPE IS ONE SPRING, THE CONTENT IS NOT ──────────
   Width, height and corner ride one spring, so the pill grows
   as one object and never as a box whose corners catch up
   later. The contents do not morph with it: the compact row
   and the expanded card are two different layouts, and
   stretching one into the other is the thing that looks
   cheap. They crossfade instead, through a small blur and a
   scale, the old one leaving a beat before the new one
   arrives — so for an instant there is only the black shape
   moving, which is what makes it read as the same object
   changing rather than as two panels swapped.

   ── CENTRED IN THE BLOCK ─────────────────────────────────
   On a phone it hangs from the top edge; here there is no
   phone around it, so it sits in the middle of the block and
   grows out evenly from there.

   The island is black whatever the Fill is — it is the screen
   switched off around a camera, not a surface of the app —
   unless the Island knob asks for white, which inverts its
   ink and deepens the colours that were tuned for black. */

type Kind = "Timer" | "Call" | "Music" | "Flight";
const KINDS: Kind[] = ["Timer", "Call", "Music", "Flight"];

const COMPACT = { w: 150, h: 36, r: 18 };
const OPEN: Record<Kind, { w: number; h: number; r: number }> = {
  Timer: { w: 300, h: 76, r: 38 },
  Call: { w: 300, h: 76, r: 38 },
  Music: { w: 300, h: 150, r: 42 },
  Flight: { w: 300, h: 116, r: 40 },
};
/* a new activity arriving while shut: the pill swells a touch
   past its own size and settles, the way the real one nods
   when something starts */
const NUDGE = 1.08;

const pad = (n: number) => String(n).padStart(2, "0");
const FLIGHT_MIN = 180; // SFO 21:59 to YEG 00:59
const ahead = (m: number) => {
  const r = FLIGHT_MIN - m;
  if (r <= 0) return "Landed";
  return `${Math.floor(r / 60) ? `${Math.floor(r / 60)}h ` : ""}${r % 60}m`;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${pad(s % 60)}`;

/* [Pally] FADE 的 blur(6px) 落不了地（文件头第 2 条）；两段 keyframes
   留 opacity + scale。原节拍：退场 220ms、进场 delay 60ms——串行通道里
   收成退场 140ms → 进场（前 60ms 用 offset 段垫住）→ 320ms 卸载。 */
const EXIT_SPEC: MotionSpec = {
  duration: 140,
  easing: "easeOut" as Easing,
  keyframes: [
    { offset: 0, opacity: 1, scale: 1 },
    { offset: 1, opacity: 0, scale: 0.92 },
  ] satisfies MotionFrame[],
};
const ENTER_SPEC: MotionSpec = {
  duration: 280,
  easing: "easeOut" as Easing,
  keyframes: [
    { offset: 0, opacity: 0, scale: 0.92 },
    { offset: 0.21, opacity: 0, scale: 0.92 },
    { offset: 1, opacity: 1, scale: 1 },
  ] satisfies MotionFrame[],
};

/* [Pally] 白岛的令牌映射（原 CSS 的 [data-tone="white"] 档）：底 =
   var(--fill-slab, --card)，墨 = var(--fill-on, --ink)。 */
const fillSlab = () => color.popover ?? color.card;
const fillOn = () => color.cardForeground ?? color.foreground;

export function DynamicIsland(props: {
  activity?: string;
  /* how much the shape overshoots, 0..100 */
  bounce?: number;
  /* the island's own colour: the hardware black, or white */
  tone?: string;
  /* whether it starts expanded; the flight and the call start
     tucked into the pill, and a press opens them */
  startOpen?: boolean;
} = {}) {
  /* [Pally] 不解构 props：组件体只跑一次，`props.x` 在用到的地方现读。 */
  const still = stillness();
  const kind = signal<Kind>(KINDS.includes(props.activity as Kind) ? (props.activity as Kind) : "Timer");
  /* it starts open unless told otherwise, and a press tucks it
     away or brings it out */
  const open = signal(props.startOpen !== false);
  /* [Pally] nudge 是次数（React 靠 key 重挂重放）；这里直接驱动
     swell 动画值，次数本身不用记。 */
  const left = signal(299);
  const talk = signal(42);
  const at = signal(71);
  const paused = signal(false);
  const playing = signal(true);
  /* minutes flown of a three-hour flight: a minute a second, so it
     is visibly in the air, and it lands and takes off again */
  const flown = signal(24);

  /* [Pally] 形状弹簧的三个数与同一条速度：
     w/h/r + v（进度速度的等效——三尺寸同一系数同一起振，轨迹成比例，
     见文件头第 1 条）。JSX 从 frame 信号逐帧读。 */
  const frame = signal(performance.now());
  const shape = {
    w: COMPACT.w, h: COMPACT.h, r: COMPACT.r,
    vw: 0, vh: 0, vr: 0,
  };
  let raf = 0;
  const timers: number[] = [];
  const later = (fn: () => void, ms: number) => {
    timers.push(setTimeout(fn, ms));
  };

  const b = clamp(props.bounce ?? 40, 0, 100) / 100;
  /* framer { stiffness: 380, damping: 34 - b*16, mass: 0.9 } 折成
     每秒系数：K = k/m（/s²）、C = c/m（/s），逐帧 h = dt/60 秒。 */
  const K = 380 / 0.9;
  const C = (34 - b * 16) / 0.9;

  const sizeOf = () => (open() ? OPEN[kind()]! : COMPACT);

  /* ── the one loop ────────────────────────────────────────
     Runs while the shape moves and stops itself after. */
  const wake = () => {
    if (raf) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      const h = dt / 60;
      const s = sizeOf();
      let busy = false;
      const step = (cur: number, v: number, target: number): [number, number, boolean] => {
        if (still) return [target, 0, false];
        const nv = v + ((target - cur) * K - v * C) * h;
        const nc = cur + nv * h;
        if (Math.abs(target - nc) < 0.02 && Math.abs(nv) < 0.02) return [target, 0, false];
        return [nc, nv, true];
      };
      const [w, vw, bw] = step(shape.w, shape.vw, s.w);
      const [hh, vh, bh] = step(shape.h, shape.vh, s.h);
      const [r, vr, br] = step(shape.r, shape.vr, s.r);
      shape.w = w; shape.vw = vw;
      shape.h = hh; shape.vh = vh;
      shape.r = r; shape.vr = vr;
      if (bw || bh || br) busy = true;
      frame.set(performance.now());
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  effect(() => () => {
    cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
  });
  effect(() => {
    open();
    kind();
    wake();
  });

  /* the knob picks the activity too */
  effect(() => {
    const activity = props.activity;
    if (KINDS.includes(activity as Kind) && activity !== kind()) {
      kind.set(activity as Kind);
      /* the swell on a new activity, on a wrapper of its own
          so it never fights the size spring */
      if (!still) {
        swell.set(NUDGE);
        void swell.spring(1, { stiffness: 500, damping: 18 });
      }
    }
  });	/* [Pally] 活动数字：原实现的 1s setInterval 保留（NSH QuickJS 的全局计时器）。
	   只推进当前活动、且只在该活动可见时推进：否则一个隐形计数器每秒改信号，
	   界面永远不会「静默」（无头测试的每步都要等满静默窗口）。 */
	effect(() => {
		const k = kind();
		const visible = open();
		const halted = paused();
		const playingNow = playing();
		const id = setInterval(() => {
			if (k === "Timer") {
				if (!halted) left.update((s) => (s <= 0 ? 299 : s - 1));
			} else if (k === "Flight") {
				if (visible) flown.update((m) => (m >= FLIGHT_MIN ? 0 : m + 1));
			} else if (k === "Call") {
				if (visible) talk.update((s) => s + 1);
			} else if (k === "Music") {
				if (visible && playingNow) at.update((s) => (s >= 214 ? 0 : s + 1));
			}
		}, 1000);
		return () => clearInterval(id);
	});

  /* [Pally] the swell 的载体：NSH 有原生 spring（transform 可绑），
     framer 的 500/18 照抄；still 时不放。 */
  const swell = createAnimatedValue(1);

  /* [Pally] 交叉淡化：退场树挂在 leave 上（文件头第 2 条）。 */
  const leave = signal<null | "open" | "compact">(null);
  const exitMotion = createMotion();
  const enterMotion = createMotion();

  /* [Pally] 航班 / 音乐进度：一个进度动画值喂 scaleX（轨道锚左拉伸）
     与飞机位移（.mul 节点）；轨道宽由 onLayout 实测。 */
  const railW = signal(0);
  const flightP = createAnimatedValue(0);
  const musicP = createAnimatedValue(0);
  /* 每秒走一档时把进度滑到新值（原 CSS 的 width 1s linear）。 */
  effect(() => {
    const p = Math.min(1, flown() / FLIGHT_MIN);
    if (still) flightP.set(p);
    else void flightP.timing(p, { duration: 1000, easing: "linear" });
  });
  effect(() => {
    const p = at() / 214;
    if (still) musicP.set(p);
    else void musicP.timing(p, { duration: 1000, easing: "linear" });
  });

  /* [Pally] 律动条：四根原生 keyframes（文件头第 5 条）；on/off
     切换 = 放 / 停并落到 0.25（原 CSS 的 height 4px 静态档）。 */
  const BARS = [
    { duration: 900, delay: 0 },
    { duration: 700, delay: 0 },
    { duration: 1100, delay: 0 },
    { duration: 800, delay: 0 },
  ];
  const barsOn = signal(playing());
  const barVs = BARS.map(() => createAnimatedValue(0.25));	effect(() => {
		/* 律动条只在音乐活动里可见：定时器 / 航班 / 通话时不该有隐形常驻动画。 */
		const on = barsOn() && playing() && kind() === "Music";
		barVs.forEach((av, i) => {
      if (on && !still) {
        void av.keyframes([0.25, 1], {
          duration: BARS[i]!.duration,
          delay: BARS[i]!.delay,
          iterations: "infinite",
          direction: "alternate",
          easing: "easeInOut",
        });
      } else {
        void av.stop();
        av.set(0.25);
      }
    });
  });

  const toggle = () => {
    const next = !open();
    if (still) {
      open.set(next);
      leave.set(null);
      return;
    }
    /* the shape spring starts at once; the content leaves a beat
       later — for an instant there is only the black shape moving */
    leave.set(open() ? "open" : "compact");
    open.set(next);
    void exitMotion.play(EXIT_SPEC);
    later(() => void enterMotion.play(ENTER_SPEC), 140);
    later(() => leave.set(null), 320);
    wake();
  };

  /* [Pally] 岛的色板：黑岛照抄 Bencho 调过的写死色；白岛按原 CSS 的
     [data-tone="white"] 档换。全部在 JSX 里现读 tone()。 */
  const white = () => props.tone === "White";
  const pillBg = () => (white() ? fillSlab() : "#000000");
  const pillEdge = () => (white() ? "0 0 0 1px rgba(0, 0, 0, 0.06)" : undefined);
  const ink = () => (white() ? fillOn() : "#ffffff");
  const labelC = () => (white() ? "rgba(0, 0, 0, 0.5)" : "rgba(255, 255, 255, 0.55)");
  const dimC = () => (white() ? "rgba(0, 0, 0, 0.5)" : "rgba(255, 255, 255, 0.5)");
  const amber = () => "#e09a12";
  const green = () => (white() ? "#1f9d55" : "#30d158");
  const cyan = () => (white() ? "#0a84ff" : "#64d2ff");
  const codeC = () => (white() ? "#111111" : "#ffffff");

  /* [Pally] 尺寸（弹簧的三个数）读 frame 触发逐帧重推导。 */
  const size = () => {
    void frame();
    return { w: shape.w, h: shape.h, r: shape.r };
  };

  const layerStyle = (which: "open" | "compact") => {
    void frame();
    /* 退场的那棵树播 exitMotion，当前树播 enterMotion（静止时是恒等）。 */
    return leave() === which
      ? exitMotion.style
      : which === (open() ? "open" : "compact")
        ? enterMotion.style
        : {};
  };

  /* ── shut: a glyph at each end of the pill ──────────────── */
  const compact = (which: "open" | "compact") => {
    if (which !== "compact") return null;
    const k = kind();
    return (
      <View
        style={{
          position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
          flexDirection: "row", alignItems: "center",
          justifyContent: "space-between",
          /* shut: one mark at each end, the middle left dark for the
             camera, as on the real one */
          paddingHorizontal: 12, gap: 12, pointerEvents: "none",
        }}
      >
        {k === "Timer" ? (
          <>
            <IslIcons name="timer" size={16} strokeWidth={2} color={amber()} />
            <Text style={{ fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"], color: amber() }}>
              {clock(left())}
            </Text>
          </>
        ) : k === "Flight" ? (
          <>
            {/* [Pally] 实心 plane 在 SOLID 白名单外 → 线稿；45° 旋转照抄。 */}
            <View style={{ transform: [{ rotate: "45deg" }] }}>
              <IslIcons name="plane" size={16} strokeWidth={2} color={cyan()} />
            </View>
            <Text style={{ fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"], color: cyan() }}>
              {ahead(flown())}
            </Text>
          </>
        ) : k === "Call" ? (
          <>
            <IslIcons name="phone" size={14} strokeWidth={2} color={green()} />
            <Text style={{ fontSize: 13, fontWeight: "500", fontVariant: ["tabular-nums"], color: green() }}>
              {clock(talk())}
            </Text>
          </>
        ) : (
          <>
            <ArtBox side={22} radius={6} />
            <Bars vs={barVs} />
          </>
        )}
      </View>
    );
  };

  /* [Pally] 内层按钮：PressEvent 没有 stopPropagation（文件头第 6 条），
     按 RN 应答者语义最内层胜出——测试里验「按暂停不收岛」。 */
  const roundBtn = (label: string, bg: string, fg: string, onPress: () => void, child: JSX.Element) => (
    <View
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 46, height: 46, borderRadius: 23,
        backgroundColor: bg, alignItems: "center", justifyContent: "center",
        flexShrink: 0,
      }}
      activeStyle={{ transform: [{ scale: 0.96 }] }}
    >
      {child}
    </View>
  );

  /* ── open: the whole activity ───────────────────────────── */
  const expanded = (which: "open" | "compact") => {
    if (which !== "open") return null;
    const k = kind();
    if (k === "Timer") {
      return (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 }}>
          {roundBtn(paused() ? "Resume" : "Pause", white() ? "rgba(255, 149, 0, 0.16)" : "rgba(255, 159, 10, 0.24)", amber(), () => paused.update((p) => !p), (
            <IslIcons name={paused() ? "play" : "pause"} size={18} color={amber()} />
          ))}
          <View style={{ flex: 1 }} />
          <Text style={{ fontSize: 12, color: labelC() }}>Timer</Text>
          <Text style={{ fontSize: 30, fontWeight: "500", letterSpacing: -0.9, fontVariant: ["tabular-nums"], lineHeight: 30, color: amber() }}>
            {clock(left())}
          </Text>
        </View>
      );
    }
    if (k === "Call") {
      return (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 }}>
          <If when={!!AVATARS.mara} else={<View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(255, 255, 255, 0.12)" }} />}>
            <Image
              src={AVATARS.mara}
              style={{ width: 46, height: 46, borderRadius: 23 }}
            />
          </If>
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 14, color: labelC() }}>{`Mara · ${clock(talk())}`}</Text>
            <Text style={{ fontSize: 16, fontWeight: "500", letterSpacing: -0.16, color: ink() }}>On a call</Text>
          </View>
          <View style={{ flex: 1 }} />
          {roundBtn("End call", "#e5484d", "#ffffff", () => {
            /* the end-call mark: a solid handset turned face down */
            open.set(false);
            wake();
          }, (
            <View style={{ transform: [{ rotate: "135deg" }] }}>
              <IslIcons name="phone" size={20} strokeWidth={2} color="#ffffff" />
            </View>
          ))}
        </View>
      );
    }
    if (k === "Flight") {
      /* the plane rides the front of what has been flown */
      const p = Math.min(1, flown() / FLIGHT_MIN);
      return (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "column", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 14, color: labelC() }}>San Francisco</Text>
            <Text style={{ fontSize: 14, color: labelC() }}>Edmonton</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={{ fontSize: 30, fontWeight: "500", letterSpacing: -0.9, lineHeight: 33, color: codeC() }}>SFO</Text>
            {/* the track and the plane on it；进度走原生动画值（文件头第 4 条） */}
            <View
              style={{ position: "relative", flex: 1, height: 22, marginHorizontal: 4 }}
              onLayout={(b) => railW.set(b.bounds.size.width)}
            >
              <View style={{ position: "absolute", left: 0, right: 0, top: 8, height: 6, borderRadius: 3, backgroundColor: white() ? "rgba(0, 0, 0, 0.1)" : "rgba(255, 255, 255, 0.18)" }} />
              <View
                style={{
                  position: "absolute", left: 0, top: 8, height: 6, borderRadius: 3,
                  width: railW(), backgroundColor: cyan(),
                  transformOrigin: "0% 50%",
                  transform: [{ scaleX: flightP }],
                }}
              />
              <View
                style={{
                  position: "absolute", left: 0, top: 2,
                  transform: [{ translateX: flightP.mul(railW() - 18) }, { rotate: "45deg" }],
                }}
              >
                <IslIcons name="plane" size={18} strokeWidth={2} color={ink()} />
              </View>
            </View>
            <Text style={{ fontSize: 30, fontWeight: "500", letterSpacing: -0.9, lineHeight: 33, color: codeC() }}>YEG</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 11, fontVariant: ["tabular-nums"], color: dimC() }}>21:59</Text>
            <Text style={{ fontSize: 14, color: cyan() }}>{p >= 1 ? "Landed" : `Arrives in ${ahead(flown())}`}</Text>
            <Text style={{ fontSize: 11, fontVariant: ["tabular-nums"], color: dimC() }}>00:59</Text>
          </View>
        </View>
      );
    }
    const total = 214;
    return (
      <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "column", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <ArtBox side={46} radius={10} />
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 16, fontWeight: "500", letterSpacing: -0.16, color: ink() }}>Soft Focus</Text>
            <Text style={{ fontSize: 14, color: labelC() }}>Lumen Park</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Bars vs={barVs} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"], color: dimC(), width: 38 }}>{clock(at())}</Text>
          <View
            style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: white() ? "rgba(0, 0, 0, 0.1)" : "rgba(255, 255, 255, 0.22)" }}
            onLayout={(b) => railW.set(b.bounds.size.width)}
          >
            <View
              style={{
                width: railW(), height: 5, borderRadius: 3,
                backgroundColor: white() ? "#111111" : fillSlab(),
                transformOrigin: "0% 50%",
                transform: [{ scaleX: musicP }],
              }}
            />
          </View>
          <Text style={{ fontSize: 13, fontVariant: ["tabular-nums"], color: dimC(), width: 38, textAlign: "right" }}>{`-${clock(total - at())}`}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 32 }}>
          <IslIcons name="skip-back" size={20} strokeWidth={2} color={ink()} />
          {roundBtn(playing() ? "Pause" : "Play", "transparent", ink(), () => {
            playing.update((p) => !p);
            barsOn.set(playing());
          }, (
            <IslIcons name={playing() ? "pause" : "play"} size={24} color={ink()} />
          ))}
          <IslIcons name="skip-forward" size={20} strokeWidth={2} color={ink()} />
        </View>
      </View>
    );
  };

  /* [Pally] 封面 / 头像的小盒：色面兜底（图加载不出来时它还在）。 */
  function ArtBox(props2: { side: number; radius: number }) {
    return (
      <View style={{ width: props2.side, height: props2.side, borderRadius: props2.radius, backgroundColor: "rgba(255, 255, 255, 0.12)", flexShrink: 0 }}>
        <If when={!!ART}>
          <Image src={ART} style={{ width: "100%", height: "100%", borderRadius: props2.radius }} />
        </If>
      </View>
    );
  }

  /* four bars that dance while it plays, and lie down when not */
  function Bars(props2: { vs: ReturnType<typeof createAnimatedValue>[] }) {
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: 16 }} accessibilityElementsHidden>
        {props2.vs.map((av) => (
          <View
            style={{
              width: 3, height: 16, borderRadius: 2, backgroundColor: "#ff6fa0",
              transformOrigin: "50% 100%",
              transform: [{ scaleY: av }],
            }}
          />
        ))}
      </View>
    );
  }

  return (
    /* [Pally] .dyn 舞台：框定到岛开到的最大（300×182），胶囊在中间
        往外长——墙不会在中途重新缩放它。 */
    <View style={{ width: 300, height: 182, paddingTop: 16, alignItems: "center" }}>
      <View style={{ height: 150, justifyContent: "center", alignItems: "center" }}>
        <View
          role="button"
          accessibilityLabel={open() ? `Close ${kind()}` : `Open ${kind()}`}
          onPress={toggle}
          activeStyle={still ? {} : { transform: [{ scale: 0.97 }] }}
          style={{
            /* [Pally] size() 在 JSX 里现读（读 frame 触发逐帧重推导），
                提成常量会把弹簧值冻在第一帧。 */
            width: size().w, height: size().h, borderRadius: size().r,
            backgroundColor: pillBg(),
            boxShadow: pillEdge(),
            overflow: "hidden",
            position: "relative",
            alignItems: "center", justifyContent: "center",
          }}
        >
          {/* the swell on a wrapper of its own so it never fights
              the size spring */}
          <View
            style={{
              position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
              transform: [{ scale: swell }],
            }}
          >
            {/* [Pally] AnimatePresence 的两棵树：当前层 + 退场层——
                当前层播进场、退场层播退场，各 320ms 后卸载
                （文件头第 2 条）；style 走数组挂 motion 通道。 */}
            <View style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, layerStyle("open")]}>
              <If when={open() || leave() === "open"}>{expanded("open")}</If>
            </View>
            <View style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, layerStyle("compact")]}>
              <If when={!open() || leave() === "compact"}>{compact("compact")}</If>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

/* [Pally] 画廊示例：四张活动 + 黑/白两档（原实现是一墙四卡共用一颗岛，
   这里收成一排旋钮）。航班和通话默认是收进胶囊的，按一下打开。 */
export function DynamicIslandDemo() {
  const activity = signal("Timer");
  const tone = signal("Black");
  const pill = (label: string, onPress: () => void, active = false) => (
    <View
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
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
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {KINDS.map((k) => pill(k, () => activity.set(k), activity() === k))}
        {pill(tone() === "Black" ? "黑岛" : "白岛", () => tone.update((t) => (t === "Black" ? "White" : "Black")))}
      </View>
      <DynamicIsland activity={activity()} tone={tone()} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        点胶囊展开 / 收起；换活动时胶囊会鼓一下。计时 / 通话 / 音乐 / 航班都是活数字。
      </Text>
    </View>
  );
}

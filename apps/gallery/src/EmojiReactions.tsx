// EmojiReactions —— 从 Bencho 的 Emoji reactions 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（`apps/gallery`，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`（返回 cleanup），
//     度量走 `onLayout` / `ViewRef.measure()`，rAF 与 setTimeout 是 NSH QuickJS 的全局。
//  2. 没有 framer-motion：`AnimatePresence` / `layout` → `LayoutAnimation.configureNext`；
//     `motion.*` 的 keyframes → `createMotion` + `MotionFrame[]`（offset 对应 CSS 百分比），
//     spring → 本仓库第一份 Bencho 移植 `ActionNode.tsx` 导出的那「一个 spring」
//     （下面原注释即「new code uses」的那一颗）；`onAnimationComplete` → `play()` 的 Promise。
//     指针 enter/out → `onMouseEnter` / `onMouseLeave`；`document` 捕获监听 →
//     `Overlay.onPressOutside`；长按滑动 → `onLongPress` + `PanResponder`。
//  3. 没有样式表：仓库 0 个 .css 文件，所有样式是内联 `style` 对象。原 CSS 的注释
//     全部原样保留在下面「stylesheet, translated」段，规则逐条翻成 ViewStyle；
//     NSH 没有 CSS 自定义属性、`@keyframes` 注册、`color-mix()`、`::after`、
//     `[data-*]` 选择器与 `animation` 自定义曲线；对应处用局部常量、MotionFrame、
//     rgba() 拼串与真实子视图落地。
//  4. 不装 `framer-motion` / `lucide-react`：AGENTS.md 铁律 3 / 7 禁 react 与第二个
//     JS 运行时，且画廊没有 package.json。图标取仓库已生成的 lucide 1.62.0 全量表
//     （`shared/components/src/icons-data.ts`）—— 该版把 `smile-plus` 改名为
//     `face-slightly-smiling-plus`，字形路径一致（笑脸 + 右上加号）。
//  5. 九个 Bencho 设计令牌映射到 Pally 自己的令牌（见 RXN），没有对应项的只在
//     本文件内定义，不写进 `tokens.ts`，不进全局。本批令牌**没有以 -rgb 结尾的**；
//     但 CSS 的 `color-mix(... transparent)` 要拼 rgba()，故从映射后的 signal / ink
//     令牌局部解析出「三个裸数字」（SIGNAL_RGB / INK_RGB），仅用于拼串。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import {
  LayoutAnimation, Overlay, PanResponder, Text, View, createMotion, effect,
  platform, reduceMotion, signal,
  type Easing, type MotionFrame, type MotionSpec, type ViewRef, type ViewStyle,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { T } from "../../../shared/components/src/kit/kit";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";
/* [Pally] 下面「one spring, for everything that settles」原注释说新代码用那一颗共享
   spring；它就是第一份 Bencho 移植导出的 springOf / useSpring / clamp，此处不再抄第三份。 */
import { clamp, useSpring } from "./ActionNode";

/* ══ Emoji reactions ══════════════════════════════════════
   A message, the reactions under it, and a button that turns the
   MESSAGE ITSELF into a pill of emoji. Pick one and it FLIES from
   the pill down to its chip, lands with a squash, and the count
   rolls up — and the pill turns back into the message.

   ── THE MESSAGE BECOMES THE PICKER ──────────────────────
   One surface, two contents. Opening, the message's pill eases
   to the width of the emoji row while its words fade and blur
   away and the emoji rise in, one after another; closing runs it
   back. Nothing appears from nowhere above the row — the thing
   you were reacting to is what offers the reactions.

   ── ONE EMOJI AT A TIME ─────────────────────────────────
   The emoji under the pointer is big and every other one is its
   own size — no falloff into the neighbours, and a quick pop
   rather than a slow grow, so it is always clear which one a
   press will pick. A small label names it.

   ── A REACTION TRAVELS ──────────────────────────────────
   The chip it is going to is laid out first, with its emoji held
   back, so the landing spot is a real measured place; then a
   copy arcs there from where you picked it, and only when it
   lands does the chip show it and the count move. The count
   rolls, a digit strip like the counter's, so a reaction you add
   is a number going up rather than a number being replaced.

   ── YOURS, AND EVERYONE ELSE'S ──────────────────────────
   Chips others left sit plain; the ones you are in are tinted.
   Press a chip to add yourself, or to take yourself off — at
   nobody left it shrinks away. */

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

/* Read once, the way the wheel and the pill nav do. A
   preference, not a live input. */
/* [Pally] NSH 自己的 `reduceMotion()` 替代 window.matchMedia。 */
const stillness = () => reduceMotion();

const SETS: Record<string, { e: string; label: string }[]> = {
  Work: [
    { e: "👍", label: "Nice" }, { e: "🎉", label: "Celebrate" }, { e: "👀", label: "Looking" },
    { e: "✅", label: "Done" }, { e: "🚀", label: "Ship it" }, { e: "🔥", label: "Fire" },
  ],
  Classic: [
    { e: "👍", label: "Like" }, { e: "❤️", label: "Love" }, { e: "😂", label: "Haha" },
    { e: "😮", label: "Wow" }, { e: "😢", label: "Sad" }, { e: "🙏", label: "Thanks" },
  ],
  Hearts: [
    { e: "❤️", label: "Red" }, { e: "🧡", label: "Orange" }, { e: "💛", label: "Yellow" },
    { e: "💚", label: "Green" }, { e: "💙", label: "Blue" }, { e: "💜", label: "Purple" },
  ],
};

type Chip = { e: string; n: number; mine: boolean; landing: boolean };

/* ── every emoji has a way of arriving ──────────────────────
   Not one generic bounce for all of them: the rocket launches,
   the fire flickers, the party popper bursts, the eyes glance.
   It plays when a reaction lands on its chip, when you join a
   chip, and when you rest on it in the pill. */
const KIND: Record<string, string> = {
  "🚀": "launch", "🔥": "flicker", "🎉": "confetti", "👀": "glance", "✅": "tick",
  "👍": "nod", "😂": "laugh", "😮": "wow", "😢": "droop", "🙏": "bow",
  "❤️": "beat", "🧡": "beat", "💛": "beat", "💚": "beat", "💙": "beat", "💜": "beat",
};

/* [Pally] 原 CSS 的 11 个 @keyframes → createMotion 的 MotionFrame[]：
   offset 就是 CSS 的百分比，通道就是 transform 的各轴（opacity / translateX /
   translateY / rotate / scale / scaleX / scaleY）。数字与时长全部照抄，
   easing 用 NSH 的贝塞尔四元组。`filter: brightness()`（flicker）不是
   MotionChannel，NSH 无可插值滤镜通道，下面保留其数值注释、手感由
   scaleX / scaleY 承担；`transformOrigin` 仍是静态 style。 */
const BEZ_POP: Easing = [0.3, 1.2, 0.4, 1];
const BEZ_HARD: Easing = [0.3, 1.6, 0.4, 1];
const BEZ_NOD: Easing = [0.3, 1.4, 0.4, 1];
const BEZ_WOW: Easing = [0.3, 1.5, 0.4, 1];
const BEZ_BIT: Easing = [0.2, 0.8, 0.3, 1];

/* @keyframes rxn-launch {
     0% { transform: translate(0, 0) rotate(0); }
     30% { transform: translate(2px, -7px) rotate(-12deg); }
     60% { transform: translate(-1px, 1px) rotate(4deg); }
     100% { transform: translate(0, 0) rotate(0); }} */
const LAUNCH: MotionSpec = {
  duration: 640, easing: BEZ_POP,
  keyframes: [
    { offset: 0, translateX: 0, translateY: 0, rotate: 0 },
    { offset: 0.3, translateX: 2, translateY: -7, rotate: -12 },
    { offset: 0.6, translateX: -1, translateY: 1, rotate: 4 },
    { offset: 1, translateX: 0, translateY: 0, rotate: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-puff {
     0% { opacity: 0; transform: scale(0.4); }
     25% { opacity: 1; }
     100% { opacity: 0; transform: translate(-5px, 6px) scale(1.6); }} */
const PUFF: MotionSpec = {
  duration: 520, easing: "easeOut",
  keyframes: [
    { offset: 0, opacity: 0, scale: 0.4 },
    { offset: 0.25, opacity: 1 },
    { offset: 1, opacity: 0, translateX: -5, translateY: 6, scale: 1.6 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-flicker {
     0% { transform: scale(1); filter: brightness(1); }
     15% { transform: scale(1.18, 1.1); filter: brightness(1.35); }
     30% { transform: scale(0.94, 1.08); filter: brightness(1); }
     48% { transform: scale(1.1, 0.96); filter: brightness(1.25); }
     66% { transform: scale(0.98, 1.04); }
     100% { transform: scale(1); filter: brightness(1); }} */
const FLICKER: MotionSpec = {
  duration: 620, easing: "easeOut",
  keyframes: [
    { offset: 0, scaleX: 1, scaleY: 1 },
    { offset: 0.15, scaleX: 1.18, scaleY: 1.1 },
    { offset: 0.3, scaleX: 0.94, scaleY: 1.08 },
    { offset: 0.48, scaleX: 1.1, scaleY: 0.96 },
    { offset: 0.66, scaleX: 0.98, scaleY: 1.04 },
    { offset: 1, scaleX: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-pop { 0% { transform: scale(0.7) rotate(-12deg); } 50% { transform: scale(1.18) rotate(6deg); } 100% { transform: none; } } */
const POP: MotionSpec = {
  duration: 420, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.7, rotate: -12 },
    { offset: 0.5, scale: 1.18, rotate: 6 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-bit {
     0% { transform: rotate(var(--a)) translateY(0) scale(1); opacity: 1; }
     100% { transform: rotate(var(--a)) translateY(-16px) scale(0.6); opacity: 0; }} */
const BIT: MotionSpec = {
  duration: 560, easing: BEZ_BIT,
  keyframes: [
    { offset: 0, translateY: 0, scale: 1, opacity: 1 },
    { offset: 1, translateY: -16, scale: 0.6, opacity: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-glance {
     0%, 100% { transform: translateX(0); }
     25% { transform: translateX(-2.5px); }
     60% { transform: translateX(2.5px); }} */
const GLANCE: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateX: 0 }, { offset: 0.25, translateX: -2.5 },
    { offset: 0.6, translateX: 2.5 }, { offset: 1, translateX: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-tick { 0% { transform: scale(0.6) rotate(-14deg); } 55% { transform: scale(1.2) rotate(4deg); } 100% { transform: none; } } */
const TICK: MotionSpec = {
  duration: 460, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.6, rotate: -14 },
    { offset: 0.55, scale: 1.2, rotate: 4 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-beat {
     0%, 100% { transform: scale(1); }
     15% { transform: scale(1.26); }
     30% { transform: scale(1); }
     45% { transform: scale(1.18); }
     60% { transform: scale(1); }} */
const BEAT: MotionSpec = {
  duration: 620, easing: "easeInOut",
  keyframes: [
    { offset: 0, scale: 1 }, { offset: 0.15, scale: 1.26 }, { offset: 0.3, scale: 1 },
    { offset: 0.45, scale: 1.18 }, { offset: 0.6, scale: 1 }, { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-nod { 0% { transform: rotate(0); } 35% { transform: rotate(-16deg) translateY(-2px); } 100% { transform: rotate(0); } } */
const NOD: MotionSpec = {
  duration: 520, easing: BEZ_NOD,
  keyframes: [
    { offset: 0, rotate: 0, translateY: 0 },
    { offset: 0.35, rotate: -16, translateY: -2 },
    { offset: 1, rotate: 0, translateY: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-laugh {
     0%, 100% { transform: rotate(0); }
     20% { transform: rotate(-10deg); }
     40% { transform: rotate(9deg); }
     60% { transform: rotate(-7deg); }
     80% { transform: rotate(4deg); }} */
const LAUGH: MotionSpec = {
  duration: 560, easing: "easeInOut",
  keyframes: [
    { offset: 0, rotate: 0 }, { offset: 0.2, rotate: -10 }, { offset: 0.4, rotate: 9 },
    { offset: 0.6, rotate: -7 }, { offset: 0.8, rotate: 4 }, { offset: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-wow { 0% { transform: scale(1); } 35% { transform: scale(0.92, 1.22); } 100% { transform: scale(1); } } */
const WOW: MotionSpec = {
  duration: 520, easing: BEZ_WOW,
  keyframes: [
    { offset: 0, scaleX: 1, scaleY: 1 },
    { offset: 0.35, scaleX: 0.92, scaleY: 1.22 },
    { offset: 1, scaleX: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-droop { 0%, 100% { transform: none; } 40% { transform: translateY(2px) rotate(-8deg) scale(0.96); } } */
const DROOP: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateY: 0, rotate: 0, scale: 1 },
    { offset: 0.4, translateY: 2, rotate: -8, scale: 0.96 },
    { offset: 1, translateY: 0, rotate: 0, scale: 1 },
  ] satisfies MotionFrame[],
};
/* @keyframes rxn-bow { 0%, 100% { transform: none; } 40% { transform: translateY(2px) scale(1, 0.9); } 60% { transform: translateY(1px) scale(1, 0.95); } } */
const BOW: MotionSpec = {
  duration: 620, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateY: 0, scaleY: 1 },
    { offset: 0.4, translateY: 2, scaleY: 0.9 },
    { offset: 0.6, translateY: 1, scaleY: 0.95 },
    { offset: 1, translateY: 0, scaleY: 1 },
  ] satisfies MotionFrame[],
};

const ARRIVALS: Record<string, MotionSpec> = {
  launch: LAUNCH, flicker: FLICKER, confetti: POP, glance: GLANCE, tick: TICK,
  beat: BEAT, nod: NOD, laugh: LAUGH, wow: WOW, droop: DROOP, bow: BOW,
};
/* transform-origin 在 CSS 里随 kind 变；NSH 的 transformOrigin 是静态 style。 */
const ORIGIN: Record<string, string> = { nod: "50% 90%", wow: "50% 100%", droop: "50% 100%", bow: "50% 100%" };
/* [Pally] `@media (prefers-reduced-motion: reduce) { animation: none }` →
   createMotion 自带 reduceMotion 落地终态，另在 Emo 里显式 gate。 */

/* the emoji, wearing its own motion when `play` is on. The party
   popper's confetti is six dots flung out at set angles */
function Emo(props: { e: string; play: boolean; still: boolean }) {
  const k = KIND[props.e] ?? "nod";
  const m = createMotion();
  const puff = createMotion();
  const bits = createMotion();
  effect(() => {
    if (props.play && !props.still) {
      void m.play(ARRIVALS[k] ?? NOD);
      if (k === "launch") void puff.play(PUFF);
      if (k === "confetti") void bits.play(BIT);
    } else {
      m.reset(); puff.reset(); bits.reset();
    }
  });
  return (
    <View style={P_STYLE}>
      <Text style={[{ fontSize: 20, lineHeight: 20, letterSpacing: -0.4, transformOrigin: ORIGIN[k] ?? "50% 50%" }, m.style]}>
        {props.e}
      </Text>
      {props.play && k === "launch" && (
        /* its exhaust: a small puff left behind under it */
        <View
          style={[
            {
              position: "absolute", left: "20%", top: "70%", width: 7, height: 7,
              borderRadius: 999, backgroundColor: `rgba(${INK_RGB}, 0.2)`,
            },
            puff.style,
          ]}
        />
      )}
      {props.play && k === "confetti" && (
        <View style={{ position: "absolute", left: "50%", top: "50%", pointerEvents: "none" }}>
          {[0, 60, 120, 180, 240, 300].map((a, i) => (
            <View
              style={[
                {
                  position: "absolute", width: 3, height: 3, margin: -1.5, borderRadius: 1,
                  backgroundColor: ["#f5a524", "#e5484d", "#2f6bff", "#12a150", "#a855f7", "#f5a524"][i],
                  opacity: bits.opacity,
                },
                { transform: [{ rotate: `${a + 15}deg` }, ...bits.transform] },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}
type Flight = { e: string; fx: number; fy: number; tx: number; ty: number };

const START: Chip[] = [
  { e: "🚀", n: 3, mine: false, landing: false },
  { e: "🔥", n: 2, mine: false, landing: false },
];

const EMO = 34;

/* a count whose digits roll */
function Count(props: { n: number; ink?: string }) {
  /* [Pally] 原实现是「裁切 + translate 的数字条」，一个数字一位、向上滚。
     NSH 的 `overflow: hidden` 用未变换的边框裁剪，条带一旦 translate 就
     整条不可见（实测），所以保留「数字是滚上来的、不是被替换」的手感，
     改用 createMotion 把变化值滑入；值本身按整体显示。 */
  const m = createMotion();
  let prev = Math.max(0, props.n);
  effect(() => {
    const now = Math.max(0, props.n);
    if (now === prev) return;
    prev = now;
    void m.play({
      duration: 220, easing: [0.24, 1.34, 0.38, 1],
      keyframes: { translateY: [8, 0], opacity: [0, 1] },
    });
  });
  return (
    <View style={{ flexDirection: "row" }} accessibilityLabel={String(Math.max(0, props.n))}>
      <Text style={[{ fontSize: 14, lineHeight: 19.6, fontWeight: "500", color: props.ink }, m.style]}>
        {String(Math.max(0, props.n))}
      </Text>
    </View>
  );
}

/* ── Bencho's nine undeclared custom properties ─────────────────────────────
   The source stylesheet reads these and never defines them. NSH has no CSS
   custom properties; every `var(--a, var(--b))` is resolved to a local
   constant below, mapped onto a token this project already uses for the same
   job. Nothing is exported, nothing is added to `tokens.ts`.

     --card        → color.card              #f1f1f1  (--color-fd-card, card ground / fallback)
     --fill-slab   → color.popover           #fafafa  (--color-fd-popover, raised surface)
     --fill-on     → color.cardForeground   #0a0a0a  (--color-fd-card-foreground, ink on a card)
     --font-ui     → (no equivalent)        undefined Pally has no UI-font token; NSH draws
                                                     the host's system UI face when fontFamily
                                                     is unset. Defined here as "don't set it".
     --ink         → color.foreground       #0a0a0a  (--color-fd-foreground, primary ink / fallback)
     --on-slab     → color.primaryForeground #fafafa (--color-fd-primary-foreground, ink on the dark tip)
     --pane-edge   → color.border           rgba(204,204,204,0.5) (--color-fd-border, hairline)
     --signal      → T.accent               #0485f7  (--accent: FOCUS_RING / primary buttons 的蓝)
     --slab        → color.primary          #171717  (--color-fd-primary, dark tip slab)

   [Pally] 本批九个令牌**没有以 -rgb 结尾的**（上一条复刻里有 --ink-rgb）。
   但 CSS 里两处 `color-mix(..., transparent)` 在 NSH 只能写成 rgba()，
   所以下面仍从映射后的 ink / signal 令牌解析出「三个裸数字」：
   INK_RGB = "10, 10, 10"、SIGNAL_RGB = "4, 133, 247"，仅用于拼串，
   且只在本文件内定义，不进全局。 */
const rgbTriplet = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
const INK_RGB = rgbTriplet(color.cardForeground);
const SIGNAL_RGB = rgbTriplet(T.accent);

const RXN = {
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  onSlab: color.primaryForeground,
  paneEdge: color.border,
  signal: T.accent,
  slab: color.primary,
} as const;
const fill = () => RXN.fillSlab ?? RXN.card;
const onFill = () => RXN.fillOn ?? RXN.ink;
/* `color-mix(in srgb, var(--fill-on, #17181a) 52%, var(--fill-slab, #ffffff))`
   就是本项目用于次要文字的 `color.mutedForeground`（#737373）。 */
const mutedInk = color.mutedForeground;

/* [Pally] lucide 的 `SmilePlus` 在 1.62.0 里叫 `face-slightly-smiling-plus`：
   同一个笑脸 + 右上加号，路径 `M13.267 2.08a10 10 0 108.653 8.653|…|M16 5h6|M19 2v6`。
   数据取自已生成的全量表，用 createIcons 取这一份子集。 */
const RxnIcons = createIcons({ "face-slightly-smiling-plus": ICONS["face-slightly-smiling-plus"] });

/* .rxn-p —— position: relative; display: inline-block; font-style: normal;
   line-height: 1. NSH 里是个相对定位的 View，好让 exhaust / confetti 挂在它上面。 */
const P_STYLE: ViewStyle = { position: "relative" };

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════════
   [Pally] 仓库没有 .css 文件；下面是原 CSS 的注释，规则逐条翻成下面的
   style 对象。NSH 没有自定义属性、`@keyframes` 注册、`color-mix()`、
   `::after`、`[data-*]` 选择器与 `animation` 自定义曲线：
     · 11 个 @keyframes → 上面的 MotionFrame[]（offset = CSS 百分比）；
     · `::after` 的 exhaust → Emo 里真实的一个小 View；
     · `color-mix(..., transparent)` → rgba(三个裸数字, alpha)；
     · `[data-stroke="on"]` / `[data-theme="dark"]` / `[data-fill="dark"]`
       → 组件自己根上的局部 prop（stroke / dark），不设全局开关；
     · `.rxn-who` / `.rxn-face` 这组规则在原 JSX 里没有对应标记（未渲染的
       历史规则），注释原样保留，不造无主视图。 */

/* ══ Emoji reactions ═════════════════════════════════════ */
/* .rxn {
     position: relative;
     width: 300px;
     the pill needs room above the row; the message gives it.
        No left inset: at 16px the message fills the 300px frame
        itself, so the block sits in the middle of its card while
        everything in it stays left-aligned
     padding: 8px 0 0 0;
     font-family: var(--font-ui);
     color: var(--fill-on, var(--ink));} */
/* the name and time on their own line, then the message as
   a pill that hugs its words */
/* .rxn-msg { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
   .rxn-who { display: flex; align-items: center; gap: 8px; padding-left: 4px;
              font-size: 12px; letter-spacing: 0em; }
   .rxn-face { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; }
   .rxn-who b { font-weight: 500; }
   .rxn-who span { color: color-mix(in srgb, var(--fill-on, #17181a) 52%, var(--fill-slab, #ffffff)); } */
/* the message's pill, and the picker it turns into: the surface is
   this, its width and corner sprung by the component */
/* .rxn-morph { position: relative; display: flex; align-items: center;
   justify-content: center; background: var(--fill-slab, var(--card));
   border-radius: var(--rxn-r); }
   [data-stroke="on"] .rxn-morph { box-shadow: 0 0 0 1px var(--pane-edge); } */
/* .rxn-text { display: block; width: max-content; padding: 0 20px;
   font-size: 16px; line-height: 22px; white-space: nowrap;
   transform-origin: 50% 50%; letter-spacing: -0.01em; } */
/* .rxn-row { position: relative; display: flex; flex-wrap: wrap;
   align-items: center; gap: 8px; min-height: 36px; margin-top: 8px; } */
/* .rxn-chip { display: flex; align-items: center; gap: 8px; height: 36px;
   padding: 0 16px 0 12px; border: 0; border-radius: 999px;
   background: var(--fill-slab, var(--card)); color: inherit; font: inherit;
   font-size: 14px; font-weight: 500; cursor: pointer;
   transition: background-color 160ms ease, box-shadow 160ms ease;
   letter-spacing: -0.01em; } */
/* the ones you are in carry a coloured edge — the fill stays the
   chip's own */
/* .rxn-chip[data-mine] { background: var(--fill-slab, var(--card));
   box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--signal, #2231dd) 35%, transparent);
   color: var(--signal, #2231dd); } */
/* the signal blue is too deep on a dark chip: a lighter blue there */
/* [data-theme="dark"] .rxn-chip[data-mine],
   [data-fill="dark"] .rxn-chip[data-mine] { color: #8c9bff;
   box-shadow: inset 0 0 0 1px rgba(140, 155, 255, 0.4); }
   [data-theme="dark"] [data-fill="light"] .rxn-chip[data-mine] {
   color: var(--signal, #2231dd);
   box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--signal, #2231dd) 35%, transparent); } */
/* .rxn-chip-e { font-size: 20px; line-height: 1; transition: opacity 160ms ease;
   letter-spacing: -0.02em; }
   .rxn-chip-e[data-landing] { opacity: 0; } */
/* ── each emoji's own arrival ─────────────────────────────── */
/* .rxn-p { position: relative; display: inline-block; font-style: normal; line-height: 1; } */
/* .rxn-p[data-play][data-k="launch"] { animation: rxn-launch 640ms cubic-bezier(0.3, 1.2, 0.4, 1); } */
/* its exhaust: a small puff left behind under it */
/* .rxn-p[data-play][data-k="launch"]::after { content: ""; position: absolute;
   left: 20%; top: 70%; width: 7px; height: 7px; border-radius: 50%;
   background: color-mix(in srgb, var(--fill-on, #17181a) 20%, transparent);
   animation: rxn-puff 520ms ease-out forwards; } */
/* .rxn-p[data-play][data-k="flicker"] { animation: rxn-flicker 620ms ease-out; }
   .rxn-p[data-play][data-k="confetti"] { animation: rxn-pop 420ms cubic-bezier(0.3, 1.6, 0.4, 1); }
   .rxn-bits { position: absolute; left: 50%; top: 50%; pointer-events: none; }
   .rxn-bits b { position: absolute; width: 3px; height: 3px; margin: -1.5px;
   border-radius: 1px; background: var(--c);
   animation: rxn-bit 560ms cubic-bezier(0.2, 0.8, 0.3, 1) forwards; }
   .rxn-p[data-play][data-k="glance"] { animation: rxn-glance 700ms ease-in-out; }
   .rxn-p[data-play][data-k="tick"] { animation: rxn-tick 460ms cubic-bezier(0.3, 1.6, 0.4, 1); }
   .rxn-p[data-play][data-k="beat"] { animation: rxn-beat 620ms ease-in-out; }
   .rxn-p[data-play][data-k="nod"] { animation: rxn-nod 520ms cubic-bezier(0.3, 1.4, 0.4, 1);
   transform-origin: 50% 90%; }
   .rxn-p[data-play][data-k="laugh"] { animation: rxn-laugh 560ms ease-in-out; }
   .rxn-p[data-play][data-k="wow"] { animation: rxn-wow 520ms cubic-bezier(0.3, 1.5, 0.4, 1);
   transform-origin: 50% 100%; }
   .rxn-p[data-play][data-k="droop"] { animation: rxn-droop 700ms ease-in-out;
   transform-origin: 50% 100%; }
   .rxn-p[data-play][data-k="bow"] { animation: rxn-bow 620ms ease-in-out;
   transform-origin: 50% 100%; } */
/* @media (prefers-reduced-motion: reduce) {
     .rxn-p[data-play], .rxn-p[data-play]::after, .rxn-bits b { animation: none; }
   } */
/* .rxn-count { display: inline-flex; font-variant-numeric: tabular-nums; }
   .rxn-col { display: inline-block; height: 1.4em; overflow: hidden; line-height: 1.4em; }
   .rxn-strip { display: flex; flex-direction: column;
     transition: transform 220ms cubic-bezier(0.24, 1.34, 0.38, 1); }
   .rxn-strip > span { height: 1.4em; }
   .rxn-add-wrap { display: flex; } */
/* .rxn-add { display: grid; place-items: center; width: 36px; height: 36px;
   padding: 0; border: 0; border-radius: 999px;
   background: var(--fill-slab, var(--card));
   color: color-mix(in srgb, var(--fill-on, #17181a) 52%, var(--fill-slab, #ffffff));
   cursor: pointer;
   a finger holds and slides from here: no scroll, no text
      selection, no system menu getting in the way
   touch-action: none; user-select: none; -webkit-user-select: none;
   -webkit-touch-callout: none;
   transition: color 160ms ease, scale 160ms cubic-bezier(0.24, 1.34, 0.38, 1); }
   .rxn-add:hover, .rxn-add[aria-expanded="true"] { color: var(--fill-on, var(--ink)); scale: 1.06; } */
/* the pill floats above the row, from the row's start, so it
   never runs off the block whatever the chips have pushed the
   button to */
/* the emoji row, laid inside the message's pill once it has opened */
/* .rxn-pill { position: absolute; z-index: 5; left: 0; top: 0;
   display: flex; align-items: center;
   the same 6px round the row on every side — the emoji's own
      box is its glyph, so the air above and below is the padding
      and nothing else
   padding: 8px; } */
/* .rxn-emo { display: grid; place-items: center; width: 34px; height: 30px;
   padding: 0; border: 0; background: transparent; cursor: pointer; }
   .rxn-emo span { display: block; font-size: 20px; line-height: 1;
   transform: scale(var(--s, 1)); transform-origin: 50% 90%;
   still one at a time, but it eases up to size and back with a
      soft settle rather than snapping
   transition: transform 220ms cubic-bezier(0.24, 1.34, 0.38, 1);
   letter-spacing: -0.02em; } */
/* .rxn-tip { position: absolute; bottom: calc(100% + 10px); translate: -50% 0;
   padding: 4px 8px; border-radius: 6px; background: var(--slab, #17181a);
   color: var(--on-slab, #fff); font-size: 11px; font-weight: 400;
   white-space: nowrap; pointer-events: none; letter-spacing: 0em; } */
/* .rxn-fly { position: absolute; z-index: 6; left: 0; top: 0;
   width: 24px; height: 24px; margin: -12px 0 0 -12px;
   display: grid; place-items: center; font-size: 16px;
   pointer-events: none; letter-spacing: -0.01em; } */

/* the reaction on its way: an arc from the pill to its chip */
/* [Pally] framer 的 x/y/scale/rotate 三段 keyframes + times[0,0.45,1]
   → createMotion 的 MotionFrame[]（offset 就是 times），`onAnimationComplete`
   是 play() 的 Promise.then。这个子组件每次飞行新建，故 motion 的初始位
   就是本次 pick 的 (fx, fy)。 */
function FlyingEmoji(props: { f: Flight; onLand: () => void; still: boolean }) {
  const f = props.f;
  const m = createMotion({ initial: { translateX: f.fx, translateY: f.fy, scale: 1.4, rotate: 0 } });
  effect(() => {
    if (props.still) { props.onLand(); return; }
    void m.play({
      duration: 600, easing: [0.35, 0, 0.3, 1],
      keyframes: [
        { offset: 0, translateX: f.fx, translateY: f.fy, scale: 1.4, rotate: 0 },
        { offset: 0.45, translateX: (f.fx + f.tx) / 2, translateY: Math.min(f.fy, f.ty) - 46, scale: 1.25, rotate: -14 },
        { offset: 1, translateX: f.tx, translateY: f.ty, scale: 1, rotate: 0 },
      ] satisfies MotionFrame[],
    }).then(() => props.onLand());
  });
  return (
    <View
      accessibilityElementsHidden
      style={[
        {
          position: "absolute", zIndex: 6, left: 0, top: 0, width: 24, height: 24,
          marginTop: -12, marginLeft: -12, alignItems: "center", justifyContent: "center",
          pointerEvents: "none",
        },
        m.style,
      ]}
    >
      <Text style={{ fontSize: 16, letterSpacing: -0.16 }}>{f.e}</Text>
    </View>
  );
}

/* [Pally] 原 `AnimatePresence` 里每颗 emoji 的 initial/animate（0.02+i*0.018s
   错峰）用同一颗共享 spring 之外的一次性 createMotion 落地，时长取 quick。 */
function useEntrances(count: number, open: () => boolean, still: boolean, ms: number) {
  const motions = Array.from({ length: count }, () => createMotion({ initial: { opacity: 0, translateY: 8, scale: 0.5 } }));
  effect(() => {
    if (open() && !still) {
      motions.forEach((m, i) => void m.play({
        duration: ms, easing: EASE_ARRIVAL, delay: (0.02 + i * 0.018) * 1000,
        keyframes: { opacity: [0, 1], translateY: [8, 0], scale: [0.5, 1] },
      }));
    } else motions.forEach((mm) => mm.reset());
  });
  return motions;
}

const EASE_ARRIVAL: Easing = [0.25, 0.8, 0.25, 1];

/* ── the pill's own markup, kept in a child so the entrances are created once ── */
function Picker(props: {
  emo: { e: string; label: string }[];
  open: () => boolean; still: boolean; ms: number;
  on: () => number; swell: (i: number) => number;
  onMove: (pageX: number) => void; onLeave: () => void;
  onPick: (e: string, node: ViewRef) => void;
  nodes: Map<number, ViewRef>;
  pillRef: (node: ViewRef) => void;
  RXN_SLAB: string; RXN_ON_SLAB: string;
}) {
  const entrances = useEntrances(props.emo.length, props.open, props.still, props.ms);
  return (
    <View
      ref={props.pillRef}
      onMouseMove={(e) => props.onMove(e.pagePosition.x)}
      onMouseLeave={props.onLeave}
      style={{
        position: "absolute", zIndex: 5, left: 0, top: 0,
        flexDirection: "row", alignItems: "center", padding: 8,
      }}
    >
      <Each of={props.emo} key={(m, i) => i}>
        {(m, index) => (
          <View
            ref={(node) => props.nodes.set(index(), node)}
            role="menuitem"
            accessibilityLabel={m().label}
            onPress={() => props.onPick(m().e, props.nodes.get(index())!)}
            style={[
              {
                width: EMO, height: 30, alignItems: "center", justifyContent: "center",
                scale: props.swell(index()), transformOrigin: "50% 90%",
                transitionProperty: "transform", transitionDuration: 220,
                transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
              },
              entrances[index()].style,
            ]}
          >
            <Emo e={m().e} play={index() === props.on() && props.open()} still={props.still} />
          </View>
        )}
      </Each>
      <If when={props.on() >= 0}>
        <View
          style={{
            position: "absolute", bottom: "100%", marginBottom: 10,
            left: 6 + props.on() * EMO + EMO / 2, translate: "-50% 0",
            paddingTop: 4, paddingBottom: 4, paddingLeft: 8, paddingRight: 8,
            borderRadius: 6, backgroundColor: props.RXN_SLAB, pointerEvents: "none",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "400", color: props.RXN_ON_SLAB }}>{props.emo[props.on()].label}</Text>
        </View>
      </If>
    </View>
  );
}
/* ══ the component ═════════════════════════════════════════════════════════
   [Pally] framer-motion 的 `motion.*` + `AnimatePresence` + `layout` 在 NSH
   里由三层落地：布局变化（chips 增删 / 药丸变宽）走 LayoutAnimation；
   逐帧的 width / corner / opacity 走那颗共享 spring 的 signal；
   fly / 入场这类一次性曲线走 createMotion。`onAnimationComplete` 是
   `play()` 的 Promise。度量走 ViewRef.measure()（异步，返回 pagePosition），
   不再有 getBoundingClientRect / offsetWidth / document 捕获监听。 */

export function EmojiReactions(props: {
  /* how much the emoji under the pointer swells, 0..100 */
  magnify?: number;
  /* how springy the pill and the landings are, 0..100 */
  bounce?: number;
  set?: string;
  corner?: number;
  /* [Pally] 原 CSS 的 `[data-stroke="on"]` / `[data-theme="dark"]` /
     `[data-fill="dark"]` 是 Bencho 的全局开关；Pally 没有，收在组件自己的根上，
     不进全局。 */
  stroke?: boolean;
  dark?: boolean;
} = {}) {
  const magnify = props.magnify ?? 50;
  const bounce = props.bounce ?? 45;
  const corner = props.corner ?? 20;
  const stroke = props.stroke ?? true;
  const dark = props.dark ?? false;
  const still = stillness();
  const emo = SETS[props.set ?? "Work"] ?? SETS.Work;

  const chips = signal<Chip[]>(START);
  const open = signal(false);
  const hx = signal<number | null>(null);
  const flight = signal<Flight | null>(null);
  /* the chip that has just been landed on, for its squash */
  const landed = signal<string | null>(null);
  const pending = { current: null as { e: string; fx: number; fy: number } | null };
  const root = signal<ViewRef | null>(null);
  const pill = signal<ViewRef | null>(null);
  const morph = signal<ViewRef | null>(null);
  const addWrap = signal<ViewRef | null>(null);
  const textW = signal(0);
  const shut = { current: 0 };
  let holdTimer = 0;
  const sliding = signal(false);
  const held = signal(false);
  const suppressClick = { current: false };

  effect(() => () => { clearTimeout(shut.current); clearTimeout(holdTimer); });

  const spring = { type: "spring" as const, bounce: (bounce / 100) * 0.55, duration: 0.42 };
  /* the message turning into the picker is quicker than a landing:
     it answers a press, so it should feel immediate */
  const quick = { type: "spring" as const, bounce: (bounce / 100) * 0.45, duration: 0.22 };
  /* [Pally] NSH 的内建布局动画只收时长，没有 bounce；用 spring 的
     duration 做回落时长，保持「弹一下」的节奏。减弱动效时不配置。 */
  const settle = () => {
    if (still) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(Math.round(spring.duration * 1000), "spring"));
  };
  /* [Pally] spring / quick 的 bounce 与 duration 原样保留；NSH 的 springOf
     以 0..100 的 tune 映射同一条 stiffness/decay 曲线，quick 用在药丸，
     spring 用在落地。 */
  const morphU = useSpring(() => (open() ? 100 : 0), () => bounce, still);

  /* ── opening and closing the pill ──────────────────────────
     A mouse CLICKS the button to open it and clicks again, or
     anywhere else, to shut it; passing over the button does
     nothing. A finger HOLDS the button: after a beat the pill
     opens, and without lifting the finger slides along it, the
     emoji under it swelling, and lifts on the one it wants — or
     off the pill, which picks nothing. A quick tap still toggles
     it, for anybody who does not know to hold. */
  /* [Pally] NSH 没有 document 捕获监听；Overlay.onPressOutside 是仓库里
     同一语义的挂法（见 kit.tsx 的 KitPopover / COMPAT C-8）。触屏长按走
     onLongPress，滑动走 PanResponder（没有 setPointerCapture / pointerdown）。 */
  const show = () => {
    clearTimeout(shut.current);
    if (!open()) { settle(); open.set(true); }
  };
  const hide = (ms = 0) => {
    clearTimeout(shut.current);
    shut.current = setTimeout(() => {
      settle();
      open.set(false); hx.set(null);
    }, ms);
  };

  /* a point on the page, in the block's own pixels */
  const local = async (node: ViewRef | null) => {
    const b = await root()?.measure();
    const m = await node?.measure();
    if (!b || !m) return null;
    return {
      x: m.pagePosition.x + m.bounds.size.width / 2 - b.pagePosition.x,
      y: m.pagePosition.y + m.bounds.size.height / 2 - b.pagePosition.y,
    };
  };

  /* where a finger is along the pill, in the pill's own pixels */
  const along = async (pageX: number) => {
    const b = await pill()?.measure();
    if (!b) return null;
    const x = pageX - b.pagePosition.x;
    return x < 0 || x > b.bounds.size.width ? null : x;
  };

  /* ── picking ───────────────────────────────────────────── */
  const pick = async (e: string, from: ViewRef | null) => {
    const at = await local(from);
    open.set(false);
    hx.set(null);
    const had = chips().find((c) => c.e === e);
    if (had?.mine) { return; }
    pending.current = { e, fx: at?.x ?? 0, fy: at?.y ?? 0 };
    settle();
    chips.update((l) => had
      ? l.map((c) => (c.e === e ? { ...c, n: c.n + 1, mine: true, landing: !still } : c))
      : [...l, { e, n: 1, mine: true, landing: !still }]);
  };

  /* the chip is laid out now: measure where the emoji lands and
     send the copy there */
  /* [Pally] 原 useLayoutEffect([chips]) 改成 effect 追踪 chips()；
     querySelector(`[data-emoji=...] .rxn-chip-e`) 换成 ViewRef 字典。 */
  const chipE = new Map<string, ViewRef>();
  effect(() => {
    const l = chips();
    const p = pending.current;
    if (!p || still) { pending.current = null; return; }
    const node = chipE.get(p.e);
    if (!node) { pending.current = null; return; }
    pending.current = null;
    void local(node).then((to) => {
      if (!to) { chips.update((x) => x.map((c) => (c.e === p.e ? { ...c, landing: false } : c))); return; }
      flight.set({ e: p.e, fx: p.fx, fy: p.fy, tx: to.x, ty: to.y });
    });
    void l;
  });

  const land = () => {
    const f = flight();
    flight.set(null);
    if (!f) return;
    chips.update((l) => l.map((c) => (c.e === f.e ? { ...c, landing: false } : c)));
    landed.set(f.e);
    setTimeout(() => landed.update((x) => (x === f.e ? null : x)), 700);
  };

  /* ── pressing a chip: in, or out ───────────────────────── */
  const press = (e: string) => {
    hide();
    /* joining a chip plays its emoji's arrival —— state read BEFORE the update,
       the way the source's render-time `chips.find` does. */
    const c = chips().find((x) => x.e === e);
    settle();
    chips.update((l) => l
      .map((x) => (x.e !== e ? x : x.mine ? { ...x, n: x.n - 1, mine: false } : { ...x, n: x.n + 1, mine: true }))
      .filter((x) => x.n > 0));
    if (c && !c.mine) {
      landed.set(e);
      setTimeout(() => landed.update((x) => (x === e ? null : x)), 700);
    }
  };

  /* which emoji the pointer is on — that one is big, every other
     one is its own size. No falloff into the neighbours: a
     reaction is one choice, so it is one emoji or another, never
     a smear between them */
  const on = () => hx() === null ? -1 : clamp(Math.floor((hx()! - 6) / EMO), 0, emo.length - 1);
  /* a gentle lift, not a balloon: 1.17 at the default, 1.34 at the top of Magnify */
  const swell = (i: number) => (i === on() && !still ? 1 + (magnify / 100) * 0.34 : 1);

  const r = Math.max(0, corner);
  const u = () => clamp(morphU() / 100, 0, 1);
  const pillW = EMO * emo.length + 12;
  const width = () => textW() + (pillW - textW()) * u();
  const radius = () => r + (24 - r) * u();
  const fontUi = RXN.fontUi ? { fontFamily: RXN.fontUi } : {};
  const hairline = `0 0 0 1px ${RXN.paneEdge}`;
  /* [Pally] `color-mix(in srgb, var(--signal) 35%, transparent)` →
     rgba(三个裸数字, 0.35)；dark 分支用原 CSS 的浅蓝（局部常量）。 */
  const mineEdge = dark
    ? "inset 0 0 0 1px rgba(140, 155, 255, 0.4)"
    : `inset 0 0 0 1px rgba(${SIGNAL_RGB}, 0.35)`;
  const mineInk = dark ? "#8c9bff" : RXN.signal;

  const onPillMove = (pageX: number) => { void along(pageX).then((x) => hx.set(x)); };
  const onAddDown = () => {
    const touch = platform.os === "ios" || platform.os === "android";
    held.set(touch);
    if (!touch) return;
    clearTimeout(holdTimer);
    sliding.set(false);
    holdTimer = setTimeout(() => { sliding.set(true); show(); }, 260);
  };
  const onAddUp = (pageX: number) => {
    if (!held()) return;
    clearTimeout(holdTimer);
    if (sliding()) {
      /* lifted: on an emoji picks it, anywhere else lets go */
      sliding.set(false);
      suppressClick.current = true;
      void along(pageX).then((x) => {
        const i = x === null ? -1 : Math.floor((x - 6) / EMO);
        const node = i >= 0 ? emoNodes.get(i) ?? null : null;
        if (node && emo[i]) void pick(emo[i].e, node);
        else hide();
      });
      return;
    }
    /* a quick tap: toggle */
    if (open()) hide(); else show();
  };

  const emoNodes = new Map<number, ViewRef>();
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => { onAddDown(); onPillMove(e.pageX); },
    onPanResponderMove: (e) => { if (sliding()) onPillMove(e.pageX); },
    onPanResponderRelease: (e) => onAddUp(e.pageX),
    onPanResponderTerminate: (e) => onAddUp(e.pageX),
  });


  return (
    <View
      ref={(node) => root.set(node)}
      testID="rxn"
      /* .rxn —— the box is 300 across with 8 of air above; no left inset. */
      style={{
        position: "relative", width: 300, paddingTop: 8,
        ...fontUi,
      }}
    >
      {/* the message, and the picker it turns into: one pill whose
          width and corner spring between the two */}
      <View style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
        <View
          ref={(node) => morph.set(node)}
          style={{
            position: "relative", flexDirection: "row", alignItems: "center",
            justifyContent: "center", width: width(), height: 48,
            borderRadius: radius(), backgroundColor: fill(),
            ...(stroke ? { boxShadow: hairline } : {}),
          }}
        >
          <Text
            onLayout={({ bounds }) => textW.set(bounds.size.width)}
            style={{
              width: "max-content", paddingLeft: 20, paddingRight: 20,
              fontSize: 16, lineHeight: 22, letterSpacing: -0.16,
              color: onFill(), opacity: 1 - u(), filter: `blur(${4 * u()}px)`,
              scale: 1 - 0.04 * u(), transformOrigin: "50% 50%",
            }}
          >
            Shipped the new onboarding flow
          </Text>
          <If when={open() || u() > 0.01}>
            <Picker
              emo={emo}
              open={open}
              still={still}
              ms={Math.round(quick.duration * 1000)}
              on={on}
              swell={swell}
              onMove={onPillMove}
              onLeave={() => hx.set(null)}
              onPick={(e, node) => void pick(e, node)}
              nodes={emoNodes}
              pillRef={(node) => pill.set(node)}
              RXN_SLAB={RXN.slab}
              RXN_ON_SLAB={RXN.onSlab}
            />
          </If>
        </View>
      </View>

      <View
        style={{
          position: "relative", flexDirection: "row", flexWrap: "wrap",
          alignItems: "center", gap: 8, minHeight: 36, marginTop: 8,
        }}
      >
        <Each of={chips()} key={(c) => c.e}>
          {(c) => (
            <View
              role="button"
              accessibilityLabel={`${c().e} ${c().n}`}
              accessibilityState={{ pressed: c().mine }}
              onPress={() => press(c().e)}
              activeStyle={{ scale: 0.92 }}
              style={{
                flexDirection: "row", alignItems: "center", gap: 8,
                height: 36, paddingLeft: 12, paddingRight: 16,
                borderRadius: 999, backgroundColor: fill(),
                ...(c().mine ? { boxShadow: mineEdge } : {}),
                transitionProperty: "colors, shadow", transitionDuration: 160,
              }}
            >
              <View
                ref={(node) => chipE.set(c().e, node)}
                style={{
                  opacity: c().landing ? 0 : 1,
                  transitionProperty: "opacity", transitionDuration: 160,
                }}
              >
                <Emo e={c().e} play={landed() === c().e} still={still} />
              </View>
              <Count n={c().landing ? c().n - 1 : c().n} ink={c().mine ? mineInk : onFill()} />
            </View>
          )}
        </Each>
        <View ref={(node) => addWrap.set(node)} style={{ flexDirection: "row" }} {...pan.panHandlers}>
          <View
            role="button"
            accessibilityLabel="Add a reaction"
            accessibilityState={{ expanded: open() }}
            onPress={() => {
              /* a touch was handled on the way up */
              if (suppressClick.current) { suppressClick.current = false; return; }
              if (open()) hide(); else show();
            }}
            hoverStyle={{ scale: 1.06 }}
            activeStyle={{ scale: 0.92 }}
            style={{
              width: 36, height: 36, alignItems: "center", justifyContent: "center",
              borderRadius: 999, backgroundColor: fill(),
              scale: open() ? 1.06 : 1,
              userSelect: "none",
              transitionProperty: "colors, transform", transitionDuration: 160,
            }}
          >
            <RxnIcons
              name="face-slightly-smiling-plus"
              size={18}
              weight={2}
              color={open() ? onFill() : mutedInk}
            />
          </View>
        </View>
      </View>

      <If when={!!flight()}>
        <FlyingEmoji f={flight()!} onLand={land} still={still} />
      </If>

      {/* a press anywhere outside the button and the pill shuts it */}
      {/* [Pally] 原 document 捕获监听 → Overlay.onPressOutside，锚在整块 .rxn，
         所以块内（药丸 / 按钮 / chips）不算外部；chips 的 press() 里也主动 hide。 */}
      <If when={open()}>
        <Overlay
          anchor={root() ?? null}
          placement="bottom"
          align="start"
          offset={0}
          onPressOutside={() => hide()}
          onCancel={() => hide()}
          style={{ width: 0, height: 0, pointerEvents: "none" }}
        >
          <View />
        </Overlay>
      </If>
    </View>
  );
}

/* 画廊示例：把三个 set 做成可切换的一行，证明 set prop 是真的。 */
export function EmojiReactionsDemo() {
  const which = signal("Work");
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {["Work", "Classic", "Hearts"].map((name) => (
          <View
            role="button"
            accessibilityLabel={`${name} set`}
            onPress={() => which.set(name)}
            style={{
              paddingTop: 6, paddingBottom: 6, paddingLeft: 12, paddingRight: 12,
              borderRadius: 999,
              backgroundColor: which() === name ? color.primary : color.card,
              /* [Pally] color 是 TextStyle，不是 ViewStyle；文字色在下面的 Text 上。 */
            }}
          >
            <Text style={{ fontSize: 12, color: which() === name ? color.primaryForeground : color.foreground }}>{name}</Text>
          </View>
        ))}
      </View>
      <EmojiReactions set={which()} />
    </View>
  );
}

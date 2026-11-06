// OneTimeCode —— 从 Bencho 的 One-time code 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`（返回 cleanup），
//     `useRef` → 普通可变对象，`useState` 的 `setTick` 折进一个 `frame` 信号
//     （既带本帧时间、也负责逐帧重算），rAF / setTimeout / performance.now 是
//     NSH QuickJS 的全局，`reduceMotion` 代替 `window.matchMedia`。
//  2. 没有 framer-motion，也不装 `lucide-react`：画廊没有 package.json，且
//     AGENTS.md 铁律 3 / 7 禁 react 与第二个 JS 运行时。勾选图标取仓库已生成的
//     lucide 1.62.0 全量表（`shared/components/src/icons-data.ts`）里的 `check`，
//     经 `createIcons` 画（Canvas + Path2D / 苹果宿主走 SF Symbol）。
//  3. 没有输入 DOM：原生 `<Input>`（nsh/base）盖在整行上、透明、隐藏原生光标，
//     `autoComplete="one-time-code"` / `keyboardType="numeric"` / `maxLength`
//     / `onFocus` / `onBlur` 全是 NSH 原生能力；`ref.focus()` / `ref.blur()`
//     代替 `input.current?.focus()`。`data-1p-ignore` 等密码管理器属性没有对应项，
//     NSH 原生输入框也不会渲染浏览器密码管理器徽标，原注释保留。
//  4. 没有 SVG 滤镜：NSH 没有 `<svg><defs>`、没有 `url(#…)` 滤镜引用，也没有
//     `useId`。原 `feGaussianBlur + feColorMatrix` 的「模糊 + alpha 门槛」
//     翻成相邻两格之间长出的同色圆角桥（见 GOO / neckHeight）：用同一个 blur
//     作门槛距离，gap 收窄时桥升高，就是滤镜判定「够近了，算一个」的那个决定。
//     文字一律不进这一层，与原注释「goo 绝不能碰字形」一致。
//  5. 没有样式表：仓库 0 个 .css 文件，所有样式是内联 `style` 对象。下面
//     「the stylesheet, translated」段原样保留原 CSS 的全部注释与规则，逐条翻成
//     ViewStyle / TextStyle / InputStyle；`@keyframes` → `createMotion` +
//     MotionFrame / `createAnimatedValue.keyframes`，`@media (reduced motion)` →
//     `still` 分支，`[data-phase]` / `[data-on]` 选择器 → 组件内直接读 `phase()`。
//  6. 五个 Bencho 设计令牌映射到 Pally 自己的令牌（见 OTP_T），没有对应项的只在
//     本文件内定义，不写进 `tokens.ts`，不进全局。本批令牌**没有以 -rgb 结尾的**，
//     原 CSS 也不拼 rgba()；若以后要拼，仓库口径是「三个裸数字」（见
//     ActionNode.tsx 的 `inkRgb` / EmojiReactions.tsx 的 `INK_RGB`）。
//  7. 不进生产路径：与同一批 Bencho 复刻并列放在 `apps/gallery/src/`。
//     没有独立页（2026-11-06 人工指示与套件 InputOTP 两页合一）—— `OneTimeCodeDemo`
//     挂在套件 InputOTP 页（kit-input-otp / m-input-otp）页尾的「动效变体」块。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import {
  Text, View, createAnimatedValue, createMotion, effect, reduceMotion, signal,
  type Easing, type InputRef, type InputStyle, type MotionFrame, type MotionSpec,
  type TextStyle, type ViewStyle,
} from "nsh";
import { Input } from "nsh/base";
import { color } from "../../../shared/components/src/kit/tokens";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";
/* [Pally] 「one spring, for everything that settles」在 Pally 的真源是
   `./ActionNode` 导出的 springOf / useSpring / clamp。这里只复用 clamp：
   本块的 caret / merge 两颗弹簧是原实现按帧积分的写法，照抄其数值即可。 */
import { clamp } from "./ActionNode";

/* ══ One-time code ════════════════════════════════════════
   Six small cells and a caret. Digits rise into their cells;
   a right code draws the cells together until they fuse into
   one capsule that says so, and a wrong one sends a shiver
   down the row and drains the digits out.

   ── SIX CELLS, ONE FIELD ────────────────────────────────
   The same call the sign-in sheet makes, for the same reasons:
   six real inputs break paste, autofill from the notification,
   backspace and screen readers. So there is one invisible
   input over the row and the cells are drawn underneath it.

   ── THE MERGE IS THE GOO'S ──────────────────────────────
   The cells sit under a blur-and-threshold filter, far enough
   apart that it never bridges them. Verifying slides them to
   the middle while a capsule grows out of the same point: as
   they close, the filter joins them, and what is left is one
   shape. Nobody draws the in-between — it is the filter
   deciding when two things are close enough to be one.

   ── THE ANSWER IS A KNOB ────────────────────────────────
   A code nobody on the wall can know is not a demonstration.
   Accept and Reject are the two things the component does
   with a full row, so the panel picks which one you see. */

/* ── inlined from lab/motionkit ──────────────────────── */
/* ══ liquid ═══════════════════════════════════════════════
   Shared parts for the Framer Motion layer: one spring, one
   goo filter, one velocity→skew binding.

   ── why the filter is a hook ────────────────────────────
   The filter is embedded in each component's own return, but
   its id CANNOT be a literal. Every block here renders twice
   at once — once in the wall card, once in the detail overlay
   — and duplicate SVG ids do not scope, they collide: the
   second instance silently steals the first one's filter.
   useId() gives each mount its own name.

   ── what the goo can and cannot do ──────────────────────
   This is feGaussianBlur + feColorMatrix, not a shader. The
   matrix multiplies alpha by `cut` and subtracts half of it,
   so alpha below 0.5 lands on zero and everything above 0.536
   is fully opaque. That hard edge is what fuses nearby shapes
   into one blob — and it is also why this must never touch
   text: glyph antialiasing lives entirely below 0.5, so type
   under this filter loses its edges and then itself. */

/* useId yields ":r0:" — legal in an id attribute but not in
   a url(#…) reference, so strip the colons. */
/* [Pally] NSH 没有 SVG `<defs>` / `<filter>` 元素、没有 `url(#…)` 引用，也没有
   `useId`；组件同时渲染两份也不会有 SVG id 互相抢的问题（没有全局 id 可抢）。
   原 hook 返回 `{ id, url, goo }` 在这里换成下面这个「同色桥」：
   `blur` 就是门槛距离，`cut` 只决定门槛有多陡，用 `smooth()` 表达同一件事。
   `useGoo(3, 24)` 的两个数照抄。 */
const GOO = { blur: 3, cut: 24 } as const;
/** 相邻两格之间的桥高：gap 小于 2*blur 才长出来，越近越高。 */
const neckHeight = (gap: number, height: number) => {
  const reach = 2 * GOO.blur;
  return gap <= 0 ? 0 : gap >= reach ? 0 : height * smooth(reach, 0, gap);
};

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
/* [Pally] `window.matchMedia` → NSH 的 `reduceMotion()`
   （见 shared/components/src/kit/motion.ts），仓库的「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();

/* how long a cell takes to swell and settle when a digit lands */
const POP_MS = 260;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

/* a cell, and the air between two */
const W = 36;
const H = 44;
const G = 7;
/* the capsule a right code becomes */
const CAP = 128;
/* [Pally] 行高直接用 H（44），不另立一个重复常量。 */
/* ── the merge is a SPRING, not a tween ─────────────────
   It was a 560ms ease-in-out, which arrived and stopped. A
   spring a little under critical lets the capsule run past its
   size and come back — stretching long and thin on the way out
   and settling round — which is what makes the fuse read as
   liquid rather than as boxes sliding. Per frame at 60Hz, from
   a stiffness and a damping ratio, as spring.ts does. */
const MERGE = (() => {
  const k = 0.075;
  const zeta = 0.42;
  return { k, d: 1 - 2 * zeta * Math.sqrt(k) };
})();
const SHAKE_MS = 620;

type Phase = "type" | "check" | "ok" | "no";

/* ── Bencho's five undeclared custom properties ───────────────────────────
   The source stylesheet reads these and never defines them. NSH has no CSS
   custom properties at all, so `var(--a, var(--b))` has to be resolved here.
   Every one of them is mapped to a token this project already uses for the
   same job; the one with no equivalent (--font-ui) is defined **locally, in
   this file** (the component's own root), and is not exported or added to
   `tokens.ts`.

     --card        → color.card             #f1f1f1   (--color-fd-card, card ground / fallback)
     --fill-slab   → color.popover          #fafafa  (--color-fd-popover, raised surface)
     --fill-on     → color.cardForeground   #0a0a0a  (--color-fd-card-foreground, ink on a card)
     --font-ui     → (no equivalent)       undefined Pally has no UI-font token; NSH draws
                                                     the host's system UI face when fontFamily
                                                     is unset. Defined here as "don't set it".
     --ink         → color.foreground       #0a0a0a  (--color-fd-foreground, primary ink)

   [Pally] 本批令牌没有以 -rgb 结尾的，原 CSS 也不拼 rgba()；`MONO = "monospace"`
   只服务代码/探针文字，不是 UI 字族，故不拿来顶 --font-ui。NSH 的 `fontFamily`
   属于 TextStyle，本块的根上没有文字，不写 fontFamily 就不会把新令牌漏到全局。

   `fill()` / `onFill()` 就是 `var(--fill-slab, var(--card))` /
   `var(--fill-on, var(--ink))`：--card 与 --ink 仍是兜底，与原 CSS 一致。 */
const OTP_T = {
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  /* 本地定义：没有 UI 字体令牌，就不写 fontFamily，交给 NSH 宿主系统字体。 */
  fontUi: undefined as string | undefined,
  ink: color.foreground,
} as const;
const fill = () => OTP_T.fillSlab ?? OTP_T.card;
const onFill = () => OTP_T.fillOn ?? OTP_T.ink;
/* CSS 里写死的拒绝红，不是设计令牌，照抄不动。 */
const REJECT = "#e5484d";

/* [Pally] `<Check size={14} strokeWidth={2} />` → 仓库自有的 lucide 数据表 +
   createIcons；名字 `check` 在 icons-data.ts 里（"M20 6 9 17l-5-5"）。 */
const OtpIcons = createIcons({ check: ICONS.check });

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面是原 CSS 的
   全部注释与规则，逐条翻成下面的 style 对象。NSH 没有 CSS 自定义属性、
   `[data-*]` 选择器、`@media` 与 `animation` 自定义曲线；对应处用 OTP_T、
   直接读 `phase()`、`still` 分支与 `createMotion` 落地。类名只作索引。 */

/* ── the goo's defs hold nothing you can see ────────────────
   `useGoo` renders an <svg> carrying a <defs> and nothing
   else, and an <svg> with no dimensions is a replaced element:
   the browser gives it the default 300x150 and puts it in the
   flow. Every block that mounts one has been carrying an
   invisible 300x150 box ever since — harmless in the fixed-size
   relative stages that host most of them, and not harmless in
   a flex column, where it over-subscribed the container and
   shrank the palette's swatch row from 132 to 64.

   Nothing inside a <defs> is rendered, so taking the element
   out of flow entirely costs nothing and is what it always
   wanted. */
/* .liq-defs {
     position: absolute;
     width: 0;
     height: 0;
     overflow: hidden;} */
/* [Pally] NSH 没有 `<svg>`  replaced element，也就不存在那个隐形的 300x150
   盒子；goo 现在是 GOO / neckHeight 画出来的同色桥，不需要 defs 节点。 */

/* nothing inside a <defs> renders, and an <svg> with no
   dimensions is otherwise a 300x150 box in the flow — the same
   fault .liq-defs had */
/* .cow-defs {
     position: absolute;
     width: 0;
     height: 0;} */
/* [Pally] `.cow-defs` 属于 Bencho 另一个块；Pally 没有那个块，故只保留注释、
   不引入死选择器（与 ActionNode.tsx 里同类规则同一处理）。 */

/* ══ One-time code ═════════════════════════════════════════
   lab/Otp.tsx. Everything that moves is written inline; what
   is here is the material. Positioned at the root so the
   canvas's grab halo does not paint over the field — see the
   note on .gen. */
/* .otp {
     position: relative;
     font-family: var(--font-ui);
     display: grid;
     place-items: center;} */
/* [Pally] `display:grid; place-items:center` → alignItems / justifyContent center；
   font-family: var(--font-ui) → OTP_T.fontUi（本地定义、无等价项），NSH 的
   fontFamily 是 TextStyle，本根没有文字，故不设。 */
const OTP_ROOT: ViewStyle = {
  position: "relative",
  alignItems: "center",
  justifyContent: "center",
};

/* .otp-row {
     position: relative;} */
const OTP_ROW: ViewStyle = { position: "relative" };

/* .otp-goo {
     position: absolute;
     inset: 0;} */
/* [Pally] `filter: url(#…)` 换成同色桥；`aria-hidden="true"` →
   accessibilityElementsHidden，这一层只画形状、不给读屏。 */
const OTP_GOO: ViewStyle = {
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
};

/* one colour under the filter, or the threshold smears two */
/* .otp-cell {
     position: absolute;
     left: 0;
     top: 0;
     height: 100%;
     background: var(--fill-slab, var(--card));} */
const OTP_CELL: ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  backgroundColor: fill(),
};

/* .otp-slot {
     position: absolute;
     left: 0;
     top: 0;
     height: 100%;
     display: grid;
     place-items: center;
     pointer-events: none;} */
const OTP_SLOT: ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  alignItems: "center",
  justifyContent: "center",
  pointerEvents: "none",
};

/* .otp-digit {
     font-size: 20px;
     font-weight: 500;
     line-height: 1;
     letter-spacing: -0.02em;
     font-variant-numeric: tabular-nums;
     color: var(--fill-on, var(--ink));
     animation: otp-in 300ms cubic-bezier(0.22, 1, 0.36, 1) both;
     transition: color 160ms ease;}
   .otp[data-phase="no"] .otp-digit { color: #e5484d; } */
/* [Pally] `letter-spacing: -0.02em` 在 20px 上是 -0.4pt；`line-height: 1`
   是 20pt；`font-variant-numeric` → TextStyle 的 `fontVariant`。
   `animation` 见下面 OTP_IN；`[data-phase="no"]` 直接读 `phase()`。 */
const OTP_DIGIT: TextStyle = {
  fontSize: 20,
  fontWeight: 500,
  lineHeight: 20,
  letterSpacing: -0.4,
  fontVariant: ["tabular-nums"],
  /* font-family: var(--font-ui) → OTP_T.fontUi：本地定义、无等价项，
     不写进 tokens.ts；undefined 即交给 NSH 宿主系统 UI 字族。 */
  fontFamily: OTP_T.fontUi,
  color: onFill(),
  transitionProperty: "colors",
  transitionDuration: 160,
  transitionTimingFunction: "ease",
};

/* .otp-caret {
     position: absolute;
     left: 0;
     top: 50%;
     width: 2px;
     height: 18px;
     margin-top: -9px;
     border-radius: 2px;
     background: var(--fill-on, var(--ink));
     opacity: 0;
     pointer-events: none;
     transition: opacity 160ms ease;}
   .otp-caret[data-on="true"] {
     opacity: 1;
     animation: otp-breathe 1.1s ease-in-out infinite alternate;} */
/* [Pally] 外层给 0/1 的 160ms 淡入淡出，内层给 breathe 的 opacity 动画：
   两层 opacity 相乘，与 CSS 的「opacity + animation」同一结果，互不打架。 */
const OTP_CARET: ViewStyle = {
  position: "absolute",
  left: 0,
  top: "50%",
  width: 2,
  height: 18,
  marginTop: -9,
  borderRadius: 2,
  backgroundColor: onFill(),
  opacity: 0,
  pointerEvents: "none",
  transitionProperty: "opacity",
  transitionDuration: 160,
  transitionTimingFunction: "ease",
};

/* .otp-ok {
     position: absolute;
     inset: 0;
     display: flex;
     align-items: center;
     justify-content: center;
     gap: 8px;
     font-size: 14px;
     font-weight: 400;
     color: var(--fill-on, var(--ink));
     pointer-events: none;
     letter-spacing: -0.01em;} */
const OTP_OK: ViewStyle = {
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  pointerEvents: "none",
};
/* [Pally] `letter-spacing: -0.01em` 在 14px 上是 -0.14pt。 */
const OTP_OK_TEXT: TextStyle = {
  fontSize: 14,
  fontWeight: 400,
  letterSpacing: -0.14,
  fontFamily: OTP_T.fontUi,
  color: onFill(),
};

/* the field: over the whole row, there and invisible. 16px so
   iOS does not zoom the page when it takes focus. */
/* .otp-field {
     position: absolute;
     inset: 0;
     width: 100%;
     height: 100%;
     opacity: 0;
     border: 0;
     padding: 0;
     font-size: 16px;
     caret-color: transparent;
     cursor: text;
     letter-spacing: -0.01em;}
   .otp[data-phase="ok"] .otp-field { cursor: pointer; } */
/* [Pally] NSH 的 `<Input>` 本来没有 border / padding；`caret={false}` +
   `caretColor: "transparent"` 顶掉 `caret-color`；`cursor: pointer` 没有
   对应样式，改成 ok 态盖一层可点 View（见 reopen）。 */
const OTP_FIELD: InputStyle = {
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
  width: "100%",
  height: "100%",
  opacity: 0,
  fontSize: 16,
  caretColor: "transparent",
  letterSpacing: -0.16,
};

/* @media (prefers-reduced-motion: reduce) {
     .otp-digit { animation: none; }
   }

   @media (prefers-reduced-motion: reduce) {
     .otp-caret[data-on="true"] { animation: none; }
   } */
/* [Pally] 两条 `@media` 并进 `still`：不放 OTP_IN、不放 breathe keyframes。 */

/* @keyframes otp-in {
     from { transform: translateY(45%) scale(0.86); opacity: 0; filter: blur(3px); }
     to { transform: none; opacity: 1; filter: none; }} */
/* [Pally] `translateY(45%)` 在 20px 高的数字上是 9pt；MotionChannel 没有
   `filter`，`blur(3px)` 这一项与 EmojiReactions.tsx 的 flicker brightness
   一样落不了地（那里也是保留数值注释、由 scale / opacity 承担），故只翻
   translateY / scale / opacity 三条，注释原样留在上面。 */
const OTP_IN: MotionSpec = {
  duration: 300,
  easing: [0.22, 1, 0.36, 1] as Easing,
  keyframes: [
    { offset: 0, translateY: 9, scale: 0.86, opacity: 0 },
    { offset: 1, translateY: 0, scale: 1, opacity: 1 },
  ] satisfies MotionFrame[],
};

/* @keyframes otp-breathe {
     from { opacity: 1; }
     to { opacity: 0.25; }} */
/* [Pally] 1.1s alternate infinite → 2200ms 的 1→0.25→1 无限循环，
   用 createAnimatedValue.keyframes 原生跑，不占 JS 帧。 */
const OTP_BREATHE_MS = 2200;

export function OneTimeCode(props: {
  /* how many digits, 4 or 6 */
  length?: number;
  /* what a full row gets back */
  answer?: string;
  /* the cells' corner, px; the capsule wears the same one */
  corner?: number;
} = {}) {
  /* [Pally] 不解构 props：NSH 的组件体只跑一次，`props.x` 要在用到的地方现读，
     knobs 才会跟着变（同 shared/components/src/kit/kit-lanyard.tsx 的注释）。 */
  const countOf = () => (props.length === 4 ? 4 : 6);
  const rOf = () => clamp(props.corner ?? 12, 0, H / 2);
  const still = stillness();

  const code = signal("");
  const phase = signal<Phase>("type");
  const focus = signal(false);
  const field = signal<InputRef | null>(null);
  /* [Pally] `useRef` → 普通可变对象；`const [, setTick] = useState(0)` 折进
     `frame`：它既带本帧时间、又负责让 JSX 的派生表达式逐帧重算。 */
  const frame = signal(performance.now());

  /* moving parts, read by the loop */
  const caret = { x: W / 2, v: 0 };
  /* when each cell last took a digit — for the little swell */
  const popAt: number[] = [];
  const merge = { m: 0, v: 0, to: 0 };
  const shook = { at: 0 };
  const timers: number[] = [];
  let raf = 0;
  /* [Pally] `live.current = { code, n }` 不需要：rAF 回调里直接读 `code()` /
     `countOf()`，它们本来就是当前值。 */

  const later = (fn: () => void, ms: number) => {
    timers.push(setTimeout(fn, ms));
  };

  /* ── the one loop ────────────────────────────────────────
     Runs while something moves and stops itself after, so a
     row nobody is typing into costs nothing. */
  const wake = () => {
    if (raf) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      /* [Pally] 绝对时间一律用 performance.now()：popAt / shook 也用它写，
         不混用 rAF 的 t，免得两个时钟不同源。t 只用来算 dt。 */
      const nowMs = performance.now();
      let busy = false;
      const c = code();
      const count = countOf();

      /* the caret, on a spring with a little give */
      const target = Math.min(c.length, count - 1) * (W + G) + W / 2;
      const k = caret;
      if (still) { k.x = target; k.v = 0; }
      else {
        k.v += (target - k.x) * 0.2 * dt;
        k.v *= Math.pow(0.62, dt);
        k.x += k.v * dt;
        if (Math.abs(target - k.x) < 0.05 && Math.abs(k.v) < 0.05) { k.x = target; k.v = 0; }
        else busy = true;
      }

      /* the merge, sprung */
      const mg = merge;
      if (mg.m !== mg.to || mg.v !== 0) {
        if (still) { mg.m = mg.to; mg.v = 0; }
        else {
          mg.v += (mg.to - mg.m) * MERGE.k * dt;
          mg.v *= Math.pow(MERGE.d, dt);
          mg.m += mg.v * dt;
          if (Math.abs(mg.to - mg.m) < 0.0008 && Math.abs(mg.v) < 0.0008) { mg.m = mg.to; mg.v = 0; }
          else busy = true;
        }
      }

      if (nowMs - shook.at < SHAKE_MS + 200) busy = true;

      frame.set(nowMs);
      /* a cell still swelling from a digit keeps the loop alive */
      if (popAt.some((at) => nowMs - at < POP_MS)) busy = true;
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  /* [Pally] 两个 useEffect：一个只在卸载时清 rAF / timer（等价于原 cleanup），
     一个读 code / phase 让弹簧随输入重新醒来。 */
  effect(() => () => {
    cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
  });
  effect(() => {
    code();
    phase();
    wake();
  });

  const fuse = (to: 0 | 1) => {
    merge.to = to;
    wake();
  };

  /* a row that has been answered, and a length knob moving
     under it, both start over */
  effect(() => {
    countOf();
    code.set("");
    phase.set("type");
    merge.m = 0;
    merge.v = 0;
    merge.to = 0;
  });

  const onInputChange = (raw: string) => {
    if (phase() !== "type") return;
    const next = raw.replace(/\D/g, "").slice(0, countOf());
    /* each new digit swells its cell — a paste runs along the row */
    if (!still && next.length > code().length) {
      const t0 = performance.now();
      for (let i = code().length; i < next.length; i++) popAt[i] = t0 + (i - code().length) * 45;
      wake();
    }
    code.set(next);
    if (next.length < countOf()) return;
    /* full: a beat of checking, then the answer */
    phase.set("check");
    later(() => {
      if ((props.answer ?? "Accept") !== "Reject") {
        phase.set("ok");
        fuse(1);
        field()?.blur();
      } else {
        phase.set("no");
        shook.at = performance.now();
        wake();
        later(() => {
          code.set("");
          phase.set("type");
        }, SHAKE_MS + countOf() * 45 + 160);
      }
    }, still ? 0 : 420);
  };

  /* pressing the capsule splits it back into empty cells */
  const reopen = () => {
    if (phase() !== "ok") return;
    code.set("");
    phase.set("type");
    fuse(0);
    field()?.focus();
  };

  /* ── where everything is this frame ──────────────────────── */
  /* [Pally] `const now = performance.now()` 在 React 每次 render 重算；NSH 的
     组件体只跑一次，所以整段几何收进一个读 `frame()` 的派生函数，JSX 里现读。 */
  const state = () => {
    const now = frame();
    const count = countOf();
    /* the raw spring runs past 0 and 1; the cells' travel is
       clamped to it, and only the capsule is allowed to take the
       overshoot, as a stretch */
    const raw = merge.m;
    const m = clamp(raw, 0, 1);
    const em = m;
    const rowW = count * W + (count - 1) * G;
    const home = (i: number) => i * (W + G);
    const mid = (rowW - W) / 2;
    const since = now - shook.at;
    const shaking = phase() === "no" && since < SHAKE_MS && !still;
    const shake = (i: number) =>
      shaking ? 5 * Math.exp(-since / 190) * Math.sin((since / 1000) * Math.PI * 2 * 10 + i * 0.55) : 0;
    const cellX = (i: number) => mix(home(i), mid, em) + shake(i);
    /* ── a digit arriving ─────────────────────────────────────
       The cell that takes it swells a touch and settles: up and
       back on one half-sine, four per cent at the top. Small on
       purpose — it is an acknowledgement, not an event. */
    const pop = (i: number) => {
      const at = popAt[i];
      if (at === undefined) return 1;
      const u = (now - at) / POP_MS;
      return u > 0 && u < 1 ? 1 + 0.04 * Math.sin(Math.PI * u) : 1;
    };
    /* checking: a soft wave of breath through the cells */
    const breath = (i: number) => {
      if (phase() !== "check" || still) return pop(i);
      const u = ((now % 900) / 900) * (count + 2) - i;
      return 1 - 0.07 * (u > 0 && u < 2 ? Math.sin((u / 2) * Math.PI) : 0);
    };
    const over = raw - 1;
    /* long and thin past its size, round again as it settles:
       width and height trade, so it reads as one soft thing */
    const capW = CAP * smooth(0.3, 1, m) * (1 + Math.max(-0.12, over) * 0.9);
    const capSy = 1 - Math.max(-0.12, over) * 0.55;
    /* cells round off into the capsule's pill as they close in,
       so the two shapes agree by the time the goo joins them */
    const cellR = mix(rOf(), H / 2, smooth(0.15, 0.7, m));
    const typing = phase() === "type" && focus();
    return {
      count, rowW, m, raw, cellX, breath, capW, capSy, cellR, typing, since,
      /* a wrong code drains right to left */
      out: (i: number) =>
        phase() === "no" && !still
          ? smooth(0, 1, (since - 300 - (count - 1 - i) * 45) / 220)
          : 0,
      slotOpacity: 1 - smooth(0, 0.45, m),
      okOpacity: smooth(0.72, 1, m),
      okScale: mix(0.92, 1, smooth(0.72, 1, m)),
    };
  };

  /* [Pally] 每个格子一颗 motion：数字出现时 `play(OTP_IN)` 重放，等价于原实现
     `key={`${i}-${d}`}` 强制重挂触发 `animation: otp-in ... both`。still 时不放。 */
  const digitMotions = Array.from({ length: 6 }, () => createMotion());
  for (let i = 0; i < 6; i++) {
    let prev = "";
    effect(() => {
      const d = code()[i] ?? "";
      if (d && d !== prev && !still) void digitMotions[i]!.play(OTP_IN);
      prev = d;
    });
  }

  /* [Pally] `@keyframes otp-breathe` 的原生载体；still 时停在 1。 */
  const breathe = createAnimatedValue(1);
  if (!still) {
    void breathe.keyframes([1, 0.25, 1], {
      duration: OTP_BREATHE_MS,
      iterations: "infinite",
      easing: "easeInOut",
    });
  }

  /* [Pally] 六格常驻（弹簧与 motion 不能按条件创建），`If` 按 count 显示前几格。 */
  const SLOTS = [0, 1, 2, 3, 4, 5];

  return (
    <View style={OTP_ROOT}>
      {/* [Pally] `data-phase={phase}`：NSH 没有 data-* 属性，全部样式直接读 phase()。 */}
      <View
        style={{ ...OTP_ROW, width: state().rowW, height: H }}
      >
        {/* the cells and the capsule: one colour, under the filter */}
        <View style={OTP_GOO} accessibilityElementsHidden>
          {SLOTS.map((i) => (
            <If when={i < state().count}>
              <View
                style={{
                  ...OTP_CELL,
                  width: W,
                  borderRadius: state().cellR,
                  transform: [
                    { translateX: state().cellX(i) },
                    { scale: state().breath(i) },
                  ],
                }}
              />
            </If>
          ))}
          {/* [Pally] SVG 滤镜的「门槛」：相邻两格 gap < 2*blur 时，中间长出一根
              同色圆角桥，gap 越小桥越高；静止时 G=7 > 6，一格都不桥接，正是原注释
              「far enough apart that it never bridges them」。文字不进这一层。 */}
          {SLOTS.slice(0, 5).map((i) => {
            const s = state();
            const gap = s.cellX(i + 1) - s.cellX(i) - W;
            const h = neckHeight(gap, H);
            return (
              <If when={i < s.count - 1 && gap > 0 && h > 0.5}>
                <View
                  style={{
                    ...OTP_CELL,
                    left: s.cellX(i) + W,
                    width: gap,
                    height: h,
                    top: (H - h) / 2,
                    borderRadius: Math.min(s.cellR, h / 2),
                  }}
                />
              </If>
            );
          })}
          <If when={state().capW > 0.5}>
            <View
              /* always a full pill — the capsule is a result, not
                 a cell, and wears the rounded shape whatever the
                 Corner knob says the cells are */
              style={{
                ...OTP_CELL,
                width: state().capW,
                borderRadius: H / 2,
                transform: [
                  { translateX: (state().rowW - state().capW) / 2 },
                  { scaleY: state().capSy },
                ],
              }}
            />
          </If>
        </View>

        {/* the digits — an empty cell is just the cell */}
        {SLOTS.map((i) => {
          const s = state();
          return (
            <If when={i < s.count}>
              <View
                style={{
                  ...OTP_SLOT,
                  width: W,
                  transform: [{ translateX: s.cellX(i) }],
                  opacity: s.slotOpacity,
                }}
              >
                <If when={!!code()[i]}>
                  {/* [Pally] 外层承担「错码从右往左排空」的位移 / 淡出，
                      内层 Text 承担 otp-in 入场：两层 transform / opacity 互不覆盖。 */}
                  <View
                    style={{
                      opacity: 1 - s.out(i),
                      transform: [{ translateY: s.out(i) * 8 }],
                    }}
                  >
                    <Text
                      style={[
                        OTP_DIGIT,
                        digitMotions[i]!.style,
                        phase() === "no" ? { color: REJECT } : {},
                      ]}
                    >
                      {code()[i]}
                    </Text>
                  </View>
                </If>
              </View>
            </If>
          );
        })}

        {/* the caret, stretched by its own speed */}
        <View
          /* not until the cells have come apart again, or it
             stands in an empty slot the capsule is still on */
          style={{
            ...OTP_CARET,
            opacity: state().typing && code().length < state().count && state().m < 0.08 ? 1 : 0,
            transform: [
              { translateX: caret.x - 1 },
              { scaleX: 1 + Math.min(5, Math.abs(caret.v) * 0.9) },
            ],
          }}
        >
          <View style={{ width: 2, height: 18, borderRadius: 2, backgroundColor: onFill(), opacity: breathe }} />
        </View>

        {/* what the capsule says */}
        <View
          style={{
            ...OTP_OK,
            opacity: state().okOpacity,
            scale: state().okScale,
          }}
        >
          <OtpIcons name="check" size={14} strokeWidth={2} color={onFill()} />
          <Text style={OTP_OK_TEXT}>Verified</Text>
        </View>

        <Input
          ref={(node) => field.set(node)}
          style={OTP_FIELD}
          value={code()}
          onChange={(e) => onInputChange(e.value)}
          onFocus={() => focus.set(true)}
          onBlur={() => focus.set(false)}
          keyboardType="numeric"
          autoComplete="one-time-code"
          /* a code box is not a login: keep the password managers'
             badges out of it, the way each of them asks */
          /* [Pally] `data-1p-ignore` / `data-lpignore="true"` / `data-bwignore` /
             `data-form-type="other"` 没有 NSH 对应项：原生输入框不渲染浏览器
             密码管理器徽标，这道防线在这里不存在也不需要。原注释保留。
             `inputMode="numeric"` → keyboardType，`spellCheck={false}` → autoCorrect。 */
          autoCorrect={false}
          caret={false}
          maxLength={state().count}
          accessibilityLabel={
            phase() === "ok"
              ? "Verified. Press to enter a new code"
              : `${state().count}-digit code`
          }
        />
        {/* [Pally] `onPointerDown` + `preventDefault()` 拦截 ok 态点击 → 盖一层
            可点视图；`pointerEvents` 随 phase 切，非 ok 态让 presses 落回 Input。
            原 CSS 的 `cursor: pointer` 没有 NSH 对应样式。 */}
        <View
          role="button"
          accessibilityLabel={phase() === "ok" ? "Enter a new code" : undefined}
          style={{
            position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
            pointerEvents: phase() === "ok" ? "auto" : "none",
          }}
          onPress={reopen}
        />
      </View>
    </View>
  );
}

/* [Pally] 画廊示例：Accept / Reject 两颗按钮就是原注释里的「THE ANSWER IS A
   KNOB」，另带 4/6 位切换。两条路径都能真跑。挂载点见文件头第 7 条
   （套件 InputOTP 页的「动效变体」块）。 */
export function OneTimeCodeDemo() {
  const answer = signal("Accept");
  const length = signal(4);
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View
          role="button"
          accessibilityLabel="Accept answer"
          onPress={() => answer.set("Accept")}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            backgroundColor: answer() === "Accept" ? color.primary : color.secondary,
          }}
        >
          <Text style={{ fontSize: 12, color: answer() === "Accept" ? color.primaryForeground : color.secondaryForeground }}>
            Accept
          </Text>
        </View>
        <View
          role="button"
          accessibilityLabel="Reject answer"
          onPress={() => answer.set("Reject")}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            backgroundColor: answer() === "Reject" ? color.primary : color.secondary,
          }}
        >
          <Text style={{ fontSize: 12, color: answer() === "Reject" ? color.primaryForeground : color.secondaryForeground }}>
            Reject
          </Text>
        </View>
        <View
          role="button"
          accessibilityLabel="Toggle code length"
          onPress={() => length.set(length() === 4 ? 6 : 4)}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            backgroundColor: color.secondary,
          }}
        >
          <Text style={{ fontSize: 12, color: color.secondaryForeground }}>
            {`${length()} 位`}
          </Text>
        </View>
      </View>
      <OneTimeCode answer={answer()} length={length()} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`输入满 ${length()} 位后，${answer() === "Reject" ? "错码会抖一下并把数字排空" : "格子会融成一枚 Verified 胶囊"}。`}
      </Text>
    </View>
  );
}

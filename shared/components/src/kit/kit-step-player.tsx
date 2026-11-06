// StepPlayer —— 从 Bencho 的 Step player 复刻（MIT，https://bencho.dev/licence）。
//
// [Pally] 2026-11-06 按人工指示接入 Onboarding 顶栏步骤指示，从画廊
// （apps/gallery/src/StepPlayer.tsx）迁入 kit 生产路径（与 WeatherCard 同一落法）；
// 画廊同文件改为薄示例，导入本组件。迁移时新增 `step`（受控）与 `interactive`
// 两个 prop，其余几何与动效数字一字未动。
//
// 移植到 Pally（NSH，无 React / DOM）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：AGENTS.md 铁律 3 / 7 禁 react 与第二个 JS 运行时，NSH 的
//     QuickJS 是唯一 JS 环境，画廊也没有 package.json。原实现的「只需要 React」
//     在这里就是「除 `nsh` 与已有的 `kit/tokens.ts` 之外什么都不装」：状态走
//     `signal`，副作用走 `effect`（返回 cleanup），`useRef` → 普通可变对象/数组，
//     `useState` 的 `setTick` 折进一个 `frame` 信号（既带本帧时间、又负责逐帧
//     重算），rAF / performance.now 是 NSH QuickJS 的全局，`reduceMotion` 代替
//     `window.matchMedia`。SVG / `<path>` / `<button>` / `::after` / `:focus-visible`
//     / `data-*` / `color-mix()` / CSS 自定义属性一律翻成 NSH 的 View、hitSlop、
//     focusStyle、局部常量与 rgba()/rgb() 拼串。
//  2. 人工指示的改造：右边的播放按钮整组移除（.spl-tool / .spl-go / Mark /
//     useTween / QUART / SWING / 四组 quad / goo / tip），也不自动播放（没有
//     playing / pace / 计时填充 / toggle）。整块 slab 是唯一的「下一步」按钮：
//     按一下走一步，最后一步再按回到第一颗。原注释里「from the end, a press
//     starts over — and the bar crosses the whole row back to the first dot」
//     说的正是这一次跨越整排的回落，wake 的 reach 也在这里用得满。
//     [Pally] `interactive={false}` 时连 slab 按压也不给（Onboarding 用它做纯
//     指示条：步进由页面的返回/继续按钮驱动，且不能借指示条绕过步进门槛）。
//  3. 没有样式表：仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面
//     「the stylesheet, translated」段原样保留原 CSS 的全部注释与规则，逐条翻成
//     内联 ViewStyle。类名只作索引，不定义全局样式。
//  4. 九个 Bencho 设计令牌映射到 Pally 自己的令牌（见 SPL），没有对应项的只在
//     本文件内、组件自己的根上定义，不写进 `tokens.ts`、不进全局。以 -rgb 结尾的
//     两个是「三个裸数字」，因为 CSS 用它们拼 rgba()。
//  5. [Pally] 原「不进生产路径」的注记随落 kit 作废；Bencho 来源与本条适配说明
//     保留如上。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植/改造加的说明。

import { View, effect, reduceMotion, signal, type ViewStyle } from "nsh";
import { color } from "./tokens";

/* ══ Step player ══════════════════════════════════════════
   A row of dots and a play button. The dot for the current
   step is stretched into a bar that fills while the step runs;
   when it is full the bar eases over to the next dot, and a
   small wave runs through the dots it crossed.

   ── EVERY DOT IS A PILL WITH TWO EDGES ──────────────────
   There is no separate "active bar" travelling over the dots.
   Each dot is a pill with a left and a right edge, and the
   current step is simply the dot whose slot is wide. Changing
   step changes two slot widths and every edge eases to where
   its slot now is — which is what moves the bar, shrinks the
   old one and slides the dots in between.

   ── THE WAKE ────────────────────────────────────────────
   Chosen on the canvas from six ways of changing step, and
   then from seven kinds of ripple. The dots the bar passed
   over stand up and settle one after another, in the order it
   crossed them, and the bar it landed on answers last — a
   boat's wake rather than a stone dropped in a pond.

   Wake is also the knob, and its two ends were two of the
   seven: at 100 the whole wake, at 0 only the dot beside the
   landing moves, and the landing bar gives a small squash
   instead of a lift. Between them the wake reaches back over
   fewer dots and the landing's lift turns over into the
   squash. */
/* [Pally] 上面「and a play button」/「fills while the step runs」是原组件的
   描述；按人工指示改造后没有播放按钮、没有计时填充。注释原样保留，因为下面
   「EVERY DOT IS A PILL」与「THE WAKE」两段才是这次真正要抄的几何与数字。 */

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
/* [Pally] NSH 自己的 `reduceMotion()` 是仓库的「减少动态效果」来源
   （见 shared/components/src/kit/motion.ts），替代 window.matchMedia。 */
const stillness = () => reduceMotion();
/* ── inlined from lab/Sound ──────────────────────── */
/* ══ Sound ════════════════════════════════════════════════
   A now-playing pill that opens into a player.

   ONE NUMBER IS THE STATE. There is a single spring running
   0 → 100, and every position, size, radius and type size
   below is read off it. Nothing has a transition of its own
   and nothing is on a clock — which is the whole reason the
   transformation reads as one object changing rather than as
   several elements that were told to move at the same time.
   With eight CSS transitions there are eight chances for one
   of them to arrive early; with one spring there are none.

   THE COVER IS THE HINGE. It is the only thing on the pill
   big enough to be recognised, so it is the thing the eye
   tracks, and it never disappears or crossfades — it travels
   from a 44px square at the left of a bar to a 220px square
   at the top of a card. Everything else takes its lead from
   where the cover went.

   The width never changes. A pill that also got wider would
   be growing in two directions at once, and the second one
   adds nothing: what a player does when it opens is show you
   more, downward. Holding the width still also means the
   right-hand controls only have to travel, not resize and
   travel — they slide in from the end of the bar and settle
   into a row under the art. */
/* in AND out, for the one thing here that is a round trip
   between two shapes rather than an arrival at one */
/* ── the play mark is DRAWN, not swapped ───────────────────
   Two icons exchanged is a cut, however short you make the
   crossfade, and a transport button is the one control here
   you press more than once — a cut you see forty times is the
   thing you end up looking at.

   So both marks are the SAME two quadrilaterals, and the
   difference between them is where eight points are. The
   pause is a pair of bars; the play is that pair with the
   inner edges pulled to the middle and collapsed to a point,
   which is a triangle split down its own axis. Nothing
   appears and nothing leaves — the shapes are continuous the
   whole way, so there is no frame where the button is
   ambiguous about what it does.

   The points are lucide's own, so it sits at the same weight
   as the skip glyphs beside it: bars at x 6..10 and 14..18,
   a triangle from 6.5 to 20, stroked 2 with a round join,
   which is where the softened corners come from.

   Wound the same way in both — top-left, top-right,
   bottom-right, bottom-left — or the halves would turn
   inside out on the way across. The play's right half is a
   triangle written as a quad with its two right points on
   top of each other. */
/* 0 is the pause, 1 is the play. Eased both ends, unlike
     the box's own move: this one leaves a shape as well as
     arriving at one, and a curve that only softens the
     landing snaps out of the shape it was. */
/* ── the goo ─────────────────────────────────────────────
     Zero at both ends and one in the middle, so everything
     below is a bulge on the way rather than a difference
     between the two states — press twice and it lands on
     exactly what it started as.

     Three things ride it, and they are all the same idea:
     the mark squashes across as it stretches up, the two
     halves lean into each other until they touch, and the
     whole thing tips a few degrees and comes back level. A
     shape that changes size without ever changing volume is
     what makes something read as soft rather than as
     redrawn. The tilt swaps sign with the direction, so
     pausing is not just playing run backwards. */
/* per cent, not pixels: this is the element's own box
         and the box is whatever size the morph is at. */
/* [Pally] 从「inlined from lab/Sound」到这里，连同 QUART / SWING / useTween /
   PAUSE_L / PLAY_L / PAUSE_R / PLAY_R / quad() / Mark，描述的全是右侧播放按钮里
   那枚播放↔暂停形变标记。按人工指示「这右边的这个按钮是不需要的」，这一整块代码
   不落地；注释一字不改地留在上面，因为这些「为什么这个数字是这个值」正是复刻里
   最值得留下的部分。NSH 也没有 SVG `<path>` 可画它。 */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/* ── OUT, NOT IN-OUT ─────────────────────────────────────
   The fill arrives at a steady speed, and an ease-in-out
   leaves from a standstill — so for the first hundred-odd ms
   after a bar was full it barely moved, and the row read as
   freezing at the one moment it should be handing over. An
   ease-out leaves at speed and does its slowing on arrival. */
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);

/* a dot, the bar it becomes, and the air between them.
   Small on purpose. It was 14 / 64 / 12 and read as a toy
   rather than a control — and the wall draws a block up to
   1.25x, so what is written here is the SMALL end of what
   anybody sees. */
const DOT = 8;
const BAR = 36;
const GAP = 8;
/* the slab's inset round the row. Its height is the dot plus
   twice this, and the button beside it is that same height,
   so the two pills are one height by construction. */
const PAD = 14;
const H = DOT + PAD * 2;

/* the slide from one step to the next, ms — a touch longer
   than it was, because an ease-out spends its time landing */
const MOVE = 520;
/* the wave: when it starts after the move does, and how long
   one dot takes to stand up and settle. Earlier than it was,
   to follow an ease-out that covers most of its ground early. */
const LEAD = 60;
const RISE = 300;

export const MIN_STEPS = 3;
export const MAX_STEPS = 8;

/* where each dot's two edges belong, for a given current step */
const layout = (n: number, at: number) => {
  const out: [number, number][] = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const w = i === at ? BAR : DOT;
    out.push([x, x + w]);
    x += w + GAP;
  }
  return out;
};

/* ── the wake, from the knob ─────────────────────────────
   `amp` is how far a dot stands up (a scale on its height),
   `reach` how many crossed dots back from the landing still
   answer, `self` the landing bar's share — positive lifts,
   negative squashes. */
const wakeOf = (w: number) => ({
  amp: mix(0.26, 0.34, w),
  reach: 1 + Math.round(w * 7),
  self: mix(-0.7, 0.3, w),
  stagger: mix(70, 55, w),
});

/* a spring for the rare edge with no timed move to follow —
   a knob changing the layout while nothing is animating */
const tune = (k: number, zeta: number) => ({ k, d: 1 - 2 * zeta * Math.sqrt(k) });
const SETTLE = tune(0.16, 1);

type Tween = { from: number; to: number; t0: number };
type Edge = { x: number; v: number; tw?: Tween };
type Dot = { l: Edge; r: Edge; ink: number };

/* ── Bencho's nine undeclared custom properties ───────────────────────────
   The source stylesheet reads these and never defines them. NSH has no CSS
   custom properties at all, so `var(--a, var(--b))` has to be resolved here.
   Every one of them is mapped to a token this project already uses for the
   same job; the three with no equivalent (--font-ui, --fill-on-rgb,
   --ink-rgb) are defined **locally, in this file** — on the component's own
   root — and are neither exported nor added to `tokens.ts`.

     --card        → color.card               #f1f1f1  (--color-fd-card, card ground / fallback)
     --fill-slab   → color.popover            #fafafa  (--color-fd-popover, raised surface)
     --fill-on     → color.cardForeground    #0a0a0a  (--color-fd-card-foreground, ink on a card)
     --fill-on-rgb → (no equivalent)         "10, 10, 10"  THREE BARE NUMBERS, because the
                                                       sheet builds rgba() from it; parsed from
                                                       color.cardForeground below.
     --font-ui     → (no equivalent)         undefined Pally has no UI-font token (tokens.ts
                                                       has sizes, not a family); NSH draws the
                                                       host's system UI face when fontFamily is
                                                       unset. Defined here as "don't set it",
                                                       on .spl only.
     --ink         → color.foreground        #0a0a0a  (--color-fd-foreground, primary ink / fallback)
     --ink-2       → color.secondaryForeground #171717 (--color-fd-secondary-foreground, second
                                                       ink; its ONLY consumer was .spl-go /
                                                       .spl-go:hover, which went away with the
                                                       removed play button — mapping kept so
                                                       every one of the nine has an owner)
     --ink-rgb     → (no equivalent)         "10, 10, 10"  THREE BARE NUMBERS, parsed from
                                                       color.foreground; --fill-on-rgb's
                                                       fallback in rgba().
     --pane-edge   → color.border            rgba(204,204,204,0.5) (--color-fd-border, pane hairline)

   `fill` / `onFill` / `onFillRgb` are literally
   `var(--fill-slab, var(--card))` / `var(--fill-on, var(--ink))` /
   `var(--fill-on-rgb, var(--ink-rgb))`: --card, --ink and --ink-rgb remain the
   fallbacks, as in the CSS. The -rgb pair is neither a colour nor an rgba()
   string — it is only ever interpolated into `rgba(${rgb}, 0.45)`. */
/* three bare numbers, parsed from a mapped #rrggbb token */
const rgbTriple = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
const SPL = {
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  fillOnRgb: rgbTriple(color.cardForeground),
  /* 本地定义：没有 UI 字体令牌，就不写 fontFamily，交给 NSH 宿主系统字体。 */
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  ink2: color.secondaryForeground,
  inkRgb: rgbTriple(color.foreground),
  paneEdge: color.border,
} as const;
const fill = SPL.fillSlab ?? SPL.card;
const onFill = SPL.fillOn ?? SPL.ink;
const onFillRgb = SPL.fillOnRgb ?? SPL.inkRgb;
const fontUi = SPL.fontUi ? { fontFamily: SPL.fontUi } : {};

/* [Pally] NSH 没有 color-mix()。原注释要的是「one solid grey, mixed rather
   than an alpha」—— 一个不透明灰，不是 alpha，这样 wake 把圆点拉过邻居时两层
   不会叠深。所以按同样的 16% 把 ink 混进 slab，算成 rgb() 而不是 rgba()。 */
const rgbChannels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixSolid = (ink: string, ground: string, t: number) => {
  const a = rgbChannels(ink);
  const b = rgbChannels(ground);
  return `rgb(${a.map((v, i) => Math.round(v * t + b[i] * (1 - t))).join(", ")})`;
};
const DOT_GREY = mixSolid(onFill, fill, 0.16);
/* [Pally] `rgba(var(--fill-on-rgb, var(--ink-rgb)), 0.45)`：三个裸数字直接拼进
   rgba()，这正是 -rgb 结尾的两个令牌必须是 "10, 10, 10" 的原因。 */
const FOCUS_RING = `0 0 0 2px ${fill}, 0 0 0 4px rgba(${onFillRgb}, 0.45)`;
const HAIRLINE = `0 0 0 1px ${SPL.paneEdge}`;

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面是原 CSS 的
   全部注释与规则，逐条翻成下面的 ViewStyle。NSH 没有 CSS 自定义属性、
   `color-mix()`、`[data-*]` 选择器、`::after`、`:has()` 与 `:focus-visible`：
   · 九个自定义属性 → SPL / fill / onFill / onFillRgb（见上）；
   · `[data-stroke="on"] .spl-slab` → 组件自己根上的局部 `stroke` prop，
     不设全局开关；
   · `.spl-dot::after` 的扩大命中区 → `hitSlop`（同样的 -12px / -4px）；
   · `.spl-dot:focus-visible` → `focusStyle`（焦点环落在唯一的按钮上）；
   · `.spl-tool` / `.spl-go` / `:has(.spl-go:active)` / `.spl-go:hover` /
     `.spl-go:focus-visible` 随右侧播放按钮一起移除，注释原样保留在下面；
   · 类名只作索引，不定义全局样式。 */

/* ══ Step player ══════════════════════════════════════════
   lab/StepPlayer.tsx. Two pills and a line under them, on the
   Palette's pattern: the slab is the Fill control's own token
   and the hairline is Stroke's to give. Everything that moves
   is written inline by the component; nothing here carries a
   transition on a thing that moves. */

/* positioned so the canvas's grab halo does not paint over
     the play button — see the note on .gen */
/* .spl {
     font-family: var(--font-ui);
     position: relative;
     display: flex;
     flex-direction: column;
     align-items: center;
     gap: 16px;} */
/* [Pally] font-family → fontUi（本地定义、无等价项）；本块没有文字，不写
   fontFamily 就是「用宿主系统 UI 字族」，且不会把新令牌漏到全局。Pally 没有
   canvas 的 grab halo，也没有右边的播放按钮，`position: relative` 保留给
   slab 的定位上下文。 */
const SPL_ROOT: ViewStyle = {
  position: "relative",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 16,
  ...fontUi,
};

/* .spl-row {
     display: flex;
     align-items: center;
     gap: 8px;} */
/* [Pally] 右边的 .spl-tool 移除后，这一行只剩装圆点的那块 slab；gap 8 照留。 */
const SPL_ROW: ViewStyle = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
};

/* .spl-slab {
     display: flex;
     align-items: center;
     justify-content: center;
     background: var(--fill-slab, var(--card));} */
/* [Pally] `padding: PAD, borderRadius: H / 2` 原实现写在 JSX 的 inline style 上，
   这里与 CSS 规则合成一个 style 对象。整块 slab 现在是唯一的「下一步」按钮。
   [Pally] `cursor: pointer` 原来也在这条规则里；interactive=false 时 slab 不是
   按钮，光标与按压态一起移除，所以拆成两条。 */
const SPL_SLAB: ViewStyle = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: fill,
};

/* .spl-slab 的 pointer 光标（只对真正的按钮给）。 */
const SLAB_POINTER: ViewStyle = { cursor: "pointer" };

/* [data-stroke="on"] .spl-slab {
     box-shadow: 0 0 0 1px var(--pane-edge);} */
/* [Pally] 全局开关 → 组件自己根上的局部 stroke prop。 */

/* .spl-track {
     position: relative;
     flex: none;} */
const SPL_TRACK: ViewStyle = { position: "relative", flex: "none" };

/* one solid grey, mixed rather than an alpha, so a dot the
   wake stretches over its neighbour does not darken where
   the two overlap */
/* .spl-dot {
     position: absolute;
     left: 0;
     top: 0;
     height: 100%;
     border-radius: 999px;
     background: color-mix(in srgb, var(--fill-on, var(--ink)) 16%, var(--fill-slab, var(--card)));} */
/* [Pally] `color-mix(...)` → DOT_GREY（见上，不透明灰，不是 alpha）。 */
const SPL_DOT: ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  borderRadius: 999,
  backgroundColor: DOT_GREY,
};

/* the dot is also the button, and it is a bigger target than
   it looks: an 8px circle is an 8px target */
/* .spl-dot {
     padding: 0;
     border: 0;
     cursor: pointer;} */
/* .spl-dot::after {
     content: "";
     position: absolute;
     inset: -12px -4px;} */
/* [Pally] 改造后圆点是纯视觉标记，唯一的按钮是整块 slab（本来就比 8px 大得多）；
   NSH 的 View 没有默认 padding / border，`::after` 的扩大命中区落在 slab 的
   `hitSlop` 上，仍是 -12px / -4px。 */
const DOT_HIT: Partial<{ top: number; right: number; bottom: number; left: number }> = {
  top: 12,
  right: 4,
  bottom: 12,
  left: 4,
};

/* .spl-dot:focus-visible {
     outline: none;
     box-shadow: 0 0 0 2px var(--fill-slab, var(--card)), 0 0 0 4px rgba(var(--fill-on-rgb, var(--ink-rgb)), 0.45);} */
/* [Pally] → slab 的 `focusStyle={{ boxShadow: FOCUS_RING }}`；NSH 没有 :focus-visible
   也没有 outline，焦点圈只在真正拿到焦点时画。 */

/* .spl-ink {
     position: absolute;
     left: 0;
     top: 0;
     height: 100%;
     border-radius: 999px;
     background: var(--fill-on, var(--ink));} */
const SPL_INK: ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  borderRadius: 999,
  backgroundColor: onFill,
};

/* the button pill sinks under a press, not the glyph in it —
   the Palette's rule */
/* .spl-tool {
     flex: none;
     transition: scale 160ms cubic-bezier(0.22, 1, 0.36, 1);} */
/* .spl-tool:has(.spl-go:active) { scale: 0.96; } */
/* .spl-go {
     width: 100%;
     height: 100%;
     display: grid;
     place-items: center;
     padding: 0;
     border: 0;
     border-radius: inherit;
     background: transparent;
     color: var(--fill-on, var(--ink-2));
     cursor: pointer;
     transition: color 160ms ease;} */
/* .spl-go:hover {
     color: color-mix(in srgb, var(--fill-on, var(--ink-2)) 55%, var(--fill-slab, var(--card)));} */
/* .spl-go:focus-visible {
     outline: none;
     box-shadow: 0 0 0 2px var(--fill-slab, var(--card)), 0 0 0 4px rgba(var(--fill-on-rgb, var(--ink-rgb)), 0.45);} */
/* [Pally] 以上五条规则全属于右边的播放按钮，按人工指示整块不落地。`--ink-2`
   的唯一消费者就是 .spl-go / .spl-go:hover，映射仍登记在 SPL 里。 */

export function StepPlayer(props: {
  /* how many steps, MIN_STEPS..MAX_STEPS */
  steps?: number;
  /* seconds a step takes to fill */
  /* [Pally] pace / 计时填充随自动播放一起移除；注释原样保留。 */
  /* how far back the ripple runs, 0..100 */
  wake?: number;
  /* [Pally] Bencho 的全局 `[data-stroke="on"]` 开关；放在组件自己的根上。 */
  stroke?: boolean;
  /* [Pally] testID 供自动化测试定位。 */
  testID?: string;
  /* [Pally] 可选：把当前步交给调用方，画廊示例用它显示「第几步」。 */
  onStep?: (step: number) => void;
  /* [Pally] 受控当前步（访问器；NSH 的 props 不能解构，读访问器保持响应式）。
     变化经同一个 `go()` 走，跨多步时 wake 同样按跨越的圆点走一遍。
     缺省 = 非受控，与画廊示例的按下自走一致。 */
  step?: () => number;
  /* [Pally] false = 纯指示条：slab 不接按压 / 光标 / 命中区（步进只由调用方的
     按钮驱动）。缺省 true = 按 slab 走一步，最后一步再按回到第一颗。 */
  interactive?: boolean;
  /* [Pally] 覆盖根节点的无障碍标签（缺省用组件内的英文模板，随当前步更新）。 */
  accessibilityLabel?: string;
} = {}) {
  /* [Pally] NSH 组件只跑一次，几何量在挂载时按 props 定下，和原实现每次
     render 重算等价；画廊示例用默认值，不传 props。 */
  const n = clamp(Math.round(props.steps ?? 5), MIN_STEPS, MAX_STEPS);
  const still = stillness();
  const wk = wakeOf(clamp(props.wake ?? 100, 0, 100) / 100);
  const stroke = props.stroke ?? true;
  const interactive = props.interactive ?? true;

  /* [Pally] useState → signal；useRef → 普通可变对象 / 数组。 */
  const at = signal(0);
  /* bumped each frame something moves, and nothing else reads it */
  /* [Pally] React 的 `setTick` 折进 `frame`：它既带本帧时间、又负责让 JSX 里
     的派生表达式逐帧重算（与 OneTimeCode.tsx 同一口径）。 */
  const frame = signal(performance.now());
  const dots: Dot[] = [];
  let raf = 0;
  /* the wave running through the row, and where it came from */
  const wave: { current: { t0: number; origin: number; from: number } | null } = {
    current: null,
  };

  /* the dots follow the count; new ones start where they belong */
  {
    const slots = layout(n, 0);
    for (let i = 0; i < n; i++) {
      dots.push({
        l: { x: slots[i][0], v: 0 },
        r: { x: slots[i][1], v: 0 },
        ink: 0,
      });
    }
  }
  /* a knob took the step we were on away */
  /* [Pally] NSH 的 props 在挂载时定下，没有会改 steps 的 knob；`n` 不变，
     `at` 又只在 0..n-1 之间取值，所以原实现的 queueMicrotask 回落分支不可能
     触发，不引入死代码。注释原样保留。 */

  /* ── the one loop ────────────────────────────────────────
     Runs while anything is moving or the step is filling, and
     stops itself when neither is true, so a paused player on
     the wall costs nothing. Everything below reads refs, so the
     loop is started once per wake rather than per render. */
  /* [Pally] 「or the step is filling」是自动播放那半句；改造后只在有边在动、
     ink 在缓动、或 wake 还没走完时跑，静止时照样停车。 */
  const run = () => {
    if (raf) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      /* [Pally] 绝对时间一律用 performance.now()：tween.t0 / wave.t0 也用它写，
         不混用 rAF 的 t，免得两个时钟不同源。t 只用来算 dt。 */
      const nowMs = performance.now();
      const cur = at();
      const slots = layout(n, cur);
      let busy = false;

      /* the fill, and what happens when it is full */
      /* [Pally] 自动播放的 prog += dt / pace、满格时 go(cur + 1)、到末尾
         setPlaying(false) 整段按人工指示移除：没有计时器，步只由按下驱动。 */
      dots.forEach((d, i) => {
        const [tl, tr] = slots[i] ?? [0, 0];
        for (const [e, target] of [[d.l, tl], [d.r, tr]] as const) {
          if (still) {
            e.x = target;
            e.v = 0;
            e.tw = undefined;
            continue;
          }
          if (e.tw) {
            const u = clamp((nowMs - e.tw.t0) / MOVE, 0, 1);
            e.x = mix(e.tw.from, e.tw.to, easeOut(u));
            if (u >= 1) e.tw = undefined;
            busy = true;
            continue;
          }
          e.v += (target - e.x) * SETTLE.k * dt;
          e.v *= Math.pow(SETTLE.d, dt);
          e.x += e.v * dt;
          if (Math.abs(target - e.x) < 0.02 && Math.abs(e.v) < 0.02) {
            e.x = target;
            e.v = 0;
          } else busy = true;
        }
        /* visited is full ink, the current one is the fill,
           the rest are empty. Eased toward, so a restart drains
           the row instead of blinking it. */
        /* [Pally] 没有计时器后，「当前这一格的 fill」在按下抵达时就是整格；
           d.ink 的缓动仍让它从一颗圆点长成整条，重启到第一颗时整排仍会排空。 */
        const want = i <= cur ? 1 : 0;
        const nextInk = still ? want : d.ink + (want - d.ink) * Math.min(1, 0.22 * dt);
        d.ink = Math.abs(want - nextInk) < 0.002 ? want : nextInk;
        if (d.ink !== want) busy = true;
      });

      if (wave.current && nowMs - wave.current.t0 < LEAD + (wk.reach + 1) * wk.stagger + RISE)
        busy = true;
      else wave.current = null;

      frame.set(nowMs);
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  /* the handle is cleared as well as cancelled: `run` reads a
     non-zero handle as "already running", and StrictMode's
     rehearsal unmount would otherwise leave one behind that
     nothing is running under */
  /* a knob moving is a reason to re-settle */
  /* [Pally] 两个 useEffect 合成一个：卸载时清 rAF 并把 handle 归零；挂载时起
     一次循环让第一颗的 ink 落位。NSH 组件只跑一次，props 不会变，`go()` 自己
     会调 run()，所以不需要按依赖重跑的第二个 effect。 */
  effect(() => {
    run();
    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
  });

  /* ── changing step ───────────────────────────────────────
     Every edge gets one timed move to its new place, and the
     wave is started from where the bar left. */
  /* [Pally] 原实现用 `live.current` 避开 React 的闭包；NSH 的 signal 永远是
     当前值，直接读 `at()`。fromHand / prog 归零随自动播放一起移除。 */
  function go(to: number) {
    const cur = at();
    if (to === cur) return;
    const will = layout(n, to);
    const nowMs = performance.now();
    if (!still) {
      dots.forEach((d, i) => {
        d.l.tw = { from: d.l.x, to: will[i][0], t0: nowMs };
        d.r.tw = { from: d.r.x, to: will[i][1], t0: nowMs };
      });
      wave.current = { t0: nowMs, origin: to, from: cur };
    }
    at.set(to);
    props.onStep?.(to);
    run();
  }

  /* from the end, a press starts over — and the bar crosses
     the whole row back to the first dot */
  /* [Pally] toggle / pick 合并成一个「下一步」：没有播放按钮、没有自动播放，
     整块 slab 是唯一的按钮，按一下走一步，最后一步再按回到第一颗 —— 正是上面
     原注释写的那次跨越整排的回落，wake 的 reach 也只有在这一次才用得满。 */
  const next = () => go(at() < n - 1 ? at() + 1 : 0);

  /* [Pally] 受控步：外部状态（如 Onboarding 的返回 / 继续 / 跳过）驱动的变化
     经同一个 `go()` 走，动画与 wake 与按下完全一致；`at()` 自己的变化不会再
     进这里（`go` 内部已做同值短路）。 */
  effect(() => {
    const s = props.step;
    if (!s) return;
    const to = clamp(Math.round(s()), 0, n - 1);
    if (to !== at()) go(to);
  });

  /* ── the wake, this frame ────────────────────────────────
     Only the dots the bar crossed, in the order it crossed
     them, and only as far back from the landing as the knob
     reaches; the landing bar answers last. The ink shares the
     transform, so the two never disagree about the shape. */
  /* [Pally] `const now = performance.now()` 在 React 每次 render 重算；NSH 组件
     体只跑一次，所以收进一个读 `frame()` 的派生函数，JSX 里现读。 */
  const shape = (d: Dot, i: number, now: number) => {
    let sy = 1;
    const w = wave.current;
    if (w) {
      const span = Math.abs(w.origin - w.from);
      const skip = Math.max(0, span - wk.reach);
      const lo = Math.min(w.from, w.origin);
      const hi = Math.max(w.from, w.origin);
      let delay = -1;
      let share = 1;
      if (i === w.origin) {
        delay = Math.min(span, wk.reach) * wk.stagger;
        share = wk.self;
      } else if (i >= lo && i <= hi) {
        /* its place in the crossing, and whether it is near
           enough the landing to be in the wake at all */
        const k = Math.abs(i - w.from);
        if (span - k <= wk.reach) delay = (k - skip) * wk.stagger;
      }
      if (delay >= 0) {
        const u = (now - w.t0 - LEAD - delay) / RISE;
        if (u > 0 && u < 1) sy = 1 + Math.sin(Math.PI * u) * wk.amp * share;
      }
    }
    /* [Pally] `translateX(...)px scaleY(...)` → NSH 的 transform 步骤数组；
       toFixed 只是字符串精度，这里直接给数值。 */
    return [{ translateX: d.l.x }, { scaleY: sy }];
  };

  const dotStyle = (d: Dot, i: number): ViewStyle => {
    const now = frame();
    return {
      ...SPL_DOT,
      width: Math.max(0, d.r.x - d.l.x),
      transform: shape(d, i, now),
    };
  };

  const inkStyle = (d: Dot, i: number): ViewStyle => {
    frame();
    const w = Math.max(0, d.r.x - d.l.x);
    return {
      ...SPL_INK,
      /* never narrower than a dot, so a fill starting is a dot
         of ink and not a sliver */
      width: d.ink > 0.001 ? Math.max(Math.min(DOT, w), w * d.ink) : 0,
      /* …and that dot fades in over the first few
         per cent, or a step that has only just
         started looks like one already done */
      opacity: i === at() ? Math.min(1, d.ink * 14) : 1,
    };
  };

  const slots0 = layout(n, 0);
  /* [Pally] Array.prototype.at(-1) 在 QuickJS 上不保险，用下标取最后一格右边界。 */
  const width = slots0[n - 1][1];

  /* [Pally] interactive=false：slab 是纯视觉面——不接按压 / 命中区 / 焦点环 /
     pointer 光标，role 也从 button 降为 none；其余几何不动。 */
  const slabStyle: ViewStyle = {
    ...SPL_SLAB,
    padding: PAD,
    borderRadius: H / 2,
    ...(stroke ? { boxShadow: HAIRLINE } : {}),
    ...(interactive ? SLAB_POINTER : {}),
  };

  return (
    <View
      testID={props.testID ?? "spl"}
      role="group"
      accessibilityLabel={props.accessibilityLabel ?? `Step ${at() + 1} of ${n}`}
      style={SPL_ROOT}
    >
      <View style={SPL_ROW}>
        <View
          testID="spl-next"
          role={interactive ? "button" : "none"}
          accessibilityLabel={interactive ? "Next step" : undefined}
          onPress={interactive ? next : undefined}
          hitSlop={interactive ? DOT_HIT : undefined}
          focusStyle={interactive ? { boxShadow: FOCUS_RING } : undefined}
          /* [Pally] `data-playing={playing}` 没有对应项，且改造后没有 playing 态。 */
          style={slabStyle}
        >
          <View accessibilityElementsHidden style={{ ...SPL_TRACK, width, height: DOT }}>
            {dots.map((d, i) => (
              <View testID={`spl-dot-${i}`} style={dotStyle(d, i)}>
                <View style={inkStyle(d, i)} />
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

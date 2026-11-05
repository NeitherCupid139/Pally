// MagneticSelect —— 从 Bencho 的 Magnetic select 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`（返回 cleanup），指针走
//     `onMouseMove` / `onMouseLeave`（NSH 的 `MouseEvent.position` 已是视图内坐标，
//     且每帧至多一次），`reduceMotion` 代替 `window.matchMedia`。
//  2. 没有 framer-motion：`motion.button` 的 spring 过渡换成 NSH 原生
//     `AnimatedValue.spring(to, { stiffness, damping, mass })` —— 与原实现同一组参数
//     （`damping = 2*sqrt(k*mass)*zeta`），原生逐帧跑、不占 JS rAF；错峰用
//     `setTimeout` 落地 22ms 一步。仓库在画廊没有 package.json，且 AGENTS.md 铁律
//     3 / 7 禁 react 与第二个 JS 运行时，故不执行 `npm i framer-motion`：
//     framer-motion 需要 React，装了也没有能渲染它的宿主。
//  3. 没有样式表：仓库 0 个 .css 文件，所有样式是内联 `style` 对象。下面
//     「the stylesheet, translated」段原样保留原 CSS 的全部注释与规则，逐条翻成
//     ViewStyle；CSS 自定义属性 / `color-mix()` / `[data-*]` 选择器 / `@media` 用
//     局部常量、rgba() 拼串、`stroke` prop 与 `reduceMotion` 分支落地。
//  4. 六个 Bencho 设计令牌映射到 Pally 自己的令牌（见 MAG），没有对应项的只在本文件
//     内定义，不写进 `tokens.ts`，不进全局。本批令牌**没有以 -rgb 结尾的**；但 CSS 的
//     `color-mix(... transparent)` 要拼 rgba()，故从映射后的 `--fill-on` 令牌局部解析出
//     「三个裸数字」（`fillOnRgb`），仅用于拼串。
//  5. MARKS 指向本仓库的本地图片（`shared/ui/src/assets/apps/` 的 7 张 PNG，`import`
//     进 bundle），不用 Bencho 的图片、也不用远程图；FILE ORDER 即簇的顺序，第一张是中心。
//  6. 不进生产路径：与另外两份 Bencho 复刻并列放在 `apps/gallery/src/`。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import {
  Image, Text, View, createAnimatedValue, effect, reduceMotion, signal,
  type AnimatedValue, type ImageAsset, type MouseEvent, type ViewStyle,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import applePhotosPng from "../../../shared/ui/src/assets/apps/apple-photos.png";
import appleMusicPng from "../../../shared/ui/src/assets/apps/apple-music.png";
import appleWeatherPng from "../../../shared/ui/src/assets/apps/apple-weather.png";
import appleMapsPng from "../../../shared/ui/src/assets/apps/apple-maps.png";
import appleCalendarPng from "../../../shared/ui/src/assets/apps/apple-calendar.png";
import appleRemindersPng from "../../../shared/ui/src/assets/apps/apple-reminders.png";
import appleNotesPng from "../../../shared/ui/src/assets/apps/apple-notes.png";
/* [Pally] 「one spring, for everything that settles」在 Pally 的真源是
   `./ActionNode` 导出的 springOf / useSpring / clamp。这里只复用 clamp：
   本组件的弹簧是 framer-motion 那组 stiffness/damping/mass，NSH 原生
   `AnimatedValue.spring` 直接吃同样三个数，不必再抄第三份 rAF 循环。 */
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

/* Read once, the way the wheel and the pill nav do. A
   preference, not a live input. */
/* [Pally] `window.matchMedia` → NSH 自己的 `reduceMotion()`
   （见 shared/components/src/kit/motion.ts），仓库的「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();

/* MARKS was Bencho's own pictures, which is not licensed
   to travel. Point this at yours. */
/* [Pally] 指向 Pally 自己的图片：shared/ui 已在用的 7 张本地应用图标。
   `import` 的 .png 由 NSH 编进 bundle（原注释里 scripts/marks.sh 内联的
   理由在此同样成立：一张外链图离开这台机器就是死方块），不需要 network 授权。
   顺序即簇的顺序，第一张是中心（见 CLUSTER）。 */
const MARKS: ImageAsset[] = [
  applePhotosPng,
  appleMusicPng,
  appleWeatherPng,
  appleMapsPng,
  appleCalendarPng,
  appleRemindersPng,
  appleNotesPng,
];

/* ══ Magnetic select ═══════════════════════════════════════
   A cluster of options set close enough together to be in
   each other's way, and a selection that behaves like a
   magnet rather than a highlight: the one you press swells
   and takes the ink, and the rest are shoved radially out of
   its way — hardest next to it, barely at all at the edges.

   THE POINT IS THE FIELD, NOT THE ITEM. A normal segmented
   control moves an indicator and leaves the layout alone,
   which is why selecting in one feels like bookkeeping. Here
   the choice deforms its neighbourhood, so the answer to
   "which one is selected" is legible from three feet away
   with the shapes unreadable — it is the one everything else
   is leaning away from.

   ── AND IT IS A GROUP, NOT A ROW ─────────────────────────
   It was a row first, and a row wastes the idea. In a line
   there are two directions to be pushed and both of them are
   the same direction, so the field can only ever read as
   spacing; the falloff has to be inferred from how far along
   the row you are. In a cluster the shove is a VECTOR — each
   chip goes the way it actually lies from the magnet — and
   the same arithmetic suddenly reads as a field, because you
   can see it acting on every bearing at once.

   Every number still falls out of ONE decision: how far the
   selected chip grows. The room it needs is arithmetic from
   that, the shove is that room plus an aura, the aura decays
   with real distance, and the tilt is the aura's leftovers. */

/* [Pally] `clamp` 从 ./ActionNode 复用（同一颗共享 spring 所在的文件），
   不在本文件再抄第四份。 */
/* const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)); */

/* ── the options ───────────────────────────────────────────
   Pictures, and deliberately not icons. They were nine lucide
   shapes — a circle, a square, a triangle — chosen because a
   set of tools or weather states invites you to read the row
   instead of watching it, and this block has exactly one thing
   to show.

   Colour fields do that job better than outlines did. A shape
   at 19px is a thin mark in the middle of a 44px disc and most
   of the chip is empty; a picture IS the chip, so the cluster
   reads as seven objects rather than as seven containers with
   marks in them — and the field pushing them about has
   something to push.

   Inlined by scripts/marks.sh for the reason every picture on
   this bench is: the artifact bundle is one file and a linked
   image is a dead square the moment it leaves this machine.
   The FILE ORDER is the cluster order, so renaming them
   rearranges the component and nothing else has to know. */
const NAMES = MARKS.map((_, i) => `Option ${i + 1}`);

const CHIP = 44;
const H_PAD = 26;

/* ── the packing ───────────────────────────────────────────
   A hex lattice at a pitch of 48 against a 44 chip, so every
   neighbour sits 4px off touching and the cluster is as tight
   as it can be without the field having nowhere to push.

   THE REGULARITY IS THE POINT, and it is a reversal. These
   were hand-jittered before, on the reasoning that a lattice
   reads as a grid — true when the arrangement is the thing you
   are looking at, and wrong here, because the arrangement is
   the thing being DEFORMED. A field distorting an irregular
   scatter is hard to read as anything but a different
   scatter; the same field opening a hole in a honeycomb is
   unmistakable. You need the regular ground to see the
   disturbance against.

   ── AND THERE ARE TWO OF THEM, not a slider from four to
   nine. Every count between them was a worse version of one of
   these: five and six are a flower with a bite out of it,
   eight and nine are a flower with something stuck to the
   side. Three is a triangle and seven is the closed hexagon —
   the only two arrangements at this pitch where every chip has
   the same relationship to its neighbours, and the only two
   worth offering. A slider across six stops invited a drag to
   find the good one; there are two, so they are named.

   Points are taken from the lattice in rings outward, so each
   is the roundest blob available at that size, and the first
   is the centre — pressing a chip with neighbours on
   every side is the single best frame this component has, and
   the one the card should be caught in. Six is the default
   because it is a centre with a ring that is one short of
   closing: the notch keeps it from reading as a logo. */
const CLUSTER: Record<number, [number, number][]> = {
  3: [[0, -26], [22.5, 13], [-22.5, 13]],
  7: [[0, 0], [45, 0], [22.5, -39], [-22.5, -39], [-45, 0], [-22.5, 39], [22.5, 39]],
};

/* the spacing the falloff is measured in. Distances divided by
   this — the lattice pitch, so a chip one step away sits at
   far = 1 and
   the exponent below is reading a neighbourhood rather than a
   pixel count that would mean something different at every
   count. */
const PITCH = 45;

/* the two answers, and what the knob calls them */
const SIZES: Record<string, number> = { Small: 3, Large: 7 };

/* ── how fast the aura falls off, in those steps ───────────
   1.4 for as long as the chips were far enough apart not to
   care, and the tight packing is what set the real number.

   THE TIGHTEST PAIR IS NEVER BESIDE THE MAGNET. It is two
   chips on the same ray out of it — the near one shoved
   harder than the one behind it, so the pair closes by the
   difference between their pushes, and with 4px of slack
   there is nothing to absorb that. Measured at full Pull with
   1.4: every other pair in the cluster sat above 11px and
   that one was at 0.8, which is not overlapping and is well
   inside the margin where rounding could make it so.

   1.8 fixed it at a pitch of 48. At 46 — chips two pixels off
   touching — the same pair came back to exactly zero, because
   there is now almost no rest gap for the closing to eat.
   2.8 with a deeper cower is the answer: the field reaches a
   little further, which if anything reads as more of a field,
   and the chip the magnet is nearest gives up more of its own
   size. Both leave the PACKING alone, which is the point —
   the tightness is the resting picture and the clearance has
   to come from somewhere else. At a pitch of 45 the same pair
   came to 0.57px; these two take it to about two. */
const SPREAD = 2.8;

/* ── Bencho's six undeclared custom properties ───────────────────────────
   The source stylesheet reads these and never defines them. NSH has no CSS
   custom properties at all, so `var(--a, var(--b))` has to be resolved here.
   Every one of them is mapped to a token this project already uses for the
   same job; the one with no equivalent (--font-ui) is defined **locally, in
   this file** (the component's own root), and is not exported or added to
   `tokens.ts`.

     --card        → color.card            #f1f1f1   (--color-fd-card, card ground / fallback)
     --fill-slab   → color.popover         #fafafa  (--color-fd-popover, raised surface)
     --fill-on     → color.cardForeground  #0a0a0a  (--color-fd-card-foreground, ink on a card)
     --font-ui     → (no equivalent)      undefined  Pally has no UI-font token; NSH draws
                                                    the host's system UI face when fontFamily
                                                    is unset. Defined here as "don't set it".
     --ink         → color.foreground      #0a0a0a  (--color-fd-foreground, primary ink)
     --pane-edge   → color.border          rgba(204,204,204,0.5) (--color-fd-border, pane hairline)

   `color-mix(in srgb, var(--fill-on, #17181a) 12%, transparent)` needs rgba(),
   so the mapped --fill-on hex is parsed into THREE BARE NUMBERS ("10, 10, 10")
   below. That local token (`fillOnRgb`) is neither a colour nor an rgba() string;
   it is only ever interpolated into `rgba(${fillOnRgb}, alpha)`. Nothing ending
   in -rgb is exported or added to the global tokens.

   `fill()` / `onFill()` are literally `var(--fill-slab, var(--card))` /
   `var(--fill-on, #17181a)`: --card remains the fallback, as in the CSS. */
const MAG = {
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  /* 本地定义：没有 UI 字体令牌，就不写 fontFamily，交给 NSH 宿主系统字体。
     [Pally] NSH 的 fontFamily 是 TextStyle，本块没有任何文字，所以这个
     局部令牌落在组件自己的根上也不会漏到全局（见 MAG_ROOT 的注释）。 */
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  paneEdge: color.border,
} as const;
const fill = () => MAG.fillSlab ?? MAG.card;
const onFill = () => MAG.fillOn ?? MAG.ink;
/* 三个裸数字，不是颜色、不是 rgba 字符串；仅用于拼串。 */
const fillOnRgb = [1, 3, 5].map((i) => parseInt(onFill().slice(i, i + 2), 16)).join(", ");
const inkWash = (alpha: number) => `rgba(${fillOnRgb}, ${alpha})`;

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面是原 CSS 的
   全部注释与规则，逐条翻成下面的 style 对象。NSH 没有 CSS 自定义属性、
   color-mix()、[data-*] 选择器与 @media，对应处用 MAG / fill() / inkWash()、
   stroke prop 与 reduceMotion 分支落地。类名只作索引，不定义全局样式。 */

/* ══ Magnetic select ════════════════════════════════════════
   A cluster of chips that get out of the selected one's way.

   TWO ELEMENTS, TWO TRANSFORMS. The chip is placed by left/top
   and moved by Framer's transform; the skin inside it carries
   the CSS hover. They cannot share an element: CSS `scale` and
   `translate` are applied BEFORE `transform` rather than
   folded into it, so a rule here and a spring there do not
   average out, they fight every frame. So nothing in this file
   may set or transition a transform on .mag-chip, and the
   transitions below name their properties one at a time —
   a `transition: all` would sweep the transform up with the
   colours. */
/* .mag {
     position: relative;
     box-sizing: border-box;
     font-family: var(--font-ui);} */
/* [Pally] font-family: var(--font-ui) → MAG.fontUi（本地定义、无等价项）。
   NSH 的 fontFamily 只属于 TextStyle，而本块没有文字；不写 fontFamily 就是
   「用宿主系统 UI 字族」，且不会把新令牌漏到全局。 */
const MAG_ROOT: ViewStyle = {
  position: "relative",
  boxSizing: "border-box",
  /* fontFamily: MAG.fontUi —— 见上：[Pally] 本块无文字，故不设。 */
};

/* the chip is a POSITION and nothing else: no surface, no
   corner, no colour. Everything you can see is the skin */
/* .mag-chip {
     position: absolute;
     padding: 0;
     border: 0;
     background: none;
     cursor: pointer;
     -webkit-tap-highlight-color: transparent;} */
/* [Pally] NSH 的 View 本来就没有 padding / border / background；onPress 提供
   指针语义，-webkit-tap-highlight-color 没有对应项（QuickJS 无 DOM 原生拖拽）。 */
const MAG_CHIP: ViewStyle = { position: "absolute" };

/* .mag-skin {
     position: absolute;
     inset: 0;
     display: flex;
     align-items: center;
     justify-content: center; */
/* always round, and it is not a knob. A Corner control was
   here and it earned its removal: at 0 the chips are squares
   packed 4px apart on a hex lattice, which is a honeycomb
   made of the one shape that does not tile it — every pair
   that is not side by side meets corner to flat and the
   even spacing stops looking even. The tilt gives it away
   too: a rotated square sweeps a wider box than it occupies
   and eats the clearance, where a rotated circle is a
   circle and costs nothing. */
/*   border-radius: 50%; */
/* ── plain, until it is the one ─────────────────────────
     An unchosen chip is a blank disc: the slab, which is white
     on the light theme and the dark theme's own equivalent, so
     it reads as an empty circle either way rather than as a
     colour somebody chose. The picture belongs to the answer,
     not to the options. */
/*   background: var(--fill-slab, var(--card)); */
/* the pictures fill the chip, so they are what the corner
   cuts — the skin is the only thing that knows it is round */
/*   overflow: hidden; */
/* ── the hover, borrowed from the search block ───────────
     Its own note puts it best: it comes up a hair, and it is
     small enough to be felt rather than seen, because a hover
     state you NOTICE is a hover state that has said too much.
     Same 1.045 and the same curve, so the two blocks answer a
     cursor identically — and the surface answers with it,
     which is the part that stops 4.5% reading as a twitch.

     Deliberately not a spring. The field springs; this does
     not. A hover that bounces is the cursor being celebrated,
     and the cursor has not done anything yet. */
/* ── the lean, and nothing else ──────────────────────────
     One transform, doing one thing. It carried a hover swell
     as well until that was removed — see the note below.

     The 260ms is what makes a value changing every frame read
     as damping rather than as tracking. Same curve and same
     duration as the search field, because it is the same
     gesture. */
/*   transform: translate(var(--lx, 0px), var(--ly, 0px));
     transition:
       transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
       background-color 220ms ease,
       color 220ms ease;} */
/* [Pally] --lx / --ly 换成 transform: [{translateX}, {translateY}]；
   NSH 一个视图只有一条 transitionTimingFunction，故 background-color / color
   的 220ms ease 与 transform 的 220ms cubic-bezier 合为一条 220ms 曲线。
   border-radius: 50% → CHIP / 2（22pt，正好整圆）。
   @media (prefers-reduced-motion: reduce) 的 160ms 走 still 分支。 */
const MAG_SKIN = (lx: number, ly: number, still: boolean, stroke: boolean): ViewStyle => ({
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
  alignItems: "center",
  justifyContent: "center",
  borderRadius: CHIP / 2,
  backgroundColor: fill(),
  overflow: "hidden",
  transform: [{ translateX: lx }, { translateY: ly }],
  transitionProperty: "transform, colors",
  transitionDuration: still ? 160 : 220,
  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
  /* [data-stroke="on"] .mag-skin { box-shadow: inset 0 0 0 1px var(--pane-edge); }
     [Pally] NSH 没有属性选择器；这条规则落在组件自己的 stroke prop 上，
     不设全局开关（与 ActionNode.tsx 的 stroke 同一处理）。 */
  ...(stroke ? { boxShadow: `inset 0 0 0 1px ${MAG.paneEdge}` } : {}),
});

/* ── NOTHING ANSWERS A CURSOR ON ITS OWN ──────────────────
   There was a swell here: hover a chip and that chip grew
   4.5%. It is the ordinary thing to do and it is wrong for
   this component twice over.

   It is the only per-item response left, and it was the one
   you could see — a 4.5% swell on a 44px disc reads louder
   than the whole group leaning two to seven pixels, so the
   cluster looked like it was answering one chip at a time
   when the lean had already been made the group's.

   And it cannot be made group-wide, which is the deeper
   reason. A lean is a translation: apply it to every chip and
   the spacing is untouched. A swell is a scale, and scaling a
   cluster about its centre moves every chip away from every
   other — 4.5% across a 45px pitch is two pixels of gap
   opening on a cluster packed one pixel off touching. The
   gaps have to stay equal, so the only honest answer is that
   the hover does not resize anything at all.

   What the cursor still gets is the tone: the chip under it
   comes up a little, which is a change of ink rather than of
   geometry and costs the packing nothing. */
/* .mag-chip:hover .mag-skin {
     background: color-mix(in srgb, var(--fill-on, #17181a) 12%, transparent);} */
/* ── the chosen one is the only one with a PICTURE ─────────
   The others were drained to almost no saturation, which is a
   photograph you can still see and therefore still read as
   content — seven pictures, one of them brighter. Off
   entirely, the cluster is a set of blank discs and one
   answer, which is what a chooser is.

   240ms either way, so a selection crossing the cluster is one
   picture arriving as another leaves rather than a cut. */
/* .mag-skin .mag-mark {
     opacity: 0;
     transition: opacity 220ms ease;}
   .mag-chip[data-on] .mag-skin .mag-mark { opacity: 1; } */
/* the selected one lifts too — it is a circle you can point
   at like any other — but its surface is already the ink and
   has nowhere to go, so only the scale answers */
/* .mag-chip[data-on]:hover .mag-skin {
     background: var(--ink);
     color: var(--card);} */
/* [Pally] 两条 hover 规则合成一个 hoverStyle：选中项用 --ink，其余用 12% 墨洗。
   `color: var(--card)` 没有可继承的文字——chip 里只有一张图，故不写。 */
const MAG_HOVER = (on: boolean): ViewStyle => ({
  backgroundColor: on ? MAG.ink : inkWash(0.12),
});

/* the picture IS the chip: it fills the skin and the skin's
   own corner cuts it, so there is no second radius to keep in
   agreement with the first */
/* .mag-mark {
     display: block;
     width: 100%;
     height: 100%;
     object-fit: cover;} */
const MAG_MARK = (on: boolean): ViewStyle => ({
  opacity: on ? 1 : 0,
  transitionProperty: "opacity",
  transitionDuration: 220,
  transitionTimingFunction: "ease",
  width: "100%",
  height: "100%",
  objectFit: "cover",
});

/* @media (prefers-reduced-motion: reduce) {
     .mag-skin { transition-duration: 160ms; }
   } */
/* [Pally] 已并进 MAG_SKIN 的 `still ? 160 : 220`（NSH 没有 @media）。 */

/* ── the field, worked out once ──────────────────────────
     The chips need it to know where to go and the lean needs
     it to know where they went. Computed here rather than
     inside the map, because a copy of this arithmetic in two
     places is two things to keep in agreement. */
type Field = {
  far: number; fall: number; push: number; ux: number; uy: number;
  cx: number; cy: number;
};
type Geom = { grow: number; room: number; aura: number; tilt: number; cower: number };
type ChipValues = {
  x: AnimatedValue; y: AnimatedValue;
  sx: AnimatedValue; sy: AnimatedValue; rot: AnimatedValue;
};

export function MagneticSelect(props: {
  /* how many options, 4 to 9 */
  /* "small" is three, "large" is seven — see SIZES */
  size?: string;
  /* the strength of the whole field, 0-100 */
  pull?: number;
  /* how much it overshoots on the way to rest */
  bounce?: number;
  /* how far a chip leans toward the cursor near it, 0-100 */
  give?: number;
  /* [Pally] 原 CSS 的 `[data-stroke="on"]` 祖先属性选择器，NSH 没有属性选择器，
     故落到组件自己的 prop 上，不设全局开关。 */
  stroke?: boolean;
  /* [Pally] 让画廊示例能读到选择；原组件只把选择留在内部 state。 */
  onSelect?: (i: number) => void;
} = {}) {
  /* [Pally] 不解构 props：NSH 的组件体只跑一次，`props.x` 要在用到的地方现读，
     knobs 才会跟着变（同 shared/components/src/kit/kit-lanyard.tsx 的注释）。
     默认值随读取点走；`size` 决定几何，按挂载时读一次（Bencho 的「read once」偏好）。 */
  const n = Math.min(SIZES[props.size ?? "Large"] ?? 7, MARKS.length);
  const pts = CLUSTER[n];
  const still = stillness();

  /* ── it lands SELECTED, on the one in the middle ─────────
     A magnetic select drawn with nothing chosen is a cluster
     of chips: true of the component and a picture of the one
     state where it has nothing to say. */
  /* ── IT OPENS ON THE MIDDLE ONE ─────────────────────────
     Index 0 is the centre of the cluster by construction — the
     lattice points are taken in rings outward, so the first is
     always the hub. On Small there is no hub and it is simply
     the first of the three.

     The centre is also the only selection whose field is even:
     every other chip is the same distance from it, so they all
     move by the same amount and the spacing stays uniform all
     round. That makes it the honest still image of what this
     block does — and the one frame the card on the wall is
     caught in.

     null is still the type, because "nothing chosen" is a
     state this can reach and an index that happens to be
     invalid is not the same thing. */
  const sel = signal<number | null>(0);
  const at = () => {
    const s = sel();
    return s === null || s >= n ? null : s;
  };

  const choose = (i: number) => {
    if (i === at()) return;
    sel.set(i);
    props.onSelect?.(i);
  };

  /* ── ONE decision, and the rest is arithmetic ────────────
     GROW is the knob. ROOM is the space the swell physically
     takes on every side — half the extra width, exactly — so
     the neighbours are never merely *near* clear of it. AURA
     is the part that is not arithmetic: the push beyond what
     the geometry demands, which is the difference between a
     cluster making room and a cluster being repelled. */
  const geometry = (p: number): Geom => {
    const grow = 1.16 + 0.22 * p;
    const room = (CHIP * (grow - 1)) / 2;
    const aura = 3 + 9 * p;
    const tilt = 5 * p;
    /* the neighbours give up a little size as well as ground —
       the magnet takes the mass as well as the space, and the
       size it gives up is also the clearance that keeps the
       tightest pair from touching */
    const cower = 0.04 + 0.09 * p;
    return { grow, room, aura, tilt, cower };
  };

  /* ── AND EACH ONE LEANS TOWARD THE CURSOR ───────────────
     The field is what a chip does about the SELECTION. This is
     what it does about your hand: come within reach of one and
     it tips a few pixels your way, and lets go as you leave.

     A few pixels is the whole specification. Past about seven
     a chip stops acknowledging you and starts being something
     you are dragging, which is a different component. Same
     ceiling and the same curve the search field uses, because
     it is the same gesture and they should feel identical.

     AND IT IS THE GROUP THAT LEANS, not the chip. Tipping one
     disc on its own opens a gap on the side it came from and
     closes one on the side it went to — so a cluster packed a
     pixel off touching came apart wherever your cursor was.
     The spacing here is the whole picture; it has to survive
     being touched. Every chip moves by one shared vector: the
     group tips toward you as one body and the gaps are exactly
     what they were.

     ── AND THE VECTOR IS MEASURED FROM ONE POINT ───────────
     It was measured from whichever chip the cursor was nearest,
     which gave a group with seven possible origins. Crossing
     from one chip's territory to the next swapped the origin
     and the direction snapped with it, so moving over the
     cluster made it jerk about — worst in the middle, where
     the nearest chip changes every few pixels.

     One origin, the cluster's own centre, and the whole thing
     goes away: there is nothing to hand over to. It also means
     nothing here knows where the individual chips ARE, which
     is the honest shape for a behaviour that belongs to the
     group — the spaces between them stop being a thing the
     lean can notice.

     The magnitude RAMPS UP from the centre rather than peaking
     there, which is the other half of the same problem. Toward
     a point, the direction is whatever it is; AT the point it
     is nothing at all — so a lean that is strongest where its
     own direction is undefined spins on the spot. Zero at the
     centre, full at the cluster's edge, easing out past it.

     Measured from the chips' own resting geometry rather than
     from their rects. Reading a position off a thing this
     displaces is a feedback loop — it settles, but it settles
     by ringing, and on a 44px disc the ring is visible. The
     numbers below are the layout, which never moves. */
  /* how far past the cluster's own edge the lean survives */
  const FADE = 44;
  /* [Pally] `useRef` → 一个普通可变对象；`onMouseMove` 挂在外层 reach 视图上，
     它的 bounds 比 .mag 每边多 FADE，故指针走出簇之后仍能按 FADE 衰减。 */
  /* the centre it leans about, and how far its edge is */
  const hub = { x: 0, y: 0, r: 1 };
  const lean = signal({ x: 0, y: 0 });

  /* the box is the cluster's own bounds plus room for the
     field to spend itself in. Derived, so moving a point in
     the table above cannot push a chip off the block. */
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const W = Math.max(...xs) - minX + CHIP + H_PAD * 2;
  const H = Math.max(...ys) - minY + CHIP + H_PAD * 2;

  const fieldFor = (a: number | null, g: Geom): Field[] =>
    pts.map(([px, py], i) => {
      /* with no magnet there is no field: every chip sits on its
         own lattice point and the pushes are all zero */
      if (a === null) {
        return { far: 0, fall: 0, push: 0, ux: 0, uy: 0,
          cx: px - minX + H_PAD + CHIP / 2,
          cy: py - minY + H_PAD + CHIP / 2 };
      }
      const [ax, ay] = pts[a];
      const dx = px - ax;
      const dy = py - ay;
      const gap = Math.hypot(dx, dy);
      const far = gap / PITCH;
      /* the aura, spent. exp() rather than 1/d because an
         inverse law is violent at the first neighbour and flat
         everywhere after, so the cluster reads as one chip
         barged aside and four standing still. */
      const fall = i === a ? 0 : Math.exp(-(far - 1) / SPREAD);
      /* ── THE PUSH DOES NOT DECAY, and that is the fix ──────
         It was `room + aura * fall`, so a chip near the magnet
         moved further than the one behind it — and two chips on
         the same ray out of the magnet therefore CLOSED by the
         difference, while every other pair opened. That was the
         one pair in the cluster tighter than the rest, and it
         was the only pair anywhere that got tighter at all.

         Constant, it cannot happen: two chips on the same
         bearing move by the same amount and their spacing is
         exactly what it was. Nothing in the cluster ever
         compresses now; gaps only open.

         `fall` is still computed and still used — it drives the
         stagger and the tilt below, which is where a sense of
         the field reaching further at the front belongs. It was
         doing two jobs and only one of them was safe. */
      const push = i === a ? 0 : g.room + g.aura;
      /* ── AND THE DIRECTION IS THE BEARING ──────────────────
         Straight out along the line from the magnet, which is
         the whole reason for abandoning the row: in a line this
         reduces to a sign, and every chip is pushed along the
         same axis whatever its actual relationship to the one
         you pressed. */
      const ux = gap ? dx / gap : 0;
      const uy = gap ? dy / gap : 0;
      return { far, fall, push, ux, uy,
        /* where the chip comes to rest, in the block's own px */
        cx: px - minX + H_PAD + CHIP / 2 + ux * push,
        cy: py - minY + H_PAD + CHIP / 2 + uy * push };
    });

  /* ── the springs ─────────────────────────────────────────
     Bounce is a DAMPING RATIO, not a damping value: tie it to
     a raw number and the same setting is bouncy on one chip
     and dead on another, because each chip here springs at a
     different stiffness. As a ratio it means the same thing
     everywhere — 0.9 arrives and stops, 0.42 arrives and
     rings — and stiffness is then free to vary. */
  /* [Pally] framer-motion 的 `type: "spring"` 在这里就是 NSH 原生
     `AnimatedValue.spring`；stiffness / damping / mass 三个数原样传下去，
     不占 JS rAF（正是上面「loop parks itself」「no case for five more」想要的结果）。 */
  const springTo = (
    v: AnimatedValue, to: number,
    spring: { stiffness: number; damping: number; mass: number },
    delay: number, timers: number[],
  ) => {
    if (still) { v.set(to); return; }
    const fire = () => { void v.spring(to, spring); };
    /* ── and the far ones are LATE ────────────────────────────
       22ms a step. Fire them together and the
       cluster moves as a slab; stagger them and the
       shove travels outward, which is the difference
       between a layout change and a force. */
    if (delay > 0) timers.push(setTimeout(fire, delay));
    else fire();
  };

  /* [Pally] `initial={false}`：挂载时就带着选择落地，不组装自己。
     七颗芯片的动画值一律常驻（弹簧不能按条件创建），初值取 sel=0 的静止场。 */
  const p0 = clamp(props.pull ?? 55, 0, 100) / 100;
  const g0 = geometry(p0);
  const field0 = fieldFor(0, g0);
  const CHIPS: ChipValues[] = Array.from({ length: 7 }, (_, i) => {
    const f = field0[i];
    return {
      x: createAnimatedValue(f ? f.ux * f.push : 0),
      y: createAnimatedValue(f ? f.uy * f.push : 0),
      sx: createAnimatedValue(f ? (i === 0 ? g0.grow : 1 - g0.cower * f.fall) : 1),
      sy: createAnimatedValue(f ? (i === 0 ? g0.grow : 1 - g0.cower * f.fall) : 1),
      rot: createAnimatedValue(f ? f.ux * g0.tilt * f.fall : 0),
    };
  });

  /* [Pally] `useEffect` → `effect`：读 sel / pull / bounce 让弹簧随选择重新定标；
     返回 cleanup 清掉还没点火的错峰 timer，等价于原实现的清理。 */
  effect(() => {
    const a = at();
    const p = clamp(props.pull ?? 55, 0, 100) / 100;
    const g = geometry(p);
    const field = fieldFor(a, g);
    /* the cluster's middle, and the distance to the furthest
       chip's outer edge — the radius the ramp is measured in */
    hub.x = W / 2;
    hub.y = H / 2;
    hub.r = Math.max(1, ...field.map((f) =>
      Math.hypot(f.cx - W / 2, f.cy - H / 2) + CHIP / 2));

    const zeta = 0.9 - 0.48 * (clamp(props.bounce ?? 55, 0, 100) / 100);
    const swing = (k: number, mass: number) => ({
      stiffness: k,
      damping: 2 * Math.sqrt(k * mass) * zeta,
      mass,
    });
    const timers: number[] = [];
    field.forEach((f, i) => {
      const v = CHIPS[i];
      if (!v) return;
      const k = 300 + 280 * (1 - Math.min(f.far, 3) / 4);
      const wait = f.far * 0.022;
      const x = swing(k, 0.9);
      const y = swing(k, 0.9);
      const sx = swing(k * 1.24, 0.8);
      const sy = swing(k * 0.86, 0.95);
      const rot = swing(k * 0.8, 1);
      const on = i === a;
      springTo(v.x, f.ux * f.push, x, wait * 1000, timers);
      springTo(v.y, f.uy * f.push, y, wait * 1000, timers);
      springTo(v.sx, on ? g.grow : 1 - g.cower * f.fall, sx, wait * 1000, timers);
      springTo(v.sy, on ? g.grow : 1 - g.cower * f.fall, sy, wait * 1000, timers);
      springTo(v.rot, f.ux * g.tilt * f.fall, rot, wait * 1000, timers);
    });
    return () => { timers.forEach(clearTimeout); };
  });

  /* ── the lean, read off the pointer ─────────────────────
     One listener for the whole cluster and one rect per move,
     because the chips' positions come from `spots` rather than
     from the DOM. Throttled to a frame: a pointermove can
     arrive several times between paints and only the last one
     is worth anything.

     The block is drawn at a fraction on the wall and at a zoom
     on the canvas, so client pixels are divided back into the
     component's own before any distance is compared to REACH —
     otherwise the reach is a different size in every place the
     block appears. */
  /* [Pally] NSH 没有 document / getBoundingClientRect。`MouseEvent.position`
     已经是「视图内、变换已还原」的点，本身就是组件自己的坐标，故不需要那道
     `k = b.width / el.offsetWidth` 换算；onMouseMove 每帧至多一次，也不需要
     手工 rAF 节流。外层 reach 视图每边多 FADE，所以走出簇之后仍能读到衰减段。 */
  const read = (e: MouseEvent) => {
    const mx = e.position.x - FADE;
    const my = e.position.y - FADE;
    const { x: hx, y: hy, r } = hub;
    const dx = mx - hx;
    const dy = my - hy;
    const d = Math.hypot(dx, dy);
    /* nothing at the centre, full at the edge, and gone by
       FADE past it — see the note above */
    const rise = Math.min(1, d / r);
    const away = d <= r ? 1 : Math.max(0, 1 - (d - r) / FADE);
    /* the search field's ceiling, because it is the same
       gesture even though the curve into it is not */
    const drawn = rise * away * (2 + (clamp(props.give ?? 50, 0, 100) / 100) * 5);
    lean.set(drawn > 0
      ? { x: (dx / (d || 1)) * drawn, y: (dy / (d || 1)) * drawn }
      : { x: 0, y: 0 });
  };
  const gone = () => lean.set({ x: 0, y: 0 });

  return (
    <View
      /* [Pally] reach 视图：把 document 级 pointermove 收成组件自己的一块区域，
         每边多 FADE，让 `away` 的衰减段真的有机会走完；不画任何东西。 */
      style={{
        width: W + FADE * 2,
        height: H + FADE * 2,
        position: "relative",
        backgroundColor: "transparent",
      }}
      onMouseMove={still || !(props.give ?? 50) ? undefined : read}
      onMouseLeave={still || !(props.give ?? 50) ? undefined : gone}
    >
      {/* [Pally] .mag 仍是组件的根：绝对定位于 reach 视图的 FADE 偏移处，
          与 `position: relative` 一样是其子芯片的定位祖先。 */}
      <View
        style={{
          ...MAG_ROOT,
          position: "absolute",
          left: FADE,
          top: FADE,
          width: W,
          height: H,
        }}
        role="radiogroup"
        accessibilityLabel="Shape"
      >
        {pts.map(([px, py], i) => {
          const on = i === at();
          const v = CHIPS[i];

          return (
            <View
              testID={`mag-chip-${i}`}
              role="radio"
              accessibilityLabel={NAMES[i]}
              accessibilityState={{ checked: on }}
              style={{
                ...MAG_CHIP,
                left: px - minX + H_PAD,
                top: py - minY + H_PAD,
                width: CHIP,
                height: CHIP,
                /* nothing animates on mount — the block is drawn
                   with a selection already made, and a field that
                   assembles itself on page load reads as a loading
                   state rather than as a choice */
                transform: [
                  { translateX: v.x },
                  { translateY: v.y },
                  /* ── wide before it goes tall ────────────────
                     Two springs at different stiffnesses rather
                     than one scale, so the transient is
                     anisotropic and the rest state is not: X
                     leads, Y follows a beat behind, and the chip
                     flattens out and rounds up on its way to size.
                     This is the whole of the "jelly", and it is
                     four numbers rather than a keyframe track —
                     which matters, because a keyframed squash is
                     the same squash at every Bounce setting and
                     this one is not there at all when the spring
                     is critically damped. */
                  { scaleX: v.sx },
                  { scaleY: v.sy },
                  /* shoved things tip, and only the sideways part
                     of the shove tips them — a chip driven straight
                     up has nothing to lean into. The shapes carry
                     it even when the chip is a circle and the
                     rotation is otherwise invisible. */
                  { rotate: v.rot },
                ],
              }}
              onPress={() => choose(i)}
            >
              {/* ── the hover lives on its OWN element ────────
                  The button carries a Framer transform and this
                  carries a CSS one, because they cannot share:
                  CSS `scale` and `transform` are applied in
                  sequence rather than folded together, so a rule
                  here and a spring there fight every frame. Two
                  elements, two transforms, no argument — and it
                  buys the hover its own curve, which it needs,
                  since the spring that moves the field would
                  make a bouncy hover out of a lift that is meant
                  to be felt rather than seen. */}
              {/* ── the lean lives HERE, not on the button ────
                  The button's transform is Framer's — the field's
                  shove, the swell and the tilt, all on one spring
                  with a delay on it. A cursor-follow on that
                  spring would arrive late and keep arriving after
                  you had gone. The skin is the other element and
                  carries its own transform, which is also where
                  the hover swell already lives. */}
              {/* [Pally] 原实现把 --lx / --ly 写成 React.CSSProperties 自定义属性；
                  NSH 没有自定义属性，直接把 lean 写进 skin 的 transform。 */}
              <View
                style={MAG_SKIN(lean().x, lean().y, still, props.stroke ?? false)}
                hoverStyle={MAG_HOVER(on)}
              >
                <Image
                  src={MARKS[i]}
                  /* [Pally] `draggable={false}`：NSH 没有 DOM 原生图片拖拽，
                     原注释里「拖起图片会掐断 pointer 序列」的隐患不存在；
                     alt="" 同理，chip 的 accessibilityLabel 已承担无障碍名。 */
                  style={MAG_MARK(on)}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* [Pally] 画廊示例：把选择接到一行文字上，证明这一簇真的能点。 */
export function MagneticSelectDemo() {
  const chosen = signal("Option 1");
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <MagneticSelect onSelect={(i) => chosen.set(`Option ${i + 1}`)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`点一个圆盘，周围会被推开。当前选择：${chosen()}`}
      </Text>
    </View>
  );
}

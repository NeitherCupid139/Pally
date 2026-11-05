// ActionNode —— 从 Bencho 的 Action node 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（`apps/gallery`，开发用、不进生产路径）时的四处适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`（返回 cleanup），rAF 与
//     setTimeout 是 NSH QuickJS 的全局。指针 enter/out 换成 `onMouseEnter` /
//     `onMouseLeave`（NSH 的 mouseleave 已含「离开本视图及其子视图 / 窗口」语义）；
//     触屏无 hover，故卡片另带一个 onPress 开合（只加在触屏档，见组件内注释）。
//  2. 没有样式表：仓库 0 个 .css 文件，所有样式是内联 `style` 对象。下面把原 CSS
//     的每条规则逐条翻成 ViewStyle / TextStyle，注释原样保留在对应规则旁。
//     NSH 没有 CSS 自定义属性、`clip-path`、`color-mix()`、`calc()`、`[data-*]`
//     选择器与自定义属性过渡；对应处用局部常量、两个矩形、rgba() 与 `hoverStyle` 落地。
//  3. 不装 `lucide-react`：AGENTS.md 铁律 3 / 7 禁 react 与第二个 JS 运行时，且画廊
//     没有 package.json。仓库已把 lucide 1.62.0 全量 1908 个字形生成为数据
//     （`shared/components/src/icons-data.ts`），下面用 `createIcons` 取这一份的子集。
//  4. 十个 Bencho 设计令牌映射到 Pally 自己的令牌（见 NOD），没有对应项的只在
//     本文件内定义，不写进 `tokens.ts`，不进全局。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import { Image, Text, View, effect, platform, reduceMotion, signal } from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";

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

/* 0..100 into the two numbers a spring actually has.

   50 is what Humidity and Brightness were tuned at, which is
   the rule every elastic knob on this bench follows — see
   lab/motion. Turn the panel to the middle and nothing has
   changed.

   Both ends have to be usable, which is what fixes the range:
   at 0 it is slow and heavy and still arrives, at 100 it is
   quick with a visible overshoot, and nowhere in between does
   it ring for longer than it takes to read. */
/* The pair is chosen by DAMPING RATIO and then written back
   as stiffness and decay, because the ratio is the thing a
   person is actually setting and the two numbers on their own
   do not say what they add up to.

     zeta = -ln(d) / (2 * sqrt(k))

   The first version of this ran 0.06..0.26 stiffness against
   0.93..0.74 decay, which reads as a sensible spread and is
   not one: it puts zeta between 0.15 and 0.16 across the
   WHOLE range, so every setting overshot by about sixty per
   cent and the knob only changed how fast it did it. Pull's
   return went 130px past its own resting position and lifted
   the content off the top of the card.

     0   → zeta ~0.85, heavy, arrives without a ring
     50  → zeta ~0.41, near where Humidity and Brightness sit
     100 → zeta ~0.20, lively, two visible rebounds

   Both ends shippable, which is the constraint that fixed the
   numbers rather than taste. */
export const springOf = (tune: number) => ({
  /* stiffness: how hard it is pulled toward the target */
  k: 0.08 + (tune / 100) * 0.16,
  /* decay, per frame: how much of the velocity survives */
  d: 0.62 + (tune / 100) * 0.2,
});

/* Units matter. The snap threshold is absolute, so a caller
   works in pixels or in 0..100 — a spring driven over 0..1
   would be "settled" before it had visibly moved. */
export function useSpring(target: () => number, tune: () => number, instant: boolean) {
  /* [Pally] `useState`/`useRef` → 一个 signal + 三个闭包里的可变量。
     读 target()/tune() 让 effect 追踪它们；写 at 不在此 effect 里读，
     所以不会自激。`effect` 返回的 cleanup 等价于 useEffect 的清理。 */
  const at = signal(target());
  const cur = { value: target() };
  const vel = { value: 0 };
  let raf = 0;

  effect(() => {
    const to = target();
    const knobs = springOf(tune());
    if (instant) {
      cur.value = to;
      vel.value = 0;
      at.set(to);
      return;
    }
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      vel.value += (to - cur.value) * knobs.k * dt;
      vel.value *= Math.pow(knobs.d, dt);
      cur.value += vel.value * dt;
      if (Math.abs(to - cur.value) < 0.02 && Math.abs(vel.value) < 0.02) {
        cur.value = to;
        vel.value = 0;
        at.set(to);
        raf = 0;
        return;
      }
      at.set(cur.value);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    /* `tune` sits here beside `target` for the reason
       Brightness spells out: the loop closes over it, so
       without it a knob turned mid-flight would do nothing
       until something else restarted the effect. Restarting
       picks up from the refs, so it continues rather than
       snapping. */
  });

  return at;
}

/* Read once, the way the wheel and the pill nav do. A
   preference, not a live input. */
/* [Pally] NSH 自己的 `reduceMotion()` 就是仓库的「减少动态效果」来源
   （见 shared/components/src/kit/motion.ts），替代 window.matchMedia。 */
const stillness = () => reduceMotion();

/* AVATARS was Bencho's own pictures, which is not licensed
   to travel. Point this at yours. */
/* [Pally] 指向本仓库画廊已在用的演示头像（kit-display.tsx 的 AVATAR_IMG，
   apps/gallery/nsh.json 已把这些主机列入 network.hosts 白名单）。
   下面的 onError 回落到首字母，和原实现「照片加载不出来时的兜底」同义。 */
const AVATARS: Record<string, string> = {
  mara: "https://img.heroui.chat/image/avatar?w=400&h=400&u=3",
  ines: "https://heroui-assets.nyc3.cdn.digitaloceanspaces.com/avatars/blue.jpg",
  kai: "https://heroui-assets.nyc3.cdn.digitaloceanspaces.com/avatars/green.jpg",
};

/* ══ Action node ══════════════════════════════════════════
   A card for one step of an automation, with its controls
   folded into the corner until you want them.

   THE CONTROLS ARE THE COMPONENT. Everything else here — the
   mark, the name, the row of faces, the line about what it
   does — is a node card, and a node card is not an
   interaction. What this block is
   about is where a card's actions live when you are not using
   them, and the answer it argues for is: inside the corner
   they belong to.

   ── THEY COME OUT OF THE CORNER, THEY DO NOT ARRIVE AT IT ─
   The reflex is to fade a toolbar in above the card, and it
   is wrong in a way that is easy to miss: a control that
   fades in has no relationship to the thing it controls. It
   could belong to anything. These are drawn on an arc struck
   from the card's own top-right corner, they start AT that
   corner with no radius and no size, and they travel out
   along it — so the card is visibly where they came from and
   the corner is visibly what they are attached to.

   Which is also why they scale as they travel rather than
   arriving full size: a thing coming out of somewhere is
   small when it is still mostly inside it.

   ── ONE SPRING EACH, AND THE STAGGER IS A DELAY ON THE
      TARGET, NOT AN EASE ─────────────────────────────────
   Four springs, always constructed, because hooks cannot be
   conditional — the count knob decides how many are drawn,
   not how many exist. Each one is told to open a beat after
   the one before it, and the spring does the rest: the
   cascade is four objects with their own physics rather than
   one animation with offsets, which is the difference between
   a fan opening and a list appearing in order.

   Closing runs the other way, last out first back, so the
   fan folds into the corner rather than collapsing from the
   inside. */

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* the button and half of it. Everything else that has a size
   is measured off this one — the spacing, the hiding place,
   the air the block keeps — so the buttons grow by changing
   this number and nothing else. */
const DOT = 36;
const R = DOT / 2;

/* centre to centre along the path. A real distance rather
   than an angle, which is the point of laying these out by
   arc length: twelve pixels of air between two buttons is
   twelve pixels whatever the corner is doing. */
const SPACING = DOT + 12;

/* ── they ride the card's OWN corner, offset ───────────────
   The path is the card's outline pushed out by a constant
   distance: straight along the top edge, round the corner on
   an arc concentric with it, straight down the right edge.
   Buttons are placed by how far along that path they are.

   ── WHY NOT A CIRCLE STRUCK FROM ONE POINT ──────────────
   That is what this was, with the centre parked 26px inside
   the corner, and it only looked right at one corner radius —
   the 18 it was tuned against. Square the card off and the
   card's material comes out to meet a path that has not
   moved: measured at Corner 0, the middle button cleared the
   corner by 2px while the ones at the ends of the fan still
   had thirteen. Round it right up and the opposite happens.

   A circle also cannot go round more than the quarter between
   the two edges. Past that the buttons carry on rotating away
   from an edge that has stopped curving, and a wide fan put
   its end buttons THROUGH the card's top edge.

   An offset path has neither problem because it is the card's
   own shape: every point on it is exactly `gap` from the
   nearest card surface, corner or edge, at every radius.

   ── how far along the path a button sits ────────────────
   `s` is arc length measured from where the corner arc meets
   the top edge, so the corner occupies 0..len and anything
   outside that has run onto a straight. Returns the point and
   the direction out of the card there, which is what the
   button slides along when it opens. */
function ride(s: number, corner: number, off: number) {
  /* the offset arc is concentric with the card's, so its
     radius is the card's plus the offset — and floored just
     above zero for a square card, where the corner is a
     point and the arc is a quarter turn about it */
  const arc = Math.max(0.001, corner + off);
  const len = (arc * Math.PI) / 2;
  if (s <= 0) {
    /* along the top edge, going left */
    return { x: -corner + s, y: -off, nx: 0, ny: -1 };
  }
  if (s >= len) {
    /* down the right edge */
    return { x: off, y: corner + (s - len), nx: 1, ny: 0 };
  }
  const th = Math.PI / 2 - s / arc;
  return {
    x: -corner + arc * Math.cos(th),
    y: corner - arc * Math.sin(th),
    nx: Math.cos(th),
    ny: -Math.sin(th),
  };
}

/* ── where they hide, and it has to be PROVABLY inside ─────
   A point on the card's diagonal, far enough in that a whole
   button fits behind the card with nothing showing past the
   corner.

   It cannot simply be "back along the normal", which is what
   it was: a button over the top edge slid down behind the
   top edge fine, but the one sitting on the corner slid back
   toward a corner that, when Corner is 0, has no material in
   the diagonal to hide behind. Measured at Corner 1, four
   pixels of every folded button showed past the point.

   Two cases, because a rounded corner is bitten out of the
   very material a square one has:

     · corner >= R + 2, and the corner's own centre is the
       answer. It is `corner` from both edges and `corner`
       from the arc, so a button there is at least R inside
       everything, with two pixels to spare. The margin is not
       decoration: at exactly R the button is tangent to the
       boundary, which draws a hairline of it.

     · below that, and there is no room near the corner at
       all — the arc has eaten it. So go past the corner's
       disc entirely and stop where both edges are clear.

   The distance is along the diagonal, so this is one number.
   Nobody ever sees the position; what they see is that
   nothing shows when the fan is shut. */
const hideAt = (corner: number) =>
  corner >= R + 2
    ? corner * Math.SQRT2
    : Math.max(R * Math.SQRT2 + 2, corner * Math.SQRT2 + corner + 2);

/* ── Reach is the air between the card and the fan ─────────
   The scale is the original 0..100 one and the knob is
   allowed a narrow window of it: 20 to 40, which is 11px of
   gap to 16. That window is the whole of what is worth
   having — tighter and the buttons foul the corner, wider and
   they stop reading as attached to the card — so the knob
   spends all twenty of its steps inside it.

   NOT a pixel count, which it was for one revision and should
   not have been. Turning the number itself into pixels
   doubled every setting: 20 on this scale is 11px of air, and
   20 read as px is a fan sitting twice as far out as the one
   that had just been approved. The scale a value was judged
   on is part of the value. */
const gapPx = (reach: number) => 6 + (clamp(reach, 20, 40) / 100) * 24;

/* ── the air the BLOCK keeps above and below the card ─────
   The fan hangs outside the card, and until now it hung
   outside the block as well: the wrapper's box was the card
   and nothing else. That is right about width and wrong about
   height. The wall measures a component and pads what it
   measures, so a card reserving no vertical room of its own
   arrived as the squattest tile on the wall — 303px against
   neighbours at 364 and 424 — and the buttons the block is
   ABOUT were drawn in the tile's margin rather than in the
   block.

   So the block keeps the room the fan uses. Measured at the
   top of the Reach window and not at the current setting,
   because a box that changed size as the knob moved would
   resize its own tile on the wall while you dragged it. One
   constant, both sides, symmetrical so the card stays centred
   in the overlay.

   THE WIDTH IS UNTOUCHED, which was the whole of the old
   note: the wall scales by the LARGEST side, so a wider box
   is a smaller card. 300 across against 256 down keeps the
   width governing and the card exactly the size it was. */
const AIR = Math.ceil(gapPx(100) + DOT);

/* the beat between one button and the next, at the top of the
   range. 90ms is about as long as a cascade can be before the
   last one reads as late rather than as following. */
const BEAT = 90;

/* ── what the buttons do, and why these four ───────────────
   Connect, add a step, duplicate, settings: the four things
   you do to a node without opening it. They are all about the
   node's place in the flow, which is what a card in a canvas
   is for — running it is a property of the whole flow and
   belongs to the canvas, not to one step of it.

   Deliberately not delete. The one action here that cannot be
   undone does not belong in a row that appears under your
   cursor. */
/* [Pally] lucide 组件换成生成数据里的字形名（kebab），由 NodeIcons 画。 */
const ACTS = [
  { id: "link", label: "Connect", icon: "link-2" },
  { id: "add", label: "Add a step", icon: "plus" },
  { id: "copy", label: "Duplicate", icon: "copy" },
  { id: "settings", label: "Settings", icon: "settings-2" },
] as const;

/* ── who is on the step ────────────────────────────────────
   Three of the bench's own faces, from lab/avatars.ts, which
   is the same set the arrange list and the roster draw. One
   photograph of a person belongs to one person across the
   whole site: seeing the same face on three blocks reads as
   one product, and four different stock sets read as three.

   THREE PICTURED, not four. A row of four discs and a count
   beside them is most of the width of this card given over to
   who is on a step, which is the least urgent thing on it —
   see the note where the row is drawn. Three reads as a
   handful and leaves the sentence above room.

   Names are here because initials are the fallback when a
   photograph does not load, and a blank disc is worse than
   two letters. */
const CREW = [
  { id: "mara", name: "Mara Quinn" },
  { id: "ines", name: "Tom\u00e1s Oliveira" },
  { id: "kai", name: "Lars Andersen" },
];

/* ── and how many are on it altogether ─────────────────────
   The chip beside the faces is the DIFFERENCE, not a typed
   number. It read "+2" next to a row of four, which was right
   until the row became three and then quietly was not: the two
   halves of one fact, kept in two places, and only one of them
   edited. Six on the step, three pictured, three counted. */
const ON_STEP = 6;

const initials = (n: string) =>
  n.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/* ── the step's own number ─────────────────────────────────
   A node in a flow is identified by where it sits in the
   flow, not by the service it happens to call: two steps can
   both be Claude and they are not the same step. So the
   heading is the id and the service is a line under it — which
   is also what every automation tool on the market does, for
   the same reason. */
const NODE = "Node 07";

/* ── Bencho's ten undeclared custom properties ───────────────────────────
   The source stylesheet reads these and never defines them. NSH has no CSS
   custom properties at all, so `var(--a, var(--b))` has to be resolved here.
   Every one of them is mapped to a token this project already uses for the
   same job; the three with no equivalent (--font-ui, --ink-rgb, --wash) are
   defined **locally, in this file** (the component's own root), and are not
   exported or added to `tokens.ts`.

     --card        → color.card               #f1f1f1   (--color-fd-card, card ground / fallback)
     --fill-slab   → color.popover            #fafafa  (--color-fd-popover, raised surface)
     --fill-on     → color.cardForeground    #0a0a0a  (--color-fd-card-foreground, ink on a card)
     --font-ui     → (no equivalent)         undefined  Pally has no UI-font token; NSH draws
                                                      the host's system UI face when fontFamily
                                                      is unset. Defined here as "don't set it".
     --ink         → color.foreground        #0a0a0a  (--color-fd-foreground, primary ink / fallback)
     --ink-3       → color.popoverForeground #272727 (secondary foreground, the description)
     --ink-4       → color.mutedForeground   #737373 (muted-foreground, initials and +N)
     --ink-rgb     → (no equivalent)         "10, 10, 10"  THREE BARE NUMBERS, because the
                                                      sheet builds rgba() from it. Parsed from
                                                      color.foreground (#0a0a0a) below.
     --pane-edge   → color.border            rgba(204,204,204,0.5) (--color-fd-border, pane hairline)
     --wash        → (no equivalent)         0.06      alpha of the ink wash behind the mark;
                                                      Pally's kit uses the same 6% for
                                                      `T.surfaceSeparator` (surface-foreground/6).

   `fill()` / `onFill()` are literally `var(--fill-slab, var(--card))` /
   `var(--fill-on, var(--ink))`: --card and --ink remain the fallbacks, as in the CSS. */
const NOD = {
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  /* 本地定义：没有 UI 字体令牌，就不写 fontFamily，交给 NSH 宿主系统字体。 */
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  ink3: color.popoverForeground,
  ink4: color.mutedForeground,
  /* 本地定义：三个裸数字（不是颜色、不是 rgba 字符串），供下面拼 rgba() 用。 */
  inkRgb: [1, 3, 5].map((i) => parseInt(color.foreground.slice(i, i + 2), 16)).join(", "),
  paneEdge: color.border,
  wash: 0.06,
} as const;
const fill = () => NOD.fillSlab ?? NOD.card;
const onFill = () => NOD.fillOn ?? NOD.ink;
const inkWash = (alpha: number) => `rgba(${NOD.inkRgb}, ${alpha})`;

/* [Pally] 只取这五个字形，数据来自已生成的全量表；与 demos-icons.tsx 的
   `createIcons(ICONS)` 同一套画法（Canvas + Path2D / 苹果宿主走 SF Symbol）。 */
const NodeIcons = createIcons({
  "copy": ICONS.copy,
  "git-commit-horizontal": ICONS["git-commit-horizontal"],
  "link-2": ICONS["link-2"],
  "plus": ICONS.plus,
  "settings-2": ICONS["settings-2"],
});

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库没有 .css 文件；下面是原 CSS 的注释，规则逐条翻成下面的
   style 对象。原表开头那串 `[data-stroke="on"] .bal, .bar-rail, .fan-core,
   .step-pill, .liq-sw, .deck-card, .tick-row …` 是 Bencho 其它块的规则，
   Pally 没有这些块，故只保留注释、不引入死选择器；`.nod-card` / `.nod-act`
   两条落地为本组件的 `stroke` prop（在组件自己的根上，不设全局开关）。 */

/* ── the rest of them ────────────────────────────────────────
   Not every block has a ::before to hang a border on, and
   giving each one a pseudo-element it does not otherwise need
   is a lot of stylesheet for a hairline. A 1px spread shadow
   is the same mark by another means — the create menu has
   used exactly this since it was written, for exactly this
   reason — and it composites without touching layout.

   This is what makes Stroke honest on every entry rather than
   on the dozen that happened to be built on a glass pane. */

/* ── a ring on a metaball ────────────────────────────────────
   The reorder list's rows are blobs on a filtered layer, and a
   spread shadow drawn there does not survive: the blur smears
   it and the alpha row then crushes what is left to nothing,
   so Stroke appeared to do nothing on this block in either
   theme.

   The ring goes on the UNFILTERED twin instead. Every row is
   drawn twice — a blob that merges and an ink layer above it
   that carries the avatar and the name — and the two share
   their geometry exactly, so an outline on the top one traces
   the shape of the bottom one for free. */
/* ── and the node card ─────────────────────────────────────
   It drew its hairline unconditionally for a revision, which
   is the one thing a block with a Stroke control must not do:
   the control then reads as broken in the Off position,
   because the edge it promises to remove is still there. The
   ring follows the card's own corner, which is a knob. */
/* and the buttons, which have nothing else on them */

/* ══ Action node ══════════════════════════════════════════
   A node card whose controls live in its top-right corner
   until the pointer asks for them. The component owns the
   geometry — every number that decides where a button sits is
   in lab/ActionNode.tsx, because it is arithmetic on an arc
   and not a style. What is here is what the card and the
   buttons are MADE of.

   The vertical padding on .nod is set inline for the same
   reason: it is the fan's own reach, and a rule here would be
   a second copy of a number that already exists. */
/* ── the box is the card, plus air ABOVE AND BELOW ───────────────────────────────────
   Never beside. The wall sizes a component by its LARGEST
   side, so air reserved to the left or right is width the
   card does not get — which is what made this card draw at
   199 against a neighbour's 260 once. Height is free until it
   passes the width, and the fan needs somewhere of its own to
   be: see AIR in ActionNode.tsx. */

/* ── the card is painted OVER the fan ──────────────────────
   Which is what makes the buttons come out of the corner
   rather than out of the middle of the card. They are struck
   from a point 26px inside it, so at rest they are sitting
   under the card with nothing of them showing; travelling out
   along the arc is what brings them past the edge.

   Without this they emerge from inside the card, small, and
   grow — which reads as the card sprouting things rather than
   as a drawer being opened. One line of stacking, and the
   whole gesture changes meaning.

   `position: relative` only so z-index applies. Nothing here
   is offset. */

/* ── it lifts a hair while the fan is out ──────────────
     Not a hover state for its own sake: the card is the thing
     the buttons came out of, and a card that answers at the
     same moment they do reads as one object doing one thing.
     0.4px of travel — you would not find it if you looked for
     it, and you would miss it if it were not there. */
/* [Pally] 原注释写 0.4px，规则里是 `translate: 0 -1px`；数值按规则取 -1。
   NSH 的 translate 用 [x, y]，transitionProperty 用 "transform"。 */

/* the product's mark, on its own ground. A disc rather than a
   square because everything else in the card that stands for
   a service is a disc, and two shapes for one idea is how a
   card stops reading as a set. */
/* ── cut with the card, not pinned to a circle ──────────
     Written from the Corner knob — see the note on --nod-mark-r
     in ActionNode.tsx. At the top of the range it is 15, which
     on a 30px box is the disc this used to be, so nothing is
     lost at the end it came from.

     The FACES are not cut with it and must not be. A face is a
     photograph of a person, and how a photograph of a person is
     cut has nothing to do with the radius of the card it
     happens to be sitting on — the reorder list's note makes
     the same call about the same thing. The buttons on the fan
     stay discs for their own reason, written on the knob. */

/* ── the step's name ────────────────────────────────
   500, not 600. The bench uses 600 all over, but almost all of
   it is at 10 to 13px — furniture, where the weight is buying
   back legibility a small size gave away. At 15px nothing has
   been given away, so the same 600 is just loud, and it was
   the heaviest thing on a card whose whole subject is four
   quiet buttons.

   The badge beside it is what keeps the hierarchy: this line
   does not need to be bold to be the name, it needs to be the
   darkest and the largest, and it is both. */

/* The "Connected" badge that sat at the end of the header row
   is gone — see the note where it was drawn in ActionNode.tsx.
   Its rules went with it, and so did the green it used: a
   token kept alive for a rule nobody draws is the next thing
   somebody restyles by accident. */

/* ── the services, overlapped ──────────────────────────────
   A negative margin and a ring in the card's own colour, so
   the discs read as a stack rather than as a row with a
   spacing problem. The ring has to be the CARD's fill and not
   a fixed white: on the dark fill a white ring would draw
   four bright arcs across the middle of the card. */
/* ── after the sentence, and further from it than the
   sentence is from the name ───────────────────────────────
   The faces are a different KIND of thing from the two lines
   above them — a name and a description are one block of
   reading, and who is on the step is an aside under it. 16
   against the description's 13 is what says so. */
/* the fallback when a photograph does not load, which is
     what the initials in the component are for */

/* ── AND THE GREEN DOT IS GONE WITH IT ─────────────────────
   Two rules and a colour pair lived here: .nod-state, a row at
   the foot of the card holding a dot and the word Connected,
   and then .nod-dot and --nod-live after the pair moved up
   into the header badge. The badge has gone now, so the dot
   has nothing left to sit in and the token has nothing left to
   colour.

   Written down rather than simply deleted because the COLOUR
   was a decision and the next status dot on this bench will
   want it: #12b055 on light, #3ce085 on dark, which is the
   humidity wheel's pair. A text green (#16a34a) goes grey at
   seven pixels — a small mark needs a brighter one to read as
   the same colour. And no halo: a 3px spread at a tenth alpha
   makes a connection look like it is transmitting. */

/* ── the fan ───────────────────────────────────────────────
   A zero-sized box pinned to the card's top-right corner.
   Every button is absolutely placed against it and carries
   its own translate, so they all share one origin and the arc
   is the only thing that separates them.

   `position: absolute` with width 0: the anchor is a POINT,
   and giving it a size would mean every button's offset was
   measured from an edge that has nothing to do with the
   corner they are supposed to be coming out of. */

/* ── the pad that makes the fan reachable ───────────────
   Invisible, and it has no business being anything else: its
   whole job is to be part of .nod so that the air between the
   card and the buttons stops being a place the pointer can
   fall through. Shape, size and the bite out of it are all in
   ActionNode.tsx, where the geometry they follow lives.

   Inert until the fan is out. The card opens on its own hover
   and nothing else, and a pad that could open it would put a
   trigger in blank space beside the card. */
/* [Pally] NSH 没有 clip-path。原 polygon 是一个 L 形（整块减去左下角
   `0..bx × by..ph`），下面用两个矩形拼出同一块命中区，命中测试等价。 */

/* ── no shadow, and none to put back ───────────────────
     It had a soft lift, on the reasoning that a button off
     the edge of a card needs separating from the page. It
     does not: it is a filled disc on flat ground and the fill
     already separates it. What the shadow actually did was
     make four small objects look like they were hovering
     above a card they are supposed to have come out of.

     The hairline is the Stroke control's to draw and is not
     here either — a button outlined whatever that switch says
     makes the switch look broken. */
/* ── two writers, one scale ────────────────────────────
     The spring owns how far out of the corner a button is and
     the hover owns whether it is being pointed at, and both
     want to scale it. An inline `scale` beats any rule, so
     the component writes --pop instead and the two are
     multiplied here.

     ONLY --zoom IS TRANSITIONED, which is the whole reason
     for the split. A transition on `scale` itself would smooth
     the spring's own frames — two animations arguing over one
     property, which is the note Sound and Tilt both carry.
     --zoom changes twice per hover and can be eased; --pop
     changes every frame and must not be. */
/* [Pally] NSH 没有 CSS 自定义属性，两个写者改成两层 View：
   外层 `scale` 由弹簧逐帧给（无 transition），内层 `hoverStyle` 给
   --zoom 并用 transitionProperty 缓动。两层 scale 相乘 = calc(pop*zoom)，
   且仍只有 zoom 被缓动。 */

/* ── the hover is the size, and nothing else ───────────────
   It inverted first — ink disc, card-coloured glyph — which
   made four small buttons the darkest thing on screen the
   moment you went near them. Then it was eight per cent of
   ink mixed into the fill, which is quieter and still a
   second answer to a question the scale had already answered.

   So: one cue. The button grows and stays the colour it was.
   Nothing here changes the fill, which is why the rule above
   has no background transition left to run. */

export function ActionNode(props: {
  /* how far the fan travels out from the corner, 0..100 */
  /* the air between the card and the buttons, 20..40. It was
     the Reach knob; it is fixed at 25 and off the panel now
     (2026-09-26), and stays a prop so the value lives here. */
  reach?: number;
  /* the spring, 0..100 — see springOf in ./spring */
  bounce?: number;
  /* how far apart the buttons open, 0..100 */
  stagger?: number;
  /* how many of ACTS are drawn, 2..4 */
  count?: number;
  /* the card's own corner, in px. The buttons keep theirs. */
  corner?: number;
  /* [Pally] Bencho 的全局 `[data-stroke="on"]` 开关；放在组件自己的根上。 */
  stroke?: boolean;
  /* [Pally] 可选：把四个动作交给调用方，画廊示例用它显示最后点了哪个。 */
  onAction?: (id: string) => void;
} = {}) {
  /* [Pally] NSH 组件只跑一次，几何量在挂载时按 props 定下，和原实现每次
     render 重算等价；画廊示例用默认值，不传 props。 */
  const reach = props.reach ?? 25;
  const bounce = props.bounce ?? 20;
  const stagger = props.stagger ?? 55;
  const count = props.count ?? 4;
  const corner = props.corner ?? 20;
  const stroke = props.stroke ?? true;
  const n = clamp(Math.round(count), 2, 4);
  const still = stillness();
  /* [Pally] 触屏没有 hover（NSH 的 onMouseEnter 明确「never on touches」），
     而该页是 common 档、iOS 宿主也会打开画廊。卡片本身可点开合扇；
     只挂在卡片上，不挂在外层，避免和扇形按钮的 onPress 抢事件。 */
  const touch = platform.os === "ios" || platform.os === "android";

  /* ── open, and then open PER BUTTON ─────────────────────
     `on` is the pointer. `lit` is what each spring is aiming
     at, which is the same thing a moment later — and the
     moment is the stagger. Kept as four flags rather than as
     a count, so the reverse fold is the same mechanism read
     backwards rather than a second one. */
  const on = signal(false);
  const lit = [signal(false), signal(false), signal(false), signal(false)];
  let timers: number[] = [];

  effect(() => {
    timers.forEach(clearTimeout);
    timers = [];
    const isOn = on();
    const gap = still ? 0 : (clamp(stagger, 0, 100) / 100) * BEAT;
    for (let i = 0; i < 4; i += 1) {
      /* opening runs first to last; closing runs last to
         first, so the fan folds back into the corner in the
         order it came out of it */
      const place = isOn ? i : n - 1 - i;
      const atMs = gap * place;
      /* [Pally] 只写不读：若在此 effect 的追踪域里读 lit[i]() 会自激。
         signal 默认相等比较，写同值不通知。 */
      const set = () => lit[i].set(isOn);
      if (atMs <= 0) set();
      else timers.push(setTimeout(set, atMs));
    }
    return () => {
      timers.forEach(clearTimeout);
      timers = [];
    };
  });

  /* Four, always, whatever `count` says: a hook cannot be
     drawn conditionally and a spring nobody reads costs a
     number that never moves. */
  const p0 = useSpring(() => (lit[0]() ? 100 : 0), () => bounce, still);
  const p1 = useSpring(() => (lit[1]() ? 100 : 0), () => bounce, still);
  const p2 = useSpring(() => (lit[2]() ? 100 : 0), () => bounce, still);
  const p3 = useSpring(() => (lit[3]() ? 100 : 0), () => bounce, still);
  const p = [p0, p1, p2, p3];

  /* ── where each button ends up ──────────────────────────
     The path is offset from the card by the gap PLUS a
     button's own half, so the gap is measured from the card
     to the button's edge rather than to its middle.

     Centred on the corner's midpoint and spread by arc
     length, so the fan is symmetrical about the diagonal
     however many are on it and however square the card is.
     Laid out from the top edge down, so the cascade opens
     over the card's top and comes round. */
  const c = clamp(corner, 0, 32);
  const off = gapPx(reach) + R;
  const mid = ((c + off) * Math.PI) / 4;
  const spots = Array.from({ length: n }, (_, i) =>
    ride(mid + (i - (n - 1) / 2) * SPACING, c, off),
  );

  /* the one place they all fold back to */
  const deep = hideAt(c) / Math.SQRT2;
  const hid = { x: -deep, y: deep };

  /* ── the air between the card and the fan is a HOLE ─────
     The wrapper's box is the card and the buttons hang
     outside it, so the eleven to sixteen pixels of air the
     Reach knob puts between the two belong to nothing at all.
     Move the pointer from the card toward a button and it
     leaves .nod on the way across — the fan folds itself away
     from under the cursor that was reaching for it, and the
     buttons cannot be got at by hand. Only a jump that clears
     the gap in one frame ever landed on one.

     So the fan carries a hit area: the box its own buttons
     occupy, bled a little, hung off the same corner anchor
     they are. Measured off `spots`, so it follows Reach,
     Corner and the count without a second copy of the
     geometry living anywhere.

     Live only while the fan is open — an always-on pad would
     mean empty space beside the card opened it, which is the
     opposite complaint. */
  const BLEED = 6;
  const box = spots.reduce(
    (b, s) => ({
      l: Math.min(b.l, s.x - R - BLEED),
      r: Math.max(b.r, s.x + R + BLEED),
      t: Math.min(b.t, s.y - R - BLEED),
      d: Math.max(b.d, s.y + R + BLEED),
    }),
    /* seeded on the anchor, so the pad reaches back to the
       corner however far out the fan has been sent */
    { l: 0, r: 0, t: 0, d: 0 },
  );
  const pw = box.r - box.l;
  const ph = box.d - box.t;
  /* the corner itself, in the pad's own coordinates */
  const px = -box.l;
  const py = -box.t;

  /* ── and the bite taken out of it is INSIDE the card ────
     The pad is a rectangle and the card is in one corner of
     it, so a piece has to come out or the pad lies over the
     card's surface. Cut the quadrant — x < 0 and y > 0 — and
     the cut is too greedy: just outside a ROUNDED corner, on
     the diagonal, the material has pulled back but the
     quadrant has not, and that is exactly where the middle
     button's path crosses. It leaves a hole 0.41c deep, 8px
     at the default, in the one place the hand goes.

     x < -c with y > c is card at every radius, so that is the
     rectangle to lose: the card keeps its whole surface and
     the pad keeps every scrap of the air. */
  const bx = Math.max(0, px - c);
  const by = Math.min(ph, py + c);

  const put = (a: number, b: number, u: number) => a + (b - a) * u;
  const hairline = `0 0 0 1px ${NOD.paneEdge}`;
  const fontUi = NOD.fontUi ? { fontFamily: NOD.fontUi } : {};

  return (
    <View
      testID="nod"
      /* `.nod` —— the box is the card, plus air above and below.
         --font-ui 是本地定义的「不设置」，见 NOD。 */
      style={{
        position: "relative",
        width: "max-content",
        paddingTop: AIR,
        paddingBottom: AIR,
        ...fontUi,
      }}
      onMouseEnter={() => on.set(true)}
      /* ── `out` with a containment test, not `leave` ──────
         The same swap Tilt makes and for the same reason: the
         rehearsal's last beat walks a scripted pointer off the
         card carrying `relatedTarget: null`, which React never
         turns into a leave — so every card on the wall would
         finish its demo with the fan still out. */
      /* [Pally] NSH 只有 mouseleave，其定义就是「离开本视图及其子视图，
         或离开窗口」，已经等价于原实现的包含判断；onPointerCancel 无对应项。 */
      onMouseLeave={() => on.set(false)}
    >
      <View
        /* the card is PAINTED OVER the fan (z-index: 1) */
        onPress={touch ? () => on.set(!on()) : undefined}
        style={{
          position: "relative",
          zIndex: 1,
          boxSizing: "border-box",
          /* 272. It was 300, the width the rest of the wall is drawn
             at, and read as a banner rather than a node — a card on a
             canvas is taller than it looks wide. Narrower also draws it
             a touch larger on the wall, which scales by the longest
             side. */
          width: 272,
          padding: 20,
          borderRadius: c,
          backgroundColor: fill(),
          /* it lifts a hair while the fan is out */
          translate: [0, on() ? -1 : 0],
          transitionProperty: "transform",
          transitionDuration: 220,
          transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
          /* [data-stroke="on"] .nod-card —— 1px spread ring, local stroke prop */
          ...(stroke ? { boxShadow: hairline } : {}),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            accessibilityElementsHidden
            /* the product's mark, on its own ground; cut with the card */
            style={{
              width: 30,
              height: 30,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: Math.min(15, c * 0.47),
              /* background: rgba(var(--ink-rgb), var(--wash)) */
              backgroundColor: inkWash(NOD.wash),
            }}
          >
            {/* ── the mark, from the same set as the buttons ─
                lucide's git-commit-horizontal: a ring with a
                wire running out of either side of it. Which is
                what this card literally is — one step with a
                flow arriving and a flow leaving — where the
                diamond and the astroid before it were both
                shapes that STOOD FOR a step rather than
                drawing one.

                ── AND IT IS WIDER THAN THE OTHERS WERE ──────
                The glyph spans its full 24 units where those
                filled a square, so at the same nominal size it
                reads as a much lighter mark: 15 puts the ring
                at under four pixels. 18 is what gives the ring
                its weight back without the wires reaching the
                mark's own edge — measured, the glyph is 18
                across in a 30 box, so six pixels of air stay
                on each side.

                From the set rather than drawn by hand. The
                rule about not drawing marks is really a rule
                about not wearing somebody else's LOGO, and a
                shape out of the icon set the four buttons
                already use is the furthest thing from one. */}
            <NodeIcons name="git-commit-horizontal" size={18} weight={2} color={onFill()} />
          </View>
          <Text
            /* 500, not 600 —— see the note above. -0.01em at 16px = -0.16pt. */
            style={{ fontSize: 16, fontWeight: 500, letterSpacing: -0.16, color: onFill(), ...fontUi }}
          >
            {NODE}
          </Text>
          {/* ── AND THERE IS NO BADGE ANY MORE ─────────────
              A "Connected" pill sat here, green dot and all, at
              the right-hand end of this row. It had already
              survived being the wrong word once — it read
              "Action", which the mark and the sentence below
              both said better — and being moved up from a row
              of its own at the foot of the card.

              It is gone because of what this block IS. The
              controls are the component; the card is the thing
              they fold into. A status pill is the loudest
              element in the header and it belongs to a node
              card that does not exist, telling you about a
              connection to nothing — furniture arguing for
              attention on a card whose whole job is to sit
              still while the corner does the work.

              The header is the mark and the name now, which is
              as much card as the demonstration needs. */}
        </View>

        <Text
          /* 13/1.5, margin 13 0 0, --ink-3 */
          style={{ marginTop: 13, fontSize: 13, lineHeight: 19.5, color: NOD.ink3, ...fontUi }}
        >
          Reads the thread, writes a summary, and posts it back to the channel it
          came from.
        </Text>

        {/* ── the faces, and they come AFTER the sentence ───
            They sat between the name and the description,
            which put four photographs of people through the
            middle of a paragraph — the eye stopped on them and
            then had to go back for the line it was reading.

            A card like this reads name, then what the step
            does, then who is on it. The faces are the least
            urgent of the three and the heaviest to look at,
            which is exactly the thing to put last. */}
        <View
          accessibilityElementsHidden
          style={{ flexDirection: "row", alignItems: "center", marginTop: 16 }}
        >
          {CREW.map((person, i) => (
            <View
              style={{
                width: 24,
                height: 24,
                marginLeft: i ? -6 : 0,
                borderRadius: 999,
                overflow: "hidden",
                /* color-mix(in srgb, var(--fill-on, #17181a) 12%, transparent) */
                backgroundColor: inkWash(0.12),
                /* the ring has to be the CARD's fill and not a fixed white */
                boxShadow: `0 0 0 2px ${fill()}`,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CrewFace person={person} />
            </View>
          ))}
          <Text style={{ marginLeft: 8, fontSize: 11, fontWeight: 500, color: NOD.ink4, ...fontUi }}>
            {`+${ON_STEP - CREW.length}`}
          </Text>
        </View>
      </View>

      {/* ── the fan ──────────────────────────────────────────
          Anchored ON the corner, so every button's travel is
          measured from the one point they all came out of.
          Positioned rather than laid out: a flex row would put
          them in a line and the line is the thing this is
          arguing against. */}
      {/* ── anchored on the card's own top-right corner ──────
          Every spot above is measured from that point, so the
          fan needs no offset of its own and the arithmetic has
          one origin.

          THE FAN HANGS OUTSIDE THE BOX, which is deliberate
          and is what fixes the card looking half the size of
          every other block on the wall. The wall scales a
          component so its LARGEST side lands on 260 — so the
          air this used to reserve as padding was coming
          straight out of the card's own budget: a 375px box
          for a 288px card meant the card drew at 199 where a
          plain 300px block drew at 260.

          The buttons overflow instead. The wall's cards carry
          82px of vertical padding and centre what they hold,
          so there is room for the fan on both sides it uses,
          and the component's box is now the card and nothing
          else — which is also what centres the card in the
          tile. */}
      {/* `top: AIR`, not 0: an absolutely positioned child is
          laid against the PADDING box, so the air above pushes
          the card down and would leave the anchor behind at
          the top of the block. The corner it is struck from is
          the card's corner or it is nothing. */}
      <View
        style={{ position: "absolute", top: AIR, right: 0, width: 0, height: 0, zIndex: 0, pointerEvents: "box-none" }}
      >
        {/* the pad that makes the fan reachable; inert until the fan is out.
            The polygon's L is two NSH rects: the full top band and the right
            band below it — the bottom-left `0..bx × by..ph` is the bite. */}
        <View
          style={{
            position: "absolute",
            left: box.l,
            top: box.t,
            width: pw,
            height: by,
            pointerEvents: on() ? "auto" : "none",
          }}
        />
        <View
          style={{
            position: "absolute",
            left: box.l + bx,
            top: box.t + by,
            width: pw - bx,
            height: ph - by,
            pointerEvents: on() ? "auto" : "none",
          }}
        />
        {ACTS.slice(0, n).map((a, i) => {
          const spot = spots[i];
          /* ── out of the corner, in a straight line ───────
             From the hidden point to its place on the path,
             so the fan opens OUT of the corner rather than
             each button dropping off its own edge. Which is
             also the only version that can be hidden at every
             corner radius — see hideAt.

             `u` is not clamped, so the spring's overshoot
             carries each button a little past its place and
             back, rather than being flattened at the end of
             the journey. */
          return (
            <View
              testID={`nod-act-${a.id}`}
              /* two writers, one scale: this layer is --pop, driven by
                 the spring every frame, with NO transition on it. */
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: DOT,
                height: DOT,
                /* its own centre on the anchor before anything
                   moves it. Here rather than in the sheet
                   because it is exactly half a button, and a
                   copy of that over there is a number that
                   goes stale the day DOT changes — which it
                   just did. */
                marginTop: -R,
                marginLeft: -R,
                translate: [
                  put(hid.x, spot.x, clamp(p[i]() / 100, 0, 1.4)),
                  put(hid.y, spot.y, clamp(p[i]() / 100, 0, 1.4)),
                ],
                /* ── barely any scale, and no fade at all ──
                   Both were doing a job the stacking does
                   better now. A button hidden UNDER the card
                   does not need to be transparent to be
                   hidden, and a fade on something sliding out
                   of a drawer is the one cue that says it was
                   never really in there.

                   The 0.18 that is left is not concealment,
                   it is weight: a thing being pushed out
                   arrives at its full size a moment after it
                   arrives at its place, and the spring's own
                   overshoot carries the rest. */
                scale: 0.82 + 0.18 * Math.min(clamp(p[i]() / 100, 0, 1.4), 1),
              }}
            >
              <View
                role="button"
                accessibilityLabel={a.label}
                tooltip={<Text style={{ fontSize: 12 }}>{a.label}</Text>}
                /* hidden from the keyboard while it is folded
                   away: a control you cannot see should not be
                   the next thing tab lands on */
                focusable={on() ? true : false}
                onPress={() => props.onAction?.(a.id)}
                /* ONLY --zoom is transitioned; --pop above is not. */
                style={{
                  width: DOT,
                  height: DOT,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  backgroundColor: fill(),
                  cursor: "pointer",
                  ...(stroke ? { boxShadow: hairline } : {}),
                  transitionProperty: "transform",
                  transitionDuration: 160,
                  transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
                }}
                /* the hover is the size, and nothing else */
                hoverStyle={{ scale: 1.12 }}
              >
                {/* 16 in a 36 disc, which is the 14-in-32 the
                    smaller button had. A glyph that stayed put
                    while the disc grew would read as the button
                    getting emptier rather than bigger. */}
                <NodeIcons name={a.icon} size={16} weight={2} color={onFill()} />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* [Pally] 头像：照片加载失败（或没有 URL）就回落到首字母。NSH 的 Image 没有
   draggable —— 没有 DOM 原生拖拽，原实现那条注释里的隐患在这里不存在。 */
function CrewFace(props: { person: { id: string; name: string } }) {
  const broken = signal(false);
  const src = AVATARS[props.person.id];
  return (
    <If when={!!src && !broken()} else={<Text style={{ fontSize: 11, fontWeight: 500, color: NOD.ink4 }}>{initials(props.person.name)}</Text>}>
      <Image
        src={src}
        /* draggable={false} for the reason the arrange
           list documents: an img is natively
           draggable, and a drag started here cancels
           the pointer sequence the card is watching. */
        onError={() => broken.set(true)}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    </If>
  );
}

/* 画廊示例：把四个动作接到一行文字上，证明折进角里的按钮真的能点到。 */
export function ActionNodeDemo() {
  const last = signal("—");
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <ActionNode onAction={(id) => last.set(id)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`把指针移到卡片上，四个操作会从右上角沿弧线展开。最后操作：${last()}`}
      </Text>
    </View>
  );
}

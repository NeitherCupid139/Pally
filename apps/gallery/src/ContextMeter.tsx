// ContextMeter —— 从 Bencho 的 Context meter 复刻（MIT，https://bencho.dev/licence）。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / framer-motion：状态走 `signal`，副作用走 `effect`，`useRef` →
//     普通可变对象。四套动画的落法：
//     · 数字滚轮 = 每位一颗 `createMotion`，字符一变就 `play(…, { delay: i*70 })`
//       （MotionPlayOptions 原生带 delay）；0.18em 的起幅折成 5.4px，bezier 的
//       1.45 过冲照抄。blur(2px) 落不了地（OneTimeCode 的 otp-in 同款取舍），
//       留 translateY + opacity；旧字符的 exit（160ms 退场）没有双树同挂的
//       通道，瞬换——入场是主要观感。首次挂载不播（原 initial={false}）。
//     · 点阵涟漪 = 换挡时 `swapping` 信号 + swapT0，本体色由 frame 逐帧判
//       「过没过我的 DELAY」；覆盖生长（::after 的 ctx-grow / ctx-shrink）
//       是每颗变化点自己的 motion，`play(spec, { delay })` 垫在原延迟上——
//       fill 新色从 0 长满、drain 旧色缩掉，本体与覆盖的颜色分工照 CSS 语义。
//     · 条宽过渡 = flex-grow 没有 NSH 动画通道，JS 补间（820ms，
//       cubic-bezier(.65,0,.2,1) 手写求值）推一个 0..1 进度，宽度逐帧 mix。
//     · 挤压 wave 与分段 give = 各自的 motion `play`（760ms，keyframes 照抄），
//       重按自动重播——原实现靠 data-wave a/b 翻转重启，这里不需要。
//  2. 悬停改点按：NSH 没有 onPointerEnter / onPointerLeave / onFocus。
//     chips 点按亮该类（再点同一个收回）、bar 段点按同义、room 段点按清空；
//     200 个点不设按压（chips 承担同一交互）。dim 0.22 与大数字联动全保留。
//  3. 令牌：--fill-slab / --fill-on → 套件 color.popover / color.cardForeground
//     （映射同 OneTimeCode.tsx / DynamicIsland.tsx）；--card / --ink 是它们的
//     兜底，随映射一并吸收。color-mix(...) 全部折成显式混合（mixHex：ink 向
//     slab 按 α 插值出实色，叠在浅色卡上与 color-mix in srgb 同结果）。
//     五个 k-色是 Bencho 调过的写死色，照抄；--pane-edge / --signal 只服务
//     focus 圈，NSH 没有 focus 事件，随之舍弃；--font-ui 不设（宿主系统字）。
//  4. 网格 = NSH 的 display: "grid"（gridTemplateColumns / Rows / gap /
//     gridAutoFlow 都在），`repeat(20, 11px)` 原样落——固定轨道防亚像素的
//     那条注释照旧成立。
//  5. 不进生产路径：与同一批 Bencho 复刻并列放在 `apps/gallery/src/`，
//     独立条目（HeroUI 没有对应组件）。
//
// 下面所有来自 Bencho 的注释均原样保留；标 `[Pally]` 的是本次移植加的说明。

import {
  Text, View, createMotion, effect, reduceMotion, signal,
  type Easing, type MotionFrame, type MotionSpec, type ViewStyle,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";

/* Read once, the way the wheel and the pill nav do. A
   preference, not a live input. */
/* [Pally] `window.matchMedia` → NSH 的 `reduceMotion()`。 */
const stillness = () => reduceMotion();

/* ══ Context meter ════════════════════════════════════════
   A model's context window as a field of dots, one per thousand
   tokens. Each kind of content fills its own band, column by column,
   in its own strength of ink, and the empty room is a faint grid.
   Point at a chip, or at any dot, and that kind lights while the rest
   fall back, and the big number rolls to its share. Compact folds the
   conversation down: its dots go out in a ripple from the far end,
   the bands after it close up, and the count rolls down with them.

   ── EVERY DOT IS AN INDEX ───────────────────────────────
   Dot i belongs to whichever kind's running total it falls inside,
   so a dot never moves: compacting changes which kind each index
   belongs to, and the colour change is the animation. A delay that
   grows along the indices that changed makes it a ripple rather
   than a cut.

   ── THE FIGURE POPS IN ──────────────────────────────────
   The Price flow block's number pop-in, recycled: a digit that
   changes rises a hair out of a 2px blur and lands a touch past
   its mark, left to right 70ms apart — from below when the figure
   grows, from above when it shrinks. Every digit is keyed by its
   place and its value, so one that did not change never moves. */

type Kind = { id: string; name: string; k: number };
const KINDS: Kind[] = [
  { id: "sys", name: "System", k: 4.2 },
  { id: "tools", name: "Tools", k: 12.8 },
  { id: "files", name: "Files", k: 46.1 },
  { id: "chat", name: "Chat", k: 108.6 },
  { id: "mem", name: "Memory", k: 3.9 },
];
const CHAT_COMPACT = 30.4;
const WINDOW = 200;
/* 200 dots, one per thousand: 20 across, 10 down, each an exact
   11 by 11 on a 3px gap, so every one is the same true square */
const COLS = 20;
const ROWS = 10;
const DOT_W = 11;
const DOT_H = 11;
const GAP = 3;
export type MeterStyle = "Field" | "Bar";

const fmt = (k: number) => `${k.toFixed(1)}K`;

/* [Pally] 数字滚轮的入场（原 framer transition 的逐字翻译，文件头第 1 条）。 */
const rollSpec = (up: boolean): MotionSpec => ({
  duration: 500,
  easing: [0.34, 1.45, 0.64, 1] as Easing,
  keyframes: [
    { offset: 0, translateY: up ? 5.4 : -5.4, opacity: 0 },
    { offset: 1, translateY: 0, opacity: 1 },
  ] satisfies MotionFrame[],
});

/* biggest first, as it stands before compacting: the order of the
   field, the bar and the chips alike. Fixed, so Compact shrinks the
   chat in place rather than reshuffling the bands */
const ORDER = KINDS.map((_, i) => i).sort((a, b) => KINDS[b]!.k - KINDS[a]!.k);

/* which kind each dot is, before and after compacting: running
   totals, a dot per thousand. Both are fixed, so the dots that
   differ between them — and so the ripple's delays — are too */
const ownersFor = (sizes: number[]) => {
  const out: (number | null)[] = [];
  ORDER.forEach((ci) => {
    for (let j = 0; j < Math.round(sizes[ci]!) && out.length < WINDOW; j++) out.push(ci);
  });
  while (out.length < WINDOW) out.push(null);
  return out;
};
const OWNERS = [
  ownersFor(KINDS.map((c) => c.k)),
  ownersFor(KINDS.map((c) => (c.id === "chat" ? CHAT_COMPACT : c.k))),
];
const FIRST = OWNERS[0]!.findIndex((o, i) => o !== OWNERS[1]![i]);
const LAST = OWNERS[0]!.reduce<number>((l, o, i) => (o !== OWNERS[1]![i] ? i : l), FIRST);
/* the whole ripple fits inside the compact sound's squeeze: every dot
   that changes has started by RIPPLE ms, so the swap lands with the
   knock at ~280 rather than trailing on for a second after it.
   1 rather than 0 for the first, since 0 reads as "unchanged" */
const RIPPLE = 220;
const DELAY = OWNERS[0]!.map((o, i) => (o !== OWNERS[1]![i] ? 1 + Math.round(((i - FIRST) / (LAST - FIRST || 1)) * RIPPLE) : 0));

/* the bar's corners: OUTER at its two ends, INNER where pieces meet */
const OUTER = 6;
const INNER = 2;
const corners = (first: boolean, last: boolean): ViewStyle => ({
  borderTopLeftRadius: first ? OUTER : INNER,
  borderBottomLeftRadius: first ? OUTER : INNER,
  borderTopRightRadius: last ? OUTER : INNER,
  borderBottomRightRadius: last ? OUTER : INNER,
});

/* [Pally] 条宽补间的缓动：cubic-bezier(.65, 0, .2, 1) 手写求值
   （二分解 x、代回 y）。 */
const bez = (x1: number, y1: number, x2: number, y2: number) => (t: number) => {
  const cx = (p: number) => 3 * p * (1 - p) ** 2 * x1 + 3 * p ** 2 * (1 - p) * x2 + p ** 3;
  const cy = (p: number) => 3 * p * (1 - p) ** 2 * y1 + 3 * p ** 2 * (1 - p) * y2 + p ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (cx(mid) < t) lo = mid;
    else hi = mid;
  }
  return cy((lo + hi) / 2);
};
const BAR_EASE = bez(0.65, 0, 0.2, 1);
const BAR_MS = 820;

/* [Pally] 挤压 wave 与分段 give 的 keyframes（原 CSS keyframes 的逐帧翻译）；
   the squeeze: the chat gives as it folds, and a softer give runs
   down the bar after it. */
const PRESS_SPEC: MotionSpec = {
  duration: 760,
  easing: [0.33, 0, 0.2, 1] as Easing,
  keyframes: [
    { offset: 0, scale: 1 },
    { offset: 0.38, scale: 0.965 },
    { offset: 0.72, scale: 1.01 },
    { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
};
const giveSpec = (give: number): MotionSpec => ({
  duration: 760,
  easing: [0.33, 0, 0.2, 1] as Easing,
  keyframes: [
    { offset: 0, scaleY: 1 },
    { offset: 0.38, scaleY: give },
    { offset: 0.72, scaleY: 1.03 },
    { offset: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
});
const GIVE_STEP = 55;

/* [Pally] 点阵 swap 覆盖层的两段（原 ::after 的 ctx-grow / ctx-shrink）：
   短，让整场换色在 knock 前落定——那条理由照抄。 */
const SWAP_MS = 340;
const fillSpec: MotionSpec = {
  duration: SWAP_MS,
  easing: [0.34, 1.2, 0.64, 1] as Easing,
  keyframes: [
    { offset: 0, scale: 0 },
    { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
};
const drainSpec: MotionSpec = {
  duration: SWAP_MS,
  easing: [0.55, 0, 0.75, 0.4] as Easing,
  keyframes: [
    { offset: 0, scale: 1 },
    { offset: 1, scale: 0 },
  ] satisfies MotionFrame[],
};

/* [Pally] 令牌与写死色（文件头第 3 条）：fill-slab / fill-on 走套件令牌，
   k-五色照抄；color-mix 全部折成 mixHex。 */
const SLAB = () => color.popover ?? color.card ?? "#ffffff";
const INK = () => color.cardForeground ?? color.foreground ?? "#17181a";
const hexOf = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixHex = (a: string, b: string, t: number) => {
  const [r1, g1, b1] = hexOf(a);
  const [r2, g2, b2] = hexOf(b);
  const f = (x: number, y: number) => Math.round(x * t + y * (1 - t));
  return `#${[f(r1, r2), f(g1, g2), f(b1, b2)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};
/* the cool half of the wheel only, rose round through blue to green:
   no orange or yellow, so the set stays one family, but each step is
   a clear jump in hue so no two kinds can be mistaken */
const KIND_COLOR: Record<string, string> = {
  sys: "#ec4f8c",
  tools: "#9a5cf6",
  files: "#3d7ef5",
  chat: "#1db4cc",
  mem: "#2ccb7e",
};
/* mono: the kinds as strengths of the ink, strongest first */
const monoColor = (id: string) => {
  const a = id === "sys" ? 1 : id === "tools" ? 0.76 : id === "files" ? 0.54 : id === "chat" ? 0.36 : 0.22;
  return mixHex(INK(), SLAB(), a);
};
const kindColor = (id: string, mono: boolean) => (mono ? monoColor(id) : KIND_COLOR[id]!);
/* --ctx-empty：fill-on 8% 调进 fill-slab */
const EMPTY = () => mixHex(INK(), SLAB(), 0.08);

export function ContextMeter(props: {
  /* a field of dots, or one stacked bar */
  style?: MeterStyle;
  /* the five hues, or strengths of the ink */
  colour?: "Colour" | "Mono";
} = {}) {
  /* [Pally] 不解构 props；style / colour 在 JSX 里现读（示例的旋钮活）。 */
  const still = stillness();

  const compact = signal(false);
  const hot = signal<string | null>(null);
  /* the swap only plays once Compact has been pressed: on first paint
     there is nothing to swap from */
  const moved = signal(false);

  /* [Pally] bar 宽补间：显示尺寸数组（flexGrow 的来源）+ 0..1 进度；
     frame 是逐帧重推导的扳机。 */
  const frame = signal(performance.now());
  const barSizes = signal<number[]>(KINDS.map((c) => c.k));
  const tween = { from: KINDS.map((c) => c.k), to: KINDS.map((c) => c.k), t0: 0, on: false };
  let raf = 0;
  const timers: number[] = [];
  const later = (fn: () => void, ms: number) => {
    timers.push(setTimeout(fn, ms));
  };

  /* [Pally] 点阵 swap：方向 + 起拍时刻；每颗变化点自己的覆盖层 motion。 */
  const swapping = signal<null | "fill" | "drain">(null);
  const swapT0 = { current: 0 };
  const swapMotions = DELAY.map((d) =>
    d > 0 ? { fill: createMotion(), drain: createMotion(), delay: d } : null,
  );

  /* [Pally] wave（场/条共用一颗，重按重播）与 bar 各段的 give
     （chat 0.78、其余 0.93；room 段不给，原 :not(.ctx-seg-room)）。 */
  const pressMotion = createMotion();
  const giveMotions = ORDER.map((ci) => ({
    give: KINDS[ci]!.id === "chat" ? 0.78 : 0.93,
    m: createMotion(),
  }));

  const targetSizes = () => KINDS.map((c) => (c.id === "chat" && compact() ? CHAT_COMPACT : c.k));
  const used = () => targetSizes().reduce((a, b) => a + b, 0);

  /* ── the one loop ────────────────────────────────────────
     条宽补间进行中、或点阵 swap 未落定，就逐帧推导；其余时刻停车。 */
  const wake = () => {
    if (raf) return;
    const tick = () => {
      const now = performance.now();
      let busy = false;
      if (tween.on) {
        const p = still ? 1 : Math.min(1, (now - tween.t0) / BAR_MS);
        const e = BAR_EASE(p);
        barSizes.set(tween.from.map((f, i) => f + (tween.to[i]! - f) * e));
        if (p >= 1) tween.on = false;
        else busy = true;
      }
      if (swapping() !== null) busy = true;
      frame.set(now);
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  effect(() => () => {
    cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
  });

  const setCompact = (next: boolean) => {
    moved.set(true);
    compact.set(next);
    /* the bar: one segment per kind, as wide as its share, and the
       room left as a faint tail. Compact eases the chat's width */
    /* ── COMPACT SQUEEZES, IT DOES NOT RESHUFFLE ──────────
       The order is the uncompacted one, biggest first, and it
       never changes: re-sorting made the chat and the files
       cross each other mid-move. The widths are real flex-grow
       transitions rather than a layout scale, so the corners
       stay true every frame; the chat gives a squeeze as it
       folds, and a softer one runs down the bar after it.
       `data-wave` flips a/b on every press, which is what
       restarts the keyframes. */
    /* [Pally] a/b 翻转不需要：重新 play 天然重启（文件头第 1 条）。 */
    tween.from = barSizes();
    tween.to = targetSizes();
    tween.t0 = performance.now();
    tween.on = !still;
    if (still) barSizes.set(tween.to);
    /* the field gives under the press as the bar does, its
       floor on the sound's knock */
    if (!still) {
      void pressMotion.play(PRESS_SPEC);
      giveMotions.forEach(({ m, give }, n) => {
        void m.play(giveSpec(give), { delay: n * GIVE_STEP });
      });
    }
    /* 点阵：涟漪换挡（收 = drain 旧色缩掉，回 = fill 新色长满）。 */
    swapT0.current = performance.now();
    swapping.set(still ? null : next ? "drain" : "fill");
    if (!still) {
      swapMotions.forEach((sw, i) => {
        if (!sw) return;
        if (next) void sw.drain.play(drainSpec, { delay: DELAY[i]! });
        else void sw.fill.play(fillSpec, { delay: DELAY[i]! });
      });
    }
    later(() => swapping.set(null), still ? 0 : RIPPLE + SWAP_MS + 60);
    wake();
  };

  /* [Pally] 大数字：target 与滚向（原实现的 render-body 判断折进
     JSX 派生——组件体只跑一次）。 */
  const rollState = { last: -1, up: true };
  const figure = () => {
    const hotId = hot();
    const hotKind = hotId ? KINDS.findIndex((c) => c.id === hotId) : -1;
    const target = hotKind >= 0 ? targetSizes()[hotKind]! : used();
    /* which way the wheels turn: up for more, down for less */
    if (target !== rollState.last) {
      rollState.up = target > rollState.last;
      rollState.last = target;
    }
    return {
      text: fmt(target),
      of: hotKind >= 0 ? KINDS[hotKind]!.name : `of ${WINDOW}K`,
      label: `${fmt(target)} ${hotKind >= 0 ? KINDS[hotKind]!.name : `of ${WINDOW}K`}`,
    };
  };

  /* [Pally] 每位一颗滚轮 motion：字符一变就播（delay i·70 原生带）；
     首次挂载不播（原 initial={false}）。 */
  const rollMotions = Array.from({ length: 8 }, () => createMotion());
  {
    const prev: (string | undefined)[] = [];
    for (let i = 0; i < 8; i++) {
      effect(() => {
        const c = figure().text[i] ?? "";
        if (prev[i] !== undefined && c && c !== prev[i] && /[0-9]/.test(c) && !still) {
          void rollMotions[i]!.play(rollSpec(rollState.up), { delay: i * 70 });
        }
        prev[i] = c;
      });
    }
  }

  const mono = () => props.colour === "Mono";
  const owner = () => OWNERS[compact() ? 1 : 0]!;
  const was = () => OWNERS[compact() ? 0 : 1]!;
  const colorOf = (o: number | null) => (o === null ? EMPTY() : kindColor(KINDS[o]!.id, mono()));

  /* [Pally] 点的本体色：fill 期间 = was（新色从覆盖层长出来），
     其余（drain 期间 / 完成 / 未动）= 当前 owner 色。 */
  const dotBase = (i: number) => {
    const d = DELAY[i]!;
    if (!moved() || !d || still || swapping() === null) return colorOf(owner()[i]!);
    if (swapping() === "fill" && performance.now() - swapT0.current < d + SWAP_MS) {
      return colorOf(was()[i]!);
    }
    return colorOf(owner()[i]!);
  };

  /* ── the field ─────────────────────────────────────────── */
  const fieldNode = () => {
    /* [Pally] swap 期间本体色按时间判：读 frame 让整格逐帧重推导。 */
    void frame();
    return (
    <View
      style={{
        display: "grid",
        gridAutoFlow: "column",
        gridTemplateColumns: `repeat(${COLS}, ${DOT_W}px)`,
        gridTemplateRows: `repeat(${ROWS}, ${DOT_H}px)`,
        gap: GAP,
        /* the field gives under the press as the bar does, its
           floor on the sound's knock */
        transform: pressMotion.transform,
      }}
    >
      {owner().map((_, i) => {
        const sw = swapMotions[i]!;
        const showOverlay = () => !!sw && moved() && swapping() !== null;
        return (
          <View style={{ width: DOT_W, height: DOT_H, borderRadius: 2, backgroundColor: dotBase(i), position: "relative" }}>
            {/* a dot changing kind is a new element, so its swap
               animation starts again; the rest keep theirs */}
            <If when={showOverlay()}>
              <View
                style={[
                  {
                    position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 2,
                    backgroundColor: swapping() === "fill" ? colorOf(owner()[i]!) : colorOf(was()[i]!),
                  },
                  swapping() === "fill" ? sw.fill.style : sw.drain.style,
                ]}
              />
            </If>
          </View>
        );
      })}
    </View>
    );
  };

  /* ── the bar ───────────────────────────────────────────── */
  const barNode = () => (
    <View
      style={{ flexDirection: "row", gap: 3, height: 40, transform: pressMotion.transform }}
    >
      {ORDER.map((ci, n) => {
        const c = KINDS[ci]!;
        const gm = giveMotions[n]!.m;
        /* [Pally] 原实现条子树 aria-hidden：段可点但不进无障碍树
           （chips 承担同一交互的语义面）。 */
        return (
          <View
            accessibilityElementsHidden
            onPress={() => hot.set(c.id)}
            style={[
              {
                flexGrow: barSizes()[ci]!,
                flexBasis: 0,
                minWidth: 3,
                /* the bar is one rounded shape cut into pieces: round at
                   its two ends, nearly square where two pieces meet */
                ...corners(n === 0, false),
                backgroundColor: kindColor(c.id, mono()),
                opacity: hot() !== null && c.id !== hot() ? 0.22 : 1,
              },
              ...(gm ? [gm.style] : []),
            ]}
          />
        );
      })}
      <View
        accessibilityElementsHidden
        onPress={() => hot.set(null)}
        style={{
          flexGrow: WINDOW - used(),
          flexBasis: 0,
          minWidth: 3,
          ...corners(false, true),
          backgroundColor: EMPTY(),
          opacity: hot() !== null ? 0.22 : 1,
        }}
      />
    </View>
  );

  const chips = ORDER.map((ci) => KINDS[ci]!);

  return (
    /* [Pally] .ctx 卡：slab 底、ink 字；user-select / focus 圈无对应。 */
    <View style={{ width: 309, padding: 16, borderRadius: 20, backgroundColor: SLAB() }}>
      {/* only what reads at a glance: the name, and the one action */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 16, lineHeight: 20, fontWeight: "500", letterSpacing: -0.16, color: INK() }}>Context</Text>
        {/* Undo is the way back, not the action: quieter than Compact in
            either fill — a fainter wash, and on a light card muted words
            （dark 卡的实心胶囊档没有 dark 卡，落成同一灰洗） */}
        <View
          role="button"
          accessibilityLabel={compact() ? "Undo" : "Compact"}
          onPress={() => setCompact(!compact())}
          activeStyle={{ transform: [{ scale: 0.96 }] }}
          style={{
            height: 28, paddingHorizontal: 12, borderRadius: 999, alignItems: "center", justifyContent: "center",
            backgroundColor: compact() ? mixHex(INK(), SLAB(), 0.05) : mixHex(INK(), SLAB(), 0.1),
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "500", color: compact() ? mixHex(INK(), SLAB(), 0.64) : INK() }}>
            {compact() ? "Undo" : "Compact"}
          </Text>
        </View>
      </View>

      {/* [Pally] 大数字 + of：滚轮对读屏隐藏，label 给全量文本
          （原 .ctx-sr + aria-live 的等价）；基线用 flex-end + 垫底对齐。 */}
      <View
        accessibilityLabel={figure().label}
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 12, marginBottom: 16 }}
      >
        <View style={{ flexDirection: "row" }} accessibilityElementsHidden>
          {figure().text.split("").map((c, i) => {
            {/* places counted from the right, so a new leading digit does not
               shift the keys of the ones already there */}
            const place = figure().text.length - 1 - i;
            if (!/[0-9]/.test(c)) {
              return <Text style={{ fontSize: 30, lineHeight: 34, fontWeight: "500", letterSpacing: -0.9, color: INK() }}>{c}</Text>;
            }
            {/* the odometer: each digit a wheel, a window one line tall */}
            return (
              <View style={{ height: 34, overflow: "hidden" }}>
                <Text
                  style={[
                    { fontSize: 30, lineHeight: 34, fontWeight: "500", letterSpacing: -0.9, fontVariant: ["tabular-nums"], color: INK() },
                    rollMotions[i]!.style,
                  ]}
                >
                  {c}
                </Text>
              </View>
            );
          })}
        </View>
        <Text style={{ fontSize: 13, color: mixHex(INK(), SLAB(), 0.52), paddingBottom: 4 }}>{figure().of}</Text>
      </View>

      {/* [Pally] 互斥三元：每次求值只建当前形态的那棵树（bar 补间期间
          不再逐帧白建 200 个点）。 */}
      {props.style === "Field" ? fieldNode() : barNode()}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 16 }}>
        {chips.map((c) => {
          const on = () => hot() === c.id;
          return (
            <View
              role="button"
              accessibilityLabel={c.name}
              onPress={() => hot.update((h) => (h === c.id ? null : c.id))}
              style={{
                flexDirection: "row", alignItems: "center", gap: 8, height: 32, paddingHorizontal: 12, borderRadius: 999,
                backgroundColor: on() ? mixHex(INK(), SLAB(), 0.12) : mixHex(INK(), SLAB(), 0.06),
                /* the chip gives a little under the pointer; keyed to
                   data-on rather than :hover, so hovering a kind in the
                   field presses its chip too */
                transform: on() && !still ? [{ scale: 0.975 }] : [],
              }}
            >
              <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: kindColor(c.id, mono()) }} />
              <Text style={{ fontSize: 13, color: INK() }}>{c.name}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* [Pally] 画廊示例：两颗旋钮（形态 Field/Bar、彩色/单色）。
   chips 与条段点按亮该类、再点收回；Compact 折叠对话。 */
export function ContextMeterDemo() {
  const style = signal<MeterStyle>("Bar");
  const colour = signal<"Colour" | "Mono">("Colour");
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
      <View style={{ flexDirection: "row", gap: 8 }}>
        {pill("条形", () => style.set("Bar"), style() === "Bar")}
        {pill("点阵", () => style.set("Field"), style() === "Field")}
        {pill(colour() === "Colour" ? "彩色" : "单色", () => colour.update((c) => (c === "Colour" ? "Mono" : "Colour")))}
      </View>
      <ContextMeter style={style()} colour={colour()} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        点分类芯片或条段亮那一类，大数字滚到它的占比；Compact 把对话折起来，点阵从远端涟漪排空。
      </Text>
    </View>
  );
}

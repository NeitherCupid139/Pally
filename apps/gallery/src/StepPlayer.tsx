// StepPlayer —— 圆点步进指示长条：当前步拉长为胶囊，步进带尾波动效。
//
// 移植到 Pally 画廊（`apps/gallery`，开发用、不进生产路径）时的适配，均为仓库现状决定：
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
//  3. 没有样式表：仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面
//     「the stylesheet, translated」段原样保留原 CSS 的全部注释与规则，逐条翻成
//     内联 ViewStyle。类名只作索引，不定义全局样式。

//     本文件内、组件自己的根上定义，不写进 `tokens.ts`、不进全局。以 -rgb 结尾的
//     两个是「三个裸数字」，因为 CSS 用它们拼 rgba()。

//


import { Text, View, effect, reduceMotion, signal, type ViewStyle } from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";


/* [Pally] 上面「and a play button」/「fills while the step runs」是原组件的
   描述；按人工指示改造后没有播放按钮、没有计时填充。注释原样保留，因为下面
   「EVERY DOT IS A PILL」与「THE WAKE」两段才是这次真正要抄的几何与数字。 */





/* [Pally] NSH 自己的 `reduceMotion()` 是仓库的「减少动态效果」来源
   （见 shared/components/src/kit/motion.ts），替代 window.matchMedia。 */
const stillness = () => reduceMotion();







/* [Pally] 从「inlined from lab/Sound」到这里，连同 QUART / SWING / useTween /
   PAUSE_L / PLAY_L / PAUSE_R / PLAY_R / quad() / Mark，描述的全是右侧播放按钮里
   那枚播放↔暂停形变标记。按人工指示「这右边的这个按钮是不需要的」，这一整块代码
   不落地；注释一字不改地留在上面，因为这些「为什么这个数字是这个值」正是复刻里
   最值得留下的部分。NSH 也没有 SVG `<path>` 可画它。 */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);


const DOT = 8;
const BAR = 36;
const GAP = 8;

const PAD = 14;
const H = DOT + PAD * 2;


const MOVE = 520;

const LEAD = 60;
const RISE = 300;

export const MIN_STEPS = 3;
export const MAX_STEPS = 8;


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


const wakeOf = (w: number) => ({
  amp: mix(0.26, 0.34, w),
  reach: 1 + Math.round(w * 7),
  self: mix(-0.7, 0.3, w),
  stagger: mix(70, 55, w),
});


const tune = (k: number, zeta: number) => ({ k, d: 1 - 2 * zeta * Math.sqrt(k) });
const SETTLE = tune(0.16, 1);

type Tween = { from: number; to: number; t0: number };
type Edge = { x: number; v: number; tw?: Tween };
type Dot = { l: Edge; r: Edge; ink: number };



const rgbTriple = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
const splPalette = () => ({
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  fillOnRgb: rgbTriple(color.cardForeground),

  fontUi: undefined as string | undefined,
  ink: color.foreground,
  ink2: color.secondaryForeground,
  inkRgb: rgbTriple(color.foreground),
  paneEdge: color.border,
});
const SPL = new Proxy({} as ReturnType<typeof splPalette>, {
  get: (_target, key) => splPalette()[key as keyof ReturnType<typeof splPalette>],
});
const fill = () => SPL.fillSlab ?? SPL.card;
const onFill = () => SPL.fillOn ?? SPL.ink;
const onFillRgb = () => SPL.fillOnRgb ?? SPL.inkRgb;
const fontUi = () => (SPL.fontUi ? { fontFamily: SPL.fontUi } : {});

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
const dotGrey = () => mixSolid(onFill(), fill(), 0.16);
/* [Pally] `rgba(var(--fill-on-rgb, var(--ink-rgb)), 0.45)`：三个裸数字直接拼进
   rgba()，这正是 -rgb 结尾的两个令牌必须是 "10, 10, 10" 的原因。 */
const focusRing = () => `0 0 0 2px ${fill()}, 0 0 0 4px rgba(${onFillRgb()}, 0.45)`;
const hairline = () => `0 0 0 1px ${SPL.paneEdge}`;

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





/* [Pally] font-family → fontUi（本地定义、无等价项）；本块没有文字，不写
   fontFamily 就是「用宿主系统 UI 字族」，且不会把新令牌漏到全局。Pally 没有
   canvas 的 grab halo，也没有右边的播放按钮，`position: relative` 保留给
   slab 的定位上下文。 */
const splRoot = (): ViewStyle => ({
  position: "relative",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 16,
  ...fontUi(),
});


/* [Pally] 右边的 .spl-tool 移除后，这一行只剩装圆点的那块 slab；gap 8 照留。 */
const SPL_ROW: ViewStyle = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
};


/* [Pally] `padding: PAD, borderRadius: H / 2` 原实现写在 JSX 的 inline style 上，
   这里与 CSS 规则合成一个 style 对象。整块 slab 现在是唯一的「下一步」按钮。 */
const splSlab = (): ViewStyle => ({
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
  backgroundColor: fill(),
  cursor: "pointer",
});


/* [Pally] 全局开关 → 组件自己根上的局部 stroke prop。 */


const SPL_TRACK: ViewStyle = { position: "relative", flex: "none" };



/* [Pally] `color-mix(...)` → DOT_GREY（见上，不透明灰，不是 alpha）。 */
const splDot = (): ViewStyle => ({
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  borderRadius: 999,
  backgroundColor: dotGrey(),
});




/* [Pally] 改造后圆点是纯视觉标记，唯一的按钮是整块 slab（本来就比 8px 大得多）；
   NSH 的 View 没有默认 padding / border，`::after` 的扩大命中区落在 slab 的
   `hitSlop` 上，仍是 -12px / -4px。 */
const DOT_HIT: Partial<{ top: number; right: number; bottom: number; left: number }> = {
  top: 12,
  right: 4,
  bottom: 12,
  left: 4,
};


/* [Pally] → slab 的 `focusStyle={{ boxShadow: FOCUS_RING }}`；NSH 没有 :focus-visible
   也没有 outline，焦点圈只在真正拿到焦点时画。 */


const splInk = (): ViewStyle => ({
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  borderRadius: 999,
  backgroundColor: onFill(),
});







/* [Pally] 以上五条规则全属于右边的播放按钮，按人工指示整块不落地。`--ink-2`
   的唯一消费者就是 .spl-go / .spl-go:hover，映射仍登记在 SPL 里。 */

export function StepPlayer(props: {
  
  steps?: number;
  
  /* [Pally] pace / 计时填充随自动播放一起移除；注释原样保留。 */
  
  wake?: number;
  /* [Pally] 原实现 的全局 `[data-stroke="on"]` 开关；放在组件自己的根上。 */
  stroke?: boolean;
  /* [Pally] testID 供自动化测试定位。 */
  testID?: string;
  /* [Pally] 可选：把当前步交给调用方，画廊示例用它显示「第几步」。 */
  onStep?: (step: number) => void;
} = {}) {
  /* [Pally] NSH 组件只跑一次，几何量在挂载时按 props 定下，和原实现每次
     render 重算等价；画廊示例用默认值，不传 props。 */
  const n = clamp(Math.round(props.steps ?? 5), MIN_STEPS, MAX_STEPS);
  const still = stillness();
  const wk = wakeOf(clamp(props.wake ?? 100, 0, 100) / 100);
  const stroke = props.stroke ?? true;

  /* [Pally] useState → signal；useRef → 普通可变对象 / 数组。 */
  const at = signal(0);
  
  /* [Pally] React 的 `setTick` 折进 `frame`：它既带本帧时间、又负责让 JSX 里
     的派生表达式逐帧重算（与 OneTimeCode.tsx 同一口径）。 */
  const frame = signal(performance.now());
  const dots: Dot[] = [];
  let raf = 0;
  
  const wave: { current: { t0: number; origin: number; from: number } | null } = {
    current: null,
  };

  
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
  
  /* [Pally] NSH 的 props 在挂载时定下，没有会改 steps 的 knob；`n` 不变，
     `at` 又只在 0..n-1 之间取值，所以原实现的 queueMicrotask 回落分支不可能
     触发，不引入死代码。注释原样保留。 */

  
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

  
  /* [Pally] toggle / pick 合并成一个「下一步」：没有播放按钮、没有自动播放，
     整块 slab 是唯一的按钮，按一下走一步，最后一步再按回到第一颗 —— 正是上面
     原注释写的那次跨越整排的回落，wake 的 reach 也只有在这一次才用得满。 */
  const next = () => go(at() < n - 1 ? at() + 1 : 0);

  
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
      ...splDot(),
      width: Math.max(0, d.r.x - d.l.x),
      transform: shape(d, i, now),
    };
  };

  const inkStyle = (d: Dot, i: number): ViewStyle => {
    frame();
    const w = Math.max(0, d.r.x - d.l.x);
    return {
      ...splInk(),
      
      width: d.ink > 0.001 ? Math.max(Math.min(DOT, w), w * d.ink) : 0,
      
      opacity: i === at() ? Math.min(1, d.ink * 14) : 1,
    };
  };

  const slots0 = layout(n, 0);
  /* [Pally] Array.prototype.at(-1) 在 QuickJS 上不保险，用下标取最后一格右边界。 */
  const width = slots0[n - 1][1];

  return (
    <View
      testID={props.testID ?? "spl"}
      role="group"
      accessibilityLabel={`第 ${at() + 1} 步，共 ${n} 步`}
      style={splRoot()}
    >
      <View style={SPL_ROW}>
        <View
          testID="spl-next"
          role="button"
          accessibilityLabel="下一步"
          onPress={next}
          hitSlop={DOT_HIT}
          focusStyle={{ boxShadow: focusRing() }}
          /* [Pally] `data-playing={playing}` 没有对应项，且改造后没有 playing 态。 */
          style={{
            ...splSlab(),
            padding: PAD,
            borderRadius: H / 2,
            ...(stroke ? { boxShadow: hairline() } : {}),
          }}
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


export function StepPlayerDemo() {
  const step = signal(0);
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <StepPlayer onStep={(i) => step.set(i)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`点整条长条走下一步，最后一步再点回到第一颗；不会自动播放。当前：第 ${step() + 1} 步`}
      </Text>
    </View>
  );
}

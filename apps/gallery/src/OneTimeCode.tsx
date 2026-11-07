// OneTimeCode —— 一次性验证码输入：填满融成 Verified 胶囊，错码抖动排空。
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

//     本文件内定义，不写进 `tokens.ts`，不进全局。本批令牌**没有以 -rgb 结尾的**，
//     原 CSS 也不拼 rgba()；若以后要拼，仓库口径是「三个裸数字」（见
//     ActionNode.tsx 的 `inkRgb` / EmojiReactions.tsx 的 `INK_RGB`）。

//     InputOTP 页（kit-input-otp / m-input-otp）只上这一颗动效版（2026-11-07 人工
//     指示）：所有验证码示例都用它，不再另挂「动效变体」块、也不上静态格子示例。
//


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







/* [Pally] NSH 没有 SVG `<defs>` / `<filter>` 元素、没有 `url(#…)` 引用，也没有
   `useId`；组件同时渲染两份也不会有 SVG id 互相抢的问题（没有全局 id 可抢）。
   原 hook 返回 `{ id, url, goo }` 在这里换成下面这个「同色桥」：
   `blur` 就是门槛距离，`cut` 只决定门槛有多陡，用 `smooth()` 表达同一件事。
   `useGoo(3, 24)` 的两个数照抄。 */
const GOO = { blur: 3, cut: 24 } as const;

const neckHeight = (gap: number, height: number) => {
  const reach = 2 * GOO.blur;
  return gap <= 0 ? 0 : gap >= reach ? 0 : height * smooth(reach, 0, gap);
};





/* [Pally] `window.matchMedia` → NSH 的 `reduceMotion()`
   （见 shared/components/src/kit/motion.ts），仓库的「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();


const POP_MS = 260;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};


const W = 36;
const H = 44;
const G = 7;

const CAP = 128;
/* [Pally] 行高直接用 H（44），不另立一个重复常量。 */

const MERGE = (() => {
  const k = 0.075;
  const zeta = 0.42;
  return { k, d: 1 - 2 * zeta * Math.sqrt(k) };
})();
const SHAKE_MS = 620;

type Phase = "type" | "check" | "ok" | "no";

/* ── 原实现的 five undeclared custom properties ───────────────────────────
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
const otpPalette = () => ({
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,

  fontUi: undefined as string | undefined,
  ink: color.foreground,
});
const OTP_T = new Proxy({} as ReturnType<typeof otpPalette>, {
  get: (_target, key) => otpPalette()[key as keyof ReturnType<typeof otpPalette>],
});
const fill = () => OTP_T.fillSlab ?? OTP_T.card;
const onFill = () => OTP_T.fillOn ?? OTP_T.ink;

const REJECT = "#e5484d";

/* [Pally] `<Check size={14} strokeWidth={2} />` → 仓库自有的 lucide 数据表 +
   createIcons；名字 `check` 在 icons-data.ts 里（"M20 6 9 17l-5-5"）。 */
const OtpIcons = createIcons({ check: ICONS.check });

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面是原 CSS 的
   全部注释与规则，逐条翻成下面的 style 对象。NSH 没有 CSS 自定义属性、
   `[data-*]` 选择器、`@media` 与 `animation` 自定义曲线；对应处用 OTP_T、
   直接读 `phase()`、`still` 分支与 `createMotion` 落地。类名只作索引。 */



/* [Pally] NSH 没有 `<svg>`  replaced element，也就不存在那个隐形的 300x150
   盒子；goo 现在是 GOO / neckHeight 画出来的同色桥，不需要 defs 节点。 */



/* [Pally] `.cow-defs` 属于 原实现 另一个块；Pally 没有那个块，故只保留注释、
   不引入死选择器（与 ActionNode.tsx 里同类规则同一处理）。 */



/* [Pally] `display:grid; place-items:center` → alignItems / justifyContent center；
   font-family: var(--font-ui) → OTP_T.fontUi（本地定义、无等价项），NSH 的
   fontFamily 是 TextStyle，本根没有文字，故不设。 */
const OTP_ROOT: ViewStyle = {
  position: "relative",
  alignItems: "center",
  justifyContent: "center",
};


const OTP_ROW: ViewStyle = { position: "relative" };


/* [Pally] `filter: url(#…)` 换成同色桥；`aria-hidden="true"` →
   accessibilityElementsHidden，这一层只画形状、不给读屏。 */
const OTP_GOO: ViewStyle = {
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
};



const otpCell = (): ViewStyle => ({
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  backgroundColor: fill(),
});


const OTP_SLOT: ViewStyle = {
  position: "absolute",
  left: 0,
  top: 0,
  height: "100%",
  alignItems: "center",
  justifyContent: "center",
  pointerEvents: "none",
};


/* [Pally] `letter-spacing: -0.02em` 在 20px 上是 -0.4pt；`line-height: 1`
   是 20pt；`font-variant-numeric` → TextStyle 的 `fontVariant`。
   `animation` 见下面 OTP_IN；`[data-phase="no"]` 直接读 `phase()`。 */
const otpDigit = (): TextStyle => ({
  fontSize: 20,
  fontWeight: 500,
  lineHeight: 20,
  letterSpacing: -0.4,
  fontVariant: ["tabular-nums"],

  fontFamily: OTP_T.fontUi,
  color: onFill(),
  transitionProperty: "colors",
  transitionDuration: 160,
  transitionTimingFunction: "ease",
});


/* [Pally] 外层给 0/1 的 160ms 淡入淡出，内层给 breathe 的 opacity 动画：
   两层 opacity 相乘，与 CSS 的「opacity + animation」同一结果，互不打架。 */
const otpCaret = (): ViewStyle => ({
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
});


const OTP_OK: ViewStyle = {
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  pointerEvents: "none",
};
/* [Pally] `letter-spacing: -0.01em` 在 14px 上是 -0.14pt。 */
const otpOkText = (): TextStyle => ({
  fontSize: 14,
  fontWeight: 400,
  letterSpacing: -0.14,
  fontFamily: OTP_T.fontUi,
  color: onFill(),
});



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


/* [Pally] 两条 `@media` 并进 `still`：不放 OTP_IN、不放 breathe keyframes。 */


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


/* [Pally] 1.1s alternate infinite → 2200ms 的 1→0.25→1 无限循环，
   用 createAnimatedValue.keyframes 原生跑，不占 JS 帧。 */
const OTP_BREATHE_MS = 2200;

export function OneTimeCode(props: {
  
  length?: number;
  
  answer?: string;
  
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

  
  const caret = { x: W / 2, v: 0 };
  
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
    
    if (!still && next.length > code().length) {
      const t0 = performance.now();
      for (let i = code().length; i < next.length; i++) popAt[i] = t0 + (i - code().length) * 45;
      wake();
    }
    code.set(next);
    if (next.length < countOf()) return;
    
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

  
  const reopen = () => {
    if (phase() !== "ok") return;
    code.set("");
    phase.set("type");
    fuse(0);
    field()?.focus();
  };

  
  /* [Pally] `const now = performance.now()` 在 React 每次 render 重算；NSH 的
     组件体只跑一次，所以整段几何收进一个读 `frame()` 的派生函数，JSX 里现读。 */
  const state = () => {
    const now = frame();
    const count = countOf();
    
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
    
    const pop = (i: number) => {
      const at = popAt[i];
      if (at === undefined) return 1;
      const u = (now - at) / POP_MS;
      return u > 0 && u < 1 ? 1 + 0.04 * Math.sin(Math.PI * u) : 1;
    };
    
    const breath = (i: number) => {
      if (phase() !== "check" || still) return pop(i);
      const u = ((now % 900) / 900) * (count + 2) - i;
      return 1 - 0.07 * (u > 0 && u < 2 ? Math.sin((u / 2) * Math.PI) : 0);
    };
    const over = raw - 1;
    
    const capW = CAP * smooth(0.3, 1, m) * (1 + Math.max(-0.12, over) * 0.9);
    const capSy = 1 - Math.max(-0.12, over) * 0.55;
    
    const cellR = mix(rOf(), H / 2, smooth(0.15, 0.7, m));
    const typing = phase() === "type" && focus();
    return {
      count, rowW, m, raw, cellX, breath, capW, capSy, cellR, typing, since,
      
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
        {}
        <View style={OTP_GOO} accessibilityElementsHidden>
          {SLOTS.map((i) => (
            <If when={i < state().count}>
              <View
                style={{
                  ...otpCell(),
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
                    ...otpCell(),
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
              
              style={{
                ...otpCell(),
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

        {}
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
                        otpDigit(),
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

        {}
        <View
          
          style={{
            ...otpCaret(),
            opacity: state().typing && code().length < state().count && state().m < 0.08 ? 1 : 0,
            transform: [
              { translateX: caret.x - 1 },
              { scaleX: 1 + Math.min(5, Math.abs(caret.v) * 0.9) },
            ],
          }}
        >
          <View style={{ width: 2, height: 18, borderRadius: 2, backgroundColor: onFill(), opacity: breathe }} />
        </View>

        {}
        <View
          style={{
            ...OTP_OK,
            opacity: state().okOpacity,
            scale: state().okScale,
          }}
        >
          <OtpIcons name="check" size={14} strokeWidth={2} color={onFill()} />
          <Text style={otpOkText()}>已验证</Text>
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
          
          /* [Pally] `data-1p-ignore` / `data-lpignore="true"` / `data-bwignore` /
             `data-form-type="other"` 没有 NSH 对应项：原生输入框不渲染浏览器
             密码管理器徽标，这道防线在这里不存在也不需要。原注释保留。
             `inputMode="numeric"` → keyboardType，`spellCheck={false}` → autoCorrect。 */
          autoCorrect={false}
          caret={false}
          maxLength={state().count}
          accessibilityLabel={
            phase() === "ok"
              ? "已验证。点按输入新验证码"
              : `${state().count} 位验证码`
          }
        />
        {/* [Pally] `onPointerDown` + `preventDefault()` 拦截 ok 态点击 → 盖一层
            可点视图；`pointerEvents` 随 phase 切，非 ok 态让 presses 落回 Input。
            原 CSS 的 `cursor: pointer` 没有 NSH 对应样式。 */}
        <View
          role="button"
          accessibilityLabel={phase() === "ok" ? "输入新验证码" : undefined}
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

/* [Pally] InputOTP 页的全部示例：Accept / Reject 两颗按钮就是原注释里的
   「THE ANSWER IS A KNOB」，另带 4/6 位切换。两条路径都能真跑。挂载点见
   文件头第 7 条（kit-input-otp / m-input-otp 直接指向这里）。 */
export function OneTimeCodeDemo() {
  const answer = signal("Accept");
  const length = signal(4);
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View
          role="button"
          accessibilityLabel="接受答案"
          onPress={() => answer.set("Accept")}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            backgroundColor: answer() === "Accept" ? color.primary : color.secondary,
          }}
        >
          <Text style={{ fontSize: 12, color: answer() === "Accept" ? color.primaryForeground : color.secondaryForeground }}>
            接受
          </Text>
        </View>
        <View
          role="button"
          accessibilityLabel="拒绝答案"
          onPress={() => answer.set("Reject")}
          style={{
            paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            backgroundColor: answer() === "Reject" ? color.primary : color.secondary,
          }}
        >
          <Text style={{ fontSize: 12, color: answer() === "Reject" ? color.primaryForeground : color.secondaryForeground }}>
            拒绝
          </Text>
        </View>
        <View
          role="button"
          accessibilityLabel="切换码长"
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
        {`输入满 ${length()} 位后，${answer() === "Reject" ? "错码会抖一下并把数字排空" : "格子会融成一枚「已验证」胶囊"}。`}
      </Text>
    </View>
  );
}

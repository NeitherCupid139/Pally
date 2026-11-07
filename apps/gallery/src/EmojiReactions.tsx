// EmojiReactions —— 消息本身是选择器，emoji 沿弧线飞入反应条。
//
// 移植到 Pally 画廊（`apps/gallery`，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`（返回 cleanup），
//     度量走 `onLayout` / `ViewRef.measure()`，rAF 与 setTimeout 是 NSH QuickJS 的全局。
//  2. 没有 framer-motion：`AnimatePresence` / `layout` → `LayoutAnimation.configureNext`；
//     `motion.*` 的 keyframes → `createMotion` + `MotionFrame[]`（offset 对应 CSS 百分比），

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

//     本文件内定义，不写进 `tokens.ts`，不进全局。本批令牌**没有以 -rgb 结尾的**；
//     但 CSS 的 `color-mix(... transparent)` 要拼 rgba()，故从映射后的 signal / ink
//     令牌局部解析出「三个裸数字」（SIGNAL_RGB / INK_RGB），仅用于拼串。
//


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
   spring；它就是第一份 原实现 移植导出的 springOf / useSpring / clamp，此处不再抄第三份。 */
import { clamp, useSpring } from "./ActionNode";







/* [Pally] NSH 自己的 `reduceMotion()` 替代 window.matchMedia。 */
const stillness = () => reduceMotion();

const SETS: Record<string, { e: string; label: string }[]> = {
  Work: [
    { e: "👍", label: "赞" }, { e: "🎉", label: "庆祝" }, { e: "👀", label: "围观" },
    { e: "✅", label: "完成" }, { e: "🚀", label: "发布" }, { e: "🔥", label: "火" },
  ],
  Classic: [
    { e: "👍", label: "赞" }, { e: "❤️", label: "爱心" }, { e: "😂", label: "哈哈" },
    { e: "😮", label: "哇" }, { e: "😢", label: "难过" }, { e: "🙏", label: "谢谢" },
  ],
  Hearts: [
    { e: "❤️", label: "红色" }, { e: "🧡", label: "橙色" }, { e: "💛", label: "黄色" },
    { e: "💚", label: "绿色" }, { e: "💙", label: "蓝色" }, { e: "💜", label: "紫色" },
  ],
};

/* [Pally] SETS 的键同时是查找键与展示名：键保持不变，只在渲染处翻译。 */
const SET_LABEL: Record<string, string> = { Work: "工作", Classic: "经典", Hearts: "爱心" };

type Chip = { e: string; n: number; mine: boolean; landing: boolean };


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


const LAUNCH: MotionSpec = {
  duration: 640, easing: BEZ_POP,
  keyframes: [
    { offset: 0, translateX: 0, translateY: 0, rotate: 0 },
    { offset: 0.3, translateX: 2, translateY: -7, rotate: -12 },
    { offset: 0.6, translateX: -1, translateY: 1, rotate: 4 },
    { offset: 1, translateX: 0, translateY: 0, rotate: 0 },
  ] satisfies MotionFrame[],
};

const PUFF: MotionSpec = {
  duration: 520, easing: "easeOut",
  keyframes: [
    { offset: 0, opacity: 0, scale: 0.4 },
    { offset: 0.25, opacity: 1 },
    { offset: 1, opacity: 0, translateX: -5, translateY: 6, scale: 1.6 },
  ] satisfies MotionFrame[],
};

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

const POP: MotionSpec = {
  duration: 420, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.7, rotate: -12 },
    { offset: 0.5, scale: 1.18, rotate: 6 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};

const BIT: MotionSpec = {
  duration: 560, easing: BEZ_BIT,
  keyframes: [
    { offset: 0, translateY: 0, scale: 1, opacity: 1 },
    { offset: 1, translateY: -16, scale: 0.6, opacity: 0 },
  ] satisfies MotionFrame[],
};

const GLANCE: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateX: 0 }, { offset: 0.25, translateX: -2.5 },
    { offset: 0.6, translateX: 2.5 }, { offset: 1, translateX: 0 },
  ] satisfies MotionFrame[],
};

const TICK: MotionSpec = {
  duration: 460, easing: BEZ_HARD,
  keyframes: [
    { offset: 0, scale: 0.6, rotate: -14 },
    { offset: 0.55, scale: 1.2, rotate: 4 },
    { offset: 1, scale: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};

const BEAT: MotionSpec = {
  duration: 620, easing: "easeInOut",
  keyframes: [
    { offset: 0, scale: 1 }, { offset: 0.15, scale: 1.26 }, { offset: 0.3, scale: 1 },
    { offset: 0.45, scale: 1.18 }, { offset: 0.6, scale: 1 }, { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
};

const NOD: MotionSpec = {
  duration: 520, easing: BEZ_NOD,
  keyframes: [
    { offset: 0, rotate: 0, translateY: 0 },
    { offset: 0.35, rotate: -16, translateY: -2 },
    { offset: 1, rotate: 0, translateY: 0 },
  ] satisfies MotionFrame[],
};

const LAUGH: MotionSpec = {
  duration: 560, easing: "easeInOut",
  keyframes: [
    { offset: 0, rotate: 0 }, { offset: 0.2, rotate: -10 }, { offset: 0.4, rotate: 9 },
    { offset: 0.6, rotate: -7 }, { offset: 0.8, rotate: 4 }, { offset: 1, rotate: 0 },
  ] satisfies MotionFrame[],
};

const WOW: MotionSpec = {
  duration: 520, easing: BEZ_WOW,
  keyframes: [
    { offset: 0, scaleX: 1, scaleY: 1 },
    { offset: 0.35, scaleX: 0.92, scaleY: 1.22 },
    { offset: 1, scaleX: 1, scaleY: 1 },
  ] satisfies MotionFrame[],
};

const DROOP: MotionSpec = {
  duration: 700, easing: "easeInOut",
  keyframes: [
    { offset: 0, translateY: 0, rotate: 0, scale: 1 },
    { offset: 0.4, translateY: 2, rotate: -8, scale: 0.96 },
    { offset: 1, translateY: 0, rotate: 0, scale: 1 },
  ] satisfies MotionFrame[],
};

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

const ORIGIN: Record<string, string> = { nod: "50% 90%", wow: "50% 100%", droop: "50% 100%", bow: "50% 100%" };
/* [Pally] `@media (prefers-reduced-motion: reduce) { animation: none }` →
   createMotion 自带 reduceMotion 落地终态，另在 Emo 里显式 gate。 */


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
        
        <View
          style={[
            {
              position: "absolute", left: "20%", top: "70%", width: 7, height: 7,
              borderRadius: 999, backgroundColor: `rgba(${inkRgb()}, 0.2)`,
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
/* 选择器内边距同时决定药丸总宽、命中测试与气泡里的提示位置——只留一处，
   免得三者各写一个数导致差 2px / 最后一颗贴边。 */
const PICKER_PAD = 8;
const BUBBLE_H = 48;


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

/* ── 原实现的 nine undeclared custom properties ─────────────────────────────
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
const inkRgb = () => rgbTriplet(color.cardForeground);
const signalRgb = () => rgbTriplet(T.accent);

const rxnPalette = () => ({
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  onSlab: color.primaryForeground,
  paneEdge: color.border,
  signal: T.accent,
  slab: color.primary,
});
const RXN = new Proxy({} as ReturnType<typeof rxnPalette>, {
  get: (_target, key) => rxnPalette()[key as keyof ReturnType<typeof rxnPalette>],
});
const fill = () => RXN.fillSlab ?? RXN.card;
const onFill = () => RXN.fillOn ?? RXN.ink;

const mutedInk = () => color.mutedForeground;

/* [Pally] lucide 的 `SmilePlus` 在 1.62.0 里叫 `face-slightly-smiling-plus`：
   同一个笑脸 + 右上加号，路径 `M13.267 2.08a10 10 0 108.653 8.653|…|M16 5h6|M19 2v6`。
   数据取自已生成的全量表，用 createIcons 取这一份子集。 */
const RxnIcons = createIcons({ "face-slightly-smiling-plus": ICONS["face-slightly-smiling-plus"] });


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
      <Text style={{ fontSize: 20, lineHeight: 20, letterSpacing: -0.16 }}>{f.e}</Text>
    </View>
  );
}

/* [Pally] 原 `AnimatePresence` 里每颗 emoji 的 initial/animate（0.02+i*0.018s
   错峰）用同一颗共享 spring 之外的一次性 createMotion 落地，时长取 quick。 */
function useEntrances(count: number, open: () => boolean, still: boolean, ms: number) {
  const motions = Array.from({ length: count }, () => createMotion({ initial: { opacity: 0, translateY: 8, scale: 0.5 } }));
  let played = false;
  effect(() => {
    // 减少动态效果时这些 motion 不绑到样式上（见 Picker），否则 reset 会停在
    // initial 的 opacity 0，选择器看起来是空的。
    if (still || !open() || played) return;
    played = true;
    motions.forEach((m, i) => void m.play({
      duration: ms, easing: EASE_ARRIVAL, delay: (0.02 + i * 0.018) * 1000,
      keyframes: { opacity: [0, 1], translateY: [8, 0], scale: [0.5, 1] },
    }));
  });
  return motions;
}

const EASE_ARRIVAL: Easing = [0.25, 0.8, 0.25, 1];


function Picker(props: {
  emo: { e: string; label: string }[];
  open: () => boolean; still: boolean; ms: number;
  on: () => number; swell: (i: number) => number;
  onMove: (pageX: number) => void; onLeave: () => void;
  onPick: (e: string, node: ViewRef) => void;
  nodes: Map<number, ViewRef>;
  pillRef: (node: ViewRef) => void;
  /** 气泡展开进度：展开时淡入，收起时跟着气泡一起淡出（不瞬间消失）。 */
  u: () => number;
}) {
  const entrances = useEntrances(props.emo.length, props.open, props.still, props.ms);
  return (
    <View
      ref={props.pillRef}
      onMouseMove={(e) => props.onMove(e.pagePosition.x)}
      onMouseLeave={props.onLeave}
      style={{
        position: "absolute", zIndex: 5, left: 0, top: 0,
        width: "100%", height: BUBBLE_H,
        flexDirection: "row", alignItems: "center", justifyContent: "center",
        padding: PICKER_PAD, overflow: "hidden", opacity: props.u(),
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
              props.still ? {} : entrances[index()].style,
            ]}
          >
            <Emo e={m().e} play={index() === props.on() && props.open()} still={props.still} />
          </View>
        )}
      </Each>
    </View>
  );
}
/* ══ the component ═════════════════════════════════════════════════════════
   [Pally] framer-motion 的 `motion.*` + `AnimatePresence` + `layout` 在 NSH
   里由三层落地：chips 增删走 LayoutAnimation；气泡宽度 / 圆角 / 选择器淡入
   走那颗共享 spring 的 signal（同一帧不再同时挂 LayoutAnimation）；
   fly / 入场这类一次性曲线走 createMotion。`onAnimationComplete` 是
   `play()` 的 Promise。度量走 ViewRef.measure()（异步，返回 pagePosition），
   不再有 getBoundingClientRect / offsetWidth / document 捕获监听。 */

export function EmojiReactions(props: {
  
  magnify?: number;
  
  bounce?: number;
  set?: string;
  corner?: number;
  /* [Pally] 原 CSS 的 `[data-stroke="on"]` / `[data-theme="dark"]` /
     `[data-fill="dark"]` 是 原实现 的全局开关；Pally 没有，收在组件自己的根上，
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

  
  /* [Pally] NSH 没有 document 捕获监听；Overlay.onPressOutside 是仓库里
     同一语义的挂法（见 kit.tsx 的 KitPopover / COMPAT C-8）。触屏长按走
     onLongPress，滑动走 PanResponder（没有 setPointerCapture / pointerdown）。 */
  const show = () => {
    clearTimeout(shut.current);
    // 气泡宽度只由 morphU 的 spring 驱动；这里再挂 LayoutAnimation 会让两套
    // 布局动画抢同一帧，展开时会抖一下。
    if (!open()) { hx.set(null); open.set(true); }
  };
  const hide = (ms = 0) => {
    clearTimeout(shut.current);
    shut.current = setTimeout(() => {
      open.set(false); hx.set(null);
    }, ms);
  };

  
  const local = async (node: ViewRef | null) => {
    const b = await root()?.measure();
    const m = await node?.measure();
    if (!b || !m) return null;
    return {
      x: m.pagePosition.x + m.bounds.size.width / 2 - b.pagePosition.x,
      y: m.pagePosition.y + m.bounds.size.height / 2 - b.pagePosition.y,
    };
  };

  
  const along = async (pageX: number) => {
    const b = await pill()?.measure();
    if (!b) return null;
    const x = pageX - b.pagePosition.x;
    return x < 0 || x > b.bounds.size.width ? null : x;
  };

  
  const pick = async (e: string, from: ViewRef | null) => {
    const at = await local(from);
    open.set(false);
    hx.set(null);
    const had = chips().find((c) => c.e === e);
    if (had?.mine) { return; }
    pending.current = { e, fx: at?.x ?? 0, fy: at?.y ?? 0 };
    // 气泡正在收起时不要再挂布局动画（同上，会与 spring 抢宽度）。
    chips.update((l) => had
      ? l.map((c) => (c.e === e ? { ...c, n: c.n + 1, mine: true, landing: !still } : c))
      : [...l, { e, n: 1, mine: true, landing: !still }]);
  };

  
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

  
  const press = (e: string) => {
    const wasOpen = open();
    hide();
    
    const c = chips().find((x) => x.e === e);
    // 只在气泡不参与形变时补间 chips 的增删。
    if (!wasOpen) settle();
    chips.update((l) => l
      .map((x) => (x.e !== e ? x : x.mine ? { ...x, n: x.n - 1, mine: false } : { ...x, n: x.n + 1, mine: true }))
      .filter((x) => x.n > 0));
    if (c && !c.mine) {
      landed.set(e);
      setTimeout(() => landed.update((x) => (x === e ? null : x)), 700);
    }
  };

  
  const on = () => {
    const x = hx();
    if (x === null) return -1;
    const i = Math.floor((x - PICKER_PAD) / EMO);
    return i >= 0 && i < emo.length ? i : -1;
  };
  
  const swell = (i: number) => (i === on() && !still ? 1 + (magnify / 100) * 0.34 : 1);

  const r = Math.max(0, corner);
  const u = () => clamp(morphU() / 100, 0, 1);
  const pillW = EMO * emo.length + PICKER_PAD * 2;
  // 短消息展开成选择器；长消息不缩回去（只展开到「文字宽」与选择器宽的较大者）。
  const width = () => textW() + (Math.max(textW(), pillW) - textW()) * u();
  const radius = () => r + (24 - r) * u();
  /** 气泡左上角（贴尾巴那一角）：收起时是小圆角，展开时回到整卡圆角。 */
  const tailCorner = () => 6 + 18 * u();
  const fontUi = RXN.fontUi ? { fontFamily: RXN.fontUi } : {};
  const hairline = `0 0 0 1px ${RXN.paneEdge}`;
  /* [Pally] `color-mix(in srgb, var(--signal) 35%, transparent)` →
     rgba(三个裸数字, 0.35)；dark 分支用原 CSS 的浅蓝（局部常量）。 */
  const mineEdge = () =>
    dark
      ? "inset 0 0 0 1px rgba(140, 155, 255, 0.4)"
      : `inset 0 0 0 1px rgba(${signalRgb()}, 0.35)`;
  const mineInk = () => (dark ? "#8c9bff" : RXN.signal);

  const onPillMove = (pageX: number) => {
    if (!open()) return;
    void along(pageX).then((x) => hx.set(x));
  };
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
      
      sliding.set(false);
      suppressClick.current = true;
      // 指针抬起后平台不一定补发 click；超时自动放行，免得吞掉下一次点击。
      setTimeout(() => { suppressClick.current = false; }, 350);
      void along(pageX).then((x) => {
        const i = x === null ? -1 : Math.floor((x - PICKER_PAD) / EMO);
        const node = i >= 0 ? emoNodes.get(i) ?? null : null;
        if (node && emo[i]) void pick(emo[i].e, node);
        else hide();
      });
      return;
    }
    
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
      
      style={{
        position: "relative", width: 300, paddingTop: 8,
        ...fontUi,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, width: "100%" }}>
        {/* 对话里的对方头像：有头像、名字和时间，才像一条消息而不是一张孤立的卡片。 */}
        <View
          style={{
            width: 30, height: 30, borderRadius: 15,
            alignItems: "center", justifyContent: "center",
            backgroundColor: fill(),
            ...(stroke ? { boxShadow: hairline } : {}),
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: onFill() }}>林</Text>
        </View>

        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: RXN.ink }}>林小满</Text>
            <Text style={{ fontSize: 11, color: mutedInk() }}>10:24</Text>
          </View>

          <View
            ref={(node) => morph.set(node)}
            style={{
              position: "relative", flexDirection: "row", alignItems: "center",
              justifyContent: "center", width: width(), height: BUBBLE_H,
              borderRadius: radius(), borderTopLeftRadius: tailCorner(),
              backgroundColor: fill(),
              ...(stroke ? { boxShadow: hairline } : {}),
            }}
          >
            {/* 气泡尾巴：旋转方块被气泡盖住一半，只露左侧的尖；展开成选择器时淡出。 */}
            <View
              style={{
                position: "absolute", left: -3, top: 18, width: 10, height: 10,
                borderRadius: 2, backgroundColor: fill(),
                transform: [{ rotate: "45deg" }],
                opacity: 1 - u(), pointerEvents: "none",
              }}
            />
            <Text
              onLayout={({ bounds }) => textW.set(bounds.size.width)}
              style={{
                width: "max-content", paddingLeft: 20, paddingRight: 20,
                fontSize: 16, lineHeight: 22, letterSpacing: -0.16,
                color: onFill(), opacity: 1 - u(),
                scale: 1 - 0.04 * u(), transformOrigin: "50% 50%",
              }}
            >
              新的引导流程已上线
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
                u={u}
              />
            </If>
            <If when={open() && on() >= 0}>
              <View
                style={{
                  position: "absolute", bottom: "100%", marginBottom: 10,
                  left: PICKER_PAD + on() * EMO + EMO / 2, translate: "-50% 0",
                  paddingTop: 4, paddingBottom: 4, paddingLeft: 8, paddingRight: 8,
                  borderRadius: 6, backgroundColor: RXN.slab, pointerEvents: "none",
                  zIndex: 6,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "400", color: RXN.onSlab }}>{emo[on()].label}</Text>
              </View>
            </If>
          </View>

          <View
            style={{
              position: "relative", flexDirection: "row", flexWrap: "wrap",
              alignItems: "center", gap: 8, minHeight: 36, marginTop: 4,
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
                    ...(c().mine ? { boxShadow: mineEdge() } : {}),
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
                  <Count n={c().n} ink={c().mine ? mineInk() : onFill()} />
                </View>
              )}
            </Each>
            <View ref={(node) => addWrap.set(node)} style={{ flexDirection: "row" }} {...pan.panHandlers}>
              <View
                role="button"
                accessibilityLabel="添加回应"
                accessibilityState={{ expanded: open() }}
                onPress={() => {
                  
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
                  color={open() ? onFill() : mutedInk()}
                />
              </View>
            </View>
          </View>
        </View>
      </View>

      <If when={!!flight()}>
        <FlyingEmoji f={flight()!} onLand={land} still={still} />
      </If>

      {}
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


export function EmojiReactionsDemo() {
  const which = signal("Work");
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {["Work", "Classic", "Hearts"].map((name) => (
          <View
            role="button"
            accessibilityLabel={`切换${SET_LABEL[name] ?? name}组`}
            onPress={() => which.set(name)}
            style={{
              paddingTop: 6, paddingBottom: 6, paddingLeft: 12, paddingRight: 12,
              borderRadius: 999,
              backgroundColor: which() === name ? color.primary : color.card,
              /* [Pally] color 是 TextStyle，不是 ViewStyle；文字色在下面的 Text 上。 */
            }}
          >
            <Text style={{ fontSize: 12, color: which() === name ? color.primaryForeground : color.foreground }}>{SET_LABEL[name] ?? name}</Text>
          </View>
        ))}
      </View>
      <EmojiReactions set={which()} />
    </View>
  );
}

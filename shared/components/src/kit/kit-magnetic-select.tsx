// MagneticSelect —— 圆盘簇选择器：选中膨胀推开邻居、整组朝指针轻倾。
//
// 从网页组件移植到 NSH 时的适配，均为仓库现状决定：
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
//  4. 圆盘里的品牌标来自 LobeHub 静态 SVG（构建期生成 path 数据），不放
//     PNG，也不给模块网络授权。
//


import {
  Text, View, createAnimatedValue, effect, reduceMotion, signal,
  type AnimatedValue, type MouseEvent, type ViewStyle,
} from "nsh";
import { color } from "./tokens";
import { AgentIcon, AGENT_ICONS, type AgentIconName } from "../agent-icon";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));





/* [Pally] `window.matchMedia` → NSH 自己的 `reduceMotion()`
   （见 shared/components/src/kit/motion.ts），仓库的「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();


/* [Pally] 圆盘里是 AI 品牌标（前 37 个：Claude Code / Codex / OpenCode /
   Gemini CLI / Cursor / Copilot / Windsurf / Cline / RooCode / V0 /
   Lovable / Manus / Replit / Devin / Qwen / Claude / OpenAI / Anthropic /
   DeepSeek / omp / Droid / Amp / Pi / Goose / Kilo Code / OpenHands /
   Qoder / Trae / Kimi / Grok / Zencoder / Kiro / Junie / Antigravity /
   CodeBuddy / OpenClaw / Hermes）。图标数据在
   `shared/components/src/icons-agents.ts`（构建期从 MIT 授权的静态 SVG
   与官方资产摘 path），运行时由 `AgentIcon` 用 Canvas/Path2D 画——不用
   React、不引 SVG 元素、不需要网络授权。顺序即簇的顺序，第一颗是中心。 */
const AGENTS: AgentIconName[] = [
  "claudecode",
  "codex",
  "opencode",
  "geminicli",
  "cursor",
  "copilot",
  "windsurf",
  "cline",
  "roocode",
  "v0",
  "lovable",
  "manus",
  "replit",
  "devin",
  "qwen",
  "claude",
  "openai",
  "anthropic",
  "deepseek",
  "omp",
  "droid",
  "amp",
  "pi",
  "goose",
  "kilocode",
  "openhands",
  "qoder",
  "trae",
  "kimi",
  "grok",
  "zencoder",
  "kiro",
  "junie",
  "antigravity",
  "codebuddy",
  "openclaw",
  "hermesagent",
];

const NAMES = AGENTS.map((a) => AGENT_ICONS[a].title);

/* 品牌色只写有把握的；Codex / Cursor / Copilot / OpenCode / V0 等本来就是
   单色品牌，回落 MAG.ink，不替品牌瞎编颜色。 */
const BRAND: Partial<Record<AgentIconName, string>> = {
  claudecode: "#D97757",
  geminicli: "#4285F4",
  windsurf: "#09B6A2",
  replit: "#F26207",
  qwen: "#615CED",
  claude: "#D97757",
  openai: "#10A37F",
  anthropic: "#CC7C5E",
  deepseek: "#4D6BFE",
};



const N = AGENTS.length;

const CHIP = 44;
const H_PAD = 26;


/* 六方密排簇：10 = 3/4/3 三行；19 = 中心 + 内环 6 + 外环 12；
   37 = 再加第三环 18（环上顶点距 135、边中点距 45√3≈77.9 的同类六方环，
   相邻间距同为 PITCH）。 */
const CLUSTER: Record<number, [number, number][]> = {
  3: [[0, -26], [22.5, 13], [-22.5, 13]],
  7: [[0, 0], [45, 0], [22.5, -39], [-22.5, -39], [-45, 0], [-22.5, 39], [22.5, 39]],
  10: [[-22.5, 0], [22.5, 0], [-45, -39], [0, -39], [45, -39], [-67.5, 0], [67.5, 0], [-45, 39], [0, 39], [45, 39]],
  19: [[0, 0], [45, 0], [22.5, -39], [-22.5, -39], [-45, 0], [-22.5, 39], [22.5, 39],
    [90, 0], [67.5, 39], [45, 77.9], [0, 77.9], [-45, 77.9], [-67.5, 39],
    [-90, 0], [-67.5, -39], [-45, -77.9], [0, -77.9], [45, -77.9], [67.5, -39]],
  37: [[0, 0], [45, 0], [22.5, -39], [-22.5, -39], [-45, 0], [-22.5, 39], [22.5, 39],
    [90, 0], [67.5, 39], [45, 77.9], [0, 77.9], [-45, 77.9], [-67.5, 39],
    [-90, 0], [-67.5, -39], [-45, -77.9], [0, -77.9], [45, -77.9], [67.5, -39],
    [135, 0], [112.5, 39], [90, 77.9], [67.5, 116.9], [22.5, 116.9], [-22.5, 116.9],
    [-67.5, 116.9], [-90, 77.9], [-112.5, 39], [-135, 0], [-112.5, -39], [-90, -77.9],
    [-67.5, -116.9], [-22.5, -116.9], [22.5, -116.9], [67.5, -116.9], [90, -77.9], [112.5, -39]],
};


const PITCH = 45;


const SIZES: Record<string, number> = { Small: 3, Medium: 7, Large: 10, Huge: 37 };


const SPREAD = 2.8;


const magPalette = () => ({
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,
  /* 本地定义：没有 UI 字体令牌，就不写 fontFamily，交给 NSH 宿主系统字体。
     [Pally] NSH 的 fontFamily 是 TextStyle，本块没有任何文字，所以这个
     局部令牌落在组件自己的根上也不会漏到全局（见 MAG_ROOT 的注释）。 */
  fontUi: undefined as string | undefined,
  ink: color.foreground,
  paneEdge: color.border,
});
const MAG = new Proxy({} as ReturnType<typeof magPalette>, {
  get: (_target, key) => magPalette()[key as keyof ReturnType<typeof magPalette>],
});
const fill = () => MAG.fillSlab ?? MAG.card;
const onFill = () => MAG.fillOn ?? MAG.ink;

const fillOnRgb = () =>
  [1, 3, 5].map((i) => parseInt(onFill().slice(i, i + 2), 16)).join(", ");
const inkWash = (alpha: number) => `rgba(${fillOnRgb()}, ${alpha})`;

/* ══ the stylesheet, translated to inline NSH styles ═══════════════════
   [Pally] 仓库 0 个 .css 文件，没有「项目的 stylesheet」可写；下面是原 CSS 的
   全部注释与规则，逐条翻成下面的 style 对象。NSH 没有 CSS 自定义属性、
   color-mix()、[data-*] 选择器与 @media，对应处用 MAG / fill() / inkWash()、
   stroke prop 与 reduceMotion 分支落地。类名只作索引，不定义全局样式。 */



/* [Pally] font-family: var(--font-ui) → MAG.fontUi（本地定义、无等价项）。
   NSH 的 fontFamily 只属于 TextStyle，而本块没有文字；不写 fontFamily 就是
   「用宿主系统 UI 字族」，且不会把新令牌漏到全局。 */
const MAG_ROOT: ViewStyle = {
  position: "relative",
  boxSizing: "border-box",
  /* fontFamily: MAG.fontUi —— 见上：[Pally] 本块无文字，故不设。 */
};



/* [Pally] NSH 的 View 本来就没有 padding / border / background；onPress 提供
   指针语义，-webkit-tap-highlight-color 没有对应项（QuickJS 无 DOM 原生拖拽）。 */
const MAG_CHIP: ViewStyle = { position: "absolute" };











/* [Pally] --lx / --ly 的整组轻倾由 AnimatedValue 弹簧直接驱动（挂在 .mag
   根的 transform 上）：指针每帧重定标弹簧即可，不能走 signal + CSS
   transition——那会每帧重渲染整簇并重启 220ms 过渡，追着指针 stutter。
   skin 的 transition 只留给 hover 底色（colors）。
   border-radius: 50% → CHIP / 2（22pt，正好整圆）。
   @media (prefers-reduced-motion: reduce) 的 160ms 走 still 分支。 */
const MAG_SKIN = (still: boolean, stroke: boolean): ViewStyle => ({
  position: "absolute",
  top: 0, right: 0, bottom: 0, left: 0,
  alignItems: "center",
  justifyContent: "center",
  borderRadius: CHIP / 2,
  backgroundColor: fill(),
  overflow: "hidden",
  transitionProperty: "colors",
  transitionDuration: still ? 160 : 220,
  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
  /* [data-stroke="on"] .mag-skin { box-shadow: inset 0 0 0 1px var(--pane-edge); }
     [Pally] NSH 没有属性选择器；这条规则落在组件自己的 stroke prop 上，
     不设全局开关（与 ActionNode.tsx 的 stroke 同一处理）。 */
  ...(stroke ? { boxShadow: `inset 0 0 0 1px ${MAG.paneEdge}` } : {}),
});







/* [Pally] 两条 hover 规则合成一个 hoverStyle：选中项用 --ink，其余用 12% 墨洗。
   `color: var(--card)` 没有可继承的文字——chip 里只有一张图，故不写。 */
const MAG_HOVER = (on: boolean): ViewStyle => ({
  backgroundColor: on ? MAG.ink : inkWash(0.12),
});



const MAG_MARK = (on: boolean): ViewStyle => ({
  opacity: on ? 1 : 0.85,
  transitionProperty: "opacity",
  transitionDuration: 220,
  transitionTimingFunction: "ease",
  width: "100%",
  height: "100%",
  alignItems: "center",
  justifyContent: "center",
});


/* [Pally] 已并进 MAG_SKIN 的 `still ? 160 : 220`（NSH 没有 @media）。 */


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
  
  
  size?: string;
  
  pull?: number;
  
  bounce?: number;
  
  give?: number;
  /* [Pally] 原 CSS 的 `[data-stroke="on"]` 祖先属性选择器，NSH 没有属性选择器，
     故落到组件自己的 prop 上，不设全局开关。 */
  stroke?: boolean;
  /* [Pally] 让画廊示例能读到选择；原组件只把选择留在内部 state。 */
  onSelect?: (i: number) => void;
} = {}) {
  /* [Pally] 不解构 props：NSH 的组件体只跑一次，`props.x` 要在用到的地方现读，
     knobs 才会跟着变（同 shared/components/src/kit/kit-lanyard.tsx 的注释）。
     默认值随读取点走；`size` 决定几何，按挂载时读一次（原实现 的「read once」偏好）。 */
  const n = Math.min(SIZES[props.size ?? "Large"] ?? 7, N);
  const pts = CLUSTER[n];
  const still = stillness();

  
  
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

  
  const geometry = (p: number): Geom => {
    const grow = 1.16 + 0.22 * p;
    const room = (CHIP * (grow - 1)) / 2;
    const aura = 3 + 9 * p;
    const tilt = 5 * p;
    
    const cower = 0.04 + 0.09 * p;
    return { grow, room, aura, tilt, cower };
  };

  
  
  const FADE = 44;
  /* [Pally] `useRef` → 一个普通可变对象；`onMouseMove` 挂在外层 reach 视图上，
     它的 bounds 比 .mag 每边多 FADE，故指针走出簇之后仍能按 FADE 衰减。 */
  
  const hub = { x: 0, y: 0, r: 1 };
  /* 整组轻倾：原生弹簧逐帧重定标，不占 JS 渲染（见 MAG_SKIN 注释）。
     阻尼近临界（ζ≈0.9），跟手不震荡。 */
  const leanX = createAnimatedValue(0);
  const leanY = createAnimatedValue(0);
  const LEAN_SPRING = { stiffness: 300, damping: 26, mass: 0.7 };
  const hovered = signal<number | null>(null);

  
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const W = Math.max(...xs) - minX + CHIP + H_PAD * 2;
  const H = Math.max(...ys) - minY + CHIP + H_PAD * 2;

  const fieldFor = (a: number | null, g: Geom): Field[] =>
    pts.map(([px, py], i) => {
      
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
      
      const fall = i === a ? 0 : Math.exp(-(far - 1) / SPREAD);
      
      const push = i === a ? 0 : g.room + g.aura;
      
      const ux = gap ? dx / gap : 0;
      const uy = gap ? dy / gap : 0;
      return { far, fall, push, ux, uy,
        
        cx: px - minX + H_PAD + CHIP / 2 + ux * push,
        cy: py - minY + H_PAD + CHIP / 2 + uy * push };
    });

  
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
    
    if (delay > 0) timers.push(setTimeout(fire, delay));
    else fire();
  };

  /* [Pally] `initial={false}`：挂载时就带着选择落地，不组装自己。
     七颗芯片的动画值一律常驻（弹簧不能按条件创建），初值取 sel=0 的静止场。 */
  const p0 = clamp(props.pull ?? 55, 0, 100) / 100;
  const g0 = geometry(p0);
  const field0 = fieldFor(0, g0);
  const CHIPS: ChipValues[] = Array.from({ length: N }, (_, i) => {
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
    
    const rise = Math.min(1, d / r);
    const away = d <= r ? 1 : Math.max(0, 1 - (d - r) / FADE);
    
    const drawn = rise * away * (2 + (clamp(props.give ?? 50, 0, 100) / 100) * 5);
    const tx = drawn > 0 ? (dx / (d || 1)) * drawn : 0;
    const ty = drawn > 0 ? (dy / (d || 1)) * drawn : 0;
    void leanX.spring(tx, LEAN_SPRING);
    void leanY.spring(ty, LEAN_SPRING);
  };
  const gone = () => {
    void leanX.spring(0, LEAN_SPRING);
    void leanY.spring(0, LEAN_SPRING);
  };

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
          transform: [{ translateX: leanX }, { translateY: leanY }],
        }}
        role="radiogroup"
        accessibilityLabel="智能体"
      >
        {pts.map(([px, py], i) => {
          const on = i === at();
          const v = CHIPS[i];
          const brand = BRAND[AGENTS[i]] ?? MAG.ink;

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

                transform: [
                  { translateX: v.x },
                  { translateY: v.y },

                  { scaleX: v.sx },
                  { scaleY: v.sy },

                  { rotate: v.rot },
                ],
              }}
              onPress={() => choose(i)}
              onMouseEnter={() => hovered.set(i)}
              onMouseLeave={() => hovered.set(null)}
            >
              {}
              {}
              {/* [Pally] 整组轻倾在 .mag 根的弹簧 transform 上；skin 只管
                  hover 底色。选中项 hover 成深底，图标反白（AgentIcon 的
                  color 是 prop，不吃 CSS 继承，故用 hovered 信号显式换色）。 */}
              <View
                style={MAG_SKIN(still, props.stroke ?? false)}
                hoverStyle={MAG_HOVER(on)}
              >
                <View style={MAG_MARK(on)}>
                  <AgentIcon
                    name={AGENTS[i]}
                    size={28}
                    color={on && hovered() === i ? fill() : brand}
                  />
                </View>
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
  const chosen = signal(NAMES[0]);
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <MagneticSelect size="Huge" onSelect={(i) => chosen.set(NAMES[i])} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`点一个圆盘，周围会被推开。当前选择：${chosen()}`}
      </Text>
    </View>
  );
}

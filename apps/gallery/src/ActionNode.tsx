// ActionNode —— 自动化流程的一步节点卡，四个操作沿圆角展开成扇。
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

//     本文件内定义，不写进 `tokens.ts`，不进全局。
//


import { Image, Text, View, effect, platform, reduceMotion, signal } from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";






export const springOf = (tune: number) => ({
  
  k: 0.08 + (tune / 100) * 0.16,
  
  d: 0.62 + (tune / 100) * 0.2,
});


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
    
  });

  return at;
}


/* [Pally] NSH 自己的 `reduceMotion()` 就是仓库的「减少动态效果」来源
   （见 shared/components/src/kit/motion.ts），替代 window.matchMedia。 */
const stillness = () => reduceMotion();


/* [Pally] 指向本仓库画廊已在用的演示头像（kit-display.tsx 的 AVATAR_IMG，
   apps/gallery/nsh.json 已把这些主机列入 network.hosts 白名单）。
   下面的 onError 回落到首字母，和原实现「照片加载不出来时的兜底」同义。 */
const AVATARS: Record<string, string | undefined> = {
  mara: undefined,
  ines: undefined,
  kai: undefined,
};



export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));


const DOT = 36;
const R = DOT / 2;


const SPACING = DOT + 12;


function ride(s: number, corner: number, off: number) {
  
  const arc = Math.max(0.001, corner + off);
  const len = (arc * Math.PI) / 2;
  if (s <= 0) {
    
    return { x: -corner + s, y: -off, nx: 0, ny: -1 };
  }
  if (s >= len) {
    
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


const hideAt = (corner: number) =>
  corner >= R + 2
    ? corner * Math.SQRT2
    : Math.max(R * Math.SQRT2 + 2, corner * Math.SQRT2 + corner + 2);


const gapPx = (reach: number) => 6 + (clamp(reach, 20, 40) / 100) * 24;


const AIR = Math.ceil(gapPx(100) + DOT);


const BEAT = 90;


/* [Pally] lucide 组件换成生成数据里的字形名（kebab），由 NodeIcons 画。 */
const ACTS = [
  { id: "link", label: "连接", icon: "link-2" },
  { id: "add", label: "添加步骤", icon: "plus" },
  { id: "copy", label: "复制", icon: "copy" },
  { id: "settings", label: "设置", icon: "settings-2" },
] as const;


const CREW = [
  { id: "mara", name: "Mara Quinn" },
  { id: "ines", name: "Tom\u00e1s Oliveira" },
  { id: "kai", name: "Lars Andersen" },
];


const ON_STEP = 6;

const initials = (n: string) =>
  n.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();


const NODE = "节点 07";


const nodPalette = () => ({
  card: color.card,
  fillSlab: color.popover,
  fillOn: color.cardForeground,

  fontUi: undefined as string | undefined,
  ink: color.foreground,
  ink3: color.popoverForeground,
  ink4: color.mutedForeground,

  paneEdge: color.border,
  wash: 0.06,
});
const NOD = new Proxy({} as ReturnType<typeof nodPalette>, {
  get: (_target, key) => nodPalette()[key as keyof ReturnType<typeof nodPalette>],
});
const inkRgb = () =>
  [1, 3, 5].map((i) => parseInt(color.foreground.slice(i, i + 2), 16)).join(", ");
const fill = () => NOD.fillSlab ?? NOD.card;
const onFill = () => NOD.fillOn ?? NOD.ink;
const inkWash = (alpha: number) => `rgba(${inkRgb()}, ${alpha})`;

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
   .step-pill, .liq-sw, .deck-card, .tick-row …` 是 原实现 其它块的规则，
   Pally 没有这些块，故只保留注释、不引入死选择器；`.nod-card` / `.nod-act`
   两条落地为本组件的 `stroke` prop（在组件自己的根上，不设全局开关）。 */













/* [Pally] 原注释写 0.4px，规则里是 `translate: 0 -1px`；数值按规则取 -1。
   NSH 的 translate 用 [x, y]，transitionProperty 用 "transform"。 */

















/* [Pally] NSH 没有 clip-path。原 polygon 是一个 L 形（整块减去左下角
   `0..bx × by..ph`），下面用两个矩形拼出同一块命中区，命中测试等价。 */



/* [Pally] NSH 没有 CSS 自定义属性，两个写者改成两层 View：
   外层 `scale` 由弹簧逐帧给（无 transition），内层 `hoverStyle` 给
   --zoom 并用 transitionProperty 缓动。两层 scale 相乘 = calc(pop*zoom)，
   且仍只有 zoom 被缓动。 */



export function ActionNode(props: {
  
  
  reach?: number;
  
  bounce?: number;
  
  stagger?: number;
  
  count?: number;
  
  corner?: number;
  /* [Pally] 原实现 的全局 `[data-stroke="on"]` 开关；放在组件自己的根上。 */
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

  
  const on = signal(false);
  const lit = [signal(false), signal(false), signal(false), signal(false)];
  let timers: number[] = [];

  effect(() => {
    timers.forEach(clearTimeout);
    timers = [];
    const isOn = on();
    const gap = still ? 0 : (clamp(stagger, 0, 100) / 100) * BEAT;
    for (let i = 0; i < 4; i += 1) {
      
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

  
  const p0 = useSpring(() => (lit[0]() ? 100 : 0), () => bounce, still);
  const p1 = useSpring(() => (lit[1]() ? 100 : 0), () => bounce, still);
  const p2 = useSpring(() => (lit[2]() ? 100 : 0), () => bounce, still);
  const p3 = useSpring(() => (lit[3]() ? 100 : 0), () => bounce, still);
  const p = [p0, p1, p2, p3];

  
  const c = clamp(corner, 0, 32);
  const off = gapPx(reach) + R;
  const mid = ((c + off) * Math.PI) / 4;
  const spots = Array.from({ length: n }, (_, i) =>
    ride(mid + (i - (n - 1) / 2) * SPACING, c, off),
  );

  
  const deep = hideAt(c) / Math.SQRT2;
  const hid = { x: -deep, y: deep };

  
  const BLEED = 6;
  const box = spots.reduce(
    (b, s) => ({
      l: Math.min(b.l, s.x - R - BLEED),
      r: Math.max(b.r, s.x + R + BLEED),
      t: Math.min(b.t, s.y - R - BLEED),
      d: Math.max(b.d, s.y + R + BLEED),
    }),
    
    { l: 0, r: 0, t: 0, d: 0 },
  );
  const pw = box.r - box.l;
  const ph = box.d - box.t;
  
  const px = -box.l;
  const py = -box.t;

  
  const bx = Math.max(0, px - c);
  const by = Math.min(ph, py + c);

  const put = (a: number, b: number, u: number) => a + (b - a) * u;
  const hairline = () => `0 0 0 1px ${NOD.paneEdge}`;
  const fontUi = () => (NOD.fontUi ? { fontFamily: NOD.fontUi } : {});

  return (
    <View
      testID="nod"
      
      style={{
        position: "relative",
        width: "max-content",
        paddingTop: AIR,
        paddingBottom: AIR,
        ...fontUi(),
      }}
      onMouseEnter={() => on.set(true)}
      
      /* [Pally] NSH 只有 mouseleave，其定义就是「离开本视图及其子视图，
         或离开窗口」，已经等价于原实现的包含判断；onPointerCancel 无对应项。 */
      onMouseLeave={() => on.set(false)}
    >
      <View
        
        onPress={touch ? () => on.set(!on()) : undefined}
        style={{
          position: "relative",
          zIndex: 1,
          boxSizing: "border-box",
          
          width: 272,
          padding: 20,
          borderRadius: c,
          backgroundColor: fill(),
          
          translate: [0, on() ? -1 : 0],
          transitionProperty: "transform",
          transitionDuration: 220,
          transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
          
          ...(stroke ? { boxShadow: hairline() } : {}),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            accessibilityElementsHidden
            
            style={{
              width: 30,
              height: 30,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: Math.min(15, c * 0.47),
              
              backgroundColor: inkWash(NOD.wash),
            }}
          >
            {}
            <NodeIcons name="git-commit-horizontal" size={18} weight={2} color={onFill()} />
          </View>
          <Text
            
            style={{ fontSize: 16, fontWeight: 500, letterSpacing: -0.16, color: onFill(), ...fontUi() }}
          >
            {NODE}
          </Text>
          {}
        </View>

        <Text
          
          style={{ marginTop: 13, fontSize: 13, lineHeight: 19.5, color: NOD.ink3, ...fontUi() }}
        >
          读取讨论串，写出一份摘要，再发回它来源的那个频道。
        </Text>

        {}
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
                
                backgroundColor: inkWash(0.12),
                
                boxShadow: `0 0 0 2px ${fill()}`,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CrewFace person={person} />
            </View>
          ))}
          <Text style={{ marginLeft: 8, fontSize: 11, fontWeight: 500, color: NOD.ink4, ...fontUi() }}>
            {`+${ON_STEP - CREW.length}`}
          </Text>
        </View>
      </View>

      {}
      {}
      {}
      <View
        style={{ position: "absolute", top: AIR, right: 0, width: 0, height: 0, zIndex: 0, pointerEvents: "box-none" }}
      >
        {}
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
          
          return (
            <View
              testID={`nod-act-${a.id}`}
              
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: DOT,
                height: DOT,
                
                marginTop: -R,
                marginLeft: -R,
                translate: [
                  put(hid.x, spot.x, clamp(p[i]() / 100, 0, 1.4)),
                  put(hid.y, spot.y, clamp(p[i]() / 100, 0, 1.4)),
                ],
                
                scale: 0.82 + 0.18 * Math.min(clamp(p[i]() / 100, 0, 1.4), 1),
              }}
            >
              <View
                role="button"
                accessibilityLabel={a.label}
                tooltip={<Text style={{ fontSize: 12 }}>{a.label}</Text>}
                
                focusable={on() ? true : false}
                onPress={() => props.onAction?.(a.id)}
                
                style={{
                  width: DOT,
                  height: DOT,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  backgroundColor: fill(),
                  cursor: "pointer",
                  ...(stroke ? { boxShadow: hairline() } : {}),
                  transitionProperty: "transform",
                  transitionDuration: 160,
                  transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
                }}
                
                hoverStyle={{ scale: 1.12 }}
              >
                {}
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
        
        onError={() => broken.set(true)}
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    </If>
  );
}


export function ActionNodeDemo() {
  const last = signal("—");

  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <ActionNode onAction={(id) => last.set(id)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`把指针移到卡片上，四个操作会从右上角沿弧线展开。最后操作：${ACTS.find((a) => a.id === last())?.label ?? last()}`}
      </Text>
    </View>
  );
}

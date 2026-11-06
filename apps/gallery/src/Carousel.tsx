// Carousel —— 立在环上的转盘卡片：拖转与惯性滑停。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`，`useRef` → 普通可变对象。
//     环的位置 `turn` 每帧都变、绝不能进状态，与 OneTimeCode.tsx 同一口径：
//     rAF 循环里 `frame.set()`，JSX 的派生表达式逐帧现读——原实现的 write()
//     直写 DOM 与 React 重渲染是两条通道，NSH 里只剩 JSX 派生这一条，所以
//     `paint` / `write` 两个函数消失，spotOf 的结果直接在 JSX 里算。
//  2. 卡片倾斜的三颗弹簧直接复用 `./ActionNode` 导出的 `useSpring`
//     （同一个 lab/spring 的移植：k 0.08..0.24、d 0.62..0.82，50 是出厂档）。
//     原实现拆出 Card 子组件是因为「hook 不能在循环里调」；这里弹簧是
//     可变对象数组，没有这条约束，但子件结构保留——每张卡自己管自己的按压。
//  3. 触控：`onPointerDown/Move/Up/Out` 没有 NSH 对应，拖转环走 `PanResponder`
//     铺满舞台的透明轨道（卡片全部 `pointerEvents: "none"`，手指永远落在轨道上，
//     locationX/Y 就是舞台坐标）；`gestureState.dx` / `vx`（点/秒）是原生给的，
//     原实现手动平滑 vx 的那段随之删去。`cursor: grab/grabbing`、
//     `touch-action: pan-y`、`:focus-visible` 外圈与 ←/→ 键盘步进没有对应物
//     ——键盘步进由示例里的「上一张 / 下一张」两颗钮承担（经 onReady 拿到 go）。
//  4. 倾斜从「悬停跟随」改成「按住跟随」：NSH 没有 hover-move 事件。按住环拖动时
//     对卡片位做命中测试（位姿已知，把指针反旋转、反缩放回卡片自己的轴），命中的
//     那张卡沉下去、光泽跟着指针走；松开或拖出即弹回。原实现 `off={held}` 防的
//     「两手势抢一个 transform」在这条通道里不存在——只有一个手势。
//  5. 三维：transform 支持 `perspective` / `rotateX` / `rotateY`（kit-lanyard 在用），
//     但没有 `translateZ` 这一步——原实现的后撤（-10px）用 scale 收 1.3% 近似
//     （10/760 的透视比例）。卡片面的光泽层是两个 radial-gradient 串：
//     NSH 渐变解析走 `circle at` 语法（kit-lanyard 验证过），原 CSS 的
//     `44% 36% at` 椭圆口径落不了地，用圆近似；`--shadow-rgb` 没有等价令牌，
//     写死 rgba(9, 14, 28, …)（与原 dent 同一个色源）。
//  6. 漂浮（.car-float 的 car-bob 关键帧）= 每卡一颗 `createAnimatedValue.keyframes`
//     无限循环（原生动画图，不占 JS 帧，等价于原 CSS 动画走合成器的理由），
//     translateY / rotate 用 `.mul()` 节点从同一个 -1..1 值读出两个振幅；
//     振幅节点在 JSX 里按 props.float 现读重建（逐帧拖动本来就在重建），
//     所以 float 旋钮支持活调，0 即静止环；`--lift` / `--sway` 本来就是
//     组件算出的动画参数，不是令牌。
//  7. SHOTS 不挂外链图源，直接用色卡面（要上图时把 `src` 换成 ImageAsset
//     即可，色卡面仍垫底作加载兜底）。
//     `--bg`（focus 圈在用）与 `--font-ui` 没有用武之地：前者随 focus 圈
//     一起删了，后者不设 fontFamily 交给宿主系统字。

//     挂在套件 Carousel 页（kit-carousel）页尾的「动效变体」块。
//


import {
  Image, PanResponder, Text, View, createAnimatedValue, effect, reduceMotion, signal,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
/* [Pally] 「one spring, for everything that settles」在 Pally 的真源是
   `./ActionNode` 导出的 springOf / useSpring / clamp——同一份 lab/spring，
   数值逐值一致，这里不再抄第二份。 */
import { clamp, useSpring } from "./ActionNode";





const rate = (speed: number) => 1.6 - (speed / 100) * 1.2;


/* [Pally] `window.matchMedia` → NSH 的 `reduceMotion()`，仓库的
   「减少动态效果」单一来源。 */
const stillness = () => reduceMotion();


/* [Pally] 演示图源（已授网 host，同 ActionNode 的头像批）；
   tone 色卡垫底作加载失败的兜底。名字是数据把手，不进文案口径。 */
const SHOTS: { name: string; tone: string; src?: string }[] = [
  { name: "海", tone: "#31517d", },
  { name: "林", tone: "#3d6b52", },
  { name: "城", tone: "#6b5d73", },
  { name: "港", tone: "#7a5a3f", },
  { name: "野", tone: "#8a4a4a", },
];



const mix = (a: number, b: number, t: number) => a + (b - a) * t;


const CARD_W = 206;
const CARD_H = 292;


const STAGE_W = 476;
const STAGE_H = 340;

const ORBIT = 138;

const DEPTH = 100;
const DEPTH_MAX = 150;
const CORNER = 20;
const FLOAT = 15;
const SINK = 50;
const SETTLE = 50;


const LEAN = 38;


const PULL = 140;


const TOSS = 150;

const MOST = 2;

const BASE = 620;


/* [Pally] 没有内联脚本：SHOTS 就是上面那张表，加一行就多一张卡。 */
const N = SHOTS.length;


const FRONT = "城";
const OPENS_ON = (() => {
  const i = SHOTS.findIndex((s) => s.name === FRONT);
  return i < 0 ? Math.floor((N - 1) / 2) : i;
})();


const ANGLE = [-4.2, 2.6, -1.4, 3.8, 1.7];


const PERIOD = [4.7, 5.9, 6.7, 5.3, 7.1, 6.1];

/* [Pally] 漂浮振幅（原 CSS 的 --lift / --sway）：由 float 旋钮换算，
   0..100 → px / deg，出厂值 50→15 的两个结果由 props.float 现算。 */
const liftOf = (float: number) => (clamp(float, 0, 100) / 100) * 16;
const swayOf = (float: number) => (clamp(float, 0, 100) / 100) * 1.4;

type Spot = { x: number; y: number; s: number; z: number };


/* [Pally] 「two callers」在这条通道里合成了一个：JSX 派生是唯一的
   画手（见文件头第 1 条）。 */
const spotOf = (i: number, turn: number, orbit: number, depth: number): Spot => {
  const th = (i - turn) * ((Math.PI * 2) / N);
  const f = (Math.cos(th) + 1) / 2;
  return {
    x: Math.sin(th) * orbit,
    y: -(1 - f) * LEAN,
    s: mix(1 - clamp(depth, 0, DEPTH_MAX) / 200, 1, f),
    
    z: Math.round(f * 100),
  };
};

/* [Pally] 原实现的 write() 把 spot 写成 transform 字符串直插 DOM；
   NSH 里 transform 是 style 对象，由 JSX 每帧从 spotOf 现算，
   这个函数随之消失。`NO OPACITY IS WRITTEN HERE` 的约束由
   「推导里不碰 opacity」保持。 */

const out = (t: number) => 1 - (1 - t) ** 4;

export function Carousel(props: {
  
  orbit?: number;
  
  depth?: number;
  corner?: number;
  
  /* [Pally] 振幅节点在 JSX 里按活值重建（props.float 现读，逐帧本来就
      在重建），所以活调成立——文件头第 6 条已随此更新。 */
  float?: number;
  
  sink?: number;
  
  settle?: number;
  
  spin?: number;
  /* [Pally] 示例的步进钮从这里拿到 go（组件体只跑一次，回调恰好
     只发一次；键盘没有对应事件，见文件头第 3 条）。 */
  onReady?: (api: { go: (d: number) => void }) => void;
} = {}) {
  /* [Pally] 不解构 props：组件体只跑一次，`props.x` 在用到的地方现读。 */
  const still = stillness();

  /* [Pally] `useRef` → 普通可变对象；`useState` 的 held / 每卡按压
     → signal。`frame` 是逐帧重算的扳机（OneTimeCode.tsx 同一口径）。 */
  const frame = signal(performance.now());
  const held = signal(false);

  
  const turn = { current: OPENS_ON };
  let raf = 0;
  /* [Pally] 原实现的 drag ref（x0/t0/last/vx/moved）整包删去：
     dx / vx 由 PanResponder 的 gestureState 原生给（文件头第 3 条），
     这里只剩「按下时刻的环位」。 */
  const dragT0 = { current: 0 };
  
  let glide: { from: number; to: number; t0: number; ms: number } | null = null;

  
  /* [Pally] hook 的理由在这里不存在（弹簧是对象，可以随便建），
     但「每张卡自己管自己的按压」的结构保留。原实现 pt/on 是
     useState，这里是 signal；三颗弹簧走 ActionNode 的 useSpring。 */
  const cards = SHOTS.map((shot) => {
    const on = signal(false);
    const pt = signal({ x: 0, y: 0 });
    
    const sx = useSpring(() => (on() ? pt().x : 0), () => 50, still);
    const sy = useSpring(() => (on() ? pt().y : 0), () => 50, still);
    const lit = useSpring(() => (on() ? 1 : 0), () => 50, still);
    return { shot, on, pt, sx, sy, lit };
  });

  
  /* [Pally] `animation: car-bob … infinite alternate` 的原生载体；
     still 时不放（等价 @media reduced-motion 的 animation: none）。
     周期「deliberately awkward」照抄。 */
  const bobs = SHOTS.map((_, i) => {
    const bob = createAnimatedValue(0);
    if (!still) {
      void bob.keyframes([-1, 1, -1], {
        duration: PERIOD[i % PERIOD.length]! * 1000,
        iterations: "infinite",
        easing: "easeInOut",
      });
    }
    return bob;
  });

  
  const wake = () => {
    if (raf) return;
    let prev = 0;
    const tick = (t: number) => {
      prev = t;
      const nowMs = performance.now();
      let busy = false;

      
      if (glide) {
        const p = Math.min(1, (nowMs - glide.t0) / glide.ms);
        turn.current = mix(glide.from, glide.to, out(p));
        if (p >= 1) glide = null;
        else busy = true;
      }

      
      const spin = props.spin ?? 0;
      if (spin && !still && !held()) {
        
        if (prev) turn.current += ((t - prev) / 1000) * (N / spin);
        busy = true;
      }

      frame.set(nowMs);
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    raf = requestAnimationFrame(tick);
  };

  effect(() => () => {
    cancelAnimationFrame(raf);
    raf = 0;
  });
  
  effect(() => {
    void props.orbit;
    void props.depth;
    void props.spin;
    void props.settle;
    wake();
  });

  const go = (d: number) => {
    if (still) {
      turn.current = Math.round(turn.current) + d;
      frame.set(performance.now());
      return;
    }
    cancelAnimationFrame(raf);
    raf = 0;
    glide = { from: turn.current, to: Math.round(turn.current) + d, t0: performance.now(), ms: BASE * rate(clamp(props.settle ?? SETTLE, 0, 100)) };
    wake();
  };
  /* [Pally] go 交给示例的步进钮：挂在 effect 里发（组件体内 set 信号
     会撞上「渲染中更新」；组件体只跑一次，恰好只交一次）。 */
  effect(() => {
    props.onReady?.({ go });
  });

  /* [Pally] 命中测试：指针（舞台坐标）反旋转、反缩放回卡片自己的轴。
     拖转环与倾斜共用一个手势，哪张卡被按住由位姿算出来。 */
  const hitTest = (lx: number, ly: number) => {
    const orbit = props.orbit ?? ORBIT;
    const depth = props.depth ?? DEPTH;
    let best: { i: number; u: number; v: number; z: number } | null = null;
    for (let i = 0; i < N; i++) {
      const sp = spotOf(i, turn.current, orbit, depth);
      const a = (ANGLE[i % ANGLE.length]! * Math.PI) / 180;
      const dx = lx - (STAGE_W / 2 + sp.x);
      const dy = ly - (STAGE_H / 2 + sp.y);
      const u = (dx * Math.cos(a) + dy * Math.sin(a)) / sp.s;
      const v = (-dx * Math.sin(a) + dy * Math.cos(a)) / sp.s;
      if (Math.abs(u) <= CARD_W / 2 && Math.abs(v) <= CARD_H / 2) {
        
        if (!best || sp.z > best.z) best = { i, u, v, z: sp.z };
      }
    }
    return best;
  };

  const press = (i: number, u: number, v: number) => {
    const c = cards[i]!;
    c.pt.set({ x: clamp(u / (CARD_W / 2), -1, 1), y: clamp(v / (CARD_H / 2), -1, 1) });
    c.on.set(true);
  };
  const releaseAll = () => cards.forEach((c) => c.on.set(false));

  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      cancelAnimationFrame(raf);
      raf = 0;
      glide = null;
      dragT0.current = turn.current;
      held.set(true);
      const hit = hitTest(e.locationX, e.locationY);
      if (hit) press(hit.i, hit.u, hit.v);
      wake();
    },
    onPanResponderMove: (e, g) => {
      
      turn.current = dragT0.current - g.dx / PULL;
      
      const hit = hitTest(e.locationX, e.locationY);
      const active = cards.findIndex((c) => c.on());
      if (hit && hit.i !== active) {
        releaseAll();
        press(hit.i, hit.u, hit.v);
      } else if (!hit && active >= 0) {
        releaseAll();
      } else if (hit) {
        press(hit.i, hit.u, hit.v);
      }
      frame.set(performance.now());
    },
    onPanResponderRelease: (_e, g) => {
      held.set(false);
      releaseAll();
      
      /* [Pally] 原 carry 用手动平滑的 vx（px/ms）；gestureState.vx
          的单位是点/秒，先除 1000。 */
      const carry = clamp(((-g.vx / 1000) * TOSS) / PULL, -MOST, MOST);
      const to = Math.round(turn.current + carry);
      if (still || to === turn.current) {
        turn.current = to;
        frame.set(performance.now());
        return;
      }
      glide = { from: turn.current, to, t0: performance.now(), ms: BASE * rate(clamp(props.settle ?? SETTLE, 0, 100)) };
      wake();
    },
    onPanResponderTerminate: () => {
      held.set(false);
      releaseAll();
      wake();
    },
  });

  const r = clamp(props.corner ?? CORNER, 0, 40);
  const deep = () => clamp(props.sink ?? SINK, 0, 100) / 100;

  /* [Pally] 每帧的「where everything is」：spotOf 现算（state() 读
     frame() 触发逐帧重推导）。zIndex / transform / 位置全部由此落。 */
  const spots = () => {
    void frame();
    const orbit = props.orbit ?? ORBIT;
    const depth = props.depth ?? DEPTH;
    return SLOTS.map((i) => spotOf(i, turn.current, orbit, depth));
  };
  const SLOTS = Array.from({ length: N }, (_, i) => i);

  const slot = (i: number) => {
    const sp = spots()[i]!;
    const c = cards[i]!;
    return (
      <View
        accessibilityLabel={c.shot.name}
        role="image"
        style={{
          position: "absolute",
          width: CARD_W,
          height: CARD_H,
          /* [Pally] CSS 的 left/top 50% + translate(-50%,-50%) 折进
              数字：中心 ± sp.x/y 再减半张卡（NSH 的 translateX/Y
              只收数字不收百分比）。transform-origin 是盒中心
              （Spinner 的结论），rotate / scale 围绕卡心转。 */
          left: STAGE_W / 2 + sp.x - CARD_W / 2,
          top: STAGE_H / 2 + sp.y - CARD_H / 2,
          zIndex: sp.z,
          pointerEvents: "none",
          transform: [{ rotate: ANGLE[i % ANGLE.length]! }, { scale: sp.s }],
        }}
      >
        {}
            <View
          style={{
            width: "100%",
            height: "100%",
            transform: [
              
              /* [Pally] 振幅按活值重建（props.float 现读）；Float 0 时
                  绑定落在 0——原注释「摘掉关键帧省合成器层」的等价，
                  NSH 没有独立的合成器层账可算，绑定归零即可。 */
              { translateY: bobs[i]!.mul(liftOf(props.float ?? FLOAT)) },
              { rotate: bobs[i]!.mul(swayOf(props.float ?? FLOAT)) },
            ],
          }}
        >
          <CardFace c={c} r={r} deep={deep} still={still} />
        </View>
      </View>
    );
  };

  if (N < 1) return <View />;

  return (
    /* [Pally] .car / .car-track：position relative 的舞台 + 铺满的
        透明轨道。没有背景、没有裁切——「the frame is only a frame」，
        卡在极端档位画出界就画出界（原注释的 trade 照单全收）。
        role=group + aria-roledescription → accessibilityLabel；
        tabIndex / onKeyDown / cursor / touch-action 没有对应物。 */
    <View style={{ width: STAGE_W, height: STAGE_H, position: "relative" }}>
      <View
        role="group"
        accessibilityLabel="卡片转盘"
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        {...pan.panHandlers}
      >
        {SLOTS.map((i) => slot(i))}
      </View>
    </View>
  );
}

/* [Pally] 卡面：色卡占位（或照片）+ 倾斜 transform + 光泽层。
   原实现的 Card 组件（skin ref / getBoundingClientRect / track /
   onPointerOut with containment test）在这条通道里收成一个小部件：
   指针在卡内的 -1..1 由外层命中测试喂进来，弹簧已经建好在 cards[i]。 */
function CardFace(props: {
  c: {
    shot: { name: string; tone: string; src?: string };
    sx: () => number;
    sy: () => number;
    lit: () => number;
  };
  r: number;
  deep: () => number;
  still: boolean;
}) {
  const c = props.c;
  const sxv = c.sx();
  const syv = c.sy();
  const litv = c.lit();

  const deep = props.deep();
  const max = deep * 13;
  
  const rx = -syv * max;
  const ry = sxv * max;

  
  const px = ((sxv + 1) / 2) * 100;
  const py = ((syv + 1) / 2) * 100;
  const dark = deep * 0.5 * litv;
  
  const rim = deep * 0.16 * litv;

  return (
    <View
      style={{
        width: "100%",
        height: "100%",
        borderRadius: props.r,
        backgroundColor: c.shot.tone,
        /* [Pally] 占位色面的一层高光，让色卡读作卡而不是板条；
            src 存在时由照片盖过去。 */
        backgroundImage: "radial-gradient(circle at 35% 30%, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0) 62%)",
        
        /* [Pally] var(--shadow-rgb) 没有等价令牌 → 写死
            rgba(9, 14, 28, …)，与 dent 同一个色源。 */
        boxShadow: "0 12px 28px -10px rgba(9, 14, 28, 0.28)",
        /* [Pally] `translateZ(…) rotateX(…) rotateY(…)`：NSH 没有
            translateZ 这一步（types 的 TransformStep 清单里没有），
            后撤用 scale 收 10/760 ≈ 1.3% 近似；perspective 760
            照抄，放在首位（原注释：retreat 要量在房间的轴上）。 */
        transform: [
          { perspective: 760 },
          { rotateX: rx },
          { rotateY: ry },
          { scale: 1 - deep * litv * 0.013 },
        ],
      }}
    >
      <If when={!!c.shot.src}>
        <Image
          src={c.shot.src}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, width: "100%", height: "100%", borderRadius: props.r, objectFit: "cover" }}
        />
      </If>
      {}
      {/* [Pally] 原渐变是 `44% 36% at x% y%` 的椭圆口径；NSH 解析走
          `circle at`（kit-lanyard 验证过的语法），用圆近似。 */}
      <View
        style={{
          position: "absolute",
          top: 0, right: 0, bottom: 0, left: 0,
          borderRadius: props.r,
          pointerEvents: "none",
          backgroundImage: `radial-gradient(circle at ${px.toFixed(1)}% ${py.toFixed(1)}%, rgba(9, 14, 28, ${dark.toFixed(3)}) 0%, rgba(9, 14, 28, 0) 100%), radial-gradient(circle at ${(100 - px).toFixed(1)}% ${(100 - py).toFixed(1)}%, rgba(255, 255, 255, ${rim.toFixed(3)}) 0%, rgba(255, 255, 255, 0) 100%)`,
        }}
      />
    </View>
  );
}

/* [Pally] 画廊示例：上一张 / 下一张（键盘步进的替身）+ 自转开关。
   Carousel 经 onReady 把 go 交出来。 */
export function CarouselDemo() {
  const api = signal<{ go: (d: number) => void } | null>(null);
  const spinOn = signal(false);
  const floatOn = signal(true);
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
        {pill("上一张", () => api()?.go(-1))}
        {pill("下一张", () => api()?.go(1))}
        {pill(spinOn() ? "自转 开" : "自转 关", () => spinOn.update((on) => !on), spinOn())}
        {pill(floatOn() ? "漂浮 开" : "漂浮 关", () => floatOn.update((on) => !on), floatOn())}
      </View>
      <Carousel spin={spinOn() ? 20 : 0} float={floatOn() ? 15 : 0} onReady={(a) => api.set(a)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        按住拖动转环，松手带惯性滑到整位；按住的卡片会沉下去，松开弹回。
      </Text>
    </View>
  );
}

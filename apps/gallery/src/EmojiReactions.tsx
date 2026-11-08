// EmojiReactions —— 消息上的表情回应：回应胶囊 + 独立弹出的选择器。
//
// 2026-11-08 按人工要求改造：选择器不再把消息气泡形变成药丸，而是从「添加回应」
// 钮上方弹出一张独立浮层（KitPopover，层 1 Overlay，COMPAT 定案的锚定浮层挂法），
// 在浮层里悬停放大、显示名字、选中；emoji 沿弧线飞回回应胶囊落座。同轮修掉
// 气泡尾巴的棱线盖住气泡左边框的毛病——尾巴改为先画、被气泡整体压在下面。
//
// 动画件（每种 emoji 的到达动画 / 飞行 / 计数滚动 / 选择器错峰入场）已抽到
// `shared/components/src/kit/reaction-motion.tsx`，与本仓库聊天页的
// MessageReactions 共用一份，本文件不再各自维护。
//
// 移植到 Pally 画廊（`apps/gallery`，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 React / DOM：状态走 `signal`，副作用走 `effect`，度量走
//     `ViewRef.measure()`（返回 pagePosition），rAF 与 setTimeout 是 NSH QuickJS 的全局。
//  2. 没有 framer-motion：到达动画 / 飞行走 createMotion（在 reaction-motion.tsx 里）；
//     chips 增删走 LayoutAnimation；指针 enter/out → `onMouseMove` / `onMouseLeave`；
//     document 捕获监听（点外部收起）→ KitPopover 的 `onPressOutside`。
//  3. 没有样式表：所有样式是内联 `style` 对象。
//  4. 不装 `framer-motion` / `lucide-react`：AGENTS.md 铁律 3 / 7 禁 react 与第二个
//     JS 运行时。图标取仓库已生成的 lucide 1.62.0 全量表
//     （`shared/components/src/icons-data.ts`）—— 该版把 `smile-plus` 改名为
//     `face-slightly-smiling-plus`，字形路径一致（笑脸 + 右上加号）。

import {
  LayoutAnimation, Text, View, effect, reduceMotion, signal,
  type ViewRef,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { KitPopover, T } from "../../../shared/components/src/kit/kit";
import {
  Emo, FlyingEmoji, SlideCount, useEntrances,
  REACTION_SETS, REACTION_SET_LABELS,
  type ReactionFlight,
} from "../../../shared/components/src/kit/reaction-motion";
import { ICONS } from "../../../shared/components/src/icons-data";
import { createIcons } from "../../../shared/components/src/icon-base";

/* [Pally] NSH 自己的 `reduceMotion()` 替代 window.matchMedia。 */
const stillness = () => reduceMotion();

type Chip = { e: string; n: number; mine: boolean; landing: boolean };

const START: Chip[] = [
  { e: "🚀", n: 3, mine: false, landing: false },
  { e: "🔥", n: 2, mine: false, landing: false },
];

const EMO = 34;
/* 选择器内边距同时决定浮层总宽、命中测试与 emoji 摆位——只留一处。 */
const PICKER_PAD = 8;

/* ── 令牌映射 ────────────────────────────────────────────────────────────────
   原实现 的样式表读了一批未声明的 CSS 自定义属性；NSH 没有 CSS 自定义属性，
   逐一映射到本仓库已有的令牌（局部常量，不进 tokens.ts）：
     --card      → color.card             卡片底
     --fill-slab → color.popover          浮起的面色
     --fill-on   → color.cardForeground   卡片上的墨
     --ink       → color.foreground       主墨
     --on-slab   → color.primaryForeground 深色提示块上的墨
     --pane-edge → color.border           发丝描边
     --signal    → T.accent               我方回应的描边蓝
     --slab      → color.primary          深色提示块
   CSS 的 `color-mix(..., transparent)` 在 NSH 只能写成 rgba()，故把 signal
   解析成「三个裸数字」拼串；尾烟那颗在 reaction-motion.tsx 里用 ink 解析。 */
const rgbTriplet = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ");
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
   同一个笑脸 + 右上加号。数据取自已生成的全量表，用 createIcons 取这一份子集。 */
const RxnIcons = createIcons({ "face-slightly-smiling-plus": ICONS["face-slightly-smiling-plus"] });

/* ══ the component ═════════════════════════════════════════════════════════
   度量走 ViewRef.measure()（异步，返回 pagePosition），飞行的起终点都换算成
   相对根块的坐标——选择器虽然渲染在层 1 的 Overlay 里（pagePosition 仍是真的），
   飞行体挂回根块照样落得准。 */

export function EmojiReactions(props: {
  /** 悬停放大幅度（0–100）。 */
  magnify?: number;
  set?: string;
  corner?: number;
  stroke?: boolean;
  dark?: boolean;
} = {}) {
  const magnify = props.magnify ?? 50;
  const corner = props.corner ?? 20;
  const stroke = props.stroke ?? true;
  const dark = props.dark ?? false;
  const still = stillness();
  const emo = REACTION_SETS[props.set ?? "Work"] ?? REACTION_SETS.Work;

  const chips = signal<Chip[]>(START);
  const open = signal(false);
  const hx = signal<number | null>(null);
  const flight = signal<ReactionFlight | null>(null);
  const landed = signal<string | null>(null);
  const pending = { current: null as { e: string; fx: number; fy: number } | null };
  const root = signal<ViewRef | null>(null);
  const pill = signal<ViewRef | null>(null);
  const addBtn = signal<ViewRef | null>(null);
  const chipE = new Map<string, ViewRef>();
  const emoNodes = new Map<number, ViewRef>();

  /* [Pally] NSH 的内建布局动画只收时长；chips 增删补一条 220ms 的节奏。 */
  const settle = () => {
    if (still) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(220, "spring"));
  };

  /* 节点中心 → 相对根块坐标。Overlay 里的节点 pagePosition 也是真的，
     同一个换算对浮层内外都成立。 */
  const local = async (node: ViewRef | null) => {
    const b = await root()?.measure();
    const m = await node?.measure();
    if (!b || !m) return null;
    return {
      x: m.pagePosition.x + m.bounds.size.width / 2 - b.pagePosition.x,
      y: m.pagePosition.y + m.bounds.size.height / 2 - b.pagePosition.y,
    };
  };

  /* 指针在药丸上的横向命中（相对药丸左缘），出界返回 null。 */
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
    chips.update((l) => had
      ? l.map((c) => (c.e === e ? { ...c, n: c.n + 1, mine: true, landing: !still } : c))
      : [...l, { e, n: 1, mine: true, landing: !still }]);
  };

  /* [Pally] 原 useLayoutEffect([chips]) 改成 effect 追踪 chips()：
     pick 先记 pending，等目标胶囊真的渲染出来再量落点、起飞。 */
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
    hide();
    settle();
    const c = chips().find((x) => x.e === e);
    chips.update((l) => l
      .map((x) => (x.e !== e ? x : x.mine ? { ...x, n: x.n - 1, mine: false } : { ...x, n: x.n + 1, mine: true }))
      .filter((x) => x.n > 0));
    if (c && !c.mine) {
      landed.set(e);
      setTimeout(() => landed.update((x) => (x === e ? null : x)), 700);
    }
  };

  const show = () => { hx.set(null); open.set(true); };
  const hide = () => { open.set(false); hx.set(null); };

  /* 悬停命中：指针 x → emoji 序号；出界清除。 */
  const on = () => {
    const x = hx();
    if (x === null) return -1;
    const i = Math.floor((x - PICKER_PAD) / EMO);
    return i >= 0 && i < emo.length ? i : -1;
  };
  const swell = (i: number) => (i === on() && !still ? 1 + (magnify / 100) * 0.34 : 1);
  const onPillMove = (pageX: number) => {
    if (!open()) return;
    void along(pageX).then((x) => hx.set(x));
  };

  const r = Math.max(0, corner);
  const pillW = EMO * emo.length + PICKER_PAD * 2;
  const entrances = useEntrances(emo.length, open, still, 220);
  const fontUi = RXN.fontUi ? { fontFamily: RXN.fontUi } : {};
  const hairline = `0 0 0 1px ${RXN.paneEdge}`;
  /* [Pally] `color-mix(in srgb, var(--signal) 35%, transparent)` → rgba(三个裸数字, 0.35)；
     dark 分支用浅蓝（局部常量）。 */
  const mineEdge = () =>
    dark
      ? "inset 0 0 0 1px rgba(140, 155, 255, 0.4)"
      : `inset 0 0 0 1px rgba(${signalRgb()}, 0.35)`;
  const mineInk = () => (dark ? "#8c9bff" : RXN.signal);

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

          {/* 气泡 + 尾巴：尾巴先画、被气泡整体压住一半，只露左侧的尖；
             描边画在气泡上，盖住尾巴与气泡相接的棱线，左边框不再被挡。 */}
          <View style={{ position: "relative", alignSelf: "flex-start" }}>
            <View
              style={{
                position: "absolute", left: -3, top: 18, width: 10, height: 10,
                borderRadius: 2, backgroundColor: fill(),
                transform: [{ rotate: "45deg" }], pointerEvents: "none",
              }}
            />
            <View
              style={{
                maxWidth: "100%", flexDirection: "row", alignItems: "center",
                borderRadius: r, borderTopLeftRadius: 6,
                backgroundColor: fill(),
                ...(stroke ? { boxShadow: hairline } : {}),
              }}
            >
              <Text
                style={{
                  width: "max-content", paddingLeft: 20, paddingRight: 20,
                  paddingTop: 13, paddingBottom: 13,
                  fontSize: 16, lineHeight: 22, letterSpacing: -0.16,
                  color: onFill(),
                }}
              >
                新的引导流程已上线
              </Text>
            </View>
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
                  <SlideCount n={c().n} ink={c().mine ? mineInk() : onFill()} />
                </View>
              )}
            </Each>
            <View ref={(node) => addBtn.set(node)} style={{ flexDirection: "row" }}>
              <View
                role="button"
                accessibilityLabel="添加回应"
                accessibilityState={{ expanded: open() }}
                onPress={() => (open() ? hide() : show())}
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

      {/* 选择器浮层：锚在「添加回应」上方，点外部 / ESC 收起（KitPopover 承办）。 */}
      <KitPopover
        open={() => open()}
        anchor={() => addBtn()}
        width={pillW}
        placement="top"
        align="start"
        offset={8}
        onClose={() => hide()}
      >
        <View
          style={{
            borderRadius: r, backgroundColor: fill(),
            ...(stroke ? { boxShadow: hairline } : {}),
          }}
        >
          {/* 悬停提示行：固定高度，悬停到某颗时浮现它的名字，浮层不跳动。 */}
          <View style={{ height: 24, alignItems: "center", justifyContent: "flex-end", paddingBottom: 2 }}>
            <If when={on() >= 0}>
              <View
                style={{
                  paddingTop: 3, paddingBottom: 3, paddingLeft: 8, paddingRight: 8,
                  borderRadius: 6, backgroundColor: RXN.slab,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "400", color: RXN.onSlab }}>{emo[on()].label}</Text>
              </View>
            </If>
          </View>
          <View
            ref={(node) => pill.set(node)}
            onMouseMove={(e) => onPillMove(e.pagePosition.x)}
            onMouseLeave={() => hx.set(null)}
            style={{
              flexDirection: "row", alignItems: "center", justifyContent: "center",
              height: 48, padding: PICKER_PAD,
            }}
          >
            <Each of={emo} key={(m, i) => i}>
              {(m, index) => (
                <View
                  ref={(node) => emoNodes.set(index(), node)}
                  role="menuitem"
                  accessibilityLabel={m().label}
                  onPress={() => {
                    const node = emoNodes.get(index());
                    if (node) void pick(m().e, node);
                  }}
                  style={[
                    {
                      width: EMO, height: 34, alignItems: "center", justifyContent: "center",
                      scale: swell(index()), transformOrigin: "50% 90%",
                      transitionProperty: "transform", transitionDuration: 220,
                      transitionTimingFunction: "cubic-bezier(0.24, 1.34, 0.38, 1)",
                    },
                    still ? {} : entrances[index()].style,
                  ]}
                >
                  <Emo e={m().e} play={index() === on()} still={still} />
                </View>
              )}
            </Each>
          </View>
        </View>
      </KitPopover>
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
            accessibilityLabel={`切换${REACTION_SET_LABELS[name] ?? name}组`}
            onPress={() => which.set(name)}
            style={{
              paddingTop: 6, paddingBottom: 6, paddingLeft: 12, paddingRight: 12,
              borderRadius: 999,
              backgroundColor: which() === name ? color.primary : color.card,
              /* [Pally] color 是 TextStyle，不是 ViewStyle；文字色在下面的 Text 上。 */
            }}
          >
            <Text style={{ fontSize: 12, color: which() === name ? color.primaryForeground : color.foreground }}>
              {REACTION_SET_LABELS[name] ?? name}
            </Text>
          </View>
        ))}
      </View>
      <EmojiReactions set={which()} />
    </View>
  );
}

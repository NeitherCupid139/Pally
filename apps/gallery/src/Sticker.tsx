// Sticker —— 模切贴纸演示：贴到气泡右下角、拖拽 / 轻点撕下、每消息一张。
//
// 复刻 sticker.oooo.so（CatsJuice/sticker-forge）的撕贴手感。动画件在
// `shared/components/src/kit/sticker.tsx`（与聊天页 MessageSticker 共用同一份）：
// 白色模切圆角方 + emoji + 乙烯基高光 + 确定性微倾；贴上先翘角再「啪」地压平，
// 撕下抓住边缘往内拖 → 绕底边 3D 掀起 + 右上角 Canvas 卷角露白背。
//
// 画廊用 Kit 原件（PeelSticker / StickerPicker / FlyingSticker / KitPopover）自行
// 组装两条消息，与聊天页同一套 measure 换算口径（pagePosition 差值算飞行起终点）。
// 两个方向都演：你给助理的回复贴（选择器 → 弧线飞入），助理给你的消息贴（落位播入场）。
//
// 没有 React / DOM：状态走 signal、副作用走 effect、度量走 ViewRef.measure()；
// 样式全内联；图标取仓库已生成的子集（Icons 的 "sticker"）。

import { View, Text, effect, reduceMotion, signal, type Signal, type ViewRef } from "nsh";
import { Button } from "nsh/base";
import { color, space } from "../../../shared/components/src/kit/tokens";
import { KitPopover, StyledButton } from "../../../shared/components/src/kit/kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../shared/components/src/kit/motion";
import { Icons } from "../../../shared/components/src/Icons";
import {
  PeelSticker,
  StickerPicker,
  FlyingSticker,
  STICKER_SIZE,
  STICKER_CHAT_SET,
  stickerPickerWidth,
} from "../../../shared/components/src/kit/sticker";
import type { ReactionEmoji, ReactionFlight } from "../../../shared/components/src/kit/reaction-motion";

/** 选择器里刚点下的一颗：emoji + 页面坐标原点（飞行起点）；at 用于丢弃过期事件。 */
type Pick = { e: string; x: number; y: number; at: number };
/** 已贴在角上的一张：by = 谁贴的（me = 你，bot = 助理）。 */
type Applied = { e: string; by: "me" | "bot" };

/** 三套贴纸（选择器可切换）；第一套就是聊天页在用的那套。 */
const SETS: Record<string, ReactionEmoji[]> = {
  常用: STICKER_CHAT_SET,
  心情: [
    { e: "😂", label: "哈哈" }, { e: "😍", label: "爱了" }, { e: "🥹", label: "感动" },
    { e: "😎", label: "酷" }, { e: "🤯", label: "震惊" }, { e: "😴", label: "困了" },
  ],
  手势: [
    { e: "👍", label: "赞" }, { e: "👏", label: "鼓掌" }, { e: "🙏", label: "谢谢" },
    { e: "👌", label: "OK" }, { e: "✌️", label: "耶" }, { e: "🤝", label: "合作" },
  ],
};

/** 气泡右下角的贴纸容器（与聊天页 MessageSticker 同一套 measure 换算）：
 *  始终渲染（飞行落点），贴纸本体非飞行态才挂载播入场，落定后才播「贴上」。 */
function Corner(props: {
  sticker: () => Applied | null;
  onRemove: () => void;
  pick: Signal<Pick | null>;
}) {
  const S = STICKER_SIZE;
  const still = reduceMotion();
  const root = signal<ViewRef | null>(null);
  const flight = signal<ReactionFlight | null>(null);
  const landing = signal(false);
  const pending = { current: null as Pick | null };

  effect(() => {
    const p = props.pick();
    if (p) pending.current = p;
    const s = props.sticker();
    const t = pending.current;
    if (!t) return;
    if (Date.now() - t.at > 2000) { pending.current = null; return; }
    if (still) { pending.current = null; return; }
    if (!s || s.e !== t.e) { pending.current = null; return; }
    pending.current = null;
    void (async () => {
      const b = await root()?.measure();
      if (!b) return;
      landing.set(true);
      flight.set({ e: t.e, fx: t.x - b.pagePosition.x, fy: t.y - b.pagePosition.y, tx: S / 2, ty: S / 2 });
    })();
  });

  const land = () => {
    const f = flight();
    flight.set(null);
    if (!f) return;
    landing.set(false);
  };

  return (
    <View
      ref={(node) => root.set(node)}
      style={{ position: "absolute", right: -S * 0.28, bottom: -S * 0.28, width: S, height: S, zIndex: 3 }}
    >
      <Each of={!landing() && props.sticker() ? [props.sticker()!] : []} key={(s) => s.e}>
        {(s) => <PeelSticker e={s().e} by={s().by} size={S} onRemove={props.onRemove} />}
      </Each>
      <If when={!!flight()}>
        <FlyingSticker f={flight()!} onLand={land} still={still} />
      </If>
    </View>
  );
}

/** 「贴贴纸」钮 + 选择器浮层（与聊天页 StickerAddButton 同一套）：选中时赶在
 *  浮层卸载前量出那颗的页面坐标（飞行起点）一并交给 onStick。 */
function PickerButton(props: {
  emojis: ReactionEmoji[];
  align: "start" | "end";
  onStick: (emoji: string, origin?: Pick) => void;
}) {
  const open = signal(false);
  const anchor = signal<ViewRef | null>(null);
  return (
    <View ref={(node) => anchor.set(node)} style={{ flexDirection: "row" }}>
      <Button
        accessibilityLabel="贴贴纸"
        onPress={() => open.update((v) => !v)}
        style={{
          width: 28,
          height: 28,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 14,
          backgroundColor: "transparent",
          ...MOTION_FEEDBACK,
        }}
        hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
        activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)", transform: [{ scale: 0.92 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <Icons name="sticker" size={15} weight={2} color={open() ? "#0485f7" : "rgba(0,0,0,0.45)"} />
      </Button>
      <KitPopover
        open={() => open()}
        anchor={() => anchor()}
        width={stickerPickerWidth()}
        placement="top"
        align={props.align}
        offset={8}
        onClose={() => open.set(false)}
      >
        <StickerPicker
          emojis={props.emojis}
          onPick={(emoji, node) => {
            void (node?.measure() ?? Promise.resolve(null)).then((m) => {
              props.onStick(
                emoji,
                m
                  ? {
                      e: emoji,
                      x: m.pagePosition.x + m.bounds.size.width / 2,
                      y: m.pagePosition.y + m.bounds.size.height / 2,
                      at: Date.now(),
                    }
                  : undefined,
              );
              open.set(false);
            });
          }}
        />
      </KitPopover>
    </View>
  );
}

/** 方向一：助理的回复（左气泡），你点「贴贴纸」选一颗 → 弧线飞到右下角贴上。 */
function BotMessage(props: { emojis: ReactionEmoji[] }) {
  const sticker = signal<Applied | null>(null);
  const pick = signal<Pick | null>(null);
  return (
    <View style={{ width: "100%", alignItems: "flex-start", gap: 6 }}>
      <View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
        <View
          style={{
            maxWidth: "100%",
            overflow: "hidden",
            borderRadius: 20,
            borderTopLeftRadius: 6,
            backgroundColor: "#F4F4F1",
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Text style={{ fontSize: 15, lineHeight: 22.5, color: "rgba(0,0,0,0.9)" }}>
            新的引导流程已经上线了，随时可以试试。
          </Text>
        </View>
        <Corner sticker={() => sticker()} onRemove={() => sticker.set(null)} pick={pick} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Text style={{ paddingHorizontal: 4, fontSize: 11, color: "rgba(0,0,0,0.32)", fontVariant: ["tabular-nums"] }}>
          10:24
        </Text>
        <PickerButton
          emojis={props.emojis}
          align="start"
          onStick={(emoji, origin) => {
            if (sticker()?.e === emoji) { sticker.set(null); return; }
            pick.set(origin ?? null);
            sticker.set({ e: emoji, by: "me" });
          }}
        />
      </View>
    </View>
  );
}

/** 方向二：你的消息（右气泡），助理偶尔回贴一张（by:"bot"，入场从左落位）。 */
function UserMessage() {
  const sticker = signal<Applied | null>(null);
  const pick = signal<Pick | null>(null);
  const BOT_PICKS = ["👍", "❤️", "🎉", "✅", "✨", "🤔"];
  // 助理贴纸没有选择器飞行起点：直接落位播「贴上」入场（与聊天页 by:"bot" 一致）。
  // 每次排除当前那颗，保证每按一次都换一张、重播入场。
  const botStick = () => {
    const cur = sticker()?.e;
    const pool = BOT_PICKS.filter((e) => e !== cur);
    const e = pool[Math.floor(Math.random() * pool.length)]!;
    sticker.set({ e, by: "bot" });
  };
  return (
    <View style={{ width: "100%", alignItems: "flex-end", gap: 6 }}>
      <View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
        <View
          style={{
            maxWidth: "100%",
            overflow: "hidden",
            borderRadius: 20,
            borderTopRightRadius: 6,
            backgroundColor: "#141414",
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          <Text style={{ fontSize: 15, lineHeight: 22.5, color: "#fff" }}>
            帮我把这周的发布整理成一条摘要。
          </Text>
        </View>
        <Corner sticker={() => sticker()} onRemove={() => sticker.set(null)} pick={pick} />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ paddingHorizontal: 4, fontSize: 11, color: "rgba(0,0,0,0.32)", fontVariant: ["tabular-nums"] }}>
          10:25
        </Text>
        <StyledButton label="助理贴一个" icon="sticker" size="sm" variant={1} onPress={botStick} />
      </View>
    </View>
  );
}

export function StickerDemo() {
  const which = signal("常用");
  return (
    <View style={{ gap: space.x5, width: "100%", maxWidth: 520 }}>
      <View style={{ gap: space.x3 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {Object.keys(SETS).map((name) => (
            <View
              role="button"
              accessibilityLabel={`切换${name}贴纸`}
              accessibilityState={{ pressed: which() === name }}
              onPress={() => which.set(name)}
              hoverStyle={{ backgroundColor: which() === name ? color.primary : color.accent }}
              activeStyle={{ transform: [{ scale: 0.95 }] }}
              focusStyle={{ boxShadow: FOCUS_RING }}
              style={{
                paddingTop: 6,
                paddingBottom: 6,
                paddingLeft: 12,
                paddingRight: 12,
                borderRadius: 999,
                backgroundColor: which() === name ? color.primary : color.card,
                ...MOTION_FEEDBACK,
              }}
            >
              <Text style={{ fontSize: 12, color: which() === name ? color.primaryForeground : color.foreground }}>
                {name}
              </Text>
            </View>
          ))}
        </View>
        <BotMessage emojis={SETS[which()] ?? STICKER_CHAT_SET} />
      </View>

      <UserMessage />

      <Text style={{ fontSize: 12, lineHeight: 18, color: color.mutedForeground }}>
        选一颗，它飞到气泡右下角贴上；拖拽贴纸边缘往内掀、或轻点即可撕下。每条消息只留一张，后贴的覆盖先贴的。
      </Text>
    </View>
  );
}
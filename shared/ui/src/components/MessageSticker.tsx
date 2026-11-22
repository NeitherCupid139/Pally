// MessageSticker —— 消息气泡上的贴纸（每消息一张）+ 弹出选择器。
//
// 由「添加表情回应」改造而来（2026-11-12 人工指示）：点「贴贴纸」钮弹出一堆
// 模切表情贴纸（KitPopover + StickerPicker），选中后沿弧线飞到气泡右下角，
// 落定播「贴上」动效（PeelSticker）；再点同一颗或点贴纸本身即撕下。每条消息
// 最多一张，后贴的覆盖先贴的。助理也能贴（`by:"bot"`，见 sticker-directive）。
// 贴哪一角由**谁贴的**定：自己贴的在右下角；助理贴的在左下角——用户消息在
// 右边，助理从左边贴过来，贴纸就落在原消息的左角上（2026-11-13 人工指示）。
// 用户自己的消息不再出「贴贴纸」钮（不能给自己贴），助理贴上的那颗仍可撕下。
//
// 动画件在 `shared/components/src/kit/sticker.tsx`（与画廊 Sticker 演示共用）：
// 贴纸是模切白边贴着 emoji 轮廓的那种，不是白方块（白边怎么来见那份文件的头注）。
// 飞行起点由 MsgMeta 里的 StickerAddButton 量出（页面坐标），经 `pick` 信号传给
// 角上的 MessageSticker（兄弟节点），落点就是角容器中心（`pagePosition` 差值换算）。
// 贴纸容器始终渲染（飞行要量它），贴纸本体只在非飞行态挂载，
// 落定后才挂载播入场，避免「入场在飞行途中偷偷播完」。

import {
  View,
  effect,
  reduceMotion,
  signal,
  type Signal,
  type ViewRef,
} from "nsh"
import { Button } from "nsh/base"
import type { Sticker } from "../data"
import { Icons } from "../../../components/src/Icons"
import { KitPopover, T } from "../../../components/src/kit/kit"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import {
  FlyingSticker,
  PeelSticker,
  StickerPicker,
  STICKER_SIZE,
  stickerPickerWidth,
  type StickerFlight,
} from "../../../components/src/kit/sticker"

/** 选择器里刚点下的一颗：emoji + 页面坐标原点（飞行起点）；`at` 用于丢弃过期事件。 */
export type StickerPick = { e: string; x: number; y: number; at: number }

/** 气泡角上的贴纸容器：始终渲染（飞行落点），贴纸本体非飞行态才挂载播入场。
 *  `by:"me"` 骑右下角、`by:"bot"` 骑左下角（助理从左边贴用户的回话）；
 *  探出 34%——贴纸的墨（白边 + emoji）缩在容器正中，比容器小一圈，所以容器要
 *  比老的方块版多探出去一点，墨才骑在角上。容器是气泡的兄弟节点，挂在气泡外的
 *  相对包壳里，不被气泡的 overflow:hidden 裁切。 */
export function MessageSticker(props: {
  sticker: () => Sticker | undefined
  onRemove: () => void
  /** 选择器刚点下的一颗；由消息行接线传入，缺省则没有飞行动画。 */
  pick?: Signal<StickerPick | null>
}) {
  const S = STICKER_SIZE
  // 角由谁贴的定：助理的贴纸在左（它贴的是用户的消息），自己的在右。
  const atStart = () => props.sticker()?.by === "bot"
  const still = reduceMotion()
  const root = signal<ViewRef | null>(null)
  const flight = signal<StickerFlight | null>(null)
  const landing = signal(false)
  const pending = { current: null as StickerPick | null }
  let landTimer: ReturnType<typeof setTimeout> | null = null
  const land = () => {
    if (landTimer !== null) {
      clearTimeout(landTimer)
      landTimer = null
    }
    const f = flight()
    flight.set(null)
    if (!f) return
    landing.set(false)
  }
  effect(() => () => {
    if (landTimer !== null) clearTimeout(landTimer)
  })

  // pick 事件 → 量角容器位置 → 起飞（落点 = 容器中心）；减弱动效不飞，直接贴上。
  effect(() => {
    const p = props.pick?.()
    if (p) pending.current = p
    const s = props.sticker()
    const t = pending.current
    if (!t) return
    if (Date.now() - t.at > 2000) { pending.current = null; return }
    if (still) { pending.current = null; return }
    if (!s || s.e !== t.e) { pending.current = null; return }
    pending.current = null
    void (async () => {
      const b = await root()?.measure()
      if (!b) return
      landing.set(true)
      flight.set({
        e: t.e,
        fx: t.x - b.pagePosition.x,
        fy: t.y - b.pagePosition.y,
        tx: S / 2,
        ty: S / 2,
      })
      // 飞行回调偶发丢帧 / 被重挂载吞掉时兜底：绝不让 landing 卡在 true（贴纸消失）。
      if (landTimer !== null) clearTimeout(landTimer)
      landTimer = setTimeout(land, 1000)
    })()
  })

  return (
    <View
      ref={(node) => root.set(node)}
      style={{
        position: "absolute",
        ...(atStart() ? { left: -S * 0.34 } : { right: -S * 0.34 }),
        bottom: -S * 0.34,
        width: S,
        height: S,
        zIndex: 3,
        pointerEvents: "box-none",
      }}
    >
      <Each
        of={!landing() && props.sticker() ? [props.sticker()!] : []}
        key={(s) => s.e}
      >
        {(s) => (
          <PeelSticker e={s().e} by={s().by} size={S} onRemove={props.onRemove} />
        )}
      </Each>
      <If when={!!flight()}>
        <FlyingSticker f={flight()!} onLand={land} still={still} />
      </If>
    </View>
  )
}

/** 消息元信息条里的「贴贴纸」：打开 / 收起选择器；选中时量出那颗的页面坐标
 *  （飞行起点）一并交给 `onStick`。 */
export function StickerAddButton(props: {
  onStick: (emoji: string, origin?: StickerPick) => void
  align: "start" | "end"
  size?: () => number
  /** "fan" = ActionNode 扇钮档（36×36 描边卡底，2026-11-15）；缺省 = 旧 meta 档。 */
  tone?: "meta" | "fan"
  onOpenChange?: (open: boolean) => void
}) {
  const fan = () => props.tone === "fan"
  const size = () => (fan() ? 36 : props.size?.() ?? 22)
  const open = signal(false)
  const anchor = signal<ViewRef | null>(null)

  const setOpenState = (next: boolean) => {
    open.set(next)
    props.onOpenChange?.(next)
  }

  const toggleOpen = () => {
    const next = !open()
    setOpenState(next)
  }

  return (
    <View ref={(node) => anchor.set(node)} style={{ flexDirection: "row" }}>
      <Button
        accessibilityLabel="贴贴纸"
        onPress={toggleOpen}
        style={{
          width: size(),
          height: size(),
          alignItems: "center",
          justifyContent: "center",
          borderRadius: size() / 2,
          backgroundColor: fan() ? T.defaultBg : "transparent",
          ...MOTION_FEEDBACK,
        }}
        hoverStyle={{ backgroundColor: fan() ? T.defaultHover : "rgba(0,0,0,0.06)" }}
        activeStyle={{ backgroundColor: fan() ? T.defaultHover : "rgba(0,0,0,0.1)", transform: [{ scale: 0.92 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <Icons
          name="sticker"
          size={fan() ? 16 : size() < 20 ? 11 : 13}
          weight={2}
          color={open() ? "#0485f7" : fan() ? T.foreground : "rgba(0,0,0,0.45)"}
        />
      </Button>
      <KitPopover
        open={() => open()}
        anchor={() => anchor()}
        width={stickerPickerWidth()}
        placement="top"
        align={props.align}
        offset={8}
        onClose={() => setOpenState(false)}
      >
        <StickerPicker
          onPick={(emoji, node) => {
            // 先量后关：浮层一关节点就没了，页面坐标要在卸载前拿到。
            void (node?.measure() ?? Promise.resolve(null)).then((m) => {
              props.onStick(emoji, m
                ? {
                    e: emoji,
                    x: m.pagePosition.x + m.bounds.size.width / 2,
                    y: m.pagePosition.y + m.bounds.size.height / 2,
                    at: Date.now(),
                  }
                : undefined)
              setOpenState(false)
            })
          }}
        />
      </KitPopover>
    </View>
  )
}

// nativeui.tsx —— 顶栏按钮的**平台原生**版本（P0.14）。
//
// 顶栏按钮是平台控件：macOS 26 用系统液态玻璃按钮（`NSButton` +
// `NSBezelStyleGlass`，《Adopting Liquid Glass》给按钮的官方路线，
// 见 glass.rs），iOS 26 用 `UIGlassEffect` / `glassButtonConfiguration`。
// 设计稿的 `GlassButton` 是 CSS 复刻（半透明渐变 + 内阴影），在 macOS 上
// 只是「像」玻璃：不跟随「降低透明度」等辅助设置。
//
// 所以顶栏这一类按平台分流：
// - 宿主注册了 `PallyGlassButton`（macOS 26+）→ 原生玻璃按钮；
// - 其它平台 / 老系统 / Web / 未注册组件的宿主 → 设计稿的 `GlassButton`。
//
// **为什么要有 `GlassCapability` 探针**：宿主没注册组件时，nsh 把元素
// 画成空视图（见 `bridge.tsx` 的同款说明）。若模块按版本号直接猜，`nsh run`
// 的开发宿主里就会得到一排看不见的按钮。探针只在宿主真能画时发 `ready`，
// 模块据此切换——与 `PallyBridgeView` 是同一套「隐形宿主组件」惯例。
//
// 写法遵循 COMPAT C-28：不解构 props，动态值一律 `props.x`（或包成
// accessor）；条件用 `<If when={…}>`，且 `when` 里直接读信号。

import { View, signal } from "nsh"
import type { JSX } from "nsh"
import { nativeComponent } from "nsh/native"
import type { IconName } from "./components/Icon"
import { Icon } from "./components/Icon"
import { GlassButton } from "./components/ui"

/** 宿主是否已注册原生玻璃按钮（收到 `ready` 即为真）。 */
export const nativeGlass = signal(false)

const GlassCapability = nativeComponent<object, { ready: null }>(
  "PallyGlassCapability",
  { props: [], events: ["ready"] },
)

const NativeGlassButton = nativeComponent<
  {
    symbol: string
    text: string
    label: string
    /** `null`：瞬时按钮；布尔：可切换按钮的当前状态。 */
    on: boolean | null
  },
  { press: null }
>("PallyGlassButton", {
  props: ["symbol", "text", "label", "on"],
  events: ["press"],
})

const NativeSwitch = nativeComponent<
  { on: boolean; label: string },
  { change: boolean }
>("PallyNativeSwitch", {
  props: ["on", "label"],
  events: ["change"],
})

/** prominent 玻璃按钮（强调色 tint，composer 的发送键；macOS 26+ / iOS 26+）。
 *  两端语义一致：桌面 = `NSGlassEffectView` + 系统强调色 tint，iOS =
 *  `UIButton.Configuration.prominentGlass`。 */
const NativeProminentGlassButton = nativeComponent<
  {
    symbol: string
    label: string
    disabled: boolean
  },
  { press: null }
>("PallyProminentGlassButton", {
  props: ["symbol", "label", "disabled"],
  events: ["press"],
})

/** 挂在根部的隐形探针：宿主注册了原生玻璃按钮才会发 `ready`。 */
export function GlassCapabilityView() {
  return GlassCapability({
    onReady: () => nativeGlass.set(true),
    style: { position: "absolute", width: 0, height: 0, opacity: 0 },
  })
}

/**
 * 设计稿图标名 → SF Symbols 名。只收**顶栏**用到的几个；没收录的图标
 * 自动退回 `GlassButton`（宁可保持设计稿，也不画错符号）。
 */
const SF_SYMBOL: Partial<Record<IconName, string>> = {
  home: "house",
  plus: "plus",
  chevronLeft: "chevron.backward",
  sliders: "slider.horizontal.3",
  monitor: "desktopcomputer",
  check: "checkmark",
}

export interface BarButtonProps {
  icon: IconName
  label: string
  text?: string
  size?: number
  /** 可切换按钮的当前状态（顶栏的「当前页」指示）；不传 = 瞬时按钮。 */
  on?: boolean
  pressed?: boolean
  dark?: boolean
  /** 工作指示灯（Chat 的「View computer」）。 */
  badge?: boolean
  onClick?: () => void
  /** 退回 `GlassButton` 时用的图标（设计稿的自绘 SVG）。 */
  children?: JSX.Element
}

/**
 * 顶栏按钮：能画原生玻璃就用原生的，否则用设计稿的 `GlassButton`。
 *
 * **两条路径几何一致**（设计稿优先）：icon-only 的按钮两条路径都是
 * `size`×`size` 的**正圆**，带 `text` 的两条都是胶囊（设计稿的
 * `text && minWidth`）。原生侧（glass.rs）按显示高度的一半取圆角，
 * 同一个公式两档尺寸（36 / 40）都成立。
 *
 * 原生侧只负责材质（系统液态玻璃）与按下反馈，**做什么仍由 `onClick`
 * 决定**（壳里零业务判定）。
 *
 * `dark`（深色主操作）没有原生对应物：原生玻璃是系统浅色材质，不做
 * 「黑胶囊」。这类按钮一律留在 `GlassButton`。
 */
export function BarButton(props: BarButtonProps) {
  const symbol = () => SF_SYMBOL[props.icon]
  const fallback = (
    <GlassButton
      label={props.label}
      text={props.text}
      onClick={props.onClick}
      size={props.size ?? 40}
      // 设计稿用 `pressed` 表达「当前页」；原生侧用可切换按钮的 `on`。
      pressed={props.pressed ?? props.on}
      dark={props.dark}
      badge={props.badge}
    >
      {props.children ?? (
        <Icon
          name={props.icon}
          size={props.text ? 18 : 19}
          color={props.dark ? "#fff" : "#141414"}
        />
      )}
    </GlassButton>
  )
  return (
    <View style={{ position: "relative" }}>
      <If when={!!symbol() && !props.dark && nativeGlass()} else={fallback}>
        <NativeGlassButton
          symbol={symbol() ?? ""}
          text={props.text ?? ""}
          label={props.label}
          on={props.on === undefined ? null : props.on}
          onPress={props.onClick}
          style={props.text ? undefined : { width: props.size ?? 40, height: props.size ?? 40 }}
        />
      </If>
      {/* 工作指示：原生按钮自带不了，叠在右上角（与 GlassButton 的 badge 同位）。
          用 `<If>` 而不是 `&&`：后者在组件体里只求值一次（C-28）。 */}
      <If when={!!props.badge}>
        <View
          style={{
            position: "absolute",
            right: 2,
            top: 2,
            width: 10,
            height: 10,
            borderRadius: 999,
            backgroundColor: "#22A355",
            borderWidth: 2,
            borderColor: "#fff",
          }}
        />
      </If>
    </View>
  )
}

/**
 * 发送键（composer 右侧的圆形动作钮）：苹果平台用 **prominent 玻璃**
 * （强调色 tint——iOS 26 `UIButton.Configuration.prominentGlass`；macOS 26
 * AppKit 没有 prominent 档，用 `NSGlassEffectView` + `controlAccentColor`
 * 自组，见 glass.rs），其它平台仍是设计稿的自绘黑胶囊。
 *
 * 三态由调用方给：`rec`（录音中，方块）/ `canSend`（上箭头）/ 其余
 * （麦克风）；图标分别对应 SF Symbols `stop.fill` / `arrow.up` /
 * `mic.fill`。禁用（无内容且未录音）时原生按钮压暗。
 */
export function SendButton(props: {
  rec: boolean
  canSend: boolean
  /** 无障碍标签（三态各给一个：停止录音 / 发送 / 语音输入）。 */
  label: string
  onClick: () => void
}) {
  const symbol = () => (props.rec ? "stop.fill" : props.canSend ? "arrow.up" : "mic.fill")
  const fallback = (
    <View
      onPress={props.onClick}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      style={{
        width: 40,
        height: 40,
        flexShrink: 0,
        borderRadius: 999,
        backgroundColor: "#141414",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <If when={props.rec}>
        <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#fff" }} />
      </If>
      <If when={!props.rec && props.canSend}>
        <Icon name="arrowUp" size={19} strokeWidth={2.2} color="#fff" />
      </If>
      <If when={!props.rec && !props.canSend}>
        <Icon name="mic" size={18} color="#fff" />
      </If>
    </View>
  )
  return (
    <If when={nativeGlass()} else={fallback}>
      <NativeProminentGlassButton
        symbol={symbol()}
        label={props.label}
        disabled={!props.rec && !props.canSend}
        onPress={props.onClick}
        style={{ width: 40, height: 40 }}
      />
    </If>
  )
}

/**
 * 设置页的开关：macOS 上是系统控件 `NSSwitch`（浅绿填充、惯性动画、
 * VoiceOver 的 AXSwitch 语义都是系统的），其它平台退回设计稿的自绘开关。
 *
 * 受控组件：`onChange` 把新状态交给模块的 signal，模块再把值传回来。
 * 宿主侧对外部 setState 做了「与当前状态相同就不动」的抑制，
 * 用户拖动到一半时不会被外部回写打断。
 */
export function BarSwitch(props: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <If
      when={nativeGlass() /* 同一个探针：宿主在线即注册过原生控件 */}
      else={
        <View
          onPress={() => props.onChange(!props.checked)}
          accessibilityRole="switch"
          accessibilityState={{ checked: props.checked }}
          accessibilityLabel={props.label}
          style={{
            position: "relative",
            height: 28,
            width: 46,
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: props.checked ? "#22A355" : "rgba(0,0,0,0.15)",
          }}
        >
          <View
            style={{
              position: "absolute",
              top: 3,
              left: props.checked ? 21 : 3,
              width: 22,
              height: 22,
              borderRadius: 999,
              backgroundColor: "#fff",
              boxShadow: "0 2px 4px rgba(0,0,0,.18)",
              transitionProperty: "left",
              transitionDuration: "200ms",
            }}
          />
        </View>
      }
    >
      <NativeSwitch
        on={props.checked}
        label={props.label}
        onChange={props.onChange}
        style={{ width: 40, height: 26 }}
      />
    </If>
  )
}

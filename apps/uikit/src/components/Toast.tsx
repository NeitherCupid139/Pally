// Toast —— HeroUI 的 toast（toast.css）+ 一套最小的 toast 生命周期。
//
// 视觉（toast.css）：`.toast` 是 `rounded-3xl bg-overlay p-4 shadow-overlay`，
// 左侧状态图标、右上角关闭按钮，标题 14/600、描述 13/muted。
//
// 行为：`nsh/base` 在 0.2.0 里**还没有** Toast / ToastStack / ToastManager
//（nsh.dev 文档对应的是上游 main），所以这里用 `<Overlay>` + 每条的入场 signal
// 自己实现：push → 淡入上移 → 4 秒后淡出缩小 → 移除。
// 差异记入 COMPAT C-T1：没有"多条叠放"与滑动手势，只保留最基本的一列。

import { Overlay, signal, Text, View, effect } from "nsh"
import { token } from "nsh"
import { safeArea } from "nsh/base"
import { Icon, type IconName } from "./Icon"
import { ease, radius, shadow } from "../theme"

const tc = (n: string) => token(n as never)

export type ToastColor = "default" | "accent" | "success" | "warning" | "danger"

export type ToastValue = {
  title: string
  description?: string
  color?: ToastColor
}

type Item = ToastValue & { id: number }

const COLOR_ICON: Record<ToastColor, IconName> = {
  default: "info",
  accent: "info",
  success: "check-circle",
  warning: "alert",
  danger: "alert-circle",
}

const COLOR_FG: Record<ToastColor, string> = {
  default: "foreground",
  accent: "accent",
  success: "success",
  warning: "warning",
  danger: "danger",
}

const items = signal<Item[]>([])
let seq = 0

/** 弹一条 toast（任意组件都能调用，最多同时留 3 条）。 */
export function toast(value: ToastValue) {
  seq += 1
  const id = seq
  items.update((list) => [...list.slice(-2), { ...value, id }])
  setTimeout(() => dismiss(id), 4000)
}

function dismiss(id: number) {
  items.update((list) => list.filter((t) => t.id !== id))
}

/** 挂在根部一次：toast 从底部中间浮上来。 */
export function Toaster() {
  return (
    <Overlay
      style={{
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        paddingHorizontal: 16,
        paddingBottom: safeArea().bottom + 16,
        gap: 8,
      }}
    >
      <Each of={items()} key={(t: Item) => t.id}>
        {(t) => <ToastRow value={t()} />}
      </Each>
    </Overlay>
  )
}

/** 一条 toast：入场用一个 effect 把 `shown` 翻到 true，样式随之过渡。 */
function ToastRow(props: { value: Item }) {
  const shown = signal(false)
  effect(() => {
    const id = requestAnimationFrame(() => shown.set(true))
    return () => cancelAnimationFrame(id)
  })
  return (
    <View
      role="alert"
      accessibilityLabel={props.value.title}
      style={{
        width: 340,
        maxWidth: "100%",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        padding: 14,
        borderRadius: radius["3xl"],
        backgroundColor: tc("overlay"),
        boxShadow: shadow().overlay,
        opacity: shown() ? 1 : 0,
        transform: [{ translateY: shown() ? 0 : 12 }, { scale: shown() ? 1 : 0.96 }],
        transitionProperty: "opacity, transform",
        transitionDuration: 220,
        transitionTimingFunction: ease["out-fluid"],
      }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon
          name={COLOR_ICON[props.value.color ?? "default"]}
          size={16}
          color={tc(COLOR_FG[props.value.color ?? "default"] as never)}
        />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tc("overlay-foreground") }}>
          {props.value.title}
        </Text>
        <If when={!!props.value.description}>
          <Text style={{ fontSize: 13, lineHeight: 18, color: tc("muted") }}>
            {props.value.description ?? ""}
          </Text>
        </If>
      </View>
      <View
        onPress={() => dismiss(props.value.id)}
        role="button"
        accessibilityLabel="关闭"
        style={{ padding: 2, marginTop: 1 }}
      >
        <Icon name="x" size={14} color={tc("muted")} />
      </View>
    </View>
  )
}

/** 静态的一条 toast 外观（示例页里展示"长什么样"，不带生命周期）。 */
export function ToastPreview(props: { title: string; description?: string; color?: ToastColor }) {
  const color = () => props.color ?? "default"
  return (
    <View
      style={{
        width: 340,
        maxWidth: "100%",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        padding: 14,
        borderRadius: radius["3xl"],
        backgroundColor: tc("overlay"),
        boxShadow: shadow().overlay,
      }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name={COLOR_ICON[color()]} size={16} color={tc(COLOR_FG[color()] as never)} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: tc("overlay-foreground") }}>
          {props.title}
        </Text>
        <If when={!!props.description}>
          <Text style={{ fontSize: 13, lineHeight: 18, color: tc("muted") }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
      <Icon name="x" size={14} color={tc("muted")} />
    </View>
  )
}

// 视口模拟：在桌面宿主里显式渲染"移动端 / 平板 / 网页 / 桌面端"四种宽度的画框，
// 让同一份组件在不同宽度下真实重排（不是缩放截图）。
//
// 为什么不用 Tailwind 的 `md:` 类做这件事：`md:` 只看真实窗口宽度，改不了。
// 所以演示区里所有响应式判断都读 `useFrame()` 的宽度，框架由本文件的
// `<Frame>` 通过 context 注入；真机上把 `width` 设成 `null` 就是跟随窗口。
//
// 与 HeroUI 的差异（COMPAT C-V1）：HeroUI 文档站用浏览器断点；这里用可切换的
// 画框宽度模拟，宿主窗口再窄也不会把桌面布局挤坏。

import { context, signal, Text, View, type JSX } from "nsh"
import { colorScheme, setColorScheme, windowSize } from "nsh/device"
import { radius } from "./theme"
import { token } from "nsh"

/** 预设视口：名字 → 宽度（pt）。 */
export const FRAMES = {
  fit: null,
  mobile: 390,
  tablet: 768,
  web: 1280,
  desktop: 1512,
} as const

export type FrameName = keyof typeof FRAMES

export const FRAME_LABELS: Record<FrameName, string> = {
  fit: "自适应",
  mobile: "移动端",
  tablet: "平板",
  web: "网页端",
  desktop: "桌面端",
}

/** 画框宽度（`null` = 跟随宿主窗口）。 */
const frameName = signal<FrameName>("fit")

/**
 * 框架内容的可用宽度。
 *
 * 选了视口就**按所选宽度排版**（不裁剪到窗口宽）——这正是"看桌面端效果"的意思；
 * 画框比窗口宽时由 `<Stage>` 横向滚动，内容自身的断点仍然按所选宽度算。
 * `fit` 跟随真实窗口。
 */
export const frameWidth = () => {
  const name = frameName()
  const w = FRAMES[name]
  return w == null ? windowSize().width : w
}

/** 宿主窗口的宽度（外壳布局用它，跟视口选择无关）。 */
export const hostWidth = () => windowSize().width

/** 是否按"桌面布局"渲染（≥ md 断点 768）。 */
export const isWideFrame = () => frameWidth() >= 768

/** 是否按"手机布局"渲染（< sm 断点 640）。 */
export const isNarrowFrame = () => frameWidth() < 640

export const currentFrame = () => frameName()
export const setFrame = (name: FrameName) => frameName.set(name)

/** 演示区共用的尺子（组件示例里读它做响应式）。 */
export const useFrame = () => ({ width: frameWidth(), wide: isWideFrame(), narrow: isNarrowFrame() })

/** 明暗外观（跟随系统之外还能手动切，方便同屏对比）。 */
const forced = signal<"light" | "dark" | "system">("system")

export const currentScheme = () => forced()
export const colorMode = () => colorScheme()
export const setColorMode = (mode: "light" | "dark" | "system") => {
  forced.set(mode)
  setColorScheme(mode)
}

/**
 * 画框：固定宽度 + 手机/桌面外观（圆角、描边、阴影），内容在内部滚动。
 *
 * `width` 为 `null` 时铺满宿主窗口的可用空间（"自适应"）。
 */
export function Frame(props: {
  width: number | null
  /** 画框高度；不给就铺满父容器。 */
  height?: number
  children?: JSX.Element
}) {
  const isPhone = () => props.width != null && props.width < 640
  return (
    <View
      style={{
        width: props.width == null ? "100%" : props.width,
        height: props.height,
        flexGrow: props.height == null ? 1 : 0,
        flexShrink: 0,
        overflow: "hidden",
        borderRadius: props.width == null ? 0 : isPhone() ? 40 : 20,
        borderWidth: props.width == null ? 0 : 1,
        borderColor: token("border"),
        backgroundColor: token("background"),
        boxShadow:
          props.width == null
            ? undefined
            : "0 12px 40px -12px rgba(0,0,0,0.28), 0 2px 8px rgba(0,0,0,0.08)",
      }}
    >
      {props.children}
    </View>
  )
}

/** 演示区顶部的"画框说明"小标签（HeroUI 文档站没有，属于本 kit 的调试辅助）。 */
export function FrameNote(props: { children: JSX.Element | string }) {
  return (
    <View
      style={{
        alignSelf: "center",
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radius["3xl"],
        backgroundColor: token("default"),
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: "500", color: token("muted") }}>
        {props.children}
      </Text>
    </View>
  )
}

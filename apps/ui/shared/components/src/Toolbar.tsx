// Layer 3 · Toolbar / Titlebar —— 统一工具栏的展示面。
//
// macOS 上顶栏是「隐藏系统标题栏 + 保留红绿灯」，所以工具栏要给红绿灯留白
// （默认 78pt，与桌面壳 52pt 标题栏的目标一致）。真玻璃由 GlassSurface 提供；
// 系统级 `NSToolbar` 仍由宿主壳持有，这里不重复实现窗口 chrome。

import { Text, View, type JSX } from "nsgo"
import { isAvailable as desktopShell } from "nsgo/desktop"
import { GlassSurface } from "./GlassSurface"
import { colors, font, layout, space } from "./tokens"

export interface ToolbarProps {
  title?: string
  /** 左侧留白；默认桌面端给红绿灯让位，移动端为 16。 */
  inset?: number
  height?: number
  trailing?: JSX.Element
  children?: JSX.Element | JSX.Element[]
}

export function Toolbar(props: ToolbarProps) {
  const height = () => props.height ?? layout.toolbarHeight
  const inset = () => props.inset ?? (desktopShell ? layout.trafficLightInset : space.x4)

  return (
    <View style={{ position: "relative", height: height() }}>
      <GlassSurface radius={0} />
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          gap: space.x2,
          paddingLeft: inset(),
          paddingRight: space.x4,
        }}
      >
        <If when={!!props.title}>
          <Text style={{ fontSize: font.headline, fontWeight: "600", color: colors.label }}>
            {props.title}
          </Text>
        </If>
        <View style={{ flex: 1 }} />
        {props.children}
        {props.trailing}
      </View>
    </View>
  )
}

/** 工具栏里把后面的项推到右侧。 */
export function ToolbarSpacer() {
  return <View style={{ flex: 1 }} />
}

/** 单独使用时的红绿灯占位。 */
export function TrafficLightInset() {
  return <View style={{ width: desktopShell ? layout.trafficLightInset : 0 }} />
}

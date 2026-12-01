// Layer 3 · GlassSidebar —— 侧栏。
// 原生优先：宿主注册了 `PallySidebar`（macOS `NSVisualEffectView` 的 `.sidebar` 材质）；
// 其它端用半透明填充 + 分隔线近似。

import { View, type JSX } from "nsgo"
import { NativeSidebar, hasNative } from "./native"
import { colors, layout, space } from "./tokens"

export interface GlassSidebarProps {
  width?: number
  style?: import("nsgo").ViewStyle
  children: JSX.Element | JSX.Element[]
}

export function GlassSidebar(props: GlassSidebarProps) {
  const width = () => props.width ?? layout.sidebarWidth

  const fallback = (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        bottom: 0,
        width: width(),
        backgroundColor: "rgba(118,118,128,0.10)",
        borderRightWidth: 1,
        borderRightColor: colors.separator,
      }}
    />
  )

  return (
    <View style={{ position: "relative", width: width(), ...props.style }}>
      <If when={hasNative("PallySidebar")} else={fallback}>
        <NativeSidebar
          width={width()}
          style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: width() }}
        />
      </If>
      <View style={{ flex: 1, paddingVertical: space.x3, gap: space.x1 }}>{props.children}</View>
    </View>
  )
}

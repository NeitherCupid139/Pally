// Layer 3 · GlassSwitch —— 设置页的开关。
// 原生优先：宿主注册了 `PallyNativeSwitch`（macOS `NSSwitch`）就用系统控件；
// 其它端用 `nsh/base` 的 `Switch` 加自绘轨道/滑块（行为仍由 base 给）。
//
// 注意：`PallyNativeSwitch` 目前**只由 macOS 外壳注册，且不在
// `PallyComponentsCapability` 的名单里**（见 `catalog.ts` 的 hostComponents）。
// 所以不能用 `hasNative("PallyNativeSwitch")` 探测，只能按平台判断。

import { View } from "nsh"
import { Switch } from "nsh/base"
import { nativeComponent } from "nsh/native"
import { platform } from "nsh/device"
import { colors } from "./tokens"

const NativeSwitch = nativeComponent<
  { on: boolean; label: string },
  { change: boolean }
>("PallyNativeSwitch", {
  props: ["on", "label"],
  events: ["change"],
})

export interface GlassSwitchProps {
  on: boolean
  onChange: (v: boolean) => void
  label: string
  /** 原生侧的建议宽度（NSSwitch 自己决定高度）。 */
  width?: number
}

export function GlassSwitch(props: GlassSwitchProps) {
  const fallback = (
    <Switch
      checked={props.on}
      onChange={props.onChange}
      style={{
        width: 46,
        height: 28,
        borderRadius: 999,
        padding: 3,
        justifyContent: props.on ? "flex-end" : "flex-start",
        backgroundColor: props.on ? "#22A355" : "rgba(0,0,0,0.18)",
      }}
      thumbStyle={{
        width: 22,
        height: 22,
        borderRadius: 999,
        backgroundColor: "#FFFFFF",
        boxShadow: "0 1px 2px rgba(0,0,0,0.28)",
      }}
    />
  )

  return (
    <If when={platform.os === "macos"} else={fallback}>
      <NativeSwitch
        on={props.on}
        label={props.label}
        onChange={props.onChange}
        style={{ width: props.width ?? 40, height: 26 }}
      />
    </If>
  )
}

// Layer 3 · GlassMenu —— 玻璃菜单。
// 行为（触发、外部关闭、Escape、触屏变 sheet）都在 `nsh/base` Menu（层 2）。

import { Text, type JSX } from "nsgo"
import { Menu, MenuItem, type OpenChangeReason } from "nsgo/base"
import { glassStyle } from "./glass"
import { colors, font, radii, space } from "./tokens"

export interface GlassMenuItem {
  label: string
  onSelect?: () => void
  disabled?: boolean
}

export interface GlassMenuProps {
  trigger: JSX.Element
  items: GlassMenuItem[]
  open?: boolean | null
  onOpenChange?: (open: boolean, reason: OpenChangeReason) => void
  style?: import("nsgo").ViewStyle
}

export function GlassMenu(props: GlassMenuProps) {
  return (
    <Menu
      open={props.open as any}
      trigger={props.trigger}
      onOpenChange={props.onOpenChange as any}
      popupStyle={{ ...glassStyle("regular", radii.lg), padding: space.x1, ...props.style }}
    >
      {props.items.map((item) => (
        <MenuItem
          disabled={item.disabled}
          onSelect={item.onSelect}
          style={{
            paddingHorizontal: space.x3,
            paddingVertical: space.x2,
            borderRadius: radii.sm,
          }}
        >
          <Text style={{ fontSize: font.callout, color: colors.label }}>{item.label}</Text>
        </MenuItem>
      ))}
    </Menu>
  )
}

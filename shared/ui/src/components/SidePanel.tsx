// SidePanel —— 右侧停靠工作面板（本机 / 资源）。时间线只在对话页顶部的助理弹层里。

export type SidePanelTab = "computer" | "resources"

export const SIDE_PANEL_TABS: { id: SidePanelTab; label: string }[] = [
  { id: "computer", label: "本机" },
  { id: "resources", label: "资源" },
]

import { View, signal, type JSX } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import type { Bot } from "../data"
import { CLI_BOT } from "./Tasks"
import { PANEL } from "./timeline/model"
import { ComputerTab, ResourcesTab } from "./timeline/tabs"

/* ------------------------------------------------------------------ 面板 */

/** 右侧工作面板。`visible` / `full` 均为访问器（C-28）。
 *
 *  `full` = 展开态：**仍是主行里的一列**（`flex: 1`），把 Home / Chat 挤出去、
 *  占满主内容区，而不是浮在当前内容上的遮罩层。 */
export default function SidePanel(props: {
  visible: () => boolean
  /** 展开：占满整个主内容区（App 负责同帧隐藏 Home / Chat）。 */
  full: () => boolean
  onFull: (v: boolean) => void
  onClose: () => void
  /** 桌面 = 停靠列 / 展开占满主内容区；移动 = 占满整行（整页）。 */
  desktop: boolean | (() => boolean)
  /** 侧栏多标签选中页：本机 / 资源。 */
  tab?: () => SidePanelTab
  onTabChange?: (t: SidePanelTab) => void
  /** 当前 Bot 身份（本机运行时页的身份行）。 */
  bot?: () => Bot | null
}) {
  const internalTab = signal<SidePanelTab>("computer")
  const curTab = () => (props.tab ? props.tab() : internalTab())
  const setTab = (t: SidePanelTab) => {
    if (props.onTabChange) props.onTabChange(t)
    internalTab.set(t)
  }
  const isDesk = () => (typeof props.desktop === "function" ? (props.desktop as () => boolean)() : !!props.desktop)
  const currentBot = () => (props.bot ? props.bot() : null) ?? CLI_BOT

  return (
    <If when={props.visible()}>
      <View
        style={{
          // 展开 = flex 1 占满主内容区；停靠 = 桌面 396 / 移动整行。
          flexShrink: 0,
          width: props.full() ? "100%" : isDesk() ? 396 : "100%",
          maxWidth: props.full() ? undefined : isDesk() ? undefined : "100%",
          flex: props.full() ? 1 : isDesk() ? 0 : 1,
          minWidth: props.full() ? 0 : isDesk() ? 396 : undefined,
          flexDirection: "column",
          backgroundColor: PANEL,
          borderLeftWidth: isDesk() ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
        }}
      >
        {/* 头：2 个 Tab 切换 + 全屏/收起 + 关闭 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: props.full() ? 20 : 12,
            paddingTop: 12,
            paddingBottom: props.full() ? 12 : 10,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
            gap: 8,
          }}
        >
          <Tabs
            size="sm"
            tabs={SIDE_PANEL_TABS.map((t) => t.label)}
            active={() => {
              const idx = SIDE_PANEL_TABS.findIndex((t) => t.id === curTab())
              return idx >= 0 ? idx : 0
            }}
            onChange={(index) => {
              const target = SIDE_PANEL_TABS[index]
              if (target) setTab(target.id)
            }}
            width={props.full() ? 260 : 200}
          />

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {/* 展开态给「收起」；停靠态桌面给「全屏」；移动端停靠本来就是整页，不给。
                两枚均用 Tertiary 效果（variant 2，微灰底 + 前景色）。 */}
            {props.full() ? (
              <StyledButton
                label="收起全屏"
                icon="minimize-2"
                iconOnly
                variant={2}
                size="sm"
                onPress={() => props.onFull(false)}
              />
            ) : isDesk() ? (
              <StyledButton
                label="全屏"
                icon="maximize-2"
                iconOnly
                variant={2}
                size="sm"
                onPress={() => props.onFull(true)}
              />
            ) : null}
            <StyledButton label="关闭" icon="x" iconOnly variant={2} size="sm" onPress={props.onClose} />
          </View>
        </View>

        <If when={curTab() === "computer"}>
          <ComputerTab bot={currentBot} />
        </If>

        <If when={curTab() === "resources"}>
          <ResourcesTab full={() => props.full()} />
        </If>
      </View>
    </If>
  )
}

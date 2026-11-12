// SidePanel —— 右侧停靠工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）。
//
// 2026-11-12 人工指示：去掉「本机 / 资源」标签页，两页内容合成一条工作台；
// 面板底部放四枚图标，点进去像导航栈一样换页（返回头回工作台）。

import { Text, View, signal } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { Icons, type IconsName } from "../../../components/src/Icons"
import type { AppId, Bot } from "../data"
import type { LiveTask } from "../bridge"
import {
  PANEL,
  Overview,
  TasksPage,
  MemoryPage,
  AppsPage,
  CommsPage,
} from "./SidePanelTabs"
import TaskDetailPage from "./TaskDetailPage"

export type SidePanelPage = "tasks" | "memory" | "apps" | "comms"

const PAGES: { id: SidePanelPage; label: string; icon: IconsName }[] = [
  { id: "tasks", label: "任务", icon: "list-checks" },
  { id: "memory", label: "记忆", icon: "book" },
  { id: "apps", label: "应用", icon: "plug" },
  { id: "comms", label: "通讯", icon: "message-circle" },
]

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
  /** 当前助理（工作台的屏幕与当前任务作用对象）。 */
  bot?: () => Bot | undefined
  /** 与设置 → 连接器同一份真源。 */
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
}) {
  const isDesk = () => (typeof props.desktop === "function" ? (props.desktop as () => boolean)() : !!props.desktop)
  /** null = 工作台；其余 = 栈里推入的一页。 */
  const page = signal<SidePanelPage | null>(null)
  /** 任务详情：在任意页上再推一层（铺满内容区，自带返回头）。 */
  const detail = signal<LiveTask | null>(null)
  const pageMeta = () => PAGES.find((p) => p.id === page())
  const title = () => (page() === null ? "工作台" : pageMeta()?.label ?? "工作台")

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
        {/* 头：返回（子页）+ 标题 + 全屏/收起 + 关闭（条底不画分隔线）。 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: props.full() ? 20 : 12,
            paddingTop: 12,
            paddingBottom: props.full() ? 12 : 10,
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <If when={page() !== null}>
              <StyledButton
                label="返回"
                icon="chevron-left"
                iconOnly
                variant={2}
                size="sm"
                onPress={() => {
                  detail.set(null)
                  page.set(null)
                }}
              />
            </If>
            <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
              {pageMeta() && <Icons name={pageMeta()!.icon} size={15} color="rgba(0,0,0,0.5)" />}
              <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600", color: "#111" }}>
                {title()}
              </Text>
            </View>
          </View>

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

        {/* 页面栈：一次只挂一页（离开即卸载，页面内的临时状态随之清掉）。 */}
        <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
          <If when={page() === null}>
            <Overview
              bot={props.bot}
              onOpenTask={(t) => detail.set(t)}
              full={() => props.full()}
            />
          </If>
          <If when={page() === "tasks"}>
            <TasksPage onOpen={(t) => detail.set(t)} />
          </If>
          <If when={page() === "memory"}>
            <MemoryPage />
          </If>
          <If when={page() === "apps"}>
            <AppsPage connections={props.connections} setConnection={props.setConnection} />
          </If>
          <If when={page() === "comms"}>
            <CommsPage />
          </If>

          {/* 任务详情：铺满内容区的一层页面（返回回到来源页）。 */}
          <TaskDetailPage target={() => detail()} onClose={() => detail.set(null)} />
        </View>

        {/* 底部四枚图标：任务 / 记忆 / 应用 / 通讯。 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "stretch",
            gap: 4,
            paddingHorizontal: props.full() ? 14 : 6,
            paddingTop: 6,
            paddingBottom: 8,
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.06)",
            backgroundColor: PANEL,
          }}
        >
          {PAGES.map((item) => (
            <View
              onPress={() => {
                detail.set(null)
                page.set(item.id)
              }}
              role="button"
              accessibilityLabel={item.label}
              style={{
                flex: 1,
                minWidth: 0,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                paddingVertical: 6,
                borderRadius: 10,
                backgroundColor: page() === item.id ? "rgba(0,0,0,0.05)" : "transparent",
              }}
            >
              <Icons
                name={item.icon}
                size={19}
                color={page() === item.id ? "#111" : "rgba(0,0,0,0.45)"}
              />
              <Text
                style={{
                  numberOfLines: 1,
                  fontSize: 10.5,
                  fontWeight: page() === item.id ? "600" : "500",
                  color: page() === item.id ? "#111" : "rgba(0,0,0,0.5)",
                }}
              >
                {item.label}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </If>
  )
}

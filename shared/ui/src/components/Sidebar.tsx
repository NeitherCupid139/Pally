// Sidebar —— Bot 列表：顶行（搜索 / New）/ 置顶网格 / 列表行 / 更多菜单 / 用户行。
//
// 平台差异（编号见 COMPAT.md）：
// - 更多菜单：桌面端**悬停行才出现 ⋯ 钮**（`onHoverIn` / `onHoverOut` + 信号 +
//   `<If>`），点它开菜单；触屏走 `onLongPress`（NSH 无右键 API）。菜单本身是
//   组件画廊的 `KitPopover` + `MenuBody`（锚在行上、根 surface 顶层，点外部 /
//   ESC 收起），删除的二次确认是画廊 `AlertDialog`（C-10 / C-11）。
// - 搜索统一由顶栏搜索按钮（或 ⌘K）呼出命令面板；侧栏内的内嵌搜索框已按指示移除。
// - 顶行是窗口拖拽区，不画自制红黄绿灯（C-23 / C-24）。

import { PanResponder, Text, View, computed, effect, signal, type Align, type YNode } from "nsh"
import { Button } from "nsh/base"
import { KitPopover, StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import { AlertDialog } from "../../../../apps/gallery/src/kit-overlays"
import { MenuBody, type MenuEntry } from "../../../../apps/gallery/src/kit-navigation"
import type { Bot, Message } from "../data"
import { initialsOf, MAX_PINS } from "../data"
import { useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"
import { sidebarBg, type SidebarBgId } from "../theme"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"

/** 列表行的一行摘要（按消息类型逐分支）。 */
export function preview(m?: Message): string {
  if (!m) return ""
  switch (m.kind) {
    case "user":
      return `你：${m.text || m.attachment || ""}`
    case "bot":
    case "system":
      return m.text
    case "computer":
      return m.status === "control" ? "等你去登录" : m.task
    case "progress":
      return m.title
    case "approval":
      return m.status === "pending" ? `等你确认：${m.title}` : m.title
    case "permission":
      return m.status === "pending" ? "在申请应用访问权限" : "应用已连接"
    case "report":
      return m.title
    case "hotels":
      return m.status === "choosing"
        ? `等你挑：${m.city} 的 ${m.options.length} 家酒店`
        : `已预订 ${m.options.find((o) => o.id === m.picked)?.name ?? "酒店"}`
    case "ride":
      return m.status === "choosing" ? "等你确认：机场接机" : `行程已预约 · ${m.when}`
    case "pr":
      return m.status === "open" ? `等你确认：合并 PR #${m.number}` : `已合并 #${m.number} ${m.title}`
    case "deploy":
      return m.live ? `${m.worker} 已在 Cloudflare 上线` : `正在部署 ${m.worker}…`
  }
}

/** 打字中的三点气泡。 */
function Bubble(props: { bot: Bot; bubble: string }) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 6,
        zIndex: 1,
        alignItems: "center",
      }}
    >
      <View
        style={{
          borderRadius: 12,
          backgroundColor: "#fff",
          paddingHorizontal: 8,
          paddingVertical: 5,
          boxShadow:
            "0 3px 10px -3px rgba(0,0,0,.2), 0 0 0 0.5px rgba(0,0,0,.08)",
        }}
      >
        {props.bubble === "typing" ? (
          <View style={{ height: 15, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 4 }}>
            {[0, 1, 2].map((i) => (
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.4)",
                  animationName: "bounce",
                  animationDuration: "1.1s",
                  animationIterationCount: "infinite",
                  animationDelay: `${i * 150}ms`,
                }}
              />
            ))}
          </View>
        ) : (
          <Text
            numberOfLines={2}
            style={{
              maxWidth: 120,
              fontSize: 11.5,
              lineHeight: 15,
              color:
                props.bot.status === "needs-you" && !props.bot.unread
                  ? "#B4520F"
                  : "rgba(0,0,0,0.7)",
            }}
          >
            {props.bubble}
          </Text>
        )}
      </View>
    </View>
  )
}

export default function Sidebar(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bots: () => Bot[]
  activeId: () => string
  typing: () => Record<string, boolean>
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  onSearch?: () => void
  onSelect: (id: string) => void
  onNew: () => void
  onSettings: () => void
  onTogglePin: (id: string) => void
  onToggleUnread: (id: string) => void
  onDelete: (id: string) => void
  userName: () => string
  appearance?: () => "system" | "light" | "dark"
  onAppearanceChange?: (mode: "system" | "light" | "dark") => void
  /** 侧栏背景档位（设置 → 通用 → 外观）。缺省 = 纯色档。 */
  background?: () => SidebarBgId
}) {
  // NSH：解构 props 会把响应式 getter 变成快照（组件体只跑一次），
  // 动态值一律经 `props.` 读（见 COMPAT C-28）。
  const bots = () => props.bots()
  const menuId = signal<string | null>(null)
  const desktop = useIsDesktop()

  const MIN_SIDEBAR_WIDTH = 220
  const MAX_SIDEBAR_WIDTH = 500
  const DEFAULT_SIDEBAR_WIDTH = 300

  const width = signal(DEFAULT_SIDEBAR_WIDTH)
  const isDragging = signal(false)

  // 跨启动持久化侧边栏宽度
  effect(() => {
    void getItem("pally.sidebar_width")
      .then((v) => {
        if (v) {
          const n = Number(v)
          if (Number.isFinite(n) && n >= MIN_SIDEBAR_WIDTH && n <= MAX_SIDEBAR_WIDTH) {
            width.set(n)
          }
        }
      })
      .catch(() => {})
  })

  let startWidth = DEFAULT_SIDEBAR_WIDTH
  const resizePan = PanResponder.create({
    onStartShouldSetPanResponder: () => desktop,
    onMoveShouldSetPanResponder: () => desktop,
    onPanResponderGrant: () => {
      isDragging.set(true)
      startWidth = width()
    },
    onPanResponderMove: (_e, gs) => {
      const next = Math.round(
        Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, startWidth + gs.dx))
      )
      width.set(next)
    },
    onPanResponderRelease: () => {
      isDragging.set(false)
      void setItem("pally.sidebar_width", String(width())).catch(() => {})
    },
    onPanResponderTerminate: () => {
      isDragging.set(false)
      void setItem("pally.sidebar_width", String(width())).catch(() => {})
    },
  })

  const pins = () => bots().filter((b) => b.pinned)
  const list = () => bots().filter((b) => !b.pinned)
  const needs = () => bots().filter((b) => b.status === "needs-you").length
  const working = () => bots().filter((b) => b.status === "working").length
  const pinCount = () => bots().filter((b) => b.pinned).length
  /** 侧栏背景档位：设置 → 通用 → 外观 的偏好（缺省 = 纯色档）。 */
  const bg = () => sidebarBg(props.background?.())
  const menuBot = () => bots().find((b) => b.id === menuId()) ?? undefined
  /** 桌面端“指针正悬停的那一行” —— `⋯` 钮只在它（或它的菜单开着时）出现。 */
  const hoverId = signal<string | null>(null)
  /** 删除二次确认的对象（画廊 AlertDialog）。 */
  const dangerId = signal<string | null>(null)
  /** 每行的锚点节点：用于触屏长按的回退锚点。 */
  const rowNodes: Record<string, YNode | null> = {}
  const rowRef = (id: string) => (node: YNode) => {
    rowNodes[id] = node
  }
  /** 每个 ⋯ 按钮的锚点节点：点击时精确锚定在按钮上。 */
  const buttonNodes: Record<string, YNode | null> = {}
  const buttonRef = (id: string) => (node: YNode) => {
    buttonNodes[id] = node
  }
  /** 菜单触发节点的当前锚点。 */
  const menuAnchorNode = signal<YNode | null>(null)
  const menuAnchor = () => menuAnchorNode()

  const openMenuFor = (id: string, anchorNode?: YNode | null) => {
    menuAnchorNode.set(anchorNode ?? buttonNodes[id] ?? rowNodes[id] ?? null)
    menuId.set(id)
  }
  const closeMenu = () => {
    menuId.set(null)
    menuAnchorNode.set(null)
  }

  const menuAlign = (): Align => {
    const id = menuId()
    if (!id) return "end"
    const pIdx = pins().findIndex((b) => b.id === id)
    if (pIdx >= 0) {
      const col = pIdx % 3
      if (col === 0) return "start"
      if (col === 1) return "center"
      return "end"
    }
    return "end"
  }
  const dangerBot = () => bots().find((b) => b.id === dangerId()) ?? undefined

  const canPinBot = (b: Bot) => b.pinned || pinCount() < MAX_PINS


  const menuEntries = (): MenuEntry[] => {
    const b = menuBot()
    if (!b) return []
    return [
      {
        label: b.pinned ? "取消置顶" : canPinBot(b) ? "置顶" : `置顶位已满（${MAX_PINS}）`,
        icon: "pin",
        disabled: !canPinBot(b),
      },
      { label: b.unread ? "标为已读" : "标为未读", icon: "mail" },
      { label: "", separator: true },
      { label: "解除招募", icon: "trash", danger: true },
    ]
  }
  /** 菜单项回调：先取回目标行（读 menuId），再收起菜单。 */
  const pickMenu = (label: string) => {
    const b = menuBot()
    closeMenu()
    if (!b) return
    if (label === "置顶" || label === "取消置顶") props.onTogglePin(b.id)
    else if (label === "标为已读" || label === "标为未读") props.onToggleUnread(b.id)
    else if (label === "解除招募") dangerId.set(b.id)
  }
  /** 桌面悬停进出：离开时先确认自己还是当前悬停行，免得 i 行 → j 行时被 i 清掉。 */
  const hoverOn = (id: string) => () => hoverId.set(id)
  const hoverOff = (id: string) => () => {
    if (hoverId() === id) hoverId.set(null)
  }

  const bubbleFor = (b: Bot): string | null => {
    if (props.typing()[b.id]) return "typing"
    if (b.unread || b.status === "needs-you") return preview(b.messages.at(-1))
    return null
  }
  // 置顶区有没有气泡（决定整行的顶部留白）：computed 只在 bots/typing 变了才重算，
  // 原来是每行 paddingTop 里调一遍（N 行 × O(pins×消息)）。
  const anyBubble = computed(() => pins().some((b) => bubbleFor(b)))

  return (
    <If when={props.visible()}>
    <View
      style={{
        flexShrink: 0,
        flexDirection: "column",
        backgroundColor: bg().color,
        backgroundImage: bg().gradient,
        width: desktop ? width() : "100%",
        borderRightWidth: desktop ? 1 : 0,
        borderRightColor: "rgba(0,0,0,0.06)",
        position: "relative",
      }}
    >
      {/* 桌面顶行（Search/New）：系统标题栏已隐藏（App.tsx），原生红绿灯
          居中在本行里、落在左侧空白处。高度必须与 App.tsx 报给
          `setTitleBar` 的一致（52pt）。本行是窗口拖拽区（COMPAT C-23/C-24）。
          原主页按钮按 2026-10-27 人工指示移除，替换为搜索（⌘K）按钮。 */}
      {desktop && (
        <View
          style={{
            height: 52,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: 20,
            paddingRight: 12,
          }}
        >
          {/* 窗口拖拽区：占满左侧空白区域，不覆盖右侧按钮 */}
          <View
            desktop={{ windowDrag: true }}
            style={{
              flex: 1,
              height: "100%",
            }}
          />
          <View
            desktop={{ windowDrag: false }}
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <StyledButton
              label="搜索 (⌘K)"
              icon="search"
              iconOnly
              variant={2}
              size="md"
              onPress={props.onSearch}
            />
            <StyledButton
              label="招募助理"
              icon="plus"
              iconOnly
              variant={0}
              size="md"
              onPress={props.onNew}
            />
          </View>
        </View>
      )}

      {/* 移动端大标题 */}
      {!desktop && (
        <View style={{ flexShrink: 0, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View>
              <Text style={{ fontSize: 34, fontWeight: "600", lineHeight: 38, letterSpacing: -0.68 }}>
                助理
              </Text>
              <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
                {needs() ? `${needs()} 个在等你` : "一切妥当"}
                {working() ? ` · ${working()} 个在干活` : ""}
              </Text>
            </View>
            <View style={{ marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 8 }}>
              {/* 顶栏动作钮一律画廊 Kit（与桌面端“搜索 / 招募助理”同一套）：
                  内嵌搜索框移除后，移动端在顶栏提供快速搜索按钮 */}
              <StyledButton
                label="搜索"
                icon="search"
                iconOnly
                variant={2}
                size="lg"
                onPress={props.onSearch}
              />
              <StyledButton
                label="招募助理"
                icon="plus"
                iconOnly
                variant={0}
                size="lg"
                onPress={props.onNew}
              />
            </View>
          </View>
        </View>
      )}

      <ScrollShadow
        edge={bg().base}
        edgeTop={bg().top}
        edgeBottom={bg().bottom}
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 88, gap: 2 }}
      >
        {/* 置顶区：3 列网格 */}
        {pins().length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
            <Each of={pins()} key={(b) => b.id}>
              {(b) => (
                <View
                  ref={rowRef(b().id)}
                  onHoverIn={desktop ? hoverOn(b().id) : undefined}
                  onHoverOut={desktop ? hoverOff(b().id) : undefined}
                  style={{
                    width: "33.33%",
                    alignItems: "center",
                    position: "relative",
                    paddingBottom: 10,
                    paddingTop: anyBubble() ? 36 : 12,
                  }}
                >
                  <View
                    onPress={() => props.onSelect(b().id)}
                    onLongPress={() => openMenuFor(b().id, rowNodes[b().id])}
                    role="button"
                    style={{
                      alignItems: "center",
                      width: "100%",
                    }}
                  >
                    {bubbleFor(b()) && <Bubble bot={b()} bubble={bubbleFor(b()) as string} />}
                    <View style={{ position: "relative" }}>
                      <Avatar look={b()} members={b().members} size={desktop ? 54 : 68} />
                      {b().unread && (
                        <View
                          style={{
                            position: "absolute",
                            right: -2,
                            top: 0,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            backgroundColor: "#FF3B30",
                            borderWidth: 3,
                            borderColor: bg().base,
                          }}
                        />
                      )}
                      {b().status === "needs-you" && !b().unread && (
                        <View
                          style={{
                            position: "absolute",
                            right: -2,
                            top: 0,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            backgroundColor: "#D9640F",
                            borderWidth: 3,
                            borderColor: bg().base,
                          }}
                        />
                      )}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: 8,
                        width: "100%",
                        textAlign: "center",
                        fontSize: desktop ? 12 : 12.5,
                        fontWeight: b().unread ? "600" : "400",
                        color: b().unread ? "#141414" : "rgba(0,0,0,0.65)",
                      }}
                    >
                      {b().name}
                    </Text>
                  </View>
                  {/* 桌面悬停才出现的 ⋯ 按钮，精确锚定浮层位置 */}
                  <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                    <View
                      ref={buttonRef(b().id)}
                      style={{ position: "absolute", right: 6, top: anyBubble() ? 32 : 8 }}
                    >
                      <Button
                        accessibilityLabel={`${b().name} 的更多操作`}
                        onPress={() => openMenuFor(b().id, buttonNodes[b().id])}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor:
                            menuId() === b().id ? "#FFFFFF" : "rgba(255,255,255,0.85)",
                          borderWidth: 1,
                          borderColor:
                            menuId() === b().id ? "rgba(0,0,0,0.14)" : "rgba(0,0,0,0.08)",
                          boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
                          transitionProperty: "transform, colors",
                          transitionDuration: 120,
                        }}
                        hoverStyle={{
                          backgroundColor: "#FFFFFF",
                          borderColor: "rgba(0,0,0,0.16)",
                          transform: [{ scale: 1.05 }],
                        }}
                        activeStyle={{
                          backgroundColor: "rgba(0,0,0,0.06)",
                          transform: [{ scale: 0.92 }],
                        }}
                      >
                        <Icons name="ellipsis" size={13} color="rgba(0,0,0,0.65)" />
                      </Button>
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </View>
        )}

        {pins().length > 0 && list().length > 0 && (
          <View style={{ marginHorizontal: 12, marginBottom: 4, height: 1, backgroundColor: "rgba(0,0,0,0.05)" }} />
        )}

        {/* 普通列表 */}
        <Each of={list()} key={(b) => b.id}>
          {(b) => {
            const active = () => b().id === props.activeId()
            const isTyping = () => !!props.typing()[b().id]
            return (
              <View
                ref={rowRef(b().id)}
                onHoverIn={desktop ? hoverOn(b().id) : undefined}
                onHoverOut={desktop ? hoverOff(b().id) : undefined}
                style={{ position: "relative" }}
              >
                <View
                  onPress={() => props.onSelect(b().id)}
                  onLongPress={() => openMenuFor(b().id, rowNodes[b().id])}
                  role="button"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    backgroundColor: active() ? "rgba(0,0,0,0.055)" : "transparent",
                  }}
                >
                  <View style={{ position: "relative" }}>
                    <Avatar look={b()} members={b().members} size={46} />
                    {b().unread && (
                      <View
                        style={{
                          position: "absolute",
                          right: -2,
                          top: -2,
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          backgroundColor: "#FF3B30",
                          borderWidth: 2.5,
                          borderColor: bg().base,
                        }}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 16,
                          letterSpacing: -0.16,
                          fontWeight: b().unread ? "600" : "500",
                        }}
                      >
                        {b().name}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        {b().status === "needs-you" && (
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 999,
                              backgroundColor: "#D9640F",
                            }}
                          />
                        )}
                        {b().status === "working" && (
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 999,
                              backgroundColor: "#2F6BEA",
                              animationName: "pulse",
                              animationDuration: "1s",
                              animationIterationCount: "infinite",
                            }}
                          />
                        )}
                        <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
                          {b().time}
                        </Text>
                      </View>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: 2,
                        fontSize: 14.5,
                        color: isTyping()
                          ? "#2F6BEA"
                          : b().unread
                            ? "rgba(0,0,0,0.7)"
                            : "rgba(0,0,0,0.45)",
                      }}
                    >
                      {isTyping() ? "正在干活…" : preview(b().messages.at(-1))}
                    </Text>
                  </View>
                </View>

                <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                  <View
                    ref={buttonRef(b().id)}
                    style={{ position: "absolute", right: 10, top: "50%", marginTop: -13 }}
                  >
                    <Button
                      accessibilityLabel={`${b().name} 的更多操作`}
                      onPress={() => openMenuFor(b().id, buttonNodes[b().id])}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 999,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor:
                          menuId() === b().id ? "#FFFFFF" : "rgba(255,255,255,0.9)",
                        borderWidth: 1,
                        borderColor:
                          menuId() === b().id ? "rgba(0,0,0,0.14)" : "rgba(0,0,0,0.08)",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
                        transitionProperty: "transform, colors",
                        transitionDuration: 120,
                      }}
                      hoverStyle={{
                        backgroundColor: "#FFFFFF",
                        borderColor: "rgba(0,0,0,0.16)",
                        transform: [{ scale: 1.05 }],
                      }}
                      activeStyle={{
                        backgroundColor: "rgba(0,0,0,0.06)",
                        transform: [{ scale: 0.92 }],
                      }}
                    >
                      <Icons name="ellipsis" size={14} color="rgba(0,0,0,0.65)" />
                    </Button>
                  </View>
                </If>
              </View>
            )
          }}
        </Each>

        {!desktop && (
          <Text
            style={{
              paddingTop: 16,
              paddingBottom: 8,
              fontSize: 12.5,
              color: "rgba(0,0,0,0.3)",
              textAlign: "center",
            }}
          >
            长按助理即可置顶
          </Text>
        )}
      </ScrollShadow>

      {/* 底部操作区（桌面）：用户入口、设置按钮各为独立热区与悬浮动效。
          外框只画分隔线与横向排布，内部元素各自拥有单独的 hover / active 响应。 */}
      {desktop && (
        <View
          style={{
            flexShrink: 0,
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.05)",
            paddingHorizontal: 8,
            paddingVertical: 4,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          {/* 用户信息入口（独立悬浮） */}
          <View
            onPress={props.onSettings}
            role="button"
            accessibilityLabel={`账户：${props.userName()}`}
            style={{
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 12,
              paddingHorizontal: 6,
              paddingVertical: 6,
              transitionProperty: "background-color, transform",
              transitionDuration: 140,
              transitionTimingFunction: "ease-out",
            }}
            hoverStyle={{ backgroundColor: "rgba(0,0,0,0.04)" }}
            activeStyle={{
              backgroundColor: "rgba(0,0,0,0.075)",
              transform: [{ scale: 0.985 }],
            }}
          >
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.05)",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                {initialsOf(props.userName())}
              </Text>
            </View>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14.5, fontWeight: "500" }}>
              {props.userName()}
            </Text>
          </View>

          {/* 设置按钮（独立悬浮） */}
          <View
            onPress={props.onSettings}
            role="button"
            accessibilityLabel="设置"
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              transitionProperty: "background-color, transform",
              transitionDuration: 140,
              transitionTimingFunction: "ease-out",
            }}
            hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)" }}
            activeStyle={{
              backgroundColor: "rgba(0,0,0,0.09)",
              transform: [{ scale: 0.94 }],
            }}
          >
            <Icons name="settings" size={17} color="rgba(0,0,0,0.5)" />
          </View>
        </View>
      )}

      {/* 更多菜单：画廊 KitPopover（根 surface 顶层、精确锚在触发按钮上）+ MenuBody，
          点外部 / ESC 收起。 */}
      <KitPopover
        open={() => !!menuId()}
        anchor={menuAnchor}
        width={180}
        placement="bottom"
        align={menuAlign()}
        offset={4}
        onClose={closeMenu}
      >
        <MenuBody items={menuEntries()} picked={() => ""} onPick={pickMenu} width={180} />
      </KitPopover>

      {/* 删除的二次确认：画廊 AlertDialog（红档）。开的时候才挂载，名字当场算。 */}
      <If when={dangerBot()}>
        {(db) => (
          <AlertDialog
            open={() => dangerId() === db().id}
            onOpenChange={(open) => {
              if (!open) dangerId.set(null)
            }}
            heading={`解除招募「${db().name}」？`}
            body="它的对话记录与派发任务会一起删除，无法恢复。"
            cancel="取消"
            confirm="解除招募"
            confirmVariant={5}
            status="danger"
            onConfirm={() => props.onDelete(db().id)}
          />
        )}
      </If>

      {/* 桌面端右边缘拖拽调宽手柄 */}
      {desktop && (
        <View
          {...resizePan.panHandlers}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: -4,
            width: 8,
            zIndex: 99,
            cursor: "col-resize",
            backgroundColor: isDragging() ? "rgba(0,0,0,0.12)" : "transparent",
          }}
          hoverStyle={{
            backgroundColor: "rgba(0,0,0,0.06)",
          }}
        />
      )}
    </View>
    </If>
  )
}


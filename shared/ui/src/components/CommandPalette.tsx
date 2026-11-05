// CommandPalette —— ⌘K 命令面板 / 快速搜索。
//
// 对应人工指示（2026-10-27）：
// - 侧栏顶栏主页按钮改为搜索按钮，点击打开命令面板样式的搜索。
// - 快捷键 ⌘K / Ctrl+K 全局呼出与关闭。
// - 支持搜索 Bot 会话（直接切入）与快捷命令（新建 Bot、设置、外观切换、主页等）。
// - 键盘上下箭头选择、回车确认执行、esc 退出。

import { Scroll, Text, View, computed, keymap, signal, type JSX } from "nsh"
import { Button, Dialog, Input } from "nsh/base"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { FOCUS_RING, MOTION_FEEDBACK, MOTION_REVEAL } from "../../../components/src/kit/motion"
import { Icons, type IconsName } from "../../../components/src/Icons"
import type { Bot } from "../data"
import Avatar from "./Avatar"
import { preview } from "./Sidebar"

export interface PaletteItem {
  id: string
  kind: "action" | "bot"
  title: string
  desc?: string
  icon?: IconsName
  bot?: Bot
  category: string
  action: () => void
}

export interface CommandPaletteProps {
  open: () => boolean
  onClose: () => void
  onOpen: () => void
  bots: () => Bot[]
  onSelectBot: (id: string) => void
  onNewBot: () => void
  onSettings: () => void
  onHome: () => void
  appearance: () => "system" | "light" | "dark"
  onAppearanceChange: (mode: "system" | "light" | "dark") => void
}

export default function CommandPalette(props: CommandPaletteProps) {
  const q = signal("")
  const highlight = signal(0)
  /** 指针停在某一行时由它领选，键盘一动就交回 highlight。 */
  const pointer = signal(-1)
  const selected = () => (pointer() >= 0 ? pointer() : highlight())

  // 快捷键绑定：全局 ⌘K / Ctrl+K 切换面板
  keymap.bind("mod+k", () => {
    if (props.open()) {
      props.onClose()
    } else {
      q.set("")
      highlight.set(0)
      props.onOpen()
    }
  })

  keymap.bind("escape", () => {
    if (props.open()) props.onClose()
  })

  keymap.bind("up", () => {
    if (!props.open()) return
    pointer.set(-1)
    highlight.update((i) => Math.max(0, i - 1))
  })

  keymap.bind("down", () => {
    if (!props.open()) return
    pointer.set(-1)
    const max = Math.max(0, filtered().length - 1)
    highlight.update((i) => Math.min(max, i + 1))
  })

  keymap.bind("enter", () => {
    if (!props.open()) return
    const items = filtered()
    const idx = Math.min(selected(), Math.max(0, items.length - 1))
    const picked = items[idx]
    if (picked) picked.action()
  })

  const allItems = (): PaletteItem[] => {
    const actions: PaletteItem[] = [
      {
        id: "action:new-bot",
        kind: "action",
        title: "招募助理",
        desc: "招募新的智能助理并开始协作",
        icon: "plus",
        category: "常用操作",
        action: () => {
          props.onClose()
          props.onNewBot()
        },
      },
      {
        id: "action:settings",
        kind: "action",
        title: "打开设置",
        desc: "偏好、通知、审批权限与本机账户",
        icon: "settings",
        category: "常用操作",
        action: () => {
          props.onClose()
          props.onSettings()
        },
      },
      {
        id: "action:home",
        kind: "action",
        title: "主页概览",
        desc: "返回总览看板与任务视图",
        icon: "house",
        category: "快捷导航",
        action: () => {
          props.onClose()
          props.onHome()
        },
      },
      {
        id: "action:theme",
        kind: "action",
        title: `切换外观模式（当前：${props.appearance() === "dark" ? "深色" : props.appearance() === "light" ? "浅色" : "自动"}）`,
        desc: "点击切换深浅色外观主题",
        icon: "palette",
        category: "系统与外观",
        action: () => {
          props.onClose()
          const cur = props.appearance()
          props.onAppearanceChange(cur === "dark" ? "light" : "dark")
        },
      },
    ]

    const bots: PaletteItem[] = props.bots().map((b) => ({
      id: `bot:${b.id}`,
      kind: "bot",
      title: b.name,
      desc: preview(b.messages.at(-1)) || "暂无最新消息",
      bot: b,
      category: b.pinned ? "置顶助理" : "助理列表",
      action: () => {
        props.onClose()
        props.onSelectBot(b.id)
      },
    }))

    return [...actions, ...bots]
  }

  const filtered = computed(() => {
    const list = allItems()
    const query = q().trim().toLowerCase()
    if (!query) return list
    return list.filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(query)
      const matchDesc = item.desc ? item.desc.toLowerCase().includes(query) : false
      const matchCat = item.category.toLowerCase().includes(query)
      return matchTitle || matchDesc || matchCat
    })
  })

  return (
    <Dialog
      open={props.open()}
      animation="fade"
      onOpenChange={(next) => {
        if (!next) props.onClose()
      }}
      backdropStyle={{ backgroundColor: "rgba(0,0,0,0.35)" }}
      style={{
        width: 600,
        maxWidth: "92%",
        marginTop: 80,
        alignSelf: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 20,
        boxShadow: "0 24px 64px -16px rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.06)",
        overflow: "hidden",
      }}
    >
      {/* 顶部搜索栏 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(0,0,0,0.06)",
        }}
      >
        <Icons name="search" size={18} color="rgba(0,0,0,0.4)" />
        <Input
          value={q()}
          onChange={({ value }: { value: string }) => {
            q.set(value)
            highlight.set(0)
            pointer.set(-1)
          }}
          autoFocus
          placeholder="搜索 Bot、会话、操作命令或快捷功能…"
          style={{
            flex: 1,
            height: 28,
            fontSize: 15,
            color: "#141414",
          }}
        />
        <View
          style={{
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 6,
            backgroundColor: "rgba(0,0,0,0.05)",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "500", color: "rgba(0,0,0,0.4)" }}>esc</Text>
        </View>
      </View>

      {/* 结果清单 */}
      <ScrollShadow height={380} contentStyle={{ padding: 8, gap: 6 }}>
        <If when={filtered().length === 0}>
          <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
            <Icons name="search" size={24} color="rgba(0,0,0,0.2)" />
            <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.4)" }}>
              {`没有找到匹配「${q()}」的会话或命令`}
            </Text>
          </View>
        </If>

        {filtered().map((item, index) => {
          const isHighlighted = () => selected() === index
          return (
            <View
              onMouseEnter={() => pointer.set(index)}
              onMouseLeave={() => pointer.set(-1)}
            >
              <Button
                onPress={item.action}
                accessibilityLabel={item.title}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: isHighlighted() ? "rgba(0,0,0,0.05)" : "transparent",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)" }}
              activeStyle={{ backgroundColor: "rgba(0,0,0,0.09)", transform: [{ scale: 0.99 }] }}
              focusStyle={{ boxShadow: FOCUS_RING }}
            >
              <If when={item.kind === "bot" && !!item.bot}>
                <Avatar look={item.bot!} size={30} />
              </If>
              <If when={item.kind === "action"}>
                <View
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    backgroundColor: "rgba(0,0,0,0.05)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icons name={item.icon ?? "zap"} size={16} color="rgba(0,0,0,0.6)" />
                </View>
              </If>

              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 14.5, fontWeight: "500", color: "#141414" }}>
                    {item.title}
                  </Text>
                </View>
                <If when={!!item.desc}>
                  <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                    {item.desc}
                  </Text>
                </If>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 6,
                    backgroundColor: "rgba(0,0,0,0.04)",
                  }}
                >
                  <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
                    {item.category}
                  </Text>
                </View>
                <Text style={[MOTION_REVEAL, { opacity: isHighlighted() ? 1 : 0, fontSize: 12, color: "rgba(0,0,0,0.35)", fontWeight: "500" }]}>↵</Text>
              </View>
              </Button>
            </View>
          )
        })}
      </ScrollShadow>

      {/* 底部按键提示 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 16,
          paddingVertical: 10,
          borderTopWidth: 1,
          borderTopColor: "rgba(0,0,0,0.06)",
          backgroundColor: "#FAFAF9",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>↑↓</Text>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>导航</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>↵</Text>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>执行</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>esc</Text>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>关闭</Text>
          </View>
        </View>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.3)" }}>
          {`${filtered().length} 项结果`}
        </Text>
      </View>
    </Dialog>
  )
}

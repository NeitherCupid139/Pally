// CommandPalette —— ⌘K 命令面板 / 快速搜索。
//
// 对应人工指示（2026-10-27）：
// - 侧栏顶栏主页按钮改为搜索按钮，点击打开命令面板样式的搜索。
// - 快捷键 ⌘K / Ctrl+K 全局呼出与关闭。
// - 支持搜索 Bot 会话（直接切入）与快捷命令（新建 Bot、设置、外观切换、主页等）。
// - 键盘上下箭头选择、回车确认执行、esc 退出。

import { Scroll, Text, View, computed, effect, keymap, signal, windowSize, type JSX } from "nsgo"
import { Button, Dialog, Input } from "nsgo/base"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { FOCUS_RING, MOTION_FEEDBACK, MOTION_REVEAL } from "../../../components/src/kit/motion"
import { Icons, type IconsName } from "../../../components/src/Icons"
import type { SidebarSpace } from "../spaces"
import type { Bot } from "../data"
import { messageSearchText } from "../card-text"
import type { LiveTask, LiveTaskInboxItem, TaskResumeResult } from "../bridge"
import {
  runInboxSearchText,
  runInboxStatus,
  runInboxTitle,
  taskCanResume,
  taskSearchText,
  taskShortTitle,
  taskStatus,
} from "../task-inbox"
import Avatar from "./Avatar"
import { t } from "../i18n"

export interface PaletteItem {
  id: string
  kind: "action" | "bot" | "task" | "message"
  title: string
  desc?: string
  icon?: IconsName
  bot?: Bot
  searchText?: string
  disabled?: boolean
  category: string
  action: () => void
}

/** 会话消息命中数上限：面板是快速跳转不是全文检索，多了去对应会话翻。 */
const MAX_MESSAGE_HITS = 12

/** 命中行片段：命中词前后各留一点上下文，压成一行。 */
function messageSnippet(text: string, query: string): string {
  const idx = text.toLowerCase().indexOf(query)
  const compact = (s: string) => s.replace(/\s+/g, " ").trim()
  if (idx < 0) return compact(text.slice(0, 60))
  const start = Math.max(0, idx - 12)
  const end = Math.min(text.length, idx + query.length + 40)
  return (
    (start > 0 ? "…" : "") +
    compact(text.slice(start, end)) +
    (end < text.length ? "…" : "")
  )
}

export interface CommandPaletteProps {
  open: () => boolean
  onClose: () => void
  onOpen: () => void
  bots: () => Bot[]
  tasks: () => LiveTask[]
  inboxItems: () => LiveTaskInboxItem[]
  resolveTaskId: (idOrPrefix: string) => string | null
  resumeRouteCompatible: (idOrPrefix: string) => boolean
  resumeResult: () => TaskResumeResult | null
  onSelectBot: (id: string) => void
  /** 点搜索到的消息行：先切进那个会话，再定位到该消息（App 转 Chat 的跳回）。 */
  onOpenMessage?: (botId: string, msgId: string) => void
  onOpenInbox: () => void
  onOpenTask: (id: string) => void
  onResumeTask: (id: string) => void
  onNewBot: () => void
  onSettings: () => void
  /** 类 Arc 侧边栏空间切换。 */
  spaces?: () => SidebarSpace[]
  activeSpaceId?: () => string
  onSelectSpace?: (spaceId: string) => void
  appearance: () => "system" | "light" | "dark"
  onAppearanceChange: (mode: "system" | "light" | "dark") => void
}

export default function CommandPalette(props: CommandPaletteProps) {
  const q = signal("")
  /** 指针停在某一行时由它领选，键盘一动就交回漫游焦点。 */
  const pointer = signal(-1)

  let handledResume = ""
  effect(() => {
    const result = props.resumeResult()
    if (!result || result.pending || !result.ok) {
      handledResume = ""
      return
    }
    if (props.open() && handledResume !== result.id) {
      handledResume = result.id
      props.onClose()
    }
  })

  // 快捷键绑定：全局 ⌘K / Ctrl+K 切换面板
  keymap.bind("mod+k", () => {
    if (props.open()) {
      props.onClose()
    } else {
      q.set("")
      pointer.set(-1)
      focusFirst()
      props.onOpen()
    }
  })

  keymap.bind("escape", () => {
    if (props.open()) props.onClose()
  })

  keymap.bind("up", () => {
    if (!props.open()) return
    pointer.set(-1)
    moveFocus(-1)
  })

  keymap.bind("down", () => {
    if (!props.open()) return
    pointer.set(-1)
    moveFocus(1)
  })

  keymap.bind("enter", () => {
    if (!props.open()) return
    const items = filtered()
    const idx = Math.min(selected(), Math.max(0, items.length - 1))
    const picked = items[idx]
    if (picked && !picked.disabled) picked.action()
  })

  const allItems = (): PaletteItem[] => {
    const actions: PaletteItem[] = [
      {
        id: "action:new-bot",
        kind: "action",
        title: t("palette.newBot"),
        desc: t("palette.newBotDesc"),
        icon: "plus",
        category: t("palette.catCommon"),
        action: () => {
          props.onClose()
          props.onNewBot()
        },
      },
      {
        id: "action:settings",
        kind: "action",
        title: t("palette.openSettings"),
        desc: t("palette.openSettingsDesc"),
        icon: "settings",
        category: t("palette.catCommon"),
        action: () => {
          props.onClose()
          props.onSettings()
        },
      },
      {
        id: "action:inbox",
        kind: "action",
        title: t("palette.openInbox"),
        desc: t("palette.openInboxDesc"),
        icon: "list-checks",
        category: t("palette.catNav"),
        action: () => {
          props.onClose()
          props.onOpenInbox()
        },
      },
      ...(props.spaces?.() ?? []).map((sp) => ({
        id: `action:space:${sp.id}`,
        kind: "action" as const,
        title: t("palette.switchSpace", { name: sp.name }),
        desc: props.activeSpaceId?.() === sp.id ? t("palette.currentSpace") : t("palette.switchSpaceDesc"),
        icon: sp.icon,
        category: t("palette.catNav"),
        action: () => {
          props.onClose()
          props.onSelectSpace?.(sp.id)
        },
      })),
      {
        id: "action:theme",
        kind: "action",
        title: t("palette.switchTheme", { mode: props.appearance() === "dark" ? t("appearance.dark") : props.appearance() === "light" ? t("appearance.light") : t("appearance.system") }),
        desc: t("palette.switchThemeDesc"),
        icon: "palette",
        category: t("palette.catSystem"),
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
      desc: b.desc || t("common.assistant"),
      bot: b,
      category: b.pinned ? t("palette.catPinnedBots") : t("palette.catBots"),
      action: () => {
        props.onClose()
        props.onSelectBot(b.id)
      },
    }))

    const tasks: PaletteItem[] = props.tasks().map((task) => ({
      id: `task:${task.id}`,
      kind: "task",
      title: taskShortTitle(task),
      desc: `${taskStatus(task)} · ${task.id.slice(0, 8)}`,
      icon: "list-checks",
      searchText: taskSearchText(task),
      category: t("palette.catTasks"),
      action: () => {
        props.onClose()
        props.onOpenTask(task.id)
      },
    }))

    const inboxTasks: PaletteItem[] = props.inboxItems().map((item) => {
      const taskId = props.resolveTaskId(item.task_id)
      return {
        id: `run:${item.run_id}:${item.step_id ?? ""}`,
        kind: "task",
        title: runInboxTitle(item),
        desc: taskId ? `${runInboxStatus(item)} · ${item.task_id}` : t("palette.waitingSync", { status: runInboxStatus(item) }),
        icon: "list-checks",
        searchText: runInboxSearchText(item),
        disabled: taskId === null,
        category: t("palette.catInbox"),
        action: () => {
          if (!taskId) return
          props.onClose()
          props.onOpenTask(taskId)
        },
      }
    })

    const resumes: PaletteItem[] = props.inboxItems().filter(taskCanResume).map((item) => {
      const result = props.resumeResult()
      const taskId = props.resolveTaskId(item.task_id)
      const pending = taskId !== null && result?.id === taskId && result.pending === true
      const compatible = taskId !== null && props.resumeRouteCompatible(item.task_id)
      return {
        id: `resume:${item.run_id}:${item.step_id ?? ""}`,
        kind: "action",
        title: pending ? t("palette.resumingTask", { title: runInboxTitle(item) }) : t("palette.resumeTask", { title: runInboxTitle(item) }),
        desc: !taskId
          ? t("palette.tasksUnavailable")
          : compatible ? `${runInboxStatus(item)} · ${item.task_id}` : t("palette.resumeOnlyInterrupted"),
        icon: "play",
        searchText: runInboxSearchText(item),
        disabled: pending || !compatible,
        category: pending ? t("palette.catResuming") : compatible ? t("palette.catSafeResume") : t("palette.catCannotResume"),
        action: () => {
          if (taskId && compatible) props.onResumeTask(taskId)
        },
      }
    })

    /** 会话消息：只在有搜索词时扫（空词的面板是导航，不是消息流水）。
     *  每个助理从最新往回扫，命中即收，跨助理合计封顶；点行跳进那个会话。
     *  卡片与 ready 天气用确定性转写参与检索（messageSearchText）——表格 / 计算
     *  恰是最需要回找的内容，只扫文字气泡会永远搜不到。 */
    const messages: PaletteItem[] = []
    const query = q().trim().toLowerCase()
    if (query) {
      for (const b of props.bots()) {
        for (let i = b.messages.length - 1; i >= 0 && messages.length < MAX_MESSAGE_HITS; i--) {
          const m = b.messages[i]
          if (!m) continue
          const text = messageSearchText(m)
          if (text.trim() === "" || !text.toLowerCase().includes(query)) continue
          const source =
            m.kind === "user" ? t("palette.youSaid")
            : m.kind === "bot" ? t("palette.botSaid", { name: b.name })
            : m.kind === "card" ? t("palette.card")
            : t("palette.weather")
          messages.push({
            id: `msg:${b.id}:${m.id}`,
            kind: "message",
            title: messageSnippet(text, query),
            desc: `${b.name} · ${source}`,
            icon: m.kind === "card" ? "credit-card" : m.kind === "weather" ? "cloud" : "message-circle",
            category: t("palette.catMessages"),
            action: () => {
              props.onClose()
              if (props.onOpenMessage) props.onOpenMessage(b.id, m.id)
              else props.onSelectBot(b.id)
            },
          })
        }
      }
    }

    return [...actions, ...bots, ...tasks, ...inboxTasks, ...resumes, ...messages]
  }

  const filtered = computed(() => {
    // 面板关闭时直接短路，避免后台 bots / tasks / inbox 更新反复全量扫表。
    if (!props.open()) return []
    const list = allItems()
    const query = q().trim().toLowerCase()
    if (!query) return list
      return list.filter((item) => {
        const matchTitle = item.title.toLowerCase().includes(query)
        const matchDesc = item.desc ? item.desc.toLowerCase().includes(query) : false
        const matchCat = item.category.toLowerCase().includes(query)
        return (item.searchText?.includes(query) ?? false) || matchTitle || matchDesc || matchCat
    })
  })

  /** 列表键盘导航：方向键在过滤后的可用条目间移动（不循环，跳过禁用项）。 */
  const activeId = signal<string | null>(null)
  const activeIndex = computed(() => filtered().findIndex((item) => item.id === activeId()))
  const focusFirst = () => {
    const first = filtered().find((item) => !item.disabled)
    if (first) activeId.set(first.id)
  }
  const moveFocus = (delta: number) => {
    const list = filtered()
    const enabled: number[] = []
    list.forEach((item, idx) => {
      if (!item.disabled) enabled.push(idx)
    })
    if (enabled.length === 0) return
    const pos = enabled.indexOf(activeIndex())
    const nextPos =
      pos < 0
        ? delta > 0
          ? 0
          : enabled.length - 1
        : Math.max(0, Math.min(enabled.length - 1, pos + delta))
    const target = list[enabled[nextPos]!]
    if (target) activeId.set(target.id)
  }
  const selected = () => {
    const max = Math.max(0, filtered().length - 1)
    const raw = pointer() >= 0 ? pointer() : activeIndex()
    return Math.min(Math.max(0, raw), max)
  }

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
        marginTop: Math.min(72, Math.max(16, Math.round(windowSize().height * 0.08))),
        alignSelf: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 22,
        boxShadow: "0 28px 72px -20px rgba(0,0,0,0.4), 0 0 0 1px rgba(0,0,0,0.06)",
        overflow: "hidden",
      }}
    >
      <If when={props.open()}>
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
            pointer.set(-1)
            focusFirst()
          }}
          autoFocus
          placeholder={t("palette.placeholder")}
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

      <If when={!!props.resumeResult() && !props.resumeResult()!.pending && !props.resumeResult()!.ok}>
        <Text style={{ paddingHorizontal: 16, paddingTop: 8, fontSize: 12, color: "#B03030" }}>
          {t("palette.resumeFailed")}
        </Text>
      </If>

      {/* 结果清单 */}
      <ScrollShadow height={Math.min(360, Math.max(180, windowSize().height - 220))} contentStyle={{ padding: 8, gap: 6 }}>
        <If when={filtered().length === 0}>
          <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
            <Icons name="search" size={24} color="rgba(0,0,0,0.2)" />
            <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.4)" }}>
              {t("palette.empty", { query: q() })}
            </Text>
          </View>
        </If>

        <Each of={filtered()} key={(item) => item.id}>
          {(item, index) => {
            const isHighlighted = () => selected() === index()
            return (
              <View
                onMouseEnter={() => pointer.set(index())}
                onMouseLeave={() => pointer.set(-1)}
              >
                <Button
                  onPress={() => {
                    if (!item().disabled) item().action()
                  }}
                  accessibilityLabel={item().title}
                  disabled={item().disabled}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 10,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: isHighlighted() ? "rgba(10,132,255,0.22)" : "transparent",
                    backgroundColor: isHighlighted() ? "rgba(10,132,255,0.07)" : "transparent",
                    transitionProperty: "colors",
                    transitionDuration: 150,
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={{ backgroundColor: "rgba(0,0,0,0.04)" }}
                  activeStyle={{ backgroundColor: "rgba(0,0,0,0.08)", transform: [{ scale: 0.99 }] }}
                  focusStyle={{ boxShadow: FOCUS_RING }}
                >
                  {/* 选中指示条：常占位（透明 / accent），高亮切换时行内容不跳。 */}
                  <View
                    style={{
                      width: 3,
                      height: 22,
                      borderRadius: 2,
                      backgroundColor: isHighlighted() ? "#0A84FF" : "transparent",
                      transitionProperty: "colors",
                      transitionDuration: 150,
                    }}
                  />
                  <If when={item().kind === "bot" && !!item().bot}>
                    <Avatar look={item().bot!} size={30} />
                  </If>
                  <If when={item().kind === "action" || item().kind === "task" || item().kind === "message"}>
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 9,
                        backgroundColor: "#F7F7F6",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.05)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icons name={item().icon ?? "zap"} size={16} color="rgba(0,0,0,0.62)" />
                    </View>
                  </If>

                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ numberOfLines: 1, fontSize: 14.5, fontWeight: "500", color: "#141414" }}>
                        {item().title}
                      </Text>
                    </View>
                    <If when={!!item().desc}>
                      <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                        {item().desc}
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
                        {item().category}
                      </Text>
                    </View>
                    <Text style={[MOTION_REVEAL, { opacity: isHighlighted() ? 1 : 0, fontSize: 12, color: "rgba(0,0,0,0.35)", fontWeight: "500" }]}>↵</Text>
                  </View>
                </Button>
              </View>
            )
          }}
        </Each>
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
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.08)",
                backgroundColor: "#FFFFFF",
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>↑↓</Text>
            </View>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>{t("palette.hintNav")}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.08)",
                backgroundColor: "#FFFFFF",
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>↵</Text>
            </View>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>{t("palette.hintRun")}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View
              style={{
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.08)",
                backgroundColor: "#FFFFFF",
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>esc</Text>
            </View>
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>{t("palette.hintClose")}</Text>
          </View>
        </View>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.3)" }}>
          {t("palette.resultCount", { count: filtered().length })}
        </Text>
      </View>
      </If>
    </Dialog>
  )
}

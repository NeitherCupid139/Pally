// CommandPalette —— ⌘K 命令面板 / 快速搜索。
//
// 对应人工指示（2026-10-27）：
// - 侧栏顶栏主页按钮改为搜索按钮，点击打开命令面板样式的搜索。
// - 快捷键 ⌘K / Ctrl+K 全局呼出与关闭。
// - 支持搜索 Bot 会话（直接切入）与快捷命令（新建 Bot、设置、外观切换、主页等）。
// - 键盘上下箭头选择、回车确认执行、esc 退出。

import { Scroll, Text, View, computed, effect, keymap, signal, windowSize, type JSX } from "nsh"
import { createRovingFocus } from "../../../uisdk/src"
import { Button, Dialog, Input } from "nsh/base"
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
      roving.first()
      props.onOpen()
    }
  })

  keymap.bind("escape", () => {
    if (props.open()) props.onClose()
  })

  keymap.bind("up", () => {
    if (!props.open()) return
    pointer.set(-1)
    roving.move(-1)
  })

  keymap.bind("down", () => {
    if (!props.open()) return
    pointer.set(-1)
    roving.move(1)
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
        id: "action:inbox",
        kind: "action",
        title: "待办收件箱",
        desc: "查看待审批、待补充、可恢复与需核实的任务",
        icon: "list-checks",
        category: "快捷导航",
        action: () => {
          props.onClose()
          props.onOpenInbox()
        },
      },
      ...(props.spaces?.() ?? []).map((sp) => ({
        id: `action:space:${sp.id}`,
        kind: "action" as const,
        title: `切换到「${sp.name}」空间`,
        desc: props.activeSpaceId?.() === sp.id ? "当前所在空间" : "切换左侧边栏到该空间",
        icon: sp.icon,
        category: "快捷导航",
        action: () => {
          props.onClose()
          props.onSelectSpace?.(sp.id)
        },
      })),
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
      desc: b.desc || "助理",
      bot: b,
      category: b.pinned ? "置顶助理" : "助理列表",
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
      category: "任务",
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
        desc: taskId ? `${runInboxStatus(item)} · ${item.task_id}` : `${runInboxStatus(item)} · 等待本机任务同步`,
        icon: "list-checks",
        searchText: runInboxSearchText(item),
        disabled: taskId === null,
        category: "待办",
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
        title: `${pending ? "正在继续" : "继续任务"} · ${runInboxTitle(item)}`,
        desc: !taskId
          ? "任务列表暂不可用，请刷新后重试"
          : compatible ? `${runInboxStatus(item)} · ${item.task_id}` : "当前恢复接口仅支持已中断任务",
        icon: "play",
        searchText: runInboxSearchText(item),
        disabled: pending || !compatible,
        category: pending ? "正在继续" : compatible ? "安全恢复" : "暂不可续跑",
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
            m.kind === "user" ? "你说"
            : m.kind === "bot" ? `${b.name}说`
            : m.kind === "card" ? "卡片"
            : "天气"
          messages.push({
            id: `msg:${b.id}:${m.id}`,
            kind: "message",
            title: messageSnippet(text, query),
            desc: `${b.name} · ${source}`,
            icon: m.kind === "card" ? "credit-card" : m.kind === "weather" ? "cloud" : "message-circle",
            category: "会话消息",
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

  /**
   * 列表导航交给 uisdk 的 roving focus（对齐 ui-sdk.dev 的 `createRovingFocus`）：
   * 方向键 / Home / End 在过滤后的条目间移动，禁用项自动跳过。
   * `filtered` 是 eager computed，必须先于本行为创建。
   */
  const roving = createRovingFocus({
    items: () => filtered().map((item) => ({ id: item.id, disabled: item.disabled })),
    orientation: "vertical",
    loop: false,
  })
  const selected = () => {
    const max = Math.max(0, filtered().length - 1)
    const raw = pointer() >= 0 ? pointer() : roving.activeIndex()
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
            roving.first()
          }}
          autoFocus
          placeholder="搜索助理、任务、消息或操作…"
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
          继续未完成；请打开任务详情确认当前状态。
        </Text>
      </If>

      {/* 结果清单 */}
      <ScrollShadow height={Math.min(360, Math.max(180, windowSize().height - 220))} contentStyle={{ padding: 8, gap: 6 }}>
        <If when={filtered().length === 0}>
          <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
            <Icons name="search" size={24} color="rgba(0,0,0,0.2)" />
            <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.4)" }}>
              {`没有找到匹配「${q()}」的助理、任务、消息或命令`}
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
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>导航</Text>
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
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>执行</Text>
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
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>关闭</Text>
          </View>
        </View>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.3)" }}>
          {`${filtered().length} 项结果`}
        </Text>
      </View>
      </If>
    </Dialog>
  )
}

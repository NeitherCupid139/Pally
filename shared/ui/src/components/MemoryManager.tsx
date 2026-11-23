// MemoryManager —— 当前助理的记忆书架与双列瀑布流笔记墙（长期记忆 + 人格底稿）。
//
// 设计取舍：
// - 入口区：保留 `MemoryBookshelf` 亚克力书架选本与 `BookOpenStage` 3D 翻书开合转场；
// - 内页区：柔和冷灰画布（#F4F5F7）+ 真双列瀑布流（Masonry）纯白圆角卡片（#FFFFFF，
//   圆角 18），支持置顶深色封面卡、隐私模糊锁定卡、助理/清单卡与极简文本卡四类呈现态；
//   置顶与隐私锁定均为本地按 id 维护的纯 UI 视图态，不落正文、不碰业务策略；
// - 通用组件区：搜索框（KitInput）、卡片更多菜单（KitPopover + MenuBody）、新建/编辑
//   记忆与编辑人格底稿（Modal + CloseButton + StyledButton）、删除/迁移（AlertDialog）；
// - 全部读写严格走真实 CLI 桥：`memory.list` / `create` / `update` / `delete` /
//   `migrate` 以及 `requestSoul` / `saveSoul` / `soulResult`。
import {
  Canvas,
  Path2D,
  Text,
  View,
  computed,
  effect,
  reduceMotion,
  signal,
  type ViewRef,
} from "nsh"
import { Button } from "nsh/base"
import { KitPopover, StyledButton } from "../../../components/src/kit/kit"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { MenuBody, type MenuEntry } from "../../../components/src/kit/kit-navigation"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import { Icons } from "../../../components/src/Icons"
import {
  bridgeOnline,
  requestSoul,
  saveSoul,
  settingsCall,
  soulResult,
} from "../bridge"
import type { Bot } from "../data"
import { msgTime } from "../lib"
import Avatar from "./Avatar"
import {
  BookOpenStage,
  MemoryBookshelf,
  type MemoryBookKind,
} from "./MemoryShelf"

interface MemoryItem {
  id: string
  agent_id: string
  content: string
  source?: string
  source_task_id?: string | null
  source_task_title?: string | null
  created_at: number
  updated_at: number
  last_accessed?: number | null
  expires_at?: number | null
}

export interface ParsedNoteChecklistItem {
  text: string
  done: boolean
}

export interface ParsedNoteContent {
  title: string
  summary: string
  checklist: ParsedNoteChecklistItem[]
  hasMoreChecklist: boolean
}

type ExpiryChoice = "keep" | "never" | "7" | "30" | "90"
const EDIT_EXPIRY_OPTIONS: { id: ExpiryChoice; label: string }[] = [
  { id: "keep", label: "保持当前" },
  { id: "never", label: "永不过期" },
  { id: "7", label: "7 天" },
  { id: "30", label: "30 天" },
  { id: "90", label: "90 天" },
]
const CREATE_EXPIRY_OPTIONS = EDIT_EXPIRY_OPTIONS.filter((o) => o.id !== "keep")
const DAY_MS = 86_400_000
const LEGACY = "legacy_shared"
const CANVAS_BG = "#F4F5F7"
const INK_MAIN = "#1E222A"
const INK_MUTED = "rgba(30,34,42,0.58)"
const INK_FAINT = "rgba(30,34,42,0.42)"
const INK_DANGER = "#B42318"

function stripHeadingPrefix(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:[-*•]\s*|\d+[.)]\s*)/, "")
    .replace(/^\[(?:x|X|\s)\]\s*/, "")
    .replace(/^[✓✅☑]\s*/, "")
    .trim()
}

/** 从真实记忆或底稿正文解析标题、正文摘要与最多 3 条行内清单预览。 */
export function parseNoteContent(
  content: string,
  explicitTitle?: string | null,
): ParsedNoteContent {
  const lines = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return {
      title: (explicitTitle ?? "").trim() || "空白笔记",
      summary: "",
      checklist: [],
      hasMoreChecklist: false,
    }
  }

  let title = (explicitTitle ?? "").trim()
  let restLines: string[] = lines

  if (!title) {
    if (lines.length > 1) {
      title = stripHeadingPrefix(lines[0]) || lines[0]
      restLines = lines.slice(1)
    } else {
      const single = lines[0]
      const colonMatch = single.match(/^([^:：]{1,24})[:：]\s*(.+)$/)
      if (colonMatch) {
        title = stripHeadingPrefix(colonMatch[1])
        const rest = colonMatch[2].trim()
        restLines = rest ? [rest] : []
      } else {
        const punctIdx = single.search(/[，,。；;！!？?]/)
        if (punctIdx >= 8 && punctIdx <= 28 && punctIdx + 1 < single.length) {
          const tail = single.slice(punctIdx + 1).trim()
          if (tail.length > 0) {
            title = stripHeadingPrefix(single.slice(0, punctIdx).trim())
            restLines = [tail]
          } else {
            title = stripHeadingPrefix(single)
            restLines = []
          }
        } else {
          title = stripHeadingPrefix(single)
          restLines = []
        }
      }
    }
  }

  const bulletCount = restLines.filter((l) => /^(?:[-*•]|(?:\d+[.)]))\s+/.test(l)).length
  const allChecklist: ParsedNoteChecklistItem[] = []
  const proseLines: string[] = []

  for (const line of restLines) {
    const doneMatch = line.match(/^(?:(?:[-*•]\s*)?\[[xX]\]|[✓✅☑])\s*(.+)$/)
    if (doneMatch) {
      allChecklist.push({ text: doneMatch[1].trim(), done: true })
      continue
    }
    const todoMatch = line.match(/^(?:[-*•]\s*)?\[\s\]\s*(.+)$/)
    if (todoMatch) {
      allChecklist.push({ text: todoMatch[1].trim(), done: false })
      continue
    }
    const bulletMatch = line.match(/^(?:[-*•]|(?:\d+[.)]))\s+(.+)$/)
    if (bulletMatch && bulletCount >= 2) {
      allChecklist.push({ text: bulletMatch[1].trim(), done: false })
      continue
    }
    proseLines.push(bulletMatch ? bulletMatch[1].trim() : line)
  }

  return {
    title,
    summary: proseLines.join(" "),
    checklist: allChecklist.slice(0, 3),
    hasMoreChecklist: allChecklist.length > 3,
  }
}

/** 格式化卡片底部日期为「YYYY年M月D日」。 */
export function formatNoteDate(ts: number): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ""
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
}

/** 按预估高度贪心分配元素到左右两列（等高优先左列），形成真双列瀑布流。 */
export function splitMasonryColumns<T>(
  list: readonly T[],
  estimateHeight: (item: T, index: number) => number,
): { left: T[]; right: T[] } {
  const left: T[] = []
  const right: T[] = []
  let leftH = 0
  let rightH = 0

  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    const h = Math.max(40, estimateHeight(item, i))
    if (leftH <= rightH) {
      left.push(item)
      leftH += h + 10
    } else {
      right.push(item)
      rightH += h + 10
    }
  }
  return { left, right }
}

function sourceLabel(memory: MemoryItem): string {
  if (memory.agent_id === LEGACY) return "历史共享"
  if (memory.source === "user") return "手动记录"
  if (memory.source === "assistant") return "助理记录"
  return "记忆"
}

function isExpired(memory: MemoryItem): boolean {
  return memory.expires_at != null && memory.expires_at <= Date.now()
}

function soulBlocks(text: string): { id: string; text: string; order: number }[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  return trimmed
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, index) => ({
      id: `soul-${index}-${chunk.slice(0, 12)}`,
      text: chunk,
      order: index,
    }))
}

/** 隐私锁定卡中央的深色盾牌锁孔标（Canvas 2D 绘制，不依赖 roundRect）。 */
function ShieldLockEmblem() {
  return (
    <Canvas
      style={{ width: 34, height: 38 }}
      draw={(ctx, size) => {
        ctx.clearRect(0, 0, size.width, size.height)
        ctx.save()
        ctx.scale(size.width / 34, size.height / 38)

        const shield = new Path2D()
        shield.moveTo(17, 2.5)
        shield.bezierCurveTo(22.5, 2.5, 28, 4.4, 30.2, 6.2)
        shield.quadraticCurveTo(31.2, 7.1, 31.2, 8.8)
        shield.lineTo(31.2, 18.2)
        shield.bezierCurveTo(31.2, 26.8, 24.4, 32.8, 17, 35.6)
        shield.bezierCurveTo(9.6, 32.8, 2.8, 26.8, 2.8, 18.2)
        shield.lineTo(2.8, 8.8)
        shield.quadraticCurveTo(2.8, 7.1, 3.8, 6.2)
        shield.bezierCurveTo(6, 4.4, 11.5, 2.5, 17, 2.5)
        shield.closePath()
        ctx.fillStyle = "#22262E"
        ctx.fill(shield)

        ctx.fillStyle = "#FFFFFF"
        ctx.beginPath()
        ctx.arc(17, 15.2, 3.2, 0, Math.PI * 2)
        ctx.fill()

        const stem = new Path2D()
        stem.moveTo(15.3, 17.2)
        stem.lineTo(18.7, 17.2)
        stem.lineTo(19.6, 24.6)
        stem.quadraticCurveTo(19.7, 25.4, 18.8, 25.4)
        stem.lineTo(15.2, 25.4)
        stem.quadraticCurveTo(14.3, 25.4, 14.4, 24.6)
        stem.closePath()
        ctx.fill(stem)

        ctx.restore()
      }}
    />
  )
}

/** 置顶精选卡顶部的深色编辑部几何封面条（不引入任何外链图）。 */
function PinnedCoverBanner() {
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: "100%",
        height: 64,
        position: "relative",
        overflow: "hidden",
        backgroundColor: "#1F252F",
        backgroundImage: "linear-gradient(135deg, #1B2028 0%, #262E3A 55%, #2B3340 100%)",
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          pointerEvents: "none",
        }}
      >
        <Canvas
          style={{ width: "100%", height: "100%" }}
          draw={(ctx, size) => {
            const w = size.width
            const h = size.height
            ctx.clearRect(0, 0, w, h)

            ctx.strokeStyle = "rgba(255,255,255,0.09)"
            ctx.lineWidth = 1.2
            ctx.beginPath()
            ctx.arc(w * 0.8, h * 0.14, h * 0.85, 0, Math.PI * 2)
            ctx.stroke()

            ctx.strokeStyle = "rgba(255,255,255,0.05)"
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(w * 0.14, h)
            ctx.lineTo(w * 0.56, 0)
            ctx.moveTo(w * 0.3, h)
            ctx.lineTo(w * 0.72, 0)
            ctx.stroke()

            ctx.fillStyle = "rgba(255,255,255,0.05)"
            ctx.beginPath()
            ctx.arc(w * 0.22, h * 0.9, h * 0.44, 0, Math.PI * 2)
            ctx.fill()
          }}
        />
      </View>
    </View>
  )
}

/** 书本是否翻开：右侧面板顶栏据此把「记忆」换成可返回的「书架」。 */
export const memoryBookOpen = signal(false)
/** 顶栏「书架」返回钮的触发器（MemoryManager 挂载时递出 closeBook）。 */
export const memoryBookBack: { current: (() => void) | null } = { current: null }

export default function MemoryManager(props: {
  bot?: () => Bot | undefined
  edge: string
}) {
  const bot = () => props.bot?.()
  const botId = () => bot()?.id ?? ""

  const activeBook = signal<MemoryBookKind | null>(null)
  const bookTransition = signal<{ book: MemoryBookKind; direction: "open" | "close" } | null>(null)

  const items = signal<MemoryItem[] | null>(null)
  const loading = signal(false)
  const error = signal("")
  const query = signal("")

  /** 纯 UI 视图态（置顶 / 隐私锁定，按 id 记录，切助理或离线重置）。 */
  const pinnedIds = signal<Record<string, boolean>>({})
  const lockedIds = signal<Record<string, boolean>>({})
  const menuTarget = signal<MemoryItem | null>(null)
  const menuAnchor = signal<ViewRef | null>(null)
  const menuNodes: Record<string, ViewRef | null> = {}

  const createOpen = signal(false)
  const draft = signal("")
  const newExpiry = signal<ExpiryChoice>("never")
  const creating = signal(false)
  const createError = signal("")

  const editTarget = signal<MemoryItem | null>(null)
  const editDraft = signal("")
  const editExpiry = signal<ExpiryChoice>("keep")
  const saveError = signal("")
  const saving = signal(false)

  const deleteTarget = signal<MemoryItem | null>(null)
  const deleting = signal(false)
  const migrationTarget = signal<MemoryItem | null>(null)
  const migrating = signal(false)

  const soulContent = signal("")
  const soulLoading = signal(false)
  const soulEditOpen = signal(false)
  const soulDraft = signal("")
  const soulSaving = signal(false)
  const soulError = signal("")

  let loadedBotId = ""
  let loadSerial = 0

  const loadMemories = (requestedBotId = botId()) => {
    if (!requestedBotId) {
      ++loadSerial
      items.set([])
      loading.set(false)
      return
    }
    const serial = ++loadSerial
    loading.set(true)
    error.set("")
    const selected = bot()
    const name = selected?.id === requestedBotId ? selected.name : ""
    void (async () => {
      const registered = await settingsCall("agent.register", {
        schema_version: 3,
        agent_id: requestedBotId,
        name,
        client: "ui",
      })
      if (serial !== loadSerial || requestedBotId !== botId()) return
      if (!registered.ok) {
        loading.set(false)
        error.set(registered.error || "登记当前助理失败")
        return
      }
      const r = await settingsCall("memory.list", { agent_id: requestedBotId })
      if (serial !== loadSerial || requestedBotId !== botId()) return
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "读取记忆失败")
        return
      }
      const rows = (r.data as { memories?: MemoryItem[] } | undefined)?.memories
      items.set(Array.isArray(rows) ? rows : [])
    })()
  }

  const refreshSoul = (requestedBotId = botId()) => {
    if (!requestedBotId) {
      soulContent.set("")
      soulLoading.set(false)
      return
    }
    soulLoading.set(true)
    soulError.set("")
    requestSoul(requestedBotId)
  }

  effect(() => {
    const r = soulResult()
    if (!r || r.botId !== botId()) return
    if (!r.ok) {
      soulLoading.set(false)
      if (soulSaving()) {
        soulSaving.set(false)
        soulError.set(r.error || "保存人格底稿失败，请重试。")
      } else {
        soulError.set(r.error || "读取人格底稿失败")
      }
      return
    }
    if (soulSaving()) {
      soulSaving.set(false)
      soulContent.set(soulDraft())
      soulEditOpen.set(false)
      soulError.set("")
      return
    }
    soulLoading.set(false)
    if (typeof r.content === "string") {
      soulContent.set(r.content)
      if (!soulEditOpen()) soulDraft.set(r.content)
    }
  })

  effect(() => {
    const selectedBotId = botId()
    if (!bridgeOnline()) {
      ++loadSerial
      loadedBotId = ""
      items.set(null)
      loading.set(false)
      pinnedIds.set({})
      lockedIds.set({})
      menuTarget.set(null)
      createOpen.set(false)
      editTarget.set(null)
      migrationTarget.set(null)
      soulLoading.set(false)
      soulEditOpen.set(false)
      soulSaving.set(false)
      bookTransition.set(null)
      activeBook.set(null)
      return
    }
    if (selectedBotId !== loadedBotId) {
      loadedBotId = selectedBotId
      ++loadSerial
      bookTransition.set(null)
      activeBook.set(null)
      items.set(null)
      query.set("")
      pinnedIds.set({})
      lockedIds.set({})
      menuTarget.set(null)
      createOpen.set(false)
      editTarget.set(null)
      saveError.set("")
      error.set("")
      deleteTarget.set(null)
      migrationTarget.set(null)
      soulEditOpen.set(false)
      soulSaving.set(false)
      soulError.set("")
      soulContent.set(bot()?.soul ?? "")
      soulDraft.set(bot()?.soul ?? "")
      if (selectedBotId) {
        loadMemories(selectedBotId)
        refreshSoul(selectedBotId)
      } else {
        items.set([])
        loading.set(false)
        soulLoading.set(false)
      }
    }
  })

  const sortedMemories = computed(() =>
    [...(items() ?? [])].sort((a, b) => b.created_at - a.created_at),
  )

  const filteredMemories = computed(() => {
    const q = query().trim().toLowerCase()
    if (!q) return sortedMemories()
    return sortedMemories().filter((m) =>
      m.content.toLowerCase().includes(q) ||
      (m.source_task_title ?? "").toLowerCase().includes(q) ||
      sourceLabel(m).toLowerCase().includes(q),
    )
  })

  const orderedMemories = computed(() => {
    const pins = pinnedIds()
    const list = filteredMemories()
    const pinned: MemoryItem[] = []
    const normal: MemoryItem[] = []
    for (const m of list) {
      if (pins[m.id]) pinned.push(m)
      else normal.push(m)
    }
    return [...pinned, ...normal]
  })

  const estimateMemoryHeight = (m: MemoryItem): number => {
    if (lockedIds()[m.id]) return 176
    const parsed = parseNoteContent(m.content, m.source_task_title)
    const isPin = !!pinnedIds()[m.id]
    const isAssist = !isPin && (m.source === "assistant" || parsed.checklist.length > 0)
    let h = 76
    if (isPin) h += 64
    else if (isAssist) h += 30
    const titleLines = Math.min(2, Math.max(1, Math.ceil(parsed.title.length / 11)))
    h += titleLines * 19
    if (parsed.summary) {
      const sumLines = Math.min(3, Math.max(1, Math.ceil(parsed.summary.length / 13)))
      h += sumLines * 17 + 6
    }
    if (parsed.checklist.length > 0) {
      h += parsed.checklist.length * 20 + (parsed.hasMoreChecklist ? 16 : 0) + 4
    }
    if (m.agent_id === LEGACY) h += 34
    return h
  }

  const memoryColumns = computed(() =>
    splitMasonryColumns(orderedMemories(), estimateMemoryHeight),
  )

  const allSoulBlocks = computed(() => soulBlocks(soulContent()))

  const estimateSoulHeight = (block: { text: string }): number => {
    const parsed = parseNoteContent(block.text)
    let h = 68
    const titleLines = Math.min(2, Math.max(1, Math.ceil(parsed.title.length / 11)))
    h += titleLines * 19
    if (parsed.summary) {
      const sumLines = Math.min(3, Math.max(1, Math.ceil(parsed.summary.length / 13)))
      h += sumLines * 17 + 6
    }
    if (parsed.checklist.length > 0) {
      h += parsed.checklist.length * 20 + (parsed.hasMoreChecklist ? 16 : 0) + 4
    }
    return h
  }

  const soulColumns = computed(() =>
    splitMasonryColumns(allSoulBlocks(), estimateSoulHeight),
  )

  const latestMemoryPreview = computed(() => sortedMemories()[0]?.content.trim() ?? "")
  const soulPreviewText = computed(() => allSoulBlocks()[0]?.text ?? "")

  const togglePin = (id: string) => {
    pinnedIds.update((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const toggleLock = (id: string) => {
    lockedIds.update((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const openCardMenu = (memory: MemoryItem) => {
    menuAnchor.set(menuNodes[memory.id] ?? null)
    menuTarget.set(memory)
  }

  const buildMenuEntries = (memory: MemoryItem): MenuEntry[] => {
    const isPinned = !!pinnedIds()[memory.id]
    const isLocked = !!lockedIds()[memory.id]
    const isLegacy = memory.agent_id === LEGACY
    const entries: MenuEntry[] = [
      { label: isPinned ? "取消置顶" : "置顶", icon: isPinned ? "pin-off" : "pin" },
      { label: isLocked ? "解除锁定" : "隐私锁定", icon: isLocked ? "lock-open" : "lock" },
    ]
    if (isLegacy) {
      entries.push({ label: "迁移到当前助理", icon: "arrow-up-right" })
    } else {
      entries.push({ label: "编辑", icon: "pencil" })
      entries.push({ label: "---", separator: true })
      entries.push({ label: "删除", icon: "trash", danger: true })
    }
    return entries
  }

  const pickCardMenu = (memory: MemoryItem, label: string) => {
    menuTarget.set(null)
    if (label === "置顶" || label === "取消置顶") {
      togglePin(memory.id)
    } else if (label === "隐私锁定" || label === "解除锁定") {
      toggleLock(memory.id)
    } else if (label === "编辑") {
      openEditModal(memory)
    } else if (label === "迁移到当前助理") {
      migrationTarget.set(memory)
    } else if (label === "删除") {
      deleteTarget.set(memory)
    }
  }

  const openCreateModal = () => {
    draft.set("")
    newExpiry.set("never")
    createError.set("")
    createOpen.set(true)
  }

  const create = async () => {
    const id = botId()
    const content = draft().trim()
    if (!id || creating() || !content) return
    creating.set(true)
    createError.set("")
    const result = await settingsCall("memory.create", {
      schema_version: 3,
      agent_id: id,
      content,
      expires_at: newExpiry() === "never" ? null : Date.now() + Number(newExpiry()) * DAY_MS,
      idempotency_key: `memory-create:${id}:${content}`,
      client: "ui",
    })
    creating.set(false)
    if (botId() !== id) return
    if (!result.ok) {
      createError.set(result.error || "写入失败，请重试。")
      return
    }
    createOpen.set(false)
    loadMemories(id)
  }

  const openEditModal = (memory: MemoryItem) => {
    editTarget.set(memory)
    editDraft.set(memory.content)
    editExpiry.set("keep")
    saveError.set("")
  }

  const saveEdit = async () => {
    const memory = editTarget()
    const id = botId()
    if (!memory || !id || saving()) return
    const keepExpired = editExpiry() === "keep" && memory.expires_at != null && memory.expires_at <= Date.now()
    if (keepExpired) {
      saveError.set("这条记忆已过期，请选择新期限或设为永不过期后再保存。")
      return
    }
    const expiresAt = editExpiry() === "keep"
      ? memory.expires_at ?? null
      : editExpiry() === "never"
        ? null
        : Date.now() + Number(editExpiry()) * DAY_MS
    saving.set(true)
    saveError.set("")
    const result = await settingsCall("memory.update", {
      schema_version: 3,
      id: memory.id,
      agent_id: memory.agent_id,
      content: editDraft().trim(),
      expires_at: expiresAt,
      idempotency_key: `memory-update:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    saving.set(false)
    if (botId() !== id) return
    if (!result.ok) {
      saveError.set(result.error || "保存失败，请重试。")
      return
    }
    editTarget.set(null)
    loadMemories(id)
  }

  const remove = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || deleting()) return
    deleting.set(true)
    const result = await settingsCall("memory.delete", {
      schema_version: 3,
      id: memory.id,
      agent_id: memory.agent_id,
      idempotency_key: `memory-delete:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    deleting.set(false)
    if (botId() !== id) return
    deleteTarget.set(null)
    if (!result.ok) {
      error.set(result.error || "删除失败，请重试。")
      return
    }
    if (!(result.data as { deleted?: boolean } | undefined)?.deleted) {
      error.set("这条记忆已不存在，已刷新。")
      loadMemories(id)
      return
    }
    if (editTarget()?.id === memory.id) editTarget.set(null)
    loadMemories(id)
  }

  const migrate = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || migrating() || memory.agent_id !== LEGACY) return
    migrating.set(true)
    const result = await settingsCall("memory.migrate", {
      schema_version: 3,
      id: memory.id,
      agent_id: id,
      idempotency_key: `memory-migrate:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    migrating.set(false)
    if (botId() !== id) return
    migrationTarget.set(null)
    if (!result.ok) {
      error.set(result.error || "迁移失败，请重试。")
      return
    }
    if (!(result.data as { migrated?: boolean } | undefined)?.migrated) {
      error.set("这条共享记忆已不存在或已迁移。")
      loadMemories(id)
      return
    }
    loadMemories(id)
  }

  const openBook = (book: MemoryBookKind) => {
    if (book === "soul" && botId()) refreshSoul(botId())
    if (reduceMotion()) {
      activeBook.set(book)
      return
    }
    bookTransition.set({ book, direction: "open" })
  }

  const closeBook = () => {
    const current = activeBook()
    menuTarget.set(null)
    if (!current || reduceMotion()) {
      activeBook.set(null)
      return
    }
    activeBook.set(null)
    bookTransition.set({ book: current, direction: "close" })
  }

  memoryBookBack.current = closeBook
  effect(() => {
    memoryBookOpen.set(activeBook() !== null)
  })

  const openSoulEditModal = () => {
    soulDraft.set(soulContent())
    soulError.set("")
    soulEditOpen.set(true)
  }

  const commitSoul = () => {
    const id = botId()
    if (!id || soulSaving()) return
    soulSaving.set(true)
    soulError.set("")
    saveSoul(id, soulDraft())
  }

  /** 渲染清单预览行（最多 3 条，超出展示省略号）。 */
  const renderChecklistPreview = (parsed: () => ParsedNoteContent) => (
    <If when={parsed().checklist.length > 0}>
      <View style={{ gap: 5, paddingTop: 1 }}>
        <Each of={parsed().checklist} key={(c) => `${c.done}:${c.text}`}>
          {(c) => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <If
                when={c().done}
                else={
                  <View
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      borderWidth: 1.5,
                      borderColor: "rgba(30,34,42,0.22)",
                      flexShrink: 0,
                    }}
                  />
                }
              >
                <View
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: INK_MAIN,
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Icons name="check" size={9} color="#FFFFFF" strokeWidth={2.8} />
                </View>
              </If>
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 11.5,
                  lineHeight: 16,
                  color: c().done ? INK_FAINT : INK_MAIN,
                  textDecorationLine: c().done ? "line-through" : "none",
                  numberOfLines: 1,
                }}
              >
                {c().text}
              </Text>
            </View>
          )}
        </Each>
        <If when={parsed().hasMoreChecklist}>
          <Text style={{ fontSize: 11, lineHeight: 13, color: INK_FAINT, paddingLeft: 21 }}>
            ……
          </Text>
        </If>
      </View>
    </If>
  )

  /** 渲染双列瀑布流记忆卡片（接收访问器，确保编辑/置顶/锁定实时响应）。 */
  const renderMemoryCard = (item: () => MemoryItem) => {
    const isLocked = () => !!lockedIds()[item().id]
    const isPinned = () => !!pinnedIds()[item().id]
    const isLegacy = () => item().agent_id === LEGACY
    const parsed = () => parseNoteContent(item().content, item().source_task_title)
    const isAssistantCard = () => !isPinned() && (item().source === "assistant" || parsed().checklist.length > 0)
    const expired = () => isExpired(item())

    const sourceBadge = () => {
      const m = item()
      if (m.agent_id === LEGACY) {
        return (
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: "#FEF3C7",
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#92400E" }}>历史共享</Text>
          </View>
        )
      }
      if (m.source === "user") {
        return (
          <View
            style={{
              paddingHorizontal: 11,
              paddingVertical: 5,
              borderRadius: 999,
              backgroundColor: INK_MAIN,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: "#FFFFFF" }}>手动记录</Text>
          </View>
        )
      }
      if (m.source === "assistant") {
        return (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                backgroundColor: INK_MAIN,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icons name="sparkles" size={12} color="#FFFFFF" />
            </View>
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 4.5,
                borderRadius: 999,
                backgroundColor: "#F3F4F6",
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: INK_MAIN }}>助理记录</Text>
            </View>
          </View>
        )
      }
      return (
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 4.5,
            borderRadius: 999,
            backgroundColor: "#F3F4F6",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: INK_MAIN }}>记忆</Text>
        </View>
      )
    }

    const renderUnlockedBody = () => (
      <View style={{ width: "100%" }}>
        {/* B. 置顶精选卡顶部深色几何封面 */}
        <If when={isPinned()}>
          <PinnedCoverBanner />
        </If>

        <View style={{ padding: 13, gap: 8 }}>
          {/* C. 助理 / 清单卡顶行助理头像 */}
          <If when={isAssistantCard()}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingRight: 52,
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  overflow: "hidden",
                  backgroundColor: "#F3F4F6",
                  borderWidth: 1,
                  borderColor: "rgba(0,0,0,0.06)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <If when={bot()}>
                  {(b) => <Avatar look={b()} size={24} />}
                </If>
              </View>
            </View>
          </If>

          {/* 标题：未置顶且非助理头像卡时右留白避让右上 ⋮ */}
          <View style={{ paddingRight: !isPinned() && !isAssistantCard() ? 24 : 0 }}>
            <Text
              style={{
                fontSize: 14,
                lineHeight: 19,
                fontWeight: "700",
                letterSpacing: -0.2,
                color: INK_MAIN,
                numberOfLines: 2,
              }}
            >
              {parsed().title}
            </Text>
          </View>

          <If when={parsed().summary !== ""}>
            <Text
              style={{
                fontSize: 12,
                lineHeight: 17,
                color: INK_MUTED,
                numberOfLines: 3,
              }}
            >
              {parsed().summary}
            </Text>
          </If>

          {renderChecklistPreview(parsed)}

          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 6,
              paddingTop: 2,
            }}
          >
            {sourceBadge()}
            <If when={expired()}>
              <View
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: 999,
                  backgroundColor: "#FEE2E2",
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: "#B91C1C" }}>已过期</Text>
              </View>
            </If>
          </View>

          <Text style={{ fontSize: 11, lineHeight: 15, color: INK_FAINT }}>
            {formatNoteDate(item().created_at)}
          </Text>
        </View>
      </View>
    )

    return (
      <View
        style={{
          position: "relative",
          borderRadius: 18,
          backgroundColor: "#FFFFFF",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.05)",
          boxShadow: "0 2px 10px -6px rgba(0,0,0,0.08)",
          overflow: "hidden",
        }}
      >
        <If
          when={isLocked()}
          else={
            <>
              <If
                when={isLegacy()}
                else={
                  <Button
                    accessibilityLabel={`编辑记忆：${parsed().title}`}
                    onPress={() => openEditModal(item())}
                    style={{
                      width: "100%",
                      alignItems: "stretch",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ backgroundColor: "#FAFAFB" }}
                    activeStyle={{ transform: [{ scale: 0.985 }] }}
                    focusStyle={{ boxShadow: FOCUS_RING }}
                  >
                    {renderUnlockedBody()}
                  </Button>
                }
              >
                <View style={{ width: "100%", alignItems: "stretch" }}>
                  {renderUnlockedBody()}
                  <View style={{ paddingHorizontal: 13, paddingBottom: 13 }}>
                    <StyledButton
                      label="迁移到当前助理"
                      variant={2}
                      size="sm"
                      onPress={() => migrationTarget.set(item())}
                    />
                  </View>
                </View>
              </If>

              {/* 置顶态左上取消置顶钮（兄弟节点，不嵌套 Button） */}
              <If when={isPinned()}>
                <Button
                  accessibilityLabel="取消置顶"
                  onPress={() => togglePin(item().id)}
                  style={{
                    position: "absolute",
                    top: 10,
                    left: 10,
                    zIndex: 2,
                    width: 28,
                    height: 28,
                    borderRadius: 999,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "rgba(0,0,0,0.28)",
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={{ backgroundColor: "rgba(0,0,0,0.45)" }}
                  activeStyle={{ transform: [{ scale: 0.94 }] }}
                  focusStyle={{ boxShadow: FOCUS_RING }}
                >
                  <Icons name="pin" size={14} color="#FFFFFF" />
                </Button>
              </If>

              {/* 右上轻置顶 + 更多菜单钮 */}
              <View
                style={{
                  position: "absolute",
                  top: 10,
                  right: 8,
                  zIndex: 2,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <If when={!isPinned() && isAssistantCard()}>
                  <Button
                    accessibilityLabel="置顶记忆"
                    onPress={() => togglePin(item().id)}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 999,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: "transparent",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
                    activeStyle={{ transform: [{ scale: 0.94 }] }}
                    focusStyle={{ boxShadow: FOCUS_RING }}
                  >
                    <Icons name="pin" size={13} color="rgba(30,34,42,0.45)" />
                  </Button>
                </If>
                <View ref={(node) => { menuNodes[item().id] = node }}>
                  <Button
                    accessibilityLabel="更多操作"
                    onPress={() => openCardMenu(item())}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 999,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: isPinned() ? "rgba(0,0,0,0.28)" : "transparent",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{
                      backgroundColor: isPinned() ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.06)",
                    }}
                    activeStyle={{ transform: [{ scale: 0.94 }] }}
                    focusStyle={{ boxShadow: FOCUS_RING }}
                  >
                    <Icons
                      name="ellipsis-vertical"
                      size={14}
                      color={isPinned() ? "#FFFFFF" : "rgba(30,34,42,0.48)"}
                    />
                  </Button>
                </View>
              </View>
            </>
          }
        >
          {/* A. 隐私锁定态卡 */}
          <Button
            accessibilityLabel="已锁定的记忆，点击解锁"
            onPress={() => toggleLock(item().id)}
            style={{
              width: "100%",
              minHeight: 176,
              padding: 14,
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: "#FAFAFB" }}
            activeStyle={{ transform: [{ scale: 0.985 }] }}
            focusStyle={{ boxShadow: FOCUS_RING }}
          >
            <View
              accessibilityElementsHidden
              style={{
                position: "absolute",
                top: 14,
                right: 14,
                bottom: 14,
                left: 14,
                gap: 11,
                opacity: 0.56,
                filter: "blur(6px)",
                pointerEvents: "none",
              }}
            >
              <View style={{ width: "44%", height: 12, borderRadius: 6, backgroundColor: "#D1D5DB" }} />
              <View style={{ width: "92%", height: 14, borderRadius: 7, backgroundColor: "#CBD5E1" }} />
              <View style={{ width: "76%", height: 12, borderRadius: 6, backgroundColor: "#E2E8F0" }} />
              <View style={{ width: 64, height: 22, borderRadius: 999, backgroundColor: "#D1D5DB", marginTop: 4 }} />
              <View style={{ width: "54%", height: 10, borderRadius: 5, backgroundColor: "#E5E7EB", marginTop: 2 }} />
            </View>
            <View style={{ alignItems: "center", justifyContent: "center", gap: 8 }}>
              <ShieldLockEmblem />
              <Text style={{ fontSize: 15, fontWeight: "700", letterSpacing: -0.2, color: INK_MAIN }}>
                已锁定
              </Text>
            </View>
          </Button>
          <View
            ref={(node) => { menuNodes[item().id] = node }}
            style={{ position: "absolute", top: 10, right: 8, zIndex: 2 }}
          >
            <Button
              accessibilityLabel="更多操作"
              onPress={() => openCardMenu(item())}
              style={{
                width: 26,
                height: 26,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "transparent",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
              activeStyle={{ transform: [{ scale: 0.94 }] }}
              focusStyle={{ boxShadow: FOCUS_RING }}
            >
              <Icons name="ellipsis-vertical" size={14} color="rgba(30,34,42,0.42)" />
            </Button>
          </View>
        </If>
      </View>
    )
  }

  /** 人格底稿单张纯白圆角卡（同款瀑布流视觉，点击卡片直接编辑底稿）。 */
  const renderSoulCard = (block: () => { id: string; text: string; order: number }) => {
    const parsed = () => parseNoteContent(block().text)
    const isCore = () => block().order === 0
    return (
      <Button
        accessibilityLabel={`编辑人格底稿：${parsed().title}`}
        onPress={openSoulEditModal}
        style={{
          borderRadius: 18,
          backgroundColor: "#FFFFFF",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.05)",
          boxShadow: "0 2px 10px -6px rgba(0,0,0,0.08)",
          padding: 13,
          gap: 8,
          alignItems: "stretch",
          ...MOTION_FEEDBACK,
        }}
        hoverStyle={{ backgroundColor: "#FAFAFB" }}
        activeStyle={{ transform: [{ scale: 0.985 }] }}
        focusStyle={{ boxShadow: FOCUS_RING }}
      >
        <Text
          style={{
            fontSize: 14,
            lineHeight: 19,
            fontWeight: "700",
            letterSpacing: -0.2,
            color: INK_MAIN,
            numberOfLines: 2,
          }}
        >
          {parsed().title}
        </Text>

        <If when={parsed().summary !== ""}>
          <Text
            style={{
              fontSize: 12,
              lineHeight: 17,
              color: INK_MUTED,
              numberOfLines: 4,
            }}
          >
            {parsed().summary}
          </Text>
        </If>

        {renderChecklistPreview(parsed)}

        <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 2 }}>
          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 4.5,
              borderRadius: 999,
              backgroundColor: isCore() ? INK_MAIN : "#F3F4F6",
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: isCore() ? "#FFFFFF" : INK_MAIN,
              }}
            >
              {isCore() ? "核心设定" : `原则 #${block().order + 1}`}
            </Text>
          </View>
        </View>
      </Button>
    )
  }

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={!bridgeOnline()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={22} color="rgba(0,0,0,0.32)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>记忆不可用</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
            连接本机 pally 后，可翻开当前助理的长期记忆与人格底稿。
          </Text>
        </View>
      </If>

      <If when={bridgeOnline() && !bot()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={22} color="rgba(0,0,0,0.32)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>先选择一个助理</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
            每个助理各有自己的记忆书架，长期记忆与人格底稿不会混在一起。
          </Text>
        </View>
      </If>

      {/* 转场：3D 翻书开合动画 */}
      <If when={bridgeOnline() && !!bot() ? bookTransition() : null}>
        {(t) => (
          <BookOpenStage
            book={t().book}
            direction={t().direction}
            memoryCount={loading() && items() === null ? "…" : `${items()?.length ?? 0} 条记录`}
            soulCount={soulLoading() ? "…" : soulContent().trim().length > 0 ? `${soulContent().trim().length} 字` : "空白"}
            onDone={() => {
              const cur = bookTransition()
              bookTransition.set(null)
              if (cur?.direction === "open") activeBook.set(cur.book)
              else activeBook.set(null)
            }}
          />
        )}
      </If>

      {/* 阶段 1：亚克力书架（任选一本翻开） */}
      <If when={bridgeOnline() && !!bot() && bookTransition() === null && activeBook() === null}>
        <MemoryBookshelf
          botName={() => bot()?.name ?? "当前助理"}
          memoryCount={() => items()?.length ?? 0}
          latestPreview={() => latestMemoryPreview()}
          memoryLoading={() => loading() && items() === null}
          soulChars={() => soulContent().trim().length}
          soulPreview={() => soulPreviewText()}
          soulLoading={() => soulLoading()}
          onSelect={openBook}
        />
      </If>

      {/* 阶段 2A：长期记忆（浅灰画布 + 双列纯白圆角瀑布流卡片 + 通用搜索与弹窗） */}
      <If when={bridgeOnline() && !!bot() && bookTransition() === null && activeBook() === "memory"}>
        <View style={{ flex: 1, minHeight: 0, gap: 8, paddingTop: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12 }}>
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 13, fontWeight: "600", color: INK_MAIN }}>
              {`长期记忆 · ${filteredMemories().length}`}
            </Text>
            <StyledButton label="刷新" icon="rotate-ccw" iconOnly variant={2} size="sm" onPress={() => loadMemories()} />
            <StyledButton label="新建" icon="plus" variant={0} size="sm" onPress={openCreateModal} />
          </View>

          <View style={{ paddingHorizontal: 12 }}>
            <KitInput
              value={() => query()}
              onChange={(v) => query.set(v)}
              placeholder="搜索记忆…"
            />
          </View>

          <View
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: CANVAS_BG,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              overflow: "hidden",
            }}
          >
            <ScrollShadow
              style={{ flex: 1, minHeight: 0 }}
              edge={CANVAS_BG}
              scrollbar={false}
              contentStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 18, gap: 12 }}
            >
              <If when={loading() && items() === null}>
                <Text style={{ paddingVertical: 32, textAlign: "center", fontSize: 12, color: INK_MUTED }}>
                  正在读取记忆…
                </Text>
              </If>

              <If when={!loading() && error() !== ""}>
                <View
                  style={{
                    borderRadius: 14,
                    backgroundColor: "#FDF2F0",
                    borderWidth: 1,
                    borderColor: "rgba(180,35,24,0.16)",
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 12, lineHeight: 17, color: INK_DANGER }}>{error()}</Text>
                  <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                    <StyledButton label="重试" variant={2} size="sm" onPress={() => loadMemories()} />
                  </View>
                </View>
              </If>

              <If when={(!loading() || items() !== null) && orderedMemories().length === 0}>
                <View style={{ paddingVertical: 48, alignItems: "center", gap: 8 }}>
                  <Icons name={query().trim() ? "search" : "book-open"} size={20} color="rgba(0,0,0,0.26)" />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: INK_MAIN }}>
                    {query().trim() ? "没有找到匹配的记忆" : "还没有记忆卡片"}
                  </Text>
                  <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
                    {query().trim() ? "试试换个关键词，或清空搜索。" : "点右上角「新建」添加，或对助理说「记住……」。"}
                  </Text>
                  <If when={!query().trim()}>
                    <StyledButton label="新建记忆" icon="plus" variant={0} size="sm" onPress={openCreateModal} />
                  </If>
                </View>
              </If>

              <If when={orderedMemories().length > 0}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
                    <Each of={memoryColumns().left} key={(m) => m.id}>
                      {(m) => renderMemoryCard(m)}
                    </Each>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
                    <Each of={memoryColumns().right} key={(m) => m.id}>
                      {(m) => renderMemoryCard(m)}
                    </Each>
                  </View>
                </View>
              </If>
            </ScrollShadow>
          </View>
        </View>
      </If>

      {/* 阶段 2B：人格底稿（浅灰画布 + 双列纯白圆角瀑布流卡片 + 通用弹窗编辑） */}
      <If when={bridgeOnline() && !!bot() && bookTransition() === null && activeBook() === "soul"}>
        <View style={{ flex: 1, minHeight: 0, gap: 8, paddingTop: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12 }}>
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 13, fontWeight: "600", color: INK_MAIN }}>
              {`人格底稿 · ${soulContent().trim().length} 字`}
            </Text>
            <StyledButton label="刷新" icon="rotate-ccw" iconOnly variant={2} size="sm" onPress={() => refreshSoul()} />
            <StyledButton label="编辑" icon="pencil" variant={0} size="sm" onPress={openSoulEditModal} />
          </View>

          <View
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: CANVAS_BG,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
              overflow: "hidden",
            }}
          >
            <ScrollShadow
              style={{ flex: 1, minHeight: 0 }}
              edge={CANVAS_BG}
              scrollbar={false}
              contentStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 18, gap: 12 }}
            >
              <If when={soulError() !== "" && !soulEditOpen()}>
                <View
                  style={{
                    borderRadius: 14,
                    backgroundColor: "#FDF2F0",
                    borderWidth: 1,
                    borderColor: "rgba(180,35,24,0.16)",
                    padding: 10,
                  }}
                >
                  <Text style={{ fontSize: 11.5, lineHeight: 16, color: INK_DANGER }}>{soulError()}</Text>
                </View>
              </If>

              <If when={soulLoading() && !soulContent().trim()}>
                <Text style={{ paddingVertical: 32, textAlign: "center", fontSize: 12, color: INK_MUTED }}>
                  正在读取人格底稿…
                </Text>
              </If>

              <If when={!soulLoading() && !soulContent().trim()}>
                <View style={{ paddingVertical: 48, alignItems: "center", gap: 8 }}>
                  <Icons name="file-text" size={20} color="rgba(0,0,0,0.26)" />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: INK_MAIN }}>还没有人格底稿</Text>
                  <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
                    写下它的性格、口吻和边界，每次对话前都会先翻看。
                  </Text>
                  <StyledButton label="写下底稿" icon="pencil" variant={0} size="sm" onPress={openSoulEditModal} />
                </View>
              </If>

              <If when={allSoulBlocks().length > 0}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
                    <Each of={soulColumns().left} key={(b) => b.id}>
                      {(b) => renderSoulCard(b)}
                    </Each>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
                    <Each of={soulColumns().right} key={(b) => b.id}>
                      {(b) => renderSoulCard(b)}
                    </Each>
                  </View>
                </View>
              </If>
            </ScrollShadow>
          </View>
        </View>
      </If>

      {/* 卡片更多操作菜单：复用 KitPopover + MenuBody */}
      <KitPopover
        open={() => menuTarget() !== null}
        anchor={() => menuAnchor()}
        width={164}
        placement="bottom"
        align="end"
        offset={6}
        onClose={() => menuTarget.set(null)}
      >
        <If when={menuTarget()}>
          {(target) => (
            <MenuBody
              width={164}
              items={buildMenuEntries(target())}
              picked={() => ""}
              onPick={(label) => pickCardMenu(target(), label)}
            />
          )}
        </If>
      </KitPopover>

      {/* 通用弹窗：新建长期记忆 */}
      <Modal open={() => createOpen()} onClose={() => createOpen.set(false)} width={400} padding={20}>
        <View style={{ width: "100%", gap: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: "600" }}>新建记忆</Text>
          <KitInput
            multiline
            value={() => draft()}
            onChange={(value) => draft.set(value)}
            placeholder="写下想让助理长期记住的内容…"
          />
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)" }}>过期设置</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={CREATE_EXPIRY_OPTIONS} key={(option) => option.id}>
                {(option) => (
                  <StyledButton
                    label={option().label}
                    variant={newExpiry() === option().id ? 0 : 2}
                    size="sm"
                    onPress={() => newExpiry.set(option().id)}
                  />
                )}
              </Each>
            </View>
          </View>
          <If when={createError() !== ""}>
            <Text style={{ fontSize: 12, lineHeight: 16, color: INK_DANGER }}>{createError()}</Text>
          </If>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 2 }}>
            <StyledButton label="取消" variant={2} size="sm" onPress={() => createOpen.set(false)} />
            <StyledButton
              label={creating() ? "保存中…" : "保存"}
              icon="check"
              variant={0}
              size="sm"
              disabled={() => creating() || !draft().trim()}
              onPress={() => void create()}
            />
          </View>
        </View>
        <View style={{ position: "absolute", top: 14, right: 14, zIndex: 10 }}>
          <CloseButton label="关闭" onPress={() => createOpen.set(false)} />
        </View>
      </Modal>

      {/* 通用弹窗：编辑长期记忆 */}
      <Modal open={() => editTarget() !== null} onClose={() => editTarget.set(null)} width={400} padding={20}>
        <View style={{ width: "100%", gap: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: "600" }}>编辑记忆</Text>
          <KitInput
            multiline
            value={() => editDraft()}
            onChange={(value) => editDraft.set(value)}
            placeholder="记忆内容"
          />
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)" }}>过期设置</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Each of={EDIT_EXPIRY_OPTIONS} key={(option) => option.id}>
                {(option) => (
                  <StyledButton
                    label={option().label}
                    variant={editExpiry() === option().id ? 0 : 2}
                    size="sm"
                    onPress={() => {
                      editExpiry.set(option().id)
                      saveError.set("")
                    }}
                  />
                )}
              </Each>
            </View>
          </View>
          <If when={!!editTarget() && isExpired(editTarget()!)}>
            <Text style={{ fontSize: 11.5, lineHeight: 16, color: INK_DANGER }}>
              此记忆已过期，不会再被检索。保存时请选择新期限或「永不过期」以重新启用。
            </Text>
          </If>
          <If when={saveError() !== ""}>
            <Text style={{ fontSize: 12, lineHeight: 16, color: INK_DANGER }}>{saveError()}</Text>
          </If>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 2 }}>
            <StyledButton label="取消" variant={2} size="sm" onPress={() => editTarget.set(null)} />
            <StyledButton
              label={saving() ? "保存中…" : "保存修改"}
              icon="check"
              variant={0}
              size="sm"
              disabled={() => saving() || !editDraft().trim()}
              onPress={() => void saveEdit()}
            />
          </View>
        </View>
        <View style={{ position: "absolute", top: 14, right: 14, zIndex: 10 }}>
          <CloseButton label="关闭" onPress={() => editTarget.set(null)} />
        </View>
      </Modal>

      {/* 通用弹窗：编辑人格底稿 */}
      <Modal open={() => soulEditOpen()} onClose={() => soulEditOpen.set(false)} width={420} padding={20}>
        <View style={{ width: "100%", gap: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: "600" }}>编辑人格底稿</Text>
          <KitInput
            multiline
            value={() => soulDraft()}
            onChange={(next) => soulDraft.set(next)}
            placeholder="它是个什么样的助理？说话风格、做事习惯、你希望它记住的原则（空行分段会自动拆成多张卡片）"
          />
          <If when={soulError() !== ""}>
            <Text style={{ fontSize: 12, lineHeight: 16, color: INK_DANGER }}>{soulError()}</Text>
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 2 }}>
            <Text style={{ flex: 1, fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
              助理也会随你的反馈往这里追加调整
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <StyledButton label="取消" variant={2} size="sm" onPress={() => soulEditOpen.set(false)} />
              <StyledButton
                label={soulSaving() ? "保存中…" : "保存底稿"}
                icon="check"
                variant={0}
                size="sm"
                disabled={() => soulSaving()}
                onPress={commitSoul}
              />
            </View>
          </View>
        </View>
        <View style={{ position: "absolute", top: 14, right: 14, zIndex: 10 }}>
          <CloseButton label="关闭" onPress={() => soulEditOpen.set(false)} />
        </View>
      </Modal>

      <AlertDialog
        open={() => deleteTarget() !== null}
        onOpenChange={(open) => { if (!open) deleteTarget.set(null) }}
        heading="删除这条记忆？"
        body="删除会永久移除当前助理的这条记忆。历史共享记忆请先迁移到当前助理后再编辑或删除。"
        cancel="取消"
        confirm={deleting() ? "删除中…" : "删除"}
        confirmVariant={3}
        status="danger"
        onConfirm={() => {
          const target = deleteTarget()
          if (target) void remove(target)
        }}
      />
      <AlertDialog
        open={() => migrationTarget() !== null}
        onOpenChange={(open) => { if (!open) migrationTarget.set(null) }}
        heading="迁移这条共享记忆？"
        body="迁移后，这条内容将从共享区转归当前助理；其他助理将不再看到它。"
        cancel="取消"
        confirm={migrating() ? "迁移中…" : "迁移到当前助理"}
        confirmVariant={0}
        onConfirm={() => {
          const target = migrationTarget()
          if (target) void migrate(target)
        }}
      />
    </View>
  )
}

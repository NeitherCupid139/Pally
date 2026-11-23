// MemoryManager —— 当前助理的记忆手帐架（长期记忆 + 人格底稿）。
//
// 设计取舍：
// - 定制手帐区：亚克力书架选本 + 3D 翻书开合动画 + 纯净细方格纸内页，每页最多贴 6 张
//   克制的中性纸质便签（微倾角 + 哑光半透明胶带，无卡通配色或自动塞 emoji），贴满 6 张换页；
// - 通用组件区：搜索框（KitInput）、新建/编辑记忆与编辑人格底稿统一走通用 Modal +
//   CloseButton + StyledButton，删除/迁移走通用 AlertDialog；
// - 全部读写严格走真实 CLI 桥：`memory.list` / `create` / `update` / `delete` /
//   `migrate` 以及 `requestSoul` / `saveSoul` / `soulResult`。
import {
  PanResponder,
  Text,
  View,
  announce,
  computed,
  createAnimatedValue,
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
import {
  StickerFace,
  StickerPicker,
  type StickerEmoji,
} from "../../../components/src/kit/sticker"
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
import {
  BookOpenStage,
  DotGridBackdrop,
  MemoryBookshelf,
  WashiTape,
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
/** 每页贴满 6 张便签，超过自动换页。 */
const PAGE_SIZE = 6
const LEGACY = "legacy_shared"
const INK_MAIN = "#1C1B19"
const INK_MUTED = "rgba(28,27,25,0.52)"
const INK_FAINT = "rgba(28,27,25,0.38)"
const INK_DANGER = "#A12D24"
const SWIPE_COMMIT = 56
const WHEEL_COMMIT = 48
const WHEEL_COOLDOWN = 520

/** 日系文具中性纸张色板（纯白 / 棉纸 / 暖灰 / 淡石 / 浅牛皮白）+ 哑光半透明胶带。 */
const PAPER_THEMES = [
  { bg: "#FFFFFF", border: "rgba(0,0,0,0.08)", tape: "rgba(216,212,202,0.62)" },
  { bg: "#FAF8F3", border: "rgba(0,0,0,0.08)", tape: "rgba(196,204,212,0.56)" },
  { bg: "#F5F4F0", border: "rgba(0,0,0,0.08)", tape: "rgba(214,204,190,0.60)" },
  { bg: "#F7F8FA", border: "rgba(0,0,0,0.08)", tape: "rgba(208,210,206,0.58)" },
  { bg: "#FDFCF9", border: "rgba(0,0,0,0.08)", tape: "rgba(210,206,198,0.60)" },
] as const

/** 极克制的微倾角（±0.4° ~ ±0.9°）：有纸张手贴感但不显得凌乱卡通。 */
const NOTE_TILTS = [-0.85, 0.7, -0.55, 0.8, -0.4, 0.6] as const
const TAPE_TILTS = [-1.8, 1.5, -1.1, 1.7, -1.3] as const

/** 贴纸盒仅作用户主动点选加贴（默认页面干净不乱塞 emoji）。 */
const JOURNAL_STICKERS: StickerEmoji[] = [
  { e: "📌", label: "图钉" }, { e: "📎", label: "回形针" }, { e: "🔖", label: "书签" },
  { e: "✦", label: "星标" }, { e: "☕️", label: "咖啡" }, { e: "🌿", label: "枝叶" },
  { e: "🌙", label: "月亮" }, { e: "✨", label: "星芒" }, { e: "✉️", label: "信笺" },
  { e: "📷", label: "胶片" }, { e: "🏷️", label: "标签" }, { e: "🗓️", label: "日程" },
]

function hashString(input: string): number {
  let h = 0
  for (let i = 0; i < input.length; i++) h = (h * 31 + input.charCodeAt(i)) | 0
  return Math.abs(h)
}

function stickyVisual(key: string) {
  const h = hashString(key)
  return {
    theme: PAPER_THEMES[h % PAPER_THEMES.length],
    tilt: NOTE_TILTS[h % NOTE_TILTS.length],
    tapeTilt: TAPE_TILTS[(h >> 2) % TAPE_TILTS.length],
  }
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

function expiryLabel(memory: MemoryItem): string {
  if (memory.expires_at == null) return "永不过期"
  if (memory.expires_at <= Date.now()) return "已过期"
  return `到期 ${msgTime(memory.expires_at)}`
}

function soulBlocks(text: string): { id: string; text: string }[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  return trimmed
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, index) => ({
      id: `soul-${index}-${chunk.slice(0, 12)}`,
      text: chunk,
    }))
}

/** 把最多 6 张便签两两轻微错落成对（右列下错 7pt，克制自然）。 */
function pairItems<T>(list: T[]): { key: string; left: T; right?: T; staggerRight: boolean }[] {
  const pairs: { key: string; left: T; right?: T; staggerRight: boolean }[] = []
  for (let i = 0; i < list.length; i += 2) {
    pairs.push({
      key: `row-${i}`,
      left: list[i],
      right: list[i + 1],
      staggerRight: (i / 2) % 2 === 0,
    })
  }
  return pairs
}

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
  const page = signal(0)
  const soulPage = signal(0)

  const stickerOpen = signal(false)
  const stickerAnchor: { current: ViewRef | null } = { current: null }
  const pageStickers = signal<Record<string, string[]>>({})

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
      page.set(0)
      soulPage.set(0)
      createOpen.set(false)
      editTarget.set(null)
      saveError.set("")
      error.set("")
      deleteTarget.set(null)
      migrationTarget.set(null)
      stickerOpen.set(false)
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

  const totalMemoryPages = computed(() => Math.max(1, Math.ceil(filteredMemories().length / PAGE_SIZE)))
  const safeMemoryPage = computed(() => Math.min(page(), totalMemoryPages() - 1))
  const currentMemorySlice = computed(() => {
    const start = safeMemoryPage() * PAGE_SIZE
    return filteredMemories().slice(start, start + PAGE_SIZE)
  })
  const memoryPairs = computed(() => pairItems(currentMemorySlice()))

  const allSoulBlocks = computed(() => soulBlocks(soulContent()))
  const totalSoulPages = computed(() => Math.max(1, Math.ceil(allSoulBlocks().length / PAGE_SIZE)))
  const safeSoulPage = computed(() => Math.min(soulPage(), totalSoulPages() - 1))
  const currentSoulSlice = computed(() => {
    const start = safeSoulPage() * PAGE_SIZE
    return allSoulBlocks().slice(start, start + PAGE_SIZE)
  })
  const soulPairs = computed(() => pairItems(currentSoulSlice()))

  const latestMemoryPreview = computed(() => sortedMemories()[0]?.content.trim() ?? "")
  const soulPreviewText = computed(() => allSoulBlocks()[0]?.text ?? "")

  const currentStickerKey = computed(() =>
    activeBook() === "soul" ? `soul:${safeSoulPage()}` : `memory:${safeMemoryPage()}`,
  )
  const currentStickers = computed(() => pageStickers()[currentStickerKey()] ?? [])

  const toggleSticker = (emoji: string) => {
    const key = currentStickerKey()
    pageStickers.update((prev) => {
      const list = prev[key] ?? []
      if (list.includes(emoji)) return { ...prev, [key]: list.filter((e) => e !== emoji) }
      return { ...prev, [key]: [...list.slice(-5), emoji] }
    })
    stickerOpen.set(false)
  }

  const removeSticker = (emoji: string) => {
    const key = currentStickerKey()
    pageStickers.update((prev) => ({
      ...prev,
      [key]: (prev[key] ?? []).filter((e) => e !== emoji),
    }))
  }

  const goPrevPage = () => {
    if (activeBook() === "soul") {
      if (safeSoulPage() > 0) {
        soulPage.set(safeSoulPage() - 1)
        announce(`翻到第 ${safeSoulPage()} 页`)
      }
      return
    }
    if (safeMemoryPage() > 0) {
      page.set(safeMemoryPage() - 1)
      announce(`翻到第 ${safeMemoryPage()} 页`)
    }
  }
  const goNextPage = () => {
    if (activeBook() === "soul") {
      if (safeSoulPage() + 1 < totalSoulPages()) {
        soulPage.set(safeSoulPage() + 1)
        announce(`翻到第 ${safeSoulPage() + 2} 页`)
      }
      return
    }
    if (safeMemoryPage() + 1 < totalMemoryPages()) {
      page.set(safeMemoryPage() + 1)
      announce(`翻到第 ${safeMemoryPage() + 2} 页`)
    }
  }
  const hasPrevPage = () => (activeBook() === "soul" ? safeSoulPage() > 0 : safeMemoryPage() > 0)
  const hasNextPage = () =>
    activeBook() === "soul"
      ? safeSoulPage() + 1 < totalSoulPages()
      : safeMemoryPage() + 1 < totalMemoryPages()

  const shift = createAnimatedValue(0)
  const settleShift = () => {
    if (reduceMotion()) shift.set(0)
    else void shift.spring(0, { damping: 30, stiffness: 320 })
  }
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_e, gs) =>
      Math.abs(gs.dx) > 10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
    onPanResponderMove: (_e, gs) => {
      const canTurn = gs.dx < 0 ? hasNextPage() : hasPrevPage()
      shift.set(canTurn ? gs.dx * 0.85 : gs.dx * 0.18)
    },
    onPanResponderRelease: (_e, gs) => {
      const flick = Math.abs(gs.vx) > 0.45
      const far = Math.abs(gs.dx) > SWIPE_COMMIT
      if (gs.dx < 0 && (far || flick)) goNextPage()
      else if (gs.dx > 0 && (far || flick)) goPrevPage()
      settleShift()
    },
    onPanResponderTerminate: settleShift,
  })

  let wheelAcc = 0
  let wheelLockedUntil = 0
  let wheelReset: ReturnType<typeof setTimeout> | null = null
  const onWheel = (event: { delta: { x: number; y: number } }) => {
    if (Math.abs(event.delta.x) <= Math.abs(event.delta.y)) return
    const now = Date.now()
    if (now < wheelLockedUntil) return
    wheelAcc += event.delta.x
    if (wheelReset !== null) clearTimeout(wheelReset)
    wheelReset = setTimeout(() => {
      wheelAcc = 0
      wheelReset = null
    }, 260)
    if (Math.abs(wheelAcc) < WHEEL_COMMIT) return
    if (wheelAcc > 0) goNextPage()
    else goPrevPage()
    wheelAcc = 0
    wheelLockedUntil = now + WHEEL_COOLDOWN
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
    page.set(0)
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
    stickerOpen.set(false)
    if (!current || reduceMotion()) {
      activeBook.set(null)
      return
    }
    activeBook.set(null)
    bookTransition.set({ book: current, direction: "close" })
  }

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

  /** 克制的中性纸质便签：微倾角 + 哑光半透明纸胶带 + 干净排版。 */
  const renderStickyNote = (memory: MemoryItem) => {
    const vis = stickyVisual(memory.id)
    return (
      <View
        style={{
          position: "relative",
          borderRadius: 4,
          backgroundColor: vis.theme.bg,
          borderWidth: 1,
          borderColor: vis.theme.border,
          paddingHorizontal: 11,
          paddingTop: 12,
          paddingBottom: 10,
          gap: 6,
          boxShadow: "0 1px 2px rgba(0,0,0,0.05), 0 6px 16px -10px rgba(0,0,0,0.16)",
          transform: [{ rotate: `${vis.tilt}deg` }],
        }}
      >
        <WashiTape color={vis.theme.tape} tilt={vis.tapeTilt} width={40} />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
          <Text style={{ fontSize: 9.5, fontWeight: "500", letterSpacing: 0.2, color: INK_FAINT }}>
            {sourceLabel(memory)}
          </Text>
          <If when={memory.agent_id !== LEGACY}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 0 }}>
              <StyledButton
                label="编辑"
                icon="pencil"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => openEditModal(memory)}
              />
              <StyledButton
                label="删除"
                icon="trash"
                iconOnly
                variant={4}
                size="sm"
                onPress={() => deleteTarget.set(memory)}
              />
            </View>
          </If>
        </View>

        <Text style={{ fontSize: 12.5, lineHeight: 19, color: INK_MAIN }}>
          {memory.content}
        </Text>

        <Text style={{ fontSize: 9, lineHeight: 13, color: isExpired(memory) ? INK_DANGER : INK_FAINT }}>
          {`${msgTime(memory.created_at)} · ${expiryLabel(memory)}`}
        </Text>

        <If when={memory.agent_id === LEGACY}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingTop: 2 }}>
            <StyledButton label="迁移到当前助理" variant={2} size="sm" onPress={() => migrationTarget.set(memory)} />
          </View>
        </If>
      </View>
    )
  }

  /** 人格底稿单张纸质便签。 */
  const renderSoulNote = (block: { id: string; text: string }) => {
    const vis = stickyVisual(block.id)
    return (
      <View
        style={{
          position: "relative",
          borderRadius: 4,
          backgroundColor: vis.theme.bg,
          borderWidth: 1,
          borderColor: vis.theme.border,
          paddingHorizontal: 11,
          paddingTop: 13,
          paddingBottom: 11,
          boxShadow: "0 1px 2px rgba(0,0,0,0.05), 0 6px 16px -10px rgba(0,0,0,0.16)",
          transform: [{ rotate: `${vis.tilt}deg` }],
        }}
      >
        <WashiTape color={vis.theme.tape} tilt={vis.tapeTilt} width={40} />
        <Text style={{ fontSize: 12.5, lineHeight: 19.5, color: INK_MAIN }}>
          {block.text}
        </Text>
      </View>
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

      {/* 阶段 2A：长期记忆（纯净细方格纸 + 每页 6 张中性纸质便签 + 通用搜索与弹窗） */}
      <If when={bridgeOnline() && !!bot() && bookTransition() === null && activeBook() === "memory"}>
        <View style={{ flex: 1, minHeight: 0, gap: 8, paddingHorizontal: 12, paddingBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 }}>
            <StyledButton label="书架" icon="chevron-left" variant={4} size="sm" onPress={closeBook} />
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12, fontWeight: "600", color: INK_MAIN }}>
              {`长期记忆 · ${filteredMemories().length}`}
            </Text>
            <View ref={(node) => { stickerAnchor.current = node }}>
              <StyledButton
                label="贴纸"
                icon="sticker"
                iconOnly
                variant={stickerOpen() ? 0 : 2}
                size="sm"
                onPress={() => stickerOpen.update((v) => !v)}
              />
            </View>
            <StyledButton label="刷新" icon="rotate-ccw" iconOnly variant={2} size="sm" onPress={() => loadMemories()} />
            <StyledButton label="新建" icon="plus" variant={0} size="sm" onPress={openCreateModal} />
          </View>

          <KitInput
            value={() => query()}
            onChange={(v) => {
              query.set(v)
              page.set(0)
            }}
            placeholder="搜索记忆…"
          />

          <View
            {...pan.panHandlers}
            onWheel={onWheel}
            style={{
              flex: 1,
              minHeight: 0,
              position: "relative",
              borderRadius: 12,
              backgroundColor: "#FCFBFA",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.08)",
              overflow: "hidden",
              transform: [{ translateX: shift }],
            }}
          >
            <DotGridBackdrop grid gridColor="rgba(0,0,0,0.05)" step={14} />

            <ScrollShadow
              style={{ flex: 1, minHeight: 0 }}
              edge="#FCFBFA"
              scrollbar={false}
              contentStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: 18, gap: 14 }}
            >
              <If when={currentStickers().length > 0}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                  <Each of={currentStickers()} key={(e) => e}>
                    {(emoji) => (
                      <Button
                        onPress={() => removeSticker(emoji())}
                        accessibilityLabel={`移除贴纸 ${emoji()}`}
                        style={{ padding: 0, backgroundColor: "transparent" }}
                        hoverStyle={{ transform: [{ scale: 1.08 }] }}
                      >
                        <StickerFace e={emoji()} size={26} />
                      </Button>
                    )}
                  </Each>
                </View>
              </If>

              <If when={loading() && items() === null}>
                <Text style={{ paddingVertical: 32, textAlign: "center", fontSize: 12, color: INK_MUTED }}>
                  正在读取记忆…
                </Text>
              </If>

              <If when={!loading() && error() !== ""}>
                <View
                  style={{
                    borderRadius: 8,
                    backgroundColor: "#FDF2F0",
                    borderWidth: 1,
                    borderColor: "rgba(161,45,36,0.16)",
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

              <If when={(!loading() || items() !== null) && currentMemorySlice().length === 0}>
                <View style={{ paddingVertical: 44, alignItems: "center", gap: 8 }}>
                  <Icons name={query().trim() ? "search" : "book-open"} size={20} color="rgba(0,0,0,0.26)" />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: INK_MAIN }}>
                    {query().trim() ? "没有找到匹配的记忆" : "这页还没有便签"}
                  </Text>
                  <Text style={{ textAlign: "center", fontSize: 11, lineHeight: 16, color: INK_MUTED }}>
                    {query().trim() ? "试试换个关键词，或清空搜索。" : "点右上角「新建」添加，或对助理说「记住……」。"}
                  </Text>
                  <If when={!query().trim()}>
                    <StyledButton label="新建记忆" icon="plus" variant={0} size="sm" onPress={openCreateModal} />
                  </If>
                </View>
              </If>

              <If when={memoryPairs().length > 0}>
                <View style={{ gap: 14, paddingTop: 4 }}>
                  <Each of={memoryPairs()} key={(row) => `${safeMemoryPage()}:${row.key}:${row.left.id}`}>
                    {(row) => (
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                        <View style={{ flex: 1, minWidth: 0, marginTop: row().staggerRight ? 0 : 7 }}>
                          {renderStickyNote(row().left)}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, marginTop: row().staggerRight ? 8 : 0 }}>
                          <If when={!!row().right}>
                            {() => renderStickyNote(row().right!)}
                          </If>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              </If>
            </ScrollShadow>

            <View
              style={{
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderTopWidth: 1,
                borderTopColor: "rgba(0,0,0,0.06)",
                backgroundColor: "rgba(252,251,250,0.92)",
              }}
            >
              <StyledButton
                label="上一页"
                icon="chevron-left"
                variant={4}
                size="sm"
                disabled={() => !hasPrevPage()}
                onPress={goPrevPage}
              />
              <Text style={{ fontFamily: "monospace", fontSize: 10.5, color: INK_MUTED }}>
                {`${safeMemoryPage() + 1} / ${totalMemoryPages()}`}
              </Text>
              <StyledButton
                label="下一页"
                icon="chevron-right"
                variant={4}
                size="sm"
                disabled={() => !hasNextPage()}
                onPress={goNextPage}
              />
            </View>
          </View>
        </View>
      </If>

      {/* 阶段 2B：人格底稿（纯净细方格纸 + 每页 6 张中性纸质便签 + 通用弹窗编辑） */}
      <If when={bridgeOnline() && !!bot() && bookTransition() === null && activeBook() === "soul"}>
        <View style={{ flex: 1, minHeight: 0, gap: 8, paddingHorizontal: 12, paddingBottom: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 }}>
            <StyledButton label="书架" icon="chevron-left" variant={4} size="sm" onPress={closeBook} />
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12, fontWeight: "600", color: INK_MAIN }}>
              {`人格底稿 · ${soulContent().trim().length} 字`}
            </Text>
            <View ref={(node) => { stickerAnchor.current = node }}>
              <StyledButton
                label="贴纸"
                icon="sticker"
                iconOnly
                variant={stickerOpen() ? 0 : 2}
                size="sm"
                onPress={() => stickerOpen.update((v) => !v)}
              />
            </View>
            <StyledButton label="刷新" icon="rotate-ccw" iconOnly variant={2} size="sm" onPress={() => refreshSoul()} />
            <StyledButton label="编辑" icon="pencil" variant={0} size="sm" onPress={openSoulEditModal} />
          </View>

          <View
            {...pan.panHandlers}
            onWheel={onWheel}
            style={{
              flex: 1,
              minHeight: 0,
              position: "relative",
              borderRadius: 12,
              backgroundColor: "#FCFBFA",
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.08)",
              overflow: "hidden",
              transform: [{ translateX: shift }],
            }}
          >
            <DotGridBackdrop grid gridColor="rgba(0,0,0,0.05)" step={14} />

            <ScrollShadow
              style={{ flex: 1, minHeight: 0 }}
              edge="#FCFBFA"
              scrollbar={false}
              contentStyle={{ paddingHorizontal: 12, paddingTop: 14, paddingBottom: 18, gap: 14 }}
            >
              <If when={currentStickers().length > 0}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                  <Each of={currentStickers()} key={(e) => e}>
                    {(emoji) => (
                      <Button
                        onPress={() => removeSticker(emoji())}
                        accessibilityLabel={`移除贴纸 ${emoji()}`}
                        style={{ padding: 0, backgroundColor: "transparent" }}
                        hoverStyle={{ transform: [{ scale: 1.08 }] }}
                      >
                        <StickerFace e={emoji()} size={26} />
                      </Button>
                    )}
                  </Each>
                </View>
              </If>

              <If when={soulError() !== "" && !soulEditOpen()}>
                <View
                  style={{
                    borderRadius: 8,
                    backgroundColor: "#FDF2F0",
                    borderWidth: 1,
                    borderColor: "rgba(161,45,36,0.16)",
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
                <View style={{ paddingVertical: 44, alignItems: "center", gap: 8 }}>
                  <Icons name="file-text" size={20} color="rgba(0,0,0,0.26)" />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: INK_MAIN }}>还没有人格底稿</Text>
                  <Text style={{ textAlign: "center", fontSize: 11, lineHeight: 16, color: INK_MUTED }}>
                    写下它的性格、口吻和边界，每次对话前都会先翻看。
                  </Text>
                  <StyledButton label="写下底稿" icon="pencil" variant={0} size="sm" onPress={openSoulEditModal} />
                </View>
              </If>

              <If when={soulPairs().length > 0}>
                <View style={{ gap: 14, paddingTop: 4 }}>
                  <Each of={soulPairs()} key={(row) => `${safeSoulPage()}:${row.key}:${row.left.id}`}>
                    {(row) => (
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                        <View style={{ flex: 1, minWidth: 0, marginTop: row().staggerRight ? 0 : 7 }}>
                          {renderSoulNote(row().left)}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, marginTop: row().staggerRight ? 8 : 0 }}>
                          <If when={!!row().right}>
                            {() => renderSoulNote(row().right!)}
                          </If>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              </If>
            </ScrollShadow>

            <If when={totalSoulPages() > 1}>
              <View
                style={{
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderTopWidth: 1,
                  borderTopColor: "rgba(0,0,0,0.06)",
                  backgroundColor: "rgba(252,251,250,0.92)",
                }}
              >
                <StyledButton
                  label="上一页"
                  icon="chevron-left"
                  variant={4}
                  size="sm"
                  disabled={() => !hasPrevPage()}
                  onPress={goPrevPage}
                />
                <Text style={{ fontFamily: "monospace", fontSize: 10.5, color: INK_MUTED }}>
                  {`${safeSoulPage() + 1} / ${totalSoulPages()}`}
                </Text>
                <StyledButton
                  label="下一页"
                  icon="chevron-right"
                  variant={4}
                  size="sm"
                  disabled={() => !hasNextPage()}
                  onPress={goNextPage}
                />
              </View>
            </If>
          </View>
        </View>
      </If>

      {/* 手帐贴纸盒浮层（用户主动点选才贴） */}
      <KitPopover
        open={() => stickerOpen()}
        anchor={() => stickerAnchor.current}
        placement="bottom"
        align="end"
        offset={6}
        onClose={() => stickerOpen.set(false)}
      >
        <StickerPicker
          emojis={JOURNAL_STICKERS}
          onPick={(emoji) => toggleSticker(emoji)}
        />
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
            placeholder="它是个什么样的助理？说话风格、做事习惯、你希望它记住的原则（空行分段会自动拆成多张便签）"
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

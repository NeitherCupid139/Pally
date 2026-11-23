// MemoryManager —— 当前助理的长期记忆日记本：一屏一天、可翻页、可跳日期。
//
// 2026-11-23 人工指示：记忆页做成「记日记」——一屏一天，像一页一页翻；
// 里面可以选不同的日子；对应的功能都要真能点（翻页 / 选日期 / 手写一条 /
// 改 / 删 / 迁移）。数据与隐私判定仍全在 CLI：这里只调 `memory.list` /
// `create` / `update` / `delete` / `migrate`，不自己判归属、不自己过滤内容。
//
// 归档口径 = 写下的那天（`created_at`），不是最后修改时间：日记按「那天
// 发生了什么」翻，编辑旧条目不会把内容搬到今天。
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
import { KitPopover, StyledButton, T } from "../../../components/src/kit/kit"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { monthGrid } from "../../../components/src/kit/kit-month"
import { Icons } from "../../../components/src/Icons"
import { bridgeOnline, settingsCall } from "../bridge"
import type { Bot } from "../data"
import { msgTime } from "../lib"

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
/** 新写的一条没有「当前期限」可保持。 */
const CREATE_EXPIRY_OPTIONS = EDIT_EXPIRY_OPTIONS.filter((o) => o.id !== "keep")
const DAY_MS = 86_400_000
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
/** 日历列头（周一起始，与 `monthGrid` 同口径）。 */
const CAL_WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"]
const LEGACY = "legacy_shared"
const INK_MUTED = "rgba(0,0,0,0.42)"
const INK_FAINT = "rgba(0,0,0,0.32)"
const INK_DANGER = "#A12D24"
const BINDING_RULE = "rgba(203,84,70,0.20)"
/** 手势翻页：拖过 56pt（或甩得够快）就翻一页；触控板横向滚累计 48pt 翻一页。 */
const SWIPE_COMMIT = 56
const WHEEL_COMMIT = 48
const WHEEL_COOLDOWN = 520

const pad2 = (n: number) => String(n).padStart(2, "0")

/** 本地日期的页键（YYYY-MM-DD）；日记按读者本地时间分页。 */
function dayKey(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function dayStart(key: string): number {
  const parts = key.split("-").map(Number)
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime()
}

/** 页眉小字：今天 / 昨天 / 年份；日期行：`11 月 23 日 · 周日`。 */
function dayHeading(key: string): { overline: string; title: string } {
  const d = new Date(dayStart(key))
  const now = new Date()
  const todayKey = dayKey(now.getTime())
  const yesterdayKey = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime())
  const overline = key === todayKey ? "今天" : key === yesterdayKey ? "昨天" : `${d.getFullYear()} 年`
  return {
    overline,
    title: `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${WEEKDAYS[d.getDay()]}`,
  }
}

function clockOf(at: number): string {
  const d = new Date(at)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function sourceLabel(memory: MemoryItem): string {
  if (memory.agent_id === LEGACY) return "历史共享记忆"
  if (memory.source === "user") return "你写的"
  if (memory.source === "assistant") return "助理记下的"
  return "来源未记录"
}

function expiryLabel(memory: MemoryItem): string {
  if (memory.expires_at == null) return "永不过期"
  if (memory.expires_at <= Date.now()) return "已过期"
  return `到期：${msgTime(memory.expires_at)}`
}

function isExpired(memory: MemoryItem): boolean {
  return memory.expires_at != null && memory.expires_at <= Date.now()
}

function footnote(memory: MemoryItem): string {
  const bits = [sourceLabel(memory)]
  if (memory.source_task_title) bits.push(memory.source_task_title)
  bits.push(memory.last_accessed == null ? "还没被用到" : `最近用到 ${msgTime(memory.last_accessed)}`)
  bits.push(expiryLabel(memory))
  return bits.join(" · ")
}

export default function MemoryManager(props: {
  bot?: () => Bot | undefined
  edge: string
}) {
  const bot = () => props.bot?.()
  const botId = () => bot()?.id ?? ""
  const todayKey = () => dayKey(Date.now())
  const items = signal<MemoryItem[] | null>(null)
  const loading = signal(false)
  const error = signal("")
  /** 当前翻到的那一天（页键）；不在页列表里时回落到最新一页。 */
  const day = signal(todayKey())
  const pickerOpen = signal(false)
  const dateAnchor: { current: ViewRef | null } = { current: null }
  /** 日历浮层：当前翻到的月份（YYYY-MM）与逐格揭示进度。 */
  const calMonth = signal(todayKey().slice(0, 7))
  const revealCount = signal(42)
  let revealTimer: ReturnType<typeof setInterval> | null = null
  const stopReveal = () => {
    if (revealTimer !== null) {
      clearInterval(revealTimer)
      revealTimer = null
    }
  }
  /** 一天一天出现：每 14ms 亮一格（减少动态效果时直接全亮）。 */
  const runReveal = () => {
    stopReveal()
    const total = calendarCells().length
    if (reduceMotion()) {
      revealCount.set(total)
      return
    }
    revealCount.set(0)
    revealTimer = setInterval(() => {
      const next = revealCount() + 1
      revealCount.set(next)
      if (next >= total) stopReveal()
    }, 14)
  }

  /** 手写一条：永远落在今天那页。 */
  const writing = signal(false)
  const draft = signal("")
  const newExpiry = signal<ExpiryChoice>("never")
  const creating = signal(false)
  const createError = signal("")

  const editId = signal("")
  const editDraft = signal("")
  const editExpiry = signal<ExpiryChoice>("keep")
  const saveError = signal("")
  const saving = signal(false)
  const deleteTarget = signal<MemoryItem | null>(null)
  const deleting = signal(false)
  const migrationTarget = signal<MemoryItem | null>(null)
  const migrating = signal(false)
  let loadedBotId = ""
  let loadSerial = 0

  const load = (requestedBotId = botId()) => {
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

  effect(() => {
    const selectedBotId = botId()
    if (!bridgeOnline()) {
      ++loadSerial
      loadedBotId = ""
      items.set(null)
      loading.set(false)
      editId.set("")
      migrationTarget.set(null)
      writing.set(false)
      return
    }
    if (selectedBotId !== loadedBotId) {
      loadedBotId = selectedBotId
      ++loadSerial
      items.set(null)
      editId.set("")
      saveError.set("")
      error.set("")
      deleteTarget.set(null)
      migrationTarget.set(null)
      writing.set(false)
      closeCalendar()
      day.set(todayKey())
      if (selectedBotId) load(selectedBotId)
      else {
        items.set([])
        loading.set(false)
      }
    }
  })

  /** 按「写下的那天」归档，页内按时间从早到晚（读起来像一天的流水）。 */
  const groups = computed(() => {
    const map: Record<string, MemoryItem[]> = {}
    for (const memory of items() ?? []) {
      const key = dayKey(memory.created_at)
      const bucket = map[key]
      if (bucket) bucket.push(memory)
      else map[key] = [memory]
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => a.created_at - b.created_at)
    }
    return map
  })

  /** 有内容的日子 + 今天（今天永远有一页，方便直接写）；新 → 旧。 */
  const pages = computed(() => {
    const keys = Object.keys(groups())
    const today = todayKey()
    if (!keys.includes(today)) keys.push(today)
    return keys.sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
  })

  /** 页序只数「写过东西的日子 + 今天」；日历里点到的空白日不算一页。 */
  const pageIndex = computed(() => pages().indexOf(day()))
  const currentKey = computed(() => day())
  const entries = computed(() => groups()[currentKey()] ?? [])
  const heading = computed(() => dayHeading(currentKey()))
  /** 翻页目标：当前这天之前 / 之后最近一个有记录（或今天）的日子。 */
  const olderKey = computed(() => pages().find((key) => key < currentKey()))
  const newerKey = computed(() => pages().find((key) => key > currentKey()))

  const turnTo = (key: string) => {
    day.set(key)
    announce(`翻到 ${dayHeading(key).title}`)
  }
  const goOlder = () => {
    const key = olderKey()
    if (key) turnTo(key)
  }
  const goNewer = () => {
    const key = newerKey()
    if (key) turnTo(key)
  }

  /** 页纸跟手位移：拖到边界时只跟一小段（橡皮筋），松手回弹。 */
  const shift = createAnimatedValue(0)
  const settleShift = () => {
    if (reduceMotion()) shift.set(0)
    else void shift.spring(0, { damping: 30, stiffness: 320 })
  }
  const pan = PanResponder.create({
    // 只抢横向手势：纵向拖动留给外层滚动，滚日记不误翻页。
    onMoveShouldSetPanResponder: (_e, gs) =>
      Math.abs(gs.dx) > 10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
    onPanResponderMove: (_e, gs) => {
      const canTurn = gs.dx < 0 ? !!olderKey() : !!newerKey()
      shift.set(canTurn ? gs.dx * 0.85 : gs.dx * 0.18)
    },
    onPanResponderRelease: (_e, gs) => {
      const flick = Math.abs(gs.vx) > 0.45
      const far = Math.abs(gs.dx) > SWIPE_COMMIT
      // 左滑 = 往后翻（更旧的一天），右滑 = 往前翻（更新的一天）。
      if (gs.dx < 0 && (far || flick)) goOlder()
      else if (gs.dx > 0 && (far || flick)) goNewer()
      settleShift()
    },
    onPanResponderTerminate: settleShift,
  })

  /** 触控板两指横滑：同一条手势里累计到阈值才翻一页，之后冷掉一段时间防连翻。 */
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
    if (wheelAcc > 0) goOlder()
    else goNewer()
    wheelAcc = 0
    wheelLockedUntil = now + WHEEL_COOLDOWN
  }

  /** 日历：点日期打开当月网格；写过东西的日子带圆点，点任意一天翻过去。 */
  const calendarTitle = computed(() => {
    const parts = calMonth().split("-").map(Number)
    return `${parts[0]} 年 ${parts[1]} 月`
  })
  const calendarCells = computed(() => {
    const month = calMonth()
    const grid = monthGrid(month)
    const today = todayKey()
    const selected = currentKey()
    const cells: { key: string; day: number | null; order: number; has: boolean; today: boolean; selected: boolean }[] = []
    let order = 0
    for (const week of grid?.weeks ?? []) {
      for (const day of week) {
        const key = day === null ? "" : `${month}-${pad2(day)}`
        cells.push({
          key,
          day,
          order: order++,
          has: day !== null && (groups()[key]?.length ?? 0) > 0,
          today: day !== null && key === today,
          selected: day !== null && key === selected,
        })
      }
    }
    return cells
  })
  const closeCalendar = () => {
    pickerOpen.set(false)
    stopReveal()
  }
  const openCalendar = () => {
    if (pickerOpen()) {
      closeCalendar()
      return
    }
    calMonth.set(currentKey().slice(0, 7))
    pickerOpen.set(true)
    runReveal()
  }
  const shiftCalendar = (delta: number) => {
    const parts = calMonth().split("-").map(Number)
    const next = new Date(parts[0], parts[1] - 1 + delta, 1)
    calMonth.set(`${next.getFullYear()}-${pad2(next.getMonth() + 1)}`)
    runReveal()
  }
  const pickDay = (key: string) => {
    if (!key) return
    turnTo(key)
    closeCalendar()
  }

  const toggleComposer = () => {
    if (writing()) {
      writing.set(false)
      createError.set("")
      return
    }
    // 新条目记在今天：先翻到今天那页，再在页顶开一张空白稿纸。
    day.set(todayKey())
    draft.set("")
    newExpiry.set("never")
    createError.set("")
    writing.set(true)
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
      createError.set(result.error || "没有写进去，请重试。")
      return
    }
    writing.set(false)
    day.set(todayKey())
    load(id)
  }

  const beginEdit = (memory: MemoryItem) => {
    editId.set(memory.id)
    editDraft.set(memory.content)
    editExpiry.set("keep")
    saveError.set("")
  }

  const save = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || saving()) return
    const keepExpired = editExpiry() === "keep" && memory.expires_at != null && memory.expires_at <= Date.now()
    if (keepExpired) {
      saveError.set("这条记忆已过期；请选择一个新期限或设为永不过期后再保存。")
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
    editId.set("")
    load(id)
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
      error.set("这条记忆已不存在，已刷新列表。")
      load(id)
      return
    }
    if (editId() === memory.id) editId.set("")
    load(id)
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
      load(id)
      return
    }
    load(id)
  }

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={!bridgeOnline()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={24} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>记忆不可用</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
            连接本机 pally 后，可翻开当前助理的长期记忆。
          </Text>
        </View>
      </If>
      <If when={bridgeOnline() && !bot()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={24} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>先选择一个助理</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: INK_MUTED }}>
            每个助理各有一本日记，不会混在一起。
          </Text>
        </View>
      </If>
      <If when={bridgeOnline() && !!bot()}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={props.edge}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 14, paddingBottom: 26, gap: 10 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 2 }}>
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
              {`${bot()?.name ?? "当前助理"} · ${items()?.length ?? 0} 条记忆`}
            </Text>
            <StyledButton label="刷新" icon="rotate-ccw" iconOnly variant={2} size="sm" onPress={() => load()} />
            <StyledButton
              label={writing() ? "收起" : "写一条"}
              icon={writing() ? "x" : "plus"}
              variant={writing() ? 2 : 0}
              size="sm"
              onPress={toggleComposer}
            />
          </View>

          {/* 可翻的页面：横向拖动 / 触控板横滑翻页，纵向拖动仍归外层滚动。 */}
          <View {...pan.panHandlers} onWheel={onWheel} style={{ gap: 10, transform: [{ translateX: shift }] }}>
          {/* 日记页眉：日期即目录，点开选另一天。 */}
          <View style={{ gap: 1, paddingTop: 2 }}>
            <Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "600", letterSpacing: 1.1, color: INK_FAINT }}>
              {heading().overline}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <View
                ref={(node) => dateAnchor.current = node}
                role="button"
                accessibilityLabel="选择日期"
                onPress={openCalendar}
                style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2, borderRadius: 10 }}
                hoverStyle={{ backgroundColor: T.hoverTint }}
              >
                <Text style={{ numberOfLines: 1, fontSize: 21, lineHeight: 26, fontWeight: "600", letterSpacing: -0.4, color: T.foreground }}>
                  {heading().title}
                </Text>
                <Icons name="calendar" size={13} color="rgba(0,0,0,0.32)" />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                <StyledButton
                  label="前一天"
                  icon="chevron-left"
                  iconOnly
                  variant={4}
                  size="sm"
                  disabled={() => !olderKey()}
                  onPress={goOlder}
                />
                <StyledButton
                  label="后一天"
                  icon="chevron-right"
                  iconOnly
                  variant={4}
                  size="sm"
                  disabled={() => !newerKey()}
                  onPress={goNewer}
                />
              </View>
            </View>
            <Text style={{ fontSize: 10, lineHeight: 14, color: INK_FAINT }}>
              {`${entries().length} 条记录 · ${pageIndex() < 0 ? "空白的一页" : `第 ${pageIndex() + 1} / ${pages().length} 页`}`}
            </Text>
          </View>

          {/* 空白稿纸：写在今天这页的最前面。 */}
          <If when={writing()}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: T.surface,
                padding: 12,
                gap: 8,
                boxShadow: "0 1px 2px rgba(0,0,0,0.05), 0 16px 36px -24px rgba(0,0,0,0.3)",
              }}
            >
              <Text style={{ fontSize: 10, letterSpacing: 1, fontWeight: "600", color: INK_FAINT }}>
                {`新的一条 · ${dayHeading(todayKey()).title}`}
              </Text>
              <KitInput
                multiline
                value={() => draft()}
                onChange={(value) => draft.set(value)}
                placeholder="写下想让它长期记住的事…"
              />
              <Text style={{ fontSize: 10, color: INK_FAINT }}>过期设置</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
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
              <If when={createError() !== ""}>
                <Text style={{ fontSize: 11, lineHeight: 15, color: INK_DANGER }}>{createError()}</Text>
              </If>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                <StyledButton label="取消" variant={2} size="sm" onPress={() => writing.set(false)} />
                <StyledButton
                  label={creating() ? "写入中…" : "写进日记"}
                  icon="check"
                  variant={0}
                  size="sm"
                  onPress={() => void create()}
                />
              </View>
            </View>
          </If>

          <If when={loading() && items() === null}>
            <Text style={{ paddingVertical: 18, textAlign: "center", fontSize: 12, color: INK_MUTED }}>正在翻日记…</Text>
          </If>
          <If when={!loading() && error() !== ""}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: T.surface,
                padding: 12,
                gap: 8,
                boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 17, color: INK_DANGER }}>{error()}</Text>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <StyledButton label="重试" variant={2} size="sm" onPress={() => load()} />
              </View>
            </View>
          </If>

          {/* 纸页：左栏是装订线与时刻，右栏是当天写下的内容。 */}
          <If when={!loading() || items() !== null}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: T.surface,
                overflow: "hidden",
                boxShadow: "0 1px 2px rgba(0,0,0,0.05), 0 18px 40px -26px rgba(0,0,0,0.32)",
              }}
            >
              <If when={entries().length === 0}>
                <View style={{ flexDirection: "row" }}>
                  <View style={{ width: 50, borderRightWidth: 1, borderRightColor: BINDING_RULE }} />
                  <View style={{ flex: 1, minWidth: 0, paddingVertical: 30, paddingHorizontal: 16, gap: 6, alignItems: "center" }}>
                    <Icons name="book-open" size={20} color="rgba(0,0,0,0.25)" />
                    <Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(0,0,0,0.6)" }}>这天还没有记录</Text>
                    <Text style={{ textAlign: "center", fontSize: 11, lineHeight: 16, color: INK_MUTED }}>
                      点右上角「写一条」自己写，或对助理说「记住……」。
                    </Text>
                  </View>
                </View>
              </If>
              <Each of={entries()} key={(memory) => memory.id}>
                {(memory) => (
                  <View style={{ flexDirection: "row" }}>
                    <View
                      style={{
                        width: 50,
                        alignItems: "flex-end",
                        paddingTop: 15,
                        paddingRight: 9,
                        borderRightWidth: 1,
                        borderRightColor: BINDING_RULE,
                      }}
                    >
                      <Text style={{ fontFamily: "monospace", fontSize: 9.5, lineHeight: 13, color: INK_FAINT }}>
                        {clockOf(memory().created_at)}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 6, paddingTop: 14, paddingBottom: 14, paddingLeft: 12, paddingRight: 12 }}>
                      <Text style={{ fontSize: 13.5, lineHeight: 21, color: "#161616" }}>{memory().content}</Text>
                      <Text style={{ fontSize: 9.5, lineHeight: 14, color: isExpired(memory()) ? INK_DANGER : INK_FAINT }}>
                        {footnote(memory())}
                      </Text>

                      <If when={memory().agent_id === LEGACY}>
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <Text style={{ fontSize: 9, letterSpacing: 0.6, color: INK_FAINT }}>旧版共享页</Text>
                          <StyledButton label="迁移到当前助理" variant={2} size="sm" onPress={() => migrationTarget.set(memory())} />
                        </View>
                      </If>

                      <If when={memory().agent_id !== LEGACY}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                          <StyledButton
                            label={editId() === memory().id ? "取消编辑" : "编辑"}
                            icon={editId() === memory().id ? "x" : "pencil"}
                            iconOnly
                            variant={4}
                            size="sm"
                            onPress={() => {
                              if (editId() === memory().id) editId.set("")
                              else beginEdit(memory())
                            }}
                          />
                          <StyledButton label="删除" icon="trash" iconOnly variant={4} size="sm" onPress={() => deleteTarget.set(memory())} />
                        </View>

                        <If when={editId() === memory().id}>
                          <View style={{ gap: 7, paddingTop: 2 }}>
                            <KitInput
                              multiline
                              value={() => editDraft()}
                              onChange={(value) => editDraft.set(value)}
                              placeholder="记忆内容"
                            />
                            <Text style={{ fontSize: 10, color: INK_FAINT }}>过期设置</Text>
                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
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
                            <If when={isExpired(memory())}>
                              <Text style={{ fontSize: 10, lineHeight: 15, color: INK_DANGER }}>
                                此记忆已过期，不会再被检索。保存时请选择新期限或「永不过期」以重新启用。
                              </Text>
                            </If>
                            <If when={saveError() !== ""}>
                              <Text style={{ fontSize: 11, lineHeight: 15, color: INK_DANGER }}>{saveError()}</Text>
                            </If>
                            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                              <StyledButton
                                label={saving() ? "保存中…" : "保存修改"}
                                icon="check"
                                variant={0}
                                size="sm"
                                onPress={() => void save(memory())}
                              />
                            </View>
                          </View>
                        </If>
                      </If>
                    </View>
                  </View>
                )}
              </Each>
            </View>
          </If>
          </View>
        </ScrollShadow>
      </If>

      {/* 日期目录：只有写过东西的日子 + 今天。 */}
      <KitPopover
        open={() => pickerOpen()}
        anchor={() => dateAnchor.current}
        width={300}
        placement="bottom"
        align="start"
        offset={4}
        onClose={closeCalendar}
      >
        <View style={{ width: 300, padding: 12, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <StyledButton label="上个月" icon="chevron-left" iconOnly variant={4} size="sm" onPress={() => shiftCalendar(-1)} />
            <Text style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: "600", color: T.foreground }}>
              {calendarTitle()}
            </Text>
            <StyledButton label="下个月" icon="chevron-right" iconOnly variant={4} size="sm" onPress={() => shiftCalendar(1)} />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "center" }}>
            <Each of={CAL_WEEKDAYS} key={(label) => label}>
              {(label) => (
                <View style={{ width: 36, alignItems: "center", paddingBottom: 2 }}>
                  <Text style={{ fontSize: 10, color: T.muted }}>{label()}</Text>
                </View>
              )}
            </Each>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center" }}>
            <Each of={calendarCells()} key={(cell) => `${calMonth()}-${cell.order}`}>
              {(cell) => (
                <View
                  style={{
                    width: 36,
                    height: 38,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: cell().order < revealCount() ? 1 : 0,
                    transform: [{ scale: cell().order < revealCount() ? 1 : 0.8 }],
                    transitionProperty: "opacity, transform",
                    transitionDuration: 200,
                    transitionTimingFunction: "ease-out",
                    pointerEvents: cell().order < revealCount() ? "auto" : "none",
                  }}
                >
                  <If when={cell().day !== null}>
                    <Button
                      onPress={() => pickDay(cell().key)}
                      accessibilityLabel={`${Number(calMonth().slice(5))} 月 ${cell().day} 日${cell().has ? "，写过" : ""}`}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 17,
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 1,
                        backgroundColor: cell().selected ? T.accent : cell().today ? T.accentSoft : "transparent",
                      }}
                      hoverStyle={{ backgroundColor: cell().selected ? T.accentHover : T.defaultBg }}
                      activeStyle={{ backgroundColor: T.defaultBg }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          lineHeight: 15,
                          fontWeight: "500",
                          color: cell().selected
                            ? T.accentFg
                            : cell().today
                              ? T.accentSoftFg
                              : cell().has
                                ? T.foreground
                                : T.muted,
                        }}
                      >
                        {String(cell().day)}
                      </Text>
                      <View
                        style={{
                          width: 3.5,
                          height: 3.5,
                          borderRadius: 2,
                          backgroundColor: cell().has ? (cell().selected ? T.accentFg : T.accent) : "transparent",
                        }}
                      />
                    </Button>
                  </If>
                </View>
              )}
            </Each>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 }}>
            <View style={{ width: 3.5, height: 3.5, borderRadius: 2, backgroundColor: T.accent }} />
            <Text style={{ fontSize: 9.5, color: T.muted }}>圆点 = 这天写过东西</Text>
          </View>
        </View>
      </KitPopover>

      <AlertDialog
        open={() => deleteTarget() !== null}
        onOpenChange={(open) => { if (!open) deleteTarget.set(null) }}
        heading="撕掉这一条？"
        body="删除会永久移除当前助理的这条记忆，日记里不会再出现。历史共享记忆请先迁移到当前助理后再编辑或删除。"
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

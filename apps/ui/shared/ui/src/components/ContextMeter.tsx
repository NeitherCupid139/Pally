// ContextMeter —— 上下文窗占用点阵（灵动岛展开态的上下文区块）。
//
// 形态取自画廊 `apps/gallery/src/ContextMeter.tsx` 的点阵计量（点阵 + 大数字 + 五色分类 + 压缩按钮），
// 全部由真实数据驱动：
// - CLI `GET /v1/usage/daily` 回带的 `context`（最近一次调用的真实 prompt 侧 token、模型真实窗口与五分类估算占比）。
// - 点击「压缩」调用 `POST /v1/chat/compact` 真实压缩当前助理早期对话历史，刷新点阵与占用数字。
//
// 点的颜色在渲染期算成常量、key 带上颜色与高亮状态，数据或筛选一变整段重挂（见 COMPAT C-28）。

import {
  Text,
  View,
  computed,
  createMotion,
  effect,
  reduceMotion,
  signal,
  type Easing,
  type MotionFrame,
  type MotionSpec,
} from "nsgo"
import type { CompactContextOutcome, ContextBreakdown, UsageContextData } from "../bridge"
import { t, type I18nKey } from "../i18n"

const COLS = 16
const ROWS = 8
const DOT = 12
const GAP = 4
/** 窗口缺省口径：模型的 context_window 缺失 / 未知时用 128K。 */
const WINDOW_FALLBACK = 128_000
const DOTS = COLS * ROWS

const EMPTY = "#EBEDF0"
const FILL = "#3D7EF5"

type KindId = keyof ContextBreakdown

interface KindMeta {
  id: KindId
  nameKey: I18nKey
  color: string
}

/** 五分类配色与顺序（与画廊 ContextMeter 保持一致）。 */
const KINDS: KindMeta[] = [
  { id: "chat", nameKey: "ctx.catChat", color: "#1DB4CC" },
  { id: "files", nameKey: "ctx.catFiles", color: "#3D7EF5" },
  { id: "tools", nameKey: "ctx.catTools", color: "#9A5CF6" },
  { id: "sys", nameKey: "ctx.catSys", color: "#EC4F8C" },
  { id: "mem", nameKey: "ctx.catMem", color: "#2CCB7E" },
]

const KIND_BY_ID: Record<KindId, KindMeta> = {
  chat: KINDS[0]!,
  files: KINDS[1]!,
  tools: KINDS[2]!,
  sys: KINDS[3]!,
  mem: KINDS[4]!,
}

const PRESS_SPEC: MotionSpec = {
  duration: 620,
  easing: [0.33, 0, 0.2, 1] as Easing,
  keyframes: [
    { offset: 0, scale: 1 },
    { offset: 0.36, scale: 0.965 },
    { offset: 0.72, scale: 1.01 },
    { offset: 1, scale: 1 },
  ] satisfies MotionFrame[],
}

const fmtK = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
    : n >= 1000
      ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`
      : `${Math.max(0, Math.round(n))}`

interface Cell {
  i: number
  kind: KindId | null
  color: string
  dim: boolean
}

interface Row {
  key: string
  cells: Cell[]
}

/** 把 `usedDots` 按五分类真实占比分配到点阵里，确保非零分类至少占 1 点且总和严格等于 `usedDots`。 */
function allocateDots(
  breakdown: ContextBreakdown,
  usedDots: number,
): (KindId | null)[] {
  const out: (KindId | null)[] = []
  if (usedDots <= 0) {
    while (out.length < DOTS) out.push(null)
    return out
  }
  const ordered = [...KINDS].sort((a, b) => (breakdown[b.id] ?? 0) - (breakdown[a.id] ?? 0))
  const total = ordered.reduce((acc, k) => acc + Math.max(0, breakdown[k.id] ?? 0), 0)
  if (total <= 0) {
    for (let i = 0; i < usedDots && out.length < DOTS; i++) out.push("chat")
    while (out.length < DOTS) out.push(null)
    return out
  }

  const counts = ordered.map((k) => {
    const v = Math.max(0, breakdown[k.id] ?? 0)
    if (v === 0) return 0
    return Math.round((v / total) * usedDots)
  })
  // 非零分类在剩余预算允许时至少展示 1 点，避免系统/记忆小占比完全不可见。
  let sum = counts.reduce((a, b) => a + b, 0)
  for (let idx = 0; idx < ordered.length; idx++) {
    const v = Math.max(0, breakdown[ordered[idx]!.id] ?? 0)
    if (v > 0 && counts[idx] === 0 && sum < usedDots) {
      counts[idx] = 1
      sum += 1
    }
  }
  // 修正舍入误差到占比最大的分类上。
  if (sum !== usedDots) {
    const diff = usedDots - sum
    const maxIdx = counts.reduce((best, c, idx) => (c > counts[best]! ? idx : best), 0)
    counts[maxIdx] = Math.max(0, counts[maxIdx]! + diff)
  }

  ordered.forEach((k, idx) => {
    const n = counts[idx]!
    for (let j = 0; j < n && out.length < DOTS; j++) out.push(k.id)
  })
  while (out.length < DOTS) out.push(null)
  return out
}

export default function ContextMeter(props: {
  /** 当前上下文占用；没有调用记录 = null（空格 + 空态文案）。 */
  context: () => UsageContextData | null
  /** 手动压缩回调：传入后在头部显示「压缩」按钮。 */
  onCompact?: () => Promise<{ ok: boolean; outcome?: CompactContextOutcome; error?: string }>
}) {
  const still = reduceMotion()
  const hot = signal<KindId | null>(null)
  const compacting = signal(false)
  const notice = signal<string | null>(null)
  const pressMotion = createMotion()
  let noticeTimer: ReturnType<typeof setTimeout> | null = null

  effect(() => () => {
    if (noticeTimer) clearTimeout(noticeTimer)
  })

  const showNotice = (msg: string) => {
    notice.set(msg)
    if (noticeTimer) clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => {
      noticeTimer = null
      notice.set(null)
    }, 4000)
  }

  const tokens = () => props.context()?.tokens ?? 0
  /** 一窗的 token 数：按当前模型真实窗口，老记录回落缺省。 */
  const windowTokens = () => {
    const w = props.context()?.window
    return w && w > 0 ? w : WINDOW_FALLBACK
  }
  const breakdown = () => props.context()?.breakdown ?? null

  /** 按当前占用从大到小排好序的五分类芯片。 */
  const chips = computed<KindMeta[]>(() => {
    const bd = breakdown()
    if (!bd) return []
    return [...KINDS].sort((a, b) => (bd[b.id] ?? 0) - (bd[a.id] ?? 0))
  })

  const figure = () => {
    const h = hot()
    const bd = breakdown()
    if (h && bd) {
      const val = Math.max(0, bd[h] ?? 0)
      const kindName = t(KIND_BY_ID[h].nameKey)
      return {
        value: fmtK(val),
        suffix: kindName,
        label: `${kindName} ${fmtK(val)}`,
      }
    }
    return {
      value: fmtK(tokens()),
      suffix: `/ ${fmtK(windowTokens())}`,
      label: t("ctx.usedLabel", { used: fmtK(tokens()), total: fmtK(windowTokens()) }),
    }
  }

  /* 点阵按行切好再渲染（外层 Each 行、内层 Each 行内格），不依赖 grid 容器对 Each 的兼容。 */
  const rows = computed<Row[]>(() => {
    const c = props.context()
    const perDot = windowTokens() / DOTS
    let used = c ? Math.min(DOTS, Math.max(0, Math.round(c.tokens / perDot))) : 0
    if (c && c.tokens > 0 && used === 0) used = 1
    const bd = c?.breakdown ?? null
    const activeHot = hot()
    const owners = bd ? allocateDots(bd, used) : null

    const out: Row[] = []
    for (let r = 0; r < ROWS; r++) {
      const cells: Cell[] = []
      for (let col = 0; col < COLS; col++) {
        const i = r * COLS + col
        if (owners) {
          const kind = owners[i] ?? null
          const color = kind ? KIND_BY_ID[kind].color : EMPTY
          const dim = activeHot !== null && kind !== activeHot
          cells.push({ i, kind, color, dim })
        } else {
          const on = i < used
          cells.push({ i, kind: null, color: on ? FILL : EMPTY, dim: false })
        }
      }
      out.push({ key: `r${r}`, cells })
    }
    return out
  })

  const handleCompact = async () => {
    if (!props.onCompact || compacting() || props.context() === null) return
    compacting.set(true)
    notice.set(null)
    try {
      const res = await props.onCompact()
      if (!res.ok) {
        showNotice(res.error || t("ctx.compactFailed"))
        return
      }
      const outcome = res.outcome
      if (outcome?.compacted) {
        if (!still) void pressMotion.play(PRESS_SPEC)
        const saved = outcome.saved_tokens > 0 ? t("ctx.savedSuffix", { saved: fmtK(outcome.saved_tokens) }) : ""
        showNotice(t("ctx.compactedNotice", { count: outcome.compacted_messages, saved }))
      } else {
        showNotice(outcome?.message || t("ctx.tooShort"))
      }
    } catch {
      showNotice(t("ctx.compactFailed"))
    } finally {
      compacting.set(false)
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
          {t("ctx.title")}
        </Text>
        <If when={!!props.onCompact && props.context() !== null}>
          <View
            role="button"
            accessibilityLabel={compacting() ? t("ctx.compactingA11y") : t("ctx.compactA11y")}
            onPress={() => void handleCompact()}
            activeStyle={compacting() ? {} : { transform: [{ scale: 0.96 }] }}
            hoverStyle={compacting() ? {} : { backgroundColor: "rgba(0,0,0,0.12)" }}
            style={{
              height: 24,
              paddingHorizontal: 10,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: compacting() ? "rgba(0,0,0,0.05)" : "rgba(0,0,0,0.08)",
              opacity: compacting() ? 0.6 : 1,
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#050505" }}>
              {compacting() ? t("ctx.compacting") : t("ctx.compact")}
            </Text>
          </View>
        </If>
      </View>

      <If when={props.context() === null}>
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: "500",
            color: "rgba(0,0,0,0.5)",
            textAlign: "center",
            paddingVertical: 20,
          }}
        >
          {t("ctx.noData")}
        </Text>
      </If>

      <If when={props.context() !== null}>
        <View style={{ gap: 10 }}>
          <View
            accessibilityLabel={figure().label}
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Text
              style={{
                fontSize: 28,
                lineHeight: 32,
                fontWeight: "600",
                letterSpacing: -0.8,
                fontVariant: ["tabular-nums"],
                color: "#050505",
              }}
            >
              {figure().value}
            </Text>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "500",
                color: "rgba(0,0,0,0.45)",
                paddingBottom: 4,
              }}
            >
              {figure().suffix}
            </Text>
          </View>

          <View style={[{ gap: GAP, alignSelf: "center" }, pressMotion.style]}>
            <Each of={rows()} key={(r) => r.key}>
              {(r) => (
                <View style={{ flexDirection: "row", gap: GAP }}>
                  <Each
                    of={r().cells}
                    key={(cell) => `${cell.i}:${cell.color}:${cell.dim ? 1 : 0}`}
                  >
                    {(cell) => (
                      <View
                        style={{
                          width: DOT,
                          height: DOT,
                          borderRadius: 2.5,
                          backgroundColor: cell().color,
                          opacity: cell().dim ? 0.22 : 1,
                        }}
                      />
                    )}
                  </Each>
                </View>
              )}
            </Each>
          </View>

          <If when={chips().length > 0}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Each of={chips()} key={(k) => k.id}>
                {(k) => {
                  const active = () => hot() === k().id
                  return (
                    <View
                      role="button"
                      accessibilityLabel={t(k().nameKey)}
                      onPress={() => hot.update((cur) => (cur === k().id ? null : k().id))}
                      activeStyle={{ transform: [{ scale: 0.96 }] }}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        height: 26,
                        paddingHorizontal: 9,
                        borderRadius: 999,
                        backgroundColor: active() ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.05)",
                      }}
                    >
                      <View
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: 2,
                          backgroundColor: k().color,
                        }}
                      />
                      <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#050505" }}>
                        {t(k().nameKey)}
                      </Text>
                    </View>
                  )
                }}
              </Each>
            </View>
          </If>

          <If when={notice() !== null}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "500",
                color: "rgba(0,0,0,0.52)",
                textAlign: "center",
              }}
            >
              {notice() ?? ""}
            </Text>
          </If>
        </View>
      </If>
    </View>
  )
}

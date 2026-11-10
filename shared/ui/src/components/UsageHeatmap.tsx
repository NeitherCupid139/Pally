// UsageHeatmap —— 助理用量热力图（灵动岛展开态的唯一内容）。
//
// 近 15 周（15 列周 × 7 行周一..周日），三档切换：
// - Token：按窗口内单日峰值分四阶 GitHub 绿；
// - 活跃度：当天有模型调用 = 中绿，没有 = 空格；
// - 上下文：最近 12 次调用的上下文占用走势（input+cache_read+cache_write，
//   即该次调用时对话已占用的上下文），末位 = 当前值。
//
// 数据来自 CLI `GET /v1/usage/daily`（宿主桥按需拉取，`usageDaily` 事件回填），
// 只认真实用量——没有示例数据，拿不到就是空格子 +「暂无用量数据」。
// 两档各挂一棵静态树、三元整树切：格子颜色在渲染期算成常量，
// 不依赖 style 里的信号（NSH 派生样式的坑，见 COMPAT C-28）。

import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Text, View, computed, effect, signal } from "nsh"
import { requestUsageDaily, usageDaily, type UsageDailyRow } from "../bridge"

const WEEKS = 15
const CELL = 10
const GAP = 3

const EMPTY = "#EBEDF0"
/** GitHub 贡献图绿阶（浅 → 深）。 */
const LEVELS = ["#9BE9A8", "#40C463", "#30A14E", "#216E39"]

type Mode = "tokens" | "activity" | "context"

interface Cell {
  /** 本地日期，兼作内层 Each 的 key。 */
  date: string
  color: string
  today: boolean
}

interface Column {
  key: string
  /** 未来日期 = null（画成透明占位，保持 7 行高）。 */
  cells: (Cell | null)[]
}

const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}
/** getDay() 的 0=周日换算成 周一=0 的行序。 */
const mondayIndex = (day: number) => (day + 6) % 7
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const addDays = (d: Date, n: number) => {
  const c = new Date(d)
  c.setDate(c.getDate() + n)
  return c
}
const fmtTok = (n: number) =>
  n >= 10000 ? `${(n / 10000).toFixed(1).replace(/\.0$/, "")} 万` : `${n}`

export default function UsageHeatmap(props: {
  botId: () => string
  /** 岛开着才拉取（组件常挂，靠这扇门省请求）。 */
  active: () => boolean
}) {
  const mode = signal<Mode>("tokens")

  // 只认当前助理的数据：切了助理之后回来的旧包靠 botId 丢弃（纪律同 traceEvents）。
  const data = () => {
    const d = usageDaily()
    return d && d.botId === props.botId() ? d : null
  }

  // 开岛 / 换助理时拉一次；拉取失败静默（格子保持空态，不打断岛）。
  effect(() => {
    if (!props.active()) return
    const id = props.botId()
    if (id) requestUsageDaily(id, WEEKS * 7)
  })

  const columnsFor = (m: Mode) =>
    computed<Column[]>(() => {
      const d = data()
      const map = new Map<string, UsageDailyRow>()
      if (d) for (const r of d.daily) map.set(r.date, r)
      const peak = d ? d.daily.reduce((n, r) => Math.max(n, r.tokens), 0) : 0
      const today = startOfToday()
      const todayStr = dayKey(today)
      const first = addDays(addDays(today, -mondayIndex(today.getDay())), -7 * (WEEKS - 1))
      const out: Column[] = []
      for (let c = 0; c < WEEKS; c++) {
        const cells: (Cell | null)[] = []
        for (let r = 0; r < 7; r++) {
          const day = addDays(first, c * 7 + r)
          const key = dayKey(day)
          if (day > today) {
            cells.push(null)
            continue
          }
          const row = map.get(key)
          let color = EMPTY
          if (row && row.calls > 0) {
            if (m === "activity") color = LEVELS[1]
            else if (peak > 0) {
              const ratio = row.tokens / peak
              color = LEVELS[ratio <= 0.25 ? 0 : ratio <= 0.5 ? 1 : ratio <= 0.75 ? 2 : 3]
            }
          }
          cells.push({ date: key, color, today: key === todayStr })
        }
        out.push({ key: dayKey(addDays(first, c * 7)), cells })
      }
      return out
    })

  const tokensColumns = columnsFor("tokens")
  const activityColumns = columnsFor("activity")

  /* 上下文档的静态视图数据：柱高与颜色在渲染期算成常量（不依赖 style 里的
     信号，纪律同热力图格子）；柱序 = 旧 → 新，末位是当前值。 */
  const contextView = computed(() => {
    const ctx = data()?.context
    if (!ctx || ctx.recent.length === 0) return null
    const peak = ctx.recent.reduce((n, v) => Math.max(n, v), 0) || 1
    const bars = ctx.recent.map((v, i) => ({
      key: `${i}:${v}`,
      height: Math.round(8 + (v / peak) * 44),
      last: i === ctx.recent.length - 1,
    }))
    return { bars, tokens: ctx.tokens, model: ctx.model }
  })

  const summary = computed(() => {
    const d = data()
    if (!d) return "暂无用量数据"
    const total = d.daily.reduce((n, r) => n + r.tokens, 0)
    const todayRow = d.daily.find((r) => r.date === dayKey(startOfToday()))
    if (mode() === "tokens") {
      return `近 15 周 ${fmtTok(total)} tok · 今天 ${fmtTok(todayRow?.tokens ?? 0)}`
    }
    return `近 15 周活跃 ${d.daily.length} 天 · ${todayRow ? "今天已使用" : "今天还没用"}`
  })

  const cellStyle = (cell: Cell) => ({
    width: CELL,
    height: CELL,
    borderRadius: 2.5,
    backgroundColor: cell.color,
    ...(cell.today ? { borderWidth: 1, borderColor: "rgba(0,0,0,0.22)" } : {}),
  })

  const Grid = (p: { cols: () => Column[] }) => (
    <View style={{ flexDirection: "row", gap: GAP, alignSelf: "center" }}>
      <Each of={p.cols()} key={(c) => c.key}>
        {(c) => (
          <View style={{ gap: GAP }}>
            {/* key 带上颜色：数据刷新后变色的格子直接重挂，格子样式始终是渲染期常量。 */}
            <Each
              of={c().cells}
              key={(cell) => (cell ? `${cell.date}:${cell.color}:${cell.today}` : "future")}
            >
              {(cell) =>
                cell() ? (
                  <View style={cellStyle(cell()!)} />
                ) : (
                  <View style={{ width: CELL, height: CELL }} />
                )
              }
            </Each>
          </View>
        )}
      </Each>
    </View>
  )

  const BAR_W = 10

  /** 上下文档：当前占用大数字 + 最近 12 次走势柱（末位高亮 = 当前值）。 */
  const ContextView = (p: {
    view: () => { bars: { key: string; height: number; last: boolean }[]; tokens: number; model: string } | null
  }) => {
    const v = p.view()
    if (!v) {
      return (
        <Text
          style={{
            fontSize: 11.5, fontWeight: "500", color: "rgba(0,0,0,0.5)",
            textAlign: "center", paddingVertical: 24,
          }}
        >
          暂无上下文数据
        </Text>
      )
    }
    return (
      <View style={{ gap: 10, alignItems: "center" }}>
        <Text style={{ fontSize: 20, fontWeight: "600", letterSpacing: -0.2, color: "#050505" }}>
          {fmtTok(v.tokens)} tok
        </Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: GAP }}>
          <Each of={v.bars} key={(b) => b.key}>
            {(b) => (
              <View
                style={{
                  width: BAR_W,
                  height: b().height,
                  borderRadius: 2.5,
                  backgroundColor: b().last ? LEVELS[2] : "#D6D9DE",
                }}
              />
            )}
          </Each>
        </View>
        <Text
          style={{
            numberOfLines: 1,
            fontSize: 11,
            fontWeight: "500",
            color: "rgba(0,0,0,0.5)",
            textAlign: "center",
          }}
        >
          {`最近 ${v.bars.length} 次调用 · ${v.model}`}
        </Text>
      </View>
    )
  }

  return (
    <View style={{ gap: 10 }}>
      <Tabs
        size="sm"
        label="用量视图"
        tabs={["Token", "活跃度", "上下文"]}
        active={() => (mode() === "tokens" ? 0 : mode() === "activity" ? 1 : 2)}
        onChange={(i) => mode.set(i === 0 ? "tokens" : i === 1 ? "activity" : "context")}
      />
      {/* 各档一棵静态树、切档整树换；用三元而不是 <If else>——else 属性每次
          渲染都会求值，会白建另一档的 105 个格子。 */}
      {mode() === "tokens" ? (
        <Grid cols={tokensColumns} />
      ) : mode() === "activity" ? (
        <Grid cols={activityColumns} />
      ) : (
        <ContextView view={contextView} />
      )}
      {mode() === "context" ? null : (
        <Text
          style={{
            numberOfLines: 1,
            fontSize: 11,
            fontWeight: "500",
            color: "rgba(0,0,0,0.5)",
            textAlign: "center",
          }}
        >
          {summary()}
        </Text>
      )}
    </View>
  )
}

// UsageHeatmap —— 助理用量与上下文（灵动岛展开态的唯一内容）。
//
// 三档顺序按人工指示（2026-11-11）：上下文在前且默认选中，其后 Token / 活跃度。
// - 上下文：当前上下文窗占用点阵（`ContextMeter.tsx`，128K 窗 / 1 点 = 1K）；
// - Token：近 15 周（15 列周 × 7 行周一..周日），按窗口内单日峰值分四阶 GitHub 绿；
// - 活跃度：当天有模型调用 = 中绿，没有 = 空格。
//
// 数据来自 CLI `GET /v1/usage/daily`（宿主桥按需拉取，`usageDaily` 事件回填），
// 只认真实用量——没有示例数据，拿不到就是空格子 +「暂无用量数据」。
// 两档各挂一棵静态树、三元整树切：格子颜色在渲染期算成常量，
// 不依赖 style 里的信号（NSH 派生样式的坑，见 COMPAT C-28）。

import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Text, View, computed, effect, signal } from "nsh"
import { requestUsageDaily, usageDaily, type UsageDailyRow } from "../bridge"
import ContextMeter from "./ContextMeter"

const WEEKS = 15
const CELL = 10
const GAP = 3

const EMPTY = "#EBEDF0"
/** GitHub 贡献图绿阶（浅 → 深）。 */
const LEVELS = ["#9BE9A8", "#40C463", "#30A14E", "#216E39"]

type Mode = "context" | "tokens" | "activity"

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
  const mode = signal<Mode>("context")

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

  return (
    <View style={{ gap: 10 }}>
      <Tabs
        size="sm"
        label="用量视图"
        tabs={["上下文", "Token", "活跃度"]}
        active={() => (mode() === "context" ? 0 : mode() === "tokens" ? 1 : 2)}
        onChange={(i) => mode.set(i === 0 ? "context" : i === 1 ? "tokens" : "activity")}
      />
      {/* 各档一棵静态树、切档整树换；用三元而不是 <If else>——else 属性每次
          渲染都会求值，会白建另一档的 105 个格子。 */}
      {mode() === "context" ? (
        <ContextMeter context={() => data()?.context ?? null} />
      ) : mode() === "tokens" ? (
        <Grid cols={tokensColumns} />
      ) : (
        <Grid cols={activityColumns} />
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

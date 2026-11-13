// ContextMeter —— 上下文窗占用点阵（灵动岛展开态的上下文区块）。
//
// 形态取自画廊 `apps/gallery/src/ContextMeter.tsx` 的点阵计量（点阵 + 大数字），
// 但这里只画**真实数据**：CLI `GET /v1/usage/daily` 回带的 `context`（最近一次
// 调用的 prompt 侧 token = input + cache_read + cache_write）与窗口口径。
// 窗口不再写死 128K：每次调用落库的 `window` 就是所用模型的真实 context_window
// （模型导入时从 pi / OpenCode / Codex 配置迁来；200K / 1M 等）；老记录 / faux
// 缺这一列时才回落 128K。
// 16 列 × 8 行 = 128 点摊满一窗，每点 = 窗口 / 128；画廊那版的多分类占比（系统 /
// 工具 / 文件 / 对话 / 记忆）没有真实来源，不在这里伪造（C-26：不放演示数据）。
//
// 点的颜色在渲染期算成常量、key 带上颜色，数据一变整段重挂——不依赖 style 里的
// 信号（见 COMPAT C-28）。

import { Text, View, computed } from "nsh"
import type { UsageContextData } from "../bridge"

const COLS = 16
const ROWS = 8
const DOT = 12
const GAP = 4
/** 窗口缺省口径：模型的 context_window 缺失 / 未知时用 128K。 */
const WINDOW_FALLBACK = 128_000
const DOTS = COLS * ROWS

const EMPTY = "#EBEDF0"
const FILL = "#3D7EF5"

const fmtK = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
    : n >= 1000
      ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`
      : `${n}`

interface Row {
  key: string
  cells: { i: number; on: boolean }[]
}

export default function ContextMeter(props: {
  /** 当前上下文占用；没有调用记录 = null（空格 + 空态文案）。 */
  context: () => UsageContextData | null
}) {
  const tokens = () => props.context()?.tokens ?? 0
  const model = () => props.context()?.model ?? ""
  const calls = () => props.context()?.recent.length ?? 0
  /** 一窗的 token 数：按当前模型真实窗口，老记录回落缺省。 */
  const windowTokens = () => {
    const w = props.context()?.window
    return w && w > 0 ? w : WINDOW_FALLBACK
  }

  /* 点阵按行切好再渲染（外层 Each 行、内层 Each 行内格），不依赖 grid 容器
     对 Each 的兼容。 */
  const rows = computed<Row[]>(() => {
    const c = props.context()
    // 128 点摊满真实窗口（不是固定 1 点 = 1K），窗口变化时同一占用量的点数跟着变。
    const perDot = windowTokens() / DOTS
    const used = c ? Math.min(DOTS, Math.max(0, Math.round(c.tokens / perDot))) : 0
    const out: Row[] = []
    for (let r = 0; r < ROWS; r++) {
      const cells: { i: number; on: boolean }[] = []
      for (let col = 0; col < COLS; col++) {
        const i = r * COLS + col
        cells.push({ i, on: i < used })
      }
      out.push({ key: `r${r}`, cells })
    }
    return out
  })

  return (
    <View style={{ gap: 8 }}>
      <If when={props.context() === null}>
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: "500",
            color: "rgba(0,0,0,0.5)",
            textAlign: "center",
            paddingVertical: 24,
          }}
        >
          暂无上下文数据
        </Text>
      </If>
      <If when={props.context() !== null}>
        <View style={{ gap: 8 }}>
          <View
            accessibilityLabel={`已用 ${fmtK(tokens())} / ${fmtK(windowTokens())}`}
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
              {fmtK(tokens())}
            </Text>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "500",
                color: "rgba(0,0,0,0.45)",
                paddingBottom: 4,
              }}
            >
              {`/ ${fmtK(windowTokens())}`}
            </Text>
          </View>
          <View style={{ gap: GAP, alignSelf: "center" }}>
            <Each of={rows()} key={(r) => r.key}>
              {(r) => (
                <View style={{ flexDirection: "row", gap: GAP }}>
                  <Each of={r().cells} key={(cell) => `${cell.i}:${cell.on}`}>
                    {(cell) => (
                      <View
                        style={{
                          width: DOT,
                          height: DOT,
                          borderRadius: 2.5,
                          backgroundColor: cell().on ? FILL : EMPTY,
                        }}
                      />
                    )}
                  </Each>
                </View>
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
            {`${model()} · 最近 ${calls()} 次调用`}
          </Text>
        </View>
      </If>
    </View>
  )
}

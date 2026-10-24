// 组件页：Table / ProgressBar / ProgressCircle / Meter。
//
// 依据 table.css、progress-bar.css、progress-circle.css、meter.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Canvas } from "nsh/canvas"
import { Example, Page, Row } from "./Page"
import { Badge, Chip, Separator } from "../components/Display"
import { Button } from "../components/Button"
import { Icon } from "../components/Icon"
import { ease, radius, shadow } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/* ── Table ─────────────────────────────────────────────────────────────────
 * table.css（primary 变体）：
 *   .table-root--primary   bg-surface-secondary p-1 pb-1，圆角 radius*2.5
 *   .table__header         bg-surface-secondary，底边 separator/50
 *   .table__column         px-4 py-2.5 text-xs font-medium text-muted；
 *                          列之间一条 16pt 高的竖分隔线
 *   .table__cell           bg-surface px-4 py-3 text-sm；行底边 separator-tertiary/50
 *   .table__body           首行左上/右上、末行左下/右下是 radius-2xl 圆角
 *
 * NSH 没有 <table>：这里用 flex 行 + 列宽比例复刻，语义上用 role 标注。
 */
export function TablePage() {
  const sortAsc = signal(true)
  const rows = [
    { name: "调研助理", scope: "客户发现", state: "在跑", cost: "¥0.42" },
    { name: "合规助手", scope: "合同审阅", state: "待批准", cost: "¥0.08" },
    { name: "日志员", scope: "日报汇总", state: "空闲", cost: "¥0.31" },
    { name: "对账", scope: "发票核对", state: "在跑", cost: "¥1.20" },
  ]
  return (
    <Page title="Table" description="结构化数据：表头浅底、单元格白底、行间一条极淡的分隔线。">
      <Example title="primary 变体" note="外层是 secondary 底色 + 内边距，表格本体是白色卡片；首末行四角做圆角。">
        <View
          style={{
            width: "100%",
            maxWidth: 640,
            padding: 4,
            borderRadius: Math.min(32, radius["4xl"]),
            backgroundColor: tc("surface-secondary"),
          }}
        >
          <View style={{ borderRadius: Math.min(32, radius["2xl"]), overflow: "hidden" }}>
            {/* 表头 */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: tc("surface-secondary"),
                borderBottomWidth: 1,
                borderBottomColor: tc("separator"),
              }}
            >
              <HeaderCell text="bot" flex={2} sortable sorted={sortAsc()} onPress={() => sortAsc.update((v) => !v)} />
              <HeaderCell text={isNarrowFrame() ? "范围" : "工作范围"} flex={2} />
              <HeaderCell text="状态" flex={1} />
              <HeaderCell text="花费" flex={1} last />
            </View>
            {/* 行 */}
            <Each of={rows}>
              {(r) => (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    borderBottomWidth: 1,
                    borderBottomColor: tc("separator-tertiary"),
                  }}
                >
                  <View
                    style={{
                      flex: 2,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      backgroundColor: tc("surface"),
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Text style={{ fontSize: 14, color: tc("foreground") }}>{r().name}</Text>
                  </View>
                  <View
                    style={{ flex: 2, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: tc("surface") }}
                  >
                    <Text style={{ fontSize: 14, color: tc("muted") }}>{r().scope}</Text>
                  </View>
                  <View
                    style={{ flex: 1, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: tc("surface") }}
                  >
                    <Chip
                      size="sm"
                      variant="soft"
                      color={r().state === "在跑" ? "accent" : r().state === "待批准" ? "warning" : "default"}
                    >
                      {r().state}
                    </Chip>
                  </View>
                  <View
                    style={{ flex: 1, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: tc("surface") }}
                  >
                    <Text style={{ fontSize: 14, color: tc("foreground") }}>{r().cost}</Text>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </View>
      </Example>

      <Example title="secondary 变体" note="没有外层底色，单元格透明，只在悬停时给一层淡淡的底。">
        <View style={{ width: "100%", maxWidth: 560 }}>
          <Each of={rows.slice(0, 3)}>
            {(r) => (
              <View
                hoverStyle={{ backgroundColor: tc("default") }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderBottomWidth: 1,
                  borderBottomColor: tc("separator-tertiary"),
                }}
              >
                <Text style={{ fontSize: 14, color: tc("foreground") }}>{r().name}</Text>
                <Text style={{ fontSize: 14, color: tc("muted") }}>{r().cost}</Text>
              </View>
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

function HeaderCell(props: {
  text: string
  flex: number
  last?: boolean
  sortable?: boolean
  sorted?: boolean
  onPress?: () => void
}) {
  return (
    <View
      onPress={props.sortable ? props.onPress : undefined}
      style={{
        flex: props.flex,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "500", color: tc("muted") }}>{props.text}</Text>
      <If when={!!props.sortable}>
        <View style={{ transform: [{ rotate: props.sorted ? "0deg" : "180deg" }] }}>
          <Icon name="chevron-up" size={12} color={tc("muted")} />
        </View>
      </If>
      <If when={!props.last}>
        <View style={{ flex: 1 }} />
      </If>
      <If when={!props.last}>
        <View style={{ width: 1, height: 16, backgroundColor: tc("separator") }} />
      </If>
    </View>
  )
}

/* ── ProgressBar ───────────────────────────────────────────────────────────
 * progress-bar.css：
 *   grid，两行两列：label / output 在第一行，track 跨两列在第二行
 *   track    h-2 rounded-sm bg-default（sm h-1 rounded-xs；lg h-3 rounded-md）
 *   fill     absolute 左对齐，宽度=value%，bg 取 --progress-bar-fill
 *   无限模式 w-2/5 + 1.5s 平移循环
 */
export type ProgressSize = "sm" | "md" | "lg"
export type ProgressColor = "accent" | "default" | "success" | "warning" | "danger"

const BAR_SIZE: Record<ProgressSize, { h: number; r: number }> = {
  sm: { h: 4, r: radius.xs },
  md: { h: 8, r: radius.sm },
  lg: { h: 12, r: radius.md },
}

export function ProgressBarPage() {
  const value = signal(45)
  return (
    <Page title="ProgressBar" description="进度条：轨道 + 填充，可选标签与百分比；无限模式是一条来回跑的条。">
      <Example title="确定进度" note="标签在左上、百分比在右上，轨道横跨两列。" layout="column">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="上传中" value={value()} color="accent" />
        </View>
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="存储空间" value={72} color="warning" />
        </View>
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="已完成" value={100} color="success" />
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button variant="outline" size="sm" onPress={() => value.update((v) => Math.max(0, v - 15))}>−15</Button>
          <Button variant="outline" size="sm" onPress={() => value.update((v) => Math.min(100, v + 15))}>+15</Button>
        </View>
      </Example>

      <Example title="尺寸" note="sm 4pt / md 8pt / lg 12pt。">
        <View style={{ flexDirection: "column", gap: 14, width: "100%", maxWidth: 460 }}>
          <ProgressBar value={30} size="sm" />
          <ProgressBar value={55} size="md" />
          <ProgressBar value={80} size="lg" />
        </View>
      </Example>

      <Example title="无限进度" note="没有具体数值时，填充条按 1.5s 往返平移（HeroUI 的 indeterminate）。">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="正在连接 pally" indeterminate />
        </View>
      </Example>
    </Page>
  )
}

export function ProgressBar(props: {
  value?: number
  size?: ProgressSize
  color?: ProgressColor
  label?: string
  /** 不显示百分比（HeroUI 里是不给 ProgressBar.Output）。 */
  showOutput?: boolean
  indeterminate?: boolean
}) {
  const size = () => BAR_SIZE[props.size ?? "md"]
  const value = () => Math.max(0, Math.min(100, props.value ?? 0))
  const fill = () => (props.color === "default" ? tc("default-foreground") : tc(props.color ?? "accent"))
  return (
    <View style={{ width: "100%", gap: 4 }}>
      <If when={!!props.label || props.showOutput !== false}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
            {props.label ?? ""}
          </Text>
          <If when={!props.indeterminate && props.showOutput !== false}>
            <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
              {String(Math.round(value()))}%
            </Text>
          </If>
        </View>
      </If>
      <View
        role="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: props.indeterminate ? undefined : value() }}
        style={{
          width: "100%",
          height: size().h,
          borderRadius: size().r,
          backgroundColor: tc("default"),
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: props.indeterminate ? "40%" : (`${String(value())}%` as `${number}%`),
            borderRadius: size().r,
            backgroundColor: fill(),
            transform: props.indeterminate ? undefined : undefined,
            animationName: props.indeterminate ? "pulse" : "none",
            animationDuration: props.indeterminate ? "1.5s" : undefined,
            animationIterationCount: props.indeterminate ? "infinite" : undefined,
            transitionTimingFunction: ease.out,
          }}
        />
      </View>
    </View>
  )
}

/* ── ProgressCircle ────────────────────────────────────────────────────────
 * progress-circle.css：尺寸 sm 20 / md 28 / lg 40（`.progress-circle__track`
 * 的 size），描边色 accent + 轨道 default；无限模式整个圆环 1s 转一圈。
 */
export function ProgressCirclePage() {
  const value = signal(66)
  return (
    <Page title="ProgressCircle" description="环形进度：外圈是轨道、内圈是填充，可带中心百分比。">
      <Example title="确定进度" note="用 Canvas 画环（stroke 端点为圆头，与 CSS 的 stroke-linecap 一致）。">
        <CircleProgress value={value()} size={64} label />
        <CircleProgress value={30} size={48} />
        <CircleProgress value={100} size={40} color="success" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button variant="outline" size="sm" onPress={() => value.update((v) => Math.max(0, v - 12))}>−12</Button>
          <Button variant="outline" size="sm" onPress={() => value.update((v) => Math.min(100, v + 12))}>+12</Button>
        </View>
      </Example>

      <Example title="尺寸与颜色" note="sm 20 / md 28 / lg 40 是 HeroUI 的三档，这里用像素直接给。">
        <Row label="accent / success / warning / danger">
          <CircleProgress value={45} size={28} />
          <CircleProgress value={45} size={28} color="success" />
          <CircleProgress value={45} size={28} color="warning" />
          <CircleProgress value={45} size={28} color="danger" />
        </Row>
      </Example>
    </Page>
  )
}

function CircleProgress(props: {
  value: number
  size: number
  color?: "accent" | "success" | "warning" | "danger"
  label?: boolean
}) {
  const stroke = 4
  const r = (props.size - stroke) / 2
  return (
    <View style={{ width: props.size, height: props.size, alignItems: "center", justifyContent: "center" }}>
      <Canvas
        style={{ position: "absolute", width: props.size, height: props.size }}
        draw={(ctx) => {
          const c = props.size / 2
          ctx.save()
          ctx.lineWidth = stroke
          ctx.strokeStyle = tc("default")
          ctx.beginPath()
          ctx.arc(c, c, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.strokeStyle =
            props.color === "success"
              ? tc("success")
              : props.color === "warning"
                ? tc("warning")
                : props.color === "danger"
                  ? tc("danger")
                  : tc("accent")
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.arc(c, c, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * props.value) / 100)
          ctx.stroke()
          ctx.restore()
        }}
      />
      <If when={!!props.label}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: tc("foreground") }}>
          {String(Math.round(props.value))}%
        </Text>
      </If>
    </View>
  )
}

/* ── Meter ─────────────────────────────────────────────────────────────────
 * meter.css 与 progress-bar.css 同构，语义不同：meter 表达"量"（存储用量、
 * 评分）而不是"进度"；默认填充色是 default-foreground，另有四档语义色。
 */
export function MeterPage() {
  return (
    <Page title="Meter" description="表达一个量在给定区间里的位置（用量、评分），与「还在进行中」的进度条区分。">
      <Example title="用量" note="宽度按 value 百分比；颜色按语义分档。" layout="column">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="存储" value={82} color="warning" />
        </View>
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="内存" value={41} color="success" />
        </View>
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="API 配额" value={12} color="danger" />
        </View>
      </Example>

      <Example title="默认色" note="不给语义色时用 default-foreground（中性灰）。">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <ProgressBar label="今日任务完成度" value={63} color="default" />
        </View>
      </Example>
    </Page>
  )
}

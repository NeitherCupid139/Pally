// home/board.tsx —— 主页看板三列（等待 / 进行中 / 今日完成）（自 Home.tsx 拆出，纯搬移）。

import { Scroll, Text, View, type JSX } from "nsh"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { Icons, type IconsName } from "../../../../components/src/Icons"
import Avatar from "../Avatar"
import { Spinner } from "../Spinner"
import { CLI_BOT, type Task } from "../Tasks"
import { COUNT_TONES, Count } from "./common"
import type { Task as DerivedTask } from "../Tasks"

export function KanbanCard(props: {
  t: Task
  kind: "needs" | "working" | "done"
  onOpen: (id: string) => void
}) {
  const t = props.t
  // 本机 pally 任务没有对应会话，不做成可点（避免点出空会话）。
  const opens = t.bot.id !== CLI_BOT.id
  return (
    <View
      onPress={opens ? () => props.onOpen(t.bot.id) : undefined}
      role={opens ? "button" : undefined}
      style={{
        width: "100%",
        borderRadius: 14,
        backgroundColor: "#fff",
        padding: 10,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Avatar look={t.bot} members={t.bot.members} size={20} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {t.bot.name}
        </Text>
        {props.kind === "needs" ? (
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "#141414",
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "500", color: "#fff" }}>去处理</Text>
          </View>
        ) : props.kind === "working" ? (
          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.4)", fontVariant: ["tabular-nums"] }}>
            {Math.round((t.progress ?? 0.1) * 100)}%
          </Text>
        ) : (
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 999,
              backgroundColor: "#E8F5E9",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icons name="check" size={10} strokeWidth={2.6} color="#22A355" />
          </View>
        )}
      </View>

      <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "500", letterSpacing: -0.15, color: "#141414" }}>
        {t.title}
      </Text>

      {props.kind === "working" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
          <View style={{ height: 3.5, flex: 1, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
            <View
              style={{
                height: "100%",
                borderRadius: 999,
                backgroundColor: "#2F6BEA",
                width: `${Math.max(6, (t.progress ?? 0.1) * 100)}%`,
              }}
            />
          </View>
          <Text numberOfLines={1} style={{ maxWidth: "55%", fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
            {t.detail}
          </Text>
        </View>
      ) : (
        <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
          {t.detail}
        </Text>
      )}
    </View>
  )
}

/** 三列各自的底色与计数色调：等待处理=琥珀、进行中=蓝、今日完成=绿。 */
const COLUMN_TONES: Record<"needs" | "working" | "done", { bg: string; count: keyof typeof COUNT_TONES }> = {
  needs: { bg: "#FDF5EE", count: "amber" },
  working: { bg: "#EEF4FD", count: "blue" },
  done: { bg: "#EDF6EE", count: "green" },
}

export function BoardColumn(props: {
  title: string
  kind: "needs" | "working" | "done"
  icon: JSX.Element
  tasks: Task[]
  emptyText: string
  onOpen: (id: string) => void
  desktop: boolean
}) {
  const tint = COLUMN_TONES[props.kind]
  const cards = () => (
    <Each of={props.tasks} key={(t) => `${t.bot.id}-${t.title}`}>
      {(t) => {
        const item = typeof t === "function" ? (t as () => Task)() : t
        return <KanbanCard t={item} kind={props.kind} onOpen={props.onOpen} />
      }}
    </Each>
  )
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        height: props.desktop ? 290 : "auto",
        maxHeight: props.desktop ? 290 : undefined,
        borderRadius: 22,
        padding: 14,
        backgroundColor: tint.bg,
        flexDirection: "column",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
          flexShrink: 0,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          {props.icon}
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: "rgba(0,0,0,0.75)" }}>
            {props.title}
          </Text>
        </View>
        <Count n={props.tasks.length} tone={props.tasks.length ? tint.count : "gray"} />
      </View>

      {props.tasks.length ? (
        <If
          when={props.desktop}
          else={
            // 移动端同款处理：视口右扩 12、卡片内缩 12。
            <Scroll
              style={{ flex: 1, minHeight: 0, marginRight: -12 }}
              contentStyle={{ gap: 8, paddingRight: 12 }}
            >
              {cards()}
            </Scroll>
          }
        >
          {/* 渐隐滚动。
              **左右缩进必须一致**：列自身 `padding: 14`。若内容再单带 `paddingRight`
              （原先是 12，给原生滚动条留槽），卡片就是左边缩进 14、右边 26，跟上方
              标题行也对不齐（人工报「左右 padding 不一致」）。
              改成「视口向右多出 12pt（`marginRight: -12`），卡片在视口里回缩 12pt」：
              卡片左右都缩进 14，原生滚动条落进卡片与列右边之间那条 12pt 的缝里，
              既不压卡片，也不需要不对称的内边距。 */}
          <ScrollShadow
            edge={tint.bg}
            style={{ flex: 1, minHeight: 0, marginRight: -12 }}
            contentStyle={{ gap: 8, paddingRight: 12 }}
          >
            {cards()}
          </ScrollShadow>
        </If>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 4 }}>
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.38)" }}>{props.emptyText}</Text>
        </View>
      )}
    </View>
  )
}

export function BoardWidget(props: {
  needs: Task[]
  working: Task[]
  done: Task[]
  onOpen: (id: string) => void
  desktop: boolean
}) {
  return (
    <View
      style={{
        minWidth: 0,
        flex: 1,
        display: "grid",
        gridTemplateColumns: props.desktop ? "repeat(3, 1fr)" : "1fr",
        gap: props.desktop ? 12 : 8,
      }}
    >
      <BoardColumn
        title="等待处理"
        kind="needs"
        icon={<View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#D9640F" }} />}
        tasks={props.needs}
        emptyText="一切妥当，无需处理"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
      <BoardColumn
        title="进行中"
        kind="working"
        icon={
          props.working.length ? (
            <Spinner size={13} color="#2F6BEA" />
          ) : (
            <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: "#2F6BEA" }} />
          )
        }
        tasks={props.working}
        emptyText="暂无进行中任务"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
      <BoardColumn
        title="今日完成"
        kind="done"
        icon={<Icons name="check" size={13} strokeWidth={2.6} color="#22A355" />}
        tasks={props.done}
        emptyText="今日暂无完成事项"
        onOpen={props.onOpen}
        desktop={props.desktop}
      />
    </View>
  )
}

/* ------------------------------------------------------------ greeting */

const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

/** 问候旁的「此刻」：一句穿衣建议 + 定位 / 天气 / 温度胶囊。
 *  数据与 `WeatherTile` 同源（本地 mock）。顺序是「建议在左、天气在右」，
 *  整块靠这一行的最右边（人工指示）。 */

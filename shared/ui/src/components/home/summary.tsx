// home/summary.tsx —— 主页顶部今日摘要（两列要点 + 悬浮明细）（自 Home.tsx 拆出，纯搬移）。

import { Text, View, computed, openUrl, type JSX, type TextStyle } from "nsh"
import { KitTooltip } from "../../../../components/src/kit/kit"
import { glass } from "../../theme"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { TILE_HEIGHT, Tile, MetricIcon, Count } from "./common"
import { CALENDAR_EVENTS, MAILS, SPEND_ITEMS, EXERCISE_ITEMS, MOOD_ITEMS } from "./tiles"
import { liveMails, liveMailUnreadCount } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"

export const greet = (h: number) =>
  h < 5 ? "夜深了" : h < 12 ? "早上好" : h < 18 ? "下午好" : h >= 21 ? "夜深了" : "晚上好"

export function WeatherInline() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <View
          style={{
            width: 3,
            height: 3,
            borderRadius: 999,
            backgroundColor: "rgba(0,0,0,0.25)",
          }}
        />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>建议穿薄外套</Text>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          borderRadius: 999,
          backgroundColor: "#EDF4FD",
          paddingHorizontal: 10,
          paddingVertical: 5,
        }}
      >
        <Icons name="cloud-sun" size={14} color="#3D7FD9" />
        <Text
          style={{
            fontSize: 13,
            fontWeight: "500",
            color: "#2A5FA8",
            fontVariant: ["tabular-nums"],
          }}
        >
          杭州 · 多云 22°
        </Text>
      </View>
    </View>
  )
}


/** 待办悬浮卡片：复刻 RemindersTile 圆圈选择框与紧迫标签。 */
export function TasksTooltipCard(props: {
  tasks: Task[]
  needs: number
  working: number
  done: number
}) {
  const displayTasks = () => {
    if (props.tasks.length > 0) return props.tasks.slice(0, 3)
    return [
      { title: "确认杭州西湖酒店预订", detail: "小爱 · 等你确认", kind: "needs" as const, bot: CLI_BOT },
      { title: "审阅端到端性能压测报告", detail: "架构师 · 运行中", kind: "working" as const, bot: CLI_BOT },
      { title: "发送周报与架构总结", detail: "助理 · 已完成", kind: "done" as const, bot: CLI_BOT },
    ]
  }

  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#F2F7FF",
        boxShadow: "0 0 0 1px rgba(0,122,255,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <AppTile app="reminders" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>提醒与待办</Text>
        </View>
        <View
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: props.needs > 0 ? "#FFF0E6" : "#EBF3FF",
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: props.needs > 0 ? "#D9640F" : "#007AFF",
            }}
          >
            {props.needs > 0 ? `${props.needs} 件待确认` : `${props.working + props.done} 件今日事项`}
          </Text>
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {displayTasks().map((t) => {
          const isDone = t.kind === "done"
          const isNeeds = t.kind === "needs"
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: "rgba(0,0,0,0.025)",
                borderRadius: 10,
                paddingHorizontal: 9,
                paddingVertical: 7,
              }}
            >
              <View
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 999,
                  borderWidth: isDone ? 0 : 1.5,
                  borderColor: isNeeds ? "#D9640F" : "rgba(0,0,0,0.2)",
                  backgroundColor: isDone ? "#007AFF" : isNeeds ? "#FFF0E6" : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {isDone && <Icons name="check" size={10} strokeWidth={3} color="#fff" />}
                {isNeeds && <View style={{ width: 4, height: 4, borderRadius: 999, backgroundColor: "#D9640F" }} />}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    numberOfLines: 1,
                    fontSize: 12.5,
                    fontWeight: "500",
                    color: isDone ? "rgba(0,0,0,0.35)" : "#141414",
                    textDecorationLine: isDone ? "line-through" : "none",
                  }}
                >
                  {t.title}
                </Text>
                <Text style={{ numberOfLines: 1, fontSize: 10.5, color: isNeeds ? "#D9640F" : "rgba(0,0,0,0.42)", marginTop: 1 }}>
                  {"detail" in t && typeof t.detail === "string" ? t.detail : "bot" in t && t.bot ? t.bot.name : "助理"}
                </Text>
              </View>
            </View>
          )
        })}
      </View>

    </View>
  )
}

/** 邮件悬浮卡片：复刻 MailTile 未读蓝点、发件人与时间排版。 */
export function MailTooltipCard(props: { unread: number }) {
  const mailList = () => {
    const real = liveMails()
    if (real.length > 0) {
      return real.slice(0, 3).map((m) => {
        const cleanSender = m.sender.split("<")[0]?.trim().replace(/^"|"$/g, "") || m.sender
        const timeStr = m.date && m.date.length >= 16 ? m.date.slice(11, 16) : "最新"
        return {
          id: m.id,
          sender: cleanSender,
          time: timeStr,
          title: m.subject,
          unread: m.unread,
        }
      })
    }
    return MAILS.map((m, i) => ({ ...m, id: `mock-${i}` }))
  }

  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#F3F5FF",
        boxShadow: "0 0 0 1px rgba(25,118,210,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <AppTile app="mail" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>收件箱</Text>
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "#EBF3FF" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#007AFF" }}>{props.unread} 封未读</Text>
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {mailList().map((m) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: "rgba(0,0,0,0.025)",
              borderRadius: 10,
              paddingHorizontal: 9,
              paddingVertical: 7,
            }}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 999,
                backgroundColor: m.unread ? "#007AFF" : "transparent",
                flexShrink: 0,
              }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ numberOfLines: 1, fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
                  {m.sender}
                </Text>
                <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.35)", fontVariant: ["tabular-nums"] }}>
                  {m.time}
                </Text>
              </View>
              <Text
                style={{
                  numberOfLines: 1,
                  fontSize: 12,
                  fontWeight: m.unread ? "600" : "400",
                  color: "#141414",
                  marginTop: 1,
                }}
              >
                {m.title}
              </Text>
            </View>
          </View>
        ))}
      </View>

    </View>
  )
}

/** 日程悬浮卡片：复刻 CalendarTile 竖彩色指示条。 */
export function CalendarTooltipCard() {
  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#FFF6F4",
        boxShadow: "0 0 0 1px rgba(255,59,48,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <AppTile app="calendar" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>今日日程</Text>
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "#FFECEA" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#C0392B" }}>{CALENDAR_EVENTS.length} 场安排</Text>
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {CALENDAR_EVENTS.map((e) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              backgroundColor: "rgba(0,0,0,0.025)",
              borderRadius: 10,
              paddingHorizontal: 9,
              paddingVertical: 7,
            }}
          >
            <View style={{ width: 3.5, height: 26, borderRadius: 999, backgroundColor: e.color, flexShrink: 0 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "#141414" }}>
                {e.title}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 11, color: "rgba(0,0,0,0.45)", marginTop: 1 }}>
                {e.time} · {e.loc}
              </Text>
            </View>
          </View>
        ))}
      </View>

    </View>
  )
}

/** 消费悬浮卡片：复刻支出金额数字与明细行。 */
export function SpendTooltipCard(props: { total: number }) {
  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#FDF3EE",
        boxShadow: "0 0 0 1px rgba(226,98,44,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <MetricIcon name="circle-dollar-sign" bg="#FDEBE4" fg="#E2622C" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>今日账单</Text>
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "#FDEBE4" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#E2622C", fontVariant: ["tabular-nums"] }}>
            共 ¥{props.total}
          </Text>
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {SPEND_ITEMS.map((s) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "rgba(0,0,0,0.025)",
              borderRadius: 10,
              paddingHorizontal: 9,
              paddingVertical: 7,
              gap: 8,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "#141414" }}>
                {s.title}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 10.5, color: "rgba(0,0,0,0.38)", marginTop: 1, fontVariant: ["tabular-nums"] }}>
                {s.time}
              </Text>
            </View>
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#141414", fontVariant: ["tabular-nums"] }}>
              -¥{s.amount}
            </Text>
          </View>
        ))}
      </View>

    </View>
  )
}

/** 运动悬浮卡片：复刻 HealthTile 的进度条与卡路里勋章。 */
export function ExerciseTooltipCard(props: { totalKcal: number; totalMin: number }) {
  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#F2F9F4",
        boxShadow: "0 0 0 1px rgba(31,138,71,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <MetricIcon name="dumbbell" bg="#DFF0E4" fg="#1F8A47" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>运动与健身</Text>
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "#DFF0E4" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#1F8A47", fontVariant: ["tabular-nums"] }}>
            {props.totalKcal} kcal · {props.totalMin} 分
          </Text>
        </View>
      </View>

      <View style={{ backgroundColor: "rgba(0,0,0,0.025)", borderRadius: 10, padding: 8, gap: 5, marginBottom: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.6)" }}>今日步数 7,842 步</Text>
          <Text style={{ fontSize: 10.5, fontWeight: "600", color: "#1F8A47" }}>78% 达标</Text>
        </View>
        <View style={{ height: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.06)", overflow: "hidden" }}>
          <View style={{ height: "100%", width: "78%", borderRadius: 999, backgroundColor: "#1F8A47" }} />
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {EXERCISE_ITEMS.map((e) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "rgba(0,0,0,0.025)",
              borderRadius: 10,
              paddingHorizontal: 9,
              paddingVertical: 6,
              gap: 8,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ numberOfLines: 1, fontSize: 12, fontWeight: "500", color: "#141414" }}>
                {e.name}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 10.5, color: "rgba(0,0,0,0.42)", marginTop: 1 }}>
                {e.detail} · {e.min} 分钟
              </Text>
            </View>
            <View style={{ paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6, backgroundColor: "#DFF0E4" }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: "#1F8A47", fontVariant: ["tabular-nums"] }}>
                {e.kcal} kcal
              </Text>
            </View>
          </View>
        ))}
      </View>

    </View>
  )
}

/** 心情悬浮卡片：复刻分时心境与状态分数。 */
export function MoodTooltipCard() {
  const currentMood = MOOD_ITEMS[MOOD_ITEMS.length - 1] ?? { at: "现在", mood: "平稳、专注", score: 8 }
  return (
    <View
      style={{
        width: 280,
        padding: 14,
        borderRadius: 20,
        backgroundColor: "#FDF1F5",
        boxShadow: "0 0 0 1px rgba(214,51,108,0.12), 0 12 32 rgba(0,0,0,0.10)",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <MetricIcon name="heart" bg="#FCE9EF" fg="#D6336C" size={18} />
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#141414" }}>状态与心情</Text>
        </View>
        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: "#FCE9EF" }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "#D6336C" }}>
            状态 {currentMood.score}/10
          </Text>
        </View>
      </View>

      <View style={{ gap: 5 }}>
        {MOOD_ITEMS.map((m) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "rgba(0,0,0,0.025)",
              borderRadius: 10,
              paddingHorizontal: 9,
              paddingVertical: 7,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
              <View style={{ paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5, backgroundColor: "rgba(0,0,0,0.06)" }}>
                <Text style={{ fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>{m.at}</Text>
              </View>
              <Text style={{ numberOfLines: 1, fontSize: 12, color: "#141414", flex: 1 }}>
                {m.mood}
              </Text>
            </View>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: m.score >= 8 ? "#1F8A47" : "#E2622C", fontVariant: ["tabular-nums"] }}>
              {m.score} 分
            </Text>
          </View>
        ))}
      </View>

    </View>
  )
}

/** 顶部摘要的一行要点：图标 + 一句带数字的总结。指针停在这句上就弹出对应的专属卡片。
 *  气泡壳体（TOOLTIP_BUBBLE 的白底 + 内边距 + 阴影）整体置透明零内边距：悬浮时
 *  **只看见内容卡片本身**，不做双层包裹。 */
export function SummaryRow(props: {
  /** 行首图标（App 瓷片或指标徽章）。 */
  icon: JSX.Element
  /** 行内文案：整句是气泡的触发器，数字自己用 `strong` 加粗。 */
  label: JSX.Element
  /** 专属悬浮明细卡片。 */
  tooltip: JSX.Element
  /** 点这一行的落点。 */
  onOpenAll: () => void
  /** 桌面档字号大一档（桌面两列，每列只有半屏宽）。 */
  desktop: boolean
}) {
  return (
    <View
      role="button"
      onPress={props.onOpenAll}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      {props.icon}
      <KitTooltip
        placement="bottom"
        align="start"
        content={props.tooltip}
        style={{
          padding: 0,
          borderRadius: 24,
          backgroundColor: "transparent",
          boxShadow: "none",
          overflow: "hidden",
        }}
        triggerStyle={{ flex: 1, minWidth: 0, alignSelf: "center" }}
      >
        <Text
          style={{ numberOfLines: 2, fontSize: props.desktop ? 17 : 15.5,
            lineHeight: props.desktop ? 25 : 23,
            letterSpacing: -0.15,
            color: "rgba(0,0,0,0.42)",
          }}
        >
          {props.label}
        </Text>
      </KitTooltip>
    </View>
  )
}

/** 顶部六行要点：待办 / 邮件 / 日程 / 消费 / 运动 / 心情。
 *  桌面两列（左三条「外面的事」：待办 / 邮件 / 日程；右三条「自己的状态」：
 *  消费 / 运动 / 心情），移动一列六行（2026-10-28 人工指示「左边三条右边三条」）。
 *  每行的明细靠悬停这句话弹气泡（见 `SummaryRow`），不再占行尾。 */
export function TodaySummary(props: {
  tasks: () => Task[]
  needs: () => number
  working: () => number
  done: () => number
  desktop: boolean
  /** 行点击的落点：待办 / 日程 / 消费 → 时间线，邮件 / 运动 / 心情 → 对应助理会话。 */
  onTimeline: () => void
  onOpen: (botId: string) => void
}) {
  const size = () => (props.desktop ? 21 : 19)
  const strong = (color?: string): TextStyle => ({
    color: color ?? "rgba(0,0,0,0.8)",
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  })
  const mailUnread = () => liveMailUnreadCount() ?? MAILS.filter((m) => m.unread).length
  const mailDetails = () => {
    const real = liveMails()
    if (real.length > 0) {
      return real.map((m) => {
        const cleanSender = m.sender.split("<")[0]?.trim().replace(/^"|"$/g, "") || m.sender
        const timeStr = m.date && m.date.length >= 16 ? m.date.slice(11, 16) : "最新"
        return {
          title: m.subject,
          sub: `${cleanSender} · ${timeStr}${m.unread ? " · 未读" : ""}`,
        }
      })
    }
    return MAILS.map((m) => ({
      title: m.title,
      sub: `${m.sender} · ${m.time}${m.unread ? " · 未读" : ""}`,
    }))
  }
  const nextTime = () => CALENDAR_EVENTS[0].time.split(" - ")[0]
  const nextTitle = () => CALENDAR_EVENTS[0].title

  /** 待办行：等你确认的那几件（带助理名；computed 避免重复遍历）。 */
  const pendingTasks = computed(() => props.tasks().filter((t) => t.kind === "needs"))

  /** 消费行：今天的三笔与合计。 */
  const spendTotal = () => SPEND_ITEMS.reduce((s, x) => s + x.amount, 0)

  /** 运动行：时长与消耗取自 `EXERCISE_ITEMS`，此处汇总。 */
  const moveMin = () => EXERCISE_ITEMS.reduce((s, x) => s + x.min, 0)
  const moveKcal = () => EXERCISE_ITEMS.reduce((s, x) => s + x.kcal, 0)

  /** 心情行：以最新一条为主。 */
  const moodNow = () => MOOD_ITEMS[MOOD_ITEMS.length - 1]

  return (
    <View
      style={{
        marginTop: 10,
        paddingHorizontal: 4,
        // 桌面：两列并排——左「待办 / 邮件 / 日程」，右「消费 / 运动 / 心情」。
        // 用两个显式 flex 列（不靠 grid-auto-flow: column——taffy 上分组不可靠）：
        // 谁在哪一列、各有几行由 DOM 结构定死；移动端两列纵排 → 仍是阅读顺序的 6 行。
        flexDirection: props.desktop ? "row" : "column",
        gap: props.desktop ? 28 : 6,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
        <SummaryRow
          icon={<AppTile app="reminders" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          tooltip={
            <TasksTooltipCard
              tasks={pendingTasks()}
              needs={props.needs()}
              working={props.working()}
              done={props.done()}
            />
          }
          label={
            <If
              when={props.needs() > 0}
              else={
                <If when={props.done() + props.working() > 0} else={<>今天没有待办，一切妥当</>}>
                  <>
                    <Text style={strong("#1F8A47")}>{props.done()}</Text>
                    {" 件办完了，等你处理的都清了"}
                    <If when={props.working() > 0}>
                      <>
                        {"，另有 "}
                        <Text style={strong("#2F6BEA")}>{props.working()}</Text>
                        {" 件在进行"}
                      </>
                    </If>
                  </>
                </If>
              }
            >
              <>
                <Text style={strong("#D9640F")}>{props.needs()}</Text>
                {" 件等你确认"}
                <If when={props.working() > 0}>
                  <>
                    {"，还有 "}
                    <Text style={strong("#2F6BEA")}>{props.working()}</Text>
                    {" 件在进行"}
                  </>
                </If>
              </>
            </If>
          }
        />

        <SummaryRow
          icon={<AppTile app="mail" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => void openUrl("message://")}
          tooltip={
            <MailTooltipCard unread={mailUnread()} />
          }
          label={
            <>
              {"收件箱 "}
              <Text style={strong("#2F6BEA")}>{mailUnread()}</Text>
              {" 封未读邮件"}
            </>
          }
        />

        <SummaryRow
          icon={<AppTile app="calendar" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          tooltip={
            <CalendarTooltipCard />
          }
          label={
            <>
              {"今天 "}
              <Text style={strong()}>{CALENDAR_EVENTS.length}</Text>
              {" 个日程，下一场 "}
              <Text style={strong()}>{nextTime()}</Text>
              {" "}
              {nextTitle()}
            </>
          }
        />
      </View>

      <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6 }}>
        <SummaryRow
          icon={<MetricIcon name="circle-dollar-sign" bg="#FDEBE4" fg="#E2622C" size={size()} />}
          desktop={props.desktop}
          onOpenAll={props.onTimeline}
          tooltip={
            <SpendTooltipCard total={spendTotal()} />
          }
          label={
            <>
              {"今天花了 "}
              <Text style={strong()}>¥{spendTotal()}</Text>
              {"，共 "}
              <Text style={strong()}>{SPEND_ITEMS.length}</Text>
              {" 笔支出"}
            </>
          }
        />

        <SummaryRow
          icon={<MetricIcon name="dumbbell" bg="#DFF0E4" fg="#1F8A47" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => props.onOpen("b-health")}
          tooltip={
            <ExerciseTooltipCard totalKcal={moveKcal()} totalMin={moveMin()} />
          }
          label={
            <>
              {"运动 "}
              <Text style={strong()}>{moveMin()}</Text>
              {" 分钟，消耗 "}
              <Text style={strong()}>{moveKcal()}</Text>
              {" 千卡"}
            </>
          }
        />

        <SummaryRow
          icon={<MetricIcon name="heart" bg="#FCE9EF" fg="#D6336C" size={size()} />}
          desktop={props.desktop}
          onOpenAll={() => props.onOpen("b-health")}
          tooltip={
            <MoodTooltipCard />
          }
          label={
            <>
              {"此刻心情 "}
              <Text style={strong()}>{moodNow().mood}</Text>
              {"，状态 "}
              <Text style={strong()}>{moodNow().score}</Text>
              {"/10"}
            </>
          }
        />
      </View>
    </View>
  )
}

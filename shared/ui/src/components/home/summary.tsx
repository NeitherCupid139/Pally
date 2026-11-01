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

/** 摘要行气泡里的明细（与原来点按浮层的同一份内容）。`Tooltip` 不接收指针
 *  （`nsh/base` 的既有语义：指针压上去就等于离开），所以气泡底部的去处只作一句
 *  提示文案，真正的动作挂在整行上（见 `SummaryRow`）。气泡是浮层、拿不到触发器
 *  的宽度，宽度给死 264——每行弹出来的大小因此一致。 */
export function RowDetails(props: {
  details: { title: string; sub?: string }[]
  /** 气泡底部一句「点这行去哪儿」。 */
  hint: string
}) {
  return (
    <View style={{ width: 264 }}>
      <View style={{ gap: 2 }}>
        {props.details.map((d) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderRadius: 10,
              paddingHorizontal: 8,
              paddingVertical: 7,
            }}
          >
            <View
              style={{
                width: 5,
                height: 5,
                flexShrink: 0,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.2)",
              }}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "500", color: "#141414" }}>
                {d.title}
              </Text>
              {!!d.sub && (
                <Text numberOfLines={1} style={{ marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
                  {d.sub}
                </Text>
              )}
            </View>
          </View>
        ))}
      </View>
      <View style={{ height: 1, marginVertical: 6, backgroundColor: "rgba(0,0,0,0.06)" }} />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 2,
        }}
      >
        <Icons name="chevron-right" size={13} color="rgba(0,0,0,0.35)" />
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 12, color: "rgba(0,0,0,0.5)" }}>
          {props.hint}
        </Text>
      </View>
    </View>
  )
}

/** 顶部摘要的一行要点：图标 + 一句带数字的总结。指针停在这句上（桌面端）就贴着
 *  它弹出明细气泡——画廊 `KitTooltip`（挂 `nsh/base` 的 `Tooltip`：指针停上即现、
 *  离开或按下即收，气泡不接收指针）。
 *
 *  2026-10-28 人工报「明细跑到最右边去了，应该在数字附近」：此前是行尾一块 122pt
 *  的堆叠小卡（悬停整行才铺开）+ 点按浮层（`KitPopover` 锚在行尾、`align: end`），
 *  气泡的锚点是行尾而不是数字。现在锚点就是被悬停的这句话，`align: start` 让它从
 *  句子左侧（数字在句子开头）展开。
 *
 *  触发器包壳用 `flex: 1` 撑满整行剩余宽度：`KitTooltip` 默认 `alignSelf: flex-start`
 *  会缩到文字宽，悬停区太小；铺满后指针落在句子任意处都算「悬停这一项」。（`alignSelf`
 *  仍写成 `center`：`stretch` 会让包壳长到整行 44pt，包壳里是纵排，文字会被顶到上边、
 *  不再与图标对齐。）
 *  点按落点也是整行（气泡不接收指针，动作只能挂在这里）。 */
export function SummaryRow(props: {
  /** 行首图标（App 瓷片或指标徽章）。 */
  icon: JSX.Element
  /** 行内文案：整句是气泡的触发器，数字自己用 `strong` 加粗。 */
  label: JSX.Element
  /** 气泡里列出的这一行的明细。 */
  details: { title: string; sub?: string }[]
  /** 点这一行的落点。 */
  onOpenAll: () => void
  /** 无障碍读屏标签，也是气泡底部那句「点这行去哪儿」。 */
  openHint: string
  /** 桌面档字号大一档（桌面两列，每列只有半屏宽）。 */
  desktop: boolean
}) {
  return (
    <View
      role="button"
      accessibilityLabel={props.openHint}
      onPress={props.onOpenAll}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      {props.icon}
      <KitTooltip
        placement="bottom"
        align="start"
        content={<RowDetails details={props.details} hint={props.openHint} />}
        triggerStyle={{ flex: 1, minWidth: 0, alignSelf: "center" }}
      >
        <Text
          numberOfLines={2}
          style={{
            fontSize: props.desktop ? 17 : 15.5,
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
          openHint="点这一行，去时间线看待办"
          details={pendingTasks().map((t) => ({ title: t.title, sub: `${t.bot.name} · ${t.detail}` }))}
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
          openHint="点这一行，打开系统邮件应用"
          details={mailDetails()}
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
          openHint="点这一行，去时间线看日程"
          details={CALENDAR_EVENTS.map((e) => ({ title: e.title, sub: `${e.time} · ${e.loc}` }))}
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
          openHint="点这一行，去时间线看今天的花销"
          details={SPEND_ITEMS.map((s) => ({ title: s.title, sub: `¥${s.amount} · ${s.time}` }))}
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
          openHint="点这一行，打开健康顾问"
          details={EXERCISE_ITEMS.map((e) => ({ title: e.name, sub: `${e.detail} · ${e.kcal} 千卡` }))}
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
          openHint="点这一行，打开健康顾问"
          details={MOOD_ITEMS.map((m) => ({ title: m.mood, sub: `${m.at} · 状态 ${m.score}/10` }))}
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

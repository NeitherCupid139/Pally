// Sidebar —— Bot 列表：顶行（搜索 / New）/ 置顶网格 / 列表行 / 更多菜单 / 用户行。
//
// 平台差异（编号见 COMPAT.md）：
// - 更多菜单：桌面端**悬停行才出现 ⋯ 钮**（`onMouseEnter` / `onMouseLeave` + 信号 +
//   `<If>`），点它开菜单；触屏走 `onLongPress`（NSH 无右键 API）。菜单本身是
//   组件画廊的 `KitPopover` + `MenuBody`（锚在行上、根 surface 顶层，点外部 /
//   ESC 收起），删除的二次确认是画廊 `AlertDialog`（C-10 / C-11）。
// - 搜索统一由顶栏搜索按钮（或 ⌘K）呼出命令面板；侧栏内的内嵌搜索框已按指示移除。
// - 顶行是窗口拖拽区，不画自制红黄绿灯（C-23 / C-24）。

import { Clipboard, Image, PanResponder, Text, View, announce, computed, createAnimatedValue, createMotion, effect, reduceMotion, signal, type Align, type JSX, type ViewRef, type ViewStyle } from "nsh"
import { Button } from "nsh/base"
import { KitPopover, StyledButton, T, TShadow } from "../../../components/src/kit/kit"
import { createPopup, createResize } from "../../../uisdk/src"
import { FOCUS_RING, MOTION_FEEDBACK, SPRING_SNAPPY, TDuration, TEase, pageSlideSpec } from "../../../components/src/kit/motion"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { ButtonGroup } from "../../../components/src/kit/kit-buttons"
import { Track } from "../../../components/src/kit/kit-feedback"
import { Avatar as KitAvatar } from "../../../components/src/kit/kit-display"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { MenuBody, type MenuEntry } from "../../../components/src/kit/kit-navigation"
import type { Bot, Message } from "../data"
import { cardToText, weatherToText } from "../card-text"
import type { GroupView } from "./AssistantGroupsPage"
import {
  SPACE_COLORS,
  SPACE_ICONS,
  botSpaceId,
  type SidebarSpace,
} from "../spaces"
import { initialsOf, MAX_PINS } from "../data"
import { effectivePlanFromStatus } from "./BillingDialogs"
import { TIERS } from "./onboarding/tiers"
import type { BillingStatusView } from "../bridge"
import { appIcon } from "../asset-registry"
import { IM_PROVIDERS, imProvidersForBot } from "../im-providers"
import { stripQuotePrefix, useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"
import { t } from "../i18n"

/** 助理名字旁边的 IM 通道徽标：优先用真实品牌图标，缺省回落品牌色块 + 单字；未绑定不画。 */
function ImNameBadges(props: { botId: string; size?: number }) {
  const providers = () => imProvidersForBot(props.botId)
  const size = props.size ?? 15
  return (
    <If when={providers().length > 0}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
        <Each of={providers()} key={(p) => p}>
          {(p) => {
            const icon = () => appIcon(p())
            return (
              <If
                when={!!icon()}
                else={
                  <View
                    style={{
                      width: size,
                      height: size,
                      borderRadius: 4,
                      flexShrink: 0,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: IM_PROVIDERS[p()].brand,
                    }}
                  >
                    <Text style={{ fontSize: Math.max(8, Math.round(size * 0.56)), fontWeight: "700", color: "#fff" }}>
                      {IM_PROVIDERS[p()].glyph}
                    </Text>
                  </View>
                }
              >
                <Image src={icon()!} style={{ width: size, height: size, borderRadius: 4, flexShrink: 0 }} />
              </If>
            )
          }}
        </Each>
      </View>
    </If>
  )
}
import { sidebarBg, type SidebarBgId } from "../theme"
import {
  accountLogout,
  liveAccount,
  openBillingCheckout,
  openExternal,
  settingsCall,
} from "../bridge"
import type { UsageDailyRow } from "../bridge"
import Avatar from "./Avatar"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { QrArrivalCanvas } from "../../../components/src/kit/kit-qr-arrival"

/** 消息时间戳 → `YYYY-MM-DD HH:MM`（缺 sentAt 返回空串，导出时不标）。 */
function transcriptStamp(sentAt: number | undefined): string {
  if (!sentAt) return ""
  const at = new Date(sentAt)
  const p = (n: number) => `${n}`.padStart(2, "0")
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}:${p(at.getMinutes())}`
}

/** 单条消息的导出正文：文本原样，卡片 / 天气用 card-text 的确定性转写，
 *  审批与提问卡没有可转写的内容，跳过（null）。 */
function transcriptBody(m: Message): string | null {
  switch (m.kind) {
    case "user":
    case "bot":
    case "system":
      return m.text
    case "card":
      return cardToText(m.card)
    case "weather":
      return m.state === "ready" && m.data ? weatherToText(m.data) : null
    case "approval":
    case "ask":
      return null
  }
}

/** 会话 → Markdown 转写（「导出对话」菜单项）：复制到剪贴板。
 *  空会话返回 null，由调用方如实提示，不导出一份空文件。 */
export function transcriptOf(b: Bot): string | null {
  const blocks: string[] = []
  for (const m of b.messages) {
    const body = transcriptBody(m)
    if (body === null || body.trim() === "") continue
    const who = m.kind === "user" ? "我" : m.kind === "system" ? "系统" : b.name
    const stamp = transcriptStamp(m.sentAt)
    blocks.push([`**${who}**${stamp ? ` · ${stamp}` : ""}`, "", ...body.split("\n").map((line) => `> ${line}`)].join("\n"))
  }
  if (blocks.length === 0) return null
  return [`# 与 ${b.name} 的对话`, "", ...blocks].join("\n\n")
}

/** 列表行的一行摘要（按消息类型逐分支）。
 *
 *  按消息对象缓存：消息是不可变的（编辑 / 贴纸 / 状态更新都换新对象），
 *  同一条消息的摘要不会变。侧栏每行与卡片索引都调这里，长会话里避免每次
 *  刷新都把几十条卡片的分支重跑一遍。 */
export function preview(m?: Message): string {
  if (!m) return ""
  const cached = PREVIEW_CACHE.get(m)
  if (cached !== undefined) return cached
  const value = previewUncached(m)
  PREVIEW_CACHE.set(m, value)
  return value
}

const PREVIEW_CACHE = new WeakMap<Message, string>()

function previewUncached(m: Message): string {
  switch (m.kind) {
    case "user":
      // 引用消息掐掉 blockquote 头（气泡同口径），侧栏一行放不下引用块。
      return `你：${stripQuotePrefix(m.text, m.quote)}`
    case "bot":
    case "system":
      return m.text
    case "approval":
      return "需要你确认"
    case "ask":
      return "助理有个问题要问你"
    case "weather":
      // 天气摘要是宿主回填后的真数据；没回来 / 失败时如实说。
      if (m.state === "error") return `天气：${m.error ?? "获取失败"}`
      if (m.state === "ready" && m.data) {
        return `${m.data.place} · ${m.data.current.text || m.data.days[0]?.cond || "天气"}`
      }
      return `正在获取${m.city}的天气…`
    case "card": {
      const c = m.card
      switch (c.type) {
        case "map":
          return `地图：${c.data.title ?? `${c.data.markers.length} 个地点`}`
        case "stock":
          return `${c.data.name} · ${c.data.pair}`
        case "event":
          return `活动：${c.data.title}`
        case "calendar":
          return `日程：${c.data.days.length} 天安排`
        case "boarding":
          return `${c.data.flight} · ${c.data.from.code} → ${c.data.to.code}`
        case "receipt":
          return `小票：${c.data.store}`
        case "mail": {
          const unread = c.data.items.reduce((n, x) => n + (x.unread ? 1 : 0), 0)
          return `邮件：${c.data.items.length} 封${unread > 0 ? ` · ${unread} 未读` : ""}`
        }
        case "heart":
          return `心率 ${c.data.bpm} bpm`
        case "focus":
          return `专注 ${c.data.minutes} 分钟`
        case "parcel":
          return `快递：${c.data.carrier} · ${c.data.status}`
        case "cart":
          return `购物车：${c.data.merchant ?? `${c.data.items.length} 件商品`}`
        case "todo": {
          const open = c.data.items.reduce((n, x) => n + (x.done ? 0 : 1), 0)
          return `待办：${c.data.title}${open > 0 ? ` · ${open} 项未完成` : " · 全部完成"}`
        }
        case "date": {
          const d = c.data
          if (d.variant === "countdown") return `倒数日：${d.data.title} · ${d.data.date}`
          if (d.variant === "datediff") return `日期间隔：${d.data.from} → ${d.data.to}`
          return `周数：${d.data.date}`
        }
        case "countdown":
          return `倒数日：${c.data.title} · ${c.data.date}`
        case "translate":
          return `翻译：→ ${c.data.to}`
        case "recipe":
          return `食谱：${c.data.name}`
        case "music":
          return `音乐：${c.data.name} · ${c.data.artist}`
        case "fx":
          return `汇率：${c.data.amount} ${c.data.from} → ${c.data.to}`
        case "word":
          return `单词：${c.data.word}`
        case "rank": {
          const d = c.data
          if (d.variant === "compare") return `对比：${d.data.title}`
          if (d.variant === "decision") return d.data.title ? `决策：${d.data.title} · 选了 ${d.data.chosen}` : `决策：选了 ${d.data.chosen}`
          return `评分：${d.data.title ?? `${d.data.items.length} 项`}`
        }
        case "debt": {
          const d = c.data
          return d.variant === "loan"
            ? `房贷：${d.data.principal} 万 · ${d.data.years} 年`
            : (d.data.title ?? `分期：${d.data.principal} 元 ${d.data.months} 期`)
        }
        case "bill": {
          const d = c.data
          if (d.variant === "tip") return (d.data.title ?? `AA：${d.data.bill} 元 ${d.data.people} 人`)
          const total = d.data.expenses.reduce((n, x) => n + x.amount, 0)
          return `分账：${d.data.title} · 共 ${Math.round(total * 100) / 100}`
        }
        case "compare":
          return `对比：${c.data.title}`
        case "trip":
          return `行程：${c.data.title}`
        case "palette":
          return `配色：${c.data.name}`
        case "timeline":
          return `时间线：${c.data.title} · ${c.data.items.length} 个节点`
        case "habit": {
          const done = c.data.days.reduce((n, x) => n + (x.done ? 1 : 0), 0)
          return `打卡：${c.data.name} · ${done}/${c.data.days.length} 天`
        }
        case "snippet":
          return `代码：${c.data.title}`
        case "split": {
          const total = c.data.expenses.reduce((n, x) => n + x.amount, 0)
          return `分账：${c.data.title} · 共 ${Math.round(total * 100) / 100}`
        }
        case "chart":
          return `统计图：${c.data.title} · ${c.data.items.length} 项`
        case "expense": {
          const total = c.data.items.reduce((n, x) => n + Math.round(x.amount * 100), 0) / 100
          return `记账：${c.data.title} · 合计 ${c.data.currency ?? ""}${Math.round(total * 100) / 100}`
        }
        case "goal": {
          const percent = c.data.target > 0 ? Math.round((c.data.done / c.data.target) * 100) : 0
          return `目标：${c.data.title} · ${percent}%`
        }
        case "rep": {
          const d = c.data
          if (d.variant === "convert") return `换算：${d.data.value} ${d.data.unit}`
          if (d.variant === "base64") return `Base64：${d.data.mode === "decode" ? "解码" : "编码"}`
          if (d.variant === "radix") return `进制：${d.data.value}`
          if (d.variant === "numcn") return `中文数字：${d.data.value}`
          return `时间戳：${d.data.ts} ${d.data.unit === "ms" ? "ms" : "s"}`
        }
        case "convert":
          return `换算：${c.data.value} ${c.data.unit}`
        case "links":
          return `链接：${c.data.title ?? `${c.data.items.length} 条收藏`}`
        case "loan":
          return `房贷：${c.data.principal} 万 · ${c.data.years} 年`
        case "bmi":
          return `健康指标：${c.data.height} cm / ${c.data.weight} kg`
        case "shortcut":
          return `快捷键：${c.data.title ?? `${c.data.items.length} 组`}`
        case "gitdiff":
          return `代码对比：${c.data.title ?? "改动"}`
        case "decision":
          return c.data.title ? `决策：${c.data.title} · 选了 ${c.data.chosen}` : `决策：选了 ${c.data.chosen}`
        case "worldclock":
          return `时区：${c.data.title ?? `${c.data.items.length} 个城市`}`
        case "password":
          return `密码：${c.data.title ?? `${c.data.length} 位`}`
        case "cron":
          return `Cron：${c.data.expr}`
        case "quote":
          return `语录：${c.data.author ?? c.data.text.slice(0, 12)}`
        case "month":
          return `月历：${c.data.month} · ${c.data.marks.length} 个标记`
        case "budget":
          return `预算：${c.data.title ?? `${c.data.items.length} 类`}`
        case "pick":
          return `抽签：${c.data.title ?? `${c.data.options.length} 选 1`}`
        case "quiz":
          return `测验：${c.data.title ?? `${c.data.items.length} 题`}`
        case "workout":
          return `训练：${c.data.title ?? `${c.data.items.length} 个动作`}`
        case "scorecard":
          return `评分：${c.data.title ?? `${c.data.items.length} 项`}`
        case "qrcode":
          return `二维码：${c.data.label ?? c.data.text.slice(0, 12)}`
        case "savings":
          return `储蓄：${c.data.title ?? `${c.data.years} 年 ${c.data.rate}%`}`
        case "regex":
          return `正则：/${c.data.pattern.slice(0, 24)}`
        case "textstats":
          return `文本统计：${c.data.title ?? "文本"}`
        case "sleep":
          return `睡眠：${c.data.mode === "wake" ? "想起" : "想睡"} ${c.data.time}`
        case "sun":
          return `日出日落：${c.data.place ?? `${c.data.lat}°, ${c.data.lon}°`}`
        case "tdee":
          return `代谢：${c.data.sex === "male" ? "男" : "女"} · ${c.data.age} 岁`
        case "element":
          return `元素：${c.data.z} 号`
        case "epoch":
          return `时间戳：${c.data.ts} ${c.data.unit === "ms" ? "ms" : "s"}`
        case "aqi":
          return `空气质量：${c.data.place} · AQI ${c.data.aqi}`
        case "base64":
          return `Base64：${c.data.mode === "decode" ? "解码" : "编码"}`
        case "unitprice":
          return `比价：${c.data.title ?? `${c.data.items.length} 件商品`}`
        case "burn":
          return `运动消耗：${c.data.activity} ${c.data.minutes} 分钟`
        case "pace":
          return `配速：${c.data.distanceKm} 公里`
        case "datediff":
          return `日期间隔：${c.data.from} → ${c.data.to}`
        case "fuel":
          return `油费：${c.data.distanceKm} 公里`
        case "percent":
          return `百分比：${c.data.title ?? `${c.data.part} / ${c.data.whole}`}`
        case "radix":
          return `进制：${c.data.value}`
        case "caffeine":
          return `咖啡因：${c.data.items.length} 杯`
        case "age":
          return `年龄：${c.data.date}`
        case "pay": {
          const d = c.data
          if (d.variant === "salary") return d.data.title ?? "税后工资"
          if (d.variant === "hourly") return d.data.title ?? `时薪：月薪 ${d.data.monthly} 元`
          return d.data.title ?? `加班费：${d.data.hours} 小时`
        }
        case "salary":
          return c.data.title ?? "税后工资"
        case "water":
          return `饮水：${c.data.cups.length} 杯`
        case "download":
          return c.data.title ?? `下载：${c.data.size} ${c.data.sizeUnit ?? "MB"}`
        case "grade":
          return c.data.title ?? `成绩：${c.data.items.length} 门课`
        case "ratio":
          return c.data.title ?? `配比：${c.data.baseName}`
        case "calc":
          return c.data.title ?? `算式：${c.data.expr}`
        case "discount":
          return c.data.title ?? `折扣：原价 ${c.data.original}`
        case "playback":
          return c.data.title ?? `倍速：${c.data.speed} 倍速`
        case "eta":
          return c.data.title ?? `到达：${c.data.depart} 出发`
        case "distance":
          return c.data.title ?? `距离：${c.data.from.name ?? "起点"} → ${c.data.to.name ?? "终点"}`
        case "numcn":
          return `中文数字：${c.data.value}`
        case "installment":
          return c.data.title ?? `分期：${c.data.principal} 元 ${c.data.months} 期`
        case "pregnancy":
          return c.data.title ?? `孕周：末次月经 ${c.data.lmp}`
        case "idcard":
          return c.data.title ?? "身份证解析"
        case "weeknum":
          return `周数：${c.data.date}`
        case "tip":
          return c.data.title ?? `AA：${c.data.bill} 元 ${c.data.people} 人`
        case "vat":
          return c.data.title ?? `价税分离：${c.data.amount} 元`
        case "target":
          return c.data.title ?? `目标分数：${c.data.target}`
        case "steps":
          return c.data.title ?? `步数：${c.data.steps} 步`
        case "inflate":
          return c.data.title ?? `购买力：${c.data.amount} 元`
        case "hourly":
          return c.data.title ?? `时薪：月薪 ${c.data.monthly} 元`
        case "overtime":
          return c.data.title ?? `加班费：${c.data.hours} 小时`
        case "material": {
          const d = c.data
          return d.variant === "paint"
            ? (d.data.title ?? `涂料：${d.data.lengthM} × ${d.data.widthM} 米`)
            : (d.data.title ?? `瓷砖：${d.data.areaM2} m²`)
        }
        case "paint":
          return c.data.title ?? `涂料：${c.data.lengthM} × ${c.data.widthM} 米`
        case "deficit":
          return c.data.title ?? `热量缺口：现在 ${c.data.nowKg} kg`
        case "power":
          return c.data.title ?? `电费：${c.data.watts} 瓦`
        case "parking":
          return c.data.title ?? `停车：${c.data.enter} → ${c.data.exit}`
        case "tile":
          return c.data.title ?? `瓷砖：${c.data.areaM2} m²`
        case "bodyfat":
          return c.data.title ?? `体脂率：${c.data.sex === "male" ? "男" : "女"}`
        case "subscription":
          return c.data.title ?? `订阅：${c.data.items.length} 项`
        case "contrast":
          return c.data.title ?? `对比度：${c.data.fg} / ${c.data.bg}`
        case "onerepmax":
          return c.data.title ?? `1RM：${c.data.weightKg} kg × ${c.data.reps} 次`
        case "macros":
          return c.data.title ?? `宏量：${c.data.kcal} 千卡`
        case "subnet":
          return c.data.title ?? `子网：${c.data.ip}/${c.data.prefix}`
        case "roi":
          return c.data.title ?? `回本：投入 ¥${c.data.invest}`
        case "doc":
          return `${c.data.source === "obsidian" ? "Obsidian" : c.data.source === "docs" ? "Docs" : c.data.source === "doc" ? "文档" : "Notion"}：${c.data.title}`
        case "mermaid":
          return `图表：${c.data.code.split(/\r?\n/, 1)[0]?.trim() ?? ""}`
      }
    }
  }
}

/**
 * 会话列表的一行摘要：取**最后一条有内容**的消息。
 *
 * 直接取 `messages.at(-1)` 会在助理正在流式回复时变成空串——流式气泡的正文
 * 此刻还是空的（a2ui 建消息时就是 `text:""`），整行只剩名字、没有状态文案。
 * 这里从后往前找第一条能出字的消息，找不到才回落到「正在回复…」。
 */
export function lastPreview(messages: Message[] | undefined): string {
  if (!messages || messages.length === 0) return ""
  for (let i = messages.length - 1; i >= 0; i--) {
    const text = preview(messages[i])
    if (text.trim() !== "") return text
  }
  return "正在回复…"
}

export function summarizeUsageDaily(rows: UsageDailyRow[]) {
  return rows.reduce(
    (total, row) => ({
      calls: total.calls + row.calls,
      tokens: total.tokens + row.tokens,
    }),
    { calls: 0, tokens: 0 },
  )
}

/** 打字中的三点气泡：常挂载，靠透明度 / 位移进出——打字状态切换时不再
 *  突变，气泡淡出期间保留最后一段文本。 */
function Bubble(props: { bubble: () => string | null }) {
  const text = signal(props.bubble() ?? "")
  const fade = createAnimatedValue(0)
  const lift = createAnimatedValue(4)
  effect(() => {
    const next = props.bubble()
    if (next) text.set(next)
    if (reduceMotion()) {
      fade.set(next ? 1 : 0)
      lift.set(0)
      return
    }
    if (next) {
      void fade.timing(1, { duration: TDuration.quick, easing: TEase.smoothOut })
      void lift.timing(0, { duration: TDuration.quick, easing: TEase.smoothOut })
    } else {
      void fade.timing(0, { duration: TDuration.quick, easing: TEase.smoothOut })
      void lift.timing(3, { duration: TDuration.quick, easing: TEase.smoothOut })
    }
  })
  const showing = () => !!props.bubble()
  return (
    <View
      accessibilityElementsHidden={!showing()}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 6,
        zIndex: 1,
        alignItems: "center",
        pointerEvents: showing() ? "auto" : "none",
        opacity: fade,
        transform: [{ translateY: lift }],
      }}
    >
      <View
        style={{
          borderRadius: 12,
          backgroundColor: "#fff",
          paddingHorizontal: 8,
          paddingVertical: 5,
          boxShadow:
            "0 3px 10px -3px rgba(0,0,0,.2), 0 0 0 0.5px rgba(0,0,0,.08)",
        }}
      >
        {text() === "typing" ? (
          <View style={{ height: 15, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 4 }}>
            {[0, 1, 2].map((i) => (
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.4)",
                  animationName: "bounce",
                  animationDuration: "1.1s",
                  animationIterationCount: "infinite",
                  animationDelay: `${i * 150}ms`,
                }}
              />
            ))}
          </View>
        ) : (
          <Text
            style={{ numberOfLines: 2, maxWidth: 120,
              fontSize: 11.5,
              lineHeight: 15,
              color: "rgba(0,0,0,0.7)",
            }}
          >
            {text()}
          </Text>
        )}
      </View>
    </View>
  )
}

/** 悬停出现的浮层入口：自身承载绝对定位，挂载即淡入 + 轻微缩放（100ms）。 */
function FadeIn(props: { style: ViewStyle; anchor?: (node: ViewRef) => void; children: JSX.Element }) {
  const enter = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], scale: [0.9, 1] },
      duration: TDuration.micro,
      easing: TEase.smoothOut,
    },
  })
  return <View ref={props.anchor} style={[props.style, enter.style]}>{props.children}</View>
}

/** 未读红点：出现时带一点回弹（400 系弹簧，UI 线程插值）。 */
function UnreadDot(props: { size: number; top: number; right: number; border: number; ring: string }) {
  const pop = createAnimatedValue(reduceMotion() ? 1 : 0)
  effect(() => {
    if (!reduceMotion()) void pop.spring(1, { stiffness: 420, damping: 22 })
  })
  return (
    <View
      style={{
        position: "absolute",
        right: props.right,
        top: props.top,
        width: props.size,
        height: props.size,
        borderRadius: 999,
        backgroundColor: "#FF3B30",
        borderWidth: props.border,
        borderColor: props.ring,
        opacity: pop,
        scale: pop,
      }}
    />
  )
}

export default function Sidebar(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bots: () => Bot[]
  /** 类 Arc 浏览器的空间列表（如「生活」「工作」及用户自建空间）。 */
  spaces: () => SidebarSpace[]
  activeSpaceId: () => string
  onSelectSpace: (spaceId: string) => void
  onCreateSpace: (input: { name: string; icon: IconsName; color: string }) => void
  onUpdateSpace: (id: string, patch: { name: string; icon: IconsName; color: string }) => void
  onDeleteSpace: (id: string) => void
  /** 将指定助理移动到另一个空间。 */
  onMoveBotToSpace: (botId: string, spaceId: string) => void
  /** 群组与助理并列在左栏；数据来自 CLI 协作列表。 */
  groups: () => GroupView[]
  activeGroupId: () => string
  onSelectGroup: (id: string) => void
  activeId: () => string
  typing: () => Record<string, boolean>
  /** 引导态正在创建的助理（名称 / 形象随引导实时变）。给了就把它当一行列在
   *  列表最前（不可点、不可重命名），引导完成后它变成真实助理，视觉上不跳。 */
  preview?: () => Bot | null
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  onSearch?: () => void
  onSelect: (id: string) => void
  onNew: () => void
  /** 加号菜单的第二项：直接进入助理群组的建群流程。 */
  onCreateGroup: () => void
  onSettings: () => void
  onUpgrade?: () => void
  /** 当前订阅状态：账户菜单里展示套餐名与本周剩余额度进度。 */
  billingStatus?: () => BillingStatusView | null
  onTogglePin: (id: string) => void
  onToggleUnread: (id: string) => void
  onDelete: (id: string) => void
  /** 重命名会话（设置页同源回调；不传则菜单里不给入口）。 */
  onRename?: (id: string, name: string) => void
  userName: () => string
  /** 置顶位上限（按套餐：免费版 3 / 付费版 9）。缺省 = `MAX_PINS`。 */
  pinLimit?: () => number
  appearance?: () => "system" | "light" | "dark"
  onAppearanceChange?: (mode: "system" | "light" | "dark") => void
  /** 侧栏背景档位（设置 → 通用 → 外观）。缺省 = 纯色档。 */
  background?: () => SidebarBgId
}) {
  // NSH：解构 props 会把响应式 getter 变成快照（组件体只跑一次），
  // 动态值一律经 `props.` 读（见 COMPAT C-28）。
  const bots = () => props.bots()
  const menuId = signal<string | null>(null)
  /** 账户菜单开合走 uisdk 的 popup 行为。 */
  const accountMenu = createPopup()
  const accountAnchorNode = signal<ViewRef | null>(null)
  /** 底部操作区整行：账户菜单与连接手机浮层都锚在它上面，在侧栏内水平居中。 */
  let bottomBarNode: ViewRef | null = null
  const bottomBarRef = (node: ViewRef) => {
    bottomBarNode = node
  }
  /** 连接手机弹窗：一次性邀请由宿主壳转 IPC 创建，链接只用来本地画二维码。 */
  /** 连接手机浮层开合走 uisdk 的 popup 行为。 */
  const pairing = createPopup()
  const pairingAnchorNode = signal<ViewRef | null>(null)
  const pairingAnchor = () => pairingAnchorNode()
  const pairingState = signal<"idle" | "loading" | "ready" | "error">("idle")
  const pairingUrl = signal("")
  const pairingExpires = signal(0)
  const pairingError = signal("")
  const pairingCopied = signal(false)
  /** 同一次用户意图的重试复用幂等键；显式重生成才换新邀请。 */
  let pairingKey = ""
  let pairingSeq = 0
  /** 顶行加号菜单：招募助理 / 创建群组。 */
  /** 加号菜单开合走 uisdk 的 popup 行为。 */
  const newMenu = createPopup()
  const newMenuAnchorNode = signal<ViewRef | null>(null)
  let newButtonNode: ViewRef | null = null
  const newButtonRef = (node: ViewRef) => {
    newButtonNode = node
  }
  const newMenuAnchor = () => newMenuAnchorNode()
  const newMenuEntries = (): MenuEntry[] => [
    { label: t("sidebar.recruitBot"), icon: "plus" },
    { label: t("sidebar.createGroup"), icon: "users" },
  ]
  const openNewMenu = () => {
    closeMenu()
    closeAccountMenu()
    newMenuAnchorNode.set(newButtonNode)
    newMenu.setOpen(true)
  }
  const closeNewMenu = () => {
    newMenu.setOpen(false)
    newMenuAnchorNode.set(null)
  }
  const pickNewMenu = (label: string) => {
    closeNewMenu()
    if (label === t("sidebar.recruitBot")) props.onNew()
    else if (label === t("sidebar.createGroup")) props.onCreateGroup()
  }
  const desktop = useIsDesktop()

  /** 当前激活的空间与该空间下的助理列表。 */
  const currentSpace = computed<SidebarSpace>(
    () => props.spaces().find((s) => s.id === props.activeSpaceId()) ?? props.spaces()[0]!,
  )
  const spaceBots = computed(() => {
    const spaces = props.spaces()
    const target = currentSpace().id
    return bots().filter((b) => botSpaceId(b, spaces) === target)
  })

  /** 空间切换水平滑入动效（类 Arc 左右切空间，按索引方向播 ±8pt 平移淡入）。 */
  const spaceMotion = createMotion({ enter: pageSlideSpec(1) })
  let lastSpaceId = props.activeSpaceId()
  effect(() => {
    const next = props.activeSpaceId()
    if (next === lastSpaceId) return
    const spaces = props.spaces()
    const prevIdx = spaces.findIndex((s) => s.id === lastSpaceId)
    const nextIdx = spaces.findIndex((s) => s.id === next)
    lastSpaceId = next
    if (reduceMotion()) return
    const dir: 1 | -1 = prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? -1 : 1
    void spaceMotion.play(pageSlideSpec(dir))
  })

  /** 新建 / 编辑空间弹窗状态。 */
  const spaceModalMode = signal<"create" | "edit" | null>(null)
  const spaceEditId = signal<string | null>(null)
  const spaceNameDraft = signal("")
  const spaceIconDraft = signal<IconsName>("folder")
  const spaceColorDraft = signal<string>(SPACE_COLORS[0]!)
  const openCreateSpace = () => {
    closeMenu()
    closeAccountMenu()
    closeNewMenu()
    closePairing()
    spaceEditId.set(null)
    spaceNameDraft.set("")
    const usedIcons = new Set(props.spaces().map((s) => s.icon))
    const nextIcon = SPACE_ICONS.find((ic) => !usedIcons.has(ic)) ?? "folder"
    spaceIconDraft.set(nextIcon)
    spaceColorDraft.set(SPACE_COLORS[props.spaces().length % SPACE_COLORS.length]!)
    spaceModalMode.set("create")
  }
  const openEditSpace = (sp: SidebarSpace) => {
    closeMenu()
    closeAccountMenu()
    closeNewMenu()
    closePairing()
    spaceEditId.set(sp.id)
    spaceNameDraft.set(sp.name)
    spaceIconDraft.set(sp.icon)
    spaceColorDraft.set(sp.color)
    spaceModalMode.set("edit")
  }
  const closeSpaceModal = () => {
    spaceModalMode.set(null)
    spaceEditId.set(null)
  }
  const saveSpaceModal = () => {
    const name = spaceNameDraft().trim()
    if (!name) return
    const payload = { name, icon: spaceIconDraft(), color: spaceColorDraft() }
    if (spaceModalMode() === "create") {
      props.onCreateSpace(payload)
    } else if (spaceModalMode() === "edit" && spaceEditId()) {
      props.onUpdateSpace(spaceEditId()!, payload)
    }
    closeSpaceModal()
  }

  const MIN_SIDEBAR_WIDTH = 220
  const MAX_SIDEBAR_WIDTH = 500
  const DEFAULT_SIDEBAR_WIDTH = 300

  const width = signal(DEFAULT_SIDEBAR_WIDTH)
  const isHoveringHandle = signal(false)

  // 跨启动持久化侧边栏宽度
  effect(() => {
    void getItem("pally.sidebar_width")
      .then((v) => {
        if (v) {
          const n = Number(v)
          if (Number.isFinite(n) && n >= MIN_SIDEBAR_WIDTH && n <= MAX_SIDEBAR_WIDTH) {
            width.set(n)
          }
        }
      })
      .catch(() => {})
  })

  /** 拖拽改宽走 uisdk 的 resize 行为：区间夹取、逐帧跟手、松手才落盘。 */
  const resize = createResize({
    value: width,
    min: MIN_SIDEBAR_WIDTH,
    max: MAX_SIDEBAR_WIDTH,
    onChange: (next) => {
      width.set(next)
      void setItem("pally.sidebar_width", String(next)).catch(() => {})
    },
  })
  effect(() => {
    if (resize.dragging()) width.set(resize.value())
  })
  const isDragging = resize.dragging
  const resizePan = PanResponder.create({
    onStartShouldSetPanResponder: () => desktop,
    onMoveShouldSetPanResponder: () => desktop,
    onPanResponderGrant: () => resize.begin(),
    onPanResponderMove: (_e, gs) => resize.drag(gs.dx),
    onPanResponderRelease: () => resize.commit(),
    onPanResponderTerminate: () => resize.commit(),
  })

  /** 底部账户菜单 / 连接手机浮层宽度：随侧栏宽度走（左右各留 8pt）。 */
  const bottomPopoverWidth = () => Math.max(204, width() - 16)

  const pins = computed(() => spaceBots().filter((b) => b.pinned))
  // 非置顶会话最近活跃在前：按最后一条消息的 sentAt 倒序；没消息的按原相对
  // 顺序沉底（新建会话在数组头，天然排在最前）。置顶区维持原数组序。
  const list = computed(() =>
    spaceBots()
      .filter((b) => !b.pinned)
      .map((b, i) => ({ b, i, at: b.messages.at(-1)?.sentAt ?? 0 }))
      .sort((a, b) => b.at - a.at || a.i - b.i)
      .map((x) => x.b),
  )
  const pinCount = computed(() => pins().length)
  /** 侧栏背景档位：设置 → 通用 → 外观 的偏好（缺省 = 纯色档）。 */
  const bg = () => sidebarBg(props.background?.())
  const menuBot = () => bots().find((b) => b.id === menuId()) ?? undefined
  /** 桌面端“指针正悬停的那一行” —— `⋯` 钮只在它（或它的菜单开着时）出现。 */
  const hoverId = signal<string | null>(null)
  /** 删除二次确认的对象（画廊 AlertDialog）。 */
  const dangerId = signal<string | null>(null)
  /** 重命名中的会话与草稿（Modal + KitInput，设置页同源回调）。 */
  const renameId = signal<string | null>(null)
  const renameDraft = signal("")
  /** 每行的锚点节点：用于触屏长按的回退锚点。 */
  const rowNodes: Record<string, ViewRef | null> = {}
  const rowRef = (id: string) => (node: ViewRef) => {
    rowNodes[id] = node
  }
  /** 每个 ⋯ 按钮的锚点节点：点击时精确锚定在按钮上。 */
  const buttonNodes: Record<string, ViewRef | null> = {}
  const buttonRef = (id: string) => (node: ViewRef) => {
    buttonNodes[id] = node
  }
  /** 菜单触发节点的当前锚点。 */
  const menuAnchorNode = signal<ViewRef | null>(null)
  const menuAnchor = () => menuAnchorNode()

  const openMenuFor = (id: string, anchorNode?: ViewRef | null) => {
    closeNewMenu()
    accountMenu.setOpen(false)
    accountAnchorNode.set(null)
    menuAnchorNode.set(anchorNode ?? buttonNodes[id] ?? rowNodes[id] ?? null)
    menuId.set(id)
  }
  const closeMenu = () => {
    menuId.set(null)
    menuAnchorNode.set(null)
  }
  const accountMenuAnchor = () => accountAnchorNode()
  const closeAccountMenu = () => {
    accountMenu.setOpen(false)
    accountAnchorNode.set(null)
  }
  const openAccountMenu = () => {
    if (accountMenu.open()) {
      closeAccountMenu()
      return
    }
    closePairing()
    closeNewMenu()
    closeMenu()
    accountAnchorNode.set(bottomBarNode)
    accountMenu.setOpen(true)
  }
  /** 账户菜单条目：走画廊菜单行（图标 / 危险色 / hover 底同源），不再手搓。 */
  const accountMenuEntries = (): MenuEntry[] => [
    { label: t("settings.title"), icon: "sliders-horizontal" },
    { label: "", separator: true },
    { label: t("sidebar.contactUs"), icon: "mail" },
    { label: "", separator: true },
    { label: t("sidebar.signOut"), icon: "log-out", danger: true },
  ]
  const pickAccountMenu = (label: string) => {
    closeAccountMenu()
    if (label === t("settings.title")) props.onSettings()
    else if (label === t("sidebar.contactUs")) openExternal("mailto:support@pally.dev")
    else if (label === t("sidebar.signOut")) accountLogout()
  }
  const closePairing = () => {
    pairing.setOpen(false)
    pairingAnchorNode.set(null)
    pairingCopied.set(false)
  }
  const requestPairing = () => {
    pairingSeq += 1
    const seq = pairingSeq
    pairingState.set("loading")
    pairingError.set("")
    pairingCopied.set(false)
    if (!pairingKey) pairingKey = `device-pair-ui-${Date.now()}`
    void settingsCall("device.pair.start", {
      schema_version: 2,
      idempotency_key: pairingKey,
      client: "desktop",
      name: "iPhone",
    }).then((result) => {
      if (seq !== pairingSeq) return
      if (!result.ok) {
        pairingState.set("error")
        pairingError.set(result.error ?? "CLI 没有返回配对邀请")
        return
      }
      const data = result.data as { pairing_url?: unknown; expires_at?: unknown } | undefined
      if (!data || typeof data.pairing_url !== "string" || typeof data.expires_at !== "number") {
        pairingState.set("error")
        pairingError.set("CLI 响应缺少一次性邀请链接")
        return
      }
      pairingUrl.set(data.pairing_url)
      pairingExpires.set(data.expires_at)
      pairingState.set("ready")
    })
  }
  const openPairing = () => {
    if (pairing.open()) {
      closePairing()
      return
    }
    closeAccountMenu()
    closeNewMenu()
    closeMenu()
    pairingAnchorNode.set(bottomBarNode)
    pairing.setOpen(true)
    if (pairingState() === "loading") return
    if (pairingState() === "ready" && pairingExpires() > Date.now()) return
    if (pairingState() === "ready") pairingKey = ""
    requestPairing()
  }
  const copyPairingLink = () => {
    if (!pairingUrl()) return
    void Clipboard.writeText(pairingUrl())
      .then(() => {
        pairingCopied.set(true)
        setTimeout(() => pairingCopied.set(false), 1600)
      })
      .catch(() => pairingCopied.set(false))
  }
  const accountDisplayName = () => {
    const acc = liveAccount()
    return acc?.name?.trim() || props.userName()
  }
  const accountSubtitle = () => {
    const acc = liveAccount()
    if (acc?.email?.trim()) return acc.email.trim()
    return acc?.authenticated ? t("sidebar.signedIn") : t("sidebar.localAccount")
  }
  /** 账户菜单里的套餐与本周剩余额度（底层隐藏 token pool，前端只展示周额度剩余百分比）。 */
  const planTitle = () => {
    const id = effectivePlanFromStatus(props.billingStatus?.())
    return (TIERS.find((tier) => tier.id === id) ?? TIERS[0]!).title
  }
  const weeklyRemaining = () => {
    const pct = props.billingStatus?.()?.weekly_remaining_percent
    return typeof pct === "number" ? Math.min(100, Math.max(0, Math.round(pct))) : null
  }
  const quotaSub = () => {
    const pct = weeklyRemaining()
    if (pct != null) {
      return pct <= 0 ? t("settings.account.quotaExhausted") : t("settings.account.quotaRemaining", { pct })
    }
    const st = props.billingStatus?.()
    if (st && !st.authenticated) return t("settings.account.quotaLocal")
    return t("sidebar.weeklyQuota")
  }
  const quotaRatio = () => {
    const pct = weeklyRemaining()
    return pct == null ? 0 : pct / 100
  }
  const menuAlign = (): Align => {
    const id = menuId()
    if (!id) return "end"
    const pIdx = pins().findIndex((b) => b.id === id)
    if (pIdx >= 0) {
      const col = pIdx % 3
      if (col === 0) return "start"
      if (col === 1) return "center"
      return "end"
    }
    return "end"
  }
  const dangerBot = () => bots().find((b) => b.id === dangerId()) ?? undefined
  const renameBot = () => bots().find((b) => b.id === renameId()) ?? undefined

  const pinCap = () => (props.pinLimit ? props.pinLimit() : MAX_PINS)
  const canPinBot = (b: Bot) => b.pinned || pinCount() < pinCap()


  const menuEntries = (): MenuEntry[] => {
    const b = menuBot()
    if (!b) return []
    const curSid = botSpaceId(b, props.spaces())
    const otherSpaces = props.spaces().filter((s) => s.id !== curSid)
    const moveEntries: MenuEntry[] = otherSpaces.length
      ? [
          { label: "", separator: true },
          ...otherSpaces.map((s) => ({
            label: t("sidebar.moveToNamedSpace", { name: s.name }),
            icon: s.icon,
          })),
        ]
      : []
    return [
      {
        label: b.pinned ? t("settings.bots.unpin") : canPinBot(b) ? t("settings.bots.pin") : t("sidebar.pinFull", { count: pinCap() }),
        icon: "pin",
        disabled: !canPinBot(b),
      },
      { label: b.unread ? t("sidebar.markRead") : t("sidebar.markUnread"), icon: "mail" },
      { label: t("sidebar.rename"), icon: "pencil" },
      { label: t("sidebar.exportChat"), icon: "copy" },
      ...moveEntries,
      { label: "", separator: true },
      { label: t("settings.bots.dismiss"), icon: "trash", danger: true },
    ]
  }
  /** 「导出对话」：Markdown 转写复制到剪贴板（不落盘、不进对话）。 */
  const exportTranscript = (b: Bot) => {
    const md = transcriptOf(b)
    if (md === null) {
      announce(t("sidebar.noMessagesToExport"))
      return
    }
    void Clipboard.writeText(md).then(() => announce(t("sidebar.exportedToClipboard")))
  }
  /** 菜单项回调：先取回目标行（读 menuId），再收起菜单。 */
  const pickMenu = (label: string) => {
    const b = menuBot()
    closeMenu()
    if (!b) return
    if (label === t("settings.bots.pin") || label === t("settings.bots.unpin")) props.onTogglePin(b.id)
    else if (label === t("sidebar.markRead") || label === t("sidebar.markUnread")) props.onToggleUnread(b.id)
    else if (label === t("sidebar.rename")) {
      renameDraft.set(b.name)
      renameId.set(b.id)
    } else if (label === t("sidebar.exportChat")) exportTranscript(b)
    else if (label === t("settings.bots.dismiss")) dangerId.set(b.id)
    else {
      const target = props.spaces().find((s) => t("sidebar.moveToNamedSpace", { name: s.name }) === label)
      if (target) {
        props.onMoveBotToSpace(b.id, target.id)
        announce(t("sidebar.movedToSpace", { bot: b.name, space: target.name }))
      }
    }
  }
  /** 桌面悬停进出：离开时先确认自己还是当前悬停行，免得 i 行 → j 行时被 i 清掉。 */
  const hoverOn = (id: string) => () => hoverId.set(id)
  const hoverOff = (id: string) => () => {
    if (hoverId() === id) hoverId.set(null)
  }

  const bubbleFor = (b: Bot): string | null => {
    if (props.typing()[b.id]) return "typing"
    if (b.unread) return preview(b.messages.at(-1))
    return null
  }
  // 置顶区有没有气泡（决定整行的顶部留白）：computed 只在 bots/typing 变了才重算，
  // 原来是每行 paddingTop 里调一遍（N 行 × O(pins×消息)）。
  const anyBubble = computed(() => pins().some((b) => bubbleFor(b)))

  // 列表的排序 / 增删 / 打字气泡留白变化都交给宿主布局动画：
  // 同一拍只调一轮 animateLayout，行与网格在 UI 线程上滑到新位置。
  let pinnedGridRef: ViewRef | null = null
  let lastLayoutKey = `${anyBubble()}|${pins().map((b) => b.id).join(",")}|${list().map((b) => b.id).join(",")}`
  effect(() => {
    const key = `${anyBubble()}|${pins().map((b) => b.id).join(",")}|${list().map((b) => b.id).join(",")}`
    if (key === lastLayoutKey) return
    lastLayoutKey = key
    if (reduceMotion()) return
    pinnedGridRef?.animateLayout(SPRING_SNAPPY)
    for (const b of pins()) rowNodes[b.id]?.animateLayout(SPRING_SNAPPY)
    for (const b of list()) rowNodes[b.id]?.animateLayout(SPRING_SNAPPY)
  })

  return (
    <If when={props.visible()}>
    <View
      style={{
        flexShrink: 0,
        minHeight: 0,
        flexDirection: "column",
        backgroundColor: bg().color,
        backgroundImage: bg().gradient,
        width: desktop ? width() : "100%",
        borderRightWidth: desktop ? 1 : 0,
        borderRightColor: "rgba(0,0,0,0.06)",
        position: "relative",
      }}
    >
      {/* 桌面顶行（Search/New）：系统标题栏已隐藏（壳 + App.tsx），原生红绿灯
          居中在本行里、落在左侧空白处。高度必须与壳的 52pt 标题栏一致
          （`titleBar.height`）。本行是窗口拖拽区（COMPAT C-23/C-24）。
          原主页按钮按 2026-10-27 人工指示移除，替换为搜索（⌘K）按钮。 */}
      {desktop && (
        <View
          style={{
            height: 52,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: 20,
            paddingRight: 12,
          }}
        >
          {/* 窗口拖拽区：占满左侧空白区域，不覆盖右侧按钮 */}
          <View
            desktop={{ windowDrag: true }}
            style={{
              flex: 1,
              height: "100%",
            }}
          />
          <View
            desktop={{ windowDrag: false }}
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <StyledButton
              label={`${t("sidebar.search")} (⌘K)`}
              icon="search"
              iconOnly
              variant={2}
              size="md"
              onPress={props.onSearch}
            />
            <View ref={newButtonRef}>
              <StyledButton
                label={t("sidebar.newBotOrGroup")}
                icon="plus"
                iconOnly
                variant={0}
                size="md"
                onPress={openNewMenu}
              />
            </View>
          </View>
        </View>
      )}

      {/* 当前空间内容容器：切换空间时按方向播 ±8pt 水平平移淡入（类 Arc 空间切换）。 */}
      <View
        style={[
          { flex: 1, minHeight: 0, flexDirection: "column", position: "relative", overflow: "hidden" },
          spaceMotion.style,
        ]}
      >
      {/* 桌面端空间标题行：展示当前空间图标、名称、助理数量与编辑入口。 */}
      <If when={desktop}>
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: 14,
            paddingRight: 10,
            paddingTop: 2,
            paddingBottom: 6,
            gap: 8,
          }}
        >
          <View
            role="button"
            accessibilityLabel={`编辑「${currentSpace().name}」空间`}
            onPress={() => openEditSpace(currentSpace())}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minWidth: 0,
              flexShrink: 1,
              borderRadius: 10,
              paddingHorizontal: 6,
              paddingVertical: 4,
              marginLeft: -6,
              cursor: "pointer",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: "rgba(0,0,0,0.045)" }}
            activeStyle={{ backgroundColor: "rgba(0,0,0,0.07)" }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 7,
                backgroundColor: "rgba(0,0,0,0.055)",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icons name={currentSpace().icon} size={13} strokeWidth={2.2} color={currentSpace().color} />
            </View>
            <Text
              style={{
                numberOfLines: 1,
                flexShrink: 1,
                fontSize: 14,
                fontWeight: "600",
                letterSpacing: -0.15,
                color: "#141414",
              }}
            >
              {currentSpace().name}
            </Text>
            <If when={spaceBots().length > 0}>
              <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.36)" }}>
                {spaceBots().length}
              </Text>
            </If>
          </View>
          <StyledButton
            label={`管理「${currentSpace().name}」空间`}
            icon="ellipsis"
            iconOnly
            variant={4}
            size="sm"
            onPress={() => openEditSpace(currentSpace())}
          />
        </View>
      </If>

      {/* 移动端大标题：展示当前空间名称与状态 */}
      <If when={!desktop}>
        <View style={{ flexShrink: 0, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View
              role="button"
              accessibilityLabel={`管理「${currentSpace().name}」空间`}
              onPress={() => openEditSpace(currentSpace())}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name={currentSpace().icon} size={22} strokeWidth={2.2} color={currentSpace().color} />
                <Text style={{ fontSize: 32, fontWeight: "600", lineHeight: 38, letterSpacing: -0.68 }}>
                  {currentSpace().name}
                </Text>
              </View>
              <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
                {(() => {
                  const n = spaceBots().filter((b) => props.typing()[b.id]).length
                  return n ? `${n} 个在干活` : `${spaceBots().length} 位助理`
                })()}
              </Text>
            </View>
            <View style={{ marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 8 }}>
              {/* 顶栏动作钮一律画廊 Kit（与桌面端“搜索 / 招募助理”同一套）：
                  内嵌搜索框移除后，移动端在顶栏提供快速搜索按钮 */}
              <StyledButton
                label={t("sidebar.search")}
                icon="search"
                iconOnly
                variant={2}
                size="lg"
                onPress={props.onSearch}
              />
              <View ref={newButtonRef}>
                <StyledButton
                  label={t("sidebar.newBotOrGroup")}
                  icon="plus"
                  iconOnly
                  variant={0}
                  size="lg"
                  onPress={openNewMenu}
                />
              </View>
            </View>
          </View>
        </View>
      </If>

      <ScrollShadow
        edge={bg().base}
        edgeTop={bg().top}
        edgeBottom={bg().bottom}
        scrollbar={false}
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingLeft: 4, paddingRight: 6, paddingTop: 4, paddingBottom: 88, gap: 1 }}
      >
        {/* 引导态：把正在创建的助理当一行列出来（名称 / 形象随引导实时变）。
            不可点、无更多菜单——它还不是真实助理；引导完成后同一位置变成真实行。
            用 `<Each>` 而不是直接写：`Avatar` 吃的是静态 `look`，只有在 Each 的
            回调里才能随预览信号重跑（C-28：组件体只跑一次）。 */}
        <If when={!!props.preview?.()}>
          <Each of={[props.preview?.()]} key={() => "onboarding-preview"}>
            {(b) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 15, paddingLeft: 4, paddingRight: 12, paddingVertical: 2 }}>
                <Avatar look={b()!} size={64} animated />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 16, letterSpacing: -0.16, fontWeight: "500" }}>
                    {b()?.name ?? ""}
                  </Text>
                  <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 14.5, color: "#2F6BEA" }}>
                    {t("sidebar.creating")}
                  </Text>
                </View>
              </View>
            )}
          </Each>
        </If>

        {/* 空态：全局无助理 vs 当前空间尚无助理。 */}
        <If when={!props.preview?.() && spaceBots().length === 0}>
          <View style={{ alignItems: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 28 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: "rgba(0,0,0,0.65)", textAlign: "center" }}>
              {bots().length === 0 ? t("sidebar.emptyTitle") : t("sidebar.emptySpaceTitle", { name: currentSpace().name })}
            </Text>
            <Text style={{ textAlign: "center", fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.42)" }}>
              {bots().length === 0
                ? t("sidebar.emptySub")
                : t("sidebar.emptySpaceSub")}
            </Text>
            <If when={bots().length > 0}>
              <View style={{ marginTop: 4 }}>
                <StyledButton
                  label={t("sidebar.recruitHere")}
                  icon="plus"
                  variant={1}
                  size="sm"
                  onPress={props.onNew}
                />
              </View>
            </If>
          </View>
        </If>

        {/* 置顶区：3 列网格 */}
        {pins().length > 0 && (
          <View ref={(node) => pinnedGridRef = node} style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
            <Each of={pins()} key={(b) => b.id}>
              {(b) => (
                <View
                  ref={rowRef(b().id)}
                  onMouseEnter={desktop ? hoverOn(b().id) : undefined}
                  onMouseLeave={desktop ? hoverOff(b().id) : undefined}
                  style={{
                    width: "33.33%",
                    alignItems: "center",
                    position: "relative",
                    paddingBottom: 10,
                    paddingTop: anyBubble() ? 36 : 12,
                  }}
                >
                  <View
                    onPress={() => props.onSelect(b().id)}
                    onLongPress={() => openMenuFor(b().id, rowNodes[b().id])}
                    role="button"
                    style={{
                      alignItems: "center",
                      width: "100%",
                      ...MOTION_FEEDBACK,
                    }}
                    activeStyle={{ transform: [{ scale: 0.96 }] }}
                  >
                    <Bubble bubble={() => bubbleFor(b())} />
                    <View style={{ position: "relative" }}>
                      <Avatar look={b()} size={desktop ? 64 : 76} state={() => (props.typing()[b().id] ? "running" : "idle")} />
                      {b().unread && <UnreadDot size={16} top={0} right={-2} border={3} ring={bg().base} />}
                    </View>
                    <View
                      style={{
                        marginTop: 8,
                        width: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                      }}
                    >
                      <Text
                        style={{
                          numberOfLines: 1,
                          flexShrink: 1,
                          textAlign: "center",
                          fontSize: desktop ? 12 : 12.5,
                          fontWeight: b().unread ? "600" : "400",
                          color: b().unread ? "#141414" : "rgba(0,0,0,0.65)",
                        }}
                      >
                        {b().name}
                      </Text>
                      <ImNameBadges botId={b().id} size={13} />
                    </View>
                  </View>
                  {/* 桌面悬停才出现的 ⋯ 按钮，精确锚定浮层位置 */}
                  <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                    <FadeIn
                      anchor={buttonRef(b().id)}
                      style={{ position: "absolute", right: 6, top: anyBubble() ? 32 : 8 }}
                    >
                      <Button
                        accessibilityLabel={`${b().name} 的更多操作`}
                        onPress={() => openMenuFor(b().id, buttonNodes[b().id])}
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor:
                            menuId() === b().id ? "#F0F0F0" : "#FFFFFF",
                          borderWidth: 1,
                          borderColor: "rgba(0,0,0,0.12)",
                          boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                          ...MOTION_FEEDBACK,
                        }}
                        hoverStyle={{
                          backgroundColor: "#F5F5F5",
                          borderColor: "rgba(0,0,0,0.18)",
                        }}
                        activeStyle={{
                          backgroundColor: "#EAEAEA",
                        }}
                        focusStyle={{ boxShadow: FOCUS_RING }}
                      >
                        <Icons name="ellipsis" size={13} color="rgba(0,0,0,0.7)" />
                      </Button>
                    </FadeIn>
                  </If>
                </View>
              )}
            </Each>
          </View>
        )}

        {pins().length > 0 && list().length > 0 && (
          <View style={{ marginHorizontal: 12, marginBottom: 4, height: 1, backgroundColor: "rgba(0,0,0,0.05)" }} />
        )}

        {/* 普通列表 */}
        <Each of={list()} key={(b) => b.id}>
          {(b) => {
            const active = () => b().id === props.activeId()
            const isTyping = () => !!props.typing()[b().id]
            return (
              <View
                ref={rowRef(b().id)}
                onMouseEnter={desktop ? hoverOn(b().id) : undefined}
                onMouseLeave={desktop ? hoverOff(b().id) : undefined}
                style={{ position: "relative" }}
              >
                <View
                  onPress={() => props.onSelect(b().id)}
                  onLongPress={() => openMenuFor(b().id, rowNodes[b().id])}
                  role="button"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 15,
                    paddingLeft: 4,
                    paddingRight: 12,
                    paddingVertical: 2,
                    backgroundColor: active() ? "rgba(0,0,0,0.055)" : "transparent",
                    ...MOTION_FEEDBACK,
                  }}
                  hoverStyle={{ backgroundColor: active() ? "rgba(0,0,0,0.075)" : "rgba(0,0,0,0.035)" }}
                  activeStyle={{ backgroundColor: "rgba(0,0,0,0.09)", transform: [{ scale: 0.99 }] }}
                >
                  <View style={{ position: "relative" }}>
                    <Avatar look={b()} size={64} state={() => (isTyping() ? "running" : "idle")} />
                    {b().unread && <UnreadDot size={14} top={-2} right={-2} border={2.5} ring={bg().base} />}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
                        <Text
                          style={{
                            numberOfLines: 1,
                            flexShrink: 1,
                            fontSize: 16,
                            letterSpacing: -0.16,
                            fontWeight: b().unread ? "600" : "500",
                          }}
                        >
                          {b().name}
                        </Text>
                        <ImNameBadges botId={b().id} />
                      </View>
                      <Text style={{ flexShrink: 0, fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
                        {b().time}
                      </Text>
                    </View>
                    <Text
                      style={{ numberOfLines: 1, marginTop: 2,
                        fontSize: 14.5,
                        color: isTyping()
                          ? "#2F6BEA"
                          : b().unread
                            ? "rgba(0,0,0,0.7)"
                            : "rgba(0,0,0,0.45)",
                      }}
                    >
                      {isTyping() ? t("sidebar.working") : lastPreview(b().messages)}
                    </Text>
                  </View>
                </View>

                <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                  <FadeIn
                    anchor={buttonRef(b().id)}
                    style={{ position: "absolute", right: 10, top: "50%", marginTop: -13 }}
                  >
                    <Button
                      accessibilityLabel={`${b().name} 的更多操作`}
                      onPress={() => openMenuFor(b().id, buttonNodes[b().id])}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 999,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor:
                          menuId() === b().id ? "#F0F0F0" : "#FFFFFF",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.12)",
                        boxShadow: "0 1px 2px rgba(0,0,0,0.06)",
                        ...MOTION_FEEDBACK,
                      }}
                      hoverStyle={{
                        backgroundColor: "#F5F5F5",
                        borderColor: "rgba(0,0,0,0.18)",
                      }}
                      activeStyle={{
                        backgroundColor: "#EAEAEA",
                      }}
                      focusStyle={{ boxShadow: FOCUS_RING }}
                    >
                      <Icons name="ellipsis" size={14} color="rgba(0,0,0,0.7)" />
                    </Button>
                  </FadeIn>
                </If>
              </View>
            )
          }}
        </Each>

        {props.groups().length > 0 && (
          <View style={{ marginTop: 10 }}>
            <View style={{ marginHorizontal: 12, marginBottom: 4, height: 1, backgroundColor: "rgba(0,0,0,0.05)" }} />
            <Text style={{ paddingHorizontal: 14, paddingBottom: 4, fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.38)" }}>
              {t("sidebar.groups")}
            </Text>
            <Each of={props.groups()} key={(g) => g.id}>
              {(g) => {
                const active = () => g().id === props.activeGroupId()
                const last = () => g().messages.at(-1)
                return (
                  <View
                    onPress={() => props.onSelectGroup(g().id)}
                    role="button"
                    accessibilityLabel={`${t("sidebar.groups")} ${g().title}`}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      borderRadius: 15,
                      paddingLeft: 4,
                      paddingRight: 12,
                      paddingVertical: 2,
                      backgroundColor: active() ? "rgba(0,0,0,0.055)" : "transparent",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ backgroundColor: active() ? "rgba(0,0,0,0.075)" : "rgba(0,0,0,0.035)" }}
                    activeStyle={{ backgroundColor: "rgba(0,0,0,0.09)", transform: [{ scale: 0.99 }] }}
                  >
                    <View
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 16,
                        backgroundColor: "rgba(0,0,0,0.06)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icons name="users" size={21} color="rgba(0,0,0,0.55)" />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ numberOfLines: 1, fontSize: 16, letterSpacing: -0.16, fontWeight: active() ? "600" : "500", color: "#141414" }}>
                        {g().title}
                      </Text>
                      <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
                        {last() ? `${last()!.senderName}：${last()!.body}` : t("sidebar.membersCount", { count: g().members.length })}
                      </Text>
                    </View>
                  </View>
                )
              }}
            </Each>
          </View>
        )}

        {!desktop && (
          <Text
            style={{
              paddingTop: 16,
              paddingBottom: 8,
              fontSize: 12.5,
              color: "rgba(0,0,0,0.3)",
              textAlign: "center",
            }}
          >
            {t("sidebar.longPressPin")}
          </Text>
        )}
      </ScrollShadow>
      </View>

      {/* 底部操作区：类 Arc 浏览器空间切换栏——桌面放「头像菜单 + 空间切换条 + 连接手机」，移动端居中放空间切换条。 */}
      {(() => {
        const spaceSwitcher = (
          <View
            accessibilityLabel="空间切换"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              padding: 3,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.05)",
            }}
          >
            <Each of={props.spaces()} key={(s) => s.id}>
              {(s) => {
                const active = () => s().id === currentSpace().id
                const showName = () => props.spaces().length <= 3 && active()
                return (
                  <View
                    role="button"
                    accessibilityLabel={`切换到「${s().name}」空间`}
                    onPress={() => props.onSelectSpace(s().id)}
                    onLongPress={() => openEditSpace(s())}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5,
                      height: 28,
                      paddingHorizontal: showName() ? 10 : 8,
                      borderRadius: 999,
                      backgroundColor: active() ? "#FFFFFF" : "transparent",
                      boxShadow: active() ? "0 1px 3px rgba(0,0,0,0.08)" : undefined,
                      cursor: "pointer",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{
                      backgroundColor: active() ? "#FFFFFF" : "rgba(0,0,0,0.06)",
                    }}
                    activeStyle={{ transform: [{ scale: 0.95 }] }}
                  >
                    <Icons
                      name={s().icon}
                      size={14}
                      strokeWidth={active() ? 2.2 : 1.9}
                      color={active() ? s().color : "rgba(0,0,0,0.46)"}
                    />
                    <If when={showName()}>
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "600",
                          color: "#141414",
                          numberOfLines: 1,
                        }}
                      >
                        {s().name}
                      </Text>
                    </If>
                  </View>
                )
              }}
            </Each>
            <View
              role="button"
              accessibilityLabel="新建空间"
              onPress={openCreateSpace}
              style={{
                width: 26,
                height: 26,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.06)" }}
              activeStyle={{ backgroundColor: "rgba(0,0,0,0.1)", transform: [{ scale: 0.94 }] }}
            >
              <Icons name="plus" size={13} strokeWidth={2.2} color="rgba(0,0,0,0.45)" />
            </View>
          </View>
        )
        return (
          <If
            when={desktop}
            else={
              <View
                style={{
                  flexShrink: 0,
                  paddingHorizontal: 12,
                  paddingTop: 6,
                  paddingBottom: 14,
                  alignItems: "center",
                }}
              >
                {spaceSwitcher}
              </View>
            }
          >
            <View
              style={{
                flexShrink: 0,
                paddingHorizontal: 8,
                paddingTop: 4,
                paddingBottom: 14,
              }}
            >
              <View ref={bottomBarRef} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <View style={{ alignSelf: "flex-start" }}>
                  <StyledButton
                    label={t("sidebar.accountMenu")}
                    iconOnly
                    size="sm"
                    variant={4}
                    onPress={openAccountMenu}
                    lead={
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 999,
                          backgroundColor: "rgba(0,0,0,0.05)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                          {initialsOf(props.userName())}
                        </Text>
                      </View>
                    }
                  />
                </View>
                {spaceSwitcher}
                <View style={{ alignSelf: "flex-start" }}>
                  <StyledButton
                    label={t("sidebar.connectPhone")}
                    icon="smartphone"
                    iconOnly
                    size="sm"
                    variant={3}
                    onPress={openPairing}
                  />
                </View>
              </View>
            </View>
          </If>
        )
      })()}

      {/* 账户菜单：与「连接手机」同一口径——宽度随侧栏、圆角 20、只靠 overlay 阴影、
          p 10 / gap 10、无描边。个人信息与订阅 / 用量走 MenuBody 的 header 槽位，
          操作条目本身复用画廊菜单行（图标 / 危险色 / hover 底同源），不再手搓。 */}
      <KitPopover
        open={accountMenu.open}
        anchor={accountMenuAnchor}
        width={bottomPopoverWidth}
        placement="top"
        align="center"
        offset={4}
        onClose={closeAccountMenu}
      >
        <MenuBody
          items={accountMenuEntries()}
          picked={() => ""}
          onPick={pickAccountMenu}
          width={bottomPopoverWidth}
          header={
            <View style={{ gap: 8, paddingTop: 4, paddingBottom: 10 }}>
              {/* 账户：头像 + 昵称与邮箱 / 账户状态 */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 8,
                  paddingTop: 2,
                  paddingBottom: 2,
                }}
              >
                <KitAvatar sizePx={34} fontPx={12} src={liveAccount()?.image ?? undefined}>
                  {initialsOf(accountDisplayName())}
                </KitAvatar>
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 14.5, fontWeight: "600", color: T.foreground }}>
                    {accountDisplayName()}
                  </Text>
                  <Text style={{ numberOfLines: 1, fontSize: 12, color: T.muted }}>
                    {accountSubtitle()}
                  </Text>
                </View>
              </View>

              {/* 当前套餐与 24 小时额度：进度条与设置页「套餐」同口径，不再另放「查看额度」。 */}
              <View style={{ marginHorizontal: 8, borderRadius: 14, backgroundColor: T.defaultBg, padding: 10, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "600", color: T.foreground }}>
                      {t("sidebar.currentPlan", { plan: planTitle() })}
                    </Text>
                    <Text style={{ numberOfLines: 1, fontSize: 12, color: T.muted }}>{quotaSub()}</Text>
                  </View>
                  <ButtonGroup
                    size="sm"
                    variant={0}
                    items={[
                      {
                        label: t("sidebar.upgrade"),
                        icon: "sparkles",
                        onPress: () => {
                          closeAccountMenu()
                          if (props.onUpgrade) props.onUpgrade()
                          else openBillingCheckout("pro")
                        },
                      },
                    ]}
                  />
                </View>
                <If when={weeklyRemaining() != null}>
                  <Track
                    value={quotaRatio()}
                    height={6}
                    color={quotaRatio() <= 0.15 ? "warning" : "accent"}
                  />
                </If>
              </View>
            </View>
          }
        />
      </KitPopover>

      <KitPopover
        open={pairing.open}
        anchor={pairingAnchor}
        width={bottomPopoverWidth}
        placement="top"
        align="center"
        offset={4}
        onClose={closePairing}
      >
        <View
          style={{
            width: bottomPopoverWidth(),
            borderRadius: 20,
            backgroundColor: T.surface,
            boxShadow: TShadow.overlay,
            padding: 10,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: T.foreground }}>连接 iPhone</Text>
              <Text style={{ fontSize: 12, color: T.muted }}>
                {pairingState() === "ready"
                  ? pairingExpires() > Date.now()
                    ? `${Math.max(1, Math.ceil((pairingExpires() - Date.now()) / 60000))} 分钟内有效 · 只能领取一次`
                    : "邀请已过期 · 重新生成"
                  : "一次性加密邀请"}
              </Text>
            </View>
            <StyledButton
              label="重新生成"
              icon="rotate-ccw"
              iconOnly
              size="sm"
              variant={2}
              disabled={() => pairingState() === "loading"}
              onPress={() => {
                pairingKey = ""
                requestPairing()
              }}
            />
          </View>

          <If when={pairingState() === "loading"}>
            <View
              style={{
                height: 196,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 14,
                backgroundColor: T.defaultBg,
              }}
            >
              <Text style={{ fontSize: 13, color: T.muted }}>正在创建一次性邀请…</Text>
            </View>
          </If>

          <If when={pairingState() === "error"}>
            <View style={{ gap: 10, paddingVertical: 4 }}>
              <Text style={{ fontSize: 13, color: T.danger }}>{pairingError()}</Text>
              <View style={{ flexDirection: "row" }}>
                <StyledButton label="重试" variant={2} size="sm" onPress={requestPairing} />
              </View>
            </View>
          </If>

          <If when={pairingState() === "ready"}>
            <View style={{ gap: 8 }}>
              <View style={{ alignItems: "center" }}>
                <QrArrivalCanvas
                  value={pairingUrl}
                  open={() => pairing.open() && pairingState() === "ready"}
                  variant="dust"
                  cell={4}
                />
              </View>
              <Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>
                用 iPhone 相机扫描，或在 Pally「连接」页粘贴邀请。
              </Text>
              <StyledButton
                label={pairingCopied() ? "已复制" : "复制链接"}
                icon="copy"
                size="sm"
                variant={2}
                stretch
                onPress={copyPairingLink}
              />
            </View>
          </If>
        </View>
      </KitPopover>

      {/* 加号菜单：招募助理 / 创建群组（与 bot 菜单同一套 KitPopover + MenuBody）。 */}
      <KitPopover
        open={newMenu.open}
        anchor={newMenuAnchor}
        width={180}
        placement="bottom"
        align="end"
        offset={4}
        onClose={closeNewMenu}
      >
        <MenuBody items={newMenuEntries()} picked={() => ""} onPick={pickNewMenu} width={180} />
      </KitPopover>

      {/* 更多菜单：画廊 KitPopover（根 surface 顶层、精确锚在触发按钮上）+ MenuBody，
          点外部 / ESC 收起。 */}
      <KitPopover
        open={() => !!menuId()}
        anchor={menuAnchor}
        width={180}
        placement="bottom"
        align={menuAlign()}
        offset={4}
        onClose={closeMenu}
      >
        <MenuBody items={menuEntries()} picked={() => ""} onPick={pickMenu} width={180} />
      </KitPopover>

      {/* 重命名：Modal + 单行输入（保存走设置页同源的 onRename 回调）。 */}
      <If when={renameBot()}>
        {(rb) => (
          <Modal open={() => renameId() === rb().id} onClose={() => renameId.set(null)} width={360}>
            <View style={{ gap: 12 }}>
              <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>{t("sidebar.renameTitle")}</Text>
              <KitInput
                value={() => renameDraft()}
                onChange={(next: string) => renameDraft.set(next)}
                placeholder={t("settings.bots.newNamePlaceholder")}
              />
              <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                <StyledButton label={t("common.cancel")} variant={4} size="sm" onPress={() => renameId.set(null)} />
                <StyledButton
                  label={t("common.save")}
                  variant={0}
                  size="sm"
                  onPress={() => {
                    const name = renameDraft().trim()
                    if (name !== "") props.onRename?.(rb().id, name)
                    renameId.set(null)
                  }}
                />
              </View>
            </View>
          </Modal>
        )}
      </If>

      {/* 新建 / 编辑空间弹窗（类 Arc 空间：名称 + 图标 + 点缀色 + 删除） */}
      <Modal open={() => spaceModalMode() !== null} onClose={closeSpaceModal} width={380}>
        <View style={{ gap: 14 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
            {spaceModalMode() === "create" ? t("sidebar.newSpace") : t("sidebar.manageSpace")}
          </Text>
          <KitInput
            value={() => spaceNameDraft()}
            onChange={(next: string) => spaceNameDraft.set(next)}
            placeholder={t("sidebar.spacePlaceholder")}
          />
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>{t("sidebar.spaceIcon")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {SPACE_ICONS.map((ic) => {
                const picked = () => spaceIconDraft() === ic
                return (
                  <View
                    role="button"
                    accessibilityLabel={`${t("sidebar.spaceIcon")} ${ic}`}
                    onPress={() => spaceIconDraft.set(ic)}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: picked() ? "rgba(0,0,0,0.09)" : "rgba(0,0,0,0.03)",
                      borderWidth: picked() ? 1.5 : 1,
                      borderColor: picked() ? spaceColorDraft() : "rgba(0,0,0,0.06)",
                      cursor: "pointer",
                      ...MOTION_FEEDBACK,
                    }}
                    hoverStyle={{ backgroundColor: "rgba(0,0,0,0.07)" }}
                  >
                    <Icons name={ic} size={16} color={picked() ? spaceColorDraft() : "rgba(0,0,0,0.6)"} />
                  </View>
                )
              })}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>{t("sidebar.spaceColor")}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {SPACE_COLORS.map((c) => {
                const picked = () => spaceColorDraft() === c
                return (
                  <View
                    role="button"
                    accessibilityLabel={`${t("sidebar.spaceColor")} ${c}`}
                    onPress={() => spaceColorDraft.set(c)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      backgroundColor: c,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: picked() ? 2.5 : 0,
                      borderColor: "#FFFFFF",
                      boxShadow: picked() ? `0 0 0 1.5px ${c}` : undefined,
                      cursor: "pointer",
                    }}
                  />
                )
              })}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 2 }}>
            <If
              when={spaceModalMode() === "edit" && props.spaces().length > 1 && !!spaceEditId()}
              else={<View />}
            >
              <StyledButton
                label={t("sidebar.deleteSpace")}
                variant={6}
                size="sm"
                onPress={() => {
                  const id = spaceEditId()
                  closeSpaceModal()
                  if (id) props.onDeleteSpace(id)
                }}
              />
            </If>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <StyledButton label={t("common.cancel")} variant={4} size="sm" onPress={closeSpaceModal} />
              <StyledButton
                label={spaceModalMode() === "create" ? t("common.create") : t("common.save")}
                variant={0}
                size="sm"
                disabled={() => spaceNameDraft().trim() === ""}
                onPress={saveSpaceModal}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* 删除的二次确认：画廊 AlertDialog（红档）。开的时候才挂载，名字当场算。 */}
      <If when={dangerBot()}>
        {(db) => (
          <AlertDialog
            open={() => dangerId() === db().id}
            onOpenChange={(open) => {
              if (!open) dangerId.set(null)
            }}
            heading={t("settings.bots.dismissHeading", { name: db().name })}
            body={t("settings.bots.dismissBody")}
            cancel={t("common.cancel")}
            confirm={t("settings.bots.dismiss")}
            confirmVariant={5}
            status="danger"
            onConfirm={() => props.onDelete(db().id)}
          />
        )}
      </If>

      {/* 桌面端右边缘拖拽调宽手柄：与右栏同款（10pt 热区 + 3pt 竖条），
          完整落在栏内，避免 macOS AppKit hitTest 裁掉负坐标区域。 */}
      {desktop && (
        <View
          {...resizePan.panHandlers}
          onMouseEnter={() => isHoveringHandle.set(true)}
          onMouseLeave={() => isHoveringHandle.set(false)}
          accessibilityLabel="拖拽调整左侧边栏宽度"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: 10,
            zIndex: 99,
            cursor: "col-resize",
            alignItems: "flex-end",
            justifyContent: "center",
            backgroundColor: isDragging()
              ? "rgba(0,0,0,0.08)"
              : isHoveringHandle()
                ? "rgba(0,0,0,0.04)"
                : "transparent",
            ...MOTION_FEEDBACK,
          }}
        >
          <View
            style={{
              width: 3,
              height: isDragging() ? 48 : 32,
              marginRight: 1,
              borderRadius: 999,
              backgroundColor: isDragging()
                ? "rgba(0,0,0,0.38)"
                : isHoveringHandle()
                  ? "rgba(0,0,0,0.24)"
                  : "rgba(0,0,0,0.12)",
              ...MOTION_FEEDBACK,
            }}
          />
        </View>
      )}
    </View>
    </If>
  )
}

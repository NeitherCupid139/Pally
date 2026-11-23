// Sidebar —— Bot 列表：顶行（搜索 / New）/ 置顶网格 / 列表行 / 更多菜单 / 用户行。
//
// 平台差异（编号见 COMPAT.md）：
// - 更多菜单：桌面端**悬停行才出现 ⋯ 钮**（`onMouseEnter` / `onMouseLeave` + 信号 +
//   `<If>`），点它开菜单；触屏走 `onLongPress`（NSH 无右键 API）。菜单本身是
//   组件画廊的 `KitPopover` + `MenuBody`（锚在行上、根 surface 顶层，点外部 /
//   ESC 收起），删除的二次确认是画廊 `AlertDialog`（C-10 / C-11）。
// - 搜索统一由顶栏搜索按钮（或 ⌘K）呼出命令面板；侧栏内的内嵌搜索框已按指示移除。
// - 顶行是窗口拖拽区，不画自制红黄绿灯（C-23 / C-24）。

import { Clipboard, Image, PanResponder, Text, View, announce, computed, effect, signal, type Align, type ViewRef } from "nsh"
import { Button } from "nsh/base"
import { KitPopover, StyledButton, T, TShadow } from "../../../components/src/kit/kit"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { MenuBody, Tabs, type MenuEntry } from "../../../components/src/kit/kit-navigation"
import type { AppId, Bot, Message } from "../data"
import { cardToText, weatherToText } from "../card-text"
import type { GroupView } from "./AssistantGroupsPage"
import type { Task } from "./Tasks"
import Home from "./Home"
import { initialsOf, MAX_PINS } from "../data"
import { appIcon } from "../asset-registry"
import { IM_PROVIDERS, imProvidersForBot } from "../im-providers"
import { stripQuotePrefix, useIsDesktop } from "../lib"
import { getItem, setItem } from "../store"

/** 助理头像右下角的 IM 通道徽标：优先用真实品牌图标，缺省回落品牌色块 + 单字
 *  （多个通道叠画太挤，只画第一个；未绑定不画）。环色跟所在底（仿未读红点的做法）。 */
function ImBadge(props: { botId: string; ring: string; size?: number }) {
  const providers = () => imProvidersForBot(props.botId)
  const size = props.size ?? 18
  const first = () => providers()[0]
  const icon = () => (first() ? appIcon(first()) : undefined)
  return (
    <If when={providers().length > 0}>
      <View
        style={{
          position: "absolute",
          right: -size / 4,
          bottom: -size / 4,
          width: size,
          height: size,
          borderRadius: 999,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: icon() ? props.ring : IM_PROVIDERS[first()].brand,
          borderWidth: 2,
          borderColor: props.ring,
        }}
      >
        <If
          when={!!icon()}
          else={
            <Text style={{ fontSize: size * 0.5, fontWeight: "700", color: "#fff" }}>
              {IM_PROVIDERS[first()].glyph}
            </Text>
          }
        >
          <Image src={icon()!} style={{ width: size - 4, height: size - 4, borderRadius: 999 }} />
        </If>
      </View>
    </If>
  )
}
import { sidebarBg, type SidebarBgId } from "../theme"
import {
  accountLogout,
  accountUsageDaily,
  accountUsageStatus,
  openBillingCheckout,
  requestAccountUsageDaily,
  settingsCall,
} from "../bridge"
import type { UsageDailyRow } from "../bridge"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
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
        case "meeting":
          return `纪要：${c.data.title}`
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

/** 打字中的三点气泡。 */
function Bubble(props: { bot: Bot; bubble: string }) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 6,
        zIndex: 1,
        alignItems: "center",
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
        {props.bubble === "typing" ? (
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
            {props.bubble}
          </Text>
        )}
      </View>
    </View>
  )
}

export default function Sidebar(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bots: () => Bot[]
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
  /** 左栏两屏：`list` = 助理列表，`home` = 负一屏（原主页内容，见 COMPAT C-123）。 */
  screen: () => "list" | "home"
  onScreen: (screen: "list" | "home") => void
  /** 负一屏要用的主页数据与动作（原 Home 的入参，原样透传）。 */
  tasks: () => Task[]
  connections: () => Record<AppId, boolean>
  onConnect: (app: AppId) => void
  onSidePanel: () => void
  sideOpen: () => boolean
  onSearch?: () => void
  onSelect: (id: string) => void
  onNew: () => void
  /** 加号菜单的第二项：直接进入助理群组的建群流程。 */
  onCreateGroup: () => void
  onSettings: () => void
  onTogglePin: (id: string) => void
  onToggleUnread: (id: string) => void
  onDelete: (id: string) => void
  /** 重命名会话（设置页同源回调；不传则菜单里不给入口）。 */
  onRename?: (id: string, name: string) => void
  userName: () => string
  appearance?: () => "system" | "light" | "dark"
  onAppearanceChange?: (mode: "system" | "light" | "dark") => void
  /** 侧栏背景档位（设置 → 通用 → 外观）。缺省 = 纯色档。 */
  background?: () => SidebarBgId
}) {
  // NSH：解构 props 会把响应式 getter 变成快照（组件体只跑一次），
  // 动态值一律经 `props.` 读（见 COMPAT C-28）。
  const bots = () => props.bots()
  const menuId = signal<string | null>(null)
  const accountMenuOpen = signal(false)
  const accountAnchorNode = signal<ViewRef | null>(null)
  let accountButtonNode: ViewRef | null = null
  const accountButtonRef = (node: ViewRef) => {
    accountButtonNode = node
  }
  /** 连接手机弹窗：一次性邀请由宿主壳转 IPC 创建，链接只用来本地画二维码。 */
  const pairingOpen = signal(false)
  const pairingAnchorNode = signal<ViewRef | null>(null)
  let pairingButtonNode: ViewRef | null = null
  const pairingButtonRef = (node: ViewRef) => {
    pairingButtonNode = node
  }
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
  const newMenuOpen = signal(false)
  const newMenuAnchorNode = signal<ViewRef | null>(null)
  let newButtonNode: ViewRef | null = null
  const newButtonRef = (node: ViewRef) => {
    newButtonNode = node
  }
  const newMenuAnchor = () => newMenuAnchorNode()
  const newMenuEntries = (): MenuEntry[] => [
    { label: "招募助理", icon: "plus" },
    { label: "创建群组", icon: "users" },
  ]
  const openNewMenu = () => {
    closeMenu()
    closeAccountMenu()
    newMenuAnchorNode.set(newButtonNode)
    newMenuOpen.set(true)
  }
  const closeNewMenu = () => {
    newMenuOpen.set(false)
    newMenuAnchorNode.set(null)
  }
  const pickNewMenu = (label: string) => {
    closeNewMenu()
    if (label === "招募助理") props.onNew()
    else if (label === "创建群组") props.onCreateGroup()
  }
  const desktop = useIsDesktop()

  const MIN_SIDEBAR_WIDTH = 220
  const MAX_SIDEBAR_WIDTH = 500
  const DEFAULT_SIDEBAR_WIDTH = 300

  const width = signal(DEFAULT_SIDEBAR_WIDTH)
  const isDragging = signal(false)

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

  let startWidth = DEFAULT_SIDEBAR_WIDTH
  // 拖拽只移动一根参考线（translateX 走合成层，不触发 Yoga），松手才一次性
  // 提交宽度——此前每帧改 width() 会让整个会话列逐帧全量重排，长对话拖宽
  // 有明显粘滞（2026-11-22 人工指示）。rAF 每帧最多更新一次参考线位置。
  const dragGuide = signal(0)
  let dragFrame = 0
  let dragTarget = DEFAULT_SIDEBAR_WIDTH
  const commitDragGuide = () => {
    dragFrame = 0
    dragGuide.set(dragTarget - startWidth)
  }
  const cancelDragFrame = () => {
    if (dragFrame) {
      cancelAnimationFrame(dragFrame)
      dragFrame = 0
    }
  }
  const commitDrag = () => {
    cancelDragFrame()
    width.set(dragTarget)
    dragGuide.set(0)
    isDragging.set(false)
    void setItem("pally.sidebar_width", String(width())).catch(() => {})
  }
  const resizePan = PanResponder.create({
    onStartShouldSetPanResponder: () => desktop,
    onMoveShouldSetPanResponder: () => desktop,
    onPanResponderGrant: () => {
      isDragging.set(true)
      startWidth = width()
      dragTarget = startWidth
      dragGuide.set(0)
    },
    onPanResponderMove: (_e, gs) => {
      dragTarget = Math.round(
        Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, startWidth + gs.dx))
      )
      if (!dragFrame) dragFrame = requestAnimationFrame(commitDragGuide)
    },
    onPanResponderRelease: commitDrag,
    onPanResponderTerminate: commitDrag,
  })

  const pins = computed(() => bots().filter((b) => b.pinned))
  // 非置顶会话最近活跃在前：按最后一条消息的 sentAt 倒序；没消息的按原相对
  // 顺序沉底（新建会话在数组头，天然排在最前）。置顶区维持原数组序。
  const list = computed(() =>
    bots()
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
    accountMenuOpen.set(false)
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
    accountMenuOpen.set(false)
    accountAnchorNode.set(null)
  }
  const openAccountMenu = () => {
    if (accountMenuOpen()) {
      closeAccountMenu()
      return
    }
    closeNewMenu()
    closeMenu()
    accountAnchorNode.set(accountButtonNode)
    accountMenuOpen.set(true)
  }
  effect(() => {
    if (accountMenuOpen()) requestAccountUsageDaily(30)
  })
  const closePairing = () => {
    pairingOpen.set(false)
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
    if (pairingOpen()) {
      closePairing()
      return
    }
    closeAccountMenu()
    closeNewMenu()
    closeMenu()
    pairingAnchorNode.set(pairingButtonNode)
    pairingOpen.set(true)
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
  const accountUsageSummary = () => {
    if (accountUsageStatus() === "error") return "本地用量暂不可用"
    const data = accountUsageDaily()
    if (!data) return "正在读取最近 30 天用量…"
    if (data.daily.length === 0) return "最近 30 天暂无用量记录"
    const totals = summarizeUsageDaily(data.daily)
    return `${totals.calls} 次调用 · ${totals.tokens} tokens`
  }
  const accountMenuAction = (
    label: string,
    icon: "settings" | "power",
    onPick: () => void,
    danger = false,
  ) => (
    <Button
      onPress={() => {
        closeAccountMenu()
        onPick()
      }}
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 36,
        paddingHorizontal: 8,
        borderRadius: 16,
      }}
      hoverStyle={{ backgroundColor: T.defaultBg }}
      activeStyle={{ backgroundColor: T.defaultHover }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <View style={{ width: 16, alignItems: "center" }}>
        <Icons name={icon} size={16} color={danger ? T.danger : T.muted} />
      </View>
      <Text style={{ fontSize: 14, color: danger ? T.danger : T.foreground }}>{label}</Text>
    </Button>
  )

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

  const canPinBot = (b: Bot) => b.pinned || pinCount() < MAX_PINS


  const menuEntries = (): MenuEntry[] => {
    const b = menuBot()
    if (!b) return []
    return [
      {
        label: b.pinned ? "取消置顶" : canPinBot(b) ? "置顶" : `置顶位已满（${MAX_PINS}）`,
        icon: "pin",
        disabled: !canPinBot(b),
      },
      { label: b.unread ? "标为已读" : "标为未读", icon: "mail" },
      { label: "重命名", icon: "pencil" },
      { label: "导出对话", icon: "copy" },
      { label: "", separator: true },
      { label: "解除招募", icon: "trash", danger: true },
    ]
  }
  /** 「导出对话」：Markdown 转写复制到剪贴板（不落盘、不进对话）。 */
  const exportTranscript = (b: Bot) => {
    const md = transcriptOf(b)
    if (md === null) {
      announce("这个会话还没有消息可导出")
      return
    }
    void Clipboard.writeText(md).then(() => announce("已复制对话转写（Markdown），可粘贴到别处保存"))
  }
  /** 菜单项回调：先取回目标行（读 menuId），再收起菜单。 */
  const pickMenu = (label: string) => {
    const b = menuBot()
    closeMenu()
    if (!b) return
    if (label === "置顶" || label === "取消置顶") props.onTogglePin(b.id)
    else if (label === "标为已读" || label === "标为未读") props.onToggleUnread(b.id)
    else if (label === "重命名") {
      renameDraft.set(b.name)
      renameId.set(b.id)
    } else if (label === "导出对话") exportTranscript(b)
    else if (label === "解除招募") dangerId.set(b.id)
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
              label="搜索 (⌘K)"
              icon="search"
              iconOnly
              variant={2}
              size="md"
              onPress={props.onSearch}
            />
            <View ref={newButtonRef}>
              <StyledButton
                label="新建助理或群组"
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

      {/* 负一屏（原主页内容，2026-11-14 人工指示搬进左栏）：桌面不画任何 chrome——
          标题、返回、右侧面板钮都不要，对话页那枚「负一屏」钮再按一次就切回列表。
          移动端没有那枚钮（列表页上会话是卸载的），留一枚返回 + 搜索 / 新建。 */}
      <If when={props.screen() === "home"}>
        <If when={!desktop}>
          <View
            style={{
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 8,
              paddingTop: 10,
              paddingBottom: 2,
            }}
          >
            <StyledButton
              label="助理列表"
              icon="chevron-left"
              iconOnly
              variant={2}
              size="sm"
              onPress={() => props.onScreen("list")}
            />
            <View style={{ flex: 1 }} />
            <StyledButton
              label="搜索"
              icon="search"
              iconOnly
              variant={2}
              size="sm"
              onPress={props.onSearch}
            />
            <View ref={newButtonRef}>
              <StyledButton
                label="新建助理或群组"
                icon="plus"
                iconOnly
                variant={0}
                size="sm"
                onPress={openNewMenu}
              />
            </View>
          </View>
        </If>
        <Home
          tasks={props.tasks}
          userName={props.userName}
          connections={props.connections}
          visible={() => true}
          compact={() => true}
          fade={() => ({ edge: bg().base, top: bg().top, bottom: bg().bottom })}
          onConnect={props.onConnect}
          onOpen={props.onSelect}
          onSidePanel={props.onSidePanel}
          sideOpen={props.sideOpen}
        />
      </If>

      {/* 移动端大标题（只在助理列表这一屏；负一屏有自己的标题行） */}
      <If when={!desktop && props.screen() === "list"}>
        <View style={{ flexShrink: 0, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 10 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View>
              <Text style={{ fontSize: 34, fontWeight: "600", lineHeight: 38, letterSpacing: -0.68 }}>
                助理
              </Text>
              <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
                {(() => {
                  const n = bots().filter((b) => props.typing()[b.id]).length
                  return n ? `${n} 个在干活` : "一切妥当"
                })()}
              </Text>
            </View>
            <View style={{ marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 8 }}>
              {/* 顶栏动作钮一律画廊 Kit（与桌面端“搜索 / 招募助理”同一套）：
                  内嵌搜索框移除后，移动端在顶栏提供快速搜索按钮 */}
              <StyledButton
                label="搜索"
                icon="search"
                iconOnly
                variant={2}
                size="lg"
                onPress={props.onSearch}
              />
              <View ref={newButtonRef}>
                <StyledButton
                  label="新建助理或群组"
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

      {/* 助理列表这一屏：负一屏时整块不挂载（列表滚动区与底栏都不该占位）。 */}
      <If when={props.screen() === "list"}>
      <ScrollShadow
        edge={bg().base}
        edgeTop={bg().top}
        edgeBottom={bg().bottom}
        scrollbar={false}
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 8, paddingTop: 6, paddingBottom: 88, gap: 2 }}
      >
        {/* 引导态：把正在创建的助理当一行列出来（名称 / 形象随引导实时变）。
            不可点、无更多菜单——它还不是真实助理；引导完成后同一位置变成真实行。
            用 `<Each>` 而不是直接写：`Avatar` 吃的是静态 `look`，只有在 Each 的
            回调里才能随预览信号重跑（C-28：组件体只跑一次）。 */}
        <If when={!!props.preview?.()}>
          <Each of={[props.preview?.()]} key={() => "onboarding-preview"}>
            {(b) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 11 }}>
                <Avatar look={b()!} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 16, letterSpacing: -0.16, fontWeight: "500" }}>
                    {b()?.name ?? ""}
                  </Text>
                  <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 14.5, color: "#2F6BEA" }}>
                    正在创建…
                  </Text>
                </View>
              </View>
            )}
          </Each>
        </If>

        {/* 无助理空态：一个都还没建时列表不能只是一片空白。 */}
        <If when={!props.preview?.() && bots().length === 0}>
          <View style={{ alignItems: "center", gap: 5, paddingHorizontal: 18, paddingVertical: 24 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: "rgba(0,0,0,0.65)" }}>还没有助理</Text>
            <Text style={{ textAlign: "center", fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.42)" }}>
              先创建一个，然后开始
            </Text>
          </View>
        </If>

        {/* 置顶区：3 列网格 */}
        {pins().length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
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
                    }}
                  >
                    {bubbleFor(b()) && <Bubble bot={b()} bubble={bubbleFor(b()) as string} />}
                    <View style={{ position: "relative" }}>
                      <Avatar look={b()} size={desktop ? 54 : 68} />
                      <ImBadge botId={b().id} ring={bg().base} size={16} />
                      {b().unread && (
                        <View
                          style={{
                            position: "absolute",
                            right: -2,
                            top: 0,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            backgroundColor: "#FF3B30",
                            borderWidth: 3,
                            borderColor: bg().base,
                          }}
                        />
                      )}
                    </View>
                    <Text
                      style={{ numberOfLines: 1, marginTop: 8,
                        width: "100%",
                        textAlign: "center",
                        fontSize: desktop ? 12 : 12.5,
                        fontWeight: b().unread ? "600" : "400",
                        color: b().unread ? "#141414" : "rgba(0,0,0,0.65)",
                      }}
                    >
                      {b().name}
                    </Text>
                  </View>
                  {/* 桌面悬停才出现的 ⋯ 按钮，精确锚定浮层位置 */}
                  <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                    <View
                      ref={buttonRef(b().id)}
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
                    </View>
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
                    gap: 14,
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    backgroundColor: active() ? "rgba(0,0,0,0.055)" : "transparent",
                  }}
                >
                  <View style={{ position: "relative" }}>
                    <Avatar look={b()} size={46} />
                    <ImBadge botId={b().id} ring={bg().base} />
                    {b().unread && (
                      <View
                        style={{
                          position: "absolute",
                          right: -2,
                          top: -2,
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          backgroundColor: "#FF3B30",
                          borderWidth: 2.5,
                          borderColor: bg().base,
                        }}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{ numberOfLines: 1, fontSize: 16,
                          letterSpacing: -0.16,
                          fontWeight: b().unread ? "600" : "500",
                        }}
                      >
                        {b().name}
                      </Text>
                      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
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
                      {isTyping() ? "正在干活…" : lastPreview(b().messages)}
                    </Text>
                  </View>
                </View>

                <If when={desktop && (hoverId() === b().id || menuId() === b().id)}>
                  <View
                    ref={buttonRef(b().id)}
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
                  </View>
                </If>
              </View>
            )
          }}
        </Each>

        {props.groups().length > 0 && (
          <View style={{ marginTop: 10 }}>
            <View style={{ marginHorizontal: 12, marginBottom: 4, height: 1, backgroundColor: "rgba(0,0,0,0.05)" }} />
            <Text style={{ paddingHorizontal: 14, paddingBottom: 4, fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.38)" }}>
              群组
            </Text>
            <Each of={props.groups()} key={(g) => g.id}>
              {(g) => {
                const active = () => g().id === props.activeGroupId()
                const last = () => g().messages.at(-1)
                return (
                  <View
                    onPress={() => props.onSelectGroup(g().id)}
                    role="button"
                    accessibilityLabel={`打开群组 ${g().title}`}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 14,
                      borderRadius: 16,
                      paddingHorizontal: 12,
                      paddingVertical: 11,
                      backgroundColor: active() ? "rgba(0,0,0,0.055)" : "transparent",
                    }}
                  >
                    <View
                      style={{
                        width: 46,
                        height: 46,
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
                        {last() ? `${last()!.senderName}：${last()!.body}` : `${g().members.length} 位成员`}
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
            长按助理即可置顶
          </Text>
        )}
      </ScrollShadow>
      </If>

      {/* 底部操作区：桌面放头像菜单 + 对话/负一屏切换 Tabs + 连接手机；移动端居中放对话/负一屏切换 Tabs。 */}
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
            <Tabs
              tabs={["对话", "负一屏"]}
              icons={["message-circle", "layout-dashboard"]}
              size="sm"
              active={() => (props.screen() === "home" ? 1 : 0)}
              onChange={(index) => props.onScreen(index === 1 ? "home" : "list")}
              label="侧栏视图切换"
            />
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
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View ref={accountButtonRef} style={{ alignSelf: "flex-start" }}>
              <StyledButton
                label="账户菜单"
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
            <Tabs
              tabs={["对话", "负一屏"]}
              icons={["message-circle", "layout-dashboard"]}
              size="sm"
              active={() => (props.screen() === "home" ? 1 : 0)}
              onChange={(index) => props.onScreen(index === 1 ? "home" : "list")}
              label="侧栏视图切换"
            />
            <View ref={pairingButtonRef} style={{ alignSelf: "flex-start" }}>
              <StyledButton
                label="连接手机"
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

      <KitPopover
        open={() => accountMenuOpen()}
        anchor={accountMenuAnchor}
        width={248}
        placement="top"
        align="start"
        offset={4}
        onClose={closeAccountMenu}
      >
        <View
          style={{
            width: 248,
            borderRadius: 20,
            backgroundColor: T.surface,
            boxShadow: TShadow.overlay,
            padding: 4,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 8 }}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 999,
                backgroundColor: T.defaultBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: T.foreground }}>
                {initialsOf(props.userName())}
              </Text>
            </View>
            <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 15, fontWeight: "600", color: T.foreground }}>
              {props.userName()}
            </Text>
          </View>
          <View style={{ height: 1, marginHorizontal: 8, backgroundColor: T.separator }} />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingHorizontal: 8,
              paddingVertical: 10,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={{ fontSize: 12, color: T.muted }}>订阅计划</Text>
              <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: T.foreground }}>
                升级与续订在收银台完成
              </Text>
            </View>
            <StyledButton
              label="升级"
              icon="zap"
              size="sm"
              variant={0}
              onPress={() => {
                closeAccountMenu()
                openBillingCheckout("pro")
              }}
            />
          </View>
          <View style={{ height: 1, marginHorizontal: 8, backgroundColor: T.separator }} />
          <View style={{ gap: 4, paddingHorizontal: 8, paddingVertical: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: T.foreground }}>用量</Text>
              <Text style={{ fontSize: 11.5, color: T.muted }}>最近 30 天</Text>
            </View>
            <Text style={{ fontSize: 12, color: T.muted }}>{accountUsageSummary()}</Text>
          </View>
          <View style={{ height: 1, marginHorizontal: 8, backgroundColor: T.separator }} />
          {accountMenuAction("设置", "settings", props.onSettings)}
          {accountMenuAction("退出登录", "power", accountLogout, true)}
        </View>
      </KitPopover>

      <KitPopover
        open={() => pairingOpen()}
        anchor={pairingAnchor}
        width={248}
        placement="top"
        align="end"
        offset={4}
        onClose={closePairing}
      >
        <View
          style={{
            width: 248,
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
                  open={() => pairingOpen() && pairingState() === "ready"}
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
        open={() => newMenuOpen()}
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
              <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>重命名会话</Text>
              <KitInput
                value={() => renameDraft()}
                onChange={(next: string) => renameDraft.set(next)}
                placeholder="新名字"
              />
              <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                <StyledButton label="取消" variant={4} size="sm" onPress={() => renameId.set(null)} />
                <StyledButton
                  label="保存"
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

      {/* 删除的二次确认：画廊 AlertDialog（红档）。开的时候才挂载，名字当场算。 */}
      <If when={dangerBot()}>
        {(db) => (
          <AlertDialog
            open={() => dangerId() === db().id}
            onOpenChange={(open) => {
              if (!open) dangerId.set(null)
            }}
            heading={`解除招募「${db().name}」？`}
            body="它的对话记录与派发任务会一起删除，无法恢复。"
            cancel="取消"
            confirm="解除招募"
            confirmVariant={5}
            status="danger"
            onConfirm={() => props.onDelete(db().id)}
          />
        )}
      </If>

      {/* 拖拽参考线：拖拽中只移动这根线（不逐帧重排会话列），松手才提交宽度。 */}
      {desktop && isDragging() && (
        <View
          style={{
            pointerEvents: "none",
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: 2,
            zIndex: 100,
            backgroundColor: "rgba(0,0,0,0.38)",
            transform: [{ translateX: dragGuide() }],
          }}
        />
      )}
      {/* 桌面端右边缘拖拽调宽手柄 */}
      {desktop && (
        <View
          {...resizePan.panHandlers}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: -4,
            width: 8,
            zIndex: 99,
            cursor: "col-resize",
            backgroundColor: isDragging() ? "rgba(0,0,0,0.12)" : "transparent",
          }}
          hoverStyle={{
            backgroundColor: "rgba(0,0,0,0.06)",
          }}
        />
      )}
    </View>
    </If>
  )
}

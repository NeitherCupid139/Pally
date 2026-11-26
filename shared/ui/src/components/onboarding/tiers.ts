// onboarding/tiers.ts —— 引导流程的共享类型与套餐/素材常量（自 Onboarding.tsx 拆出，纯搬移）。

import type { AppId, Look } from "../../data"
import { DEFAULT_LOOK, INITIAL_CONNECTIONS } from "../../data"

export interface OnboardingResult {
  apps: AppId[]
  bot?: { name: string; desc: string; look: Look }
  initialPrompt?: string
}

export const CHOICES: AppId[] = ["mail", "calendar", "reminders"]

export const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
export const STEPS = 6

export type TierId = "free" | "plus" | "pro"

export interface StampCallout {
  pos: "tl" | "bl" | "tr" | "br"
  label: string
  detail: string
}

export interface SubscriptionTier {
  id: TierId
  title: string
  badge?: string
  recommended?: boolean
  monthlyPrice: number
  yearlyPrice: number
  annualEquivalentMonthlyPrice: number
  subtitle: string
  featuresIntro: string
  features: string[]
  /** 邮票放大详情四周的手写感标注（左上 / 左下 / 右上 / 右下）。 */
  callouts: [StampCallout, StampCallout, StampCallout, StampCallout]
}

/** 三档订阅：Free（0）/ Plus（US$5）/ Pro（US$15，推荐）。
 *  年付按十个月计价（省两个月），`annualEquivalentMonthlyPrice` 是折回月价的整数。 */
export const TIERS: SubscriptionTier[] = [
  {
    id: "free",
    title: "Free",
    monthlyPrice: 0,
    yearlyPrice: 0,
    annualEquivalentMonthlyPrice: 0,
    subtitle: "上手即用的免费助理：提醒、便签与日常问答",
    featuresIntro: "免费包含：",
    features: [
      "每日有限次数的智能问答",
      "基础提醒与便签整理",
      "本地优先，数据默认不出本机",
      "单设备使用，无需信用卡",
    ],
    callouts: [
      { pos: "tl", label: "每日智能问答", detail: "日常查资料、写文案随问随答" },
      { pos: "bl", label: "本地优先隐私", detail: "密钥与正文默认不出本机" },
      { pos: "tr", label: "提醒与便签整理", detail: "随手记事自动归类不遗漏" },
      { pos: "br", label: "零门槛免费上手", detail: "无需绑卡，打开即可开始" },
    ],
  },
  {
    id: "plus",
    title: "Plus",
    monthlyPrice: 5,
    yearlyPrice: 50,
    annualEquivalentMonthlyPrice: 4,
    subtitle: "轻量日常：语音速记、日程规划与待办自动跟进",
    featuresIntro: "Free 中的所有内容，以及：",
    features: [
      "5x 智能体使用量",
      "语音速记与流畅对话",
      "基础日历行程与待办事项自动规划",
      "跨设备同步与离线模式",
    ],
    callouts: [
      { pos: "tl", label: "5 倍智能体用量", detail: "高频对话与工具调用更从容" },
      { pos: "bl", label: "语音速记 & 对话", detail: "开口即记，自动转成清晰待办" },
      { pos: "tr", label: "日程与待办规划", detail: "结合日历自动排期与提醒" },
      { pos: "br", label: "跨设备同步可用", detail: "桌面与移动端无缝接力" },
    ],
  },
  {
    id: "pro",
    title: "Pro",
    badge: "为你推荐",
    recommended: true,
    monthlyPrice: 15,
    yearlyPrice: 150,
    annualEquivalentMonthlyPrice: 12,
    subtitle: "全能型日常与办公管家，深度邮件决策、日程调解与主动汇总",
    featuresIntro: "Plus 中的所有内容，以及：",
    features: [
      "20x 智能体使用量",
      "最新旗舰大模型接入",
      "深度解析未读邮件并智能草稿拟写",
      "智能冲突日程调解与会议出行建议",
      "后台任务静默排队与本地审计跟踪",
    ],
    callouts: [
      { pos: "tl", label: "20 倍超大用量", detail: "重度办公与长任务不限速" },
      { pos: "bl", label: "最新旗舰大模型", detail: "深度推理与复杂任务更稳准" },
      { pos: "tr", label: "深度邮件与草稿", detail: "自动提炼重点并起草回复" },
      { pos: "br", label: "日程调解 · 静默后台", detail: "多任务后台排队并全程可审计" },
    ],
  },
]

/** 引导页初始问候实体（未创建专属助理前用 Pally 身份打招呼）。 */
export const DEFAULT_ASSISTANT = {
  name: "Pally",
  desc: "本地个人智能体 · 日程、邮件与待办都交给它",
  look: DEFAULT_LOOK,
}

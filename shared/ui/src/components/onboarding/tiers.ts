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

export type TierId = "free" | "plus" | "pro" | "ultra"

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
}

/** 四档订阅：Free（0）/ Plus（US$5）/ Pro（US$15，推荐）/ Ultra（US$40）。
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
      "Grok Chat 与语音速记",
      "基础日历行程与待办事项自动规划",
      "跨设备同步与离线模式",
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
      "4x Plus 的智能体使用量",
      "最新高级模型接入（Claude / GPT-4o / Grok）",
      "深度解析未读邮件并智能草稿拟写",
      "智能冲突日程调解与会议出行建议",
      "后台任务静默排队与本地审计跟踪",
    ],
  },
  {
    id: "ultra",
    title: "Ultra",
    monthlyPrice: 40,
    yearlyPrice: 400,
    annualEquivalentMonthlyPrice: 33,
    subtitle: "旗舰全能智能体，跨应用调度、多助理编排与全权桌面托管",
    featuresIntro: "Pro 中的所有内容，以及：",
    features: [
      "8x Pro 的智能体使用量",
      "最强大的深度思考与长思维链模型",
      "跨系统应用协同与多助理编排",
      "终端命令安全沙箱执行与全程审计",
      "零保留隐私策略与确定性策略引擎",
    ],
  },
]

/** 引导页初始问候实体（未创建专属助理前用 Pally 身份打招呼）。 */
export const DEFAULT_ASSISTANT = {
  name: "Pally",
  desc: "本地个人智能体 · 日程、邮件与待办都交给它",
  look: DEFAULT_LOOK,
}

// FeaturedApps —— 右侧工作面板「应用」页顶部的 2×2 分类推荐卡片区。
//
// 视觉规格（复刻参考图）：
// - 两行两列（2×2 共 4 张），随当前所选分类（全部 / 本机与邮件 / 国内生活 /
//   文档协作 / 研发工具 / 商业与全球）切换不同的推荐组合；
// - 单卡：纯白圆角外框（borderRadius 16、内边距 5、柔和浅影）+ 顶部浅灰凹陷舞台
//   （#F6F6F7、borderRadius 12、高 96）；舞台中央由 92×92 <Canvas> 绘制两道同心
//   圆角方框光环、底部彩色柔光、52×52 斜向三色渐变主圆角方块、36×36 内嵌深色凹槽
//   以及带立体投影的纯白 3D 矢量图标（含折角文档 doc-fold 与双人菱形合作 partnership）；
// - 底部：单行加粗标题 + 18×18 圆形肖像头像徽章 + 作者/来源名 +「·」+ 时间或「已连接」状态。

import {
  Canvas,
  Path2D,
  Text,
  View,
  type CanvasRenderingContext2D,
  type CanvasSize,
} from "nsh"
import { Button } from "nsh/base"
import type { FaceId } from "../../../components/src/kit/agent-face-portraits"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import type { AppCategory, AppId } from "../data"
import Avatar from "./Avatar"

export type FeaturedGlyphKind =
  | "doc-fold"
  | "partnership"
  | "mail-seal"
  | "calendar-star"
  | "terminal-code"
  | "compass-spark"

export interface FeaturedAppItem {
  id: string
  appId: AppId
  title: string
  author: string
  meta: string
  face: FaceId
  expression: number
  avatarBg: string
  gradient: readonly [string, string, string]
  wellBg: string
  glow: string
  glyph: FeaturedGlyphKind
}

export const FEATURED_APPS_BY_CATEGORY: Record<
  AppCategory | "all",
  readonly [FeaturedAppItem, FeaturedAppItem, FeaturedAppItem, FeaturedAppItem]
> = {
  all: [
    {
      id: "all-notion",
      appId: "notion",
      title: "团队绩效与周报审阅",
      author: "Wonpil · Notion",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FDE68A",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "all-feishu",
      appId: "feishu",
      title: "合作伙伴与项目评审",
      author: "Young K · 飞书",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.28)",
      glyph: "partnership",
    },
    {
      id: "all-mail",
      appId: "mail",
      title: "收件箱智能摘要与起草",
      author: "Lin · 邮件",
      meta: "本机精选",
      face: "meisje",
      expression: 2,
      avatarBg: "#DBEAFE",
      gradient: ["#0284C7", "#2563EB", "#60A5FA"],
      wellBg: "rgba(12, 45, 110, 0.34)",
      glow: "rgba(37, 99, 235, 0.26)",
      glyph: "mail-seal",
    },
    {
      id: "all-github",
      appId: "github",
      title: "代码仓库与 PR 自动巡检",
      author: "Alex · GitHub",
      meta: "研发必备",
      face: "einstein",
      expression: 0,
      avatarBg: "#E2E8F0",
      gradient: ["#1E293B", "#334155", "#64748B"],
      wellBg: "rgba(15, 23, 42, 0.44)",
      glow: "rgba(51, 65, 85, 0.26)",
      glyph: "terminal-code",
    },
  ],
  system: [
    {
      id: "sys-notes",
      appId: "notes",
      title: "速记灵感与备忘录归档",
      author: "Wonpil · 备忘录",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FDE68A",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "sys-calendar",
      appId: "calendar",
      title: "日程冲突检测与会议排期",
      author: "Young K · 日历",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.28)",
      glyph: "partnership",
    },
    {
      id: "sys-reminders",
      appId: "reminders",
      title: "待办清单与到期自动提醒",
      author: "Apple 提醒事项",
      meta: "本机原生",
      face: "meisje",
      expression: 2,
      avatarBg: "#DBEAFE",
      gradient: ["#0284C7", "#2563EB", "#60A5FA"],
      wellBg: "rgba(12, 45, 110, 0.34)",
      glow: "rgba(37, 99, 235, 0.26)",
      glyph: "mail-seal",
    },
    {
      id: "sys-weather",
      appId: "weather",
      title: "出行天气预警与穿衣建议",
      author: "Chen · 天气",
      meta: "实时播报",
      face: "vangogh",
      expression: 2,
      avatarBg: "#E0F2FE",
      gradient: ["#0EA5E9", "#38BDF8", "#7DD3FC"],
      wellBg: "rgba(12, 74, 110, 0.32)",
      glow: "rgba(14, 165, 233, 0.26)",
      glyph: "compass-spark",
    },
  ],
  cn_life: [
    {
      id: "cn-xiaohongshu",
      appId: "xiaohongshu",
      title: "探店攻略与灵感笔记汇总",
      author: "Wonpil · 小红书",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FFE4E6",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "cn-meituan",
      appId: "meituan",
      title: "团队聚餐预订与外卖协同",
      author: "Young K · 美团",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#FEF3C7",
      gradient: ["#EA580C", "#F59E0B", "#FACC15"],
      wellBg: "rgba(120, 53, 15, 0.34)",
      glow: "rgba(245, 158, 11, 0.28)",
      glyph: "partnership",
    },
    {
      id: "cn-amap",
      appId: "amap",
      title: "实时通勤路况与周边检索",
      author: "Noah · 高德",
      meta: "出行精选",
      face: "columbus",
      expression: 0,
      avatarBg: "#DBEAFE",
      gradient: ["#0284C7", "#2563EB", "#60A5FA"],
      wellBg: "rgba(12, 45, 110, 0.34)",
      glow: "rgba(37, 99, 235, 0.26)",
      glyph: "compass-spark",
    },
    {
      id: "cn-ctrip",
      appId: "ctrip",
      title: "机酒火车票行程一键比价",
      author: "Mina · 携程",
      meta: "差旅推荐",
      face: "joan",
      expression: 2,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.26)",
      glyph: "calendar-star",
    },
  ],
  docs: [
    {
      id: "docs-notion",
      appId: "notion",
      title: "团队绩效与周报审阅",
      author: "Wonpil · Notion",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FDE68A",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "docs-feishu",
      appId: "feishu",
      title: "合作伙伴与项目评审",
      author: "Young K · 飞书",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.28)",
      glyph: "partnership",
    },
    {
      id: "docs-obsidian",
      appId: "obsidian",
      title: "本地双链笔记与知识沉淀",
      author: "Rene · Obsidian",
      meta: "深度写作",
      face: "descartes",
      expression: 0,
      avatarBg: "#F3E8FF",
      gradient: ["#7C3AED", "#8B5CF6", "#C084FC"],
      wellBg: "rgba(59, 7, 100, 0.36)",
      glow: "rgba(139, 92, 246, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "docs-slack",
      appId: "slack",
      title: "频道消息聚合与异步讨论",
      author: "Leo · Slack",
      meta: "团队沟通",
      face: "beethoven",
      expression: 2,
      avatarBg: "#FCE7F3",
      gradient: ["#9D174D", "#DB2777", "#F472B6"],
      wellBg: "rgba(80, 7, 36, 0.38)",
      glow: "rgba(219, 39, 119, 0.26)",
      glyph: "mail-seal",
    },
  ],
  dev: [
    {
      id: "dev-figma",
      appId: "figma",
      title: "设计规范走查与资产提取",
      author: "Wonpil · Figma",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FFE4E6",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "dev-linear",
      appId: "linear",
      title: "迭代排期与研发效能评审",
      author: "Young K · Linear",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.28)",
      glyph: "partnership",
    },
    {
      id: "dev-github",
      appId: "github",
      title: "代码仓库与 PR 自动巡检",
      author: "Alex · GitHub",
      meta: "代码托管",
      face: "einstein",
      expression: 0,
      avatarBg: "#E2E8F0",
      gradient: ["#1E293B", "#334155", "#64748B"],
      wellBg: "rgba(15, 23, 42, 0.44)",
      glow: "rgba(51, 65, 85, 0.26)",
      glyph: "terminal-code",
    },
    {
      id: "dev-sentry",
      appId: "sentry",
      title: "线上异常告警与堆栈定位",
      author: "Max · Sentry",
      meta: "质量监控",
      face: "napoleon",
      expression: 0,
      avatarBg: "#EDE9FE",
      gradient: ["#5B21B6", "#7C3AED", "#A78BFA"],
      wellBg: "rgba(46, 16, 101, 0.38)",
      glow: "rgba(124, 58, 237, 0.26)",
      glyph: "compass-spark",
    },
  ],
  biz: [
    {
      id: "biz-todoist",
      appId: "todoist",
      title: "季度目标拆解与绩效复盘",
      author: "Wonpil · Todoist",
      meta: "2 周前",
      face: "monalisa",
      expression: 2,
      avatarBg: "#FFE4E6",
      gradient: ["#F43F86", "#FB7185", "#FDA46E"],
      wellBg: "rgba(116, 22, 54, 0.34)",
      glow: "rgba(244, 63, 134, 0.28)",
      glyph: "doc-fold",
    },
    {
      id: "biz-hubspot",
      appId: "hubspot",
      title: "商业伙伴关系与线索评审",
      author: "Young K · HubSpot",
      meta: "3 天前",
      face: "davinci",
      expression: 0,
      avatarBg: "#E0E7FF",
      gradient: ["#4F46E5", "#6366F1", "#818CF8"],
      wellBg: "rgba(30, 27, 98, 0.36)",
      glow: "rgba(99, 102, 241, 0.28)",
      glyph: "partnership",
    },
    {
      id: "biz-stripe",
      appId: "stripe",
      title: "全球订阅营收与账单对账",
      author: "Evan · Stripe",
      meta: "支付结算",
      face: "lincoln",
      expression: 0,
      avatarBg: "#DBEAFE",
      gradient: ["#0284C7", "#2563EB", "#60A5FA"],
      wellBg: "rgba(12, 45, 110, 0.34)",
      glow: "rgba(37, 99, 235, 0.26)",
      glyph: "calendar-star",
    },
    {
      id: "biz-booking",
      appId: "booking",
      title: "跨国差旅酒店与行程管理",
      author: "Aria · Booking",
      meta: "全球出行",
      face: "zeus",
      expression: 2,
      avatarBg: "#E0F2FE",
      gradient: ["#1E3A8A", "#2563EB", "#38BDF8"],
      wellBg: "rgba(15, 23, 72, 0.38)",
      glow: "rgba(37, 99, 235, 0.26)",
      glyph: "compass-spark",
    },
  ],
}

/** 用 quadraticCurveTo 构建平滑圆角矩形路径（不依赖 roundRect）。 */
function traceRoundedRect(
  cx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2)
  cx.beginPath()
  cx.moveTo(x + rad, y)
  cx.lineTo(x + w - rad, y)
  cx.quadraticCurveTo(x + w, y, x + w, y + rad)
  cx.lineTo(x + w, y + h - rad)
  cx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  cx.lineTo(x + rad, y + h)
  cx.quadraticCurveTo(x, y + h, x, y + h - rad)
  cx.lineTo(x, y + rad)
  cx.quadraticCurveTo(x, y, x + rad, y)
  cx.closePath()
}

/** 在 (46, 46) 凹槽中心绘制 6 种立体纯白矢量符号（带底层投影与折角细节）。 */
function drawGlyph(cx: CanvasRenderingContext2D, glyph: FeaturedGlyphKind) {
  const paintPass = (color: string, dy: number, isShadow: boolean) => {
    cx.save()
    cx.translate(46, 46 + dy)
    cx.fillStyle = color
    cx.strokeStyle = color

    switch (glyph) {
      case "doc-fold": {
        // 参考图左卡：微倾圆角文档页 + 右下折角
        cx.rotate(-0.07)
        const doc = new Path2D()
        doc.moveTo(-6, -10.5)
        doc.lineTo(4.8, -10.5)
        doc.quadraticCurveTo(9.2, -10.5, 9.2, -6.1)
        doc.lineTo(9.2, 3.2)
        doc.lineTo(3.2, 9.8)
        doc.lineTo(-6, 9.8)
        doc.quadraticCurveTo(-9.5, 9.8, -9.5, 6.3)
        doc.lineTo(-9.5, -7)
        doc.quadraticCurveTo(-9.5, -10.5, -6, -10.5)
        doc.closePath()
        cx.fill(doc)

        if (!isShadow) {
          // 右下折角立体浅灰折瓣
          const flap = new Path2D()
          flap.moveTo(3.0, 9.8)
          flap.lineTo(3.0, 5.2)
          flap.quadraticCurveTo(3.0, 3.0, 5.2, 3.0)
          flap.lineTo(9.2, 3.0)
          flap.closePath()
          cx.fillStyle = "rgba(225, 218, 224, 0.88)"
          cx.fill(flap)
        }
        break
      }

      case "partnership": {
        // 参考图右卡：顶部悬浮菱形 + 左右双人圆头与肩膀 + 弧形连接手桥
        const diamond = new Path2D()
        diamond.moveTo(0, -10.5)
        diamond.lineTo(3.3, -6.5)
        diamond.lineTo(0, -2.5)
        diamond.lineTo(-3.3, -6.5)
        diamond.closePath()
        cx.fill(diamond)

        // 左人头 + 右人头
        cx.beginPath()
        cx.arc(-6.6, -2.2, 2.9, 0, Math.PI * 2)
        cx.arc(6.6, -2.2, 2.9, 0, Math.PI * 2)
        cx.fill()

        // 左人肩座
        const leftBody = new Path2D()
        leftBody.moveTo(-10.2, 7.6)
        leftBody.lineTo(-10.2, 4.4)
        leftBody.quadraticCurveTo(-10.2, 1.8, -6.6, 1.8)
        leftBody.quadraticCurveTo(-3.2, 1.8, -3.2, 4.4)
        leftBody.lineTo(-3.2, 7.6)
        leftBody.quadraticCurveTo(-3.2, 9.2, -4.8, 9.2)
        leftBody.lineTo(-8.6, 9.2)
        leftBody.quadraticCurveTo(-10.2, 9.2, -10.2, 7.6)
        leftBody.closePath()
        cx.fill(leftBody)

        // 右人肩座
        const rightBody = new Path2D()
        rightBody.moveTo(3.2, 7.6)
        rightBody.lineTo(3.2, 4.4)
        rightBody.quadraticCurveTo(3.2, 1.8, 6.6, 1.8)
        rightBody.quadraticCurveTo(10.2, 1.8, 10.2, 4.4)
        rightBody.lineTo(10.2, 7.6)
        rightBody.quadraticCurveTo(10.2, 9.2, 8.6, 9.2)
        rightBody.lineTo(4.8, 9.2)
        rightBody.quadraticCurveTo(3.2, 9.2, 3.2, 7.6)
        rightBody.closePath()
        cx.fill(rightBody)

        // 中央握手弧桥
        cx.lineWidth = 2.4
        cx.lineCap = "round"
        cx.beginPath()
        cx.moveTo(-4.2, 6.0)
        cx.quadraticCurveTo(0, 8.6, 4.2, 6.0)
        cx.stroke()
        break
      }

      case "mail-seal": {
        traceRoundedRect(cx, -10, -7.2, 20, 14.4, 3.6)
        cx.fill()
        if (!isShadow) {
          cx.strokeStyle = "rgba(37, 99, 235, 0.45)"
          cx.lineWidth = 1.6
          cx.lineCap = "round"
          cx.lineJoin = "round"
          cx.beginPath()
          cx.moveTo(-7.8, -4.6)
          cx.lineTo(0, 1.2)
          cx.lineTo(7.8, -4.6)
          cx.stroke()
        }
        break
      }

      case "calendar-star": {
        traceRoundedRect(cx, -9.2, -8.5, 18.4, 17.5, 4)
        cx.fill()
        if (!isShadow) {
          cx.fillStyle = "rgba(79, 70, 229, 0.55)"
          cx.beginPath()
          cx.arc(-4.2, -4.6, 1.3, 0, Math.PI * 2)
          cx.arc(4.2, -4.6, 1.3, 0, Math.PI * 2)
          cx.fill()

          const star = new Path2D()
          star.moveTo(0, -1.5)
          star.quadraticCurveTo(0.8, 1.6, 3.8, 2.4)
          star.quadraticCurveTo(0.8, 3.2, 0, 6.3)
          star.quadraticCurveTo(-0.8, 3.2, -3.8, 2.4)
          star.quadraticCurveTo(-0.8, 1.6, 0, -1.5)
          star.closePath()
          cx.fill(star)
        }
        break
      }

      case "terminal-code": {
        traceRoundedRect(cx, -9.6, -8.2, 19.2, 16.4, 3.8)
        cx.fill()
        if (!isShadow) {
          cx.strokeStyle = "rgba(15, 23, 42, 0.68)"
          cx.lineWidth = 2.0
          cx.lineCap = "round"
          cx.lineJoin = "round"
          cx.beginPath()
          cx.moveTo(-5.2, -2.8)
          cx.lineTo(-1.2, 0.6)
          cx.lineTo(-5.2, 4.0)
          cx.moveTo(1.2, 4.0)
          cx.lineTo(5.4, 4.0)
          cx.stroke()
        }
        break
      }

      case "compass-spark": {
        cx.rotate(0.65)
        const needle = new Path2D()
        needle.moveTo(0, -10.2)
        needle.quadraticCurveTo(1.4, -10.2, 2.0, -8.6)
        needle.lineTo(5.6, 6.6)
        needle.quadraticCurveTo(6.2, 9.2, 3.8, 8.2)
        needle.lineTo(0, 5.6)
        needle.lineTo(-3.8, 8.2)
        needle.quadraticCurveTo(-6.2, 9.2, -5.6, 6.6)
        needle.lineTo(-2.0, -8.6)
        needle.quadraticCurveTo(-1.4, -10.2, 0, -10.2)
        needle.closePath()
        cx.fill(needle)
        break
      }
    }

    cx.restore()
  }

  paintPass("rgba(0, 0, 0, 0.22)", 1.5, true)
  paintPass("#FFFFFF", 0, false)
}

/** 绘制 3D 层叠圆角方形图标 + 外圈同心圆角光环（92×92 视框）。 */
function drawFeaturedSquircle(
  item: FeaturedAppItem,
  cx: CanvasRenderingContext2D,
  size: CanvasSize,
) {
  const w = size.width
  const h = size.height
  cx.clearRect(0, 0, w, h)
  cx.save()
  cx.scale(w / 92, h / 92)

  // 1. 外层两道同心圆角方框光环
  traceRoundedRect(cx, 7, 7, 78, 78, 22)
  cx.strokeStyle = "rgba(0, 0, 0, 0.028)"
  cx.lineWidth = 1
  cx.stroke()

  traceRoundedRect(cx, 13, 13, 66, 66, 18.5)
  cx.fillStyle = "rgba(255, 255, 255, 0.55)"
  cx.fill()
  cx.strokeStyle = "rgba(0, 0, 0, 0.042)"
  cx.lineWidth = 1
  cx.stroke()

  // 2. 底部彩色柔和光晕
  traceRoundedRect(cx, 23, 25.5, 46, 46, 14)
  cx.fillStyle = item.glow
  cx.fill()

  // 3. 52×52 斜向三色渐变主圆角方块
  traceRoundedRect(cx, 20, 20, 52, 52, 14.5)
  const grad = cx.createLinearGradient(20, 20, 72, 72)
  grad.addColorStop(0, item.gradient[0])
  grad.addColorStop(0.52, item.gradient[1])
  grad.addColorStop(1, item.gradient[2])
  cx.fillStyle = grad
  cx.fill()

  // 主方块顶缘微高光
  traceRoundedRect(cx, 20.5, 20.5, 51, 51, 14)
  cx.strokeStyle = "rgba(255, 255, 255, 0.36)"
  cx.lineWidth = 1
  cx.stroke()

  // 4. 36×36 内嵌深色凹槽（Pressed-in Well）
  traceRoundedRect(cx, 28, 28, 36, 36, 10)
  cx.fillStyle = item.wellBg
  cx.fill()

  traceRoundedRect(cx, 28.5, 28.5, 35, 35, 9.5)
  cx.strokeStyle = "rgba(255, 255, 255, 0.22)"
  cx.lineWidth = 1
  cx.stroke()

  // 5. 凹槽中央的纯白立体符号
  drawGlyph(cx, item.glyph)

  cx.restore()
}

function FeaturedAppCard(props: {
  item: () => FeaturedAppItem
  connected: () => boolean
  pending: () => boolean
  onPress: () => void
}) {
  const statusText = () =>
    props.pending()
      ? "授权中…"
      : props.connected()
        ? "已连接"
        : props.item().meta

  const statusColor = () =>
    props.pending()
      ? "#0485F7"
      : props.connected()
        ? "#1F8A47"
        : "rgba(20, 20, 22, 0.45)"

  return (
    <Button
      accessibilityLabel={`${props.item().title} · ${props.item().author}`}
      onPress={props.onPress}
      style={{
        flex: 1,
        minWidth: 0,
        borderRadius: 16,
        backgroundColor: "#FFFFFF",
        borderWidth: 1,
        borderColor: "rgba(0, 0, 0, 0.06)",
        boxShadow: "0 2px 10px -4px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.03)",
        paddingTop: 5,
        paddingHorizontal: 5,
        paddingBottom: 11,
        gap: 9,
        alignItems: "stretch",
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{
        borderColor: "rgba(0, 0, 0, 0.13)",
        boxShadow: "0 6px 16px -6px rgba(0, 0, 0, 0.09), 0 2px 4px rgba(0, 0, 0, 0.04)",
      }}
      activeStyle={{
        transform: [{ scale: 0.985 }],
      }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      {/* 顶部浅灰凹陷舞台 */}
      <View
        style={{
          width: "100%",
          height: 72,
          borderRadius: 11,
          backgroundColor: "#F6F6F7",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Canvas
          style={{ width: 68, height: 68 }}
          draw={(cx, size) => drawFeaturedSquircle(props.item(), cx, size)}
        />
      </View>

      {/* 底部标题 + 圆形肖像头像 + 作者与时间/状态 */}
      <View style={{ paddingHorizontal: 6, gap: 5 }}>
        <Text
          style={{
            numberOfLines: 1,
            fontSize: 12.5,
            lineHeight: 16.5,
            fontWeight: "600",
            letterSpacing: -0.15,
            color: "#141416",
          }}
        >
          {props.item().title}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <View
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              overflow: "hidden",
              backgroundColor: props.item().avatarBg,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <Avatar
              look={{ face: props.item().face, expression: props.item().expression }}
              size={18}
            />
          </View>

          <Text
            style={{
              flexShrink: 1,
              numberOfLines: 1,
              fontSize: 11,
              lineHeight: 14.5,
              fontWeight: "500",
              color: "rgba(20, 20, 22, 0.66)",
            }}
          >
            {props.item().author}
          </Text>

          <Text style={{ fontSize: 11, lineHeight: 14.5, color: "rgba(20, 20, 22, 0.30)" }}>
            ·
          </Text>

          <Text
            style={{
              flexShrink: 0,
              numberOfLines: 1,
              fontSize: 11,
              lineHeight: 14.5,
              fontWeight: props.connected() ? "600" : "400",
              color: statusColor(),
            }}
          >
            {statusText()}
          </Text>
        </View>
      </View>
    </Button>
  )
}

/** 按当前分类展示两行（2×2 共 4 张）推荐卡片。 */
export function FeaturedAppsGrid(props: {
  category: () => AppCategory | "all"
  connections: () => Record<AppId, boolean>
  pending: (app: AppId) => boolean
  onToggle: (app: AppId) => void
}) {
  const items = () => FEATURED_APPS_BY_CATEGORY[props.category()] ?? FEATURED_APPS_BY_CATEGORY.all
  const row1 = () => [items()[0], items()[1]] as const
  const row2 = () => [items()[2], items()[3]] as const

  const renderCard = (slot: () => FeaturedAppItem) => (
    <FeaturedAppCard
      item={slot}
      connected={() => !!props.connections()[slot().appId]}
      pending={() => props.pending(slot().appId)}
      onPress={() => props.onToggle(slot().appId)}
    />
  )

  return (
    <View style={{ width: "100%", gap: 10, paddingBottom: 4 }}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {renderCard(() => row1()[0])}
        {renderCard(() => row1()[1])}
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {renderCard(() => row2()[0])}
        {renderCard(() => row2()[1])}
      </View>
    </View>
  )
}

// Avatar / AppTile —— 助理头像（3D AgentHead3D 表情头）与应用图标瓷片。
//
// 头像本体走 shared/components 的 `<AgentHead3D>`：把 Look 的肖像映射到 open-bot-avatar
// 官方造型，把任务状态映射到眼睛状态，小尺寸列表项默认静态绘制保性能，不抢占父行点击。
// AppTile 保持原有画法。

import { Canvas, Path2D } from "nsh"
import { View, Text, Image } from "nsh"
import { APPS, type AppId, type FaceId, type Look, normalizeLook } from "../data"
import { AgentHead3D } from "../../../components/src/kit/agent-head-3d"
import type { AgentCharacterId } from "../../../components/src/kit/agent-head-characters"
import type { AgentFaceMood, AgentFaceState } from "../../../components/src/kit/agent-face-eyes"
import { appIcon } from "../asset-registry"

/** 任务状态 → 表情状态（open-bot-avatar 的六个状态）：纯展示映射。状态本身仍由 CLI 决定，这里只查表。 */
const STATE_FACE: Record<string, AgentFaceState> = {
  idle: "idle",
  queued: "thinking",
  running: "working",
  waiting_approval: "waiting",
  succeeded: "done",
  failed: "blocked",
  timed_out: "waiting",
  rejected: "blocked",
  cancelled: "idle",
  interrupted: "waiting",
}

/** 12 位肖像 ID → open-bot-avatar 官方造型（保持存量 Look 兼容，多位肖像可共用一款）。 */
export const FACE_TO_CHARACTER: Record<FaceId, AgentCharacterId> = {
  monalisa: "sprout",
  einstein: "lightbulb",
  meisje: "mug",
  vangogh: "controller",
  napoleon: "lightbulb",
  lincoln: "chat",
  beethoven: "mug",
  columbus: "controller",
  davinci: "barbell",
  descartes: "sprout",
  joan: "sprout",
  zeus: "watering-can",
}

/** 官方 7 款造型 → 对应主 FaceId（供 FacePicker 写回 Look.face）。 */
export const CHARACTER_TO_FACE: Record<AgentCharacterId, FaceId> = {
  controller: "vangogh",
  barbell: "davinci",
  mug: "meisje",
  lightbulb: "einstein",
  chat: "lincoln",
  sprout: "monalisa",
  "watering-can": "zeus",
}

const HEART_PATH = new Path2D(
  "M12 20.5s-8-4.9-8-10.9A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.6c0 6-8 10.9-8 10.9Z",
)

const NOTE_PATH = new Path2D(
  "M9 17.2V6.3l10-2.1v10.9a2.9 2.9 0 1 1-1.8-2.7V7.9l-6.4 1.4v7.9a2.9 2.9 0 1 1-1.8-2.7V17.2Z",
)

export default function Avatar(props: {
  look: Look
  size?: number
  /** 该助理当前任务状态（访问器，空闲传 "idle" 或 null）。有值时覆盖默认表情。 */
  state?: () => string | null
  /** 是否开启 3D 呼吸/环视动效（默认关，避免侧栏/列表多头像同时跑 rAF；仅单主角预览页显式开启）。 */
  animated?: boolean
  /** 是否允许拖动旋转（默认关，避免抢占侧栏/卡片/顶栏按钮的点击）。 */
  interactive?: boolean
}) {
  const size = () => props.size ?? 40
  const character = (): AgentCharacterId => FACE_TO_CHARACTER[normalizeLook(props.look).face] ?? "sprout"
  const faceState = (): AgentFaceState =>
    (props.state ? STATE_FACE[props.state() ?? "idle"] : undefined) ?? "idle"
  // 完成的那一刻换成开心弧，其余状态用平静眼型
  const faceMood = (): AgentFaceMood => (faceState() === "done" ? "happy" : "neutral")
  return (
    <AgentHead3D
      size={size()}
      character={character()}
      state={faceState()}
      mood={faceMood()}
      animated={props.animated ?? false}
      interactive={props.interactive ?? false}
    />
  )
}

/** 应用角标（内联矢量图标或字母）。 */
export function AppTile(props: { app: AppId | "apple-mail" | "apple-health" | "apple-reminders" | "apple-photos"; size?: number }) {
  const size = () => props.size ?? 18
  const svg = appIcon(props.app)
  if (svg) {
    return (
      <Image
        src={svg}
        style={{
          width: size(),
          height: size(),
          borderRadius: size() * 0.225,
          flexShrink: 0,
        }}
      />
    )
  }

  // 走到这里说明 `props.app` 不在角标资源表里（appIcon 已在上面返回），
  // 但 TS 不会从查表结果反推，这里显式窄化。
  const a = APPS[props.app as AppId]
  // data.ts 的 `bg` 多为纯色，个别是 CSS 渐变（music）——渐变必须走
  // `backgroundImage`，直接给 `backgroundColor` 会被运行时拒绝。
  const bgIsGradient = a.bg.includes("(")
  return (
    <View
      style={{
        width: size(),
        height: size(),
        borderRadius: size() * 0.28,
        backgroundColor: bgIsGradient ? undefined : a.bg,
        backgroundImage: bgIsGradient ? a.bg : undefined,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        boxShadow: "inset 0 0 0 0.5px rgba(0,0,0,.12)",
      }}
    >
      {a.icon === "heart" ? (
        <Canvas
          style={{ width: size() * 0.62, height: size() * 0.62 }}
          draw={(ctx) => {
            const k = (size() * 0.62) / 24
            ctx.scale(k, k)
            ctx.fillStyle = a.fg
            ctx.fill(HEART_PATH)
          }}
        />
      ) : a.icon === "note" ? (
        <Canvas
          style={{ width: size() * 0.56, height: size() * 0.56 }}
          draw={(ctx) => {
            const k = (size() * 0.56) / 24
            ctx.scale(k, k)
            ctx.fillStyle = a.fg
            ctx.fill(NOTE_PATH)
          }}
        />
      ) : (
        <Text
          style={{
            color: a.fg,
            fontSize: size() * (a.glyph.length > 1 ? 0.44 : 0.56),
            fontWeight: "600",
            letterSpacing: -0.2,
          }}
        >
          {a.glyph}
        </Text>
      )}
    </View>
  )
}

/** 邮箱多服务商图标行：Apple 邮件 + Gmail + Outlook 排成一排，展示 3 个。 */
export function MailProviderTiles(props: { size?: number; gap?: number }) {
  const size = () => props.size ?? 26
  const gap = () => props.gap ?? 4
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: gap(), flexShrink: 0 }}>
      <AppTile app="mail" size={size()} />
      <AppTile app="gmail" size={size()} />
      <AppTile app="outlook" size={size()} />
    </View>
  )
}

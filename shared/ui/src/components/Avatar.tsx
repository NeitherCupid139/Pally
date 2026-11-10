// Avatar / AppTile —— 助理头像（GrokBot 表情脸）与应用图标瓷片。
//
// 头像本体走 shared/components 的 `<GrokFace>`：12 张空白脸肖像之一 + 20 套表情
// 之一的眼廓；这里只负责 Look → 底图 / 表情的映射与旧数据兜底。AppTile 保持原有画法。

import { Canvas, Path2D } from "nsh"
import { View, Text, Image } from "nsh"
import { APPS, type AppId, type Look, normalizeLook } from "../data"
import { GrokFace } from "../../../components/src/kit/grok-face"
import { facePortrait } from "../face-assets"

import appleCalendarPng from "../assets/apps/apple-calendar.png"
import appleHealthPng from "../assets/apps/apple-health.png"
import appleHomePng from "../assets/apps/apple-home.png"
import appleMailPng from "../assets/apps/apple-mail.png"
import appleMapsPng from "../assets/apps/apple-maps.png"
import appleMusicPng from "../assets/apps/apple-music.png"
import appleNotesPng from "../assets/apps/apple-notes.png"
import applePhotosPng from "../assets/apps/apple-photos.png"
import appleRemindersPng from "../assets/apps/apple-reminders.png"
import appleWeatherPng from "../assets/apps/apple-weather.png"
import gmailSvg from "../assets/apps/gmail.svg"
import outlookSvg from "../assets/apps/outlook.svg"
import gcalSvg from "../assets/apps/gcal.svg"
import outlookCalendarSvg from "../assets/apps/outlook-calendar.svg"

const SVG_ICONS: Partial<Record<AppId | string, typeof appleMailPng>> = {
  calendar: appleCalendarPng,
  health: appleHealthPng,
  home: appleHomePng,
  mail: appleMailPng,
  maps: appleMapsPng,
  music: appleMusicPng,
  notes: appleNotesPng,
  photos: applePhotosPng,
  reminders: appleRemindersPng,
  weather: appleWeatherPng,
  gmail: gmailSvg,
  outlook: outlookSvg,
  gcal: gcalSvg,
  "outlook-calendar": outlookCalendarSvg,
  "apple-calendar": appleCalendarPng,
  "apple-health": appleHealthPng,
  "apple-home": appleHomePng,
  "apple-mail": appleMailPng,
  "apple-maps": appleMapsPng,
  "apple-music": appleMusicPng,
  "apple-notes": appleNotesPng,
  "apple-photos": applePhotosPng,
  "apple-reminders": appleRemindersPng,
  "apple-weather": appleWeatherPng,
}

/** 任务状态 → 表情序号：纯展示映射（取自原站 idle / working / happy / sad 表情池，
 *  剔除序号换成保留集里最接近的）。状态本身仍由 CLI 决定，这里只查表。 */
const STATE_EXPRESSION: Record<string, number> = {
  idle: 0,
  queued: 8,
  running: 16,
  waiting_approval: 23,
  succeeded: 2,
  failed: 4,
  timed_out: 4,
  rejected: 4,
  cancelled: 0,
  interrupted: 0,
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
  /** 该助理当前任务状态（访问器，空闲传 "idle" 或 null）。有值时覆盖 look.expression。 */
  state?: () => string | null
}) {
  const size = () => props.size ?? 40
  // 旧数据兜底：存量 bot 可能还是 { entity, color }（读入时也会归一化，这里是双保险）。
  // 归一化留在 JSX 表达式里：组件体只求值一次（C-28），先快照住 look 会让换脸不重绘。
  return (
    <GrokFace
      size={size()}
      expression={
        (props.state ? STATE_EXPRESSION[props.state() ?? "idle"] : undefined) ??
        normalizeLook(props.look).expression
      }
      portrait={facePortrait(normalizeLook(props.look).face)}
    />
  )
}

/** 应用角标（内联矢量图标或字母）。 */
export function AppTile(props: { app: AppId | "apple-mail" | "apple-health" | "apple-reminders" | "apple-photos"; size?: number }) {
  const size = () => props.size ?? 18
  const svg = SVG_ICONS[props.app]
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

  // 走到这里说明 `props.app` 不是 apple-* 那几个（SVG_ICONS 已在上面返回），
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

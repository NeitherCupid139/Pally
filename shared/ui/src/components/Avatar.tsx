// Avatar / AppTile —— 分层的 blob / drop / round 头像与 App 图标瓷片。
//
// 画法：`<Canvas>` + `Path2D`（径向高光 + 路径填充 + 白色眼睛），
// 几何数据是固定的 path 字符串，与 `Look`（color / shape / face）三维度独立组合。

import { Canvas, Path2D } from "nsh"
import { View, Text, Image } from "nsh"
import { APPS, type AppId, type Look } from "../data"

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

const PATHS: Record<string, string> = {
  round: "M20 2a18 18 0 1 1 0 36a18 18 0 1 1 0-36z",
  blob: "M21.5 3C30.8 3 37 9.6 37 18.5S30.6 35 21.3 35c-3 0-5.6-.6-7.9-1.7l-8.2 3.5c-1.1.5-2.2-.6-1.7-1.7l3-7.2C5 25.5 4 22.6 4 19.5 4 10.2 12.2 3 21.5 3z",
  drop: "M23 3.5c8.2 0 14 5.8 14 14.6C37 28.6 29.2 36 19.3 36 10 36 3 30.3 3 22.4 3 11.6 12.4 3.5 23 3.5z",
}

/** 静态 Path2D 对象预先实例化，避免每次 Avatar 重绘时重复构造与解析 SVG 路径 */
const BODY_PATHS: Record<string, Path2D> = {
  round: new Path2D(PATHS.round),
  blob: new Path2D(PATHS.blob),
  drop: new Path2D(PATHS.drop),
}

const EYE1 = new Path2D()
EYE1.ellipse(21.5, 18, 2.4, 3.6, 0, 0, Math.PI * 2)

const EYE2 = new Path2D()
EYE2.ellipse(29, 17, 2.4, 3.6, 0, 0, Math.PI * 2)

const DASH_PILL = new Path2D()
DASH_PILL.roundRect(-1.5, -3.7, 3, 7.4, 1.5)

const HEART_PATH = new Path2D(
  "M12 20.5s-8-4.9-8-10.9A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.6c0 6-8 10.9-8 10.9Z",
)

const NOTE_PATH = new Path2D(
  "M9 17.2V6.3l10-2.1v10.9a2.9 2.9 0 1 1-1.8-2.7V7.9l-6.4 1.4v7.9a2.9 2.9 0 1 1-1.8-2.7V17.2Z",
)

function drawDashEye(ctx: import("nsh").CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((-28 * Math.PI) / 180)
  ctx.fill(DASH_PILL)
  ctx.restore()
}

function Single(props: Look & { size: number }) {
  const shapeKey = props.shape === "group" ? "round" : props.shape
  const body = BODY_PATHS[shapeKey] ?? BODY_PATHS.round
  const k = props.size / 40
  return (
    <Canvas
      style={{ width: props.size, height: props.size, flexShrink: 0 }}
      draw={(ctx) => {
        ctx.save()
        ctx.scale(k, k)
        ctx.fillStyle = props.color
        ctx.fill(body)
        const g = ctx.createRadialGradient(12, 8.8, 0, 12, 8.8, 32)
        g.addColorStop(0, "rgba(255,255,255,0.32)")
        g.addColorStop(0.55, "rgba(255,255,255,0)")
        g.addColorStop(1, "rgba(0,0,0,0.08)")
        ctx.fillStyle = g
        ctx.fill(body)
        ctx.fillStyle = "#fff"
        if (props.face === "dash") {
          drawDashEye(ctx, 23.7, 12.3)
          drawDashEye(ctx, 29.7, 14.1)
        } else {
          ctx.fill(EYE1)
          ctx.fill(EYE2)
        }
        ctx.restore()
      }}
    />
  )
}

export default function Avatar(props: {
  look: Look
  members?: Look[]
  size?: number
}) {
  const size = () => props.size ?? 40
  const s = () => Math.round(size() * 0.56)
  const ms = () => props.members ?? []
  if (props.look.shape === "group" && ms().length) {
    return (
      <View style={{ width: size(), height: size(), flexShrink: 0, position: "relative" }}>
        <View style={{ position: "absolute", left: size() / 2 - s() / 2, top: 0 }}>
          <Single {...ms()[0]} size={s()} />
        </View>
        <View style={{ position: "absolute", bottom: 0, left: 0, borderRadius: 999, borderWidth: 2, borderColor: "#fafaf9" }}>
          <Single {...ms()[1]} size={s()} />
        </View>
        <View style={{ position: "absolute", bottom: 0, right: 0, borderRadius: 999, borderWidth: 2, borderColor: "#fafaf9" }}>
          <Single {...ms()[2]} size={s()} />
        </View>
      </View>
    )
  }
  return <Single {...props.look} size={size()} />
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

// home/common.tsx —— 主页各模块共用的小件与常量（自 Home.tsx 拆出，纯搬移）。

import { PanResponder, Scroll, Text, View, signal, type JSX } from "nsgo"
import type { AppId } from "../../data"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../../components/src/kit/motion"
import Avatar, { AppTile } from "../Avatar"
import { Icons, type IconsName } from "../../../../components/src/Icons"
import { Spinner } from "../Spinner"
import { CLI_BOT, type Task } from "../Tasks"
import { t } from "../../i18n"

/* -------------------------------------------------------------- helpers */

/** 首页小部件统一高度（人工指示 2026-10-28：日历 / 提醒事项 / 天气 / 邮件 / 健康 /
 *  音乐 / 便签 / 回忆 必须等高）。网格是 auto 行高，行高由「本行最高的卡」撑出，
 *  所以各卡原本随内容参差不齐——统一高度只能由卡片自己给（`gridAutoRows` 会把
 *  看板行也钉死，而看板移动端是纵排 auto 高度，故不用）。
 *  用 `minHeight` 而非固定 `height`：某卡内容万一超出时宁可把该行撑高（肉眼可见），
 *  也不裁掉内容。天气卡内容最多，已同步收紧以落进这个高度（见 `WeatherTile`）。*/
export const TILE_HEIGHT = 260

/** 首页问候语（按本地小时给）。 */
export const greet = (h: number) =>
  h < 5 ? t("home.greetLateNight") : h < 12 ? t("home.greetMorning") : h < 18 ? t("home.greetAfternoon") : h >= 21 ? t("home.greetLateNight") : t("home.greetEvening")

export function Tile(props: {
  title: string
  app?: AppId
  icon?: JSX.Element
  aside?: JSX.Element
  dark?: boolean
  /** 整卡点击（打开会话 / 系统应用）。 */
  onPress?: () => void
  /** 供无障碍读屏说明点开的落点。 */
  openLabel?: string
  /** 卡片底色（各应用的主题浅色）；不传用中性浅灰。 */
  tint?: string
  /** 卡片描边色（跟着主题色走，深色卡不传）。 */
  tintRing?: string
  children: JSX.Element | JSX.Element[]
  style?: import("nsgo").ViewStyle
}) {
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.openLabel}
      style={{
        minWidth: 0,
        flexDirection: "column",
        borderRadius: 24,
        padding: 18,
        minHeight: TILE_HEIGHT,
        backgroundColor: props.tint ?? "#F4F4F1",
        // tintRing 之前声明却从未读取：这里给成真描边，与圆角同轮廓（C-43）。
        borderWidth: props.tintRing ? 1 : 0,
        borderColor: props.tintRing ?? "transparent",
        ...MOTION_FEEDBACK,
        flex: 1,
        ...props.style,
      }}
      hoverStyle={props.onPress ? { backgroundColor: "#EDEDE9" } : {}}
      activeStyle={props.onPress ? { transform: [{ scale: 0.99 }] } : {}}
      focusStyle={props.onPress ? { boxShadow: FOCUS_RING } : {}}
    >
      <View style={{ marginBottom: 12, height: 28, flexDirection: "row", alignItems: "center", gap: 8 }}>
        {props.app ? <AppTile app={props.app} size={22} /> : props.icon}
        <Text
          style={{ numberOfLines: 1, minWidth: 0,
            flex: 1,
            fontSize: 14,
            fontWeight: "600",
            letterSpacing: -0.2,
            color: props.dark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)",
          }}
        >
          {props.title}
        </Text>
        {props.aside}
      </View>
      {props.children}
    </View>
  )
}

export const COUNT_TONES = {
  gray: { bg: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.5)" },
  amber: { bg: "#FBEBDD", fg: "#B4520F" },
  blue: { bg: "#DEEBFA", fg: "#2F6BEA" },
  green: { bg: "#DFF0E4", fg: "#1F8A47" },
} as const

export function Count(props: { n: number; tone?: keyof typeof COUNT_TONES }) {
  const tone = COUNT_TONES[props.tone ?? "gray"]
  return (
    <View
      style={{
        height: 28,
        minWidth: 28,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        backgroundColor: tone.bg,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "600",
          color: tone.fg,
          fontVariant: ["tabular-nums"],
        }}
      >
        {props.n}
      </Text>
    </View>
  )
}

/** 指标行的行首徽章：与 `AppTile` 同尺寸的圆角方块 + 一个 lucide 图标。
 *  「消费 / 运动 / 心情」这类指标不是系统 App，用统一的指标徽章区分。 */
export function MetricIcon(props: { name: IconsName; bg: string; fg: string; size: number }) {
  return (
    <View
      style={{
        width: props.size,
        height: props.size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: props.size * 0.28,
        backgroundColor: props.bg,
      }}
    >
      <Icons name={props.name} size={props.size * 0.6} color={props.fg} strokeWidth={2.1} />
    </View>
  )
}

export function TaskRow(props: { t: Task; onOpen: (id: string) => void }) {
  return (
    <View
      onPress={() => props.onOpen(props.t.bot.id)}
      role="button"
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderRadius: 18,
        backgroundColor: "#fff",
        padding: 12,
      }}
    >
      <Avatar look={props.t.bot} size={38} />
      <View style={{ minWidth: 0, flex: 1 }}>
        <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {props.t.bot.name}
        </Text>
        <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "500", letterSpacing: -0.15 }}>
          {props.t.title}
        </Text>
        {props.t.kind === "working" ? (
          <View style={{ marginTop: 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Spinner size={14} color="#141414" />
            <Text style={{ numberOfLines: 1, maxWidth: "55%", fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
              {props.t.detail}
            </Text>
          </View>
        ) : (
          <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
            {props.t.detail}
          </Text>
        )}
      </View>
      {props.t.kind === "needs" ? (
        <View
          style={{
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            paddingHorizontal: 14,
            paddingVertical: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>{t("home.handle")}</Text>
        </View>
      ) : props.t.kind === "working" ? (
        <Spinner size={17} color="#2F6BEA" />
      ) : (
        <Icons name="chevron-right" size={16} color="rgba(0,0,0,0.25)" />
      )}
    </View>
  )
}

/** 未连接时标题行右侧的小连接钮：数据照常预览，一点即连。 */
export function ConnectHint(props: { onPress: () => void }) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityLabel={t("home.connectApp")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        borderRadius: 999,
        backgroundColor: "#141414",
        paddingHorizontal: 9,
        paddingVertical: 4,
      }}
    >
      <Icons name="plus" size={10} strokeWidth={2.6} color="#fff" />
      <Text style={{ fontSize: 11, fontWeight: "600", color: "#fff" }}>{t("common.connect")}</Text>
    </View>
  )
}

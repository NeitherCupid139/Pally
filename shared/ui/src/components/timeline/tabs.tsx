// timeline/tabs.tsx —— 侧栏多标签：当前电脑 / 资源 / 交付文件（自 Timeline.tsx 拆出，纯搬移）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Scroll, Text, View, signal, type JSX } from "nsh"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { StyledButton } from "../../../../components/src/kit/kit"
import { Card as KitCard, Chip } from "../../../../components/src/kit/kit-display"
import { PANEL, ACCENT, type Entry } from "./model"
import {
  type DeliverableFile,
  type RuntimeResource,
  SAMPLE_RESOURCES,
  SAMPLE_DELIVERABLES,
} from "../../data"
import { Tabs } from "../../../../components/src/kit/kit-navigation"
import { Switch } from "../../../../components/src/kit/kit-forms"
/* ----------------------- 侧栏多标签：当前电脑 / 资源 / 交付文件 / 时间线 */

/** 右侧面板的四页（2026-10-30 人工指示：对话页的电脑按钮与时间线按钮共用同一
 *  面板，时间线成为第四页）。`App` 持有选中页，两个入口只是预设的标签不同。 */
export type SidePanelTab = "computer" | "resources" | "deliverables" | "timeline"

export const SIDE_PANEL_TABS: { id: SidePanelTab; label: string }[] = [
  { id: "computer", label: "当前电脑" },
  { id: "resources", label: "资源" },
  { id: "deliverables", label: "交付文件" },
  { id: "timeline", label: "时间线" },
]

/** 当前电脑：复刻 `ComputerScreen` 的沙箱桌面（真实画面帧属 P1，见 COMPAT C-62），
 *  上方是身份与连接状态，下方是可切的一屏与「接管操作」开关。 */
export function ComputerTab(props: { bot: () => Bot; full: () => boolean; desktop: boolean }) {
  const screen = signal<Screen>("accounts")
  const controlled = signal(false)
  const copied = signal(false)
  const copySnapshot = () => {
    copied.set(true)
    setTimeout(() => copied.set(false), 1600)
  }
  const SCREENS: { id: Screen; label: string }[] = [
    { id: "desktop", label: "桌面" },
    { id: "accounts", label: "账户" },
    { id: "login", label: "登录" },
  ]
  const INFO: [string, string][] = [
    ["运行环境", "macOS 沙箱 · ARM64"],
    ["虚拟分辨率", "1440 × 900"],
    ["密钥与输入", "只留在本机，不出沙箱"],
  ]
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }}
    >
      {/* 身份与连接状态 */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 4 }}>
        <Avatar look={props.bot()} members={props.bot().members} size={34} />
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "600" }}>
            {props.bot().name} 的电脑
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
            隔离沙箱 · 画面不在本机品行
          </Text>
        </View>
        <Chip color="accent" soft size="sm" icon="check">已连接</Chip>
      </View>

      {/* 画面：`ComputerScreen` 自己是绝对定位，给定高容器才铺得满。 */}
      <View
        style={{
          position: "relative",
          width: "100%",
          height: props.full() ? 520 : props.desktop ? 340 : 300,
          borderRadius: 16,
          overflow: "hidden",
          backgroundColor: "#1f5b8c",
        }}
      >
        <ComputerScreen
          screen={screen()}
          interactive={controlled()}
          bot={{ name: props.bot().name, color: props.bot().color }}
        />
      </View>

      {/* 画面切换 + 接管开关 */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Tabs
          size="sm"
          tabs={SCREENS.map((s) => s.label)}
          active={() => {
            const idx = SCREENS.findIndex((s) => s.id === screen())
            return idx >= 0 ? idx : 0
          }}
          onChange={(i) => {
            const s = SCREENS[i]
            if (s) screen.set(s.id)
          }}
          width={180}
        />
        <Switch
          checked={controlled}
          onChange={controlled.set}
          label="接管操作"
          labelBefore
          size="sm"
        />
      </View>
      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
        {controlled()
          ? "已接管：现在的键鼠输入直接送到这台电脑，助理暂停操作。"
          : "关闭时由助理自行操作；需要自己输（验证码、密码）时打开接管。"}
      </Text>

      {/* 系统信息卡 */}
      <KitCard
        style={{
          width: "100%",
          padding: 12,
          borderRadius: 12,
          gap: 8,
        }}
      >
        {INFO.map(([k, v]) => (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "500" }}>
              {v}
            </Text>
          </View>
        ))}
      </KitCard>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <StyledButton
          label={copied() ? "已复制" : "复制画面快照"}
          icon={copied() ? "check" : "copy"}
          variant={4}
          size="sm"
          onPress={copySnapshot}
        />
        <StyledButton
          label="重置会话"
          icon="rotate-ccw"
          variant={4}
          size="sm"
          onPress={() => {
            screen.set("desktop")
            controlled.set(false)
          }}
        />
      </View>
    </ScrollShadow>
  )
}

/** 资源：这台电脑可用的引擎 / 存储 / 授权应用 / 任务执行能力。
 *  数据先用 `SAMPLE_RESOURCES`（本地示例），接上真值只换来源。 */
export function ResourcesTab(props: { full: () => boolean }) {
  const CAT: Record<RuntimeResource["category"], { icon: IconsName; tint: string; fg: string }> = {
    model: { icon: "sparkles", tint: "#E6EEFD", fg: "#2457C5" },
    storage: { icon: "hard-drive", tint: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.55)" },
    app: { icon: "plug", tint: "#E4F3EA", fg: "#1F8A47" },
    compute: { icon: "square-terminal", tint: "#ECEBF9", fg: "#5B54C4" },
  }
  const STATS: [string, string][] = [
    ["已启用", `${SAMPLE_RESOURCES.filter((r) => r.highlight).length} / ${SAMPLE_RESOURCES.length}`],
    ["已授权应用", "6 个"],
    ["本地占用", "142 MB"],
  ]
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
        {STATS.map(([k, v]) => (
          <KitCard
            style={{
              flex: 1,
              minWidth: 0,
              padding: 12,
              borderRadius: 12,
              gap: 2,
            }}
          >
            <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
              {k}
            </Text>
            <Text style={{ fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{v}</Text>
          </KitCard>
        ))}
      </View>

      {SAMPLE_RESOURCES.map((r) => {
        const c = CAT[r.category]
        return (
          <KitCard
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              padding: 12,
              borderRadius: 12,
            }}
          >
            <View
              style={{
                width: 32,
                height: 32,
                flexShrink: 0,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: c.tint,
              }}
            >
              <Icons name={c.icon} size={16} color={c.fg} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "600" }}>
                {r.title}
              </Text>
              <Text
                numberOfLines={props.full() ? 2 : 1}
                style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}
              >
                {r.sub}
              </Text>
            </View>
            <Chip color="success" soft size="sm">
              {r.status}
            </Chip>
          </KitCard>
        )
      })}

      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
        这里列出助理这台电脑能碰到的资源；额度与网关属服务端策略，本机只做只读展示。
      </Text>
    </ScrollShadow>
  )
}

/** 交付文件：助理真的交出来的成品（示例数据；真实文件落盘后再接）。 */
export function DeliverablesTab(props: { full: () => boolean }) {
  const EXT: Record<DeliverableFile["ext"], { tint: string; fg: string }> = {
    pdf: { tint: "#FBE9E7", fg: "#C0392B" },
    docx: { tint: "#E6EEFD", fg: "#2457C5" },
    xlsx: { tint: "#E4F3EA", fg: "#1F8A47" },
    json: { tint: "#ECEBF9", fg: "#5B54C4" },
    zip: { tint: "rgba(0,0,0,0.06)", fg: "rgba(0,0,0,0.55)" },
  }
  const copied = signal<string | null>(null)
  const copy = (id: string) => {
    copied.set(id)
    setTimeout(() => copied.set(null), 1600)
  }
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 8,
          paddingTop: 4,
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "600" }}>最近交付</Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
          共 {SAMPLE_DELIVERABLES.length} 份 · 保留 30 天
        </Text>
      </View>

      {SAMPLE_DELIVERABLES.map((d) => {
        const c = EXT[d.ext]
        return (
          <KitCard
            style={{
              width: "100%",
              padding: 12,
              borderRadius: 12,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  flexShrink: 0,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.tint,
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "700", color: c.fg, letterSpacing: 0.2 }}>
                  {d.ext.toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: "600", lineHeight: 17 }}>
                  {d.name}
                </Text>
                <Text
                  numberOfLines={props.full() ? 2 : 1}
                  style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}
                >
                  {d.desc}
                </Text>
              </View>
            </View>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                <View style={{ width: 8, height: 8, borderRadius: 999, backgroundColor: d.botColor }} />
                <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(0,0,0,0.5)" }}>
                  {d.botName} · {d.time} · {d.size}
                </Text>
              </View>
              <StyledButton
                label={copied() === d.id ? "已复制路径" : "复制路径"}
                icon={copied() === d.id ? "check" : "copy"}
                variant={4}
                size="sm"
                onPress={() => copy(d.id)}
              />
            </View>
          </KitCard>
        )
      })}
    </ScrollShadow>
  )
}

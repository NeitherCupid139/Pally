// timeline/tabs.tsx —— 侧栏多标签：当前电脑 / 资源 / 时间线（自 Timeline.tsx 拆出；交付文件页已随示例数据清理删除）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand, liveResources } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Scroll, Text, View, signal, type JSX } from "nsh"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { StyledButton } from "../../../../components/src/kit/kit"
import { Card as KitCard, Chip } from "../../../../components/src/kit/kit-display"
import { PANEL, ACCENT, type Entry } from "./model"
import { Tabs } from "../../../../components/src/kit/kit-navigation"
import { Switch } from "../../../../components/src/kit/kit-forms"
/* -------------------------- 侧栏多标签：当前电脑 / 资源 / 时间线 */

/** 右侧面板的四页（2026-10-30 人工指示：对话页的电脑按钮与时间线按钮共用同一
 *  面板，时间线成为第四页）。`App` 持有选中页，两个入口只是预设的标签不同。 */
export type SidePanelTab = "computer" | "resources" | "timeline"

export const SIDE_PANEL_TABS: { id: SidePanelTab; label: string }[] = [
  { id: "computer", label: "当前电脑" },
  { id: "resources", label: "资源" },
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
          <Text style={{ numberOfLines: 1, fontSize: 14, fontWeight: "600" }}>
            {props.bot().name} 的电脑
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
            隔离沙箱 · 画面只在本机运行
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
          checked={() => controlled()}
          onChange={(v) => controlled.set(v)}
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
            <Text style={{ numberOfLines: 1, fontSize: 12, fontWeight: "500" }}>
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

/** 资源：这台电脑上 `pally` 实际可用的模型 / 插件 / 受控工具 / 本机存储。
 *  数据来自桥的 `resources` 段（`GET /v1/resources`，只读事实、不含密钥）；
 *  CLI 不在或桥未挂载时如实显示「不可用」，不再放本地示例。 */
export function ResourcesTab(props: { full: () => boolean }) {
  const res = () => liveResources()
  const dbSize = () => {
    const n = res()?.storage.db_bytes
    if (n == null) return "—"
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  /** 一张资源卡：图标 + 标题 + 说明 + 状态角标。 */
  const Row = (p: { icon: IconsName; tint: string; fg: string; title: string; sub: string; chip: string }) => (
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
          backgroundColor: p.tint,
        }}
      >
        <Icons name={p.icon} size={16} color={p.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>{p.title}</Text>
        <Text
          style={{ numberOfLines: props.full() ? 2 : 1, fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}
        >
          {p.sub}
        </Text>
      </View>
      <Chip color="success" soft size="sm">
        {p.chip}
      </Chip>
    </KitCard>
  )
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <If when={() => res() == null}>
        <View style={{ paddingTop: 18, alignItems: "center", gap: 6 }}>
          <Icons name="plug" size={22} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>资源清单不可用</Text>
          <Text
            style={{
              textAlign: "center",
              fontSize: 11.5,
              lineHeight: 16,
              color: "rgba(0,0,0,0.45)",
              paddingHorizontal: 12,
            }}
          >
            这里显示本机 pally 的模型、插件、受控工具与存储占用——需要 pally 正在运行。
          </Text>
        </View>
      </If>
      <If when={() => res() != null}>
        <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
            {(
              [
                ["模型", res()!.model.model],
                ["受控工具", `${res()!.tools.length} 个`],
                ["本地库", dbSize()],
              ] as [string, string][]
            ).map(([k, v]) => (
              <KitCard
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: 10,
                  borderRadius: 12,
                  gap: 2,
                }}
              >
                <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
                <Text style={{ fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{v}</Text>
              </KitCard>
            ))}
          </View>

          <Row
            icon="sparkles"
            tint="#E6EEFD"
            fg="#2457C5"
            title={res()!.model.model}
            sub={`${
              res()!.model.provider
            } · ${res()!.model.base_url ? "自定义端点" : "官方端点"}${
              res()!.model.offline ? " · 离线模式" : ""
            }`}
            chip="已配置"
          />
          <Row
            icon="hard-drive"
            tint="rgba(0,0,0,0.06)"
            fg="rgba(0,0,0,0.55)"
            title="本机数据目录"
            sub={`${res()!.storage.data_dir} · 本地库 ${dbSize()} · 事件保留 ${
              res()!.storage.retention_days
            } 天${res()!.relay ? " · 已配置出站中继" : ""}`}
            chip="本机"
          />
          <Row
            icon="plug"
            tint="#E4F3EA"
            fg="#1F8A47"
            title={res()!.plugins.length > 0 ? `已装插件 ${res()!.plugins.length} 个` : "未装插件"}
            sub={
              res()!.plugins.length > 0
                ? res()!.plugins.map((x) => x.id).join("、")
                : "开源发行版不含商业插件（ADR-0014）"
            }
            chip={res()!.plugins.length > 0 ? "插件" : "无插件"}
          />

          <Text style={{ fontSize: 13, fontWeight: "600", paddingTop: 2 }}>受控工具</Text>
          <Each of={res()!.tools} key={(t) => t.name}>
            {(t) => {
              const tool = t()
              return (
              <KitCard
                style={{
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  paddingVertical: 9,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                }}
              >
                <Text style={{ numberOfLines: 1, flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: "500" }}>
                  {tool.name}
                </Text>
                <Chip color="default" soft size="sm">
                  {`风险 ${tool.declared_risk}${tool.retryable ? "" : " · 未知结果不重放"}`}
                </Chip>
              </KitCard>
              )
            }}
          </Each>

          <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
            这里只做只读展示：额度与网关属服务端策略；有没有模型 Key 走「密钥设置」（原生面板）。
          </Text>
        </View>
      </If>
    </ScrollShadow>
  )
}

// timeline/tabs.tsx —— 右侧工作面板的两页：本机 / 资源（时间线不在这块面板里）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { bridgeStatus, liveResources } from "../../bridge"
import Avatar from "../Avatar"
import { Text, View } from "nsh"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { Card as KitCard, Chip } from "../../../../components/src/kit/kit-display"
import { PANEL } from "./model"

/** 本机运行时：只展示 `GET /v1/resources` 的真事实与桥的真实连接状态。
 *  沙箱画面 / 账户 / 登录没有后端，不在这里伪造。 */
export function ComputerTab(props: { bot: () => Bot }) {
  const res = () => liveResources()
  const dbSize = () => {
    const n = res()?.storage.db_bytes
    if (n == null) return "—"
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  const statusChip = (): { color: "success" | "warning" | "default"; icon: IconsName; label: string } => {
    const s = bridgeStatus()
    if (s === "online") return { color: "success", icon: "check", label: "已连接" }
    if (s === "offline") return { color: "warning", icon: "triangle-alert", label: "已断开" }
    return { color: "default", icon: "plug", label: "未连接" }
  }
  const endpoints = () =>
    res()
      ? `${res()!.model.base_url ? "自定义端点" : "官方端点"}${res()!.model.offline ? " · 离线模式" : ""}`
      : "—"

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
            {props.bot().name} 的本机运行时
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
            数据来自本机 pally，不使用示例画面
          </Text>
        </View>
        <Chip color={statusChip().color} soft size="sm" icon={statusChip().icon}>
          {statusChip().label}
        </Chip>
      </View>

      <If
        when={() => res() == null}
        else={
          <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
            <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
              {(
                [
                  ["模型", res()!.model.model],
                  ["受控工具", `${res()!.tools.length} 个`],
                  ["本地库", dbSize()],
                ] as [string, string][]
              ).map(([k, v]) => (
                <KitCard style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 12, gap: 2 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
                  <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{v}</Text>
                </KitCard>
              ))}
            </View>

            <KitCard style={{ width: "100%", padding: 12, borderRadius: 12, gap: 8 }}>
              {(
                [
                  ["提供方", res()!.model.provider],
                  ["端点", endpoints()],
                  ["数据目录", res()!.storage.data_dir],
                  ["事件保留", `${res()!.storage.retention_days} 天`],
                  ["插件", res()!.plugins.length > 0 ? `${res()!.plugins.length} 个` : "未装插件"],
                  ["出站中继", res()!.relay ? "已配置" : "未配置"],
                ] as [string, string][]
              ).map(([k, v]) => (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
                  <Text style={{ numberOfLines: 1, fontSize: 12, fontWeight: "500" }}>{v}</Text>
                </View>
              ))}
            </KitCard>

            <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
              只读事实：模型 / 插件 / 受控工具 / 存储都来自 `GET /v1/resources`；密钥与正文不在这里。
            </Text>
          </View>
        }
      >
        <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 36 }}>
          <Icons name="plug" size={22} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>本机运行时不可用</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)", paddingHorizontal: 12 }}>
            `pally serve` 未连接或没有返回资源。这里不填充示例数据，连接恢复后自动显示真实事实。
          </Text>
        </View>
      </If>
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

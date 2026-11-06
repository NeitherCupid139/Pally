// timeline/tabs.tsx —— 右侧工作面板的两页：本机 / 资源（时间线不在这块面板里）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { bridgeStatus, liveDeliverables, liveResources } from "../../bridge"
import Avatar from "../Avatar"
import { parseCliTaskTitle } from "../Tasks"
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
        <Avatar look={props.bot()} size={34} />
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

/** 资源：最近任务**交付的文件**（最终回复里引用、且在工作区里产出的文件）。
 *  生成脚本、中间产物这类过程文件不列；数据来自桥的 `deliverables` 段
 *  （`GET /v1/deliverables`）。 */
export function ResourcesTab(props: { full: () => boolean }) {
  const size = (n: number) => {
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
    >
      <If when={liveDeliverables() == null}>
        <View style={{ paddingTop: 18, alignItems: "center", gap: 6 }}>
          <Icons name="plug" size={22} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>交付文件不可用</Text>
          <Text
            style={{
              textAlign: "center",
              fontSize: 11.5,
              lineHeight: 16,
              color: "rgba(0,0,0,0.45)",
              paddingHorizontal: 12,
            }}
          >
            `pally serve` 未连接或还没有返回数据。这里不填充示例数据，连接恢复后自动显示。
          </Text>
        </View>
      </If>
      <If when={liveDeliverables()?.length === 0}>
        <View style={{ paddingTop: 18, alignItems: "center", gap: 6 }}>
          <Icons name="file" size={22} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>还没有交付文件</Text>
          <Text
            style={{
              textAlign: "center",
              fontSize: 11.5,
              lineHeight: 16,
              color: "rgba(0,0,0,0.45)",
              paddingHorizontal: 12,
            }}
          >
            任务完成且最终回复引用了文件时，会出现在这里；生成用的脚本等过程文件不列出。
          </Text>
        </View>
      </If>
      <If when={(liveDeliverables()?.length ?? 0) > 0}>
        <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
          <Each of={liveDeliverables() ?? []} key={(f) => f.path}>
            {(f) => (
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
                    backgroundColor: "#E6EEFD",
                  }}
                >
                  <Icons name="file" size={16} color="#2457C5" />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                    {f().name}
                  </Text>
                  <Text
                    style={{
                      numberOfLines: props.full() ? 2 : 1,
                      fontSize: 11.5,
                      lineHeight: 16,
                      color: "rgba(0,0,0,0.45)",
                    }}
                  >
                    {`${f().dir ? `${f().dir}/` : ""} · ${
                      parseCliTaskTitle(f().task_title).text || f().task_title
                    }`}
                  </Text>
                </View>
                <Chip color="default" soft size="sm">
                  {size(f().bytes)}
                </Chip>
              </KitCard>
            )}
          </Each>
          <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
            只列任务最终回复里引用到的文件；脚本与中间产物属于过程文件，不在这里。
          </Text>
        </View>
      </If>
    </ScrollShadow>
  )
}

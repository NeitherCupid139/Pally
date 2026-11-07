// SidePanelTabs.tsx —— 右侧工作面板的两页：本机 / 资源。

import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  bridgeCommand,
  liveDeliverables,
  liveDevServers,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import { Text, View } from "nsh"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Card as KitCard, Chip } from "../../../components/src/kit/kit-display"

/** 右侧面板底色。`ScrollShadow` 的渐隐层只吃单色，面板与工作区同源。 */
export const PANEL = "#FAFAF9"

/** 本机页：运行时只读事实（模型 / 端点 / 存储 / 插件 等）不再在这里展示，
 *  保留标签页占位，避免面板只剩一条空白。 */
export function ComputerTab() {
  return (
    <EmptyBlock
      icon="computer"
      title="本机运行时"
      body="本机运行时详情不在此展示。"
    />
  )
}

/** 面板空态：在可用高度里垂直居中（面板只剩一条空白时内容贴着顶栏会显得像没加载完）。 */
function EmptyBlock(props: { icon: IconsName; title: string; body: string }) {
  return (
    <View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 36 }}>
      <Icons name={props.icon} size={22} color="rgba(0,0,0,0.35)" />
      <Text style={{ fontSize: 13, fontWeight: "600" }}>{props.title}</Text>
      <Text
        style={{
          textAlign: "center",
          fontSize: 11.5,
          lineHeight: 16,
          color: "rgba(0,0,0,0.45)",
          paddingHorizontal: 12,
        }}
      >
        {props.body}
      </Text>
    </View>
  )
}

/** 资源：最近任务**交付的文件** + 任务起的**本机预览服务**（dev server）。
 *  文件：最终回复里引用、且在工作区里产出的文件（生成脚本、中间产物不列）；
 *  开发预览：CLI 登记的任务 dev server（loopback url，带来源任务标题）。
 *  数据来自桥的 `deliverables` 段（`GET /v1/deliverables`）。两种行都能点开：
 *  宿主原生预览，统一走 `previewArtifact` 命令（文件传 `path`，dev server
 *  传 `url`；校验都在宿主侧）。 */
export function ResourcesTab(props: { full: () => boolean }) {
  const size = (n: number) => {
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={liveDeliverables() == null}>
        <EmptyBlock
          icon="plug"
          title="交付文件不可用"
          body="`pally serve` 未连接或还没有返回数据。这里不填充示例数据，连接恢复后自动显示。"
        />
      </If>
      <If
        when={
          liveDeliverables() != null &&
          liveDeliverables()!.length === 0 &&
          (liveDevServers()?.length ?? 0) === 0
        }
      >
        <EmptyBlock
          icon="file"
          title="还没有交付文件"
          body="任务完成且最终回复引用了文件、或在任务里起了开发预览服务时，会出现在这里；生成用的脚本等过程文件不列出。"
        />
      </If>
      <If when={(liveDeliverables()?.length ?? 0) + (liveDevServers()?.length ?? 0) > 0}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
        >
        <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
          <Each of={liveDeliverables() ?? []} key={(f) => f.path}>
            {(f) => {
              // 只有 .html / .htm 能点开：宿主原生 WKWebView 预览（校验在宿主侧）。
              const open = /\.html?$/i.test(f().path)
              return (
                <View
                  onPress={
                    open ? () => bridgeCommand("previewArtifact", { path: f().path }) : undefined
                  }
                  role={open ? "button" : undefined}
                  accessibilityLabel={open ? `预览 ${f().name}` : undefined}
                  style={{ width: "100%" }}
                >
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
                </View>
              )
            }}
          </Each>
          <If when={(liveDevServers()?.length ?? 0) > 0}>
            <View style={{ gap: 10 }}>
              <Text
                style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)", paddingTop: 2 }}
              >
                开发预览
              </Text>
              <Each of={liveDevServers() ?? []} key={(d) => `${d.task_id}:${d.url}`}>
                {(d) => (
                  <View
                    onPress={() => bridgeCommand("previewArtifact", { url: d().url })}
                    role="button"
                    accessibilityLabel={`预览 ${d().url}`}
                    style={{ width: "100%" }}
                  >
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
                          backgroundColor: "#E7F2EA",
                        }}
                      >
                        <Icons name="globe" size={16} color="#2E7D5B" />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                          {d().url}
                        </Text>
                        <Text
                          style={{
                            numberOfLines: props.full() ? 2 : 1,
                            fontSize: 11.5,
                            lineHeight: 16,
                            color: "rgba(0,0,0,0.45)",
                          }}
                        >
                          {parseCliTaskTitle(d().task_title).text || d().task_title}
                        </Text>
                      </View>
                      <Chip color="default" soft size="sm">
                        本机
                      </Chip>
                    </KitCard>
                  </View>
                )}
              </Each>
            </View>
          </If>
          <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
            只列任务最终回复里引用到的文件；脚本与中间产物属于过程文件，不在这里。HTML 页面与开发预览地址点一下即可在宿主里预览。
          </Text>
        </View>
        </ScrollShadow>
      </If>
    </View>
  )
}

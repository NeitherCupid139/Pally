// SidePanelTabs.tsx —— 右侧工作面板的两页：本机 / 资源。

import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  applyModelImport,
  bridgeCommand,
  liveDeliverables,
  liveDevServers,
  modelImportState,
  modelImports,
  modelProfiles,
  requestModelImportScan,
  requestModelProfiles,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import { Text, View, effect, signal } from "nsh"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { AgentScreen } from "../../../components/src/kit/kit-agent-screen"
import { Card as KitCard, Chip } from "../../../components/src/kit/kit-display"
import type { Bot } from "../data"
import Avatar from "./Avatar"
import { importSource } from "./onboarding/badge-card"

/** 右侧面板底色。`ScrollShadow` 的渐隐层只吃单色，面板与工作区同源。 */
export const PANEL = "#FAFAF9"

/** 本机页：当前助理使用的模型（查看 / 切换 / 从本机配置导入）。 */
export function ComputerTab(props: {
  bot?: () => Bot | undefined
  onSetBotModel?: (botId: string, model: string | null) => void
}) {
  const bot = () => props.bot?.()
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If
        when={!!bot()}
        else={
          <EmptyBlock
            icon="computer"
            title="还没有打开的助理"
            body="选一个助理后，在这里查看并切换它使用的模型。"
          />
        }
      >
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 10 }}
        >
          <View style={{ alignItems: "center" }}>
            <AgentScreen agentName={() => bot()!.name} testID="panel-agent-screen" />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Avatar look={bot()!} size={22} />
            <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
              {bot()!.name}
            </Text>
          </View>
          <ModelSection
            bot={() => bot()!}
            onSetModel={(model) => {
              const b = bot()
              if (b) props.onSetBotModel?.(b.id, model)
            }}
          />
        </ScrollShadow>
      </If>
    </View>
  )
}

/** 当前助理的模型区块：查看当前模型、指派模型、从本机已有配置导入
 *  （只对这个助理生效，不动全局默认）。 */
function ModelSection(props: {
  bot: () => Bot
  onSetModel: (model: string | null) => void
}) {
  const open = signal(false)
  // 挂载即拉取（本块只在「本机」页打开时挂载）：已导入的模型 + 本机可导入配置。
  effect(() => {
    requestModelProfiles()
    requestModelImportScan()
  })
  // 本块发起的导入成功后，自动把新模型指派给当前助理。
  const pendingImport = signal<string | null>(null)
  effect(() => {
    const st = modelImportState()
    const wanted = pendingImport()
    if (!wanted || st.busy) return
    if (st.appliedId === wanted) {
      pendingImport.set(null)
      props.onSetModel(wanted)
    }
  })
  const current = () => props.bot().model ?? null
  const profiles = () => modelProfiles()?.profiles ?? []
  const defaultSel = () => modelProfiles()?.default ?? null
  const defaultLabel = () => {
    const d = defaultSel()
    return d ? d.id : ""
  }
  const labelOf = (p: { label: string | null; provider: string; model: string }) =>
    p.label && p.label.length > 0 ? p.label : p.model
  const importState = () => modelImportState()
  const candidates = () => modelImports().filter((c) => c.has_key)
  const pickImport = (id: string) => {
    if (importState().busy) return
    pendingImport.set(id)
    applyModelImport(id, false)
  }
  const rowStyle = (picked: boolean) => ({
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 10,
    backgroundColor: picked ? "#EFF7FF" : "#FFFFFF",
    borderWidth: 1.5,
    borderColor: picked ? "#0890ff" : "rgba(0,0,0,0.06)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    cursor: "pointer" as const,
  })
  const CheckMark = (p: { picked: boolean }) => (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 999,
        borderWidth: p.picked ? 0 : 1.5,
        borderColor: "rgba(0,0,0,0.2)",
        backgroundColor: p.picked ? "#0890ff" : "transparent",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <If when={p.picked}>
        <Icons name="check" size={12} color="#fff" strokeWidth={3} />
      </If>
    </View>
  )

  return (
    <View
      style={{
        padding: 10,
        borderRadius: 12,
        backgroundColor: "#F7F7F6",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.05)",
        gap: 8,
      }}
    >
      {/* 收起态行：当前模型 + 展开开关 */}
      <View
        role="button"
        onPress={() => open.update((v) => !v)}
        accessibilityLabel={`当前模型，点击${open() ? "收起" : "展开"}模型列表`}
        style={{ flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}
      >
        <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>模型</Text>
        <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#050505", flex: 1 }}>
          {current()
            ? labelOf(
                profiles().find((p) => p.id === current()) ?? {
                  label: null,
                  provider: "",
                  model: current()!,
                },
              )
            : defaultLabel() || "跟随全局默认"}
        </Text>
        <Icons name={open() ? "chevron-up" : "chevron-down"} size={14} color="rgba(0,0,0,0.4)" />
      </View>

      <If when={open()}>
        <View style={{ gap: 6 }}>
          {/* 跟随全局默认 */}
          <View
            role="button"
            onPress={() => props.onSetModel(null)}
            accessibilityLabel="跟随全局默认模型"
            style={rowStyle(current() === null)}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                跟随全局默认
              </Text>
              <If when={defaultLabel() !== ""}>
                <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
                  {defaultLabel()}
                </Text>
              </If>
            </View>
            <CheckMark picked={current() === null} />
          </View>

          {/* 已导入的模型 */}
          <Each of={profiles()} key={(p) => p.id}>
            {(p) => (
              <View
                role="button"
                onPress={() => props.onSetModel(p().id)}
                accessibilityLabel={`模型 ${labelOf(p())}`}
                style={rowStyle(current() === p().id)}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                    {labelOf(p())}
                  </Text>
                </View>
                <CheckMark picked={current() === p().id} />
              </View>
            )}
          </Each>

          {/* 本机检测到的可导入配置：导入后即指派给这个助理（不动全局默认） */}
          <If when={candidates().length > 0}>
            <View style={{ gap: 6, paddingTop: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
                本机检测到的其他模型
              </Text>
              <Each of={candidates()} key={(c) => c.id}>
                {(c) => {
                  const src = importSource(c().source)
                  const busy = () => importState().busy && pendingImport() === c().id
                  return (
                    <View
                      role="button"
                      onPress={() => pickImport(c().id)}
                      accessibilityLabel={`导入 ${c().source} 的模型`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        borderRadius: 10,
                        backgroundColor: "#FFFFFF",
                        borderWidth: 1,
                        borderColor: "rgba(0,0,0,0.06)",
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        cursor: "pointer",
                        opacity: importState().busy && pendingImport() !== c().id ? 0.55 : 1,
                      }}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          backgroundColor: src.color,
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#fff", letterSpacing: -0.2 }}>
                          {src.mono}
                        </Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                          {c().model || c().source || "默认模型"}
                        </Text>
                      </View>
                      <If when={busy()}>
                        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>导入中…</Text>
                      </If>
                    </View>
                  )
                }}
              </Each>
            </View>
          </If>

          {/* 导入失败原因（行内展示，不打断） */}
          <If when={!!importState().error}>
            <Text style={{ fontSize: 11.5, color: "#D14343" }}>{importState().error ?? ""}</Text>
          </If>

          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
            切换对这里之后的对话生效，进行中的任务不受影响
          </Text>
        </View>
      </If>
    </View>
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

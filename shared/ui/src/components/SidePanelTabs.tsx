// SidePanelTabs.tsx —— 右侧工作面板的两页：本机 / 资源。

import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  applyModelImport,
  bridgeCommand,
  browserSessions,
  liveDeliverables,
  liveDevServers,
  liveTasks,
  modelImportState,
  modelImports,
  modelProfiles,
  requestModelImportScan,
  requestModelProfiles,
  requestTaskDetail,
  settingsCall,
  startTeaching,
  stopTeaching,
  teachResult,
  taskDetail,
  taskDetailLoading,
  type BrowserSessionView,
  type LiveTask,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import { Text, View, computed, effect, signal } from "nsh"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { StyledButton } from "../../../components/src/kit/kit"
import { Select, selectFlat } from "../../../components/src/kit/kit-forms"
import { AgentScreen } from "../../../components/src/kit/kit-agent-screen"
import { Card as KitCard, Chip } from "../../../components/src/kit/kit-display"
import type { Bot } from "../data"
import TaskList from "./TaskList"
import TaskDetailPage from "./TaskDetailPage"
import ToolRun from "./ToolRun"
import { importSource } from "./onboarding/badge-card"

/** 右侧面板底色。`ScrollShadow` 的渐隐层只吃单色，面板与工作区同源。 */
export const PANEL = "#FAFAF9"

/** 进行中的任务态（与会话页灵动岛同一份口径）。 */
const ACTIVE_TASK_STATES = ["queued", "running", "waiting_approval"]

/** 画中画要展示的会话：browser + desktop 两个观察面合成一个列表，CLI 侧已按
 *  最近活跃降序——直接取第一条（谁在动显示谁）。 */
export function preferredBrowserSession(): BrowserSessionView | null {
  return browserSessions()[0] ?? null
}

/** 本机页：当前助理的模型 + 任务区（当前任务 / 执行记录，2026-11-10 从灵动岛迁入）。 */
export function ComputerTab(props: {
  bot?: () => Bot | undefined
  onSetBotModel?: (botId: string, model: string | null) => void
}) {
  const bot = () => props.bot?.()
  /** 点任务行在本列推入的任务详情（null = 关闭）。 */
  const detailTarget = signal<LiveTask | null>(null)
  // 屏幕卡吃 CLI 观察面的实时帧：有活跃会话就是真画面，没有回落 FauxWindow
  // 假窗（kit 组件自己的空态）。每帧新文件名 → `<Image>` 换名即换图。
  const liveFrame = () => preferredBrowserSession()?.frame_path
  return (
    <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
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
            <AgentScreen
              agentName={() => bot()!.name}
              testID="panel-agent-screen"
              src={liveFrame()}
              onStartRecording={() => startTeaching()}
              onStopRecording={() => stopTeaching()}
            />
          </View>
          <TeachDraft />
          <ModelSection
            bot={() => bot()!}
            onSetModel={(model) => {
              const b = bot()
              if (b) props.onSetBotModel?.(b.id, model)
            }}
          />
          <BotTaskSection
            bot={() => bot()!}
            onOpenTask={(t) => detailTarget.set(t)}
          />
        </ScrollShadow>
      </If>
      {/* 任务详情页：铺满本列的一层页面（返回回到模型 / 任务区） */}
      <TaskDetailPage target={() => detailTarget()} onClose={() => detailTarget.set(null)} />
    </View>
  )
}

/** 录制回包：展示技能草稿，用户确认后才经 skills.save 落盘。 */
function TeachDraft() {
  const saving = signal(false)
  const saved = signal(false)
  const r = () => teachResult()
  const draft = () => (r()?.ok ? r()?.draft ?? "" : "")
  effect(() => {
    if (r()) saved.set(false)
  })
  const save = async () => {
    if (saving() || !draft()) return
    saving.set(true)
    const res = await settingsCall("skills.save", {
      name: `演示任务（${r()?.steps ?? 0} 步）`,
      instructions: draft(),
      enabled: true,
    })
    saving.set(false)
    if (res.ok) {
      saved.set(true)
      teachResult.set(null)
    }
  }
  return (
    <If when={!!r() || saved()}>
      <KitCard style={{ width: "100%", gap: 8, padding: 14, borderRadius: 12 }}>
        <Text style={{ fontSize: 13, lineHeight: 18, color: "#111" }}>
          {saved()
            ? "已保存为技能"
            : r()?.ok
              ? draft()
                ? `录到 ${r()?.steps ?? 0} 步工具调用，可存成技能`
                : "这段时间没有可录制的执行步骤"
              : r()?.error ?? "录制失败"}
        </Text>
        <If when={!!draft() && !saved()}>
          <StyledButton
            label={saving() ? "保存中…" : "保存为技能"}
            variant={0}
            size="sm"
            disabled={() => saving()}
            onPress={() => void save()}
          />
        </If>
      </KitCard>
    </If>
  )
}

/** 当前助理的模型区块：查看当前模型、指派模型、从本机已有配置导入
 *  （只对这个助理生效，不动全局默认）。选择用画廊 Kit `Select`
 *  （2026-11-10 人工指示：不再用自绘展开列表）。 */
function ModelSection(props: {
  bot: () => Bot
  onSetModel: (model: string | null) => void
}) {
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
  const DEFAULT_ID = "__default__"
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
  // Select 单选按已选中项也会回调（toggle-off 语义）：保持原选择，不动作。
  const onToggle = (id: string) => {
    if (id === (current() ?? DEFAULT_ID)) return
    props.onSetModel(id === DEFAULT_ID ? null : id)
  }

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
      <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>模型</Text>
      {/* 跟随全局默认也作为一个选项（带默认档名）；未指派时它就是选中项。 */}
      <Select
        stretch
        panelWidth={344}
        sections={selectFlat([
          {
            id: DEFAULT_ID,
            label:
              defaultLabel() !== "" ? `跟随全局默认 · ${defaultLabel()}` : "跟随全局默认",
          },
          ...profiles().map((p) => ({ id: p.id, label: labelOf(p) })),
        ])}
        selected={() => new Set([current() ?? DEFAULT_ID])}
        onToggle={onToggle}
      />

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
  )
}

/** 当前助理的任务区：「当前任务」行 + 「执行记录」。
 *  2026-11-10 从会话页灵动岛整体迁入（人工指示）；归属过滤与取数逻辑原样搬来。
 *  点任务行经 `onOpenTask` 在本列推入 `TaskDetailPage`。 */
function BotTaskSection(props: {
  bot: () => Bot
  onOpenTask: (t: LiveTask) => void
}) {
  /** 该助理名下的 CLI 任务（按标题 `bot:<id>:` 前缀归属），最近更新的在前。 */
  const botTasks = () => {
    const bid = props.bot().id
    return liveTasks()
      .filter((t) => parseCliTaskTitle(t.title).botId === bid)
      .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))
  }
  const activeTask = () => botTasks().find((t) => ACTIVE_TASK_STATES.includes(t.state)) ?? null
  /** 「当前任务」的行：活跃任务优先；空闲时留最近一条，好让终态徽标可见。 */
  const shownTasks = () => {
    const a = activeTask()
    return a ? [a] : botTasks().slice(0, 1)
  }
  /** 执行记录的来源任务：正在跑的任务优先，否则最近一次任务。 */
  const traceTask = () => activeTask() ?? botTasks()[0] ?? null
  /** 只认当前记录任务的详情，避免与任务详情页的 `taskDetail` 串台。 */
  const traceEvents = computed(() => {
    const d = taskDetail()
    const t = traceTask()
    return d && t && d.task && d.task.id === t.id ? d.events : []
  })
  const traceLoading = () => taskDetailLoading() && traceEvents().length === 0
  let traceRequestedId = ""
  effect(() => {
    const t = traceTask()
    if (!t) return
    // 页面挂着时：换任务 / 任务仍在推进就刷新；同任务的终态只拉一次。
    if (t.id !== traceRequestedId || ACTIVE_TASK_STATES.includes(t.state)) {
      traceRequestedId = t.id
      requestTaskDetail(t.id)
    }
  })
  // 任务详情页与执行记录打开的是同一个任务（行只来自 shownTasks），共用
  // `taskDetail` 信号不会串台；关详情后无需重拉。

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
      <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>任务</Text>
      <If
        when={shownTasks().length > 0}
        else={
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
            当前空闲，没有正在执行的任务。
          </Text>
        }
      >
        <TaskList
          tasks={shownTasks}
          title={(t) => parseCliTaskTitle(t.title).text || t.title}
          onOpen={props.onOpenTask}
        />
      </If>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>执行记录</Text>
          <If when={!!traceTask()}>
            <Text style={{ numberOfLines: 1, flex: 1, fontSize: 11, color: "rgba(0,0,0,0.35)" }}>
              {parseCliTaskTitle(traceTask()!.title).text || traceTask()!.title}
            </Text>
          </If>
        </View>
        <If
          when={!!traceTask()}
          else={
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>
              还没有任务记录。
            </Text>
          }
        >
          <ToolRun events={traceEvents} loading={traceLoading} />
        </If>
      </View>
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

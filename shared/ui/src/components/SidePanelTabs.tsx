// SidePanelTabs.tsx —— 右侧工作面板的页面：工作台 / 任务 / 记忆 / 应用 / 通讯。
//
// 工作台把原「本机 / 资源」两页合成一条滚动流（2026-11-12 人工指示：不再要
// 标签页）。底部的图标（工作台 + 任务 / 记忆 / 应用 / 通讯）是栈式入口：
// 点进去在面板列里换页，返回头回到工作台。

import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  bridgeCommand,
  bridgeOnline,
  browserSessions,
  connectorError,
  connectorPending,
  connectConnectorViaBrowser,
  liveDeliverables,
  liveDevServers,
  liveTasks,
  settingsCall,
  startTeaching,
  stopTeaching,
  teachResult,
  type BrowserSessionView,
  type LiveTask,
  type ScheduledTaskView,
  type TaskResumeResult,
} from "../bridge"
import { parseCliTaskTitle } from "./Tasks"
import { Image, Text, View, computed, createMotion, effect, keymap, platform, reduceMotion, signal, type JSX } from "nsh"
import { Input as NshInput } from "nsh/base"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { StyledButton, T, TShadow } from "../../../components/src/kit/kit"
import { TEase, TDuration, createExitPresence, pageSlideSpec } from "../../../components/src/kit/motion"
import { createPopup } from "../../../uisdk/src"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { QrArrivalCanvas } from "../../../components/src/kit/kit-qr-arrival"
import { Input as KitInput, Switch } from "../../../components/src/kit/kit-forms"
import { AgentScreen } from "../../../components/src/kit/kit-agent-screen"
import { Card as KitCard } from "../../../components/src/kit/kit-display"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import {
  APP_CATEGORIES,
  APP_CATEGORY,
  APP_SCOPES,
  APPS,
  panelApps,
  type AppCategory,
  type AppId,
  type Bot,
} from "../data"
import { t, type I18nKey } from "../i18n"
import { appIcon } from "../asset-registry"
import { AppTile } from "./Avatar"
import TaskList from "./TaskList"
import MemoryManager from "./MemoryManager"
import { FeaturedAppsGrid } from "./FeaturedApps"
import {
  CategoryTriggerButton,
  CategoryVeil,
  type CategoryOption,
} from "../../../components/src/kit/kit-category-picker"
import {
  IM_PROVIDERS,
  IM_PROVIDER_ORDER,
  imStatus,
  refreshImStatus,
  type ImProviderId,
  type ImStatus,
} from "../im-providers"

import { PANEL } from "./panel-theme"
export { PANEL }

/** 画中画要展示的会话：browser + desktop 两个观察面合成一个列表，CLI 侧已按
 *  最近活跃降序——直接取第一条（谁在动显示谁）。 */
export function preferredBrowserSession(): BrowserSessionView | null {
  return browserSessions()[0] ?? null
}

/* ------------------------------------------------------------------ 工作台 */

/** 工作台：当前助理的屏幕，下方接交付文件与开发预览。
 *  原「本机」「资源」两页的全部内容都在这里，共用一条滚动流。
 *  「当前任务」不在这里——2026-11-12 人工指示：会话页灵动岛已经显示当前任务，
 *  面板里再来一份是重复。 */
export function Overview(props: {
  bot?: () => Bot | undefined
}) {
  const bot = () => props.bot?.()
  // 屏幕卡吃 CLI 观察面的实时帧：有活跃会话就是真画面，没有回落 FauxWindow
  // 假窗（kit 组件自己的空态）。每帧新文件名 → `<Image>` 换名即换图。
  const liveFrame = () => preferredBrowserSession()?.frame_path
  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      scrollbar={false}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
    >
      <If
        when={!!bot()}
        else={
          <InlineEmpty
            icon="computer"
            title={t("tab.noBotTitle")}
            body={t("tab.noBotBody")}
          />
        }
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
      </If>
      <ResourcesSection />
    </ScrollShadow>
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
      name: t("tab.demoSkillName", { steps: r()?.steps ?? 0 }),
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
            ? t("tab.savedAsSkill")
            : r()?.ok
              ? draft()
                ? t("tab.recordedSteps", { steps: r()?.steps ?? 0 })
                : t("tab.noRecordedSteps")
              : r()?.error ?? t("tab.recordFailed")}
        </Text>
        <If when={!!draft() && !saved()}>
          <StyledButton
            label={() => (saving() ? t("common.saving") : t("tab.saveAsSkill"))}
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


/* ------------------------------------------------------------------ 任务 */

const SCHEDULE_PRESETS: readonly { labelKey: I18nKey; cron: string }[] = [
  { labelKey: "tab.cronEvery30m", cron: "*/30 * * * *" },
  { labelKey: "tab.cronHourly", cron: "0 * * * *" },
  { labelKey: "tab.cronDaily9", cron: "0 9 * * *" },
  { labelKey: "tab.cronWorkday9", cron: "0 9 * * 1-5" },
  { labelKey: "tab.cronMon9", cron: "0 9 * * 1" },
]

const CRON_WEEKDAY_KEYS: Record<string, I18nKey> = {
  "0": "date.weekday.6",
  "1": "date.weekday.0",
  "2": "date.weekday.1",
  "3": "date.weekday.2",
  "4": "date.weekday.3",
  "5": "date.weekday.4",
  "6": "date.weekday.5",
  "7": "date.weekday.6",
}

function padTwo(n: string): string {
  return n.length === 1 ? `0${n}` : n
}

function describeCron(expr: string): string {
  const trimmed = expr.trim()
  const preset = SCHEDULE_PRESETS.find((item) => item.cron === trimmed)
  if (preset) return t(preset.labelKey)
  const parts = trimmed.split(/\s+/)
  if (parts.length !== 5) return t("tab.cronCustom")
  const [min, hour, dom, mon, dow] = parts
  if (/^\*\/\d+$/.test(min) && hour === "*" && dom === "*" && mon === "*" && dow === "*") {
    return t("tab.cronEveryNMin", { min: min.slice(2) })
  }
  if (/^\d+$/.test(min) && hour === "*" && dom === "*" && mon === "*" && dow === "*") {
    return min === "0" ? t("tab.cronHourly") : t("tab.cronHourlyAt", { min })
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === "*" && mon === "*") {
    const hm = `${padTwo(hour)}:${padTwo(min)}`
    if (dow === "*") return t("tab.cronDailyAt", { hm })
    if (dow === "1-5") return t("tab.cronWorkdayAt", { hm })
    if (dow === "0,6" || dow === "6,0") return t("tab.cronWeekendAt", { hm })
    const wk = CRON_WEEKDAY_KEYS[dow]
    if (wk) return t("tab.cronWeeklyAt", { day: t(wk), hm })
  }
  return t("tab.cronCustom")
}

/** 任务页展示用的名称：剥离内部 `bot:<id>:` / `[steer]:` 前缀，不拼接任务 ID。 */
function taskDisplayTitle(task: LiveTask): string {
  return parseCliTaskTitle(task.title).text.trim() || t("tab.unnamedTask")
}

/** 任务子页切换容器：与顶部 Tabs 胶囊同向播 ±8pt 平移淡入。 */
function TasksTabPane(props: {
  id: "normal" | "scheduled"
  activeTab: () => "normal" | "scheduled"
  dir: () => 1 | -1
  children: JSX.Element
}) {
  const enter = createMotion({ enter: pageSlideSpec(props.dir()) })
  let first = true
  effect(() => {
    const active = props.activeTab() === props.id
    if (!active) return
    if (first) {
      first = false
      return
    }
    if (reduceMotion()) return
    void enter.play(pageSlideSpec(props.dir()))
  })
  const active = () => props.activeTab() === props.id
  return (
    <View
      style={[
        { flex: 1, minHeight: 0 },
        enter.style,
        { display: active() ? "flex" : "none" },
      ]}
    >
      {props.children}
    </View>
  )
}

/** 顶部 Tabs 在「普通任务」与「定时任务」间切换：定时任务页支持新建、启停与编辑；
 *  普通任务页是 Run 收件箱（只读 task.inbox v3）+ 旧 task/list（仅展示清理后的任务名称）。 */
export function TasksPage(props: {
  bot?: () => Bot | undefined
  onOpen: (t: LiveTask) => void
  onContinue: (t: LiveTask) => void
  onResume: (id: string) => void
  resumeResult: () => TaskResumeResult | null
}) {
  const activeTab = signal<"normal" | "scheduled">("normal")
  const tabDir = signal<1 | -1>(1)
  const schedules = signal<ScheduledTaskView[]>([])
  const schedulesLoading = signal(false)
  const scheduleError = signal("")
  const editingSchedule = signal<ScheduledTaskView | "new" | null>(null)
  const draftTitle = signal("")
  const draftPrompt = signal("")
  const draftCron = signal("0 9 * * *")
  const draftEnabled = signal(true)
  const savingSchedule = signal(false)
  const deletingSchedule = signal(false)
  const modalError = signal("")

  const loadSchedules = async () => {
    if (!bridgeOnline()) return
    schedulesLoading.set(true)
    const res = await settingsCall("schedules.list")
    schedulesLoading.set(false)
    const list = (res.data as { schedules?: ScheduledTaskView[] } | undefined)?.schedules
    if (res.ok && Array.isArray(list)) {
      schedules.set(list)
      scheduleError.set("")
    } else if (!res.ok) {
      scheduleError.set(res.error || t("tab.schedLoadFailed"))
    }
  }

  effect(() => {
    if (bridgeOnline()) {
      void loadSchedules()
    } else {
      schedules.set([])
      schedulesLoading.set(false)
      scheduleError.set("")
    }
  })

  const openNewSchedule = () => {
    modalError.set("")
    draftTitle.set("")
    draftPrompt.set("")
    draftCron.set("0 9 * * *")
    draftEnabled.set(true)
    editingSchedule.set("new")
  }

  const openEditSchedule = (item: ScheduledTaskView) => {
    modalError.set("")
    draftTitle.set(item.title)
    draftPrompt.set(item.prompt)
    draftCron.set(item.cron_expr)
    draftEnabled.set(item.enabled)
    editingSchedule.set(item)
  }

  const saveSchedule = async () => {
    if (savingSchedule() || deletingSchedule()) return
    const target = editingSchedule()
    if (!target) return
    const title = draftTitle().trim()
    const prompt = draftPrompt().trim()
    const cron = draftCron().trim()
    if (!title) {
      modalError.set(t("tab.schedNameRequired"))
      return
    }
    if (!prompt) {
      modalError.set(t("tab.schedPromptRequired"))
      return
    }
    if (!cron) {
      modalError.set(t("tab.schedCronRequired"))
      return
    }
    savingSchedule.set(true)
    modalError.set("")
    const existing = target === "new" ? null : target
    const res = await settingsCall("schedules.save", {
      ...(existing ? { id: existing.id } : {}),
      title,
      prompt,
      bot_id: existing ? existing.bot_id : (props.bot?.()?.id ?? null),
      cron_expr: cron,
      enabled: draftEnabled(),
    })
    savingSchedule.set(false)
    const saved = (res.data as { schedule?: ScheduledTaskView } | undefined)?.schedule
    if (res.ok && saved) {
      schedules.update((list) => {
        const idx = list.findIndex((x) => x.id === saved.id)
        if (idx >= 0) {
          const next = [...list]
          next[idx] = saved
          return next
        }
        return [saved, ...list]
      })
      scheduleError.set("")
      editingSchedule.set(null)
    } else {
      modalError.set(res.error || t("tab.schedSaveFailed"))
    }
  }

  const toggleSchedule = async (item: ScheduledTaskView, nextEnabled: boolean) => {
    const prev = item.enabled
    schedules.update((list) =>
      list.map((x) => (x.id === item.id ? { ...x, enabled: nextEnabled } : x)),
    )
    const res = await settingsCall("schedules.toggle", {
      id: item.id,
      enabled: nextEnabled,
    })
    const updated = (res.data as { schedule?: ScheduledTaskView } | undefined)?.schedule
    if (res.ok && updated) {
      schedules.update((list) => list.map((x) => (x.id === updated.id ? updated : x)))
      scheduleError.set("")
    } else {
      schedules.update((list) =>
        list.map((x) => (x.id === item.id ? { ...x, enabled: prev } : x)),
      )
      scheduleError.set(res.error || t("tab.schedToggleFailed"))
    }
  }

  const deleteSchedule = async () => {
    const target = editingSchedule()
    if (!target || target === "new" || savingSchedule() || deletingSchedule()) return
    deletingSchedule.set(true)
    modalError.set("")
    const res = await settingsCall("schedules.delete", {
      id: target.id,
    })
    deletingSchedule.set(false)
    if (res.ok) {
      schedules.update((list) => list.filter((x) => x.id !== target.id))
      scheduleError.set("")
      editingSchedule.set(null)
    } else {
      modalError.set(res.error || t("tab.schedDeleteFailed"))
    }
  }

  const tasks = computed(() =>
    [...liveTasks()].sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))
  )
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 10 }}>
        <Tabs
          size="sm"
          width="100%"
          label={t("tab.taskTypeLabel")}
          tabs={[t("tab.normalTasks"), t("tab.scheduledTasks")]}
          active={() => (activeTab() === "normal" ? 0 : 1)}
          onChange={(index) => {
            const next = index === 0 ? "normal" : "scheduled"
            if (next === activeTab()) return
            tabDir.set(next === "scheduled" ? 1 : -1)
            activeTab.set(next)
          }}
        />
      </View>
      <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
      <TasksTabPane id="normal" activeTab={activeTab} dir={tabDir}>
        <If
          when={tasks().length > 0}
          else={
            <EmptyBlock
              icon="list-checks"
              title={t("tab.noTasksTitle")}
              body={
                bridgeOnline()
                  ? t("tab.noTasksBodyReady")
                  : t("tab.noTasksBodyOffline")
              }
            />
          }
        >
          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={PANEL}
            scrollbar={false}
            contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.45)", paddingTop: 2 }}>
              {t("tab.allTasksCount", { count: tasks().length })}
            </Text>
            <TaskList
              tasks={tasks}
              title={taskDisplayTitle}
              onOpen={props.onOpen}
            />
          </ScrollShadow>
        </If>
      </TasksTabPane>
      <TasksTabPane id="scheduled" activeTab={activeTab} dir={tabDir}>
          <If
            when={bridgeOnline() || schedules().length > 0}
            else={
              <EmptyBlock
                icon="clock"
                title={t("tab.noSchedTitle")}
                body={t("tab.noSchedBodyOffline")}
              />
            }
          >
          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={PANEL}
            scrollbar={false}
            contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 2 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
                {t("tab.schedCount", { count: schedules().length })}
              </Text>
              <If when={bridgeOnline()}>
                <StyledButton label={() => t("common.create")} icon="plus" variant={2} size="sm" onPress={openNewSchedule} />
              </If>
            </View>
            <If when={scheduleError() !== ""}>
              <Text style={{ fontSize: 12, color: T.danger }}>
                {scheduleError()}
              </Text>
            </If>
            <If when={schedules().length === 0}>
              <Text style={{ paddingVertical: 6, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
                {schedulesLoading() ? t("tab.schedLoading") : t("tab.schedEmptyHint")}
              </Text>
            </If>
            <Each of={schedules()} key={(s) => s.id}>
              {(s) => (
                <KitCard
                  style={{
                    width: "100%",
                    gap: 6,
                    padding: 12,
                    borderRadius: 12,
                    opacity: s().enabled ? 1 : 0.72,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View
                      onPress={() => openEditSchedule(s())}
                      role="button"
                      accessibilityLabel={`${s().title} · ${describeCron(s().cron_expr)}`}
                      style={{ flex: 1, minWidth: 0, gap: 2 }}
                    >
                      <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "500", color: "#111" }}>
                        {s().title}
                      </Text>
                      <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.48)" }}>
                        {describeCron(s().cron_expr)} · {s().cron_expr}
                      </Text>
                    </View>
                    <Switch
                      size="sm"
                      checked={() => s().enabled}
                      onChange={(next) => void toggleSchedule(s(), next)}
                    />
                    <StyledButton
                      label={() => t("common.edit")}
                      variant={4}
                      size="sm"
                      onPress={() => openEditSchedule(s())}
                    />
                  </View>
                  <Text style={{ numberOfLines: 1, fontSize: 12, color: "rgba(0,0,0,0.55)" }}>
                    {s().prompt}
                  </Text>
                </KitCard>
              )}
            </Each>
            </ScrollShadow>
          </If>
      </TasksTabPane>
      </View>
      <Modal
        open={() => editingSchedule() !== null}
        onClose={() => {
          if (!savingSchedule() && !deletingSchedule()) editingSchedule.set(null)
        }}
        width={420}
        padding={20}
      >
        <If when={editingSchedule() !== null}>
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <Text style={{ fontSize: 16, fontWeight: "600", color: T.foreground }}>
                {editingSchedule() === "new" ? t("tab.schedNewTitle") : t("tab.schedEditTitle")}
              </Text>
              <CloseButton
                label={t("common.close")}
                onPress={() => {
                  if (!savingSchedule() && !deletingSchedule()) editingSchedule.set(null)
                }}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{t("tab.schedNameLabel")}</Text>
              <KitInput
                value={() => draftTitle()}
                onChange={(v) => draftTitle.set(v)}
                placeholder={t("tab.schedNamePlaceholder")}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{t("tab.schedPromptLabel")}</Text>
              <KitInput
                value={() => draftPrompt()}
                onChange={(v) => draftPrompt.set(v)}
                placeholder={t("tab.schedPromptPlaceholder")}
                multiline
              />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>{t("tab.schedFreqLabel")}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {SCHEDULE_PRESETS.map((preset) => (
                  <StyledButton
                    label={() => t(preset.labelKey)}
                    variant={2}
                    size="sm"
                    onPress={() => draftCron.set(preset.cron)}
                  />
                ))}
              </View>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "500", color: T.foreground }}>
                {t("tab.schedCronLabel")}
              </Text>
              <KitInput
                value={() => draftCron()}
                onChange={(v) => draftCron.set(v)}
                placeholder="0 9 * * *"
              />
              <Text style={{ fontSize: 11.5, color: T.muted }}>
                {t("tab.schedDescPrefix", { desc: describeCron(draftCron()) })}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 2 }}>
              <Text style={{ fontSize: 13, color: T.foreground }}>{t("tab.schedEnable")}</Text>
              <Switch
                size="sm"
                checked={() => draftEnabled()}
                onChange={(next) => draftEnabled.set(next)}
              />
            </View>
            <If when={modalError() !== ""}>
              <Text style={{ fontSize: 12, color: T.danger }}>{modalError()}</Text>
            </If>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
              <View>
                <If when={editingSchedule() !== "new" && editingSchedule() !== null}>
                  <StyledButton
                    label={() => (deletingSchedule() ? t("tab.deleting") : t("common.delete"))}
                    variant={6}
                    size="sm"
                    disabled={() => savingSchedule() || deletingSchedule()}
                    onPress={() => void deleteSchedule()}
                  />
                </If>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <StyledButton
                  label={() => t("common.cancel")}
                  variant={3}
                  size="sm"
                  disabled={() => savingSchedule() || deletingSchedule()}
                  onPress={() => editingSchedule.set(null)}
                />
                <StyledButton
                  label={() => (savingSchedule() ? t("common.saving") : t("common.save"))}
                  variant={0}
                  size="sm"
                  disabled={() => savingSchedule() || deletingSchedule()}
                  onPress={() => void saveSchedule()}
                />
              </View>
            </View>
          </View>
        </If>
      </Modal>
    </View>
  )
}

/* ------------------------------------------------------------------ 记忆 */

/** 长期记忆按当前助理管理；历史共享记录由后端明确标记。 */
export function MemoryPage(props: { bot?: () => Bot | undefined }) {
  return <MemoryManager bot={props.bot} edge={PANEL} />
}

/* ------------------------------------------------------------------ 应用 */

/** 应用与 MCP 目录：展示本机连接器及常用国内/全球 MCP 与技能，支持搜索与分类筛选。 */
export function AppsPage(props: {
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
}) {
  const remote = (a: AppId) => a === "gmail" || a === "outlook"
  const pending = (a: AppId) => connectorPending() === a
  const query = signal("")
  const searchOpen = signal(false)
  const searchPresence = createExitPresence(() => searchOpen(), { duration: 150 })
  const searchMotion = createMotion({
    enter: {
      keyframes: { opacity: [0, 1], translateX: [10, 0] },
      duration: TDuration.fast,
      easing: TEase.smoothOut,
    },
  })
  let searchWasExiting = false
  effect(() => {
    if (searchPresence.exiting()) {
      searchWasExiting = true
      void searchMotion.play({
        keyframes: { opacity: [1, 0], translateX: [0, 10] },
        duration: TDuration.quick,
        easing: TEase.smoothOut,
      })
    } else if (searchWasExiting) {
      searchWasExiting = false
      void searchMotion.play({
        keyframes: { opacity: [0, 1], translateX: [10, 0] },
        duration: TDuration.fast,
        easing: TEase.smoothOut,
      })
    }
  })
  const category = signal<AppCategory | "all">("all")
  /** 分类浮层开合归 uisdk 的 popup 行为。 */
  const categoryPopup = createPopup()
  const categoryPresence = createExitPresence(() => categoryPopup.open())
  effect(() => {
    if (categoryPopup.open()) {
      return keymap.bind("escape", () => categoryPopup.setOpen(false), { when: "always" })
    }
    if (searchOpen()) {
      return keymap.bind(
        "escape",
        () => {
          query.set("")
          searchOpen.set(false)
        },
        { when: "always" },
      )
    }
  })
  const allApps = () => panelApps(platform.os)
  const filtered = computed(() => {
    const q = query().trim().toLowerCase()
    const cat = category()
    return allApps().filter((id) => {
      if (cat !== "all" && APP_CATEGORY[id] !== cat) return false
      if (!q) return true
      return (
        APPS[id].name.toLowerCase().includes(q) ||
        APP_SCOPES[id].toLowerCase().includes(q) ||
        id.toLowerCase().includes(q)
      )
    })
  })
  const chips = (): readonly CategoryOption<AppCategory | "all">[] => [
    { id: "all", label: t("common.all"), glyph: "all", color: "#2563EB" },
    ...APP_CATEGORIES.map((c): CategoryOption<AppCategory | "all"> => ({
      id: c.id,
      label: t(`appCat.${c.id}` as I18nKey),
      glyph: c.id,
    })),
  ]
  type AppsListRow = "__featured__" | AppId
  const listRows = computed<AppsListRow[]>(() => {
    const rows = filtered()
    if (query().trim() !== "" || rows.length === 0) return rows
    return ["__featured__", ...rows]
  })
  /** 连接统一先过确认弹窗；确认后才走浏览器授权或本机连接。 */
  const connectTarget = signal<AppId | null>(null)
  const confirmConnect = () => {
    const app = connectTarget()
    if (!app || pending(app) || props.connections()[app]) return
    if (remote(app)) connectConnectorViaBrowser(app)
    else props.setConnection(app, true)
  }
  return (
    <View style={{ flex: 1, minHeight: 0, position: "relative" }}>
      {/* 分类 / 搜索栏固定在滚动区上方，列表滚动时不动：左分类、右搜索；点击搜索后展开覆盖分类，关闭即恢复。 */}
      <View style={{ flexShrink: 0, paddingHorizontal: 16, paddingBottom: 8 }}>
        <View
          style={{
            position: "relative",
            height: 32,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexShrink: 0, opacity: searchOpen() ? 0 : 1, pointerEvents: searchOpen() ? "none" : "auto" }}>
            <CategoryTriggerButton
              options={chips()}
              value={category}
              open={categoryPopup.open}
              onPress={categoryPopup.toggle}
            />
          </View>
          <If when={!searchPresence.mounted()}>
            <View style={{ flexShrink: 0 }}>
              <StyledButton
                label={() => t("common.search")}
                icon="search"
                iconOnly
                variant={2}
                size="sm"
                onPress={() => {
                  categoryPopup.setOpen(false)
                  searchOpen.set(true)
                }}
              />
            </View>
          </If>
          <If when={searchPresence.mounted()}>
            <View
              style={[
                {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  bottom: 0,
                  zIndex: 2,
                  borderRadius: 999,
                  flexDirection: "row",
                  alignItems: "center",
                  paddingLeft: 10,
                  paddingRight: 4,
                  gap: 6,
                  backgroundColor: T.surface,
                  boxShadow: TShadow.field,
                },
                searchMotion.style,
              ]}
            >
              <Icons name="search" size={14} color={T.muted} />
              <NshInput
                autoFocus
                value={query()}
                onChange={({ value }: { value: string }) => query.set(value)}
                placeholder={t("tab.appsSearchPlaceholder")}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 30,
                  fontSize: 13,
                  color: T.foreground,
                  backgroundColor: "transparent",
                }}
              />
              <CloseButton
                label={t("tab.collapseSearch")}
                onPress={() => {
                  query.set("")
                  searchOpen.set(false)
                }}
              />
            </View>
          </If>
        </View>
      </View>
      <ScrollShadow
        edge={PANEL}
        edgeTop={PANEL}
        edgeBottom={PANEL}
        scrollbar={false}
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 26, gap: 8 }}
      >
      <If when={!!connectorError()}>
        <View style={{ paddingBottom: 8 }}>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderRadius: 12,
              backgroundColor: "#FDF2E3",
              paddingHorizontal: 10,
              paddingVertical: 8,
            }}
          >
            <Icons name="triangle-alert" size={13} color="#B45309" />
            <Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: "#92400E" }}>
              {connectorError()}
            </Text>
          </View>
        </View>
      </If>
      <If when={filtered().length === 0}>
        <InlineEmpty
          icon="search"
          title={t("tab.appsEmptyTitle")}
          body={t("tab.appsEmptyBody")}
        />
      </If>
      <Each of={listRows()} key={(r) => r}>
        {(row) => (
          <If
            when={row() !== "__featured__" ? (row() as AppId) : null}
            else={
              <FeaturedAppsGrid
                category={category}
                connections={props.connections}
                pending={pending}
                onConnect={(id) => connectTarget.set(id)}
              />
            }
          >
            {(a) => {
              const on = () => !!props.connections()[a()]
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
                  <AppTile app={a()} size={30} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                      {APPS[a()].name}
                    </Text>
                    <Text
                      style={{
                        numberOfLines: 2,
                        fontSize: 11.5,
                        lineHeight: 16,
                        color: "rgba(0,0,0,0.45)",
                      }}
                    >
                      {on() ? t("tab.appConnectedSub", { scope: APP_SCOPES[a()] }) : APP_SCOPES[a()]}
                    </Text>
                  </View>
                  <If
                    when={on()}
                    else={
                      <StyledButton
                        label={() => (pending(a()) ? t("tab.authorizing") : t("common.connect"))}
                        variant={0}
                        size="sm"
                        disabled={() => pending(a())}
                        onPress={() => connectTarget.set(a())}
                      />
                    }
                  >
                    <StyledButton
                      label={() => t("common.disconnect")}
                      variant={2}
                      size="sm"
                      disabled={() => pending(a())}
                      onPress={() => props.setConnection(a(), false)}
                    />
                  </If>
                </KitCard>
              )
            }}
          </If>
        )}
      </Each>
      </ScrollShadow>
      <If when={categoryPresence.mounted()}>
        <CategoryVeil
          options={chips()}
          value={category}
          exiting={categoryPresence.exiting}
          topOffset={40}
          onClose={() => categoryPopup.setOpen(false)}
          onChange={(next) => {
            category.set(next)
            categoryPopup.setOpen(false)
          }}
        />
      </If>
      <If when={connectTarget()}>
        {(id) => (
          <AlertDialog
            open={() => connectTarget() === id()}
            onOpenChange={(open) => {
              if (!open) connectTarget.set(null)
            }}
            heading={t("tab.connectAppHeading", { name: APPS[id()].name })}
            body={t("tab.connectAppBody", { scope: APP_SCOPES[id()] })}
            cancel={t("common.cancel")}
            confirm={t("common.connect")}
            confirmVariant={0}
            status="accent"
            icon="plug"
            onConfirm={confirmConnect}
          />
        )}
      </If>
    </View>
  )
}

/* ------------------------------------------------------------------ 通讯 */

/* ------------------------------------------------------------------ 通讯 */

/** 扫码会话快照（CLI `/v1/im/scan/poll` 的 `data`；phase 是 UI 状态机唯一依据）。 */
interface ImScanPhase {
  phase: "starting" | "qr_ready" | "need_verifycode" | "connected" | "failed"
  qr_url?: string
  expire_in_secs?: number
  message?: string
}


/** IM 平台真实品牌图标：优先用 appIcon(provider)，缺省回落品牌色块 + 单字。 */
function ImProviderIcon(props: { provider: () => ImProviderId; size?: number; radius?: number }) {
  const size = props.size ?? 30
  const radius = props.radius ?? Math.round(size * 0.28)
  return (
    <If
      when={!!appIcon(props.provider())}
      else={
        <View
          style={{
            width: size,
            height: size,
            borderRadius: radius,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: IM_PROVIDERS[props.provider()].brand,
          }}
        >
          <Text style={{ fontSize: Math.round(size * 0.43), fontWeight: "700", color: "#fff" }}>
            {IM_PROVIDERS[props.provider()].glyph}
          </Text>
        </View>
      }
    >
      <Image
        src={appIcon(props.provider())!}
        style={{ width: size, height: size, borderRadius: radius, flexShrink: 0 }}
      />
    </If>
  )
}

/** 通讯：多 provider 的真实连接器（飞书 / Lark / 钉钉 / 微信 / Telegram / Slack）。
 *  凭据只发一次给本机 CLI（进 Keychain）；列表 / 消息 / 发送都走 CLI，
 *  模块不直连任何 IM 平台、也拿不到 Secret。扫码与手填凭据均在弹窗中完成。 */
export function CommsPage(props: {
  /** 当前选中的助理：连接成功后自动绑定它（2026-11-15 人工指示）。 */
  bot?: () => Bot | undefined
}) {
  const status = signal<ImStatus | null>(null)
  const statusError = signal("")
  const loading = signal(false)
  const disconnecting = signal<ImProviderId | null>(null)
  const error = signal("")
  const appId = signal("")
  const appSecret = signal("")
  // 第二凭据（Slack 的 xapp- app-level token，Socket Mode 握手用）。
  const appSecret2 = signal("")
  let loadedOnce = false

  // 当前进行连接弹窗的 provider；各平台各自维护连接状态。
  const provider = signal<ImProviderId>("feishu")
  const meta = () => IM_PROVIDERS[provider()]

  // 扫码弹窗与手填凭据弹窗：统一以 Modal 承接连接流程，不把表单铺在列表下方。
  const scanOpen = signal(false)
  const scanPhase = signal<ImScanPhase | null>(null)
  // 每次发起 / 重新发起扫码递增，驱动 effect 严格先 start 再 poll，避免抢跑。
  const scanRun = signal(0)
  const manualOpen = signal(false)
  // 微信 need_verifycode：手机上显示的数字回填给 CLI 的登录任务。
  const verifyCode = signal("")
  const helpOpen = signal(false)
  const helpText = () =>
    `${meta().supportsScan ? meta().scanHint : meta().manualHint}\n连接成功后自动绑定当前助理，来信由它直接回复；换助理先断开再重连。`

  const openScan = () => {
    manualOpen.set(false)
    error.set("")
    scanPhase.set(null)
    verifyCode.set("")
    helpOpen.set(false)
    scanRun.update((n) => n + 1)
    scanOpen.set(true)
  }
  const closeScan = () => {
    scanOpen.set(false)
    scanPhase.set(null)
    verifyCode.set("")
    helpOpen.set(false)
    void settingsCall("im.scan.cancel", { provider: provider() })
  }
  const openManual = () => {
    if (scanOpen()) closeScan()
    error.set("")
    appId.set("")
    appSecret.set("")
    appSecret2.set("")
    helpOpen.set(false)
    manualOpen.set(true)
  }
  const closeManual = () => {
    manualOpen.set(false)
    error.set("")
    appSecret.set("")
    appSecret2.set("")
    helpOpen.set(false)
  }
  const regenerateScan = () => {
    scanPhase.set(null)
    verifyCode.set("")
    scanRun.update((n) => n + 1)
  }
  const submitVerify = () => {
    const code = verifyCode().trim()
    if (!code) return
    void settingsCall("im.scan.verify", { provider: provider(), code })
  }

  effect(() => {
    if (!scanOpen()) return
    void scanRun()
    const currentProvider = provider()
    let stopped = false
    let timer: ReturnType<typeof setInterval> | null = null
    const clearTimer = () => {
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    }
    const pollOnce = () => {
      void settingsCall("im.scan.poll", { provider: currentProvider }).then((r) => {
        if (stopped || !scanOpen() || !r.ok) return
        const next = r.data as ImScanPhase
        scanPhase.set(next)
        if (next.phase === "connected") {
          clearTimer()
          // 凭据已在 CLI 落库：绑定到当前助理（未选中助理就先只连接），
          // 再按 connected 口径重刷状态与会话列表。
          scanOpen.set(false)
          scanPhase.set(null)
          const botId = props.bot?.()?.id
          if (botId) {
            void settingsCall("im.bind", { provider: currentProvider, bot_id: botId }).then(() =>
              void refreshImStatus(),
            )
          }
          refreshStatus()
        } else if (next.phase === "failed") {
          clearTimer()
        }
      })
    }
    void settingsCall("im.scan.start", { provider: currentProvider }).then((r) => {
      if (stopped || !scanOpen()) return
      if (!r.ok) {
        scanPhase.set({ phase: "failed", message: r.error || t("tab.commsScanFailed") })
        return
      }
      pollOnce()
      timer = setInterval(pollOnce, 2000)
    })
    return () => {
      stopped = true
      clearTimer()
    }
  })

  const selectProvider = (next: ImProviderId) => {
    if (provider() === next) return
    provider.set(next)
    error.set("")
    statusError.set("")
    manualOpen.set(false)
    helpOpen.set(false)
    appId.set("")
    appSecret.set("")
    appSecret2.set("")
  }

  const refreshStatus = () => {
    statusError.set("")
    void settingsCall("im.status").then((r) => {
      if (!r.ok) {
        statusError.set(r.error || t("tab.commsLoadFailed"))
        status.set({ provider: "feishu", connected: false, account: null })
        return
      }
      const next = r.data as ImStatus
      status.set(next)
      imStatus.set(next)
    })
  }

  effect(() => {
    if (!bridgeOnline()) {
      loadedOnce = false
      return
    }
    if (loadedOnce) return
    loadedOnce = true
    refreshStatus()
  })

  const connect = () => {
    const m = meta()
    // Telegram / Slack 的机器人身份由 CLI 自动解析（getMe / auth.test），表单
    // 只填 token；Slack 还要第二枚（xapp-）做 Socket Mode。
    if (!appSecret().trim() || (!m.idAuto && !appId().trim())) {
      error.set(m.idAuto ? `请填写${m.secretLabel}` : `请填写${m.idLabel}和${m.secretLabel}`)
      return
    }
    if (m.secret2Label && !appSecret2().trim()) {
      error.set(`请填写${m.secret2Label}`)
      return
    }
    const currentProvider = provider()
    loading.set(true)
    error.set("")
    void settingsCall("im.connect", {
      provider: currentProvider,
      app_id: m.idAuto ? "" : appId().trim(),
      app_secret: appSecret().trim(),
      ...(m.secret2Label ? { app_secret2: appSecret2().trim() } : {}),
      ...(currentProvider === "feishu"
        ? { domain: "feishu" }
        : currentProvider === "lark"
          ? { domain: "lark" }
          : {}),
    }).then((r) => {
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || `连接${meta().label}失败`)
        return
      }
      appId.set("")
      appSecret.set("")
      appSecret2.set("")
      manualOpen.set(false)
      const botId = props.bot?.()?.id
      if (botId) {
        void settingsCall("im.bind", { provider: currentProvider, bot_id: botId }).then(() =>
          void refreshImStatus(),
        )
      }
      refreshStatus()
    })
  }

  const disconnect = (target: ImProviderId) => {
    disconnecting.set(target)
    error.set("")
    void settingsCall("im.disconnect", { provider: target }).then((r) => {
      disconnecting.set(null)
      if (!r.ok) {
        error.set(r.error || `断开${IM_PROVIDERS[target].label}失败`)
        return
      }
      // 本地只清当前 provider 的连接态；其余 provider 不受影响。
      const next = status()
      if (next) {
        status.set({
          ...next,
          connected: target === "feishu" ? false : next.connected,
          account: target === "feishu" ? null : next.account,
          providers: next.providers?.map((p) =>
            p.provider === target ? { ...p, connected: false, account: null, bot_id: null } : p,
          ),
        })
      }
      // 解绑随断开一起发生（CLI 侧）；共享信号同步。
      void refreshImStatus()
    })
  }

  /** 平台卡片：与应用页同一套卡片语言，一条平台一张卡，使用真实品牌图标。
   *  未连接点「连接」一律打开弹窗（扫码型弹二维码，Telegram / Slack 弹凭据框）；
   *  已连接直接展示绑定助理操作与「断开」按钮。按钮高亮态走 If 双实例（C-28）。 */
  const ProviderCards = () => (
    <View style={{ width: "100%", gap: 8 }}>
      <Each of={IM_PROVIDER_ORDER} key={(p) => p}>
        {(p) => {
          const pm = () => IM_PROVIDERS[p()]
          const st = () =>
            status()?.providers?.find((x) => x.provider === p()) ?? {
              provider: p(),
              connected: false,
              account: null,
            }
          const connected = () => st().connected
          const join = () => {
            selectProvider(p())
            if (IM_PROVIDERS[p()].supportsScan) openScan()
            else openManual()
          }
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
              <ImProviderIcon provider={p} size={30} radius={8} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600" }}>
                  {pm().label}
                </Text>
              </View>
              <If when={connected()}>
                <StyledButton
                  label={() => t("common.disconnect")}
                  variant={2}
                  size="sm"
                  disabled={() => disconnecting() === p()}
                  onPress={() => disconnect(p())}
                />
              </If>
              <If when={!connected()}>
                <StyledButton label={() => t("common.connect")} variant={0} size="sm" onPress={join} />
              </If>
            </KitCard>
          )
        }}
      </Each>
    </View>
  )

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={!bridgeOnline()}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          {/* 桥离线：只如实列出可接入的真实范围（连接动作要经本机 pally，
              离线时给不可用的说明，不放假的「连接」按钮）。 */}
          <View
            style={{
              width: "100%",
              gap: 4,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: "rgba(0,0,0,0.06)",
              backgroundColor: "#fff",
              padding: 14,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#E6EEFD",
                }}
              >
                <Icons name="message-circle" size={16} color="#2457C5" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 13.5, fontWeight: "600" }}>{t("panel.comms")}</Text>
              </View>
            </View>
          </View>
          <Each of={IM_PROVIDER_ORDER} key={(p) => p}>
            {(p) => {
              const meta = () => IM_PROVIDERS[p()]
              return (
                <View
                  style={{
                    width: "100%",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: "rgba(0,0,0,0.06)",
                    backgroundColor: "#fff",
                    padding: 12,
                  }}
                >
                  <ImProviderIcon provider={p} size={28} radius={8} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ numberOfLines: 1, fontSize: 13, fontWeight: "600" }}>
                      {meta().label}
                    </Text>
                  </View>
                  <Text style={{ flexShrink: 0, fontSize: 11, color: "rgba(0,0,0,0.4)" }}>
                    {t("tab.commsDisconnected")}
                  </Text>
                </View>
              )
            }}
          </Each>
        </ScrollShadow>
      </If>

      <If when={bridgeOnline() && status() == null}>
        <EmptyBlock
          icon="message-circle"
          title={t("tab.commsLoadingTitle")}
          body={t("tab.commsLoadingBody")}
        />
      </If>

      <If when={bridgeOnline() && status() != null}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={PANEL}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 10 }}
        >
          <ProviderCards />
          <If when={statusError() !== "" || (!manualOpen() && error() !== "")}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDF2E3",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#92400E" }}>
                {statusError() || error()}
              </Text>
            </View>
          </If>
        </ScrollShadow>
      </If>

      {/* 扫码一键创建弹窗：协议轮询全在 CLI，UI 只画二维码与读快照。
          关闭钮在右上角（Kit CloseButton，与新建 bot / 设置卡同一枚）。 */}
      <Modal open={() => scanOpen()} onClose={closeScan} width={340} padding={20}>
        <View style={{ width: "100%", alignItems: "center", gap: 10 }}>
          <ImProviderIcon provider={provider} size={36} radius={10} />
          <Text style={{ fontSize: 14, fontWeight: "600" }}>{meta().scanTitle}</Text>
          <If when={helpOpen()}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: T.surfaceSecondary,
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: T.foreground }}>{helpText()}</Text>
            </View>
          </If>
          <If when={scanPhase()?.phase === "failed"}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDECEA",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#A12D24" }}>
                {scanPhase()?.message ?? ""}
              </Text>
            </View>
          </If>
          <If when={scanPhase()?.phase !== "failed" && scanPhase()?.phase !== "qr_ready"}>
            <Text style={{ paddingVertical: 18, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
              {t("tab.commsPrepQr")}
            </Text>
          </If>
          <If when={!!scanPhase()?.qr_url}>
            <QrArrivalCanvas
              value={() => scanPhase()?.qr_url ?? ""}
              open={() => scanOpen()}
              cell={4}
            />
          </If>
          <If when={scanPhase()?.phase === "need_verifycode"}>
            <View style={{ width: "100%", gap: 6 }}>
              <Text
                style={{
                  fontSize: 11.5,
                  lineHeight: 16,
                  color: "rgba(0,0,0,0.45)",
                  textAlign: "center",
                }}
              >
                {t("tab.commsWechatDigits")}
              </Text>
              <KitInput
                value={() => verifyCode()}
                onChange={(v) => verifyCode.set(v)}
                placeholder={t("tab.commsWechatPlaceholder")}
              />
              <StyledButton
                label={() => t("tab.commsSubmit")}
                variant={0}
                size="sm"
                stretch
                disabled={() => verifyCode().trim() === ""}
                onPress={submitVerify}
              />
            </View>
          </If>
          <If when={scanPhase()?.phase === "failed"}>
            <StyledButton label={() => t("tab.commsRestartScan")} variant={0} size="sm" onPress={regenerateScan} />
          </If>
          <If when={meta().manual}>
            <StyledButton
              label={() => t("tab.commsSwitchManual")}
              variant={4}
              size="sm"
              onPress={openManual}
            />
          </If>
        </View>
        <View style={{ position: "absolute", top: 12, left: 12, zIndex: 10 }}>
          <StyledButton
            label={() => t("tab.commsUsage")}
            icon="circle-question-mark"
            iconOnly
            variant={2}
            size="sm"
            onPress={() => helpOpen.set(!helpOpen())}
          />
        </View>
        <View style={{ position: "absolute", top: 12, right: 12, zIndex: 10 }}>
          <CloseButton label={t("common.close")} onPress={closeScan} />
        </View>
      </Modal>

      {/* 凭据连接弹窗：Telegram / Slack 及飞书 / Lark / 钉钉手动填写统一弹窗承接，
          不再在列表下方直接展开表单。 */}
      <Modal open={() => manualOpen()} onClose={closeManual} width={360} padding={20}>
        <View style={{ width: "100%", gap: 12 }}>
          <View style={{ width: "100%", alignItems: "center", gap: 8, paddingTop: 2 }}>
            <ImProviderIcon provider={provider} size={38} radius={10} />
            <Text style={{ fontSize: 15, fontWeight: "600" }}>{t("tab.commsConnectTitle", { name: meta().label })}</Text>
            <If when={helpOpen()}>
              <View
                style={{
                  width: "100%",
                  borderRadius: 12,
                  backgroundColor: T.surfaceSecondary,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontSize: 11.5, lineHeight: 17, color: T.foreground }}>{helpText()}</Text>
              </View>
            </If>
          </View>
          <If when={!meta().idAuto}>
            <View style={{ width: "100%", gap: 4 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
                {meta().idLabel}
              </Text>
              <KitInput
                value={() => appId()}
                onChange={(v) => appId.set(v)}
                placeholder={meta().idPlaceholder}
              />
            </View>
          </If>
          <View style={{ width: "100%", gap: 4 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
              {meta().secretLabel}
            </Text>
            <KitInput
              value={() => appSecret()}
              onChange={(v) => appSecret.set(v)}
              placeholder={t("tab.commsCredPlaceholder")}
            />
          </View>
          <If when={!!meta().secret2Label}>
            <View style={{ width: "100%", gap: 4 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
                {meta().secret2Label}
              </Text>
              <KitInput
                value={() => appSecret2()}
                onChange={(v) => appSecret2.set(v)}
                placeholder={t("tab.commsCredPlaceholder")}
              />
            </View>
          </If>
          <If when={error() !== ""}>
            <View
              style={{
                width: "100%",
                borderRadius: 12,
                backgroundColor: "#FDECEA",
                paddingHorizontal: 10,
                paddingVertical: 8,
              }}
            >
              <Text style={{ fontSize: 12, lineHeight: 16, color: "#A12D24" }}>{error()}</Text>
            </View>
          </If>
          <View style={{ width: "100%", gap: 6, paddingTop: 2 }}>
            <StyledButton
              label={() => (loading() ? t("tab.commsVerifying") : t("tab.commsConnectTitle", { name: meta().label }))}
              variant={0}
              size="md"
              stretch
              disabled={() => loading()}
              onPress={connect}
            />
            <If when={meta().supportsScan}>
              <StyledButton
                label={() => t("tab.commsBackToScan")}
                variant={4}
                size="sm"
                stretch
                onPress={openScan}
              />
            </If>
          </View>
        </View>
        <View style={{ position: "absolute", top: 12, left: 12, zIndex: 10 }}>
          <StyledButton
            label={() => t("tab.commsUsage")}
            icon="circle-question-mark"
            iconOnly
            variant={2}
            size="sm"
            onPress={() => helpOpen.set(!helpOpen())}
          />
        </View>
        <View style={{ position: "absolute", top: 12, right: 12, zIndex: 10 }}>
          <CloseButton label={t("common.close")} onPress={closeManual} />
        </View>
      </Modal>
    </View>
  )
}

/* ------------------------------------------------------------------ 资源 */

/** 交付文件 / 开发预览的卡片：与群组任务卡同一套卡片语言（标题 + 右侧状态、
 *  一行元信息、底部动作），不放大图标块。不带底色——面板上就是发丝线描边
 *  （2026-11-15 人工指示：交付文件卡不需要背景颜色）。 */
function ResourceCard(props: {
  icon: IconsName
  title: string
  status: string
  meta: string
  action: string
  label?: string
  onPress?: () => void
}) {
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.label}
      style={{ width: "100%" }}
    >
      <View
        style={{
          width: "100%",
          padding: 11,
          borderRadius: 11,
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.06)",
          gap: 6,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#171717" }}>
            {props.title}
          </Text>
          <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.5)" }}>{props.status}</Text>
        </View>
        <Text style={{ numberOfLines: 1, fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{props.meta}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icons name={props.icon} size={12} color={props.onPress ? "#2457C5" : "rgba(0,0,0,0.35)"} />
          <Text style={{ fontSize: 10.5, color: props.onPress ? "#2457C5" : "rgba(0,0,0,0.45)" }}>
            {props.action}
          </Text>
        </View>
      </View>
    </View>
  )
}

/** 资源区块：最近任务**交付的文件** + 任务起的**本机预览服务**（dev server）。
 *  数据来自桥的 `deliverables` 段（`GET /v1/deliverables`）。两种行都能点开：
 *  宿主原生预览，统一走 `previewArtifact` 命令（文件传 `path`，dev server
 *  传 `url`；校验都在宿主侧）。 */
function ResourcesSection() {
  const size = (n: number) => {
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }
  const count = () => (liveDeliverables()?.length ?? 0) + (liveDevServers()?.length ?? 0)
  return (
    <View style={{ width: "100%", gap: 8, paddingTop: 4 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>{t("tab.deliverablesTitle")}</Text>
      <If when={liveDeliverables() == null}>
        <InlineEmpty
          icon="plug"
          title={t("tab.deliverablesUnavailTitle")}
          body={t("tab.deliverablesUnavailBody")}
        />
      </If>
      <If when={liveDeliverables() != null && count() === 0}>
        <InlineEmpty
          icon="file"
          title={t("tab.deliverablesEmptyTitle")}
          body={t("tab.deliverablesEmptyBody")}
        />
      </If>
      <If when={count() > 0}>
        <Each of={liveDeliverables() ?? []} key={(f) => f.path}>
          {(f) => {
            // 只有 .html / .htm 能点开：宿主原生 WKWebView 预览（校验在宿主侧）。
            const open = /\\.html?$/i.test(f().path)
            return (
              <ResourceCard
                icon="file"
                title={f().name}
                status={size(f().bytes)}
                meta={`${f().dir ? `${f().dir}/` : ""} · ${
                  parseCliTaskTitle(f().task_title).text || f().task_title
                }`}
                action={open ? t("tab.clickPreview") : t("tab.deliverablesTitle")}
                label={open ? `${t("tab.clickPreview")} ${f().name}` : undefined}
                onPress={open ? () => bridgeCommand("previewArtifact", { path: f().path }) : undefined}
              />
            )
          }}
        </Each>
        <If when={(liveDevServers()?.length ?? 0) > 0}>
          <View style={{ gap: 8, paddingTop: 2 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.55)" }}>
              {t("tab.devPreview")}
            </Text>
            <Each of={liveDevServers() ?? []} key={(d) => `${d.task_id}:${d.url}`}>
              {(d) => (
                <ResourceCard
                  icon="globe"
                  title={d().url}
                  status={t("common.local")}
                  meta={parseCliTaskTitle(d().task_title).text || d().task_title}
                  action={t("tab.hostPreview")}
                  label={`${t("tab.clickPreview")} ${d().url}`}
                  onPress={() => bridgeCommand("previewArtifact", { url: d().url })}
                />
              )}
            </Each>
          </View>
        </If>
        <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)" }}>
          {t("tab.deliverablesFooter")}
        </Text>
      </If>
    </View>
  )
}

/* ------------------------------------------------------------------ 空态 */

/** 整页空态：在可用高度里垂直居中。 */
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

/** 滚动流里的内联空态（不抢整页高度）。 */
export function InlineEmpty(props: { icon: IconsName; title: string; body: string }) {
  return (
    <View
      style={{
        width: "100%",
        alignItems: "center",
        gap: 5,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "#fff",
        paddingVertical: 22,
        paddingHorizontal: 14,
      }}
    >
      <Icons name={props.icon} size={20} color="rgba(0,0,0,0.35)" />
      <Text style={{ fontSize: 12.5, fontWeight: "600" }}>{props.title}</Text>
      <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
        {props.body}
      </Text>
    </View>
  )
}

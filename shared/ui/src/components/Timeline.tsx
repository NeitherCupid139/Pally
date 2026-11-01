// Timeline —— 右侧停靠时间线面板（实现拆在 timeline/ 子目录）。

export type SidePanelTab = "computer" | "resources" | "deliverables" | "timeline"

export const SIDE_PANEL_TABS: { id: SidePanelTab; label: string }[] = [
  { id: "computer", label: "当前电脑" },
  { id: "resources", label: "资源" },
  { id: "deliverables", label: "交付文件" },
  { id: "timeline", label: "时间线" },
]

import { Scroll, Text, View, computed, createAnimatedValue, effect, signal, windowSize, type JSX } from "nsh"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { StyledButton } from "../../../components/src/kit/kit"
import { Spinner } from "./Spinner"
import { Input as KitInput, Select, selectFlat, Switch } from "../../../components/src/kit/kit-forms"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Card as KitCard, Chip } from "../../../components/src/kit/kit-display"
import { Icons, type IconsName } from "../../../components/src/Icons"
import type { Bot, DeliverableFile, RuntimeResource } from "../data"
import { getItem, setItem } from "../store"
import { bridgeCommand } from "../bridge"
import { CLI_BOT, type Task } from "./Tasks"
import Avatar from "./Avatar"
import ComputerScreen, { type Screen } from "./ComputerScreen"
import {
  ACCENT,
  AUTOMATIONS,
  CADENCE_KIND,
  PANEL,
  TASK_ICON,
  TASK_SUB,
  YOUR_DAY,
  buildEntries,
  cadenceText,
  dateOf,
  dayLabel,
  isTime,
  nextLabel,
  nowHHMM,
  runsOn,
  taskAt,
  type Automation,
  type Cadence,
  type Entry,
} from "./timeline/model"
import { DayStrip } from "./timeline/day-strip"
import { MonthGrid } from "./timeline/month-grid"
import { AgendaHead, EntryList, NowLine, TimelineRow } from "./timeline/rows"
import { AutomationCard, AutomationEditor, AutomationList } from "./timeline/automations"
import { ComputerTab, DeliverablesTab, ResourcesTab } from "./timeline/tabs"

/* ------------------------------------------------------------------ 面板 */

/** 右侧时间线面板。`visible` / `full` 均为访问器（C-28）。
 *
 *  `full` = 展开态：**仍是主行里的一列**（`flex: 1`），把 Home / Chat 挤出去、
 *  占满主内容区，而不是浮在当前内容上的遮罩层。 */
export default function Timeline(props: {
  visible: () => boolean
  /** 展开：占满整个主内容区（App 负责同帧隐藏 Home / Chat）。 */
  full: () => boolean
  onFull: (v: boolean) => void
  onClose: () => void
  tasks: () => Task[]
  /** 点助理事件时打开它的会话（App 传入 select）。 */
  onOpenBot: (id: string) => void
  /** 桌面 = 停靠列 / 展开占满主内容区；移动 = 占满整行（整页）。 */
  desktop: boolean
  /** 侧栏多标签选中页：当前电脑 / 资源 / 交付文件 / 时间线。 */
  tab?: () => SidePanelTab
  onTabChange?: (t: SidePanelTab) => void
  /** 当前处于对话模式时的 Bot 身份（用于展示当前电脑壁纸与光标）。 */
  bot?: () => Bot | null
  connections?: () => Record<string, boolean>
}) {
  const internalTab = signal<SidePanelTab>("timeline")
  const curTab = () => (props.tab ? props.tab() : internalTab())
  const setTab = (t: SidePanelTab) => {
    if (props.onTabChange) props.onTabChange(t)
    internalTab.set(t)
  }
  const currentBot = () => (props.bot ? props.bot() : null) ?? CLI_BOT
  // 选中日 = **相对今天的天数**（月历选 5 天条之外的日期也能表达）。
  const day = signal(0)
  const now = new Date()
  // 展开态右栏的两页：日程 / 自动化管理。
  const view = signal<"agenda" | "auto">("agenda")
  // 自动化：先以默认值渲染，存量（Storage 异步）读到即替换，改动即回写。
  const automations = signal<Automation[]>(AUTOMATIONS)
  getItem("pally.automations")
    .then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Automation[]
          if (Array.isArray(parsed) && parsed.length > 0) {
            automations.set(parsed)
          }
        } catch {}
      }
    })
    .catch(() => {})

  effect(() => {
    const list = automations()
    void setItem("pally.automations", JSON.stringify(list)).catch(() => {})
  })

  const editingId = signal<string | null>(null)
  const deletingId = signal<string | null>(null)
  const runningId = signal<string | null>(null)
  const ranId = signal<string | null>(null)
  const focusId = signal<string | null>(null)
  // computed：tasks / 选中日 / 自动化不变就不重排。
  const entries = computed(() => buildEntries(props.tasks(), automations(), day(), now))
  // 「现在」行的落点：第一条还没开始的事件下标；全部已开始 / 无事件 = -1。
  const nowIdx = computed(() => {
    if (day() !== 0) return -1
    const t = nowHHMM()
    return entries().findIndex((e) => e.at > t)
  })
  /** 某天有几件事（月历格子的点）：日程 + 今天的助理任务 + 当天触发的自动化。 */
  const dotsOn = (offset: number) =>
    YOUR_DAY.filter((e) => e.day === offset).length +
    (offset === 0 ? props.tasks().length : 0) +
    automations().filter((a) => a.on && runsOn(a.cadence, now, offset)).length

  /* 自动化管理动作：改动即落盘，运行派发真任务给 CLI。 */
  const toggleAuto = (id: string, on: boolean) =>
    automations.update((l) => l.map((a) => (a.id === id ? { ...a, on } : a)))
  const saveAuto = (next: Automation) =>
    automations.update((l) => l.map((a) => (a.id === next.id ? next : a)))
  const deleteAuto = (id: string) => {
    automations.update((l) => l.filter((a) => a.id !== id))
    if (focusId() === id) focusId.set(null)
  }
  const runAuto = (id: string) => {
    if (runningId()) return
    const a = automations().find((item) => item.id === id)
    runningId.set(id)
    if (a) {
      bridgeCommand("createTask", { prompt: `${a.name}：${a.detail}` })
    }
    setTimeout(() => {
      runningId.set(null)
      ranId.set(id)
      setTimeout(() => {
        if (ranId() === id) ranId.set(null)
      }, 2400)
    }, 1400)
  }
  /** 从议程点自动化：必要时先展开，再切到自动化页并高亮那条。 */
  const openAuto = (id: string) => {
    if (!props.full()) props.onFull(true)
    view.set("auto")
    focusId.set(id)
    setTimeout(() => {
      if (focusId() === id) focusId.set(null)
    }, 2600)
  }
  const editingAuto = () => automations().find((a) => a.id === editingId()) ?? null
  const deletingAuto = () => automations().find((a) => a.id === deletingId()) ?? null

  /** 展开态宽屏判据：够宽才分左右两栏（月历 / 议程）。 */
  const wideFull = () => windowSize().width >= 900

  // 入场动画：0 → 1。桌面右滑 + 淡入，移动端上滑 + 淡入。
  // 组件体只跑一次，所以每次打开都得由 `effect` 重播（否则只有 App 启动那一下
  // 有效——打开面板时根本没有动画）。隐藏时归零，下一次打开才从头播、
  // 不会先闪一下终态再回弹。
  // `settled`：动画收敛后**撤掉** transform / 动画 opacity——静止的面板上
  // 长期挂着 transform 会留一个合成层，内部滚动容易发涩。
  const a = createAnimatedValue(0)
  const settled = signal(false)
  effect(() => {
    if (!props.visible()) {
      a.set(0)
      settled.set(false)
      return
    }
    a.set(0)
    settled.set(false)
    void a.timing(1, { duration: 220, easing: "easeOut" }).then(() => settled.set(true))
  })
  const slide = a.interpolate({ inputRange: [0, 1], outputRange: [props.desktop ? 24 : 22, 0] })

  return (
    <If when={props.visible()}>
      <View
        style={{
          // 展开 = flex 1 占满主内容区；停靠 = 桌面 396 / 移动整行。
          flexShrink: props.full() ? 1 : 0,
          width: props.full() ? "100%" : props.desktop ? 396 : "100%",
          maxWidth: props.full() ? undefined : props.desktop ? undefined : "100%",
          flex: props.full() ? 1 : props.desktop ? 0 : 1,
          minWidth: props.full() ? 0 : undefined,
          flexDirection: "column",
          backgroundColor: PANEL,
          borderLeftWidth: props.desktop ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
          opacity: settled() ? 1 : a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
          transform: settled()
            ? undefined
            : [{ translateX: props.desktop ? slide : 0 }, { translateY: props.desktop ? 0 : slide }],
        }}
      >
        {/* 头：4 个 Tab 切换 + 全屏/收起 + 关闭 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: props.full() ? 22 : 12,
            paddingTop: 14,
            paddingBottom: props.full() ? 12 : 8,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
            gap: 8,
          }}
        >
          {/* 四标签分段切换（使用画廊 kit-navigation 的 Tabs） */}
          <Tabs
            size="sm"
            tabs={SIDE_PANEL_TABS.map((t) => t.label)}
            active={() => {
              const idx = SIDE_PANEL_TABS.findIndex((t) => t.id === curTab())
              return idx >= 0 ? idx : 0
            }}
            onChange={(index) => {
              const target = SIDE_PANEL_TABS[index]
              if (target) setTab(target.id)
            }}
            width={props.full() ? 350 : 288}
          />

          {/* 展开态右栏可在「日程 / 自动化」两页间切换（仅在时间线且全屏时） */}
          <If when={props.full() && curTab() === "timeline"}>
            <Tabs
              size="sm"
              tabs={["日程", "自动化"]}
              active={() => (view() === "agenda" ? 0 : 1)}
              onChange={(i) => view.set(i === 0 ? "agenda" : "auto")}
              width={140}
              style={{ marginRight: 6 }}
            />
          </If>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            {/* 展开态给「收起」；停靠态桌面给「全屏」；移动端停靠本来就是整页，不给。
                两枚均用 Tertiary 效果（variant 2，微灰底 + 前景色）。 */}
            {props.full() ? (
              <StyledButton
                label="收起全屏"
                icon="minimize-2"
                iconOnly
                variant={2}
                size="md"
                onPress={() => props.onFull(false)}
              />
            ) : props.desktop ? (
              <StyledButton
                label="全屏"
                icon="maximize-2"
                iconOnly
                variant={2}
                size="md"
                onPress={() => props.onFull(true)}
              />
            ) : null}
            <StyledButton label="关闭" icon="x" iconOnly variant={2} size="md" onPress={props.onClose} />
          </View>
        </View>

        {/* Tab 1: 当前电脑 */}
        <If when={curTab() === "computer"}>
          <ComputerTab bot={currentBot} full={() => props.full()} desktop={props.desktop} />
        </If>

        {/* Tab 2: 资源 */}
        <If when={curTab() === "resources"}>
          <ResourcesTab full={() => props.full()} />
        </If>

        {/* Tab 3: 交付文件 */}
        <If when={curTab() === "deliverables"}>
          <DeliverablesTab full={() => props.full()} />
        </If>

        {/* Tab 4: 时间线 */}
        <If when={curTab() === "timeline"}>

        {/* 展开态：完整日历（月历 + 议程 / 自动化两页），占满主内容区、无遮罩。 */}
        <If when={props.full()}>
          <If
            when={wideFull()}
            else={
              <If
                when={view() === "auto"}
                else={
                  <ScrollShadow
                    style={{ flex: 1, minHeight: 0 }}
                    edge={PANEL}
                    contentStyle={{ paddingHorizontal: 18, paddingBottom: 28 }}
                  >
                    <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} dotsOn={dotsOn} />
                    <View style={{ height: 20 }} />
                    <AgendaHead now={now} day={day()} count={entries().length} />
                    <EntryList
                      entries={entries}
                      nowIdx={() => nowIdx()}
                      onOpenBot={props.onOpenBot}
                      onOpenAuto={openAuto}
                    />
                  </ScrollShadow>
                }
              >
                <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 18, paddingTop: 4 }}>
                  <AutomationList
                    automations={automations}
                    now={now}
                    running={runningId}
                    justRan={ranId}
                    focus={focusId}
                    onToggle={toggleAuto}
                    onRun={runAuto}
                    onEdit={editingId.set}
                    onDelete={deletingId.set}
                  />
                </View>
              </If>
            }
          >
            <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
              <View style={{ width: 356, flexShrink: 0, paddingHorizontal: 22, paddingTop: 2 }}>
                <MonthGrid now={now} day={() => day()} onSelect={(o) => day.set(o)} dotsOn={dotsOn} />
              </View>
              <View style={{ width: 1, backgroundColor: "rgba(0,0,0,0.06)", flexShrink: 0 }} />
              <View style={{ flex: 1, minWidth: 0, flexDirection: "column", paddingHorizontal: 22, paddingTop: 2 }}>
                <If
                  when={view() === "auto"}
                  else={
                    <>
                      <AgendaHead now={now} day={day()} count={entries().length} />
                      <ScrollShadow
                        style={{ flex: 1, minHeight: 0 }}
                        edge={PANEL}
                        contentStyle={{ paddingBottom: 32, paddingRight: 4 }}
                      >
                        <EntryList
                          entries={entries}
                          nowIdx={() => nowIdx()}
                          onOpenBot={props.onOpenBot}
                          onOpenAuto={openAuto}
                        />
                      </ScrollShadow>
                    </>
                  }
                >
                  <AutomationList
                    automations={automations}
                    now={now}
                    running={runningId}
                    justRan={ranId}
                    focus={focusId}
                    onToggle={toggleAuto}
                    onRun={runAuto}
                    onEdit={editingId.set}
                    onDelete={deletingId.set}
                  />
                </If>
              </View>
            </View>
          </If>
        </If>

        {/* 停靠态：5 天条 + 事件流（自动化点开先展开再跳到管理页）。 */}
        <If when={!props.full()}>
          <DayStrip now={now} day={() => day()} onSelect={(o) => day.set(o)} />
          <ScrollShadow
            style={{ flex: 1, minHeight: 0 }}
            edge={PANEL}
            contentStyle={{ paddingHorizontal: 12, paddingTop: 4, paddingBottom: 28 }}
          >
            <EntryList
              entries={entries}
              nowIdx={() => nowIdx()}
              onOpenBot={props.onOpenBot}
              onOpenAuto={openAuto}
            />
          </ScrollShadow>
        </If>
        </If>

        {/* 编辑自动化：本地 signal 驱动，保存即写回列表。 */}
        <AutomationEditor
          open={() => editingId() !== null}
          automation={editingAuto}
          onClose={() => editingId.set(null)}
          onSave={saveAuto}
        />

        {/* 删除二次确认，防误删。 */}
        <AlertDialog
          open={() => deletingId() !== null}
          onOpenChange={(open) => {
            if (!open) deletingId.set(null)
          }}
          heading={`删除「${deletingAuto()?.name ?? ""}」？`}
          body="删除后这条自动化不再触发，也无法恢复。"
          cancel="取消"
          confirm="删除"
          confirmVariant={5}
          status="warning"
          onConfirm={() => {
            const id = deletingId()
            if (id) deleteAuto(id)
            deletingId.set(null)
          }}
        />
      </View>
    </If>
  )
}

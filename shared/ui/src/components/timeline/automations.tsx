// timeline/automations.tsx —— 自动化管理：卡片 / 列表 / 编辑弹窗（自 Timeline.tsx 拆出，纯搬移）。

import { Icons, type IconsName } from "../../../../components/src/Icons"
import type { Bot } from "../../data"
import { getItem, setItem } from "../../store"
import { bridgeCommand } from "../../bridge"
import { CLI_BOT, type Task } from "../Tasks"
import Avatar from "../Avatar"
import ComputerScreen, { type Screen } from "../ComputerScreen"
import { Text, View, effect, signal, windowSize, type JSX } from "nsh"
import { Input } from "nsh/base"
import { Spinner, StyledButton } from "../../../../components/src/kit/kit"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { Tabs } from "../../../../components/src/kit/kit-navigation"
import { AlertDialog, Modal } from "../../../../components/src/kit/kit-overlays"
import { Input as KitInput, Select, selectFlat, Switch } from "../../../../components/src/kit/kit-forms"
import { PANEL, ACCENT, LOOK, AUTOMATIONS, CADENCE_KIND, WEEKDAY_LONG, cadenceText, nextLabel, isTime, type Automation, type Cadence } from "./model"

/* ------------------------------------------------------------ 自动化管理 */

/** 自动化卡片：开关 + 下次运行 + 运行 / 编辑 / 删除。 */
export function AutomationCard(props: {
  /** 条目收访问器：列表用 `Each` 键控（行不重挂），`a()` 每次读最新的一条；
   *  派生值（开关 / 高亮 / 运行中）同样收访问器，否则 `Each` 的行不会跟上。 */
  a: () => Automation
  now: Date
  running: () => boolean
  justRan: () => boolean
  focused: () => boolean
  onToggle: (on: boolean) => void
  onRun: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const a = () => props.a()
  const on = () => a().on
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: props.focused() ? "rgba(91,84,196,0.6)" : "rgba(0,0,0,0.07)",
        backgroundColor: "#fff",
        padding: 12,
        opacity: on() ? 1 : 0.6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View
          style={{
            width: 28,
            height: 28,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 9,
            backgroundColor: LOOK.auto.tint,
          }}
        >
          <Icons name={a().icon} size={14} color={LOOK.auto.fg} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600", letterSpacing: -0.15, color: "#141414" }}>
            {a().name}
          </Text>
          <Text style={{ numberOfLines: 1, marginTop: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
            {cadenceText(a().cadence)} · {a().detail}
          </Text>
        </View>
        {/* `checked` 读信号：`Each` 的行不重挂，`Switch` 的滑动动画才留得住。 */}
        <Switch checked={on} onChange={props.onToggle} size="sm" />
      </View>
      <View
        style={{
          marginTop: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icons name="clock" size={12} color="rgba(0,0,0,0.35)" />
          <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.42)" }}>
            {props.running()
              ? "正在运行…"
              : props.justRan()
                ? "刚刚运行完成"
                : on()
                  ? `下次 ${nextLabel(a().cadence, props.now)}`
                  : "已暂停，不会触发"}
          </Text>
        </View>
        <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>
          {props.running() ? (
            <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
              <Spinner size={14} />
            </View>
          ) : (
            <StyledButton
              label={`立即运行${a().name}`}
              icon="play"
              iconOnly
              variant={4}
              size="sm"
              disabled={() => !on()}
              onPress={props.onRun}
            />
          )}
          <StyledButton
            label={`编辑${a().name}`}
            icon="pencil"
            iconOnly
            variant={4}
            size="sm"
            onPress={props.onEdit}
          />
          <StyledButton
            label={`删除${a().name}`}
            icon="trash"
            iconOnly
            variant={6}
            size="sm"
            onPress={props.onDelete}
          />
        </View>
      </View>
    </View>
  )
}

/** 自动化管理列表（展开态的「自动化」页）：总览 + 卡片流。 */
export function AutomationList(props: {
  automations: () => Automation[]
  now: Date
  running: () => string | null
  justRan: () => string | null
  focus: () => string | null
  onToggle: (id: string, on: boolean) => void
  onRun: (id: string) => void
  onEdit: (id: string) => void
  onDelete: (id: string) => void
}) {
  const onCount = () => props.automations().filter((a) => a.on).length
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <View
        style={{
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          paddingBottom: 10,
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "600", letterSpacing: -0.3 }}>自动化</Text>
        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
          共 {props.automations().length} 条 · {onCount()} 条开着
        </Text>
      </View>
      <ScrollShadow
        style={{ flex: 1, minHeight: 0 }}
        edge={PANEL}
        contentStyle={{ paddingBottom: 32, paddingRight: 4 }}
      >
        <View style={{ flexDirection: "column", gap: 8 }}>
          {/* 键控列表（`Each`）：行按 `id` 保留，开关 / 运行态只换 `item()`，
              不重挂——`Switch` 的滑动动画因此留得住（`.map` 会整段重建）。 */}
          <Each of={props.automations()} key={(a) => a.id}>
            {(a) => (
              <AutomationCard
                a={a}
                now={props.now}
                running={() => props.running() === a().id}
                justRan={() => props.justRan() === a().id}
                focused={() => props.focus() === a().id}
                onToggle={(on) => props.onToggle(a().id, on)}
                onRun={() => props.onRun(a().id)}
                onEdit={() => props.onEdit(a().id)}
                onDelete={() => props.onDelete(a().id)}
              />
            )}
          </Each>
        </View>
      </ScrollShadow>
    </View>
  )
}

/** 编辑弹窗：名称 / 重复周期 / 时刻。改动只落本地 signal（mock）。 */
export function AutomationEditor(props: {
  open: () => boolean
  automation: () => Automation | null
  onClose: () => void
  onSave: (a: Automation) => void
}) {
  const draft = signal<Automation | null>(null)
  // 打开瞬间把源条目拷进草稿（编辑过程中数据变化不影响草稿）。
  effect(() => {
    const src = props.open() ? props.automation() : null
    draft.set(src ? { ...src, cadence: { ...src.cadence } } : null)
  })
  const cur = () => draft()
  const weeklyDay = () => {
    const c = cur()?.cadence
    return c && c.kind === "weekly" ? c.weekday : 1
  }
  const monthlyDom = () => {
    const c = cur()?.cadence
    return c && c.kind === "monthly" ? c.dom : 1
  }
  const setCadence = (c: Cadence) => draft.update((v) => (v ? { ...v, cadence: c } : v))
  const setAt = (next: string) => {
    const c = cur()?.cadence
    if (!c) return
    setCadence(
      c.kind === "daily"
        ? { kind: "daily", at: next }
        : c.kind === "weekly"
          ? { kind: "weekly", weekday: c.weekday, at: next }
          : { kind: "monthly", dom: c.dom, at: next },
    )
  }
  const valid = () => {
    const v = cur()
    return !!v && v.name.trim().length > 0 && isTime(v.cadence.at)
  }
  return (
    <Modal open={props.open} onClose={props.onClose} width={420} padding={0}>
      <View
        style={{
          borderRadius: 24,
          backgroundColor: "#fff",
          width: 420,
          maxWidth: windowSize().width - 32,
          padding: 20,
          flexDirection: "column",
          gap: 14,
        }}
      >
        <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>编辑自动化</Text>
        <If when={!!cur()}>
          <>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>名称</Text>
              <KitInput
                value={() => cur()?.name ?? ""}
                onChange={(next) => draft.update((v) => (v ? { ...v, name: next } : v))}
                placeholder="自动化名称"
              />
            </View>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>重复</Text>
              <Tabs
                size="sm"
                tabs={["每天", "每周", "每月"]}
                active={() => {
                  const k = cur()?.cadence.kind
                  return k === "weekly" ? 1 : k === "monthly" ? 2 : 0
                }}
                onChange={(i) => {
                  const c = cur()?.cadence
                  if (!c) return
                  const kinds = ["daily", "weekly", "monthly"] as const
                  const k = kinds[i] ?? "daily"
                  setCadence(
                    k === "daily"
                      ? { kind: "daily", at: c.at }
                      : k === "weekly"
                        ? { kind: "weekly", weekday: weeklyDay(), at: c.at }
                        : { kind: "monthly", dom: monthlyDom(), at: c.at },
                  )
                }}
                width={220}
              />
              <If when={cur()?.cadence.kind === "weekly"}>
                <Select
                  width={120}
                  panelWidth={150}
                  sections={selectFlat(WEEKDAY_LONG.map((w, i) => ({ id: String(i), label: w })))}
                  selected={() => new Set([String(weeklyDay())])}
                  onToggle={(id) => {
                    const c = cur()?.cadence
                    if (c) setCadence({ kind: "weekly", weekday: Number(id), at: c.at })
                  }}
                />
              </If>
              <If when={cur()?.cadence.kind === "monthly"}>
                <KitInput
                  width={120}
                  value={() => String(monthlyDom())}
                  onChange={(next) => {
                    const c = cur()?.cadence
                    if (!c) return
                    const n = Math.min(31, Math.max(1, Number(next.replace(/\D/g, "")) || 1))
                    setCadence({ kind: "monthly", dom: n, at: c.at })
                  }}
                  placeholder="几号"
                />
              </If>
            </View>
            <View style={{ flexDirection: "column", gap: 6 }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>时刻</Text>
              <KitInput value={() => cur()?.cadence.at ?? ""} onChange={setAt} placeholder="HH:MM" />
              <If when={!!cur() && !isTime(cur()!.cadence.at)}>
                <Text style={{ fontSize: 12, color: "#C0392B" }}>请填 24 小时制的 HH:MM，例如 08:30</Text>
              </If>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <StyledButton label="取消" variant={4} size="md" onPress={props.onClose} />
              <StyledButton
                label="保存"
                size="md"
                disabled={!valid()}
                onPress={() => {
                  const v = cur()
                  if (v) {
                    props.onSave(v)
                    props.onClose()
                  }
                }}
              />
            </View>
          </>
        </If>
      </View>
    </Modal>
  )
}

// Settings —— 设置界面：`SettingsPage`（移动端）与 `SettingsDialog`（桌面原生窗口的内容）。
//
// 平台差异（编号见 COMPAT.md）：
// - 二选一由 App 按 `useIsDesktop()` 渲染（组件本身不感知断点）。
// - 分组分隔线用 `Row` 的 `divider` 属性（无 CSS `divide-y`，C-16）。
// - 桌面设置的遮罩 / 居中 / ESC 由画廊 Modal 承载；状态过渡统一走 kit/motion。
// - 控件自 2026-10-26 起全部用组件画廊的 Kit 套件（人工指示：UI 全部换画廊
//   组件，不再用自绘版）——开关是 Kit Switch（覆盖 C-32 的 NSSwitch 定案）、
//   分段是 Kit Tabs（画廊导航族 Tabs，带滑动白胶囊与文本过渡动画）、进度条是 Kit Track、按钮是 Kit StyledButton、
//   桌面卡的右上角关闭钮是 Kit CloseButton（与新建 bot 卡同一枚，不再自绘 ✕）。
// - 安全区用固定 padding，真实安全区归宿主壳。
// - 2026-10-27 补齐：账户名字可改；外观（深浅色）走 `setColorScheme`；免打扰起止与
//   汇总时间可调；Bot 可改名 / 删除（画廊 AlertDialog）；断开应用二次确认；
//   新增「关于」。偏好与已连应用经 `src/store.ts` 跨启动保留（App.tsx）。

import { LayoutAnimation, Text, View, effect, reduceMotion, signal, windowSize, type JSX, type ViewStyle } from "nsgo"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Input as KitInput, Select, selectFlat, Switch } from "../../../components/src/kit/kit-forms"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Avatar as KitAvatar, Badge, Card as KitCard } from "../../../components/src/kit/kit-display"
import { Track } from "../../../components/src/kit/kit-feedback"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { FOCUS_RING, MOTION_FEEDBACK, TDuration, enterMotion } from "../../../components/src/kit/motion"
import { Input as MaskedInput } from "nsgo/base"
import { platform } from "nsgo"
import type { AppId, Bot, Prefs } from "../data"
import { APP_SCOPES, APP_VERSION, APPS, connectorApps, initialsOf, MAX_BOTS, MAX_PINS, PIN_LIMIT_FREE, pinLimitFor, USER } from "../data"
import Avatar, { AppTile } from "./Avatar"
import { FONT_SCALE_ORDER } from "../theme"
import { DiagnosticsSection, PermissionsCenter } from "./AccessDiagnostics"
import SidebarBgPicker from "./SidebarBgPicker"
import WorkspacePicker from "./WorkspacePicker"
import { Icons } from "../../../components/src/Icons"
import { SoftIcon, type SoftIconName } from "../../../components/src/kit/kit-soft-icons"
import {
  bridgeCommand,
  bridgeReady,
  connectorError,
  connectorPending,
  connectConnectorViaBrowser,
  liveAccount,
  openBillingCheckout,
  settingsCall,
  requestSoul,
  saveSoul,
  soulResult,
  type BillingStatusView,
  type McpServerInfo,
  type SkillInfo,
} from "../bridge"
import { effectivePlanFromStatus } from "./BillingDialogs"
import { TIERS } from "./onboarding/tiers"
import { languageOptions, t, type I18nKey } from "../i18n"

export type SectionId =
  | "account"
  | "general"
  | "notifications"
  | "approvals"
  | "apps"
  | "permissions"
  | "diagnostics"
  | "mcp"
  | "skills"
  | "bots"
  | "about"

/** 设置的数据入口。
 *
 * `props` 是**访问器**（`prefs()` / `bots()` / `connections()`），不是快照：
 * 组件体只跑一次，传值进来就会定死在挂载那一刻（2026-10-27 前设置页开关与
 * 名单都因此不跟手）。`nsh` 的诊断原话：`takes its props apart ... does not
 * follow changes`。 */
export interface SettingsProps {
  prefs: () => Prefs
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
  bots: () => Bot[]
  onTogglePin: (id: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onReplayOnboarding: () => void
  onResetAll: () => void
  onUpgrade?: () => void
  onQuota?: () => void
  billingStatus?: () => BillingStatusView | null
}

const SECTIONS: {
  id: Exclude<SectionId, "account">
  labelKey: I18nKey
  icon: SoftIconName
}[] = [
  { id: "general", labelKey: "settings.section.general", icon: "sliders" },
  { id: "notifications", labelKey: "settings.section.notifications", icon: "bell" },
  { id: "approvals", labelKey: "settings.section.approvals", icon: "shield" },
  { id: "apps", labelKey: "settings.section.apps", icon: "plug" },
  { id: "permissions", labelKey: "settings.section.permissions", icon: "lock" },
  { id: "diagnostics", labelKey: "settings.section.diagnostics", icon: "diagnostics" },
  { id: "mcp", labelKey: "settings.section.mcp", icon: "terminal" },
  { id: "skills", labelKey: "settings.section.skills", icon: "layers" },
  { id: "bots", labelKey: "settings.section.bots", icon: "assistant" },
  { id: "about", labelKey: "settings.section.about", icon: "info" },
]
const label = (id: SectionId) =>
  id === "account" ? t("settings.section.account") : t(SECTIONS.find((s) => s.id === id)!.labelKey)

/** 选中行的悬停色要比未选中深一档，否则悬停看不到变化（选中 0.06 / 未选 0）。 */

const navHoverBg = (selected: boolean) =>
  selected ? "rgba(0,0,0,0.095)" : "rgba(0,0,0,0.035)"
const NAV_ACTIVE: ViewStyle = {
  backgroundColor: "rgba(0,0,0,0.11)",
  transform: [{ scale: 0.985 }],
}

/* ---------- primitives ---------- */

function Group(props: {
  title?: string
  footer?: string
  children: JSX.Element | JSX.Element[]
}) {
  return (
    <View>
      {props.title && (
        <Text style={{ marginBottom: 8, paddingHorizontal: 4, fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {props.title}
        </Text>
      )}
      <KitCard padding={0} gap={0} style={{ alignSelf: "stretch", overflow: "hidden" }}>
        {props.children}
      </KitCard>
      {props.footer && (
        <Text style={{ marginTop: 8, paddingHorizontal: 4, fontSize: 12.5, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
          {props.footer}
        </Text>
      )}
    </View>
  )
}

function Row(props: {
  icon?: JSX.Element
  title: string
  sub?: string
  right?: JSX.Element
  onClick?: () => void
  below?: JSX.Element
  divider?: boolean
}) {
  const divider = () => props.divider ?? true
  return (
    <View
      onPress={props.onClick}
      role={props.onClick ? "button" : undefined}
      style={{
        width: "100%",
        flexDirection: "column",
        backgroundColor: "transparent",
        borderTopWidth: divider() ? 1 : 0,
        borderTopColor: "rgba(0,0,0,0.06)",
        ...(props.onClick ? MOTION_FEEDBACK : {}),
      }}
      hoverStyle={props.onClick ? { backgroundColor: "rgba(0,0,0,0.025)" } : undefined}
      activeStyle={props.onClick ? { backgroundColor: "rgba(0,0,0,0.05)" } : undefined}
    >
      <View style={{ minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
        {props.icon}
        <View style={{ minWidth: 0, flex: 1, justifyContent: "center" }}>
          <Text style={{ numberOfLines: 1, fontSize: 15.5 }}>
            {props.title}
          </Text>
          {props.sub && (
            <Text style={{ marginTop: 2, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.5)" }}>
              {props.sub}
            </Text>
          )}
        </View>
        {props.right && (
          <View
            style={{
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              alignSelf: "center",
            }}
          >
            {props.right}
          </View>
        )}
      </View>
      {props.below}
    </View>
  )
}

/** 行内附加块（控件 / 说明）的统一内距。
 *
 * 原先这层内距挂在 `Row` 的 `below` 外层 View 上：条件块用 `<If>` 传进来时，
 * 块即使不显示也留着 14px 底距，整行看起来「贴顶」，卡片底部多出一条空白。
 * 现在内距跟着内容走——`<If>` 不成立时它一起消失，行内容回到垂直居中。 */
function Below(props: { children?: JSX.Element | JSX.Element[] }) {
  return <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{props.children}</View>
}

/** 行内展开块：内容轻微上浮淡入；高度变化由调用方配 LayoutAnimation。 */
function BelowReveal(props: { children: JSX.Element }) {
  const enter = enterMotion(4, TDuration.fast)
  return <View style={enter.style}>{props.children}</View>
}

/** 让下一次布局变化用 250ms 缓动补间（行内编辑器展开 / 收起）。 */
function smoothNextLayout() {
  if (!reduceMotion()) {
    LayoutAnimation.configureNext({ duration: TDuration.fast, update: { type: "easeInEaseOut" } })
  }
}

function Segmented<T extends string>(props: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
  style?: ViewStyle
}) {
  const activeIdx = () => {
    const idx = props.options.findIndex(([v]) => v === props.value)
    return idx >= 0 ? idx : 0
  }
  return (
    <Tabs
      size="sm"
      tabs={props.options.map(([_, l]) => l)}
      active={activeIdx}
      onChange={(index) => {
        const item = props.options[index]
        if (item) props.onChange(item[0])
      }}
      style={props.style}
    />
  )
}

function Initials(props: { size: number; name?: string }) {
  return (
    <KitAvatar sizePx={props.size} fontPx={Math.round(props.size * 0.36)}>
      {initialsOf(props.name ?? USER.name)}
    </KitAvatar>
  )
}

/* ---------- sections ---------- */

/** 一行应用：`onToggle` 由调用方给（断开在 `apps` 段里要过一道确认对话框）。 */
function AppRow(props: {
  app: AppId
  on: boolean
  onToggle: () => void
  divider?: boolean
}) {
  const sub = () => {
    switch (props.app) {
      case "mail":
        return props.on ? t("settings.apps.mailOn") : t("settings.apps.mailOff")
      case "calendar":
        return props.on ? t("settings.apps.calendarOn") : t("settings.apps.calendarOff")
      case "reminders":
        return props.on ? t("settings.apps.remindersOn") : t("settings.apps.remindersOff")
      case "gmail":
        return props.on ? t("settings.apps.gmailOn") : t("settings.apps.gmailOff")
      case "outlook":
        return props.on ? t("settings.apps.outlookOn") : t("settings.apps.outlookOff")
      default:
        return APP_SCOPES[props.app]
    }
  }

  return (
    <Row
      divider={props.divider}
      icon={<AppTile app={props.app} size={30} />}
      title={APPS[props.app].name}
      sub={sub()}
      right={
        <StyledButton
          label={props.on ? t("common.disconnect") : t("common.connect")}
          variant={props.on ? 2 : 0}
          size="sm"
          onPress={props.onToggle}
        />
      }
    />
  )
}

function Meter(props: { value: number }) {
  return <Track value={props.value} height={6} />
}

/** 分节切换入场：切分组时轻淡入 + 6pt 上浮（150ms smooth-out），消除硬切感。 */
function SectionTransition(props: { children: JSX.Element }) {
  const enter = enterMotion(6, TDuration.quick)
  return <View style={[{ gap: 28 }, enter.style]}>{props.children}</View>
}

/** 分节派发：`when` 里直接读 `props.id`，切分组时才**挂载**那一节的组件
 *  （`switch (id)` 会在挂载时定死，2026-10-27 前设置左栏点了不换内容就是这个原因）。 */
export function SectionBody(props: { id: SectionId; p: SettingsProps }) {
  return (
    <>
      <If when={props.id === "account"}>
        <SectionTransition><AccountSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "general"}>
        <SectionTransition><GeneralSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "notifications"}>
        <SectionTransition><NotificationsSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "approvals"}>
        <SectionTransition><ApprovalsSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "apps"}>
        <SectionTransition><AppsSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "permissions"}>
        <SectionTransition><PermissionsCenter {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "diagnostics"}>
        <SectionTransition><DiagnosticsSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "mcp"}>
        <SectionTransition><McpSection /></SectionTransition>
      </If>
      <If when={props.id === "skills"}>
        <SectionTransition><SkillsSection /></SectionTransition>
      </If>
      <If when={props.id === "bots"}>
        <SectionTransition><BotsSection {...props.p} /></SectionTransition>
      </If>
      <If when={props.id === "about"}>
        <SectionTransition><AboutSection {...props.p} /></SectionTransition>
      </If>
    </>
  )
}

/** 设置各组的分节体：都收 `props`（访问器版），挂载后再改偏好也会跟着走。 */
function AccountSection(props: SettingsProps) {
    // 名字优先取已登录账户，缺省回落本机 prefs。名字与邮箱不在设置页里改（账户信息
    // 以登录账户为准），这里只做展示。
    const acc = () => liveAccount()
    const displayName = () => acc()?.name?.trim() || props.prefs().userName
    const accountSub = () => {
      const e = acc()?.email?.trim()
      if (e) return e
      return acc()?.authenticated ? t("settings.account.signedIn") : t("settings.account.local", { email: USER.email })
    }
    const planId = () => effectivePlanFromStatus(props.billingStatus?.())
    const activeTier = () => TIERS.find((tier) => tier.id === planId()) ?? TIERS[0]!
    const planSub = () => {
      const st = props.billingStatus?.()
      if (planId() === "free") {
        if (st?.status === "canceled") return t("settings.account.planCanceled")
        return st?.authenticated ? t("settings.account.planFreeAuth") : t("settings.account.planFreeLocal")
      }
      return t("settings.account.planPaid", { price: activeTier().monthlyPrice })
    }
    const planBadge = () => {
      const st = props.billingStatus?.()
      if (!st) return t("common.local")
      if (st.status === "active" && planId() !== "free") return t("common.active")
      if (st.status === "canceled") return t("common.canceled")
      return t("common.current")
    }
    const weeklyRemaining = () => {
      const pct = props.billingStatus?.()?.weekly_remaining_percent
      return typeof pct === "number" ? Math.min(100, Math.max(0, Math.round(pct))) : null
    }
    const quotaSub = () => {
      const pct = weeklyRemaining()
      if (pct != null) {
        return pct <= 0 ? t("settings.account.quotaExhausted") : t("settings.account.quotaRemaining", { pct })
      }
      const st = props.billingStatus?.()
      if (st && !st.authenticated) return t("settings.account.quotaLocal")
      return t("settings.account.quotaViewSub")
    }
    const pins = () => props.bots().filter((b) => b.pinned).length
    const pinLimit = () => pinLimitFor(planId() === "free")
    const quotaRatio = () => {
      const pct = weeklyRemaining()
      return pct == null ? 0 : pct / 100
    }
    return (
      <>
        <View style={{ flexDirection: "column", alignItems: "center", paddingBottom: 8, paddingTop: 8 }}>
          <Initials size={84} name={displayName()} />
          <Text style={{ marginTop: 12, fontSize: 21, fontWeight: "600", letterSpacing: -0.2 }}>
            {displayName()}
          </Text>
          <Text style={{ fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>{accountSub()}</Text>
        </View>
        <Group title={t("settings.account.planGroup")}>
          <Row
            divider={false}
            title={t("settings.account.subscription")}
            sub={t("settings.account.subscriptionSub")}
            right={
              <StyledButton
                label={t("settings.account.upgradeOrChange")}
                variant={2}
                size="sm"
                onPress={() => (props.onUpgrade ? props.onUpgrade() : openBillingCheckout("pro"))}
              />
            }
          />
          <Row
            title={activeTier().title}
            sub={planSub()}
            right={
              <Badge
                standalone
                color={planId() !== "free" ? "success" : "default"}
                variant="soft"
              >
                {planBadge()}
              </Badge>
            }
          />
          <Row
            title={t("settings.account.quotaTitle")}
            sub={quotaSub()}
            right={
              <StyledButton
                label={t("settings.account.quotaViewBtn")}
                variant={2}
                size="sm"
                onPress={() => (props.onQuota ? props.onQuota() : openBillingCheckout())}
              />
            }
            below={
              <If when={weeklyRemaining() != null}>
                <Below>
                  <Track
                    value={quotaRatio()}
                    height={6}
                    color={quotaRatio() <= 0.15 ? "warning" : "accent"}
                  />
                </Below>
              </If>
            }
          />
          <Row
            title={t("settings.account.botsTitle")}
            sub={t("settings.account.botsMax", { max: MAX_BOTS })}
            right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {t("settings.account.botsCount", { count: props.bots().length, max: MAX_BOTS })}
              </Text>
            }
          />
          <Row
            title={t("settings.account.pinsTitle")}
            sub={planId() === "free" ? t("settings.account.pinsMaxFree", { max: PIN_LIMIT_FREE }) : t("settings.account.pinsMax", { max: MAX_PINS })}
            right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {pins()} / {pinLimit()}
              </Text>
            }
          />
        </Group>
      </>
    )
}

function GeneralSection(props: SettingsProps) {

    return (
      <>
        <Group title={t("settings.general.appearanceGroup")}>
          <Row
            divider={false}
            title={t("settings.general.language")}
            sub={t("settings.general.languageSub")}
            right={
              <Select
                sections={selectFlat(languageOptions() as any) as any}
                selected={() => new Set([props.prefs().language ?? "zh-CN"])}
                onToggle={(id: any) => props.setPref("language", id)}
                width={150}
                panelWidth={168}
                align="end"
              />
            }
          />
          <Row
            title={t("settings.general.colorScheme")}
            sub={t("settings.general.colorSchemeSub")}
            right={
              <Segmented
                value={props.prefs().appearance}
                onChange={(v) => props.setPref("appearance", v)}
                options={[
                  ["system", t("appearance.system")],
                  ["light", t("appearance.light")],
                  ["dark", t("appearance.dark")],
                ]}
              />
            }
          />
          <Row
            title={t("settings.general.sidebarBg")}
            sub={t("settings.general.sidebarBgSub")}
            below={
              <Below>
                <SidebarBgPicker
                  value={() => props.prefs().sidebarBg}
                  onChange={(v) => props.setPref("sidebarBg", v)}
                />
              </Below>
            }
          />
        </Group>
        <Group
          title={t("settings.general.messagesGroup")}
        >
          <Row
            divider={false}
            title={t("settings.general.enterToSend")}
            sub={
              props.prefs().enterToSend
                ? t("settings.general.enterToSendOn")
                : t("settings.general.enterToSendOff")
            }
            right={
              <Switch
                checked={() => props.prefs().enterToSend}
                onChange={(v) => props.setPref("enterToSend", v)}
                />
            }
          />
          <Row
            title={t("settings.general.sounds")}
            sub={t("settings.general.soundsSub")}
            right={
              <Switch
                checked={() => props.prefs().sounds}
                onChange={(v) => props.setPref("sounds", v)}
                />
            }
          />
          <Row
            divider={false}
            title={t("settings.general.fontScale")}
            sub={t("settings.general.fontScaleSub")}
            right={
              <Segmented
                value={props.prefs().fontScale}
                options={FONT_SCALE_ORDER.map((s) => [s.id, t(`fontScale.${s.id}` as I18nKey)] as ["sm" | "md" | "lg", string])}
                onChange={(v) => props.setPref("fontScale", v)}
              />
            }
          />
        </Group>
        <Group title={t("settings.general.helpGroup")}>
          <Row
            divider={false}
            title={t("settings.general.replayOnboarding")}
            sub={t("settings.general.replayOnboardingSub")}
            onClick={props.onReplayOnboarding}
            right={<Icons name="chevron-right" size={17} color="rgba(0,0,0,0.3)" />}
          />
        </Group>
        <ResetGroup onResetAll={props.onResetAll} />
      </>
    )
}

/** 「清除本机数据」：危险档二次确认（画廊 AlertDialog）。确认后清空本应用
 *  存储的全部键并回到引导页；CLI 侧任务历史（~/.pally）不归这里管。 */
function ResetGroup(props: { onResetAll: () => void }) {
  const confirming = signal(false)
  return (
    <>
      <Group title={t("settings.general.resetGroup")}>
        <Row
          divider={false}
          title={t("settings.general.resetTitle")}
          sub={t("settings.general.resetSub")}
          onClick={() => confirming.set(true)}
          right={<Icons name="chevron-right" size={17} color="rgba(0,0,0,0.3)" />}
        />
      </Group>
      <AlertDialog
        open={() => confirming()}
        onOpenChange={(open) => {
          if (!open) confirming.set(false)
        }}
        heading={t("settings.general.resetHeading")}
        body={t("settings.general.resetBody")}
        cancel={t("common.cancel")}
        confirm={t("settings.general.resetConfirm")}
        confirmVariant={5}
        status="danger"
        onConfirm={props.onResetAll}
      />
    </>
  )
}

/** 通知分节的偏好真源在 CLI 的 `[proactive]`：本页只读写，弹不弹、何时弹
 *  都由 CLI（免打扰 / 频率）与宿主（审批 / 任务通知）执行。`quiet_hours`
 *  在 CLI 里按 UTC 整点小时存，这里按本机时区换算后展示。 */
const QUIET_START_HOURS = ["20:00", "21:00", "22:00", "23:00"] as const
const QUIET_END_HOURS = ["06:00", "07:00", "08:00", "09:00"] as const

function hourOf(hhmm: string): number {
  return Number.parseInt(hhmm.slice(0, 2), 10) || 0
}

function hhmmOf(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`
}

/** 本机与 UTC 的整点差（东八区 = 8）。 */
function utcOffsetHours(): number {
  return -new Date().getTimezoneOffset() / 60
}

function toLocalHour(utc: number): number {
  return (((utc + utcOffsetHours()) % 24) + 24) % 24
}

function toUtcHour(local: number): number {
  return (((local - utcOffsetHours()) % 24) + 24) % 24
}

interface NotifySettingsView {
  notify_approvals?: boolean
  notify_tasks?: boolean
  quiet_hours?: { start: number; end: number } | null
}

function NotificationsSection(props: SettingsProps) {
    const needs = signal(true)
    const done = signal(true)
    const quiet = signal(false)
    const quietStart = signal("22:00")
    const quietEnd = signal("07:00")
    const notice = signal("")
    const apply = (d: NotifySettingsView) => {
      if (typeof d.notify_approvals === "boolean") needs.set(d.notify_approvals)
      if (typeof d.notify_tasks === "boolean") done.set(d.notify_tasks)
      const q = d.quiet_hours
      quiet.set(!!q)
      if (q) {
        quietStart.set(hhmmOf(toLocalHour(q.start)))
        quietEnd.set(hhmmOf(toLocalHour(q.end)))
      }
    }
    const save = (patch: Record<string, unknown>) => {
      void settingsCall("notifications.settings.save", patch).then((r) => {
        if (!r.ok || !r.data || typeof r.data !== "object") {
          notice.set(r.error || t("settings.notify.saveFailed"))
          return
        }
        notice.set("")
        apply(r.data as NotifySettingsView)
      })
    }
    const saveQuiet = (start: string, end: string, enabled: boolean) => {
      save({
        quiet_hours: enabled
          ? { start: toUtcHour(hourOf(start)), end: toUtcHour(hourOf(end)) }
          : null,
      })
    }
    effect(() => {
      void bridgeReady()
    })
    effect(() => {
      void settingsCall("notifications.settings").then((r) => {
        if (!r.ok || !r.data || typeof r.data !== "object") {
          notice.set(r.error || t("settings.notify.loadFailed"))
          return
        }
        apply(r.data as NotifySettingsView)
      })
    })
    return (
      <>
        <If when={!!notice()}>
          <Text style={{ paddingHorizontal: 4, fontSize: 12, lineHeight: 17, color: "#B45309" }}>
            {notice()}
          </Text>
        </If>
        <Group
          title={t("settings.notify.whenGroup")}
        >
          <Row
            divider={false}
            title={t("settings.notify.needsTitle")}
            sub={t("settings.notify.needsSub")}
            right={
              <Switch
                checked={() => needs()}
                onChange={(v) => {
                  needs.set(v)
                  save({ notify_approvals: v })
                }}
                />
            }
          />
          <Row
            title={t("settings.notify.doneTitle")}
            sub={t("settings.notify.doneSub")}
            right={
              <Switch
                checked={() => done()}
                onChange={(v) => {
                  done.set(v)
                  save({ notify_tasks: v })
                }}
                />
            }
          />
        </Group>
        <Group>
          <Row
            divider={false}
            title={t("settings.notify.quietTitle")}
            sub={
              quiet()
                ? t("settings.notify.quietOn", { start: quietStart(), end: quietEnd() })
                : t("settings.notify.quietOff")
            }
            right={
              <Switch
                checked={() => quiet()}
                onChange={(v) => {
                  quiet.set(v)
                  saveQuiet(quietStart(), quietEnd(), v)
                }}
                />
            }
            below={
              <Below>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>{t("settings.notify.from")}</Text>
                  <Segmented
                    value={quietStart()}
                    onChange={(v) => {
                      quietStart.set(v)
                      saveQuiet(v, quietEnd(), quiet())
                    }}
                    options={QUIET_START_HOURS.map((h) => [h, h] as [string, string])}
                  />
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>{t("settings.notify.to")}</Text>
                  <Segmented
                    value={quietEnd()}
                    onChange={(v) => {
                      quietEnd.set(v)
                      saveQuiet(quietStart(), v, quiet())
                    }}
                    options={QUIET_END_HOURS.map((h) => [h, h.slice(0, 1) + h.slice(2)] as [string, string])}
                  />
                </View>
              </Below>
            }
          />
        </Group>
      </>
    )
}

function ApprovalsSection(props: SettingsProps) {

    return (
      <>
        <Group title={t("settings.approvals.sendGroup")}>
          <Row
            divider={false}
            title={t("settings.approvals.askBeforeSend")}
            below={
              <Below>
                <Segmented
                  value={props.prefs().approvalEmail}
                  onChange={(v) => props.setPref("approvalEmail", v)}
                  options={[
                    ["always", t("settings.approvals.always")],
                    ["new", t("settings.approvals.new")],
                    ["never", t("settings.approvals.never")],
                  ]}
                />
              </Below>
            }
          />
          <Row
            title={t("settings.approvals.undoWindow")}
            sub={t("settings.approvals.undoWindowSub")}
            below={
              <Below>
                <Segmented
                  value={props.prefs().undoWindow}
                  onChange={(v) => props.setPref("undoWindow", v)}
                  options={[
                    ["off", t("settings.approvals.undoOff")],
                    ["30s", t("settings.approvals.undo30s")],
                    ["10m", t("settings.approvals.undo10m")],
                  ]}
                />
              </Below>
            }
          />
        </Group>
        <Group title={t("settings.approvals.spendGroup")}>
          <Row
            divider={false}
            title={t("settings.approvals.spendLimit")}
            below={
              <Below>
                <Segmented
                  value={props.prefs().spendLimit}
                  onChange={(v) => props.setPref("spendLimit", v)}
                  options={[
                    ["0", t("settings.approvals.spendNone")],
                    ["100", t("settings.approvals.spend100")],
                    ["500", t("settings.approvals.spend500")],
                  ]}
                />
              </Below>
            }
          />
        </Group>
        <Group
          title={t("settings.approvals.loginGroup")}
        >
          <Row
            divider={false}
            title={t("settings.approvals.autoSignIn")}
            sub={t("settings.approvals.autoSignInSub")}
            right={
              <Switch
                checked={() => props.prefs().autoSignIn}
                onChange={(v) => props.setPref("autoSignIn", v)}
                />
            }
          />
        </Group>
      </>
    )
}

/** 第三方邮箱连接：浏览器里点「授权」（Google / Microsoft 官方页）或 IMAP 账号密码。 */
function RemoteConnectDialog(props: { id: AppId; onClose: () => void }) {
  const tab = signal(0)
  const email = signal("")
  const password = signal("")
  const host = signal("")
  const awaiting = () => connectorPending() === props.id
  const connectPassword = () => {
    if (!email().trim() || !password()) {
      connectorError.set(t("settings.apps.remoteMissingCreds"))
      return
    }
    bridgeCommand("connectorConnect", {
      id: props.id,
      auth: "password",
      email: email().trim(),
      password: password(),
      imap_host: host().trim(),
    })
  }
  return (
    <Modal open={() => true} onClose={props.onClose} width={460} padding={0}>
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: "600" }}>{t("settings.apps.remoteTitle", { name: APPS[props.id].name })}</Text>
        <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
          {t("settings.apps.remoteDesc")}
        </Text>
        <Tabs
          size="sm"
          tabs={[t("settings.apps.remoteTabBrowser"), t("settings.apps.remoteTabImap")]}
          active={() => tab()}
          onChange={(i) => tab.set(i)}
          width={200}
        />
        <If when={tab() === 0}>
          <Text style={{ fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>
            {awaiting()
              ? t("settings.apps.remoteAwaiting")
              : t("settings.apps.remoteReady")}
          </Text>
        </If>
        <If when={tab() === 1}>
          <View style={{ gap: 8 }}>
            <KitInput value={() => email()} onChange={(v) => email.set(v)} placeholder={t("settings.apps.remoteEmailPlaceholder")} />
            <MaskedInput
              value={password()}
              onChange={({ value }: { value: string }) => password.set(value)}
              placeholder={t("settings.apps.remotePasswordPlaceholder")}
              masked
            />
            <KitInput
              value={() => host()}
              onChange={(v) => host.set(v)}
              placeholder={t("settings.apps.remoteHostPlaceholder")}
            />
          </View>
        </If>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <StyledButton
            label={tab() === 0 ? t("settings.apps.remoteAuthBtn") : t("common.connect")}
            variant={0}
            size="sm"
            disabled={tab() === 0 && awaiting()}
            onPress={() => (tab() === 0 ? connectConnectorViaBrowser(props.id) : connectPassword())}
          />
          <StyledButton label={t("common.close")} variant={4} size="sm" onPress={props.onClose} />
        </View>
      </View>
    </Modal>
  )
}

function AppsSection(props: SettingsProps) {
    // health 是 iOS 壳专属连接器（HealthKit 只在 iOS）；位置（ADR-0043）两端都有。
    // 名单由 data.ts 的 `connectorApps` 统一追加，应用页与这里共用同一份。
    // 断/连走同一 connectorConnect/Disconnect 命令（App.setConnection 分流）。
    const ids = () => connectorApps(platform.os)
    // 名单也当场读：断/连一个应用后两组要立刻换位（算进 const 就是挂载快照）。
    const on = () => ids().filter((a) => props.connections()[a])
    const off = () => ids().filter((a) => !props.connections()[a])
    // 断开要过二次确认；第三方邮箱的连接先弹「授权方式」对话框。
    const asking = signal<AppId | null>(null)
    const remote = signal<AppId | null>(null)
    return (
      <>
        <If when={!!connectorError()}>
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
        </If>
        <Group
          title={t("settings.apps.connectedGroup", { count: on().length })}
        >
          {on().map((a, i) => (
            <AppRow
              app={a}
              on
              divider={i === 0 ? false : undefined}
              onToggle={() => asking.set(a)}
            />
          ))}
        </Group>
        {off().length > 0 && (
          <Group
            title={t("settings.apps.availableGroup")}
          >
            {off().map((a, i) => (
              <AppRow
                app={a}
                on={false}
                divider={i === 0 ? false : undefined}
                onToggle={() => {
                  if (a === "gmail" || a === "outlook") remote.set(a)
                  else props.setConnection(a, true)
                }}
              />
            ))}
          </Group>
        )}
        <If when={asking()}>
          {(id) => (
            <AlertDialog
              open={() => asking() === id()}
              onOpenChange={(open) => {
                if (!open) asking.set(null)
              }}
              heading={t("settings.apps.disconnectHeading", { name: APPS[id()].name })}
              body={t("settings.apps.disconnectBody")}
              cancel={t("common.cancel")}
              confirm={t("common.disconnect")}
              confirmVariant={5}
              status="warning"
              onConfirm={() => props.setConnection(id(), false)}
            />
          )}
        </If>
        <If when={remote()}>
          {(id) => (
            <RemoteConnectDialog
              id={id()}
              onClose={() => remote.set(null)}
            />
          )}
        </If>
      </>
    )
}

function BotsSection(props: SettingsProps) {
    const pinCount = () => props.bots().filter((b) => b.pinned).length
    const pinLimit = () => pinLimitFor(effectivePlanFromStatus(props.billingStatus?.()) === "free")
    const renamingId = signal<string | null>(null)
    const draft = signal("")
    const deletingId = signal<string | null>(null)
    const deleting = () => props.bots().find((b) => b.id === deletingId())
    // Soul 编辑（P1.26）：行内展开多行编辑器。CLI 侧是唯一真源（模型的
    // soul_note 追加随时发生），打开时先摆本地镜像、再 requestSoul 拉最新
    // 覆盖；保存 saveSoul 全文覆盖（空串 = 清空）。读写共用 `soulResult`
    // 回执：savingBotId 非空 = 在等保存回执（成功收起编辑器，失败留在原地）；
    // 否则 = 打开编辑器后在等读取回执（content 回填草稿）。
    const soulingId = signal<string | null>(null)
    const soulDraft = signal("")
    const savingBotId = signal<string | null>(null)
    const workdirId = signal<string | null>(null)
    effect(() => {
      const r = soulResult()
      if (!r || !r.ok) {
        if (r) savingBotId.set(null) // 失败回执：留在编辑器里，让用户重试
        return
      }
      if (savingBotId() === r.botId) {
        savingBotId.set(null)
        // 只收当前还开着的那个编辑器：保存 A 后又点开了 B，A 的回执不关 B。
        if (soulingId() === r.botId) {
          smoothNextLayout()
          soulingId.set(null)
        }
        return
      }
      if (soulingId() === r.botId && typeof r.content === "string") {
        soulDraft.set(r.content)
      }
    })
    return (
      <>
        <Group
          title={t("settings.bots.group", { count: props.bots().length })}
        >
          {props.bots().map((b, i) => {
            const full = !b.pinned && pinCount() >= pinLimit()
            return (
              <Row
                divider={i === 0 ? false : undefined}
                icon={<Avatar look={b} size={32} />}
                title={b.name}
                sub={renamingId() === b.id ? undefined : t("settings.bots.lastActive", { time: b.time })}
                below={
                  renamingId() === b.id ? (
                    <Below>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <KitInput
                            value={() => draft()}
                            onChange={(next) => draft.set(next)}
                            placeholder={t("settings.bots.newNamePlaceholder")}
                          />
                        </View>
                        <StyledButton
                          label={t("common.cancel")}
                          variant={4}
                          size="sm"
                          onPress={() => {
                            smoothNextLayout()
                            renamingId.set(null)
                          }}
                        />
                        <StyledButton
                          label={t("common.save")}
                          variant={0}
                          size="sm"
                          onPress={() => {
                            props.onRename(b.id, draft())
                            smoothNextLayout()
                            renamingId.set(null)
                          }}
                        />
                      </View>
                    </Below>
                  ) : workdirId() === b.id ? (
                    <Below>
                      <BelowReveal>
                        <WorkspacePicker botId={() => b.id} />
                      </BelowReveal>
                    </Below>
                  ) : soulingId() === b.id ? (
                    <Below>
                      <BelowReveal>
                      <View style={{ gap: 6 }}>
                        <KitInput
                          multiline
                          value={() => soulDraft()}
                          onChange={(next) => soulDraft.set(next)}
                          placeholder={t("settings.bots.soulPlaceholder")}
                        />
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)", marginRight: "auto" }}>
                            {t("settings.bots.soulHint")}
                          </Text>
                          <StyledButton
                            label={t("common.cancel")}
                            variant={4}
                            size="sm"
                            onPress={() => {
                              smoothNextLayout()
                              soulingId.set(null)
                            }}
                          />
                          <StyledButton
                            label={savingBotId() === b.id ? t("common.saving") : t("settings.bots.saveSoul")}
                            variant={0}
                            size="sm"
                            disabled={() => savingBotId() === b.id}
                            onPress={() => {
                              savingBotId.set(b.id)
                              saveSoul(b.id, soulDraft())
                            }}
                          />
                        </View>
                      </View>
                      </BelowReveal>
                    </Below>
                  ) : undefined
                }
                right={
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <StyledButton
                      label={t("settings.bots.rename")}
                      variant={4}
                      size="sm"
                      onPress={() => {
                        soulingId.set(null)
                        workdirId.set(null)
                        draft.set(b.name)
                        smoothNextLayout()
                        renamingId.set(b.id)
                      }}
                    />
                    <StyledButton
                      label="Soul"
                      variant={4}
                      size="sm"
                      onPress={() => {
                        renamingId.set(null)
                        workdirId.set(null)
                        soulDraft.set(b.soul ?? "")
                        smoothNextLayout()
                        soulingId.set(b.id)
                        requestSoul(b.id)
                      }}
                    />
                    <StyledButton
                      label={t("settings.bots.workdir")}
                      variant={4}
                      size="sm"
                      onPress={() => {
                        renamingId.set(null)
                        soulingId.set(null)
                        smoothNextLayout()
                        workdirId.set(workdirId() === b.id ? null : b.id)
                      }}
                    />
                    <StyledButton
                      label={b.pinned ? t("settings.bots.unpin") : t("settings.bots.pin")}
                      icon="pin"
                      variant={2}
                      size="sm"
                      disabled={full}
                      onPress={() => props.onTogglePin(b.id)}
                    />
                    <StyledButton
                      label={t("settings.bots.dismiss")}
                      variant={6}
                      size="sm"
                      onPress={() => deletingId.set(b.id)}
                    />
                  </View>
                }
              />
            )
          })}
        </Group>
        <If when={deleting()}>
          {(db) => (
            <AlertDialog
              open={() => deletingId() === db().id}
              onOpenChange={(open) => {
                if (!open) deletingId.set(null)
              }}
              heading={t("settings.bots.dismissHeading", { name: db().name })}
              body={t("settings.bots.dismissBody")}
              cancel={t("common.cancel")}
              confirm={t("settings.bots.dismiss")}
              confirmVariant={5}
              status="danger"
              onConfirm={() => props.onDelete(db().id)}
            />
          )}
        </If>
      </>
    )
}

function AboutSection(props: SettingsProps) {

    return (
      <>
        <View style={{ flexDirection: "column", alignItems: "center", paddingTop: 8, paddingBottom: 8 }}>
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#141414",
            }}
          >
            <Text style={{ fontSize: 32, fontWeight: "600", color: "#fff" }}>P</Text>
          </View>
          <Text style={{ marginTop: 12, fontSize: 21, fontWeight: "600", letterSpacing: -0.2 }}>
            Pally {APP_VERSION}
          </Text>
          <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", textAlign: "center" }}>
            {t("settings.about.tagline")}
          </Text>
        </View>
        <Group
          title={t("settings.about.versionGroup")}
        >
          <Row
            divider={false}
            title={t("settings.about.currentVersion")}
            right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {APP_VERSION}
              </Text>
            }
          />
        </Group>
        <Group title={t("settings.about.licensesGroup")}>
          <Row divider={false} title="lucide" sub={t("settings.about.licenseLucide")} />
          <Row title="LobeHub Icons" sub={t("settings.about.licenseLobehub")} />
          <Row title="GrokBot" sub={t("settings.about.licenseGrokbot")} />
          <Row title="imap / imap-proto" sub={t("settings.about.licenseImap")} />
          <Row title="Leaflet" sub={t("settings.about.licenseLeaflet")} />
          <Row title="OpenStreetMap" sub={t("settings.about.licenseOsm")} />
          <Row title={t("settings.about.licenseSpec")} sub={t("settings.about.licenseSpecSub")} />
          <Row title="nsgo" sub={t("settings.about.licenseNsh")} />
        </Group>
        <Group
          title={t("settings.about.dataGroup")}
        >
          <Row divider={false} title={t("settings.about.storageLocation")} right={
            <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>{t("common.local")}</Text>
          } />
        </Group>
      </>
    )
}

/** 把 "K=V" 多行文本解析成 env / headers 对象；坏行跳过，不猜。 */
function parsePairs(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split("\n")) {
    const i = line.indexOf("=")
    if (i <= 0) continue
    const k = line.slice(0, i).trim()
    const v = line.slice(i + 1).trim()
    if (k) out[k] = v
  }
  return out
}

/** MCP server 配置（设置 → MCP）：列表 + 新增/删除 + 测试连通。
 *  值都写到本机 `<data_dir>/mcp.json`，env / header 的值不回传到界面。 */
function McpSection() {
  const servers = signal<McpServerInfo[]>([])
  const notice = signal("")
  const busy = signal(false)
  const adding = signal(false)
  const name = signal("")
  const mode = signal<"stdio" | "http">("stdio")
  const command = signal("")
  const argsText = signal("")
  const envText = signal("")
  const url = signal("")
  const headersText = signal("")
  // 浏览器（agent-browser）启用块：本机装没装 + 版本（ADR-0027）。
  const browser = signal<{ installed: boolean; version: string | null } | null>(null)
  const browserBusy = signal(false)
  // 桌面（agent-desktop）启用块：装没装 + 版本 + 两个 macOS 权限（ADR-0030）。
  const desktop = signal<{
    installed: boolean
    version: string | null
    permissions: { accessibility: boolean | null; screen_recording: boolean | null }
  } | null>(null)
  const desktopBusy = signal(false)

  const refresh = () => {
    void settingsCall("mcp.list").then((r) => {
      if (r.ok && Array.isArray(r.data)) servers.set(r.data as McpServerInfo[])
      else notice.set(r.error || t("settings.mcp.loadFailed"))
    })
  }
  effect(() => {
    void bridgeReady()
    refresh()
    void settingsCall("browser.status").then((r) => {
      if (r.ok && r.data && typeof r.data === "object") {
        browser.set(r.data as { installed: boolean; version: string | null })
      }
    })
    void settingsCall("desktop.status").then((r) => {
      if (r.ok && r.data && typeof r.data === "object") {
        desktop.set(
          r.data as {
            installed: boolean
            version: string | null
            permissions: { accessibility: boolean | null; screen_recording: boolean | null }
          },
        )
      }
    })
  })

  /** 一键写入 agent-browser 的 MCP 配置（env 钉 Pally 会话名）。
   *  工具集是进程内一次加载：改完要重启 pally serve 才生效（文案里写明）。 */
  const enableBrowser = () => {
    browserBusy.set(true)
    void settingsCall("mcp.save", {
      name: "agent-browser",
      command: "agent-browser",
      args: ["mcp"],
      env: { AGENT_BROWSER_SESSION: "pally" },
      url: null,
      headers: {},
    }).then((r) => {
      browserBusy.set(false)
      if (!r.ok) {
        notice.set(r.error || t("settings.mcp.enableFailed"))
        return
      }
      notice.set(t("settings.mcp.browserEnabledNotice"))
      refresh()
    })
  }
  const enabledBrowser = () => servers().some((s) => s.name === "agent-browser")

  /** 一键写入 agent-desktop 的 MCP 配置（env 钉 Pally 会话名）。生效条件同上。 */
  const enableDesktop = () => {
    desktopBusy.set(true)
    void settingsCall("mcp.save", {
      name: "agent-desktop",
      command: "agent-desktop",
      args: ["mcp"],
      env: { AGENT_DESKTOP_SESSION: "pally" },
      url: null,
      headers: {},
    }).then((r) => {
      desktopBusy.set(false)
      if (!r.ok) {
        notice.set(r.error || t("settings.mcp.enableFailed"))
        return
      }
      notice.set(t("settings.mcp.desktopEnabledNotice"))
      refresh()
    })
  }
  const enabledDesktop = () => servers().some((s) => s.name === "agent-desktop")

  const fillExa = (kind: "stdio" | "http") => {
    name.set("exa")
    mode.set(kind)
    if (kind === "stdio") {
      command.set("npx")
      argsText.set("-y\nexa-mcp-server")
      envText.set("EXA_API_KEY=")
      url.set("")
      headersText.set("")
    } else {
      url.set("https://mcp.exa.ai/mcp")
      headersText.set("")
      command.set("")
      argsText.set("")
      envText.set("")
    }
    adding.set(true)
    notice.set("")
  }

  const save = () => {
    const n = name().trim()
    if (!n) {
      notice.set(t("settings.mcp.nameRequired"))
      return
    }
    const body = mode() === "stdio"
      ? {
          name: n,
          command: command().trim() || null,
          args: argsText().split("\n").map((s) => s.trim()).filter(Boolean),
          env: parsePairs(envText()),
          url: null,
          headers: {},
        }
      : {
          name: n,
          command: null,
          args: [],
          env: {},
          url: url().trim() || null,
          headers: parsePairs(headersText()),
        }
    busy.set(true)
    void settingsCall("mcp.save", body).then((r) => {
      busy.set(false)
      if (!r.ok) {
        notice.set(r.error || t("settings.mcp.saveFailed"))
        return
      }
      notice.set("")
      adding.set(false)
      name.set("")
      command.set("")
      argsText.set("")
      envText.set("")
      url.set("")
      headersText.set("")
      refresh()
    })
  }

  const remove = (n: string) => {
    busy.set(true)
    void settingsCall("mcp.remove", { name: n }).then((r) => {
      busy.set(false)
      notice.set(r.ok ? "" : r.error || t("settings.mcp.removeFailed"))
      refresh()
    })
  }

  const test = (n: string) => {
    notice.set(t("settings.mcp.testing", { name: n }))
    void settingsCall("mcp.test", { name: n }).then((r) => {
      if (!r.ok) {
        notice.set(`${n}：${r.error || t("settings.mcp.connectFailed")}`)
        return
      }
      const tools = (r.data as { tools?: [string, string][] } | undefined)?.tools ?? []
      const preview = tools.length ? `（${tools.slice(0, 3).map((item) => item[0]).join("、")}${tools.length > 3 ? "…" : ""}）` : ""
      notice.set(t("settings.mcp.connectedTools", { name: n, count: tools.length, preview }))
    })
  }

  return (
    <>
      <Group title={t("settings.mcp.serversGroup")}>
        <Each of={servers()} key={(s) => s.name}>
          {(s) => (
            <Row
              title={s().name}
              sub={`${s().transport === "http" ? `HTTP · ${s().url ?? ""}` : `stdio · ${s().command ?? ""} ${(s().args ?? []).join(" ")}`.trim()}${(s().env_keys?.length ?? 0) ? t("settings.mcp.envCount", { count: s().env_keys!.length }) : ""}`}
              right={
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <StyledButton label={t("common.test")} variant={2} size="sm" disabled={() => busy()} onPress={() => test(s().name)} />
                  <StyledButton label={t("common.delete")} variant={4} size="sm" disabled={() => busy()} onPress={() => remove(s().name)} />
                </View>
              }
            />
          )}
        </Each>
        <If when={servers().length === 0}>
          <Row divider={false} title={t("settings.mcp.emptyTitle")} sub={t("settings.mcp.emptySub")} />
        </If>
      </Group>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{notice()}</Text>
      </If>

      <If when={!!browser()}>
        <Group title={t("settings.mcp.browserGroup")}>
          <Row
            divider={false}
            title={t("settings.mcp.browserTitle")}
            sub={
              browser()!.installed
                ? enabledBrowser()
                  ? t("settings.mcp.browserEnabledSub")
                  : t("settings.mcp.browserInstalledSub", { version: browser()!.version ? ` ${browser()!.version}` : "" })
                : t("settings.mcp.browserMissingSub")
            }
            right={
              browser()!.installed ? (
                <StyledButton
                  label={enabledBrowser() ? t("common.enabled") : t("common.enable")}
                  variant={enabledBrowser() ? 2 : 0}
                  size="sm"
                  disabled={() => enabledBrowser() || browserBusy()}
                  onPress={enableBrowser}
                />
              ) : undefined
            }
          />
        </Group>
      </If>

      <If when={!!desktop()}>
        <Group title={t("settings.mcp.desktopGroup")}>
          <Row
            divider={false}
            title={t("settings.mcp.desktopTitle")}
            sub={
              desktop()!.installed
                ? enabledDesktop()
                  ? (() => {
                      const p = desktop()!.permissions
                      const warn =
                        (p.accessibility === false ? t("settings.mcp.desktopPermAccessibility") : "") +
                        (p.screen_recording === false ? t("settings.mcp.desktopPermScreen") : "")
                      return warn
                        ? t("settings.mcp.desktopPermWarn", { warn })
                        : t("settings.mcp.desktopEnabledSub")
                    })()
                  : t("settings.mcp.desktopInstalledSub", { version: desktop()!.version ? ` ${desktop()!.version}` : "" })
                : t("settings.mcp.desktopMissingSub")
            }
            right={
              desktop()!.installed ? (
                <StyledButton
                  label={enabledDesktop() ? t("common.enabled") : t("common.enable")}
                  variant={enabledDesktop() ? 2 : 0}
                  size="sm"
                  disabled={() => enabledDesktop() || desktopBusy()}
                  onPress={enableDesktop}
                />
              ) : undefined
            }
          />
        </Group>
      </If>

      <Group title={t("settings.mcp.addGroup")}>
        <Row
          divider={false}
          title={t("settings.mcp.exaTitle")}
          sub={t("settings.mcp.exaSub")}
          right={
            <View style={{ flexDirection: "row", gap: 6 }}>
              <StyledButton label={t("settings.mcp.stdioTemplate")} variant={2} size="sm" onPress={() => fillExa("stdio")} />
              <StyledButton label={t("settings.mcp.remoteTemplate")} variant={2} size="sm" onPress={() => fillExa("http")} />
            </View>
          }
        />
        <Row
          title={t("settings.mcp.manualAdd")}
          right={<StyledButton label={adding() ? t("common.collapse") : t("common.expand")} variant={2} size="sm" onPress={() => adding.update((v) => !v)} />}
          below={
            <If when={adding()}>
              <Below>
                <View style={{ gap: 10 }}>
                  <Segmented
                    value={mode()}
                    onChange={(v) => mode.set(v)}
                    options={[["stdio", t("settings.mcp.modeStdio")], ["http", t("settings.mcp.modeHttp")]]}
                  />
                  <KitInput value={() => name()} onChange={(v) => name.set(v)} placeholder={t("settings.mcp.namePlaceholder")} />
                  <If when={mode() === "stdio"}>
                    <View style={{ gap: 10 }}>
                      <KitInput value={() => command()} onChange={(v) => command.set(v)} placeholder={t("settings.mcp.commandPlaceholder")} />
                      <KitInput value={() => argsText()} onChange={(v) => argsText.set(v)} placeholder={t("settings.mcp.argsPlaceholder")} multiline />
                      <KitInput value={() => envText()} onChange={(v) => envText.set(v)} placeholder={t("settings.mcp.envPlaceholder")} multiline />
                    </View>
                  </If>
                  <If when={mode() === "http"}>
                    <View style={{ gap: 10 }}>
                      <KitInput value={() => url()} onChange={(v) => url.set(v)} placeholder={t("settings.mcp.urlPlaceholder")} />
                      <KitInput value={() => headersText()} onChange={(v) => headersText.set(v)} placeholder={t("settings.mcp.headersPlaceholder")} multiline />
                    </View>
                  </If>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <StyledButton label={t("common.save")} variant={0} size="sm" disabled={() => busy()} onPress={save} />
                    <StyledButton label={t("common.cancel")} variant={4} size="sm" onPress={() => adding.set(false)} />
                  </View>
                </View>
              </Below>
            </If>
          }
        />
      </Group>
    </>
  )
}

/** 技能（Skill 指令包）：启用的技能指令全局拼进系统提示词。
 *  存储 `<data_dir>/skills.json`；只影响提示词，不授予工具、不改策略。 */
function SkillsSection() {
  const skills = signal<SkillInfo[]>([])
  const notice = signal("")
  const editing = signal<string | null>(null)
  const draftName = signal("")
  const draftBody = signal("")
  const draftEnabled = signal(true)

  const refresh = () => {
    void settingsCall("skills.list").then((r) => {
      if (r.ok && Array.isArray(r.data)) skills.set(r.data as SkillInfo[])
      else notice.set(r.error || t("settings.skills.loadFailed"))
    })
  }
  effect(() => {
    void bridgeReady()
    refresh()
  })

  const startNew = () => {
    editing.set("new")
    draftName.set("")
    draftBody.set("")
    draftEnabled.set(true)
    notice.set("")
  }
  const startEdit = (s: SkillInfo) => {
    editing.set(s.id)
    draftName.set(s.name)
    draftBody.set(s.instructions)
    draftEnabled.set(s.enabled)
    notice.set("")
  }
  const save = () => {
    const n = draftName().trim()
    if (!n) {
      notice.set(t("settings.mcp.nameRequired"))
      return
    }
    const body = {
      id: editing() === "new" ? null : editing(),
      name: n,
      instructions: draftBody(),
      enabled: draftEnabled(),
    }
    void settingsCall("skills.save", body).then((r) => {
      if (!r.ok) {
        notice.set(r.error || t("settings.mcp.saveFailed"))
        return
      }
      editing.set(null)
      notice.set("")
      refresh()
    })
  }
  const toggle = (s: SkillInfo) => {
    void settingsCall("skills.toggle", { id: s.id, enabled: !s.enabled }).then((r) => {
      notice.set(r.ok ? "" : r.error || t("settings.skills.toggleFailed"))
      refresh()
    })
  }
  const remove = (s: SkillInfo) => {
    void settingsCall("skills.remove", { id: s.id }).then((r) => {
      notice.set(r.ok ? "" : r.error || t("settings.mcp.removeFailed"))
      refresh()
    })
  }

  return (
    <>
      <Group title={t("settings.skills.group")}>
        <Each of={skills()} key={(s) => s.id}>
          {(s) => (
            <Row
              title={s().name}
              sub={s().instructions.trim() ? s().instructions.trim().slice(0, 60) : t("settings.skills.emptyInstruction")}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Switch checked={() => s().enabled} onChange={() => toggle(s())} />
                  <StyledButton label={t("common.edit")} variant={2} size="sm" onPress={() => startEdit(s())} />
                  <StyledButton label={t("common.delete")} variant={4} size="sm" onPress={() => remove(s())} />
                </View>
              }
            />
          )}
        </Each>
        <If when={skills().length === 0}>
          <Row
            divider={false}
            title={t("settings.skills.emptyTitle")}
            sub={t("settings.skills.emptySub")}
            right={<StyledButton label={t("common.create")} variant={2} size="sm" onPress={startNew} />}
            onClick={startNew}
          />
        </If>
      </Group>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{notice()}</Text>
      </If>

      <Group title={t("settings.skills.editorGroup")}>
        <Row
          divider={false}
          title={editing() ? t("settings.skills.editTitle") : t("settings.skills.newTitle")}
          right={<StyledButton label={editing() ? t("common.collapse") : t("common.create")} variant={2} size="sm" onPress={() => editing() ? editing.set(null) : startNew()} />}
          below={
            <If when={editing() !== null}>
              <Below>
                <View style={{ gap: 10 }}>
                  <KitInput value={() => draftName()} onChange={(v) => draftName.set(v)} placeholder={t("settings.skills.namePlaceholder")} />
                  <KitInput value={() => draftBody()} onChange={(v) => draftBody.set(v)} placeholder={t("settings.skills.bodyPlaceholder")} multiline />
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.55)" }}>{t("common.enable")}</Text>
                    <Switch checked={() => draftEnabled()} onChange={(v) => draftEnabled.set(v)} />
                  </View>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <StyledButton label={t("common.save")} variant={0} size="sm" onPress={save} />
                    <StyledButton label={t("common.cancel")} variant={4} size="sm" onPress={() => editing.set(null)} />
                  </View>
                </View>
              </Below>
            </If>
          }
        />
      </Group>
    </>
  )
}

function summary(id: SectionId, p: SettingsProps) {
  if (id === "apps")
    return t("settings.summary.apps", { count: connectorApps(platform.os).filter((a) => p.connections()[a]).length })
  if (id === "permissions") return t("settings.summary.permissions")
  if (id === "diagnostics") return t("settings.summary.diagnostics")
  if (id === "bots") return t("settings.summary.bots", { count: p.bots().filter((b) => b.pinned).length })
  if (id === "about") return `v${APP_VERSION}`
  if (id === "approvals") {
    const mode = p.prefs().approvalEmail
    return mode === "always" ? t("settings.summary.approvals.always") : mode === "new" ? t("settings.summary.approvals.new") : t("settings.summary.approvals.never")
  }
  return ""
}

/* ---------- desktop dialog ---------- */

// 桌面设置卡：遮罩 / 居中 / ESC 由画廊 Modal 承载（2026-10-27 起弹窗不走
// 宿主原生窗口），本组件只画卡内两栏布局；关闭走右上角 Kit CloseButton 与
// Modal 的 ESC。
export function SettingsDialog(props: SettingsProps & { onClose: () => void }) {
  const sec = signal<SectionId>("general")
  const planTitle = () =>
    (TIERS.find((tier) => tier.id === effectivePlanFromStatus(props.billingStatus?.())) ?? TIERS[0]!).title

  return (
    <View
      accessibilityLabel={t("settings.title")}
      style={{
        flexDirection: "row",
        height: Math.min(640, Math.max(380, windowSize().height - 48)),
        width: "100%",
        minHeight: 0,
        overflow: "hidden",
        borderRadius: 24,
        backgroundColor: "#fff",
      }}
    >
        <View
          style={{
            width: 240,
            minHeight: 0,
            flexShrink: 0,
            flexDirection: "column",
            borderRightWidth: 1,
            borderRightColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#FAFAF9",
            padding: 12,
          }}
        >
          <Text style={{ paddingHorizontal: 10, paddingBottom: 12, paddingTop: 8, fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.4)" }}>
            {t("settings.title")}
          </Text>
          <View
            onPress={() => sec.set("account")}
            role="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              borderRadius: 12,
              paddingHorizontal: 10,
              paddingVertical: 10,
              marginBottom: 8,
              backgroundColor: sec() === "account" ? "rgba(0,0,0,0.06)" : "transparent",
              ...MOTION_FEEDBACK,
            }}
            hoverStyle={{ backgroundColor: navHoverBg(sec() === "account") }}
            activeStyle={NAV_ACTIVE}
            focusStyle={{ boxShadow: FOCUS_RING }}
          >
            <Initials size={34} name={props.prefs().userName} />
            <View style={{ minWidth: 0 }}>
              <Text style={{ numberOfLines: 1, fontSize: 14.5, fontWeight: "500" }}>
                {props.prefs().userName}
              </Text>
              <Text style={{ numberOfLines: 1, fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                {t("settings.planSubtitle", { plan: planTitle() })}
              </Text>
            </View>
          </View>
          <ScrollShadow style={{ flex: 1, minHeight: 0 }} edge="#FAFAF9" scrollbar={false} contentStyle={{ gap: 3, paddingBottom: 8 }}>
            {SECTIONS.map(({ id, labelKey, icon }) => (
              <View
                onPress={() => sec.set(id)}
                role="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  borderRadius: 12,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  backgroundColor: sec() === id ? "rgba(0,0,0,0.06)" : "transparent",
                  ...MOTION_FEEDBACK,
                }}
                hoverStyle={{ backgroundColor: navHoverBg(sec() === id) }}
                activeStyle={NAV_ACTIVE}
                focusStyle={{ boxShadow: FOCUS_RING }}
              >
                <SoftIcon name={icon} size={30} />
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: sec() === id ? "500" : "400",
                  }}
                >
                  {t(labelKey)}
                </Text>
              </View>
            ))}
          </ScrollShadow>
          <View style={{ flexShrink: 0, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.3)" }}>{`Pally ${APP_VERSION}`}</Text>
          </View>
        </View>
        <View style={{ minWidth: 0, minHeight: 0, flex: 1, flexDirection: "column" }}>
          <View style={{ height: 64, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 32, paddingRight: 16 }}>
            <Text style={{ fontSize: 20, fontWeight: "600", letterSpacing: -0.3 }}>
              {label(sec())}
            </Text>
            <CloseButton label={t("settings.closeLabel")} onPress={props.onClose} />
          </View>
          <ScrollShadow style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 32, paddingBottom: 40, paddingTop: 4, gap: 28 }}>
            <SectionBody id={sec()} p={props} />
          </ScrollShadow>
        </View>
      </View>
  )
}

/* ---------- mobile page ---------- */

export function SettingsPage(props: SettingsProps) {
  const sec = signal<SectionId | null>(null)
  const cur = () => sec()

  // `<If>` 而不是 `if (cur)`：组件体只跑一次，条件必须由信号驱动
  // （COMPAT C-28）。
  return (
    <>
      <If when={cur() !== null}>
        <SettingsDetail p={props} id={cur} onClose={() => sec.set(null)} />
      </If>
      <If when={cur() === null}>
        <SettingsIndex p={props} onOpen={(id) => sec.set(id)} />
      </If>
    </>
  )
}

function SettingsDetail(props: {
  p: SettingsProps
  id: () => SectionId | null
  onClose: () => void
}) {
  const cur = () => props.id() ?? "general"

  return (
      <View style={{ minWidth: 0, minHeight: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
        <View
          style={{
            flexShrink: 0,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
            backgroundColor: "rgba(255,255,255,0.92)",
            backdropFilter: "blur(4px)",
          }}
        >
          <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
            <View
              onPress={props.onClose}
              role="button"
              style={{
                zIndex: 1,
                height: 40,
                flexDirection: "row",
                alignItems: "center",
                gap: 2,
                borderRadius: 999,
                paddingLeft: 4,
                paddingRight: 12,
              }}
            >
              <Icons name="chevron-left" size={24} strokeWidth={2} color="rgba(0,0,0,0.7)" />
              <Text style={{ fontSize: 16, color: "rgba(0,0,0,0.7)" }}>{t("settings.title")}</Text>
            </View>
            {/* 居中标题浮在返回钮之上，但不吃触摸：容器满宽 absolute，
                不加 pointerEvents: none 会把返回钮那一带的按压全截走
                （2026-11-22 排查）。 */}
            <View style={{ position: "absolute", left: 0, right: 0, alignItems: "center", pointerEvents: "none" }}>
              <Text style={{ fontSize: 16.5, fontWeight: "600", letterSpacing: -0.2 }}>
                {label(cur())}
              </Text>
            </View>
          </View>
        </View>
        <ScrollShadow style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 96, gap: 28 }}>
          <SectionBody id={cur()} p={props.p} />
        </ScrollShadow>
      </View>
    )
}

function SettingsIndex(props: { p: SettingsProps; onOpen: (id: SectionId) => void }) {
  return (
    <ScrollShadow style={{ minWidth: 0, minHeight: 0, flex: 1, backgroundColor: "#fff" }} contentStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 96 }}>
      <Text
        style={{
          paddingHorizontal: 4,
          fontSize: 34,
          fontWeight: "600",
          lineHeight: 41,
          letterSpacing: -0.68,
        }}
      >
        {t("settings.title")}
      </Text>
      <View
        onPress={() => props.onOpen("account")}
        role="button"
        style={{
          marginTop: 16,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          borderRadius: 20,
          backgroundColor: "#F4F4F1",
          padding: 16,
        }}
      >
        <Initials size={58} name={liveAccount()?.name?.trim() || props.p.prefs().userName} />
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>
            {liveAccount()?.name?.trim() || props.p.prefs().userName}
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 14, color: "rgba(0,0,0,0.5)" }}>
            {liveAccount()?.email?.trim() || (liveAccount()?.authenticated ? t("settings.account.signedIn") : t("settings.account.local", { email: USER.email }))}
          </Text>
        </View>
        <Icons name="chevron-right" size={18} color="rgba(0,0,0,0.3)" />
      </View>
      <View style={{ marginTop: 24 }}>
        <Group>
          {SECTIONS.map(({ id, labelKey, icon }, i) => (
            <Row
              divider={i === 0 ? false : undefined}
              onClick={() => props.onOpen(id)}
              icon={<SoftIcon name={icon} size={30} />}
              title={t(labelKey)}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 14.5, color: "rgba(0,0,0,0.4)" }}>
                    {summary(id, props.p)}
                  </Text>
                  <Icons name="chevron-right" size={17} color="rgba(0,0,0,0.3)" />
                </View>
              }
            />
          ))}
        </Group>
      </View>
      <Text style={{ marginTop: 32, textAlign: "center", fontSize: 12.5, color: "rgba(0,0,0,0.3)" }}>
        {`Pally ${APP_VERSION}`}
      </Text>
    </ScrollShadow>
  )
}

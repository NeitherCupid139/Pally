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

import { Text, View, effect, signal, type JSX, type ViewStyle } from "nsh"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { Input as KitInput, Select, selectFlat, Switch } from "../../../components/src/kit/kit-forms"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Avatar as KitAvatar, Badge, Card as KitCard } from "../../../components/src/kit/kit-display"
import { Track } from "../../../components/src/kit/kit-feedback"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { AlertDialog, Modal } from "../../../components/src/kit/kit-overlays"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import { Input as MaskedInput } from "nsh/base"
import { platform } from "nsh"
import type { AppId, Bot, Prefs } from "../data"
import { APP_SCOPES, APP_VERSION, APPS, connectorApps, initialsOf, MAX_PINS, USER } from "../data"
import Avatar, { AppTile } from "./Avatar"
import { DiagnosticsSection, PermissionsCenter } from "./AccessDiagnostics"
import SidebarBgPicker from "./SidebarBgPicker"
import { Icons, type IconsName } from "../../../components/src/Icons"
import {
  bridgeCommand,
  bridgeReady,
  connectorError,
  connectorPending,
  connectConnectorViaBrowser,
  openBillingCheckout,
  settingsCall,
  requestSoul,
  saveSoul,
  soulResult,
  type AsrStatus,
  type McpServerInfo,
  type SkillInfo,
} from "../bridge"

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
  | "asr"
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
}

const SECTIONS: {
  id: Exclude<SectionId, "account">
  label: string
  tint: string
  icon: IconsName
}[] = [
  { id: "general", label: "通用", tint: "#8E8E93", icon: "sliders-horizontal" },
  { id: "notifications", label: "通知", tint: "#FF3B30", icon: "bell" },
  { id: "approvals", label: "审批与安全", tint: "#22A355", icon: "shield" },
  { id: "apps", label: "连接器", tint: "#1F6FF2", icon: "plug" },
  { id: "permissions", label: "权限中心", tint: "#7057C8", icon: "shield" },
  { id: "diagnostics", label: "诊断与修复", tint: "#147D76", icon: "circle-question-mark" },
  { id: "mcp", label: "MCP", tint: "#5B54C4", icon: "terminal" },
  { id: "skills", label: "技能", tint: "#B4520F", icon: "layers" },
  { id: "asr", label: "语音识别", tint: "#0E7CC4", icon: "mic" },
  { id: "bots", label: "助理", tint: "#F7953B", icon: "sparkle" },
  { id: "about", label: "关于", tint: "#7C7C86", icon: "circle-question-mark" },
]
const label = (id: SectionId) =>
  id === "account" ? "账户" : SECTIONS.find((s) => s.id === id)!.label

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
      }}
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

function Tile(props: { tint: string; children: JSX.Element }) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 9,
        backgroundColor: props.tint,
      }}
    >
      {props.children}
    </View>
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
        return props.on ? "已授权读取本机 Apple Mail" : "读取 macOS Mail 收件箱（需系统授权）"
      case "calendar":
        return props.on ? "已授权读取今日日程" : "读取 macOS 日历（需系统授权）"
      case "reminders":
        return props.on ? "已授权读取未完成提醒" : "读取 macOS 提醒事项（需系统授权）"
      case "gmail":
        return props.on ? "已连接 Gmail（OAuth / IMAP）" : "浏览器授权或 IMAP 应用专用密码"
      case "outlook":
        return props.on ? "已连接 Outlook（OAuth / IMAP）" : "浏览器授权或 IMAP 应用专用密码"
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
          label={props.on ? "断开" : "连接"}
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

function PinMeter(props: { value: () => number }) {
  // Kit Track 只吃静态 number：以当前值作 key，值变时重挂、挂载时读到的就是最新值。
  const v = props.value()
  return <Track value={v} height={6} />
}

/** 分节派发：`when` 里直接读 `props.id`，切分组时才**挂载**那一节的组件
 *  （`switch (id)` 会在挂载时定死，2026-10-27 前设置左栏点了不换内容就是这个原因）。 */
export function SectionBody(props: { id: SectionId; p: SettingsProps }) {
  return (
    <>
      <If when={props.id === "account"}>
        <AccountSection {...props.p} />
      </If>
      <If when={props.id === "general"}>
        <GeneralSection {...props.p} />
      </If>
      <If when={props.id === "notifications"}>
        <NotificationsSection {...props.p} />
      </If>
      <If when={props.id === "approvals"}>
        <ApprovalsSection {...props.p} />
      </If>
      <If when={props.id === "apps"}>
        <AppsSection {...props.p} />
      </If>
      <If when={props.id === "permissions"}>
        <PermissionsCenter {...props.p} />
      </If>
      <If when={props.id === "diagnostics"}>
        <DiagnosticsSection {...props.p} />
      </If>
      <If when={props.id === "mcp"}>
        <McpSection />
      </If>
      <If when={props.id === "skills"}>
        <SkillsSection />
      </If>
      <If when={props.id === "asr"}>
        <AsrSection />
      </If>
      <If when={props.id === "bots"}>
        <BotsSection {...props.p} />
      </If>
      <If when={props.id === "about"}>
        <AboutSection {...props.p} />
      </If>
    </>
  )
}

/** 设置各组的分节体：都收 `props`（访问器版），挂载后再改偏好也会跟着走。 */
function AccountSection(props: SettingsProps) {
    // 名字可改（写进 prefs，左上角 / 主页问候当场更新）；邮箱是本地占位，
    // 服务端账户（device.* / secret.*）还没有接入，所以只读并说明。
    const editing = signal(false)
    const draft = signal("")
    const startEdit = () => {
      draft.set(props.prefs().userName)
      editing.set(true)
    }
    const save = () => {
      const next = draft().trim()
      if (next) props.setPref("userName", next)
      editing.set(false)
    }
    const pins = () => props.bots().filter((b) => b.pinned).length
    return (
      <>
        <View style={{ flexDirection: "column", alignItems: "center", paddingBottom: 8, paddingTop: 8 }}>
          <Initials size={84} name={props.prefs().userName} />
          <Text style={{ marginTop: 12, fontSize: 21, fontWeight: "600", letterSpacing: -0.2 }}>
            {props.prefs().userName}
          </Text>
          <Text style={{ fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>{USER.email} · 本机账户</Text>
        </View>
        <Group
          title="个人资料"
          footer="名字只改本机显示；账户邮箱由 pally CLI 的 device.* 绑定，尚未接入，所以这里只读。"
        >
          <Row
            divider={false}
            title="名字"
            sub={editing() ? undefined : "左上角与主页问候用的名字"}
            right={
              <If
                when={!editing()}
                else={
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <StyledButton label="取消" variant={4} size="sm" onPress={() => editing.set(false)} />
                    <StyledButton label="保存" variant={0} size="sm" onPress={save} />
                  </View>
                }
              >
                <StyledButton label="修改" variant={2} size="sm" onPress={startEdit} />
              </If>
            }
            below={
              <If when={editing()}>
                <Below>
                  <KitInput
                    value={() => draft()}
                    onChange={(next) => draft.set(next)}
                    placeholder="你的名字"
                  />
                </Below>
              </If>
            }
          />
          <Row
            title="邮箱"
            right={
              <Text style={{ numberOfLines: 1, fontSize: 15, color: "rgba(0,0,0,0.5)" }}>
                {USER.email}
              </Text>
            }
          />
        </Group>
        <Group
          title="套餐"
          footer="额度与用时由 pally CLI 上报；订阅与支付在 Dodo 托管收银台完成，权益由 webhook 回传后生效。"
        >
          <Row
            divider={false}
            title="订阅管理"
            sub="打开收银台完成支付或调整续订"
            right={
              <StyledButton label="打开" variant={2} size="sm" onPress={() => openBillingCheckout()} />
            }
          />
          <Row
            title="Pro"
            sub="$40 / 月 · 按年计费"
            right={<Badge standalone>当前</Badge>}
          />
          <Row
            title="助理"
            sub="已招募"
            right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {props.bots().length} 个
              </Text>
            }
          />
          <Row
            title="置顶位"
            sub={`最多 ${MAX_PINS} 个`}
            right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {pins()} / {MAX_PINS}
              </Text>
            }
            below={
              <Below>
                <PinMeter value={() => pins() / MAX_PINS} />
              </Below>
            }
          />
        </Group>
      </>
    )
}

function GeneralSection(props: SettingsProps) {

    return (
      <>
        <Group
          title="外观"
          footer="深色目前只覆盖部分界面（侧栏、会话、任务），其余仍是浅色，正在逐面板迁移。"
        >
          <Row
            divider={false}
            title="深浅色"
            sub="自动时由平台的浅色 / 深色设置决定"
            right={
              <Segmented
                value={props.prefs().appearance}
                onChange={(v) => props.setPref("appearance", v)}
                options={[
                  ["system", "自动"],
                  ["light", "浅色"],
                  ["dark", "深色"],
                ]}
              />
            }
          />
          <Row
            title="侧栏背景"
            sub="只改左侧栏的底色，主内容区不变"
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
          title="消息"
        >
          <Row
            divider={false}
            title="回车发送"
            sub={
              props.prefs().enterToSend
                ? "Shift + 回车换行"
                : "⌘ + 回车发送，回车换行"
            }
            right={
              <Switch
                checked={() => props.prefs().enterToSend}
                onChange={(v) => props.setPref("enterToSend", v)}
                />
            }
          />
          <Row
            title="提示音"
            sub="助理回复时轻响一声"
            right={
              <Switch
                checked={() => props.prefs().sounds}
                onChange={(v) => props.setPref("sounds", v)}
                />
            }
          />
        </Group>
        <Group
          title="语言与地区"
        >
          <Row
            divider={false}
            title="界面语言"
            right={
              <Select
                secondary
                width={130}
                panelWidth={160}
                sections={selectFlat([
                  { id: "zh-CN", label: "简体中文" },
                  { id: "zh-TW", label: "繁體中文" },
                  { id: "en-US", label: "English" },
                  { id: "ja-JP", label: "日本語" },
                ])}
                selected={() => new Set([props.prefs().language ?? "zh-CN"])}
                onToggle={(id) => props.setPref("language", id)}
              />
            }
          />
          <Row
            title="时区"
            right={
              <Select
                secondary
                width={170}
                panelWidth={210}
                sections={selectFlat([
                  { id: "system", label: "系统时区 (UTC+8)" },
                  { id: "UTC", label: "UTC (UTC+0)" },
                  { id: "America/New_York", label: "纽约 (UTC-5)" },
                  { id: "Europe/London", label: "伦敦 (UTC+0)" },
                  { id: "Asia/Tokyo", label: "东京 (UTC+9)" },
                ])}
                selected={() => new Set([props.prefs().timeZone ?? "system"])}
                onToggle={(id) => props.setPref("timeZone", id)}
              />
            }
          />
        </Group>
        <Group title="帮助">
          <Row
            divider={false}
            title="重看引导"
            sub="重看开场介绍，再走一遍招募助理流程"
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
      <Group title="重置">
        <Row
          divider={false}
          title="清除本机数据…"
          sub="删除全部助理、对话与偏好，回到首次启动的引导"
          onClick={() => confirming.set(true)}
          right={<Icons name="chevron-right" size={17} color="rgba(0,0,0,0.3)" />}
        />
      </Group>
      <AlertDialog
        open={() => confirming()}
        onOpenChange={(open) => {
          if (!open) confirming.set(false)
        }}
        heading="清除全部本机数据？"
        body="所有助理、对话记录、偏好与连接设置会被删除，回到首次启动的引导。本机 pally 的任务历史（~/.pally）不受影响。此操作无法恢复。"
        cancel="取消"
        confirm="清除"
        confirmVariant={5}
        status="danger"
        onConfirm={props.onResetAll}
      />
    </>
  )
}

function NotificationsSection(props: SettingsProps) {

    return (
      <>
        <Group
          title="在这些时候通知我"
        >
          <Row
            divider={false}
            title="有助理需要我"
            sub="登录、审批和提问"
            right={
              <Switch
                checked={() => props.prefs().notifyNeeds}
                onChange={(v) => props.setPref("notifyNeeds", v)}
                />
            }
          />
          <Row
            title="任务完成"
            sub="附上简要结果说明"
            right={
              <Switch
                checked={() => props.prefs().notifyDone}
                onChange={(v) => props.setPref("notifyDone", v)}
                />
            }
          />
        </Group>
        <Group title="每日汇总">
          <Row
            divider={false}
            title="把助理当天做的事合并成一条消息"
            below={
              <Below>
                <Segmented
                  value={props.prefs().digest}
                  onChange={(v) => props.setPref("digest", v)}
                  options={[
                    ["off", "关闭"],
                    ["8am", "8:00"],
                    ["12pm", "12:00"],
                    ["6pm", "18:00"],
                  ]}
                />
              </Below>
            }
          />
        </Group>
        <Group>
          <Row
            divider={false}
            title="免打扰时段"
            sub={`${props.prefs().quietStart} – ${props.prefs().quietEnd}。助理照常干活，只是不打扰你。`}
            right={
              <Switch
                checked={() => props.prefs().quietHours}
                onChange={(v) => props.setPref("quietHours", v)}
                />
            }
            below={
              <Below>
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>从</Text>
                  <Segmented
                    value={props.prefs().quietStart}
                    onChange={(v) => props.setPref("quietStart", v)}
                    options={[
                      ["20:00", "20:00"],
                      ["21:00", "21:00"],
                      ["22:00", "22:00"],
                      ["23:00", "23:00"],
                    ]}
                  />
                  <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>到</Text>
                  <Segmented
                    value={props.prefs().quietEnd}
                    onChange={(v) => props.setPref("quietEnd", v)}
                    options={[
                      ["06:00", "6:00"],
                      ["07:00", "7:00"],
                      ["08:00", "8:00"],
                      ["09:00", "9:00"],
                    ]}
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
        <Group title="发送邮件与消息">
          <Row
            divider={false}
            title="发送前先问我"
            below={
              <Below>
                <Segmented
                  value={props.prefs().approvalEmail}
                  onChange={(v) => props.setPref("approvalEmail", v)}
                  options={[
                    ["always", "每次"],
                    ["new", "新联系人"],
                    ["never", "从不"],
                  ]}
                />
              </Below>
            }
          />
          <Row
            title="撤回时限"
            sub="批准之后，你还有多久能撤回这条消息"
            below={
              <Below>
                <Segmented
                  value={props.prefs().undoWindow}
                  onChange={(v) => props.setPref("undoWindow", v)}
                  options={[
                    ["off", "关闭"],
                    ["30s", "30 秒"],
                    ["10m", "10 分钟"],
                  ]}
                />
              </Below>
            }
          />
        </Group>
        <Group title="花钱">
          <Row
            divider={false}
            title="免确认额度"
            below={
              <Below>
                <Segmented
                  value={props.prefs().spendLimit}
                  onChange={(v) => props.setPref("spendLimit", v)}
                  options={[
                    ["0", "不设"],
                    ["100", "$100 以内"],
                    ["500", "$500 以内"],
                  ]}
                />
              </Below>
            }
          />
        </Group>
        <Group
          title="登录"
        >
          <Row
            divider={false}
            title="使用已保存的密码"
            sub="允许助理自行登录已连接的应用"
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
      connectorError.set("请填写邮箱地址与密码 / 应用专用密码")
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
        <Text style={{ fontSize: 18, fontWeight: "600" }}>{`连接 ${APPS[props.id].name}`}</Text>
        <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.45)" }}>
          「授权」会在浏览器打开官方登录页；登录后点一次「允许」即可，不用填邮箱，也不用抄授权码。
        </Text>
        <Tabs
          size="sm"
          tabs={["浏览器授权", "IMAP 密码"]}
          active={() => tab()}
          onChange={(i) => tab.set(i)}
          width={200}
        />
        <If when={tab() === 0}>
          <Text style={{ fontSize: 12.5, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>
            {awaiting()
              ? "已打开浏览器，等你完成登录并在授权页点「允许」…"
              : "连接成功后邮箱地址会自动填入，不需要手写。"}
          </Text>
        </If>
        <If when={tab() === 1}>
          <View style={{ gap: 8 }}>
            <KitInput value={() => email()} onChange={(v) => email.set(v)} placeholder="邮箱地址" />
            <MaskedInput
              value={password()}
              onChange={({ value }: { value: string }) => password.set(value)}
              placeholder="密码 / 应用专用密码"
              masked
            />
            <KitInput
              value={() => host()}
              onChange={(v) => host.set(v)}
              placeholder="IMAP 服务器（可空，默认按邮箱服务商）"
            />
          </View>
        </If>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <StyledButton
            label={tab() === 0 ? "授权" : "连接"}
            variant={0}
            size="sm"
            disabled={tab() === 0 && awaiting()}
            onPress={() => (tab() === 0 ? connectConnectorViaBrowser(props.id) : connectPassword())}
          />
          <StyledButton label="关闭" variant={4} size="sm" onPress={props.onClose} />
        </View>
      </View>
    </Modal>
  )
}

function AppsSection(props: SettingsProps) {
    // health 是 iOS 壳专属连接器（HealthKit 只在 iOS）：名单由 data.ts 的
    // `connectorApps` 统一追加，应用页与这里共用同一份。断/连走同一
    // connectorConnect/Disconnect 命令（App.setConnection 分流）。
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
          title={`已连接 · ${on().length}`}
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
            title="可用"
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
              heading={`断开 ${APPS[id()].name}？`}
              body="断开后助理不能再读写这个应用，直到你重新连接。"
              cancel="取消"
              confirm="断开"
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
    effect(() => {
      const r = soulResult()
      if (!r || !r.ok) {
        if (r) savingBotId.set(null) // 失败回执：留在编辑器里，让用户重试
        return
      }
      if (savingBotId() === r.botId) {
        savingBotId.set(null)
        // 只收当前还开着的那个编辑器：保存 A 后又点开了 B，A 的回执不关 B。
        if (soulingId() === r.botId) soulingId.set(null)
        return
      }
      if (soulingId() === r.botId && typeof r.content === "string") {
        soulDraft.set(r.content)
      }
    })
    return (
      <>
        <Group
          title={`你的助理 · ${props.bots().length}`}
        >
          {props.bots().map((b, i) => {
            const full = !b.pinned && pinCount() >= MAX_PINS
            return (
              <Row
                divider={i === 0 ? false : undefined}
                icon={<Avatar look={b} size={32} />}
                title={b.name}
                sub={renamingId() === b.id ? undefined : `最近活跃 ${b.time}`}
                below={
                  renamingId() === b.id ? (
                    <Below>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <KitInput
                            value={() => draft()}
                            onChange={(next) => draft.set(next)}
                            placeholder="新名字"
                          />
                        </View>
                        <StyledButton label="取消" variant={4} size="sm" onPress={() => renamingId.set(null)} />
                        <StyledButton
                          label="保存"
                          variant={0}
                          size="sm"
                          onPress={() => {
                            props.onRename(b.id, draft())
                            renamingId.set(null)
                          }}
                        />
                      </View>
                    </Below>
                  ) : soulingId() === b.id ? (
                    <Below>
                      <View style={{ gap: 6 }}>
                        <KitInput
                          multiline
                          value={() => soulDraft()}
                          onChange={(next) => soulDraft.set(next)}
                          placeholder="它是个什么样的助理？说话风格、做事习惯、你希望它记住的原则"
                        />
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)", marginRight: "auto" }}>
                            助理自己也会随你的反馈往这里追加调整
                          </Text>
                          <StyledButton
                            label="取消"
                            variant={4}
                            size="sm"
                            onPress={() => soulingId.set(null)}
                          />
                          <StyledButton
                            label={savingBotId() === b.id ? "保存中…" : "保存 Soul"}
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
                    </Below>
                  ) : undefined
                }
                right={
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <StyledButton
                      label="改名"
                      variant={4}
                      size="sm"
                      onPress={() => {
                        draft.set(b.name)
                        renamingId.set(b.id)
                      }}
                    />
                    <StyledButton
                      label="Soul"
                      variant={4}
                      size="sm"
                      onPress={() => {
                        renamingId.set(null)
                        soulDraft.set(b.soul ?? "")
                        soulingId.set(b.id)
                        requestSoul(b.id)
                      }}
                    />
                    <StyledButton
                      label={b.pinned ? "取消置顶" : "置顶"}
                      icon="pin"
                      variant={2}
                      size="sm"
                      disabled={full}
                      onPress={() => props.onTogglePin(b.id)}
                    />
                    <StyledButton
                      label="解除招募"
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
              heading={`解除招募「${db().name}」？`}
              body="它的对话记录与派发任务会一起删除，无法恢复。"
              cancel="取消"
              confirm="解除招募"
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
            NSH 原生界面 + Rust Agent 运行时（pally CLI）
          </Text>
        </View>
        <Group
          title="版本"
        >
          <Row
            divider={false}
            title="当前版本"
            right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {APP_VERSION}
              </Text>
            }
          />
        </Group>
        <Group title="许可与致谢">
          <Row divider={false} title="lucide" sub="图标几何 · ISC License" />
          <Row title="LobeHub Icons" sub="AI 品牌图标 · MIT" />
          <Row title="GrokBot" sub="头像眼廓与肖像 · MIT · 老A玩AI" />
          <Row title="imap / imap-proto" sub="邮件连接器 · MIT / Apache-2.0" />
          <Row title="Leaflet" sub="地图交互 · BSD-2-Clause" />
          <Row title="OpenStreetMap" sub="地图底图 · © OpenStreetMap contributors" />
          <Row title="设计规格" sub="组件视觉规格对照（颜色 / 尺寸 / 圆角）" />
          <Row title="nsh" sub="Native Shell 运行时与原生元素" />
        </Group>
        <Group
          title="数据"
        >
          <Row divider={false} title="存储位置" right={
            <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>本机</Text>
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
      else notice.set(r.error || "读取 MCP 配置失败")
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
        notice.set(r.error || "启用失败")
        return
      }
      notice.set("已写入配置；重启 pally serve 后浏览器工具生效。")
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
        notice.set(r.error || "启用失败")
        return
      }
      notice.set("已写入配置；重启 pally serve 后桌面工具生效。")
      refresh()
    })
  }
  const enabledDesktop = () => servers().some((s) => s.name === "agent-desktop")
  /** 权限文案：true=已授权、false=未授权、null=未知（agent-desktop 版本不报）。 */
  const permLabel = (v: boolean | null, label: string) =>
    v === null ? "" : v ? "" : `${label}未授权；`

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
      notice.set("请填写名称")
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
        notice.set(r.error || "保存失败")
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
      notice.set(r.ok ? "" : r.error || "删除失败")
      refresh()
    })
  }

  const test = (n: string) => {
    notice.set(`正在测试 ${n} …`)
    void settingsCall("mcp.test", { name: n }).then((r) => {
      if (!r.ok) {
        notice.set(`${n}：${r.error || "连接失败"}`)
        return
      }
      const tools = (r.data as { tools?: [string, string][] } | undefined)?.tools ?? []
      notice.set(`${n}：已连接，提供 ${tools.length} 个工具${tools.length ? `（${tools.slice(0, 3).map((t) => t[0]).join("、")}${tools.length > 3 ? "…" : ""}）` : ""}`)
    })
  }

  return (
    <>
      <Group
        title="MCP 服务器"
        footer="配置写在本机 <data_dir>/mcp.json，与 Claude / Cursor 的 mcpServers 同形。外部工具统一按 R2 判风险，调用时会停在审批闸门；env / header 的值只在 CLI 侧保存，不回传到界面。远程 url 目前仅保存配置，工具连接走 stdio。"
      >
        <Each of={servers()} key={(s) => s.name}>
          {(s) => (
            <Row
              title={s().name}
              sub={`${s().transport === "http" ? `HTTP · ${s().url ?? ""}` : `stdio · ${s().command ?? ""} ${(s().args ?? []).join(" ")}`.trim()}${(s().env_keys?.length ?? 0) ? ` · env ${s().env_keys!.length} 项` : ""}`}
              right={
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <StyledButton label="测试" variant={2} size="sm" disabled={() => busy()} onPress={() => test(s().name)} />
                  <StyledButton label="删除" variant={4} size="sm" disabled={() => busy()} onPress={() => remove(s().name)} />
                </View>
              }
            />
          )}
        </Each>
        <If when={servers().length === 0}>
          <Row divider={false} title="还没有 MCP 服务器" sub="用下面的 Exa 模板或手动添加" />
        </If>
      </Group>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{notice()}</Text>
      </If>

      <If when={!!browser()}>
        <Group title="浏览器">
          <Row
            divider={false}
            title="agent-browser（浏览器自动化）"
            sub={
              browser()!.installed
                ? enabledBrowser()
                  ? "已启用；重启 pally serve 后工具生效"
                  : `已安装${browser()!.version ? ` ${browser()!.version}` : ""} · 启用后助理可在浏览器里执行任务`
                : "未安装：brew install agent-browser（或 npm i -g agent-browser）"
            }
            right={
              browser()!.installed ? (
                <StyledButton
                  label={enabledBrowser() ? "已启用" : "启用"}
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
        <Group title="桌面">
          <Row
            divider={false}
            title="agent-desktop（桌面自动化）"
            sub={
              desktop()!.installed
                ? enabledDesktop()
                  ? (() => {
                      const p = desktop()!.permissions
                      const warn =
                        (p.accessibility === false ? "辅助功能未授权；" : "") +
                        (p.screen_recording === false ? "屏幕录制未授权（画面不可用）；" : "")
                      return warn
                        ? `已启用 · ${warn}系统设置里给 Pally 授权（agent-desktop permissions --guide）`
                        : "已启用；重启 pally serve 后工具生效"
                    })()
                  : `已安装${desktop()!.version ? ` ${desktop()!.version}` : ""} · 启用后助理可操作本机桌面应用（需辅助功能与屏幕录制权限）`
                : "未安装：brew install agent-desktop（或 npm i -g agent-desktop）"
            }
            right={
              desktop()!.installed ? (
                <StyledButton
                  label={enabledDesktop() ? "已启用" : "启用"}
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

      <Group title="添加服务器">
        <Row
          divider={false}
          title="Exa 搜索"
          sub="官方提供 stdio 与远程 HTTP 两种 MCP"
          right={
            <View style={{ flexDirection: "row", gap: 6 }}>
              <StyledButton label="stdio 模板" variant={2} size="sm" onPress={() => fillExa("stdio")} />
              <StyledButton label="远程模板" variant={2} size="sm" onPress={() => fillExa("http")} />
            </View>
          }
        />
        <Row
          title="手动添加"
          right={<StyledButton label={adding() ? "收起" : "展开"} variant={2} size="sm" onPress={() => adding.update((v) => !v)} />}
          below={
            <If when={adding()}>
              <Below>
                <View style={{ gap: 10 }}>
                  <Segmented
                    value={mode()}
                    onChange={(v) => mode.set(v)}
                    options={[["stdio", "stdio（本机进程）"], ["http", "HTTP（远程）"]]}
                  />
                  <KitInput value={() => name()} onChange={(v) => name.set(v)} placeholder="名称（如 exa）" />
                  <If when={mode() === "stdio"}>
                    <View style={{ gap: 10 }}>
                      <KitInput value={() => command()} onChange={(v) => command.set(v)} placeholder="command（如 npx）" />
                      <KitInput value={() => argsText()} onChange={(v) => argsText.set(v)} placeholder="args，每行一个" multiline />
                      <KitInput value={() => envText()} onChange={(v) => envText.set(v)} placeholder="env，每行 K=V（如 EXA_API_KEY=…）" multiline />
                    </View>
                  </If>
                  <If when={mode() === "http"}>
                    <View style={{ gap: 10 }}>
                      <KitInput value={() => url()} onChange={(v) => url.set(v)} placeholder="url（如 https://mcp.exa.ai/mcp）" />
                      <KitInput value={() => headersText()} onChange={(v) => headersText.set(v)} placeholder="headers，每行 K=V" multiline />
                    </View>
                  </If>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <StyledButton label="保存" variant={0} size="sm" disabled={() => busy()} onPress={save} />
                    <StyledButton label="取消" variant={4} size="sm" onPress={() => adding.set(false)} />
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

/** 语音识别（设置 → 语音识别，ADR-0024）：11 家云端 provider，用户自带 Key。
 *  Key 写进 CLI 的 OS Keychain（`asr-api-key:<provider>`），界面只写不读；
 *  音频只发所选服务商。不支持流式的服务商说完后整段转写（壳自动降级）。 */
function AsrSection() {
  const status = signal<AsrStatus | null>(null)
  const notice = signal("")
  const busy = signal(false)
  const editing = signal<string | null>(null)
  const keyText = signal("")
  const modelText = signal("")
  const appIdText = signal("")

  const refresh = () => {
    void settingsCall("asr.status").then((r) => {
      if (r.ok) status.set(r.data as AsrStatus)
      else notice.set(r.error || "读取语音识别配置失败")
    })
  }
  effect(() => {
    void bridgeReady()
    refresh()
  })

  const openEdit = (id: string) => {
    editing.set(id)
    keyText.set("")
    modelText.set("")
    appIdText.set(status()?.app_id ?? "")
    notice.set("")
  }

  const save = (id: string) => {
    const info = status()?.catalog.find((p) => p.id === id)
    if (!info) return
    const key = keyText().trim()
    const model = modelText().trim()
    const appId = appIdText().trim()
    if (info.needs_app_id && !appId) {
      notice.set("火山引擎还需要 App ID（控制台应用页可查）")
      return
    }
    busy.set(true)
    void (async () => {
      if (key) {
        const kr = await settingsCall("asr.key.set", { provider: id, key })
        if (!kr.ok) {
          busy.set(false)
          notice.set(kr.error || "保存密钥失败")
          return
        }
      }
      const r = await settingsCall("asr.config", { provider: id, model, app_id: appId })
      busy.set(false)
      if (!r.ok) {
        notice.set(r.error || "保存失败")
        return
      }
      editing.set(null)
      notice.set("")
      refresh()
    })()
  }

  const clearKey = (id: string) => {
    busy.set(true)
    void settingsCall("asr.key.clear", { provider: id }).then((r) => {
      busy.set(false)
      notice.set(r.ok ? "" : r.error || "清除失败")
      refresh()
    })
  }

  const setActive = (id: string) => {
    busy.set(true)
    void settingsCall("asr.config", { provider: id }).then((r) => {
      busy.set(false)
      notice.set(r.ok ? "" : r.error || "切换失败")
      refresh()
    })
  }

  return (
    <>
      <Group
        title="语音识别"
        footer="录音只发给所选服务商，不落盘、不进日志；API Key 只进本机钥匙串，写完不回显。支持实时的服务商边说边出字，其余说完后整段转写。"
      >
        <Each of={status()?.catalog ?? []} key={(p) => p.id}>
          {(p) => {
            const active = () => status()?.provider === p().id
            return (
              <Row
                title={p().label}
                sub={`${p().key_configured ? "密钥已配置" : "未配置密钥"} · ${p().realtime ? "支持实时" : "录完再转"}`}
                right={
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <If when={active()}>
                      <Badge standalone>使用中</Badge>
                    </If>
                    <If when={!active()}>
                      <StyledButton label="使用" variant={2} size="sm" disabled={() => busy()} onPress={() => setActive(p().id)} />
                    </If>
                    <StyledButton
                      label={editing() === p().id ? "收起" : "配置"}
                      variant={2}
                      size="sm"
                      disabled={() => busy()}
                      onPress={() => (editing() === p().id ? editing.set(null) : openEdit(p().id))}
                    />
                  </View>
                }
                below={
                  <If when={editing() === p().id}>
                    <Below>
                      <View style={{ gap: 10 }}>
                        <MaskedInput
                          value={keyText()}
                          onChange={({ value }: { value: string }) => keyText.set(value)}
                          placeholder="API Key（只写不显）"
                          masked
                        />
                        <KitInput
                          value={() => modelText()}
                          onChange={(v) => modelText.set(v)}
                          placeholder={`模型（留空用 ${p().default_model}）`}
                        />
                        <If when={p().needs_app_id}>
                          <KitInput
                            value={() => appIdText()}
                            onChange={(v) => appIdText.set(v)}
                            placeholder="App ID（火山引擎控制台）"
                          />
                        </If>
                        <View style={{ flexDirection: "row", gap: 6 }}>
                          <StyledButton label="保存" variant={0} size="sm" disabled={() => busy()} onPress={() => save(p().id)} />
                          <If when={p().key_configured}>
                            <StyledButton label="清除密钥" variant={4} size="sm" disabled={() => busy()} onPress={() => clearKey(p().id)} />
                          </If>
                          <StyledButton label="取消" variant={4} size="sm" onPress={() => editing.set(null)} />
                        </View>
                      </View>
                    </Below>
                  </If>
                }
              />
            )
          }}
        </Each>
        <If when={!status()}>
          <Row divider={false} title="读取中…" />
        </If>
      </Group>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{notice()}</Text>
      </If>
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
      else notice.set(r.error || "读取技能失败")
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
      notice.set("请填写名称")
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
        notice.set(r.error || "保存失败")
        return
      }
      editing.set(null)
      notice.set("")
      refresh()
    })
  }
  const toggle = (s: SkillInfo) => {
    void settingsCall("skills.toggle", { id: s.id, enabled: !s.enabled }).then((r) => {
      notice.set(r.ok ? "" : r.error || "切换失败")
      refresh()
    })
  }
  const remove = (s: SkillInfo) => {
    void settingsCall("skills.remove", { id: s.id }).then((r) => {
      notice.set(r.ok ? "" : r.error || "删除失败")
      refresh()
    })
  }

  return (
    <>
      <Group
        title="技能"
        footer="启用中的技能指令会全局拼进系统提示词。只影响模型看到的文字，不授予新工具、不改变风险与审批。指令属于本机数据，不落日志正文。"
      >
        <Each of={skills()} key={(s) => s.id}>
          {(s) => (
            <Row
              title={s().name}
              sub={s().instructions.trim() ? s().instructions.trim().slice(0, 60) : "（空指令）"}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Switch checked={() => s().enabled} onChange={() => toggle(s())} />
                  <StyledButton label="编辑" variant={2} size="sm" onPress={() => startEdit(s())} />
                  <StyledButton label="删除" variant={4} size="sm" onPress={() => remove(s())} />
                </View>
              }
            />
          )}
        </Each>
        <If when={skills().length === 0}>
          <Row
            divider={false}
            title="还没有技能"
            sub="技能从本机 skills.json 读取；新建一段可复用的指令包"
            right={<StyledButton label="新建" variant={2} size="sm" onPress={startNew} />}
            onClick={startNew}
          />
        </If>
      </Group>

      <If when={notice() !== ""}>
        <Text style={{ paddingHorizontal: 4, fontSize: 12.5, color: "rgba(0,0,0,0.55)" }}>{notice()}</Text>
      </If>

      <Group title="新建 / 编辑">
        <Row
          divider={false}
          title={editing() ? "编辑技能" : "新建技能"}
          right={<StyledButton label={editing() ? "收起" : "新建"} variant={2} size="sm" onPress={() => editing() ? editing.set(null) : startNew()} />}
          below={
            <If when={editing() !== null}>
              <Below>
                <View style={{ gap: 10 }}>
                  <KitInput value={() => draftName()} onChange={(v) => draftName.set(v)} placeholder="技能名称" />
                  <KitInput value={() => draftBody()} onChange={(v) => draftBody.set(v)} placeholder="指令内容（会拼进系统提示词）" multiline />
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.55)" }}>启用</Text>
                    <Switch checked={() => draftEnabled()} onChange={(v) => draftEnabled.set(v)} />
                  </View>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <StyledButton label="保存" variant={0} size="sm" onPress={save} />
                    <StyledButton label="取消" variant={4} size="sm" onPress={() => editing.set(null)} />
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
    return `已连接 ${connectorApps(platform.os).filter((a) => p.connections()[a]).length} 个`
  if (id === "permissions") return "应用、设备与共享规则"
  if (id === "diagnostics") return "服务、Relay 与授权状态"
  if (id === "bots") return `已置顶 ${p.bots().filter((b) => b.pinned).length} 个`
  if (id === "notifications")
    return p.prefs().notifyNeeds || p.prefs().notifyDone ? "开" : "关"
  if (id === "about") return `v${APP_VERSION}`
  if (id === "approvals") {
    const mode = p.prefs().approvalEmail
    return mode === "always" ? "每次都问" : mode === "new" ? "仅新联系人" : "宽松"
  }
  return ""
}

/* ---------- desktop dialog ---------- */

// 桌面设置卡：遮罩 / 居中 / ESC 由画廊 Modal 承载（2026-10-27 起弹窗不走
// 宿主原生窗口），本组件只画卡内两栏布局；关闭走右上角 Kit CloseButton 与
// Modal 的 ESC。
export function SettingsDialog(props: SettingsProps & { onClose: () => void }) {
  const sec = signal<SectionId>("general")

  return (
    <View
      accessibilityLabel="设置"
      style={{
        flexDirection: "row",
        height: 660,
        width: "100%",
        overflow: "hidden",
        borderRadius: 24,
        backgroundColor: "#fff",
      }}
    >
        <View
          style={{
            width: 240,
            flexShrink: 0,
            flexDirection: "column",
            borderRightWidth: 1,
            borderRightColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#FAFAF9",
            padding: 12,
          }}
        >
          <Text style={{ paddingHorizontal: 10, paddingBottom: 12, paddingTop: 8, fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.4)" }}>
            设置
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
                Pro 套餐
              </Text>
            </View>
          </View>
          <View style={{ gap: 3 }}>
            {SECTIONS.map(({ id, label, tint, icon }) => (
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
                <Tile tint={tint}>
                  <Icons name={icon} size={16} strokeWidth={2} color="#fff" />
                </Tile>
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: sec() === id ? "500" : "400",
                  }}
                >
                  {label}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ marginTop: "auto", paddingHorizontal: 10, paddingBottom: 4 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.3)" }}>{`Pally ${APP_VERSION}`}</Text>
          </View>
        </View>
        <View style={{ minWidth: 0, flex: 1, flexDirection: "column" }}>
          <View style={{ height: 64, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 32, paddingRight: 16 }}>
            <Text style={{ fontSize: 20, fontWeight: "600", letterSpacing: -0.3 }}>
              {label(sec())}
            </Text>
            <CloseButton label="关闭设置" onPress={props.onClose} />
          </View>
          <ScrollShadow style={{ flex: 1 }} contentStyle={{ paddingHorizontal: 32, paddingBottom: 40, paddingTop: 4, gap: 28 }}>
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
      <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
        <View
          style={{
            flexShrink: 0,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
            backgroundColor: "rgba(255,255,255,0.85)",
            backdropFilter: "blur(10px)",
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
              <Text style={{ fontSize: 16, color: "rgba(0,0,0,0.7)" }}>设置</Text>
            </View>
            <View style={{ position: "absolute", left: 0, right: 0, alignItems: "center" }}>
              <Text style={{ fontSize: 16.5, fontWeight: "600", letterSpacing: -0.2 }}>
                {label(cur())}
              </Text>
            </View>
          </View>
        </View>
        <ScrollShadow style={{ flex: 1 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 96, gap: 28 }}>
          <SectionBody id={cur()} p={props.p} />
        </ScrollShadow>
      </View>
    )
}

function SettingsIndex(props: { p: SettingsProps; onOpen: (id: SectionId) => void }) {
  return (
    <ScrollShadow style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }} contentStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 96 }}>
      <Text
        style={{
          paddingHorizontal: 4,
          fontSize: 34,
          fontWeight: "600",
          lineHeight: 41,
          letterSpacing: -0.68,
        }}
      >
        设置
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
        <Initials size={58} name={props.p.prefs().userName} />
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>
            {props.p.prefs().userName}
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 14, color: "rgba(0,0,0,0.5)" }}>
            {USER.email} · 本机账户
          </Text>
        </View>
        <Icons name="chevron-right" size={18} color="rgba(0,0,0,0.3)" />
      </View>
      <View style={{ marginTop: 24 }}>
        <Group>
          {SECTIONS.map(({ id, label, tint, icon }, i) => (
            <Row
              divider={i === 0 ? false : undefined}
              onClick={() => props.onOpen(id)}
              icon={
                <Tile tint={tint}>
                  <Icons name={icon} size={16} strokeWidth={2} color="#fff" />
                </Tile>
              }
              title={label}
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

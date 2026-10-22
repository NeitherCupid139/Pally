// Settings —— 与 apps/design/src/components/Settings.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - SettingsDialog 的 `hidden md:flex` / SettingsPage 的 `md:hidden`：由 App 按
//   `useIsDesktop()` 二选一渲染（NSH 侧组件本身不感知断点）。
// - `divide-y` 分隔线 → Row 的 `divider` 属性（首行不画）。
// - Group 间距 `mt-7 first:mt-0` → 父容器 `gap`。
// - Escape 关闭走 `nsh/keymap`；`anim-fade` / `anim-sheet` / `anim-slide` 未复刻。
// - 安全区 env() 用固定 padding 近似，真实安全区归宿主壳。

import { Scroll, Text, View, signal, type JSX } from "nsh"
import { keymap } from "nsh/keymap"
import type { AppId, Bot, Prefs } from "../data"
import { APP_USAGE, APPS, MAX_PINS, USER } from "../data"
import { cn } from "../lib"
import Avatar, { AppTile } from "./Avatar"
import { Icon, Spinner, type IconName } from "./Icon"

export type SectionId = "account" | "general" | "notifications" | "approvals" | "apps" | "bots"

export interface SettingsProps {
  prefs: Prefs
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void
  connections: Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
  bots: Bot[]
  onTogglePin: (id: string) => void
  onReplayOnboarding: () => void
}

const SECTIONS: {
  id: Exclude<SectionId, "account">
  label: string
  tint: string
  icon: IconName
}[] = [
  { id: "general", label: "General", tint: "#8E8E93", icon: "sliders" },
  { id: "notifications", label: "Notifications", tint: "#FF3B30", icon: "bell" },
  { id: "approvals", label: "Approvals & safety", tint: "#22A355", icon: "shield" },
  { id: "apps", label: "Connected apps", tint: "#1F6FF2", icon: "plug" },
  { id: "bots", label: "Bots", tint: "#F7953B", icon: "sparkle" },
]
const label = (id: SectionId) =>
  id === "account" ? "Account" : SECTIONS.find((s) => s.id === id)!.label

/* ---------- primitives ---------- */

function Group({
  title,
  footer,
  children,
}: {
  title?: string
  footer?: string
  children: JSX.Element | JSX.Element[]
}) {
  return (
    <View>
      {title && (
        <Text style={{ marginBottom: 8, paddingHorizontal: 4, fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {title}
        </Text>
      )}
      <View style={{ overflow: "hidden", borderRadius: 18, backgroundColor: "#F4F4F1" }}>
        {children}
      </View>
      {footer && (
        <Text style={{ marginTop: 8, paddingHorizontal: 4, fontSize: 12.5, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
          {footer}
        </Text>
      )}
    </View>
  )
}

function Row({
  icon,
  title,
  sub,
  right,
  onClick,
  below,
  divider = true,
}: {
  icon?: JSX.Element
  title: string
  sub?: string
  right?: JSX.Element
  onClick?: () => void
  below?: JSX.Element
  divider?: boolean
}) {
  return (
    <View
      onPress={onClick}
      accessibilityRole={onClick ? "button" : undefined}
      style={{
        width: "100%",
        flexDirection: "column",
        backgroundColor: "transparent",
        borderTopWidth: divider ? 1 : 0,
        borderTopColor: "rgba(0,0,0,0.06)",
      }}
    >
      <View style={{ minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
        {icon}
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 15.5 }}>
            {title}
          </Text>
          {sub && (
            <Text style={{ marginTop: 2, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.5)" }}>
              {sub}
            </Text>
          )}
        </View>
        {right}
      </View>
      {below && <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{below}</View>}
    </View>
  )
}

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <View
      onPress={() => onChange(!checked)}
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      style={{
        position: "relative",
        height: 28,
        width: 46,
        flexShrink: 0,
        borderRadius: 999,
        backgroundColor: checked ? "#22A355" : "rgba(0,0,0,0.15)",
      }}
    >
      <View
        style={{
          position: "absolute",
          top: 3,
          left: checked ? 21 : 3,
          width: 22,
          height: 22,
          borderRadius: 999,
          backgroundColor: "#fff",
          boxShadow: "0 2px 4px rgba(0,0,0,.18)",
          transitionProperty: "left",
          transitionDuration: "200ms",
        }}
      />
    </View>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <View style={{ flexDirection: "row", borderRadius: 11, backgroundColor: "rgba(0,0,0,0.06)", padding: 3 }}>
      {options.map(([v, l]) => (
        <View
          onPress={() => onChange(v)}
          accessibilityRole="button"
          accessibilityState={{ selected: v === value }}
          style={{
            height: 32,
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 9,
            paddingHorizontal: 8,
            backgroundColor: v === value ? "#fff" : "transparent",
            boxShadow: v === value ? "0 1px 3px rgba(0,0,0,.12)" : undefined,
          }}
        >
          <Text style={{ fontSize: 13.5, fontWeight: "500", color: v === value ? "#000" : "rgba(0,0,0,0.55)" }}>
            {l}
          </Text>
        </View>
      ))}
    </View>
  )
}

function Tile({ tint, children }: { tint: string; children: JSX.Element }) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 9,
        backgroundColor: tint,
      }}
    >
      {children}
    </View>
  )
}

function Initials({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        backgroundImage: "linear-gradient(135deg, #d9d6cf, #b9b4aa)",
      }}
    >
      <Text style={{ fontSize: size * 0.36, fontWeight: "600", color: "#fff" }}>
        {USER.initials}
      </Text>
    </View>
  )
}

/* ---------- sections ---------- */

function AppRow({
  app,
  on,
  setConnection,
  divider,
}: {
  app: AppId
  on: boolean
  setConnection: SettingsProps["setConnection"]
  divider?: boolean
}) {
  const busy = signal(false)
  return (
    <Row
      divider={divider}
      icon={<AppTile app={app} size={30} />}
      title={APPS[app].name}
      sub={on ? `Used by ${APP_USAGE[app]}` : "Not connected"}
      right={
        <View
          disabled={busy()}
          onPress={() => {
            if (on) return setConnection(app, false)
            busy.set(true)
            setTimeout(() => {
              setConnection(app, true)
              busy.set(false)
            }, 900)
          }}
          accessibilityRole="button"
          style={{
            height: 32,
            minWidth: 92,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 999,
            paddingHorizontal: 14,
            opacity: busy() ? 0.6 : 1,
            backgroundColor: on ? "#fff" : "#141414",
            boxShadow: on ? "inset 0 0 0 1px rgba(0,0,0,.1)" : undefined,
          }}
        >
          {busy() ? (
            <Spinner size={14} color={on ? "#141414" : "#fff"} />
          ) : (
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: on ? "rgba(0,0,0,0.7)" : "#fff" }}>
              {on ? "Disconnect" : "Connect"}
            </Text>
          )}
        </View>
      }
    />
  )
}

function Meter({ value }: { value: number }) {
  return (
    <View style={{ height: 6, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
      <View
        style={{
          height: "100%",
          borderRadius: 999,
          backgroundColor: "#141414",
          width: `${Math.min(100, value * 100)}%`,
        }}
      />
    </View>
  )
}

export function SectionBody({ id, p }: { id: SectionId; p: SettingsProps }) {
  const { prefs, setPref } = p
  switch (id) {
    case "account":
      return (
        <>
          <View style={{ flexDirection: "column", alignItems: "center", paddingBottom: 8, paddingTop: 8 }}>
            <Initials size={84} />
            <Text style={{ marginTop: 12, fontSize: 21, fontWeight: "600", letterSpacing: -0.2 }}>
              {USER.name}
            </Text>
            <Text style={{ fontSize: 14.5, color: "rgba(0,0,0,0.5)" }}>{USER.email}</Text>
          </View>
          <Group title="Profile">
            <Row divider={false} title="Name" right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>{USER.name}</Text>
            } />
            <Row title="Email" right={
              <Text numberOfLines={1} style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>{USER.email}</Text>
            } />
            <Row title="Time zone" right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>Pacific (PT)</Text>
            } />
          </Group>
          <Group title="Plan" footer="Usage resets on Nov 1.">
            <Row
              divider={false}
              title="Pro"
              sub="$40 / month · billed yearly"
              right={
                <View style={{ borderRadius: 999, backgroundColor: "#141414", paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "#fff" }}>Current</Text>
                </View>
              }
            />
            <Row title="Bots" right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                {p.bots.length} of 10
              </Text>
            } below={<Meter value={p.bots.length / 10} />} />
            <Row title="Computer hours" right={
              <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.5)", fontVariant: ["tabular-nums"] }}>
                38 of 100
              </Text>
            } below={<Meter value={0.38} />} />
          </Group>
        </>
      )
    case "general":
      return (
        <>
          <Group title="Messages">
            <Row
              divider={false}
              title="Send with Enter"
              sub={
                prefs.enterToSend
                  ? "Shift + Enter adds a new line"
                  : "⌘ + Enter sends, Enter adds a new line"
              }
              right={
                <Switch
                  label="Send with Enter"
                  checked={prefs.enterToSend}
                  onChange={(v) => setPref("enterToSend", v)}
                />
              }
            />
            <Row
              title="Sound effects"
              sub="A soft chime when a bot replies"
              right={
                <Switch
                  label="Sound effects"
                  checked={prefs.sounds}
                  onChange={(v) => setPref("sounds", v)}
                />
              }
            />
          </Group>
          <Group title="Language & region">
            <Row divider={false} title="Language" right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>English</Text>
            } />
            <Row title="Bots reply in" right={
              <Text style={{ fontSize: 15, color: "rgba(0,0,0,0.5)" }}>Your writing voice</Text>
            } />
          </Group>
          <Group title="Help">
            <Row
              divider={false}
              title="Replay onboarding"
              sub="See the intro and set up a new bot again"
              onClick={p.onReplayOnboarding}
              right={<Icon name="chevronRight" size={17} color="rgba(0,0,0,0.3)" />}
            />
          </Group>
        </>
      )
    case "notifications":
      return (
        <>
          <Group
            title="Notify me when"
            footer="Bots always wait for you when they need a sign-in or approval. Notifications just make sure you know."
          >
            <Row
              divider={false}
              title="A bot needs me"
              sub="Sign-ins, approvals, and questions"
              right={
                <Switch
                  label="A bot needs me"
                  checked={prefs.notifyNeeds}
                  onChange={(v) => setPref("notifyNeeds", v)}
                />
              }
            />
            <Row
              title="A task finishes"
              sub="With a short summary of what happened"
              right={
                <Switch
                  label="A task finishes"
                  checked={prefs.notifyDone}
                  onChange={(v) => setPref("notifyDone", v)}
                />
              }
            />
          </Group>
          <Group title="Daily digest">
            <Row
              divider={false}
              title="Everything your bots did, in one message"
              below={
                <Segmented
                  value={prefs.digest}
                  onChange={(v) => setPref("digest", v)}
                  options={[
                    ["off", "Off"],
                    ["8am", "8:00 AM"],
                    ["6pm", "6:00 PM"],
                  ]}
                />
              }
            />
          </Group>
          <Group>
            <Row
              divider={false}
              title="Quiet hours"
              sub="10:00 PM – 7:00 AM. Bots keep working, but hold pings."
              right={
                <Switch
                  label="Quiet hours"
                  checked={prefs.quietHours}
                  onChange={(v) => setPref("quietHours", v)}
                />
              }
            />
          </Group>
        </>
      )
    case "approvals":
      return (
        <>
          <Group title="Sending email and messages">
            <Row
              divider={false}
              title="Ask before sending"
              below={
                <Segmented
                  value={prefs.approvalEmail}
                  onChange={(v) => setPref("approvalEmail", v)}
                  options={[
                    ["always", "Always"],
                    ["new", "New contacts"],
                    ["never", "Never"],
                  ]}
                />
              }
            />
            <Row
              title="Undo window"
              sub="Time you have to pull a message back after it's approved"
              below={
                <Segmented
                  value={prefs.undoWindow}
                  onChange={(v) => setPref("undoWindow", v)}
                  options={[
                    ["off", "Off"],
                    ["30s", "30 sec"],
                    ["10m", "10 min"],
                  ]}
                />
              }
            />
          </Group>
          <Group title="Spending" footer="Anything above this limit always waits for your OK.">
            <Row
              divider={false}
              title="Spend without asking"
              below={
                <Segmented
                  value={prefs.spendLimit}
                  onChange={(v) => setPref("spendLimit", v)}
                  options={[
                    ["0", "Never"],
                    ["100", "Up to $100"],
                    ["500", "Up to $500"],
                  ]}
                />
              }
            />
          </Group>
          <Group
            title="Signing in"
            footer="When off, bots hand you the computer to sign in yourself. They never see what you type."
          >
            <Row
              divider={false}
              title="Use saved passwords"
              sub="Let bots sign in to connected apps on their own"
              right={
                <Switch
                  label="Use saved passwords"
                  checked={prefs.autoSignIn}
                  onChange={(v) => setPref("autoSignIn", v)}
                />
              }
            />
          </Group>
        </>
      )
    case "apps": {
      const ids = Object.keys(APPS) as AppId[]
      const on = ids.filter((a) => p.connections[a])
      const off = ids.filter((a) => !p.connections[a])
      return (
        <>
          <Group title={`Connected · ${on.length}`}>
            {on.map((a, i) => (
              <AppRow app={a} on divider={i === 0 ? false : undefined} setConnection={p.setConnection} />
            ))}
          </Group>
          {off.length > 0 && (
            <Group
              title="Available"
              footer="Connecting opens a sign-in on your bot's computer. Your password never leaves it."
            >
              {off.map((a, i) => (
                <AppRow app={a} on={false} divider={i === 0 ? false : undefined} setConnection={p.setConnection} />
              ))}
            </Group>
          )}
        </>
      )
    }
    case "bots": {
      const pinCount = p.bots.filter((b) => b.pinned).length
      return (
        <Group
          title={`Your bots · ${p.bots.length}`}
          footer={`Pinned bots stay at the top of your list. Up to ${MAX_PINS}.`}
        >
          {p.bots.map((b, i) => {
            const disabled = !b.pinned && pinCount >= MAX_PINS
            return (
              <Row
                divider={i === 0 ? false : undefined}
                icon={<Avatar look={b} members={b.members} size={32} />}
                title={b.name}
                sub={
                  b.members
                    ? b.members.map((m) => m.name).join(", ")
                    : `Last active ${b.time}`
                }
                right={
                  <View
                    disabled={disabled}
                    onPress={() => p.onTogglePin(b.id)}
                    accessibilityRole="button"
                    style={{
                      height: 32,
                      flexShrink: 0,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      borderRadius: 999,
                      paddingHorizontal: 12,
                      opacity: disabled ? 0.35 : 1,
                      backgroundColor: b.pinned ? "#141414" : "#fff",
                      boxShadow: b.pinned ? undefined : "inset 0 0 0 1px rgba(0,0,0,.1)",
                    }}
                  >
                    <Icon name="pin" size={14} color={b.pinned ? "#fff" : "rgba(0,0,0,0.65)"} />
                    <Text style={{ fontSize: 13.5, fontWeight: "500", color: b.pinned ? "#fff" : "rgba(0,0,0,0.65)" }}>
                      {b.pinned ? "Pinned" : "Pin"}
                    </Text>
                  </View>
                }
              />
            )
          })}
        </Group>
      )
    }
  }
}

function summary(id: SectionId, p: SettingsProps) {
  if (id === "apps")
    return `${Object.values(p.connections).filter(Boolean).length} connected`
  if (id === "bots") return `${p.bots.filter((b) => b.pinned).length} pinned`
  if (id === "notifications")
    return p.prefs.notifyNeeds || p.prefs.notifyDone ? "On" : "Off"
  if (id === "approvals")
    return p.prefs.approvalEmail === "always"
      ? "Always ask"
      : p.prefs.approvalEmail === "new"
        ? "New contacts"
        : "Relaxed"
  return ""
}

/* ---------- desktop dialog ---------- */

export function SettingsDialog({
  onClose,
  ...p
}: SettingsProps & { onClose: () => void }) {
  const sec = signal<SectionId>("general")
  keymap.bind("escape", onClose)

  return (
    <View
      accessibilityLabel="Settings"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 50,
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
      }}
    >
      <View
        onPress={onClose}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.35)",
          backdropFilter: "blur(3px)",
        }}
      />
      <View
        style={{
          position: "relative",
          flexDirection: "row",
          height: "100%",
          maxHeight: 660,
          width: "100%",
          maxWidth: 880,
          overflow: "hidden",
          borderRadius: 26,
          backgroundColor: "#fff",
          boxShadow: "0 40px 120px -20px rgba(0,0,0,.45)",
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
            Settings
          </Text>
          <View
            onPress={() => sec.set("account")}
            accessibilityRole="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              borderRadius: 12,
              paddingHorizontal: 10,
              paddingVertical: 10,
              marginBottom: 8,
              backgroundColor: sec() === "account" ? "rgba(0,0,0,0.06)" : "transparent",
            }}
          >
            <Initials size={34} />
            <View style={{ minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "500" }}>
                {USER.name}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                Pro plan
              </Text>
            </View>
          </View>
          {SECTIONS.map(({ id, label, tint, icon }) => (
            <View
              onPress={() => sec.set(id)}
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 8,
                backgroundColor: sec() === id ? "rgba(0,0,0,0.06)" : "transparent",
              }}
            >
              <Tile tint={tint}>
                <Icon name={icon} size={16} strokeWidth={2} color="#fff" />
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
          <View style={{ marginTop: "auto", paddingHorizontal: 10, paddingBottom: 4 }}>
            <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.3)" }}>Bots 1.4.0</Text>
          </View>
        </View>
        <View style={{ minWidth: 0, flex: 1, flexDirection: "column" }}>
          <View style={{ height: 64, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 32, paddingRight: 16 }}>
            <Text style={{ fontSize: 20, fontWeight: "600", letterSpacing: -0.3 }}>
              {label(sec())}
            </Text>
            <View
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close settings"
              style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 999 }}
            >
              <Icon name="x" size={19} color="rgba(0,0,0,0.5)" />
            </View>
          </View>
          <Scroll style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 32, paddingBottom: 40, paddingTop: 4, gap: 28 }}>
            <SectionBody id={sec()} p={p} />
          </Scroll>
        </View>
      </View>
    </View>
  )
}

/* ---------- mobile page ---------- */

export function SettingsPage(p: SettingsProps) {
  const sec = signal<SectionId | null>(null)
  const cur = sec()

  if (cur) {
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
              onPress={() => sec.set(null)}
              accessibilityRole="button"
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
              <Icon name="chevronLeft" size={24} strokeWidth={2} color="rgba(0,0,0,0.7)" />
              <Text style={{ fontSize: 16, color: "rgba(0,0,0,0.7)" }}>Settings</Text>
            </View>
            <View style={{ position: "absolute", left: 0, right: 0, alignItems: "center" }}>
              <Text style={{ fontSize: 16.5, fontWeight: "600", letterSpacing: -0.2 }}>
                {label(cur)}
              </Text>
            </View>
          </View>
        </View>
        <Scroll style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 96, gap: 28 }}>
          <SectionBody id={cur} p={p} />
        </Scroll>
      </View>
    )
  }

  return (
    <Scroll style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 96 }}>
      <Text
        style={{
          paddingHorizontal: 4,
          fontSize: 34,
          fontWeight: "600",
          lineHeight: 41,
          letterSpacing: -0.68,
        }}
      >
        Settings
      </Text>
      <View
        onPress={() => sec.set("account")}
        accessibilityRole="button"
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
        <Initials size={58} />
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>
            {USER.name}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>
            {USER.email} · Pro
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color="rgba(0,0,0,0.3)" />
      </View>
      <View style={{ marginTop: 24 }}>
        <Group>
          {SECTIONS.map(({ id, label, tint, icon }, i) => (
            <Row
              divider={i === 0 ? false : undefined}
              onClick={() => sec.set(id)}
              icon={
                <Tile tint={tint}>
                  <Icon name={icon} size={16} strokeWidth={2} color="#fff" />
                </Tile>
              }
              title={label}
              right={
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 14.5, color: "rgba(0,0,0,0.4)" }}>
                    {summary(id, p)}
                  </Text>
                  <Icon name="chevronRight" size={17} color="rgba(0,0,0,0.3)" />
                </View>
              }
            />
          ))}
        </Group>
      </View>
      <Text style={{ marginTop: 32, textAlign: "center", fontSize: 12.5, color: "rgba(0,0,0,0.3)" }}>
        Bots 1.4.0
      </Text>
    </Scroll>
  )
}

export { cn }

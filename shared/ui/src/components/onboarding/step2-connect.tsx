import { Text, View, Image, signal, type JSX } from "nsh"
import { Input } from "nsh/base"
import { StyledButton } from "../../../../components/src/kit/kit"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import Avatar, { AppTile } from "../Avatar"
import { CustomColorPicker } from "../CustomColorPicker"
import { Icons } from "../../../../components/src/Icons"
import type { AppId, Look } from "../../data"
import { APP_SCOPES, APPS, COLORS, TEMPLATES, INITIAL_CONNECTIONS } from "../../data"
import {
  applyModelImport,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../../bridge"
import { TIERS, type TierId, type SubscriptionTier, CHOICES } from "./tiers"
import { FlippableBadgeCard, SIGN_IN_PROVIDERS, PROVIDER_NAME, providerBadge, IMPORT_SOURCES, importSource, type SignInProviderId } from "./badge-card"

// 第 2 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL2(props: {
  accountEmail: () => string
  apps: () => AppId[]
  desktop: boolean
  signIn: import("nsh").Signal<{ provider: SignInProviderId | null; email: string } | null>
  signInNote: () => string
  signOut: () => void
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { desktop, signIn, signOut } = props
  return (
    <>
  <View style={{ gap: 8 }}>
    <Text
      style={{
        fontSize: desktop ? 30 : 24,
        fontWeight: "600",
        lineHeight: desktop ? 36 : 30,
        letterSpacing: -0.8,
        color: "#050505",
      }}
    >
      连接你的应用
    </Text>
    <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
      授权 Pally 读取这些应用的数据（邮件、日历、提醒事项…），它才能替你办事。不连也能继续，随时可以再连。
    </Text>
    <View
      style={{
        marginTop: 14,
        padding: 14,
        borderRadius: 14,
        backgroundColor: "#F7F7F6",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.05)",
        gap: 4,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
        已连接的应用
      </Text>
      <Text style={{ fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
        {props.apps().length}{" "}
        <Text style={{ fontSize: 13, fontWeight: "normal", color: "rgba(0,0,0,0.45)" }}>
          / {CHOICES.length} 个应用已连接
        </Text>
      </Text>
    </View>

    {/* 账号信息卡片：之前那张卡片，放在应用信息下方 */}
    <If when={signIn() !== null}>
      <View
        style={{
          marginTop: 4,
          padding: 14,
          borderRadius: 14,
          backgroundColor: "#F7F7F6",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.05)",
          gap: 6,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          当前登录账户
        </Text>
        <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
          {props.accountEmail()}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{props.signInNote()}</Text>
          <StyledButton label="切换账户" variant={4} size="sm" onPress={signOut} />
        </View>
      </View>
    </If>
  </View>
    </>
  )
}

export function StepR2(props: {
  accountEmail: () => string
  apps: () => AppId[]
  name: import("nsh").Signal<string>
  toggleApp: (id: AppId) => void
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { name, toggleApp } = props
  return (
    <>
  <View style={{ gap: 20 }}>
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
        连接你的应用
      </Text>
      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
        已连接 {props.apps().length} 个应用
      </Text>
    </View>

    {/* 应用卡片清单（SpaceXSI 经典连接账户行布局） */}
    <View style={{ gap: 10 }}>
      <Each of={CHOICES} key={(id) => id}>
        {(id) => {
          const appId = id()
          const isConn = () => props.apps().includes(appId)
          return (
            <View
              onPress={() => toggleApp(appId)}
              role="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 16,
                borderRadius: 16,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: isConn() ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.06)",
                paddingHorizontal: 18,
                paddingVertical: 14,
              }}
            >
              <AppTile app={appId} size={42} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 15, fontWeight: "600", color: "#050505" }}>
                    {APPS[appId].name}
                  </Text>
                </View>
                <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                  已关联 {props.accountEmail()} · {APP_SCOPES[appId]}
                </Text>
              </View>

              {/* SpaceXSI 胶囊状态药丸 */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: isConn() ? "#050505" : "transparent",
                  borderWidth: isConn() ? 0 : 1,
                  borderColor: "rgba(0,0,0,0.12)",
                }}
              >
                <If
                  when={isConn()}
                  else={
                    <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                      + 连接
                    </Text>
                  }
                >
                  <>
                    <Icons name="check" size={13} color="#fff" strokeWidth={2.4} />
                    <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>已连接</Text>
                  </>
                </If>
              </View>
            </View>
          )
        }}
      </Each>
    </View>

    {/* 底部钥匙串安全提示 */}
    <View style={{ marginTop: 8, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <Icons name="lock" size={15} color="rgba(0,0,0,0.45)" />
      <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.45)" }}>
        为了设置和管理统一计划，智能体在本地安全沙箱中读写必要数据。无需单独设置。账户关联是永久性的。
      </Text>
    </View>
  </View>
    </>
  )
}

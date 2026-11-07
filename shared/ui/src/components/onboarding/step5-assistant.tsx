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

// 第 5 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL5(props: {
  desc: import("nsh").Signal<string>
  desktop: boolean
  lk: import("nsh").Signal<Look>
  name: import("nsh").Signal<string>
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { desc, desktop, lk, name } = props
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
      创建您的助理
    </Text>
    <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
      给它一个名字与样子，确认条款后即完成订阅。
    </Text>
    {/* 助理：默认给几款预设（TEMPLATES），下方底栏区域直接摆自定义卡片 */}
    <View style={{ marginTop: 10, gap: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
        助理
      </Text>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {TEMPLATES.map((t) => {
          const active = () => name() === t.name && desc() === t.desc
          return (
            <View
              onPress={() => {
                name.set(t.name)
                desc.set(t.desc)
                lk.set({ entity: t.entity, color: t.color })
              }}
              role="button"
              accessibilityLabel={t.name}
              style={{
                flex: 1,
                minWidth: 0,
                alignItems: "center",
                gap: 6,
                paddingVertical: 10,
                borderRadius: 12,
                backgroundColor: "#fff",
                borderWidth: active() ? 1.5 : 1,
                borderColor: active() ? "#0890ff" : "rgba(0,0,0,0.08)",
              }}
            >
              <Avatar look={{ entity: t.entity, color: t.color }} size={28} animated />
              <Text
                style={{ numberOfLines: 1, fontSize: 12, fontWeight: active() ? "600" : "500", color: "#050505" }}
              >
                {t.name}
              </Text>
            </View>
          )
        })}
      </View>

      <Text style={{ numberOfLines: 2, fontSize: 12, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
        {desc()}
      </Text>
    </View>
  </View>
    </>
  )
}

export function StepR5(props: {
  accountEmail: () => string
  apps: () => AppId[]
  bot: () => { name: string; desc: string; look: Look }
  currentTier: () => SubscriptionTier
  desktop: boolean
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { bot, desktop } = props
  return (
    <>
  <View style={{ gap: 24 }}>
    <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
      创建您的助理
    </Text>

    {/* SpaceXSI 原版复刻：可以 3D 翻转的专属工牌卡片（FlippableBadgeCard） */}
    <FlippableBadgeCard
      tier={props.currentTier()}
      email={props.accountEmail()}
      bot={{ ...bot().look, name: bot().name, desc: bot().desc }}
      apps={props.apps()}
      desktop={desktop}
    />
  </View>
    </>
  )
}

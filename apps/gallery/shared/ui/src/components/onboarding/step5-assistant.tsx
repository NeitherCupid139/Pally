import { Text, View } from "nsgo"
import type { AppId, Look } from "../../data"
import type { SubscriptionTier } from "./tiers"
import { FlippableBadgeCard } from "./badge-card"

// 第 5 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL5(props: { desktop: boolean }) {
  // 纯展示块：块内不建信号；标题区只留这一步的说明。
  const { desktop } = props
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
    <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#fff" }}>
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

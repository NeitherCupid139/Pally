// onboarding/badge-card.tsx —— 登录方式素材与 3D 翻转工牌卡（自 Onboarding.tsx 拆出，纯搬移）。

import { Text, View, Image, createAnimatedValue, signal, type JSX } from "nsgo"
import { brandSvg } from "../../asset-registry"
import Avatar from "../Avatar"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import type { AgentIconName } from "../../../../components/src/agent-icon"
import { StyledButton } from "../../../../components/src/kit/kit"
import { TIERS, type SubscriptionTier, CHOICES } from "./tiers"
import type { AppId, Look } from "../../data"
import { t } from "../../i18n"

export type SignInProviderId = "google" | "microsoft" | "github"

/** 登录方式（第 1 步左栏）：三家第三方 OAuth（不做邮箱口令登录）。
 *  点击后由宿主发起 CLI 设备授权码登录，账户事实来自 `/v1/account/session`。 */
export const SIGN_IN_PROVIDERS: {
  id: SignInProviderId
  label: string
}[] = [
  { id: "google", get label() { return t("ob.signInWith", { provider: "Google" }) } },
  { id: "microsoft", get label() { return t("ob.signInWith", { provider: "Microsoft" }) } },
  { id: "github", get label() { return t("ob.signInWith", { provider: "GitHub" }) } },
]

export const PROVIDER_NAME: Record<SignInProviderId, string> = {
  google: "Google",
  microsoft: "Microsoft",
  github: "GitHub",
}

/** 三家的品牌徽标（Google / Microsoft 使用官方矢量标，GitHub 使用品牌矢量标；
 *  svg 资源经 asset-registry 读本 app 的注册）。 */
export const providerBadge = (
  p: (typeof SIGN_IN_PROVIDERS)[number],
  opts?: { color?: string | (() => string); size?: number },
) => {
  const svg = brandSvg(p.id)
  const size = opts?.size ?? 20
  return (
    <View style={{ width: size + 2, height: size + 2, alignItems: "center", justifyContent: "center" }}>
      {svg ? (
        <Image src={svg} style={{ width: size, height: size }} />
      ) : (
        <Icons
          name="github"
          size={size}
          color={typeof opts?.color === "function" ? opts.color() : (opts?.color ?? "#050505")}
        />
      )}
    </View>
  )
}

/** 本机 Agent 源的图标：有品牌标的用 AGENT_ICONS 的 path 数据，其余回落字母徽标。 */
export const IMPORT_SOURCES: Record<string, { mono: string; color: string; icon?: AgentIconName }> = {
  pi: { mono: "π", color: "#1F6FF2", icon: "pi" },
  opencode: { mono: "OC", color: "#111111", icon: "opencode" },
  codex: { mono: "CX", color: "#8B5CF6", icon: "codex" },
}
export const importSource = (source: string) =>
  IMPORT_SOURCES[source.toLowerCase()] ?? {
    mono: source.slice(0, 2).toUpperCase(),
    color: "#6B7280",
  }

/** SpaceXSI 风格的 3D 翻转工牌卡片（FlippableBadgeCard）。
 *  正面：深海蓝经典工牌，显示自定义助理 Avatar、姓名、职能与工号；
 *  反面：白底，显示方案名与已连接应用；
 *  支持点击整卡进行 3D 翻转。 */
export function FlippableBadgeCard(props: {
  tier: SubscriptionTier
  email: string
  bot: { name: string; desc: string } & Look
  apps: AppId[]
  desktop: boolean
}) {
  const flipped = signal(false)
  const flipAnim = createAnimatedValue(0)

  const toggle = () => {
    const next = !flipped()
    flipped.set(next)
    void flipAnim.spring(next ? 180 : 0, { stiffness: 90, damping: 14 })
  }

  const rotFront = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ["0deg", "180deg"],
  })
  const rotBack = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ["180deg", "360deg"],
  })

  const cardW = props.desktop ? 380 : 340
  const cardH = 490

  return (
    <View style={{ alignItems: "center", width: "100%", maxWidth: cardW, alignSelf: "center" }}>
      {/* 3D 翻转卡片容器 */}
      <View
        onPress={toggle}
        role="button"
        accessibilityLabel={t("ob.badgeFlipA11y")}
        style={{
          width: cardW,
          height: cardH,
          cursor: "pointer",
          position: "relative",
        }}
      >
        {/* 正面：SpaceXSI 经典深海蓝工牌面 */}
        <View
          style={{
            pointerEvents: flipped() ? "none" : "auto",
            position: "absolute",
            left: 0,
            top: 0,
            width: cardW,
            height: cardH,
            borderRadius: 32,
            overflow: "hidden",
            backgroundColor: "#0b4a8c",
            backgroundImage: "linear-gradient(160deg, #0e5aa7 0%, #0b4a8c 50%, #062b54 100%)",
            backfaceVisibility: "hidden",
            transform: [{ perspective: 1400 }, { rotateY: rotFront }],
            boxShadow:
              "0 24px 48px -12px rgba(11,74,140,0.4), 0 0 0 1px rgba(255,255,255,0.14) inset",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 28,
            alignItems: "center",
          }}
        >
          {/* 顶栏：方案名 + 账户 */}
          <View style={{ alignItems: "center", gap: 6, width: "100%" }}>
            <Text style={{ fontSize: 32, fontWeight: "700", color: "#fff", letterSpacing: -0.6 }}>
              {props.tier.title}
            </Text>
            <Text style={{ fontSize: 16, color: "rgba(255,255,255,0.7)", letterSpacing: -0.2 }}>
              {props.email}
            </Text>
          </View>

          {/* 中间：助理头像与信息 */}
          <View style={{ alignItems: "center", gap: 10, width: "100%" }}>
            <View style={{ position: "relative", alignItems: "center", justifyContent: "center" }}>
              <View
                style={{
                  position: "absolute",
                  width: 100,
                  height: 100,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.18)",
                  opacity: 0.45,
                  filter: "blur(20px)",
                }}
              />
              <Avatar look={props.bot} size={72} animated />
            </View>
            <Text style={{ fontSize: 21, fontWeight: "700", color: "#fff", letterSpacing: -0.3 }}>
              {props.bot.name}
            </Text>
            <Text
              style={{ numberOfLines: 2, fontSize: 13,
                lineHeight: 18,
                color: "rgba(255,255,255,0.8)",
                textAlign: "center",
                paddingHorizontal: 12,
              }}
            >
              {props.bot.desc}
            </Text>
          </View>

          {/* 底部：工牌标 */}
          <View style={{ width: "100%", alignItems: "center" }}>
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.1)",
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.6)", letterSpacing: 0.8 }}>
                {t("ob.badgeNo")}
              </Text>
            </View>
          </View>
        </View>

        {/* 反面：SpaceXSI 经典白底权益面 */}
        <View
          style={{
            pointerEvents: flipped() ? "auto" : "none",
            position: "absolute",
            left: 0,
            top: 0,
            width: cardW,
            height: cardH,
            borderRadius: 32,
            overflow: "hidden",
            backgroundColor: "#fff",
            backfaceVisibility: "hidden",
            transform: [{ perspective: 1400 }, { rotateY: rotBack }],
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.1)",
            boxShadow: "0 24px 48px -12px rgba(0,0,0,0.12)",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: 24,
          }}
        >
          {/* 顶栏 */}
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 22, fontWeight: "700", color: "#050505" }}>
              {t("ob.badgePlan", { tier: props.tier.title })}
            </Text>
          </View>

          {/* 底部：已连接应用数 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: "rgba(0,0,0,0.06)",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {props.apps.slice(0, 4).map((a) => (
                <AppTile app={a} size={22} />
              ))}
              <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.5)" }}>
                {t("ob.badgeAppsCount", { count: props.apps.length })}
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: "#22A355", fontWeight: "600" }}>
              {t("ob.badgeLocalFirst")}
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}

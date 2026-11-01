// onboarding/badge-card.tsx —— 登录方式素材与 3D 翻转工牌卡（自 Onboarding.tsx 拆出，纯搬移）。

import { Text, View, Image, createAnimatedValue, signal, type JSX } from "nsh"
import googleSvg from "../../assets/brands/google.svg"
import microsoftSvg from "../../assets/brands/microsoft.svg"
import outlookSvg from "../../assets/brands/outlook.svg"
import Avatar from "../Avatar"
import { AppTile } from "../Avatar"
import { Icons } from "../../../../components/src/Icons"
import { StyledButton } from "../../../../components/src/kit/kit"
import { TIERS, type SubscriptionTier, CHOICES } from "./tiers"
import type { AppId, Look } from "../../data"

export type SignInProviderId = "google" | "microsoft" | "github"

/** 登录方式（第 1 步左栏）：只留三家第三方（不做邮箱口令登录——可被滥用）。
 *  注：本机目前没有 OAuth / 票据链路（CLI 侧无 auth 端点，apps/server 票据未接），
 *  所以点一下先落一份 mock 账户把流程跑通；接上真票据后只换 `mockEmail` 的来源。 */
export const SIGN_IN_PROVIDERS: {
  id: SignInProviderId
  label: string
  mockEmail: string
}[] = [
  { id: "google", label: "使用 Google 登录", mockEmail: "creedchung@gmail.com" },
  { id: "microsoft", label: "使用 Microsoft 登录", mockEmail: "creedchung@outlook.com" },
  { id: "github", label: "使用 GitHub 登录", mockEmail: "creedchung@users.noreply.github.com" },
]

export const PROVIDER_NAME: Record<SignInProviderId, string> = {
  google: "Google",
  microsoft: "Microsoft",
  github: "GitHub",
}

export const BRAND_SVGS: Partial<Record<string, typeof googleSvg>> = {
  google: googleSvg,
  microsoft: microsoftSvg,
  outlook: outlookSvg,
}

/** 三家的品牌徽标（Google / Microsoft 使用官方矢量标，GitHub 使用品牌矢量标）。 */
export const providerBadge = (p: (typeof SIGN_IN_PROVIDERS)[number]) => {
  const svg = BRAND_SVGS[p.id]
  return (
    <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
      {svg ? (
        <Image src={svg} style={{ width: 20, height: 20 }} />
      ) : (
        <Icons name="github" size={20} color="#050505" />
      )}
    </View>
  )
}

/** 本机 Agent 源的图标：没有品牌标可引，用字母徽标兜底（与登录方式那排同口径）。 */
export const IMPORT_SOURCES: Record<string, { mono: string; color: string }> = {
  pi: { mono: "π", color: "#1F6FF2" },
  opencode: { mono: "OC", color: "#111111" },
  codex: { mono: "CX", color: "#8B5CF6" },
}
export const importSource = (source: string) =>
  IMPORT_SOURCES[source.toLowerCase()] ?? {
    mono: source.slice(0, 2).toUpperCase(),
    color: "#6B7280",
  }

/** SpaceXSI 风格的 3D 翻转工牌卡片（FlippableBadgeCard）。
 *  正面：深海蓝经典工牌，显示自定义助理 Avatar、姓名、职能、工号与产品矩阵；
 *  反面：白底权益卡，显示具体套餐核心权益清单与已连接应用；
 *  支持点击整卡进行 3D 翻转。 */
export function FlippableBadgeCard(props: {
  tier: SubscriptionTier
  email: string
  bot: { name: string; desc: string; color: string; shape: Look["shape"]; face: Look["face"] }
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
        accessibilityLabel="点击翻转工牌卡片"
        style={{
          width: cardW,
          height: cardH,
          cursor: "pointer",
          position: "relative",
        }}
      >
        {/* 正面：SpaceXSI 经典深海蓝工牌面 */}
        <View
          pointerEvents={flipped() ? "none" : "auto"}
          style={{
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
                  backgroundColor: props.bot.color,
                  opacity: 0.45,
                  filter: "blur(20px)",
                }}
              />
              <Avatar look={props.bot} size={72} />
            </View>
            <Text style={{ fontSize: 21, fontWeight: "700", color: "#fff", letterSpacing: -0.3 }}>
              {props.bot.name}
            </Text>
            <Text
              numberOfLines={2}
              style={{
                fontSize: 13,
                lineHeight: 18,
                color: "rgba(255,255,255,0.8)",
                textAlign: "center",
                paddingHorizontal: 12,
              }}
            >
              {props.bot.desc}
            </Text>
          </View>

          {/* 底部：终极 AI 订阅 + 图标行 + 工牌标 */}
          <View style={{ width: "100%", gap: 14, alignItems: "center" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, width: "100%" }}>
              <View style={{ height: 1, flex: 1, backgroundColor: "rgba(255,255,255,0.18)" }} />
              <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", fontWeight: "500" }}>
                终极 AI 订阅
              </Text>
              <View style={{ height: 1, flex: 1, backgroundColor: "rgba(255,255,255,0.18)" }} />
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              {[
                { icon: "bot" as const, name: "Grok" },
                { icon: "square-terminal" as const, name: "Cursor" },
                { icon: "sparkle" as const, name: "Pally" },
                { icon: "shield" as const, name: "Sandbox" },
              ].map(({ icon }) => (
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 999,
                    backgroundColor: "rgba(255,255,255,0.12)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icons name={icon} size={18} color="#fff" />
                </View>
              ))}
            </View>

            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 3,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.1)",
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.6)", letterSpacing: 0.8 }}>
                NO. 0001 · 专属工牌
              </Text>
            </View>
          </View>
        </View>

        {/* 反面：SpaceXSI 经典白底权益面 */}
        <View
          pointerEvents={flipped() ? "auto" : "none"}
          style={{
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
          <View style={{ alignItems: "center", gap: 4 }}>
            <Text style={{ fontSize: 22, fontWeight: "700", color: "#050505" }}>
              {props.tier.title} 方案
            </Text>
            <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
              权益在全部三个平台上通用
            </Text>
          </View>

          {/* 3 张权益卡 */}
          <View style={{ gap: 10 }}>
            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="circle-check" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  一个账户畅享 Cursor、Grok 和 Pally
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                在全部三个平台上使用同一登录方式
              </Text>
            </View>

            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="lock" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  您的数据始终归您所有
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                您的对话、项目和设置都将保留在新账户中。
              </Text>
            </View>

            <View
              style={{
                borderRadius: 16,
                backgroundColor: "#F8F8F7",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.04)",
                padding: 12,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="sparkles" size={16} color="#0890ff" />
                <Text style={{ fontSize: 13.5, fontWeight: "600", color: "#050505" }}>
                  其他 AI 模型单独计费
                </Text>
              </View>
              <Text style={{ paddingLeft: 24, fontSize: 12, color: "rgba(0,0,0,0.5)", lineHeight: 16 }}>
                Opus 和 GPT 等第三方模型可在空间中按用量单独计费。
              </Text>
            </View>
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
                等 {props.apps.length} 个应用
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: "#22A355", fontWeight: "600" }}>
              ✓ 本地优先
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}

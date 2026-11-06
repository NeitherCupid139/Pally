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
  type AccountLoginPrompt,
} from "../../bridge"
import { TIERS, type TierId, type SubscriptionTier, CHOICES } from "./tiers"
import { FlippableBadgeCard, SIGN_IN_PROVIDERS, PROVIDER_NAME, providerBadge, IMPORT_SOURCES, importSource, type SignInProviderId } from "./badge-card"
import type { Signal } from "nsh"

// 第 1 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL1(props: {
  accountEmail: () => string
  desktop: boolean
  signIn: Signal<{ provider: SignInProviderId | null; email: string } | null>
  signInWith: (id: SignInProviderId) => void
  pending: () => boolean
  error: () => string | null
  prompt: () => AccountLoginPrompt | null
  onReopen: () => void
  onCancel: () => void
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { desktop, signIn, signInWith } = props
  return (
    <>
  <View style={{ flex: 1, gap: 8 }}>
    <Text
      style={{
        fontSize: desktop ? 30 : 24,
        fontWeight: "600",
        lineHeight: desktop ? 36 : 30,
        letterSpacing: -0.8,
        color: "#050505",
      }}
    >
      你好！我是Pally
    </Text>
    <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
      先让我认识一下你，不愿意的话跳过就行
    </Text>

    {/* 登录方式直接平铺（登录后该按钮改标「已登录」且高亮；无卡片）
        占满标题之下的剩余高度并垂直居中，三颗按钮落在左栏视觉中心 */}
    <View style={{ flex: 1, justifyContent: "center", gap: 12 }}>
      <View style={{ gap: 8 }}>
        <Each of={SIGN_IN_PROVIDERS} key={(p) => p.id}>
          {(p) => {
            const provider = p()
            const active = () => signIn()?.provider === provider.id
            return (
              <If
                when={props.pending()}
                else={
                  <StyledButton
                    variant={active() ? 2 : 3}
                    size="lg"
                    stretch
                    disabled={() => props.pending()}
                    label={active() ? `${PROVIDER_NAME[provider.id]} · 已登录` : provider.label}
                    contentWidth={180}
                    lead={providerBadge(provider)}
                    onPress={() => signInWith(provider.id)}
                  />
                }
              >
                <StyledButton
                  variant={active() ? 2 : 3}
                  size="lg"
                  stretch
                  disabled={() => props.pending()}
                  label="在浏览器中完成登录…"
                  contentWidth={180}
                  lead={providerBadge(provider)}
                  onPress={() => signInWith(provider.id)}
                />
              </If>
            )
          }}
        </Each>
      </View>
      <If when={signIn() !== null}>
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)", textAlign: "center" }}>
          {props.accountEmail()}
        </Text>
      </If>
      <If when={props.pending()}>
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)", textAlign: "center" }}>
            已在浏览器打开 Pally 登录页；完成授权后自动继续。
          </Text>
          <If when={props.prompt() !== null}>
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
              <StyledButton label="重新打开浏览器" variant={3} size="sm" onPress={props.onReopen} />
              <StyledButton label="取消登录" variant={4} size="sm" onPress={props.onCancel} />
            </View>
          </If>
        </View>
      </If>
      <If when={props.error() !== null}>
        <Text style={{ fontSize: 12.5, color: "#B42318", textAlign: "center" }}>
          {props.error() ?? ""}
        </Text>
      </If>
    </View>
  </View>
    </>
  )
}

export function StepR1(props: {
  agreeTerms: import("nsh").Signal<boolean>
  agreeThirdParty: import("nsh").Signal<boolean>
  agreeUpdates: import("nsh").Signal<boolean>
  name: import("nsh").Signal<string>
  paneH: { (v: number): void; (): number }
  panePadV: () => number
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { agreeTerms, agreeThirdParty, agreeUpdates, name, paneH, panePadV } = props
  return (
    <>
  <View
    style={{
      // 内容比视口矮时撑满视口：上段在视口里居中，条款卡片贴底
      minHeight: paneH() > 0 ? Math.max(0, paneH() - panePadV() * 2) : undefined,
      justifyContent: "space-between",
      gap: 24,
    }}
  >
    <View style={{ flex: 1, justifyContent: "center", gap: 24 }}>
    <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#050505" }}>
      使用方式
    </Text>

    <View style={{ gap: 14 }}>
      {/* Step Card 1 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 16,
          borderRadius: 18,
          backgroundColor: "#fff",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.08)",
          padding: 20,
        }}
      >
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 999,
            backgroundColor: "#050505",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>1</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
            连接你的应用
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
            授权 Cursor、Grok、邮件、日历、提醒事项、便签等应用，Pally 才能替你读日程、起草邮件（视你的情况而定）。
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {["Grok", "Cursor", "邮件", "日历", "提醒事项", "便签"].map((t) => (
              <View
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: "#F4F4F1",
                }}
              >
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Step Card 2 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 16,
          borderRadius: 18,
          backgroundColor: "#fff",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.08)",
          padding: 20,
        }}
      >
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 999,
            backgroundColor: "#050505",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>2</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
            选择新的价格方案
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
            你可以将其与当前方案进行比较，查看更新后的权益，并进一步了解增加的用量。
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {["Free", "Go", "Plus", "Max", "一键导入密钥"].map((t) => (
              <View
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: "#F4F4F1",
                }}
              >
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Step Card 3 */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 16,
          borderRadius: 18,
          backgroundColor: "#fff",
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.08)",
          padding: 20,
        }}
      >
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 999,
            backgroundColor: "#050505",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "600" }}>3</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#050505" }}>
            即刻使用全套产品
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 21, color: "rgba(0,0,0,0.55)" }}>
            一个控制台、一个账户，即可使用终极 AI 订阅中的所有产品和功能。
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {["终极 AI 订阅", "安全沙箱", "零越权", "钥匙串硬件密封"].map((t) => (
              <View
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: "#F4F4F1",
                }}
              >
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
    </View>

    {/* 订阅条款同意（原来在第 5 步，现挪到第一页右侧区域底部） */}
    <View
      style={{
        borderRadius: 20,
        backgroundColor: "#fff",
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.08)",
        padding: 20,
        gap: 14,
      }}
    >
      <View
        onPress={() => agreeTerms.update((v) => !v)}
        role="checkbox"
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
      >
        <View
          style={{
            marginTop: 2,
            width: 18,
            height: 18,
            borderRadius: 5,
            backgroundColor: agreeTerms() ? "#050505" : "#fff",
            borderWidth: agreeTerms() ? 0 : 1.5,
            borderColor: "rgba(0,0,0,0.25)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {agreeTerms() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
          我同意 订阅条款、Pally 消费者服务条款、隐私政策 和 Cookie 政策，并同意订阅将自动续订，直至您取消。可随时取消。
        </Text>
      </View>

      <View
        onPress={() => agreeThirdParty.update((v) => !v)}
        role="checkbox"
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
      >
        <View
          style={{
            marginTop: 2,
            width: 18,
            height: 18,
            borderRadius: 5,
            backgroundColor: agreeThirdParty() ? "#050505" : "#fff",
            borderWidth: agreeThirdParty() ? 0 : 1.5,
            borderColor: "rgba(0,0,0,0.25)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {agreeThirdParty() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
          我了解 Cursor 与 Pally 中的第三方模型（例如 Claude、GPT）将按使用量单独计费，不包含在月度或年度价格中。
        </Text>
      </View>

      <View
        onPress={() => agreeUpdates.update((v) => !v)}
        role="checkbox"
        style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}
      >
        <View
          style={{
            marginTop: 2,
            width: 18,
            height: 18,
            borderRadius: 5,
            backgroundColor: agreeUpdates() ? "#050505" : "#fff",
            borderWidth: agreeUpdates() ? 0 : 1.5,
            borderColor: "rgba(0,0,0,0.25)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {agreeUpdates() && <Icons name="check" size={12} color="#fff" strokeWidth={3} />}
        </View>
        <Text style={{ flex: 1, fontSize: 13.5, lineHeight: 20, color: "rgba(0,0,0,0.7)" }}>
          接收有关新功能的邮件与系统通知更新。
        </Text>
      </View>
    </View>
  </View>
    </>
  )
}

import { Text, View, Image, signal, type JSX } from "nsh"
import { Input } from "nsh/base"
import { StyledButton } from "../../../../components/src/kit/kit"
import { MagneticSelect } from "../../../../components/src/kit/kit-magnetic-select"
import { Icons } from "../../../../components/src/Icons"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../../components/src/kit/motion"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import Avatar, { AppTile } from "../Avatar"
import { CustomColorPicker } from "../CustomColorPicker"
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

// 第 4 步内容（自 Onboarding.tsx 拆出，纯搬移）。

export function StepL4(props: {
  desktop: boolean
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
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
      接入你的模型
    </Text>
    <Text style={{ fontSize: 14.5, lineHeight: 22, color: "rgba(0,0,0,0.55)" }}>
      用你自己的密钥，或直接用内置默认模型。密钥只写入本机钥匙串。
    </Text>
    <View style={{ marginTop: 14, alignItems: "center" }}>
      <MagneticSelect size="Small" />
    </View>
  </View>
    </>
  )
}

export function StepR4(props: {
  importLabel: () => string
  name: import("nsh").Signal<string>
  pickedCandidate: () => { id: string } | null
  pickedImport: import("nsh").Signal<string | null>
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { importLabel, name, pickedCandidate, pickedImport } = props
  return (
    <>
  <View style={{ gap: 24 }}>
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 19, fontWeight: "600", letterSpacing: -0.3, color: "#fff" }}>
        接入你的模型
      </Text>
      <Text style={{ fontSize: 13.5, lineHeight: 20, color: "rgba(255,255,255,0.75)" }}>
        已经在用 pi、OpenCode 或 Codex？直接复用它们在本地配置的模型端点与密钥，密钥直入 macOS
        钥匙串，一个字都不用重敲。不导入就用内置默认模型。
      </Text>
    </View>

    {/* 一键导入本机模型配置（pi / OpenCode / Codex）——卡片照第 2 步「连接你的应用」：
        独立圆角白卡 + 图标 + 两行文字 + 右侧胶囊状态 */}
    <View style={{ gap: 10 }}>
      {!bridgeOnline() && (
        <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.6)", paddingHorizontal: 4 }}>
          需连接本机 pally
        </Text>
      )}
      {modelImports().length === 0 ? (
        <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", paddingHorizontal: 4 }}>
          {bridgeOnline()
            ? "未检测到已有的 CLI 模型配置，使用内置默认模型即可。"
            : "启动本机 pally serve 后即可自动识别已有模型。"}
        </Text>
      ) : (
        modelImports().map((c) => {
          const src = importSource(c.source)
          const picked = () => pickedImport() === c.id
          return (
            <View
              onPress={() => {
                if (!c.has_key || modelImportState().busy) return
                pickedImport.set(picked() ? null : c.id)
              }}
              role="button"
              accessibilityLabel={`${c.source} · ${c.provider}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 16,
                borderRadius: 16,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: picked() ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.06)",
                paddingHorizontal: 18,
                paddingVertical: 14,
                opacity: c.has_key ? 1 : 0.55,
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={c.has_key ? { backgroundColor: "#FAFAF8" } : {}}
              activeStyle={c.has_key ? { opacity: 0.7 } : {}}
              focusStyle={c.has_key ? { boxShadow: FOCUS_RING } : {}}
            >
              {/* 源头图标（pi / OpenCode / Codex …） */}
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  backgroundColor: src.color,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#fff", letterSpacing: -0.2 }}>
                  {src.mono}
                </Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", color: "#050505" }}>
                  {c.source} · {c.provider}
                </Text>
                <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                  {c.model || "默认模型"} · {c.base_url}
                </Text>
              </View>

              {/* 胶囊状态药丸（同「+ 连接 / 已连接」） */}
              {c.has_key ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: picked() ? "#050505" : "transparent",
                    borderWidth: picked() ? 0 : 1,
                    borderColor: "rgba(0,0,0,0.12)",
                    flexShrink: 0,
                  }}
                >
                  <If when={picked()} else={
                    <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                      + 选择
                    </Text>
                  }>
                    <>
                      <Icons name="check" size={13} color="#fff" strokeWidth={2.4} />
                      <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>已选</Text>
                    </>
                  </If>
                </View>
              ) : (
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>无密钥</Text>
              )}
            </View>
          )
        })
      )}

      {modelImports().length > 0 && (
        <>
          {/* 只导一份：apply 会把选中的那份设成当前使用的模型 */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
            <StyledButton
              label={importLabel()}
              icon={modelImportState().busy ? "loader-circle" : "check"}
              variant={0}
              size="sm"
              disabled={() => !pickedCandidate() || modelImportState().busy}
              onPress={() => {
                const c = pickedCandidate()
                if (c) applyModelImport(c.id)
              }}
            />
            <Text style={{ flex: 1, fontSize: 12, lineHeight: 16, color: "rgba(255,255,255,0.75)" }}>
              选中一份，导入后它就是当前使用的模型
            </Text>
          </View>

          {modelImportState().appliedId && (
            <Text style={{ fontSize: 13, color: "#22A355" }}>
              ✓ 模型与密钥已成功导入本机钥匙串，立即生效
            </Text>
          )}
        </>
      )}
    </View>
  </View>
    </>
  )
}

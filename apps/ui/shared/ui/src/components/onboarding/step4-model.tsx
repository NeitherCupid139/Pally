import { Text, View } from "nsgo"
import { MagneticSelect } from "../../../../components/src/kit/kit-magnetic-select"
import { Icons } from "../../../../components/src/Icons"
import { AgentIcon } from "../../../../components/src/agent-icon"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../../components/src/kit/motion"
import { bridgeOnline, modelImportState, modelImports } from "../../bridge"
import { importSource } from "./badge-card"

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
  applyingId: () => string | null
  onImport: (id: string) => void
}) {
  // 纯展示块：块内不建信号，读 props 访问器保持响应式（C-28）
  const { applyingId, onImport } = props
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
          const applying = () => applyingId() === c.id
          const imported = () => modelImportState().appliedId === c.id
          return (
            <View
              onPress={() => {
                if (!c.has_key || imported() || modelImportState().busy) return
                onImport(c.id)
              }}
              role="button"
              accessibilityLabel={`导入 ${c.source} · ${c.provider}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 16,
                borderRadius: 16,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.06)",
                paddingHorizontal: 18,
                paddingVertical: 14,
                opacity: c.has_key ? 1 : 0.55,
                ...MOTION_FEEDBACK,
              }}
              hoverStyle={c.has_key ? { backgroundColor: "#FAFAF8" } : {}}
              activeStyle={c.has_key ? { opacity: 0.7 } : {}}
              focusStyle={c.has_key ? { boxShadow: FOCUS_RING } : {}}
            >
              {/* 源头品牌标（pi / OpenCode / Codex）：AGENT_ICONS 的 path 数据画出来的图标，
                  没有品牌标的源回落字母徽标 */}
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  backgroundColor: "#F7F7F6",
                  borderWidth: 1,
                  borderColor: "rgba(0,0,0,0.06)",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {src.icon ? (
                  <AgentIcon name={src.icon} size={22} color="#050505" />
                ) : (
                  <Text style={{ fontSize: 13, fontWeight: "700", color: "#050505", letterSpacing: -0.2 }}>
                    {src.mono}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", color: "#050505" }}>
                  {c.source} · {c.provider}
                </Text>
                <Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                  {c.model || "默认模型"} · {c.base_url}
                </Text>
              </View>

              {/* 胶囊状态药丸（同「+ 连接」）：点一下这张卡就把它的配置导入成当前使用的模型 */}
              {c.has_key ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: applying() ? "#050505" : "transparent",
                    borderWidth: applying() ? 0 : 1,
                    borderColor: "rgba(0,0,0,0.12)",
                    flexShrink: 0,
                  }}
                >
                  <If
                    when={applying()}
                    else={
                      <If
                        when={imported()}
                        else={
                          <Text style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
                            + 导入
                          </Text>
                        }
                      >
                        <>
                          <Icons name="check" size={12} color="#1F8A47" strokeWidth={2.6} />
                          <Text style={{ fontSize: 13, fontWeight: "500", color: "#1F8A47" }}>已导入</Text>
                        </>
                      </If>
                    }
                  >
                    <>
                      <Icons name="loader-circle" size={13} color="#fff" strokeWidth={2.2} />
                      <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>导入中…</Text>
                    </>
                  </If>
                </View>
              ) : (
                <Text style={{ flexShrink: 0, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>无密钥</Text>
              )}
            </View>
          )
        })
      )}

      {modelImportState().appliedId && (
        <Text style={{ fontSize: 13, color: "#22A355" }}>
          ✓ 模型与密钥已成功导入本机钥匙串，立即生效
        </Text>
      )}
    </View>
  </View>
    </>
  )
}

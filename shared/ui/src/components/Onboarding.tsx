// Onboarding —— 四步引导（应用连接 → 一键导入模型 → 建 bot → 完成）。
//
// 平台差异（编号见 COMPAT.md）：
// - 漂浮与入场动画用内置近似或省略（无自定义 keyframe，C-1）。
// - `Fit` 用 `onLayout` + signal（无 ResizeObserver）。
// - 输入框无 `focus:` 与 hover 态（NSH 无伪类，C-2）。
// - 安全区用固定 padding，真实安全区归宿主壳。
// - 连接步的图标环用 `nsh` 动画值做原生无限旋转（图标反向自转保持正立）。
// - 按钮自 2026-10-27 起全部是画廊 Kit `StyledButton`（主按钮 Primary 蓝、跳过/暂时跳过 Ghost）。

import { Canvas, Path2D, createAnimatedValue } from "nsh"
import { Input } from "nsh/base"
import { Scroll, Text, View, effect, signal, type JSX  } from "nsh"
import type { AppId, Look } from "../data"
import {
  APP_SCOPES,
  APPS,
  COLORS,
  ONBOARDING_LOOKS,
  INITIAL_CONNECTIONS,
  TEMPLATES,
} from "../data"
import {
  applyModelImport,
  bridgeOnline,
  modelImportState,
  modelImports,
  requestModelImportScan,
} from "../bridge"
import { cn, sleep, useIsDesktop } from "../lib"
import { StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import Avatar, { AppTile, MailProviderTiles } from "./Avatar"
import { MailProviderDialog, providerLabel, type MailProviderId } from "./MailProviderDialog"
import { CustomColorPicker } from "./CustomColorPicker"
import ComputerScreen, { Scaled, Wallpaper } from "./ComputerScreen"
import { Icons } from "../../../components/src/Icons"

export interface OnboardingResult {
  apps: AppId[]
  bot?: Look & { name: string; desc: string }
}

// 常用应用优先呈现于 Onboarding 连接页（邮件聚合提供商排首位）
export const CHOICES: AppId[] = [
  "mail",
  "reminders",
  "calendar",
  "photos",
  "home",
  "health",
  "notes",
  "weather",
  "music",
  "maps",
]
const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
const look = (id: string) => ONBOARDING_LOOKS.find((b) => b.id === id)!
const STEPS = 5

// 第 3 步「导入模型」Visual 的示意行（纯构图素材，同 ONBOARDING_LOOKS）。
const IMPORT_SOURCES = [
  { source: "pi", model: "glm-4.7" },
  { source: "OpenCode", model: "claude-sonnet-4-5" },
  { source: "Codex", model: "gpt-5-codex" },
]

/** Scales a fixed-size composition to fit (contain) its container. */
function Fit(props: {
  w: number
  h: number
  children: JSX.Element
}) {
  const size = signal<{ w: number; h: number } | null>(null)
  const s = () => {
    const b = size()
    if (!b) return 0
    return Math.max(0, Math.min((b.w - 24) / props.w, (b.h - 24) / props.h, 1.35))
  }
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
      onLayout={(bounds) => size.set({ w: bounds.size.width, h: bounds.size.height })}
    >
      <View
        style={{
          flexShrink: 0,
          width: props.w,
          height: props.h,
          transform: [{ scale: s() }],
        }}
      >
        {props.children}
      </View>
    </View>
  )
}

function Float(props: {
  x: number
  y: number
  d?: number
  children: JSX.Element
}) {
  // `d`（入场延迟）本轮没用到：静态构图，见 COMPAT C-1 / C-13。
  return (
    <View style={{ position: "absolute", left: props.x, top: props.y }}>{props.children}</View>
  )
}

function Glass(props: {
  style?: import("nsh").ViewStyle
  children: JSX.Element | JSX.Element[]
}) {
  return (
    <View
      style={{
        borderRadius: 18,
        backgroundColor: "rgba(255,255,255,0.9)",
        backdropFilter: "blur(24px)",
        boxShadow:
          "0 20px 50px -18px rgba(40,10,0,.55), 0 0 0 0.5px rgba(0,0,0,.08)",
        ...props.style,
      }}
    >
      {props.children}
    </View>
  )
}

function CheckBadge(props: { size: number; stroke: number }) {
  return (
    <Canvas
      style={{ width: props.size, height: props.size }}
      draw={(ctx) => {
        ctx.lineWidth = props.stroke
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        ctx.strokeStyle = "#fff"
        ctx.stroke(new Path2D("m5 12.5 4.5 4.5L19 7.5"))
      }}
    />
  )
}

/** 连接步的图标环：整圈缓转（60s / 圈），图标反向自转保持正立。
 *  圆心故意留在画面内、半径接近短边——可见区看到的是弧，和参考图一致；
 *  转满一圈 10 颗图标各走 36°，视觉上就是一条缓慢流动的弧线。 */
function AppOrbit(props: { apps: AppId[] }) {
  const orbit = createAnimatedValue(0)
  // 无限循环的 keyframes 不会 resolve，返回值直接忽略。
  void orbit.keyframes([0, 360], {
    duration: 60000,
    iterations: "infinite",
    easing: "linear",
  })
  const spin = orbit.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] })
  const keep = orbit.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "-360deg"] })
  const CX = 220
  const CY = 232
  const R = 168
  return (
    <View style={{ position: "absolute", left: 40, top: 40, width: 440, height: 470 }}>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 440,
          height: 470,
          transform: [{ rotate: spin }],
        }}
      >
        {CHOICES.map((a, i) => {
          const t = (i / CHOICES.length) * Math.PI * 2 - Math.PI / 2
          // 尺寸随角度做一档收放（对角线的两颗最大），避免一圈等大显得呆板。
          const size = 74 + Math.round(Math.cos(t * 2) * 14)
          return (
            <View
              style={{
                position: "absolute",
                left: CX + Math.cos(t) * R - size / 2,
                top: CY + Math.sin(t) * R - size / 2,
                width: size,
                height: size,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: size * 0.28,
                backgroundColor: "#fff",
                transform: [{ rotate: keep }],
                boxShadow: "0 18px 38px -14px rgba(0,0,0,.65)",
              }}
            >
              <AppTile app={a} size={size * 0.62} />
              {/* 未连接的压暗做成覆盖层：style 里的派生值会冻结，`<If>` 才随
                  `apps` 变（C-28）。 */}
              <If when={!props.apps.includes(a)}>
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                    borderRadius: size * 0.28,
                    backgroundColor: "rgba(26,27,31,0.55)",
                  }}
                />
              </If>
              <If when={props.apps.includes(a)}>
                <View
                  style={{
                    position: "absolute",
                    right: -6,
                    top: -6,
                    width: 22,
                    height: 22,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                    borderWidth: 3,
                    borderColor: "#1a1b1f",
                  }}
                >
                  <CheckBadge size={12} stroke={3} />
                </View>
              </If>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function Visual(props: {
  step: number
  apps: AppId[]
  bot: Look & { name: string; desc: string }
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        overflow: "hidden",
        backgroundColor: "#1a1b1f",
      }}
    >
      <Wallpaper />
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
        {props.step === 0 && (
          <Fit w={440} h={460}>
            <Float x={40} y={50} d={0}>
              <Avatar look={look("sales")} size={104} />
            </Float>
            <Float x={300} y={20} d={700}>
              <Avatar look={look("chief")} size={78} />
            </Float>
            <Float x={196} y={150} d={1300}>
              <Avatar look={look("talent")} size={58} />
            </Float>
            <Float x={290} y={200} d={400}>
              <Avatar look={look("inbox")} size={96} />
            </Float>
            <Float x={56} y={250} d={1000}>
              <Avatar look={look("account")} size={76} />
            </Float>
            <Float x={330} y={340} d={1700}>
              <Avatar look={look("expense")} size={62} />
            </Float>
            <Float x={150} y={62} d={250}>
              <Glass style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
                <View
                  style={{
                    width: 16,
                    height: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                  }}
                >
                  <CheckBadge size={10} stroke={3} />
                </View>
                <Text style={{ fontSize: 13, fontWeight: "500" }}>
                  11 条序列已拟好
                </Text>
              </Glass>
            </Float>
            <Float x={40} y={370} d={900}>
              <Glass style={{ maxWidth: 240, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text style={{ fontSize: 13, lineHeight: 17, color: "rgba(0,0,0,0.75)" }}>
                  收件箱清零。5 封草稿已备好。
                </Text>
              </Glass>
            </Float>
          </Fit>
        )}
        {props.step === 1 && (
          <Fit w={440} h={470}>
            <View
              style={{
                position: "absolute",
                right: 16,
                top: 8,
                width: 290,
                borderRadius: 20,
                backgroundColor: "#141414",
                paddingHorizontal: 16,
                paddingVertical: 12,
                boxShadow: "0 20px 50px -18px rgba(0,0,0,.6)",
              }}
            >
              <Text style={{ fontSize: 14, lineHeight: 20.3, color: "#fff" }}>
                找出有扩张信号的客户，用我的口吻拟外联稿。
              </Text>
            </View>
            <View style={{ position: "absolute", left: 8, top: 104, width: 320 }}>
              <Glass style={{ padding: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600" }}>电脑</Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      borderRadius: 999,
                      backgroundColor: "#FBEBDD",
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#D9640F" }} />
                    <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#B4520F" }}>
                      由你把关
                    </Text>
                  </View>
                </View>
                <View style={{ marginTop: 8, overflow: "hidden", borderRadius: 12 }}>
                  <Scaled w={800} h={500}>
                    <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
                      <ComputerScreen screen="login" bot={look("sales")} />
                    </View>
                  </Scaled>
                </View>
              </Glass>
            </View>
            <View style={{ position: "absolute", right: 12, bottom: 8, width: 270 }}>
              <Glass style={{ padding: 14 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    待你批准
                  </Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      borderRadius: 999,
                      backgroundColor: "#FBEBDD",
                      paddingHorizontal: 8,
                      paddingVertical: 2,
                    }}
                  >
                    <View style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#D9640F" }} />
                    <Text style={{ fontSize: 11.5, fontWeight: "500", color: "#B4520F" }}>
                      Needs your OK
                    </Text>
                  </View>
                </View>
                <Text style={{ marginTop: 4, fontSize: 15, fontWeight: "600", letterSpacing: -0.2 }}>
                  11 条序列就绪
                </Text>
                <View style={{ marginTop: 10, flexDirection: "row", gap: 6 }}>
                  <View
                    style={{
                      borderRadius: 999,
                      backgroundColor: "#141414",
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: "500", color: "#fff" }}>
                      批准
                    </Text>
                  </View>
                  <View
                    style={{
                      borderRadius: 999,
                      backgroundColor: "#fff",
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      boxShadow: "inset 0 0 0 1px rgba(0,0,0,.1)",
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: "500" }}>先不</Text>
                  </View>
                </View>
              </Glass>
            </View>
          </Fit>
        )}

        {props.step === 2 && (
          <Fit w={440} h={470}>
            <AppOrbit apps={props.apps} />
            <Float x={20} y={392} d={300}>
              <Glass style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
                <View
                  style={{
                    width: 16,
                    height: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                  }}
                >
                  <CheckBadge size={10} stroke={3} />
                </View>
                <Text style={{ fontSize: 13, fontWeight: "500" }}>
                  已连 {props.apps.length} 个应用
                </Text>
              </Glass>
            </Float>
          </Fit>
        )}

        {props.step === 3 && (
          <Fit w={440} h={440}>
            <View
              style={{
                position: "absolute",
                right: 24,
                top: 24,
                width: 280,
                borderRadius: 20,
                backgroundColor: "#141414",
                paddingHorizontal: 16,
                paddingVertical: 14,
                boxShadow: "0 20px 50px -18px rgba(0,0,0,.6)",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icons name="sparkle" size={16} color="rgba(255,255,255,0.7)" />
                <Text style={{ fontSize: 14, fontWeight: "600", color: "#fff" }}>
                  模型已就绪，直接用
                </Text>
              </View>
              <View style={{ marginTop: 12, gap: 8 }}>
                {IMPORT_SOURCES.map(({ source, model }) => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      borderRadius: 12,
                      backgroundColor: "rgba(255,255,255,0.08)",
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                    }}
                  >
                    <View
                      style={{
                        flexShrink: 0,
                        width: 20,
                        height: 20,
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 999,
                        backgroundColor: "#22A355",
                      }}
                    >
                      <CheckBadge size={12} stroke={3} />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: "500", color: "#fff" }}
                    >
                      {source}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 11.5, color: "rgba(255,255,255,0.45)" }}>
                      {model}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
            <Float x={16} y={330} d={400}>
              <Glass style={{ maxWidth: 250, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text style={{ fontSize: 13, lineHeight: 17, color: "rgba(0,0,0,0.75)" }}>
                  密钥只留在这台 Mac 的钥匙串里。
                </Text>
              </Glass>
            </Float>
          </Fit>
        )}

        {props.step === 4 && (
          <Fit w={420} h={480}>
            {/* 顶部长挂绳（Lanyard） */}
            <View
              style={{
                position: "absolute",
                left: 210 - 11,
                top: -30,
                width: 22,
                height: 86,
                borderRadius: 4,
                backgroundColor: "#18191c",
                boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
              }}
            >
              {/* 挂绳中线细条纹理 */}
              <View
                style={{
                  position: "absolute",
                  left: 9,
                  top: 0,
                  bottom: 0,
                  width: 4,
                  backgroundColor: "rgba(255,255,255,0.08)",
                }}
              />
            </View>

            {/* 金属连接夹扣（Clip） */}
            <View
              style={{
                position: "absolute",
                left: 210 - 18,
                top: 44,
                width: 36,
                height: 18,
                borderRadius: 5,
                backgroundImage: "linear-gradient(180deg, #E6E6E8, #A2A4A8)",
                boxShadow: "0 4px 8px rgba(0,0,0,0.25)",
                alignItems: "center",
                justifyContent: "center",
                zIndex: 2,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: "rgba(0,0,0,0.25)",
                }}
              />
            </View>

            {/* 工牌主体卡片（Staff ID Badge） */}
            <View
              style={{
                position: "absolute",
                left: 210 - 134,
                top: 54,
                width: 268,
                height: 392,
                borderRadius: 24,
                backgroundColor: "#ffffff",
                boxShadow:
                  "0 28px 64px -14px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.8), 0 2px 4px rgba(0,0,0,0.04)",
                paddingTop: 14,
                paddingBottom: 16,
                paddingHorizontal: 20,
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              {/* 工牌穿孔槽 */}
              <View
                style={{
                  width: 44,
                  height: 8,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.12)",
                }}
              />

              {/* 顶部品牌与标识 */}
              <View
                style={{
                  marginTop: 14,
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icons name="sparkle" size={13} color="#141414" />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      letterSpacing: 1.5,
                      color: "#141414",
                    }}
                  >
                    PALLY
                  </Text>
                </View>
                <View
                  style={{
                    backgroundColor: "rgba(0,0,0,0.06)",
                    borderRadius: 999,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 9.5,
                      fontWeight: "600",
                      letterSpacing: 0.8,
                      color: "rgba(0,0,0,0.55)",
                    }}
                  >
                    AI PARTNER
                  </Text>
                </View>
              </View>

              {/* 助理大头像展示区 */}
              <View style={{ marginTop: 18, position: "relative" }}>
                {/* 柔和环境光晕（跟随所选颜色） */}
                <View
                  style={{
                    position: "absolute",
                    left: -20,
                    top: -20,
                    width: 136,
                    height: 136,
                    borderRadius: 999,
                    backgroundColor: props.bot.color || "#0485f7",
                    opacity: 0.2,
                    filter: "blur(24px)",
                  }}
                />
                <Avatar look={props.bot} size={96} />
                {/* 在职 / 在线绿色指示灯 */}
                <View
                  style={{
                    position: "absolute",
                    right: 2,
                    bottom: 2,
                    width: 14,
                    height: 14,
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                    borderWidth: 2.5,
                    borderColor: "#ffffff",
                  }}
                />
              </View>

              {/* 助理名字 */}
              <Text
                numberOfLines={1}
                style={{
                  marginTop: 16,
                  fontSize: 22,
                  fontWeight: "700",
                  letterSpacing: -0.4,
                  color: "#141414",
                  textAlign: "center",
                  maxWidth: 220,
                }}
              >
                {props.bot.name || "Alex"}
              </Text>

              {/* 职能与岗位说明胶囊 */}
              <View
                style={{
                  marginTop: 6,
                  maxWidth: 220,
                  backgroundColor: "rgba(0,0,0,0.05)",
                  borderRadius: 999,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 12,
                    fontWeight: "500",
                    color: "rgba(0,0,0,0.6)",
                    textAlign: "center",
                  }}
                >
                  {props.bot.desc ? props.bot.desc.split("·")[0].trim() : "专属智能助理"}
                </Text>
              </View>

              {/* 弹簧伸缩空间 */}
              <View style={{ flex: 1 }} />

              {/* 工牌底部分隔区：工号与模拟条形码 */}
              <View
                style={{
                  width: "100%",
                  borderTopWidth: 1,
                  borderTopColor: "rgba(0,0,0,0.07)",
                  paddingTop: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 9,
                      fontWeight: "700",
                      letterSpacing: 0.8,
                      color: "rgba(0,0,0,0.45)",
                    }}
                  >
                    ID: #0001 · ON DUTY
                  </Text>
                  <Text
                    style={{
                      fontSize: 8.5,
                      color: "rgba(0,0,0,0.35)",
                    }}
                  >
                    PALLY DESKTOP AGENT
                  </Text>
                </View>

                {/* 装饰条形码 */}
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 2,
                    height: 18,
                    paddingHorizontal: 4,
                  }}
                >
                  {[3, 1, 2, 4, 1, 2, 3, 1, 4, 2, 1, 3].map((w, idx) => (
                    <View
                      style={{
                        width: w,
                        height: "100%",
                        backgroundColor: idx % 2 === 0 ? "rgba(0,0,0,0.65)" : "rgba(0,0,0,0.4)",
                        borderRadius: 0.5,
                      }}
                    />
                  ))}
                </View>
              </View>
            </View>
          </Fit>
        )}
      </View>
    </View>
  )
}

const HOW = [
  {
    icon: "message-circle" as const,
    title: "用一句话交代任务",
    body: "像跟同事说话一样，用大白话描述要做的事。",
  },
  {
    icon: "monitor" as const,
    title: "它在自己的电脑上干活",
    body: "它登录你的应用、查资料、写草稿。你可以实时旁观，也可以随时接管。",
  },
  {
    icon: "shield" as const,
    title: "不经你点头，什么都不发",
    body: "发送、付款、登录都会等你确认，然后给你一份清楚的报告。",
  },
]

export default function Onboarding(props: {
  onFinish: (r: OnboardingResult) => void
}) {
  const step = signal(0)
  const apps = signal<AppId[]>(DEFAULT_APPS)
  const connecting = signal(false)
  const mailModalOpen = signal(false)
  const selectedMailProvider = signal<MailProviderId>("apple")
  const tpl = signal(0)
  const name = signal(TEMPLATES[0].name)
  const desc = signal(TEMPLATES[0].desc)
  const lk = signal<Look>({
    color: TEMPLATES[0].color,
    shape: TEMPLATES[0].shape,
    face: TEMPLATES[0].face,
  })
  const desktop = useIsDesktop()

  const bot = () => ({ ...lk(), name: name().trim(), desc: desc().trim() })
  const toggle = (a: AppId) =>
    apps.update((x) => (x.includes(a) ? x.filter((y) => y !== a) : [...x, a]))

  const next = async () => {
    if (connecting()) return
    const s = step()
    if (s === 2) {
      connecting.set(true)
      await sleep(apps().length ? 1000 : 0)
      connecting.set(false)
    }
    if (s === STEPS - 1) {
      if (!bot().name) return
      props.onFinish({ apps: apps(), bot: bot() })
      return
    }
    step.set(s + 1)
  }
  const skip = () =>
    props.onFinish({ apps: step() >= 2 ? apps() : DEFAULT_APPS })

  // P0.13：进入「导入模型」步时自动扫一次本机模型配置（宿主桥未连时空转）。
  effect(() => {
    if (step() === 3 && bridgeOnline() && modelImports().length === 0) {
      requestModelImportScan()
    }
  })

  const pickTemplate = (i: number) => {
    tpl.set(i)
    if (i < TEMPLATES.length) {
      const t = TEMPLATES[i]
      name.set(t.name)
      desc.set(t.desc)
      lk.set({ color: t.color, shape: t.shape, face: t.face })
    } else {
      name.set("")
      desc.set("")
      lk.set({ color: "#E8467C", shape: "round", face: "dots" })
    }
  }

  const primary = () => {
    const s = step()
    if (s === 0) return "开始使用"
    if (s === 1) return "继续"
    if (s === 2)
      return connecting()
        ? "连接中…"
        : apps().length
          ? `连接 ${apps().length} 个应用`
          : "跳过，不连应用"
    if (s === 3)
      return bridgeOnline() && !modelImports().some((c) => c.has_key)
        ? "跳过，稍后配置"
        : "继续"
    return bot().name ? `招募 ${bot().name}` : "先给助理起个名字"
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#ECEBE8" }}>
      <View style={{ flex: 1, flexDirection: "row", overflow: "hidden", backgroundColor: "#fff" }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "column" }}>
          {/* 头部：返回 / 进度 / 跳过（桌面兼任窗口拖拽区：引导期
              Sidebar 顶行不在，窗口别处没有可拖的地方） */}
          <View desktop={{ windowDrag: true }} style={{ flexShrink: 0 }}>
            <View
              style={{
                alignSelf: "center",
                width: "100%",
                maxWidth: 520,
                height: desktop ? 68 : 56,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: desktop ? 24 : 12,
              }}
            >
              {/* 第 0 步隐藏：`visibility` 保住占位，进度条不左右跳。 */}
              <View style={{ visibility: step() === 0 ? "hidden" : "visible" }}>
                <StyledButton
                  label="返回"
                  icon="chevron-left"
                  iconOnly
                  variant={1}
                  size="lg"
                  onPress={() => step.update((s) => Math.max(0, s - 1))}
                />
              </View>
              <View
                accessibilityLabel={`第 ${step() + 1} 步，共 ${STEPS} 步`}
                style={{ flex: 1, maxWidth: 180, alignSelf: "center", flexDirection: "row", gap: 6 }}
              >
                {Array.from({ length: STEPS }).map((_, i) => (
                  <View
                    style={{
                      height: 4,
                      flex: 1,
                      overflow: "hidden",
                      borderRadius: 999,
                      backgroundColor: "rgba(0,0,0,0.1)",
                    }}
                  >
                    <View
                      style={{
                        height: "100%",
                        borderRadius: 999,
                        backgroundColor: "#141414",
                        width: i <= step() ? "100%" : "0%",
                        transitionProperty: "all",
                        transitionDuration: "500ms",
                        transitionTimingFunction: "ease-out",
                      }}
                    />
                  </View>
                ))}
              </View>
              {/* 画廊 Ghost 钮；末步不显示（保留占位，免得进度条横移）。 */}
              <View style={{ visibility: step() === STEPS - 1 ? "hidden" : "visible" }}>
                <StyledButton label="跳过" variant={4} size="md" onPress={skip} />
              </View>
            </View>
          </View>

          {/* 内容 */}
          <ScrollShadow style={{ flex: 1 }} contentStyle={{ flexGrow: 1 }}>
            {step() < 2 && !desktop && (
              <View
                style={{
                  height: "40%",
                  minHeight: 250,
                  marginHorizontal: 16,
                  marginTop: 4,
                  overflow: "hidden",
                  borderRadius: 28,
                }}
              >
                <Visual step={step()} apps={apps()} bot={bot()} />
              </View>
            )}
            <View
              style={{
                flexGrow: desktop ? 1 : 0,
                flexShrink: 0,
                alignSelf: "center",
                width: "100%",
                maxWidth: 460,
                flexDirection: "column",
                paddingHorizontal: 24,
                paddingBottom: 24,
                paddingTop: desktop ? 40 : 28,
                justifyContent: desktop ? "center" : "flex-start",
              }}
            >
              {step() === 0 && (
                <View>
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "600",
                      textTransform: "uppercase",
                      letterSpacing: 2,
                      color: "rgba(0,0,0,0.35)",
                    }}
                  >
                    欢迎来到 Bots
                  </Text>
                  <Text
                    style={{
                      marginTop: 12,
                      fontSize: desktop ? 48 : 36,
                      fontWeight: "600",
                      lineHeight: desktop ? 50 : 37.5,
                      letterSpacing: desktop ? -1.68 : -1.26,
                    }}
                  >
                    把活儿交出去。
                  </Text>
                  <Text
                    style={{
                      fontSize: desktop ? 48 : 36,
                      fontWeight: "600",
                      lineHeight: desktop ? 50 : 37.5,
                      letterSpacing: desktop ? -1.68 : -1.26,
                      color: "rgba(0,0,0,0.3)",
                    }}
                  >
                    决定权留在手里。
                  </Text>
                  <Text
                    style={{
                      marginTop: 16,
                      fontSize: 16.5,
                      lineHeight: 25.6,
                      color: "rgba(0,0,0,0.6)",
                    }}
                  >
                    创建会登录你应用的 bot，让它们在自己的电脑上把杂活干完；
                    任何重要的事发生之前，都会先来问你。
                  </Text>
                </View>
              )}

              {step() === 1 && (
                <View>
                  <Text
                    style={{
                      fontSize: desktop ? 36 : 30,
                      fontWeight: "600",
                      lineHeight: desktop ? 40 : 33,
                      letterSpacing: -1.08,
                    }}
                  >
                    How it works
                  </Text>
                  <View style={{ marginTop: 24, gap: 20 }}>
                    {HOW.map(({ icon, title, body }, i) => (
                      <View style={{ flexDirection: "row", gap: 16 }}>
                        <View
                          style={{
                            width: 44,
                            height: 44,
                            flexShrink: 0,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: 14,
                            backgroundColor: "#F4F4F1",
                          }}
                        >
                          <Icons name={icon} size={21} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ fontSize: 16.5, fontWeight: "600", letterSpacing: -0.17 }}>
                            {title}
                          </Text>
                          <Text
                            style={{
                              marginTop: 2,
                              fontSize: 15,
                              lineHeight: 22.5,
                              color: "rgba(0,0,0,0.55)",
                            }}
                          >
                            {body}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {step() === 2 && (
                <View>
                  <Text
                    style={{
                      fontSize: desktop ? 36 : 30,
                      fontWeight: "600",
                      lineHeight: desktop ? 40 : 33,
                      letterSpacing: -1.08,
                    }}
                  >
                    连接你的应用
                  </Text>
                  <Text
                    style={{
                      marginTop: 8,
                      fontSize: 15.5,
                      lineHeight: 23,
                      color: "rgba(0,0,0,0.55)",
                    }}
                  >
                    挑选 bot 可以用哪些应用，之后随时可以在设置里改。
                  </Text>
                  <View
                    style={{
                      marginTop: 20,
                      display: "grid",
                      gridTemplateColumns: "repeat(2, 1fr)",
                      gap: 8,
                    }}
                  >
                    {CHOICES.map((a) => {
                      const isMail = a === "mail"
                      const isSelected = () => apps().includes(a)
                      // 选中态当场读 `apps()`（算进 const 就是挂载快照）。
                      return (
                        <View
                          onPress={() => {
                            if (isMail) {
                              mailModalOpen.set(true)
                            } else {
                              toggle(a)
                            }
                          }}
                          role="button"
                          accessibilityState={{ selected: isSelected() }}
                          style={{
                            position: "relative",
                            flexDirection: "column",
                            alignItems: "flex-start",
                            gap: 10,
                            borderRadius: 18,
                            padding: 14,
                            backgroundColor: isSelected() ? "#F4F4F1" : "#fff",
                            boxShadow: isSelected()
                              ? "inset 0 0 0 1.5px #141414"
                              : "inset 0 0 0 1px rgba(0,0,0,.09)",
                          }}
                        >
                          <If when={isMail} else={<AppTile app={a} size={36} />}>
                            <MailProviderTiles size={28} gap={5} />
                          </If>
                          <View style={{ minWidth: 0 }}>
                            <Text style={{ fontSize: 15, fontWeight: "500" }}>
                              {APPS[a].name}
                            </Text>
                            <Text
                              style={{
                                marginTop: 2,
                                fontSize: 12.5,
                                lineHeight: 15.6,
                                color: "rgba(0,0,0,0.45)",
                              }}
                            >
                              {isMail && isSelected()
                                ? `已选：${providerLabel(selectedMailProvider())} · 点击切换`
                                : isMail
                                  ? "Apple 邮件 · Gmail · Outlook 等"
                                  : APP_SCOPES[a]}
                            </Text>
                          </View>
                          <View
                            style={{
                              position: "absolute",
                              right: 12,
                              top: 12,
                              width: 22,
                              height: 22,
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: 999,
                              ...(isSelected()
                                ? { backgroundColor: "#141414" }
                                : { boxShadow: "inset 0 0 0 1.5px rgba(0,0,0,.18)" }),
                            }}
                          >
                            {isSelected() && <CheckBadge size={12} stroke={3} />}
                          </View>
                        </View>
                      )
                    })}
                  </View>
                  <View style={{ marginTop: 16, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ marginTop: 1 }}>
                      <Icons name="lock" size={15} color="rgba(0,0,0,0.45)" />
                    </View>
                    <Text style={{ flex: 1, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.45)" }}>
                      bot 在自己的电脑上登录应用，你的密码永远不出这台机器。
                    </Text>
                  </View>
                </View>
              )}

              {/* P0.13：独立步骤——一键导入本机已配置的模型（C-27 挪出第 2 步） */}
              {step() === 3 && (
                <View>
                  <Text
                    style={{
                      fontSize: desktop ? 36 : 30,
                      fontWeight: "600",
                      lineHeight: desktop ? 40 : 33,
                      letterSpacing: -1.08,
                    }}
                  >
                    带上你自己的密钥
                  </Text>
                  <Text
                    style={{
                      marginTop: 8,
                      fontSize: 15.5,
                      lineHeight: 23,
                      color: "rgba(0,0,0,0.55)",
                    }}
                  >
                    已经在用 pi、OpenCode 或 Codex？直接导入它们的模型配置，密钥原样复用，一个字都不用重敲。
                  </Text>
                  <View
                    style={{
                      marginTop: 20,
                      borderRadius: 18,
                      padding: 14,
                      backgroundColor: "#F4F4F1",
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Icons name="sparkle" size={16} color="rgba(0,0,0,0.55)" />
                      <Text style={{ flex: 1, fontSize: 14, fontWeight: "600" }}>
                        一键导入模型（pi / OpenCode / Codex）
                      </Text>
                      {!bridgeOnline() && (
                        <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
                          需连接本机 pally
                        </Text>
                      )}
                    </View>
                    {modelImports().length === 0 ? (
                      <Text style={{ fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.45)" }}>
                        {bridgeOnline()
                          ? "本机没有检测到可导入的模型配置，可稍后用 `pally model scan` 再看。"
                          : "启动本机 `pally serve` 后，可把已配置的模型一键导入（密钥直入 Keychain，不经过界面）。"}
                      </Text>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {modelImports().map((c) => (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 10,
                              borderRadius: 12,
                              backgroundColor: "#fff",
                              paddingHorizontal: 12,
                              paddingVertical: 10,
                            }}
                          >
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: "500" }}>
                                {c.source} · {c.provider}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={{ marginTop: 1, fontSize: 12, color: "rgba(0,0,0,0.45)" }}
                              >
                                {c.model || "(未指定模型)"} · {c.base_url}
                              </Text>
                            </View>
                            {c.has_key ? (
                              <View style={{ flexShrink: 0 }}>
                                <StyledButton
                                  label={modelImportState().busy ? "导入中…" : "导入"}
                                  icon={modelImportState().busy ? "loader-circle" : undefined}
                                  variant={0}
                                  size="sm"
                                  onPress={() => applyModelImport(c.id)}
                                />
                              </View>
                            ) : (
                              <Text style={{ flexShrink: 0, fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
                                无密钥
                              </Text>
                            )}
                          </View>
                        ))}
                        {modelImportState().appliedId && (
                          <Text style={{ fontSize: 12.5, color: "#22A355" }}>
                            ✓ 已导入，本机 pally 立即生效
                          </Text>
                        )}
                        {modelImportState().error && (
                          <Text style={{ fontSize: 12.5, color: "#D64545" }}>
                            {modelImportState().error}
                          </Text>
                        )}
                      </View>
                    )}
                  </View>
                  <View style={{ marginTop: 16, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                    <View style={{ marginTop: 1 }}>
                      <Icons name="lock" size={15} color="rgba(0,0,0,0.45)" />
                    </View>
                    <Text style={{ flex: 1, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.45)" }}>
                      密钥直接进 macOS 钥匙串，绝不会出现在界面上。
                    </Text>
                  </View>
                </View>
              )}

              {step() === 4 && (
                <View>
                  <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: desktop ? 36 : 30,
                          fontWeight: "600",
                          lineHeight: desktop ? 40 : 33,
                          letterSpacing: -1.08,
                        }}
                      >
                        招募你的第一个助理
                      </Text>
                      <Text
                        style={{
                          marginTop: 8,
                          fontSize: 15.5,
                          lineHeight: 23,
                          color: "rgba(0,0,0,0.55)",
                        }}
                      >
                        从模板开始，或者自己捏一个。
                      </Text>
                    </View>
                    {!desktop && <Avatar look={lk()} size={56} />}
                  </View>
                  <View style={{ marginTop: 20, gap: 8 }}>
                    {[...TEMPLATES, null].map((t, i) => {
                      return (
                        <View
                          onPress={() => pickTemplate(i)}
                          role="radio"
                          accessibilityState={{ checked: tpl() === i }}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                            borderRadius: 18,
                            padding: 12,
                            backgroundColor: tpl() === i ? "#F4F4F1" : "transparent",
                            boxShadow: tpl() === i
                              ? "inset 0 0 0 1.5px #141414"
                              : "inset 0 0 0 1px rgba(0,0,0,.09)",
                          }}
                        >
                          {t ? (
                            <Avatar look={t} size={38} />
                          ) : (
                            <View
                              style={{
                                width: 38,
                                height: 38,
                                alignItems: "center",
                                justifyContent: "center",
                                borderRadius: 999,
                                borderWidth: 1.5,
                                borderStyle: "dashed",
                                borderColor: "rgba(0,0,0,0.25)",
                              }}
                            >
                              <Icons name="plus" size={18} color="rgba(0,0,0,0.45)" />
                            </View>
                          )}
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontSize: 15, fontWeight: "500" }}>
                              {t?.name ?? "从零开始"}
                            </Text>
                            <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
                              {t?.desc ?? "自己起名，自己描述要干的活"}
                            </Text>
                          </View>
                        </View>
                      )
                    })}
                  </View>

                  <View style={{ marginTop: 20 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                      名字
                    </Text>
                    <Input
                      value={name()}
                      onChange={name.set}
                      placeholder="例如：Alex"
                      style={{
                        marginTop: 6,
                        height: 48,
                        borderRadius: 14,
                        backgroundColor: "rgba(0,0,0,0.045)",
                        paddingHorizontal: 16,
                        fontSize: 16,
                        placeholderColor: "rgba(0,0,0,0.35)",
                      }}
                    />
                  </View>
                  {tpl() === TEMPLATES.length && (
                    <View style={{ marginTop: 12 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                        它要做什么？
                      </Text>
                      <Input
                        multiline
                        value={desc()}
                        onChange={desc.set}
                        placeholder="用一句话描述这份工作"
                        style={{
                          marginTop: 6,
                          height: 72,
                          paddingTop: 12,
                          paddingBottom: 12,
                          paddingHorizontal: 16,
                          borderRadius: 14,
                          backgroundColor: "rgba(0,0,0,0.045)",
                          fontSize: 16,
                          lineHeight: 23,
                          placeholderColor: "rgba(0,0,0,0.35)",
                        }}
                      />
                    </View>
                  )}
                  <View style={{ marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {COLORS.map((c) => (
                      <View
                        onPress={() => lk.update((l) => ({ ...l, color: c }))}
                        role="button"
                        accessibilityLabel={`颜色 ${c}`}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 999,
                          backgroundColor: c,
                          boxShadow:
                            c === lk().color
                              ? "0 0 0 2px #fff, 0 0 0 4px #141414"
                              : undefined,
                        }}
                      />
                    ))}
                    {/* 自由选择颜色（带 ColorArea 与 ColorSlider 色相条） */}
                    <CustomColorPicker
                      color={() => lk().color}
                      onChange={(c) => lk.update((l) => ({ ...l, color: c }))}
                      size={28}
                      activeShadow="0 0 0 2px #fff, 0 0 0 4px #141414"
                    />
                  </View>
                </View>
              )}
            </View>
          </ScrollShadow>

          {/* 底栏 */}
          <View
            style={{
              flexShrink: 0,
              borderTopWidth: desktop ? 0 : 1,
              borderTopColor: "rgba(0,0,0,0.05)",
              backgroundColor: "#fff",
              paddingHorizontal: 24,
              paddingBottom: desktop ? 32 : 16,
              paddingTop: 12,
            }}
          >
            <View style={{ alignSelf: "center", width: "100%", maxWidth: 460, alignItems: "center", gap: 4 }}>
              {/* 主按钮是画廊 Primary（人工拍板 2026-10-27：黑胶囊 → Kit 蓝）；
                  禁用态走访问器，`connecting` 时用 Spinner 图标档。 */}
              <StyledButton
                label={primary()}
                variant={0}
                size="lg"
                stretch
                icon={connecting() ? "loader-circle" : undefined}
                disabled={() => step() === STEPS - 1 && !bot().name}
                onPress={next}
              />
              {step() === STEPS - 1 && (
                <StyledButton
                  label="暂时跳过"
                  variant={4}
                  size="md"
                  onPress={() => props.onFinish({ apps: apps() })}
                />
              )}
            </View>
          </View>
        </View>

        {/* Desktop visual */}
        {desktop && (
          <View
            style={{
              width: "46%",
              maxWidth: 680,
              flexShrink: 0,
              position: "relative",
            }}
          >
            <Visual step={step()} apps={apps()} bot={bot()} />
          </View>
        )}
      </View>
      <MailProviderDialog
        open={() => mailModalOpen()}
        onClose={() => mailModalOpen.set(false)}
        currentProvider={() => selectedMailProvider()}
        onSelect={(prov) => {
          selectedMailProvider.set(prov)
          if (!apps().includes("mail")) {
            apps.update((list) => [...list, "mail"])
          }
        }}
      />
    </View>
  )
}

export { cn }

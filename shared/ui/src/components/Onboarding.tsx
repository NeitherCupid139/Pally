// Onboarding —— 与 apps/design/src/components/Onboarding.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - `anim-float`（漂浮）、`anim-fade` / `anim-msg` / `anim-pop`（入场）：自定义
//   keyframe 未复刻，构图静态显示（同 C-1）。
// - `Fit` 的 ResizeObserver → `onLayout` + signal。
// - input/textarea 的 `focus:` 样式与 hover 态：NSH 无伪类，保留基础样式。
// - 安全区 env() 用固定 padding 近似，真实安全区归宿主壳。
// - SVG 连线（step 2）用 Canvas 复刻：几何一致，虚线 setLineDash。

import { Canvas, Path2D } from "nsh/canvas"
import { Input, Scroll, Text, View, effect, signal, type JSX } from "nsh"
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
import Avatar, { AppTile } from "./Avatar"
import ComputerScreen, { Scaled, Wallpaper } from "./ComputerScreen"
import { Icon, Spinner } from "./Icon"

export interface OnboardingResult {
  apps: AppId[]
  bot?: Look & { name: string; desc: string }
}

// Salesforce is left out so the Sales Outbound demo can still ask you to sign in.
export const CHOICES: AppId[] = [
  "gmail",
  "calendar",
  "slack",
  "linkedin",
  "hex",
  "notion",
  "ramp",
]
const DEFAULT_APPS = CHOICES.filter((a) => INITIAL_CONNECTIONS[a])
const look = (id: string) => ONBOARDING_LOOKS.find((b) => b.id === id)!
const STEPS = 4

/** Scales a fixed-size composition to fit (contain) its container. */
function Fit({
  w,
  h,
  children,
}: {
  w: number
  h: number
  children: JSX.Element
}) {
  const size = signal<{ w: number; h: number } | null>(null)
  const s = () => {
    const b = size()
    if (!b) return 0
    return Math.max(0, Math.min((b.w - 24) / w, (b.h - 24) / h, 1.35))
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
      onLayout={(e) => size.set({ w: e.width, h: e.height })}
    >
      <View
        style={{
          flexShrink: 0,
          width: w,
          height: h,
          transform: [{ scale: s() }],
        }}
      >
        {children}
      </View>
    </View>
  )
}

function Float({
  x,
  y,
  d = 0,
  children,
}: {
  x: number
  y: number
  d?: number
  children: JSX.Element
}) {
  return (
    <View style={{ position: "absolute", left: x, top: y }}>{children}</View>
  )
}

function Glass({
  style,
  children,
}: {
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
        ...style,
      }}
    >
      {children}
    </View>
  )
}

function CheckBadge({ size, stroke }: { size: number; stroke: number }) {
  return (
    <Canvas
      style={{ width: size, height: size }}
      draw={(ctx) => {
        ctx.lineWidth = stroke
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        ctx.strokeStyle = "#fff"
        ctx.stroke(new Path2D("m5 12.5 4.5 4.5L19 7.5"))
      }}
    />
  )
}

/** 设计稿 `Visual` 里的 step 2 连线（SVG `<line>` → Canvas）。 */
function Web({ apps }: { apps: AppId[] }) {
  return (
    <Canvas
      style={{ position: "absolute", left: 0, top: 0, width: 440, height: 440 }}
      draw={(ctx) => {
        CHOICES.forEach((a, i) => {
          const t = (i / CHOICES.length) * Math.PI * 2 - Math.PI / 2
          const on = apps.includes(a)
          ctx.beginPath()
          ctx.moveTo(220, 220)
          ctx.lineTo(220 + Math.cos(t) * 158, 220 + Math.sin(t) * 158)
          ctx.strokeStyle = "rgba(255,255,255,0.85)"
          ctx.globalAlpha = on ? 0.85 : 0.2
          ctx.lineWidth = on ? 2 : 1.5
          ctx.setLineDash(on ? [] : [4, 6])
          ctx.stroke()
          ctx.globalAlpha = 1
        })
      }}
    />
  )
}

function Visual({
  step,
  apps,
  bot,
}: {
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
        backgroundColor: "#1f5b8c",
      }}
    >
      <Wallpaper />
      <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}>
        {step === 0 && (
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
                  11 sequences drafted
                </Text>
              </Glass>
            </Float>
            <Float x={40} y={370} d={900}>
              <Glass style={{ maxWidth: 240, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text style={{ fontSize: 13, lineHeight: 17, color: "rgba(0,0,0,0.75)" }}>
                  inbox at zero. 5 drafts parked for you.
                </Text>
              </Glass>
            </Float>
          </Fit>
        )}

        {step === 1 && (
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
                Find accounts showing expansion signals. Draft outreach in my
                voice.
              </Text>
            </View>
            <View style={{ position: "absolute", left: 8, top: 104, width: 320 }}>
              <Glass style={{ padding: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600" }}>Computer</Text>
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
                      You're in control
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
                    Approval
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
                  11 sequences ready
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
                      Approve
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
                    <Text style={{ fontSize: 12.5, fontWeight: "500" }}>Not yet</Text>
                  </View>
                </View>
              </Glass>
            </View>
          </Fit>
        )}

        {step === 2 && (
          <Fit w={440} h={440}>
            <Web apps={apps} />
            <View
              style={{
                position: "absolute",
                left: 220 - 60,
                top: 220 - 60,
                width: 120,
                height: 120,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.9)",
                backdropFilter: "blur(24px)",
                boxShadow: "0 20px 50px -18px rgba(40,10,0,.6)",
              }}
            >
              <Avatar look={look("sales")} size={70} />
            </View>
            {CHOICES.map((a, i) => {
              const t = (i / CHOICES.length) * Math.PI * 2 - Math.PI / 2
              const on = apps.includes(a)
              return (
                <View
                  style={{
                    position: "absolute",
                    left: 220 + Math.cos(t) * 158 - 32,
                    top: 220 + Math.sin(t) * 158 - 32,
                    width: 64,
                    height: 64,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 20,
                    backgroundColor: "#fff",
                    opacity: on ? 1 : 0.5,
                    transform: on ? undefined : [{ scale: 0.9 }],
                    boxShadow: "0 14px 30px -12px rgba(40,10,0,.55)",
                  }}
                >
                  <AppTile app={a} size={40} />
                  {on && (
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
                        borderColor: "#fff",
                      }}
                    >
                      <CheckBadge size={12} stroke={3} />
                    </View>
                  )}
                </View>
              )
            })}
          </Fit>
        )}

        {step === 3 && (
          <Fit w={420} h={420}>
            <View style={{ position: "absolute", left: 210 - 74, top: 40 }}>
              <View
                style={{
                  position: "absolute",
                  left: -49,
                  top: -49,
                  width: 296,
                  height: 296,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.4)",
                  filter: "blur(60px)",
                }}
              />
              <Avatar look={bot} size={148} />
            </View>
            <View style={{ position: "absolute", left: 210 - 120, top: 214, width: 240, alignItems: "center" }}>
              <Glass style={{ borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 }}>
                <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
                  {bot.name || "Your bot"}
                </Text>
              </Glass>
            </View>
            <View style={{ position: "absolute", left: 210 - 165, top: 278, width: 330 }}>
              <Glass style={{ borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12 }}>
                <Text style={{ fontSize: 14.5, lineHeight: 21, color: "rgba(0,0,0,0.8)" }}>
                  Hi, I'm {bot.name || "your new bot"}.{" "}
                  {bot.desc
                    ? "I'll take care of that and check in when I need you."
                    : "What should I take off your plate?"}
                </Text>
              </Glass>
            </View>
          </Fit>
        )}
      </View>
    </View>
  )
}

const HOW = [
  {
    icon: "chat" as const,
    title: "Tell it what to do",
    body: "Describe the job in plain words, like you would to a teammate.",
  },
  {
    icon: "monitor" as const,
    title: "It works on its own computer",
    body: "It signs in to your apps, researches, and drafts. Watch live or take over anytime.",
  },
  {
    icon: "shield" as const,
    title: "Nothing ships without your OK",
    body: "Sends, payments, and sign-ins wait for you. Then you get a clear report.",
  },
]

export default function Onboarding({
  onFinish,
}: {
  onFinish: (r: OnboardingResult) => void
}) {
  const step = signal(0)
  const apps = signal<AppId[]>(DEFAULT_APPS)
  const connecting = signal(false)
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
      onFinish({ apps: apps(), bot: bot() })
      return
    }
    step.set(s + 1)
  }
  const skip = () =>
    onFinish({ apps: step() >= 2 ? apps() : DEFAULT_APPS })

  // P0.13：进入「连接应用」步时自动扫一次本机模型配置（宿主桥未连时空转）。
  effect(() => {
    if (step() === 2 && bridgeOnline() && modelImports().length === 0) {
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
    if (s === 0) return "Get started"
    if (s === 1) return "Continue"
    if (s === 2)
      return connecting()
        ? "Connecting…"
        : apps().length
          ? `Connect ${apps().length} app${apps().length > 1 ? "s" : ""}`
          : "Continue without apps"
    return bot().name ? `Create ${bot().name}` : "Name your bot"
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#ECEBE8" }}>
      <View style={{ flex: 1, flexDirection: "row", overflow: "hidden", backgroundColor: "#fff" }}>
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
              <View
                onPress={() => step.update((s) => Math.max(0, s - 1))}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  width: 40,
                  height: 40,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  visibility: step() === 0 ? "hidden" : "visible",
                }}
              >
                <Icon name="chevronLeft" size={24} strokeWidth={2} color="rgba(0,0,0,0.6)" />
              </View>
              <View
                accessibilityLabel={`Step ${step() + 1} of ${STEPS}`}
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
              <View
                onPress={skip}
                accessibilityRole="button"
                style={{
                  height: 40,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  paddingHorizontal: 12,
                  visibility: step() === STEPS - 1 ? "hidden" : "visible",
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                  Skip
                </Text>
              </View>
            </View>
          </View>

          {/* 内容 */}
          <Scroll style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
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
                    Welcome to Bots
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
                    Hand off the work.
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
                    Keep the say.
                  </Text>
                  <Text
                    style={{
                      marginTop: 16,
                      fontSize: 16.5,
                      lineHeight: 25.6,
                      color: "rgba(0,0,0,0.6)",
                    }}
                  >
                    Create bots that sign in to your apps, do the busywork on
                    their own computer, and check with you before anything
                    important happens.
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
                          <Icon name={icon} size={21} />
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
                    Connect your apps
                  </Text>
                  <Text
                    style={{
                      marginTop: 8,
                      fontSize: 15.5,
                      lineHeight: 23,
                      color: "rgba(0,0,0,0.55)",
                    }}
                  >
                    Pick what your bots can use. You can change this anytime in
                    Settings.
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
                      const on = apps().includes(a)
                      return (
                        <View
                          onPress={() => toggle(a)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          style={{
                            position: "relative",
                            flexDirection: "column",
                            alignItems: "flex-start",
                            gap: 10,
                            borderRadius: 18,
                            padding: 14,
                            backgroundColor: on ? "#F4F4F1" : "#fff",
                            boxShadow: on
                              ? "inset 0 0 0 1.5px #141414"
                              : "inset 0 0 0 1px rgba(0,0,0,.09)",
                          }}
                        >
                          <AppTile app={a} size={32} />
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
                              {APP_SCOPES[a]}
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
                              ...(on
                                ? { backgroundColor: "#141414" }
                                : { boxShadow: "inset 0 0 0 1.5px rgba(0,0,0,.18)" }),
                            }}
                          >
                            {on && <CheckBadge size={12} stroke={3} />}
                          </View>
                        </View>
                      )
                    })}
                  </View>
                  <View
                    style={{
                      marginTop: 16,
                      borderRadius: 18,
                      padding: 14,
                      backgroundColor: "#F4F4F1",
                      gap: 10,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Icon name="sparkle" size={16} color="rgba(0,0,0,0.55)" />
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
                              <View
                                onPress={() => applyModelImport(c.id)}
                                accessibilityRole="button"
                                style={{
                                  flexShrink: 0,
                                  borderRadius: 999,
                                  backgroundColor: "#141414",
                                  paddingHorizontal: 12,
                                  paddingVertical: 6,
                                }}
                              >
                                <Text style={{ fontSize: 12.5, fontWeight: "500", color: "#fff" }}>
                                  {modelImportState().busy ? "导入中…" : "导入"}
                                </Text>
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
                      <Icon name="lock" size={15} color="rgba(0,0,0,0.45)" />
                    </View>
                    <Text style={{ flex: 1, fontSize: 13, lineHeight: 16.3, color: "rgba(0,0,0,0.45)" }}>
                      Bots sign in on their own computer. Your passwords never
                      leave it.
                    </Text>
                  </View>
                </View>
              )}

              {step() === 3 && (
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
                        Create your first bot
                      </Text>
                      <Text
                        style={{
                          marginTop: 8,
                          fontSize: 15.5,
                          lineHeight: 23,
                          color: "rgba(0,0,0,0.55)",
                        }}
                      >
                        Start from a template or make your own.
                      </Text>
                    </View>
                    {!desktop && <Avatar look={lk()} size={56} />}
                  </View>
                  <View style={{ marginTop: 20, gap: 8 }}>
                    {[...TEMPLATES, null].map((t, i) => {
                      const on = tpl() === i
                      return (
                        <View
                          onPress={() => pickTemplate(i)}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                            borderRadius: 18,
                            padding: 12,
                            backgroundColor: on ? "#F4F4F1" : "transparent",
                            boxShadow: on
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
                              <Icon name="plus" size={18} color="rgba(0,0,0,0.45)" />
                            </View>
                          )}
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontSize: 15, fontWeight: "500" }}>
                              {t?.name ?? "Start from scratch"}
                            </Text>
                            <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
                              {t?.desc ?? "Name it and describe the job yourself"}
                            </Text>
                          </View>
                        </View>
                      )
                    })}
                  </View>

                  <View style={{ marginTop: 20 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                      Name
                    </Text>
                    <Input
                      value={name()}
                      onChangeText={name.set}
                      placeholder="e.g. Research Assistant"
                      placeholderTextColor="rgba(0,0,0,0.35)"
                      style={{
                        marginTop: 6,
                        height: 48,
                        borderRadius: 14,
                        backgroundColor: "rgba(0,0,0,0.045)",
                        paddingHorizontal: 16,
                        fontSize: 16,
                      }}
                    />
                  </View>
                  {tpl() === TEMPLATES.length && (
                    <View style={{ marginTop: 12 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                        What should it do?
                      </Text>
                      <Input
                        multiline
                        value={desc()}
                        onChangeText={desc.set}
                        placeholder="Describe the job in a sentence"
                        placeholderTextColor="rgba(0,0,0,0.35)"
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
                        }}
                      />
                    </View>
                  )}
                  <View style={{ marginTop: 16, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {COLORS.map((c) => (
                      <View
                        onPress={() => lk.update((l) => ({ ...l, color: c }))}
                        accessibilityRole="button"
                        accessibilityLabel={`Color ${c}`}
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
                  </View>
                </View>
              )}
            </View>
          </Scroll>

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
              <View
                onPress={next}
                disabled={step() === STEPS - 1 && !bot().name}
                accessibilityRole="button"
                style={{
                  height: 52,
                  width: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  opacity: step() === STEPS - 1 && !bot().name ? 0.3 : 1,
                }}
              >
                {connecting() && <Spinner size={16} color="#fff" />}
                <Text style={{ fontSize: 16, fontWeight: "500", color: "#fff" }}>
                  {primary()}
                </Text>
              </View>
              {step() === STEPS - 1 && (
                <View
                  onPress={() => onFinish({ apps: apps() })}
                  accessibilityRole="button"
                  style={{ height: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 }}
                >
                  <Text style={{ fontSize: 14.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
                    Skip for now
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
    </View>
  )
}

export { cn }

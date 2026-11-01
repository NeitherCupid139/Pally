// ComputerScreen —— bot 的电脑画面（Wallpaper / Login / Accounts / BotCursor）。
//
// 画法：`<Canvas>`；壁纸渐变按各路径的包围盒换算成用户空间坐标。
//
// 平台差异（编号见 COMPAT.md）：
// - `feTurbulence` 颗粒与 `mix-blend-overlay`：Canvas 无 SVG 滤镜，省略（C-18）。
// - `feGaussianBlur(2.5)` 山体软化：未用 ctx filter，边缘更锐（C-18）。
// - 扫描线与光标动画用内置 `pulse` / 静态近似（C-1）。
// - `Scaled` 用 `onLayout` + signal 驱动 scale（无 ResizeObserver）。
// - 不可交互的输入用 `readonly`（无 `editable={false}`，无 focus 描边）。

import { Canvas, Path2D } from "nsh"
import { Input } from "nsh/base"
import { Text, View, signal, type Bounds, type JSX  } from "nsh"
import { Spinner } from "./Spinner"

export type Screen = "login" | "loading" | "accounts" | "desktop"

/** 容器尺寸（onLayout 驱动），用于把固定尺寸构图缩放进容器。 */
function useMeasuredSize() {
  const size = signal<{ w: number; h: number } | null>(null)
  return {
    size,
    onLayout: ({ bounds }: { bounds: Bounds }) =>
      size.set({ w: bounds.size.width, h: bounds.size.height }),
  }
}

/** 三段山体路径（高斯模糊软化未复刻，边缘更锐，见 COMPAT C-18）。 */
const MOUNTAINS: { d: string; box: [number, number, number, number]; stops: [number, string][] }[] = [
  {
    d: "M0 770C140 730 250 650 370 600c50-20 90-46 140-8 80 60 130 130 220 210v198H0Z",
    box: [0, 592, 730, 1000],
    stops: [
      [0, "#8a3a2c"],
      [0.45, "#3d2420"],
      [1, "#1b2a17"],
    ],
  },
  {
    d: "M540 1000c150-140 300-240 430-370 80-80 130-140 185-165 50-22 95 30 140 70 100 86 200 150 305 190v275Z",
    box: [540, 465, 1600, 1000],
    stops: [
      [0, "#f9a83c"],
      [0.4, "#f0631f"],
      [0.8, "#c02a17"],
      [1, "#5d1712"],
    ],
  },
  {
    d: "M0 880c200-40 380-20 560 20 200 40 340 20 540 50 200 30 350 10 500-10v60H0Z",
    box: [0, 880, 1600, 1000],
    stops: [
      [0, "#4a6328"],
      [1, "#142010"],
    ],
  },
]

/** 壁纸：1600×1000 的天空 + 光晕 + 三段山，cover 铺满容器。 */
export function Wallpaper() {
  const { size, onLayout } = useMeasuredSize()
  // xMidYMid slice = cover
  const s = () => {
    const b = size()
    return b ? Math.max(b.w / 1600, b.h / 1000) : 1
  }
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        overflow: "hidden",
      }}
      onLayout={onLayout}
    >
      <Canvas
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 1600 * s(),
          height: 1000 * s(),
        }}
        draw={(ctx) => {
          ctx.save()
          ctx.scale(s(), s())
          // sky（linearGradient #sky，y 向）
          const sky = ctx.createLinearGradient(0, 0, 0, 1000)
          sky.addColorStop(0, "#1f5b8c")
          sky.addColorStop(0.3, "#4a7ea8")
          sky.addColorStop(0.56, "#c99aa8")
          sky.addColorStop(0.74, "#f1a690")
          sky.addColorStop(1, "#f6b67e")
          ctx.fillStyle = sky
          ctx.fillRect(0, 0, 1600, 1000)
          // glow（radialGradient #glow：cx .58 cy .62 r .55）
          const glow = ctx.createRadialGradient(928, 620, 0, 928, 620, 880)
          glow.addColorStop(0, "rgba(255,212,171,0.6)")
          glow.addColorStop(1, "rgba(255,212,171,0)")
          ctx.fillStyle = glow
          ctx.fillRect(0, 0, 1600, 1000)
          // 山体（渐变换算为路径包围盒的用户空间）
          for (const m of MOUNTAINS) {
            const g = ctx.createLinearGradient(m.box[0], m.box[1], m.box[2], m.box[3])
            for (const [o, c] of m.stops) g.addColorStop(o, c)
            ctx.fillStyle = g
            ctx.fill(new Path2D(m.d))
          }
          ctx.restore()
        }}
      />
    </View>
  )
}

/** 浏览器铬 + 地址栏。 */
function BrowserWindow(props: {
  url: string
  maxWidth?: number
  children: JSX.Element
}) {
  return (
    <View
      style={{
        width: "100%",
        maxWidth: props.maxWidth,
        overflow: "hidden",
        borderRadius: 10,
        backgroundColor: "#fff",
        boxShadow:
          "0 24px 60px -12px rgba(20,10,0,.5), 0 0 0 0.5px rgba(0,0,0,.2)",
      }}
    >
      <View
        style={{
          height: 32,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(0,0,0,0.06)",
          backgroundColor: "#f6f6f5",
          paddingHorizontal: 12,
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.15)",
            }}
          />
        ))}
        <View
          style={{
            flex: 1,
            marginHorizontal: "18%",
            height: 20,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            borderRadius: 6,
            backgroundColor: "rgba(0,0,0,0.05)",
          }}
        >
          <SmallLock />
          <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{props.url}</Text>
        </View>
        <View style={{ width: 29 }} />
      </View>
      {props.children}
    </View>
  )
}

/** 地址栏里的小锁（比主图标集更小，就地绘制）。 */
function SmallLock() {
  return (
    <Canvas
      style={{ width: 9, height: 9 }}
      draw={(ctx) => {
        ctx.lineWidth = 2.2
        ctx.lineCap = "round"
        ctx.strokeStyle = "rgba(0,0,0,0.45)"
        ctx.stroke(new Path2D("M8 10.5V8a4 4 0 0 1 8 0v2.5"))
        ctx.stroke(new Path2D("M4.5 10.5h15v10h-15z"))
      }}
    />
  )
}

function SalesforceLogo() {
  return (
    <Canvas
      style={{ width: 56, height: 40 }}
      draw={(ctx) => {
        ctx.fillStyle = "#00A1E0"
        ctx.fill(
          new Path2D(
            "M23 8.5a9.5 9.5 0 0 1 15.2 1.7 11 11 0 1 1 3.8 21.2 8 8 0 0 1-11 3.6A9.8 9.8 0 0 1 13 33a8.8 8.8 0 0 1-3-17.2A10 10 0 0 1 23 8.5Z",
          ),
        )
      }}
    />
  )
}

function Login(props: {
  interactive: boolean
  loading: boolean
  onSubmit?: () => void
}) {
  const email = signal("")
  const pw = signal("")
  const ready = () => email().trim() && pw().trim()
  const field = {
    height: 40,
    width: "100%" as const,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.1)",
    backgroundColor: "#fafafa",
    paddingHorizontal: 12,
    fontSize: 13,
    color: "#000",
    placeholderColor: "rgba(0,0,0,0.35)",
  }
  const submit = () => {
    if (props.interactive && ready() && !props.loading) props.onSubmit?.()
  }
  return (
    <BrowserWindow url="login.salesforce.com" maxWidth={400}>
      <View
        style={{
          flexDirection: "column",
          alignItems: "center",
          paddingHorizontal: 36,
          paddingBottom: 32,
          paddingTop: 28,
        }}
      >
        <SalesforceLogo />
        <Text style={{ marginTop: 12, fontSize: 17, fontWeight: "600", letterSpacing: -0.2, color: "#000" }}>
          登录 Salesforce
        </Text>
        <Text style={{ marginTop: 4, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
          northbeam.my.salesforce.com
        </Text>
        <View style={{ marginTop: 24, width: "100%", gap: 10 }}>
          <Input
            placeholder="邮箱"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email()}
            onChange={({ value }: { value: string }) => email.set(value)}
            readonly={!props.interactive}
            autoFocus={props.interactive}
            style={field}
          />
          <Input
            placeholder="密码"
            masked
            autoCapitalize="none"
            autoCorrect={false}
            value={pw()}
            onChange={({ value }: { value: string }) => pw.set(value)}
            readonly={!props.interactive}
            onSubmit={submit}
            style={field}
          />
        </View>
        <View
          onPress={submit}
          disabled={!props.interactive}
          role="button"
          style={{
            marginTop: 16,
            height: 40,
            width: "100%",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            borderRadius: 8,
            backgroundColor: "#2f2f2f",
            opacity: props.interactive && !ready() ? 0.5 : 1,
          }}
        >
          {props.loading ? (
            <Spinner size={15} color="#fff" />
          ) : (
            <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>
              登录
            </Text>
          )}
        </View>
        <Text style={{ marginTop: 16, fontSize: 11.5, color: "#0b5cab" }}>
          忘记密码？
        </Text>
      </View>
    </BrowserWindow>
  )
}

const ACCOUNTS: [string, string, string][] = [
  ["Northwind Traders", "$184k", "扩张中"],
  ["Globex", "$126k", "平稳"],
  ["Initech", "$98k", "扩张中"],
  ["Umbrella Health", "$240k", "续约中"],
  ["Soylent", "$62k", "扩张中"],
  ["Hooli", "$310k", "平稳"],
  ["Stark Logistics", "$77k", "扩张中"],
  ["Wayne Biotech", "$143k", "有流失风险"],
]

function Accounts(props: { scanning: boolean }) {
  const cell = (grow: number) => ({ flexGrow: grow, flexBasis: 0, minWidth: 0 })
  return (
    <BrowserWindow url="northbeam.lightning.force.com" maxWidth={620}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 16, paddingTop: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View>
            <Text style={{ fontSize: 10.5, fontWeight: "500", textTransform: "uppercase", letterSpacing: 1, color: "rgba(0,0,0,0.4)" }}>
              客户
            </Text>
            <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2, color: "#000" }}>
              我的客户
            </Text>
          </View>
          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
            共 38 条 · 负责人：Armand Segall
          </Text>
        </View>
        <View
          style={{
            marginTop: 12,
            flexDirection: "row",
            gap: 8,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.08)",
            paddingBottom: 6,
          }}
        >
          <Text style={{ ...cell(1.6), fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            客户名称
          </Text>
          <Text style={{ ...cell(0.8), fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            年度营收
          </Text>
          <Text style={{ ...cell(0.8), fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            信号
          </Text>
        </View>
        <View style={{ position: "relative" }}>
          {props.scanning && (
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: 34,
                borderRadius: 6,
                backgroundColor: "rgba(247,149,59,0.12)",
                borderWidth: 1,
                borderColor: "rgba(247,149,59,0.4)",
                animationName: "pulse",
                animationDuration: "1.6s",
                animationIterationCount: "infinite",
                pointerEvents: "none",
              }}
            />
          )}
          {ACCOUNTS.map(([n, arr, sig]) => (
            <View
              style={{
                height: 34,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderBottomWidth: 1,
                borderBottomColor: "rgba(0,0,0,0.05)",
              }}
            >
              <Text style={{ ...cell(1.6), fontSize: 12, fontWeight: "500", color: "#0b5cab" }}>
                {n}
              </Text>
              <Text style={{ ...cell(0.8), fontSize: 12, color: "rgba(0,0,0,0.8)", fontVariant: ["tabular-nums"] }}>
                {arr}
              </Text>
              <View style={cell(0.8)}>
                <Text
                  style={{
                    alignSelf: "flex-start",
                    borderRadius: 4,
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    fontSize: 10.5,
                    color: sig === "扩张中" ? "#047857" : "rgba(0,0,0,0.55)",
                    backgroundColor: sig === "扩张中" ? "#ECFDF5" : "rgba(0,0,0,0.04)",
                  }}
                >
                  {sig}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </BrowserWindow>
  )
}

/** bot 光标（动画未复刻，静态显示，见 COMPAT C-1）。 */
export function BotCursor(props: { name: string; color: string }) {
  return (
    <View
      style={{ position: "absolute", left: "40%", top: "40%", zIndex: 10, pointerEvents: "none" }}
    >
      <Canvas
        style={{ width: 18, height: 18 }}
        draw={(ctx) => {
          const p = new Path2D("M3 2l13 6.5-5.6 1.6L8 16 3 2Z")
          ctx.lineWidth = 1.4
          ctx.lineJoin = "round"
          ctx.fillStyle = props.color
          ctx.strokeStyle = "#fff"
          ctx.fill(p)
          ctx.stroke(p)
        }}
      />
      <View
        style={{
          alignSelf: "flex-start",
          marginLeft: 12,
          marginTop: -2,
          borderRadius: 999,
          paddingHorizontal: 8,
          paddingVertical: 2,
          backgroundColor: props.color,
          boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
        }}
      >
        <Text style={{ fontSize: 11, fontWeight: "500", color: "#fff" }}>{props.name}</Text>
      </View>
    </View>
  )
}

export default function ComputerScreen(props: {
  screen: Screen
  interactive?: boolean
  onSubmit?: () => void
  bot: { name: string; color: string }
}) {
  const interactive = () => props.interactive ?? false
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
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
        }}
      >
        {(props.screen === "login" || props.screen === "loading") && (
          <Login
            interactive={interactive()}
            loading={props.screen === "loading"}
            onSubmit={props.onSubmit}
          />
        )}
        {props.screen === "accounts" && <Accounts scanning={!interactive()} />}
        {props.screen === "desktop" && (
          <View
            style={{
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.2)",
              paddingHorizontal: 16,
              paddingVertical: 8,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.3)",
              backdropFilter: "blur(10px)",
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>
              现在没有在跑的任务
            </Text>
          </View>
        )}
      </View>
      {props.screen === "accounts" && !interactive() && (
        <BotCursor name={props.bot.name} color={props.bot.color} />
      )}
    </View>
  )
}

/** 固定设计尺寸渲染 children，并按容器宽度缩放。 */
export function Scaled(props: {
  w: number
  h: number
  children: JSX.Element
}) {
  const { size, onLayout } = useMeasuredSize()
  const s = () => (size() ? size()!.w / props.w : 0.7)
  return (
    <View
      style={{ position: "relative", width: "100%", aspectRatio: props.w / props.h, overflow: "hidden" }}
      onLayout={onLayout}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: props.w,
          height: props.h,
          transform: [{ scale: s() }],
          transformOrigin: "0 0",
        }}
      >
        {props.children}
      </View>
    </View>
  )
}


// ComputerScreen —— 与 apps/design/src/components/ComputerScreen.tsx 一一对应。
//
// 设计稿是内联 `<svg>` + SVG filter；NSH 用 `<Canvas>` 复刻。
//
// 差异（记入 COMPAT.md）：
// - Wallpaper 的 `feTurbulence` 颗粒与 `mix-blend-overlay`：Canvas 无法复刻，省略。
// - 山体 `feGaussianBlur(2.5)` 软化：ctx filter 未用，边缘比设计稿锐。
// - SVG 渐变是 objectBoundingBox 坐标；这里按各路径的包围盒换算成用户空间，
//   色标一致、几何为近似。
// - `anim-scan`（Accounts 扫描线）与 `anim-botcursor`：自定义 keyframe，
//   分别用内置 `pulse` / 静态近似（同 C-1）。
// - `Scaled` 的 ResizeObserver → `onLayout` + signal（容器宽度驱动 scale）。
// - input 的 `focus:` ring / `readOnly`：NSH 输入框无 focus 样式；不可交互时
//   用 `editable={false}`。

import { Canvas, Path2D } from "nsh/canvas"
import { Input, Text, View, signal, type JSX } from "nsh"
import { cn } from "../lib"
import { Spinner } from "./Icon"

export type Screen = "login" | "loading" | "accounts" | "desktop"

/** 容器尺寸（onLayout 驱动），用于把固定尺寸构图缩放进容器。 */
function useMeasuredSize() {
  const size = signal<{ w: number; h: number } | null>(null)
  return {
    size,
    onLayout: (e: { width: number; height: number }) =>
      size.set({ w: e.width, h: e.height }),
  }
}

/** 设计稿 `<defs>` 里的三段山体路径（`filter=soft` 的高斯模糊未复刻）。 */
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

/** 设计稿的 `<Wallpaper>`：1600×1000 的天空 + 光晕 + 三段山，cover 铺满容器。 */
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

/** 设计稿的 `BrowserWindow`（浏览器铬 + 地址栏）。 */
function BrowserWindow({
  url,
  maxWidth,
  children,
}: {
  url: string
  maxWidth?: number
  children: JSX.Element
}) {
  return (
    <View
      style={{
        width: "100%",
        maxWidth,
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
          <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{url}</Text>
        </View>
        <View style={{ width: 29 }} />
      </View>
      {children}
    </View>
  )
}

/** 地址栏里的小锁（设计稿 `<Lock size={9}>`；比主图标集更小，就地绘制）。 */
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

function Login({
  interactive,
  loading,
  onSubmit,
}: {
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
  }
  const submit = () => {
    if (interactive && ready() && !loading) onSubmit?.()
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
          Log in to Salesforce
        </Text>
        <Text style={{ marginTop: 4, fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
          northbeam.my.salesforce.com
        </Text>
        <View style={{ marginTop: 24, width: "100%", gap: 10 }}>
          <Input
            placeholder="Email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email()}
            onChangeText={email.set}
            editable={interactive}
            autoFocus={interactive}
            style={field}
          />
          <Input
            placeholder="Password"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={pw()}
            onChangeText={pw.set}
            editable={interactive}
            onSubmitEditing={submit}
            style={field}
          />
        </View>
        <View
          onPress={submit}
          disabled={!interactive}
          accessibilityRole="button"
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
            opacity: interactive && !ready() ? 0.5 : 1,
          }}
        >
          {loading ? (
            <Spinner size={15} color="#fff" />
          ) : (
            <Text style={{ fontSize: 13, fontWeight: "500", color: "#fff" }}>
              Log in
            </Text>
          )}
        </View>
        <Text style={{ marginTop: 16, fontSize: 11.5, color: "#0b5cab" }}>
          Forgot your password?
        </Text>
      </View>
    </BrowserWindow>
  )
}

const ACCOUNTS: [string, string, string][] = [
  ["Northwind Traders", "$184k", "Expanding"],
  ["Globex", "$126k", "Stable"],
  ["Initech", "$98k", "Expanding"],
  ["Umbrella Health", "$240k", "Renewal"],
  ["Soylent", "$62k", "Expanding"],
  ["Hooli", "$310k", "Stable"],
  ["Stark Logistics", "$77k", "Expanding"],
  ["Wayne Biotech", "$143k", "At risk"],
]

function Accounts({ scanning }: { scanning: boolean }) {
  const cell = (grow: number) => ({ flexGrow: grow, flexBasis: 0, minWidth: 0 })
  return (
    <BrowserWindow url="northbeam.lightning.force.com" maxWidth={620}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 16, paddingTop: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View>
            <Text style={{ fontSize: 10.5, fontWeight: "500", textTransform: "uppercase", letterSpacing: 1, color: "rgba(0,0,0,0.4)" }}>
              Accounts
            </Text>
            <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2, color: "#000" }}>
              My Accounts
            </Text>
          </View>
          <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.45)" }}>
            38 items · Owner: Armand Segall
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
            Account name
          </Text>
          <Text style={{ ...cell(0.8), fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            ARR
          </Text>
          <Text style={{ ...cell(0.8), fontSize: 10.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
            Signal
          </Text>
        </View>
        <View style={{ position: "relative" }}>
          {scanning && (
            <View
              pointerEvents="none"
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
                    color: sig === "Expanding" ? "#047857" : "rgba(0,0,0,0.55)",
                    backgroundColor: sig === "Expanding" ? "#ECFDF5" : "rgba(0,0,0,0.04)",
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

/** 设计稿的 `BotCursor`（`anim-botcursor` 未复刻，静态显示）。 */
export function BotCursor({ name, color }: { name: string; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: "40%", top: "40%", zIndex: 10 }}
    >
      <Canvas
        style={{ width: 18, height: 18 }}
        draw={(ctx) => {
          const p = new Path2D("M3 2l13 6.5-5.6 1.6L8 16 3 2Z")
          ctx.lineWidth = 1.4
          ctx.lineJoin = "round"
          ctx.fillStyle = color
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
          backgroundColor: color,
          boxShadow: "0 1px 2px rgba(0,0,0,0.2)",
        }}
      >
        <Text style={{ fontSize: 11, fontWeight: "500", color: "#fff" }}>{name}</Text>
      </View>
    </View>
  )
}

export default function ComputerScreen({
  screen,
  interactive = false,
  onSubmit,
  bot,
}: {
  screen: Screen
  interactive?: boolean
  onSubmit?: () => void
  bot: { name: string; color: string }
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
        {(screen === "login" || screen === "loading") && (
          <Login
            interactive={interactive}
            loading={screen === "loading"}
            onSubmit={onSubmit}
          />
        )}
        {screen === "accounts" && <Accounts scanning={!interactive} />}
        {screen === "desktop" && (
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
              Nothing running right now
            </Text>
          </View>
        )}
      </View>
      {screen === "accounts" && !interactive && (
        <BotCursor name={bot.name} color={bot.color} />
      )}
    </View>
  )
}

/** 固定设计尺寸渲染 children，并按容器宽度缩放（设计稿的 `Scaled`）。 */
export function Scaled({
  w,
  h,
  children,
}: {
  w: number
  h: number
  children: JSX.Element
}) {
  const { size, onLayout } = useMeasuredSize()
  const s = () => (size() ? size()!.w / w : 0.7)
  return (
    <View
      style={{ position: "relative", width: "100%", aspectRatio: w / h, overflow: "hidden" }}
      onLayout={onLayout}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: w,
          height: h,
          transform: [{ scale: s() }],
          transformOrigin: "0 0",
        }}
      >
        {children}
      </View>
    </View>
  )
}

export { cn }

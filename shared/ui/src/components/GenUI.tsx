// GenUI —— 与 apps/design/src/components/GenUI.tsx 一一对应。
// 四张 P1 流程卡：HotelsCard / RideCard / PrCard / DeployCard。
// 由 `Messages.tsx` 的 hotels / ride / pr / deploy 分支渲染。
//
// 差异（记入 COMPAT.md）：
// - SVG 地图（CityMap / RegionMap / Sparkline）→ Canvas 逐路径复刻；
//   SVG `<text>` 的 letter-spacing 未复刻（Canvas 无字距）。
// - RegionMap 的 `animateMotion`（路线上的行驶小车）与 `anim-dash`（虚线流动）
//   无对应 API：路线静态显示。
// - 酒店横条聚焦时自动滚到对应卡片（scrollTo + offsetLeft）：ref 无偏移查询，
//   改为仅聚焦高亮，点卡片本身切换。
// - Directions 是外链 `<a>`：NSH 无浏览器跳转 API，宿主壳接入后替换为系
//   统打开；当前为静态按钮。
// - 等宽字体（font-mono）用 `monospace` 泛型族，由平台解析。
// - 终端光标 `anim-caret` 用内置 `pulse` 近似；`anim-msg` / `anim-fade` 未复刻。

import { Canvas, Path2D } from "nsh/canvas"
import { Scroll, Text, View, signal, type JSX } from "nsh"
import { Image } from "nsh/image"
import type { Hotel, Message } from "../data"
import { glass, glassDark } from "../theme"
import { AppTile } from "./Avatar"
import { Icon, Spinner } from "./Icon"
import type { Actions } from "./Messages"
import { Btn, Card, Pill, Resolved } from "./ui"

/* ------------------------------------------------------------------ maps */

/**
 * Places an overlay (anchored bottom-center) at a coordinate on the 400×200
 * map canvas. `w` 是锚定物的宽度（用于水平居中，NSH 无百分比 translate）。
 */
function At({
  x,
  y,
  w,
  children,
}: {
  x: number
  y: number
  w: number
  children: JSX.Element
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: `${x / 4}%`,
        top: `${y / 2}%`,
        width: w,
        height: 0,
        marginLeft: -w / 2,
        alignItems: "center",
      }}
    >
      {children}
    </View>
  )
}

const MAP_BLOCKS: [number, number, number, number][] = [
  [14, 40, 38, 48],
  [70, 40, 42, 48],
  [128, 40, 26, 48],
  [14, 106, 38, 56],
  [70, 106, 42, 56],
  [128, 106, 26, 56],
  [206, 40, 22, 48],
  [262, 106, 22, 56],
  [300, 136, 44, 26],
]

const labelFont = (size: number) => `600 ${size}px sans-serif`
const LABEL_COLOR = "rgba(0,0,0,0.3)"

/** 京都街区图（设计稿 SVG 逐路径转 Canvas）。 */
function CityMap() {
  const size = signal<{ w: number; h: number } | null>(null)
  return (
    <View
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
      onLayout={(e) => size.set({ w: e.width, h: e.height })}
    >
      <Canvas
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: size()?.w ?? 0,
          height: size()?.h ?? 0,
        }}
        draw={(ctx) => {
          const b = size()
          if (!b) return
          ctx.save()
          ctx.scale(b.w / 400, b.h / 200)
          ctx.fillStyle = "#F1EFE9"
          ctx.fillRect(0, 0, 400, 200)
          ctx.fillStyle = "#E9E6DE"
          for (const [x, y, w, h] of MAP_BLOCKS) {
            const p = new Path2D()
            p.roundRect(x, y, w, h, 3)
            ctx.fill(p)
          }
          ctx.fillStyle = "#DCEACB"
          const park1 = new Path2D()
          park1.roundRect(298, 38, 88, 48, 10)
          ctx.fill(park1)
          const park2 = new Path2D()
          park2.roundRect(12, 178, 120, 30, 8)
          ctx.fill(park2)
          // Kamo river
          ctx.strokeStyle = "#B9D6EE"
          ctx.lineWidth = 12
          ctx.lineCap = "round"
          ctx.stroke(new Path2D("M244 -10C236 40 252 80 241 120S232 175 240 210"))
          // 大路：底色 + 白色面层
          const roads = "M-10 96H410M-10 170H410M-10 30H410M196 -10V210M352 -10V210"
          ctx.strokeStyle = "#E0DCD1"
          ctx.lineWidth = 9
          ctx.stroke(new Path2D(roads))
          ctx.strokeStyle = "#fff"
          ctx.lineWidth = 6.5
          ctx.stroke(new Path2D(roads))
          ctx.lineWidth = 2.6
          ctx.stroke(new Path2D("M62 -10V210M120 -10V210M162 -10V210M292 -10V210M318 96V210M-10 62H240M-10 132H410M262 62H400"))
          // 街名（SVG text 的 letter-spacing 未复刻）
          ctx.fillStyle = LABEL_COLOR
          ctx.font = labelFont(7)
          ctx.textAlign = "left"
          ctx.fillText("SHIJO-DORI", 16, 92)
          ctx.fillText("GOJO-DORI", 16, 166)
          ctx.save()
          ctx.translate(256, 24)
          ctx.rotate(Math.PI / 2)
          ctx.fillText("KAMO RIVER", 0, 0)
          ctx.restore()
          ctx.fillText("MARUYAMA", 312, 66)
          ctx.fillStyle = "rgba(0,0,0,0.45)"
          ctx.font = labelFont(9)
          ctx.fillText("GION", 262, 124)
          ctx.restore()
        }}
      />
    </View>
  )
}

const ROUTE = "M58 168C100 152 118 132 152 120S228 94 262 72S330 42 356 34"

/** 大阪—京都路线图（设计稿 SVG 逐路径转 Canvas；行驶小车与流动虚线未复刻）。 */
function RegionMap({ moving = false }: { moving?: boolean }) {
  const size = signal<{ w: number; h: number } | null>(null)
  void moving
  return (
    <View
      style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
      onLayout={(e) => size.set({ w: e.width, h: e.height })}
    >
      <Canvas
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: size()?.w ?? 0,
          height: size()?.h ?? 0,
        }}
        draw={(ctx) => {
          const b = size()
          if (!b) return
          ctx.save()
          ctx.scale(b.w / 400, b.h / 200)
          ctx.fillStyle = "#F1EFE9"
          ctx.fillRect(0, 0, 400, 200)
          // 大阪湾
          ctx.fillStyle = "#CFE2F2"
          ctx.fill(new Path2D("M-10 92C30 104 62 130 84 160S110 210 120 210H-10Z"))
          // 关西机场（旋转的跑道）
          ctx.save()
          ctx.translate(52, 173)
          ctx.rotate((-14 * Math.PI) / 180)
          ctx.fillStyle = "#E3DFD5"
          ctx.fillRect(-18, -7, 36, 14)
          ctx.restore()
          ctx.fillStyle = "#E9E6DE"
          ctx.beginPath()
          ctx.ellipse(160, 118, 48, 30, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.beginPath()
          ctx.ellipse(350, 40, 36, 22, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = "#DCEACB"
          ctx.fill(new Path2D("M266 120h88a16 16 0 0 1 16 16v28a16 16 0 0 1-16 16h-88a16 16 0 0 1-16-16v-28a16 16 0 0 1 16-16Z"))
          ctx.strokeStyle = "#fff"
          ctx.lineWidth = 2.6
          ctx.stroke(new Path2D("M120 -10C140 60 150 110 170 210M210 -10 230 210M-10 60C80 70 160 50 410 90M260 210C280 140 320 100 410 70"))
          // 路线
          ctx.strokeStyle = "#141414"
          ctx.lineWidth = 4
          ctx.lineCap = "round"
          ctx.stroke(new Path2D(ROUTE))
          ctx.strokeStyle = "#fff"
          ctx.lineWidth = 1.4
          ctx.setLineDash([2, 10])
          ctx.stroke(new Path2D(ROUTE))
          ctx.setLineDash([])
          // 出发点
          ctx.beginPath()
          ctx.arc(58, 168, 5.5, 0, Math.PI * 2)
          ctx.fillStyle = "#fff"
          ctx.fill()
          ctx.lineWidth = 3
          ctx.strokeStyle = "#141414"
          ctx.stroke()
          ctx.fillStyle = LABEL_COLOR
          ctx.font = labelFont(7)
          ctx.fillText("OSAKA", 140, 148)
          ctx.fillText("KYOTO", 326, 70)
          ctx.fillText("OSAKA BAY", 10, 116)
          ctx.restore()
        }}
      />
    </View>
  )
}

function MapFrame({ children }: { children: JSX.Element | JSX.Element[] }) {
  return (
    <View
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: 2 / 1,
        overflow: "hidden",
        borderRadius: 16,
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.06)",
      }}
    >
      {children}
    </View>
  )
}

function Marker() {
  return (
    <View style={{ position: "absolute", bottom: 0, flexDirection: "column", alignItems: "center" }}>
      <View
        style={{
          width: 32,
          height: 32,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 999,
          backgroundColor: "#141414",
          boxShadow: "0 10px 20px rgba(0,0,0,0.25), 0 0 0 3px #fff",
        }}
      >
        <Icon name="mapPin" size={16} color="#fff" />
      </View>
      <View style={{ width: 8, height: 8, marginTop: -4, backgroundColor: "#141414", transform: [{ rotate: "45deg" }] }} />
    </View>
  )
}

/* ---------------------------------------------------------------- hotels */

const usd = (n: number) => `$${n.toLocaleString("en-US")}`

function Rating({ h, light = false }: { h: Hotel; light?: boolean }) {
  return (
    <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon name="star" size={13} color={light ? "#fff" : "#F5A623"} />
      <Text style={{ fontSize: 13, fontWeight: "500", color: light ? "#fff" : "rgba(0,0,0,0.8)" }}>
        {h.rating}
      </Text>
      <Text style={{ fontSize: 13, fontWeight: "500", color: light ? "rgba(255,255,255,0.7)" : "rgba(0,0,0,0.4)" }}>
        ({h.reviews})
      </Text>
    </View>
  )
}

export function HotelsCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "hotels" }>
  a: Actions
}) {
  const focus = signal(m.options.find((o) => o.pick)?.id ?? m.options[0].id)

  if (m.status === "booked") {
    const h = m.options.find((o) => o.id === m.picked) ?? m.options[0]
    const [roomName, roomSub] = h.room.split(" · ")
    return (
      <Card style={{ overflow: "hidden", padding: 0, maxWidth: 640 }}>
        <View style={{ position: "relative", height: 208 }}>
          <Image
            src={h.image}
            resizeMode="cover"
            style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
          />
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              right: 0,
              bottom: 0,
              backgroundImage:
                "linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0.1) 50%, rgba(0,0,0,0.1))",
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 12,
              top: 12,
              height: 28,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 10,
              ...glassDark,
            }}
          >
            <Icon name="check" size={13} strokeWidth={2.6} color="#fff" />
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "#fff" }}>
              Booked · {m.confirmation}
            </Text>
          </View>
          <View style={{ position: "absolute", left: 16, right: 16, bottom: 14 }}>
            <Text style={{ fontSize: 21, fontWeight: "600", letterSpacing: -0.2, color: "#fff" }}>
              {h.name}
            </Text>
            <View style={{ marginTop: 2, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Rating h={h} light />
              <Text style={{ fontSize: 13.5, color: "rgba(255,255,255,0.8)" }}>
                · {h.area}, {m.city}
              </Text>
            </View>
          </View>
        </View>
        <View style={{ padding: 18 }}>
          <View style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
            {(
              [
                ["Check-in", "Fri, Nov 14", "from 3:00 PM"],
                ["Check-out", "Mon, Nov 17", "by 11:00 AM"],
                ["Room", roomName, roomSub ?? ""],
                ["Total", usd(h.price * m.nights), `${m.nights} nights · Ramp ••4417`],
              ] as [string, string, string][]
            ).map(([k, v, s]) => (
              <View
                style={{
                  minWidth: 0,
                  borderRadius: 14,
                  backgroundColor: "#fff",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
                }}
              >
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{k}</Text>
                <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 14.5, fontWeight: "600", letterSpacing: -0.2 }}>
                  {v}
                </Text>
                <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                  {s}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ marginTop: 8, overflow: "hidden", borderRadius: 16, backgroundColor: "#fff", boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
            <View style={{ position: "relative", height: 124 }}>
              <CityMap />
              <At x={h.pin[0]} y={h.pin[1] + 14} w={32}>
                <Marker />
              </At>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 }}>
              <Icon name="mapPin" size={18} color="rgba(0,0,0,0.45)" />
              <Text style={{ minWidth: 0, flex: 1, fontSize: 13.5, lineHeight: 16.9, color: "rgba(0,0,0,0.7)" }}>
                {h.address}
              </Text>
              <View
                accessibilityRole="button"
                style={{
                  height: 36,
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  paddingHorizontal: 14,
                }}
              >
                <Icon name="navigation" size={14} color="#fff" />
                <Text style={{ fontSize: 13.5, fontWeight: "500", color: "#fff" }}>
                  Directions
                </Text>
              </View>
            </View>
          </View>
          <Resolved>Added to your calendar · confirmation sent to Gmail</Resolved>
        </View>
      </Card>
    )
  }

  return (
    <Card style={{ maxWidth: 640 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <AppTile app="booking" size={28} />
          <View style={{ minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
              {m.city} · {m.dates}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
              {m.nights} nights · {m.guests} · under $400/night
            </Text>
          </View>
        </View>
        <Pill tone="amber" pulse>
          Pick one
        </Pill>
      </View>

      <View style={{ marginTop: 12 }}>
        <MapFrame>
          <CityMap />
          {m.options.map((h) => {
            const on = focus() === h.id
            return (
              <At x={h.pin[0]} y={h.pin[1]} w={52}>
                <View
                  onPress={() => focus.set(h.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${h.name}, ${usd(h.price)} a night`}
                  style={{
                    position: "absolute",
                    bottom: 0,
                    flexDirection: "column",
                    alignItems: "center",
                    transform: on ? [{ scale: 1.1 }] : undefined,
                  }}
                >
                  <View
                    style={{
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor: on ? "#141414" : "#fff",
                      boxShadow: "0 3px 10px -2px rgba(0,0,0,.3)",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: on ? "#fff" : "#000",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {usd(h.price)}
                    </Text>
                  </View>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      marginTop: -4,
                      backgroundColor: on ? "#141414" : "#fff",
                      transform: [{ rotate: "45deg" }],
                    }}
                  />
                </View>
              </At>
            )
          })}
        </MapFrame>
      </View>

      <Scroll
        horizontal
        showsIndicator={false}
        style={{ marginTop: 12, marginHorizontal: -16, flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 4 }}
      >
        {m.options.map((h) => {
          const on = focus() === h.id
          return (
            <View
              onPress={() => focus.set(h.id)}
              style={{
                width: 244,
                flexShrink: 0,
                overflow: "hidden",
                borderRadius: 18,
                backgroundColor: "#fff",
                boxShadow: on
                  ? "0 0 0 2px #141414, 0 10px 24px -12px rgba(0,0,0,.35)"
                  : "0 0 0 1px rgba(0,0,0,.06)",
              }}
            >
              <View style={{ position: "relative", height: 132 }}>
                <Image
                  src={h.image}
                  resizeMode="cover"
                  style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }}
                />
                {h.pick && (
                  <View
                    style={{
                      position: "absolute",
                      left: 8,
                      top: 8,
                      height: 24,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      borderRadius: 999,
                      paddingHorizontal: 8,
                      ...glass,
                    }}
                  >
                    <Icon name="star" size={11} color="#F5A623" />
                    <Text style={{ fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.8)" }}>
                      Bot's pick
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ padding: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "600", letterSpacing: -0.2 }}>
                      {h.name}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                      {h.area} · {h.note}
                    </Text>
                  </View>
                  <Rating h={h} />
                </View>
                <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                  {h.tags.map((t) => (
                    <View
                      style={{
                        borderRadius: 999,
                        backgroundColor: "rgba(0,0,0,0.05)",
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      }}
                    >
                      <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.6)" }}>{t}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ marginTop: 12, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
                  <View>
                    <Text style={{ fontSize: 17, fontWeight: "600", letterSpacing: -0.2, fontVariant: ["tabular-nums"] }}>
                      {usd(h.price)}
                      <Text style={{ fontSize: 12.5, fontWeight: "400", color: "rgba(0,0,0,0.45)" }}>
                        {" "}
                        /night
                      </Text>
                    </Text>
                    <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)" }}>
                      {usd(h.price * m.nights)} total
                    </Text>
                  </View>
                  <View
                    onPress={() => a.pickHotel(m.id, h.id)}
                    accessibilityRole="button"
                    style={{
                      height: 36,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 999,
                      paddingHorizontal: 14,
                      backgroundColor: on ? "#141414" : "rgba(0,0,0,0.06)",
                    }}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: "500", color: on ? "#fff" : "#000" }}>
                      Reserve
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )
        })}
      </Scroll>
      <View style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="shield" size={14} color="rgba(0,0,0,0.45)" />
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
          Free cancellation until Nov 11 · Pays with Ramp ••4417
        </Text>
      </View>
    </Card>
  )
}

/* ------------------------------------------------------------------ ride */

export function RideCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "ride" }>
  a: Actions
}) {
  const sel = signal(m.picked ?? m.options[0].id)
  const scheduled = m.status === "scheduled"
  const opt =
    m.options.find((o) => o.id === (scheduled ? m.picked : sel())) ?? m.options[0]
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <AppTile app="uber" size={28} />
          <View style={{ minWidth: 0 }}>
            <Text style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.2 }}>
              Airport pickup
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
              {m.when}
            </Text>
          </View>
        </View>
        {scheduled ? (
          <Pill tone="green">Scheduled</Pill>
        ) : (
          <Pill tone="amber" pulse>
            Needs your OK
          </Pill>
        )}
      </View>

      <View style={{ marginTop: 12 }}>
        <MapFrame>
          <RegionMap moving={scheduled} />
          <At x={58} y={158} w={70}>
            <View
              style={{
                position: "absolute",
                bottom: 0,
                height: 28,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                borderRadius: 999,
                paddingHorizontal: 10,
                ...glass,
              }}
            >
              <Icon name="plane" size={13} color="rgba(0,0,0,0.8)" />
              <Text style={{ fontSize: 12, fontWeight: "600" }}>KIX</Text>
            </View>
          </At>
          <At x={340} y={30} w={150}>
            <View style={{ position: "absolute", bottom: 0, flexDirection: "column", alignItems: "center" }}>
              <View
                style={{
                  maxWidth: 150,
                  height: 28,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  paddingHorizontal: 10,
                  boxShadow: "0 10px 20px rgba(0,0,0,0.25)",
                }}
              >
                <Icon name="mapPin" size={13} color="#fff" />
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "600", color: "#fff" }}>
                  {m.to.name}
                </Text>
              </View>
              <View style={{ width: 8, height: 8, marginTop: -4, backgroundColor: "#141414", transform: [{ rotate: "45deg" }] }} />
            </View>
          </At>
          <View
            style={{
              position: "absolute",
              right: 10,
              bottom: 10,
              height: 28,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              borderRadius: 999,
              paddingHorizontal: 10,
              ...glass,
            }}
          >
            <Icon name="car" size={14} color="rgba(0,0,0,0.8)" />
            <Text style={{ fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
              {m.distance}
            </Text>
          </View>
        </MapFrame>
      </View>

      <View style={{ marginTop: 8, borderRadius: 16, backgroundColor: "#fff", paddingHorizontal: 14, paddingTop: 12, boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
        {[m.from, m.to].map((p, i) => (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ position: "relative", width: 12, flexShrink: 0, alignItems: "center", paddingTop: 6 }}>
              <View
                style={{
                  zIndex: 1,
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  ...(i
                    ? { backgroundColor: "#141414" }
                    : { borderWidth: 2.5, borderColor: "#141414", backgroundColor: "#fff" }),
                }}
              />
              {i === 0 && (
                <View style={{ position: "absolute", left: "50%", marginLeft: -0.5, top: 16, bottom: 0, width: 1, backgroundColor: "rgba(0,0,0,0.15)" }} />
              )}
            </View>
            <View style={{ minWidth: 0, paddingBottom: 12 }}>
              <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "500" }}>
                {p.name}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                {p.sub}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {scheduled && m.driver ? (
        <>
          <View style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 12, boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
            <View
              style={{
                width: 44,
                height: 44,
                flexShrink: 0,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                backgroundColor: "#141414",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: "#fff" }}>
                {m.driver.initials}
              </Text>
            </View>
            <View style={{ minWidth: 0, flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", letterSpacing: -0.2 }}>
                  {m.driver.name}
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                  <Icon name="star" size={11} color="#F5A623" />
                  <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
                    {m.driver.rating}
                  </Text>
                </View>
              </View>
              <Text numberOfLines={1} style={{ fontSize: 13, color: "rgba(0,0,0,0.5)" }}>
                {opt.name} · {m.driver.car}
              </Text>
            </View>
            <View
              style={{
                flexShrink: 0,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.15)",
                backgroundColor: "#FAFAF7",
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.6 }}>
                {m.driver.plate}
              </Text>
            </View>
          </View>
          <Resolved>{m.driver.note}</Resolved>
        </>
      ) : (
        <>
          <View
            accessibilityLabel="Ride type"
            style={{ marginTop: 8, flexDirection: "column", gap: 6 }}
          >
            {m.options.map((o) => {
              const on = sel() === o.id
              return (
                <View
                  onPress={() => sel.set(o.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 16,
                    backgroundColor: "#fff",
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    boxShadow: on
                      ? "0 0 0 2px #141414"
                      : "0 0 0 1px rgba(0,0,0,.05)",
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      flexShrink: 0,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 12,
                      backgroundColor: "#F4F4F1",
                    }}
                  >
                    <Icon name="car" size={22} />
                  </View>
                  <View style={{ minWidth: 0, flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: "600", letterSpacing: -0.2 }}>
                      {o.name}
                      <Text style={{ fontWeight: "400", color: "rgba(0,0,0,0.4)" }}>
                        {" "}
                        · {o.seats} seats
                      </Text>
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                      {o.desc}
                    </Text>
                  </View>
                  <Text style={{ flexShrink: 0, fontSize: 14.5, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                    {o.price}
                  </Text>
                </View>
              )
            })}
          </View>
          <View style={{ marginTop: 14, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 8 }}>
            <Btn onClick={() => a.pickRide(m.id, sel())}>Schedule {opt.name}</Btn>
            <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
              Tracks JL 7 and adjusts if you land late
            </Text>
          </View>
        </>
      )}
    </Card>
  )
}

/* -------------------------------------------------------------------- PR */

const LINE: Record<"hunk" | "ctx" | "add" | "del", { bg?: string; fg: string }> = {
  hunk: { bg: "#EEF3FC", fg: "#4E6BA6" },
  ctx: { fg: "rgba(0,0,0,0.7)" },
  add: { bg: "#E7F6EA", fg: "#145C2C" },
  del: { bg: "#FCEBEA", fg: "#8E2620" },
}

const MONO = { fontFamily: "monospace" } as const

export function PrCard({
  m,
  a,
}: {
  m: Extract<Message, { kind: "pr" }>
  a: Actions
}) {
  const file = signal(0)
  const merged = m.status === "merged"
  const add = m.files.reduce((s, f) => s + f.add, 0)
  const del = m.files.reduce((s, f) => s + f.del, 0)
  const f = m.files[file()]
  return (
    <Card style={{ maxWidth: 640 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <AppTile app="github" size={28} />
          <Text numberOfLines={1} style={{ fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
            {m.repo} <Text style={{ color: "rgba(0,0,0,0.35)" }}>#{m.number}</Text>
          </Text>
        </View>
        {merged ? (
          <Pill tone="purple">Merged</Pill>
        ) : (
          <Pill tone="amber" pulse>
            Ready to merge
          </Pill>
        )}
      </View>
      <Text style={{ marginTop: 8, fontSize: 17, fontWeight: "600", letterSpacing: -0.2 }}>
        {m.title}
      </Text>
      <View style={{ marginTop: 8, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <View
          style={{
            height: 24,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            borderRadius: 8,
            backgroundColor: "#fff",
            paddingHorizontal: 8,
            boxShadow: "0 0 0 1px rgba(0,0,0,.06)",
          }}
        >
          <Icon name="gitBranch" size={13} color="rgba(0,0,0,0.7)" />
          <Text numberOfLines={1} style={{ ...MONO, fontSize: 12, color: "rgba(0,0,0,0.7)" }}>
            {m.branch}
          </Text>
        </View>
        <Icon name="arrowRight" size={13} color="rgba(0,0,0,0.35)" />
        <View
          style={{
            height: 24,
            flexDirection: "row",
            alignItems: "center",
            borderRadius: 8,
            backgroundColor: "#fff",
            paddingHorizontal: 8,
            boxShadow: "0 0 0 1px rgba(0,0,0,.06)",
          }}
        >
          <Text style={{ ...MONO, fontSize: 12, color: "rgba(0,0,0,0.7)" }}>{m.base}</Text>
        </View>
        <Text style={{ ...MONO, marginLeft: 4, fontSize: 12.5, fontWeight: "600", color: "#1F7A3E" }}>
          +{add}
        </Text>
        <Text style={{ ...MONO, fontSize: 12.5, fontWeight: "600", color: "#C2352B" }}>
          −{del}
        </Text>
        <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
          · {m.files.length} files
        </Text>
      </View>

      <View style={{ marginTop: 12, overflow: "hidden", borderRadius: 16, backgroundColor: "#fff", boxShadow: "0 0 0 1px rgba(0,0,0,.06)" }}>
        <Scroll
          horizontal
          showsIndicator={false}
          style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: "rgba(0,0,0,0.06)" }}
          contentContainerStyle={{ padding: 6, gap: 4 }}
        >
          {m.files.map((x, i) => (
            <View
              onPress={() => file.set(i)}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === file() }}
              style={{
                height: 32,
                flexShrink: 0,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 10,
                paddingHorizontal: 10,
                backgroundColor: i === file() ? "rgba(0,0,0,0.06)" : "transparent",
              }}
            >
              <Text style={{ ...MONO, fontSize: 12, color: i === file() ? "#000" : "rgba(0,0,0,0.5)" }}>
                {x.path.split("/").at(-1)}
              </Text>
              <Text style={{ ...MONO, fontSize: 12, color: "#1F7A3E" }}>+{x.add}</Text>
              {x.del > 0 && (
                <Text style={{ ...MONO, fontSize: 12, color: "#C2352B" }}>−{x.del}</Text>
              )}
            </View>
          ))}
        </Scroll>
        <View style={{ minHeight: 44 }}>
          {f.lines.map((l, i) => {
            const st = LINE[l.t]
            return (
              <View
                style={{
                  flexDirection: "row",
                  backgroundColor: st.bg,
                }}
              >
                <Text
                  style={{
                    width: 36,
                    flexShrink: 0,
                    paddingLeft: 12,
                    paddingRight: 4,
                    textAlign: "right",
                    fontSize: 12,
                    lineHeight: 20.4,
                    color: "rgba(0,0,0,0.25)",
                    ...MONO,
                  }}
                >
                  {l.n ?? ""}
                </Text>
                <Text
                  style={{
                    width: 16,
                    flexShrink: 0,
                    textAlign: "center",
                    fontSize: 12,
                    lineHeight: 20.4,
                    opacity: 0.6,
                    color: st.fg,
                    ...MONO,
                  }}
                >
                  {l.t === "add" ? "+" : l.t === "del" ? "−" : ""}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    flex: 1,
                    paddingRight: 16,
                    fontSize: 12,
                    lineHeight: 20.4,
                    color: st.fg,
                    ...MONO,
                  }}
                >
                  {l.s || " "}
                </Text>
              </View>
            )
          })}
        </View>
      </View>

      <View style={{ marginTop: 8, borderRadius: 16, backgroundColor: "#fff", paddingHorizontal: 14, boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
        {m.checks.map((c, i) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingVertical: 10,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: "rgba(0,0,0,0.05)",
            }}
          >
            <View
              style={{
                width: 18,
                height: 18,
                flexShrink: 0,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 999,
                backgroundColor: "#22A355",
              }}
            >
              <Icon name="check" size={11} strokeWidth={3} color="#fff" />
            </View>
            <Text style={{ flexShrink: 0, fontSize: 14, fontWeight: "500" }}>{c.name}</Text>
            <Text numberOfLines={1} style={{ marginLeft: "auto", minWidth: 0, flexShrink: 1, textAlign: "right", fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
              {c.detail}
            </Text>
          </View>
        ))}
      </View>

      {merged ? (
        <Resolved icon={<Icon name="gitMerge" size={15} color="#8250DF" />}>
          Merged by you into {m.base} · {m.mergedAt}
        </Resolved>
      ) : (
        <View style={{ marginTop: 14, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 8 }}>
          <View
            onPress={() => a.merge(m.id)}
            accessibilityRole="button"
            style={{
              height: 40,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              borderRadius: 999,
              backgroundColor: "#141414",
              paddingHorizontal: 18,
            }}
          >
            <Icon name="gitMerge" size={16} color="#fff" />
            <Text style={{ fontSize: 15, fontWeight: "500", color: "#fff" }}>
              Merge & deploy
            </Text>
          </View>
          <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
            Squash merge, then ships to Cloudflare
          </Text>
        </View>
      )}
    </Card>
  )
}

/* ---------------------------------------------------------------- deploy */

const STAGES = ["Build", "Upload", "Rollout", "Live"]

function Sparkline() {
  const size = signal<{ w: number; h: number } | null>(null)
  const pts = [92, 88, 95, 90, 93, 89, 94, 60, 22, 14, 12, 13, 11, 12]
  return (
    <View
      style={{ marginTop: 4, height: 56, width: "100%" }}
      onLayout={(e) => size.set({ w: e.width, h: e.height })}
    >
      <Canvas
        style={{ width: size()?.w ?? 0, height: size()?.h ?? 0 }}
        draw={(ctx) => {
          const b = size()
          if (!b) return
          const W = b.w
          const H = b.h
          const at = (i: number) => [
            (i / (pts.length - 1)) * W,
            H - (pts[i] / 100) * H,
          ] as const
          const d = new Path2D()
          d.moveTo(...at(0))
          for (let i = 1; i < pts.length; i++) d.lineTo(...at(i))
          // 渐变填充（用户空间重描路径，Path2D 无拷贝构造）
          const g = ctx.createLinearGradient(0, 0, 0, H)
          g.addColorStop(0, "rgba(243,128,32,0.25)")
          g.addColorStop(1, "rgba(243,128,32,0)")
          const area = new Path2D()
          area.moveTo(...at(0))
          for (let i = 1; i < pts.length; i++) area.lineTo(...at(i))
          area.lineTo(W, H)
          area.lineTo(0, H)
          area.closePath()
          ctx.fillStyle = g
          ctx.fill(area)
          ctx.strokeStyle = "#F38020"
          ctx.lineWidth = 2.5
          ctx.lineJoin = "round"
          ctx.stroke(d)
          // 当前时点虚线
          ctx.strokeStyle = "rgba(0,0,0,0.2)"
          ctx.lineWidth = 1
          ctx.setLineDash([3, 3])
          ctx.beginPath()
          ctx.moveTo(W / 2, 0)
          ctx.lineTo(W / 2, H)
          ctx.stroke()
          ctx.setLineDash([])
        }}
      />
    </View>
  )
}

export function DeployCard({ m }: { m: Extract<Message, { kind: "deploy" }> }) {
  const logs = m.logs.slice(-7)
  const offset = m.logs.length - logs.length
  return (
    <Card style={{ maxWidth: 640 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <AppTile app="cloudflare" size={28} />
          <View style={{ minWidth: 0 }}>
            <Text numberOfLines={1} style={{ ...MONO, fontSize: 15, fontWeight: "600", letterSpacing: -0.2 }}>
              {m.worker}
            </Text>
            <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
              Cloudflare Workers · {m.env}
            </Text>
          </View>
        </View>
        {m.live ? (
          <Pill tone="green">Live</Pill>
        ) : (
          <Pill tone="blue" pulse>
            Deploying
          </Pill>
        )}
      </View>

      <View style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {STAGES.map((s, i) => {
          const done = i < m.stage || m.live
          const cur = i === m.stage && !m.live
          return (
            <View style={{ minWidth: 0 }}>
              <View style={{ height: 4, overflow: "hidden", borderRadius: 999, backgroundColor: "rgba(0,0,0,0.07)" }}>
                <View
                  style={{
                    height: "100%",
                    borderRadius: 999,
                    backgroundColor: "#F38020",
                    width: done
                      ? "100%"
                      : cur
                        ? i === 2
                          ? `${Math.max(8, m.rollout)}%`
                          : "55%"
                        : "0%",
                    transitionProperty: "all",
                    transitionDuration: "700ms",
                  }}
                />
              </View>
              <View style={{ marginTop: 6, flexDirection: "row", alignItems: "center", gap: 4 }}>
                {cur && <Spinner size={11} color="#F38020" />}
                {done && <Icon name="check" size={12} strokeWidth={2.6} color="#F38020" />}
                <Text
                  style={{
                    fontSize: 12,
                    color: done || cur ? "rgba(0,0,0,0.75)" : "rgba(0,0,0,0.35)",
                  }}
                >
                  {s}
                </Text>
                {i === 2 && cur && (
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", fontVariant: ["tabular-nums"] }}>
                    {m.rollout}%
                  </Text>
                )}
              </View>
            </View>
          )
        })}
      </View>

      <View
        style={{
          marginTop: 12,
          borderRadius: 16,
          backgroundColor: "#16171A",
          padding: 14,
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,.06)",
        }}
      >
        <View style={{ marginBottom: 6, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="terminal" size={13} color="rgba(255,255,255,0.35)" />
          <Text style={{ ...MONO, fontSize: 11, color: "rgba(255,255,255,0.35)" }}>
            engineer@workers ~/storefront
          </Text>
        </View>
        {logs.map((l, i) => (
          <Text
            numberOfLines={1}
            style={{
              ...MONO,
              fontSize: 12,
              lineHeight: 21,
              color: l.startsWith("$")
                ? "#fff"
                : l.startsWith("  https")
                  ? "#7CC4FF"
                  : /^(Rollout|Deployed|Current)/.test(l)
                    ? "#9BE39F"
                    : "rgba(255,255,255,0.7)",
            }}
          >
            {l}
          </Text>
        ))}
        {!m.live && (
          <View
            style={{
              width: 7,
              height: 13,
              marginTop: 2,
              backgroundColor: "rgba(255,255,255,0.7)",
              animationName: "pulse",
              animationDuration: "1.1s",
              animationIterationCount: "infinite",
            }}
          />
        )}
      </View>

      {m.live && m.metrics && (
        <>
          <View style={{ marginTop: 8, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {m.metrics.map((x) => (
              <View
                style={{
                  minWidth: 0,
                  borderRadius: 14,
                  backgroundColor: "#fff",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  boxShadow: "0 0 0 1px rgba(0,0,0,.05)",
                }}
              >
                <Text numberOfLines={1} style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                  {x.label}
                </Text>
                <Text
                  style={{
                    marginTop: 2,
                    fontSize: 19,
                    fontWeight: "600",
                    lineHeight: 22,
                    letterSpacing: -0.2,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {x.value}
                </Text>
                <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.35)", fontVariant: ["tabular-nums"] }}>
                  {x.before ? (
                    <Text style={{ textDecorationLine: "line-through" }}>{x.before}</Text>
                  ) : (
                    "steady"
                  )}
                </Text>
              </View>
            ))}
          </View>
          <View style={{ marginTop: 8, borderRadius: 16, backgroundColor: "#fff", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                Checkout p95 · last 30 min
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="bolt" size={12} color="#F38020" />
                <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>Deployed</Text>
              </View>
            </View>
            <Sparkline />
          </View>
          <View style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 12, boxShadow: "0 0 0 1px rgba(0,0,0,.05)" }}>
            <Icon name="globe" size={18} color="rgba(0,0,0,0.45)" />
            <View style={{ minWidth: 0, flex: 1 }}>
              <Text numberOfLines={1} style={{ ...MONO, fontSize: 13.5, fontWeight: "500" }}>
                {m.url}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                Version {m.version} · serving from 330+ cities
              </Text>
            </View>
          </View>
          <Resolved>Live at {m.at} · auto-rollback armed for 60 min</Resolved>
        </>
      )}
    </Card>
  )
}

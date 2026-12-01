// MemoryShelf —— 记忆手帐书架、3D 翻开动画与封面原语。
//
// 视觉口径：Geist 风格 3D 精装书籍封面（书脊光泽折痕 + 右缘纸页厚度 + 悬停 3D 微倾）
// + 3D 翻书开合舞台，克制、轻盈、无多余支架。

import {
  Canvas,
  Text,
  View,
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
} from "nsgo"
import { Button } from "nsgo/base"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"
import JournalBook, { journalBookSize } from "./JournalBook"
import { t } from "../i18n"

export type MemoryBookKind = "memory" | "soul"

/** 细发丝方格纸 / 点阵纸背景（绝对定位铺满父容器，不拦截交互）。 */
export function DotGridBackdrop(props: {
  dotColor?: string
  step?: number
  grid?: boolean
  gridColor?: string
}) {
  const dotColor = props.dotColor ?? "rgba(0,0,0,0.08)"
  const step = props.step ?? 16
  const grid = !!props.grid
  const gridColor = props.gridColor ?? "rgba(0,0,0,0.052)"
  return (
    <View
      accessibilityElementsHidden
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        pointerEvents: "none",
      }}
    >
      <Canvas
        style={{ width: "100%", height: "100%" }}
        draw={(ctx, size) => {
          ctx.clearRect(0, 0, size.width, size.height)
          if (grid) {
            ctx.strokeStyle = gridColor
            ctx.lineWidth = 0.6
            for (let x = step; x < size.width; x += step) {
              ctx.beginPath()
              ctx.moveTo(x, 0)
              ctx.lineTo(x, size.height)
              ctx.stroke()
            }
            for (let y = step; y < size.height; y += step) {
              ctx.beginPath()
              ctx.moveTo(0, y)
              ctx.lineTo(size.width, y)
              ctx.stroke()
            }
          } else {
            ctx.fillStyle = dotColor
            for (let y = step; y < size.height - 4; y += step) {
              for (let x = step; x < size.width - 4; x += step) {
                ctx.beginPath()
                ctx.arc(x, y, 0.85, 0, Math.PI * 2)
                ctx.fill()
              }
            }
          }
        }}
      />
    </View>
  )
}

/** 「长期记忆」封面：极简棉纸白 + 细网格 + 灰蓝束带 + 编辑部排版标签块。 */
function MemoryCoverFace(props: { countLabel: string; scale?: number }) {
  const s = props.scale ?? 1
  return (
    <View style={{ flex: 1, position: "relative" }}>
      <DotGridBackdrop grid gridColor="rgba(0,0,0,0.036)" step={Math.round(12 * s)} />
      {/* 细灰蓝松紧束带 */}
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: Math.round(11 * s),
          width: Math.max(3, Math.round(3.5 * s)),
          backgroundColor: "#3A6FA3",
          pointerEvents: "none",
        }}
      />
      {/* 极简题签卡 */}
      <View
        style={{
          marginTop: Math.round(20 * s),
          marginLeft: Math.round(20 * s),
          marginRight: Math.round(14 * s),
          borderRadius: 2,
          backgroundColor: "#FFFFFF",
          borderWidth: 0.75,
          borderColor: "rgba(0,0,0,0.08)",
          paddingHorizontal: Math.round(9 * s),
          paddingVertical: Math.round(10 * s),
          gap: Math.round(5 * s),
          boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
        }}
      >
        <Text style={{ fontSize: Math.round(7.5 * s), fontWeight: "600", letterSpacing: 1.4, color: "rgba(0,0,0,0.38)" }}>
          ARCHIVE 01
        </Text>
        <Text style={{ fontSize: Math.round(12.5 * s), fontWeight: "600", letterSpacing: 0.2, color: "#1C1B19" }}>
          {t("mem.longTermTitle")}
        </Text>
        <View style={{ width: Math.round(22 * s), height: 1, backgroundColor: "rgba(0,0,0,0.16)" }} />
        <Text style={{ fontSize: Math.round(8 * s), color: "rgba(0,0,0,0.45)" }}>
          {props.countLabel}
        </Text>
      </View>
      <View
        style={{
          position: "absolute",
          left: Math.round(20 * s),
          right: Math.round(12 * s),
          bottom: Math.round(10 * s),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: Math.round(7.5 * s), fontWeight: "500", letterSpacing: 1.2, color: "rgba(0,0,0,0.36)" }}>
          MEMORY
        </Text>
        <Text style={{ fontFamily: "monospace", fontSize: Math.round(7.5 * s), color: "rgba(0,0,0,0.34)" }}>
          GRID
        </Text>
      </View>
    </View>
  )
}

/** 「人格底稿」封面：深胡桃布面精装 + 极简烫白压印框。 */
function SoulCoverFace(props: { countLabel: string; scale?: number }) {
  const s = props.scale ?? 1
  return (
    <View style={{ flex: 1, position: "relative" }}>
      <View
        style={{
          flex: 1,
          paddingTop: Math.round(22 * s),
          paddingRight: Math.round(14 * s),
          paddingLeft: Math.round(18 * s),
          justifyContent: "space-between",
          paddingBottom: Math.round(11 * s),
        }}
      >
        {/* 右上角极简压印线框 */}
        <View
          style={{
            alignSelf: "flex-end",
            width: Math.round(34 * s),
            height: Math.round(42 * s),
            borderRadius: 2,
            borderWidth: 0.75,
            borderColor: "rgba(255,255,255,0.22)",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: Math.round(14 * s),
              height: Math.round(14 * s),
              borderRadius: 999,
              borderWidth: 0.75,
              borderColor: "rgba(255,255,255,0.34)",
            }}
          />
        </View>

        <View style={{ gap: Math.round(4 * s) }}>
          <Text style={{ fontSize: Math.round(7.5 * s), fontWeight: "500", letterSpacing: 1.4, color: "rgba(255,255,255,0.45)" }}>
            ARCHIVE 02
          </Text>
          <Text style={{ fontSize: Math.round(13 * s), fontWeight: "600", letterSpacing: 0.3, color: "#F5F2EC" }}>
            {t("mem.soulTitle")}
          </Text>
          <View
            style={{
              marginTop: Math.round(6 * s),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ fontSize: Math.round(7.5 * s), letterSpacing: 1.2, color: "rgba(255,255,255,0.42)" }}>
              SOUL
            </Text>
            <Text style={{ fontSize: Math.round(8 * s), color: "rgba(255,255,255,0.52)" }}>
              {props.countLabel}
            </Text>
          </View>
        </View>
      </View>
    </View>
  )
}

/** 3D 翻书开合转场舞台：封面沿左侧书脊（0% 50%）翻开，直接露出纯净方格纸内页。 */
export function BookOpenStage(props: {
  book: MemoryBookKind
  direction: "open" | "close"
  memoryCount: string
  soulCount: string
  onDone: () => void
}) {
  const isMemory = props.book === "memory"
  const progress = createAnimatedValue(props.direction === "open" ? 0 : 1)

  const stageScale = progress.interpolate({
    inputRange: [0, 0.3, 1],
    outputRange: [0.85, 0.96, 1],
  })
  const stageY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [16, 0],
  })
  const coverRotY = progress.interpolate({
    inputRange: [0, 0.14, 0.9, 1],
    outputRange: ["0deg", "-10deg", "-132deg", "-142deg"],
  })
  const coverOpacity = progress.interpolate({
    inputRange: [0, 0.72, 0.96, 1],
    outputRange: [1, 1, 0.12, 0],
  })
  const pageOpacity = progress.interpolate({
    inputRange: [0, 0.2, 0.7, 1],
    outputRange: [0.35, 0.86, 1, 1],
  })
  const spineShadowOpacity = progress.interpolate({
    inputRange: [0, 0.45, 1],
    outputRange: [0.18, 0.10, 0],
  })

  effect(() => {
    if (reduceMotion()) {
      props.onDone()
      return
    }
    const target = props.direction === "open" ? 1 : 0
    const duration = props.direction === "open" ? 500 : 300
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      props.onDone()
    }
    void progress
      .timing(target, { duration, easing: [0.22, 1, 0.36, 1] })
      .then(finish)
    const fallback = setTimeout(finish, duration + 90)
    return () => {
      clearTimeout(fallback)
    }
  })

  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 14,
        paddingVertical: 14,
      }}
    >
      <View
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 344,
          height: 420,
          transform: [{ scale: stageScale }, { translateY: stageY }],
        }}
      >
        {/* 底层：即将展开的浅灰画布 + 双列纯白瀑布流卡片骨架 */}
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderRadius: 16,
            backgroundColor: "#F4F5F7",
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.06)",
            overflow: "hidden",
            opacity: pageOpacity,
            padding: 12,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
            boxShadow: "0 14px 34px -18px rgba(0,0,0,0.18)",
          }}
        >
          {/* 左列：置顶封面卡 + 极简文本卡 */}
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <View
              style={{
                borderRadius: 14,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.05)",
                overflow: "hidden",
              }}
            >
              <View style={{ height: 48, backgroundColor: "#222933" }} />
              <View style={{ padding: 10, gap: 6 }}>
                <View style={{ height: 8, width: "86%", borderRadius: 4, backgroundColor: "#22262E" }} />
                <View style={{ height: 6, width: "70%", borderRadius: 3, backgroundColor: "rgba(0,0,0,0.12)" }} />
                <View style={{ height: 14, width: 48, borderRadius: 999, backgroundColor: "#22262E", marginTop: 2 }} />
              </View>
            </View>
            <View
              style={{
                borderRadius: 14,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.05)",
                padding: 10,
                gap: 6,
              }}
            >
              <View style={{ height: 8, width: "78%", borderRadius: 4, backgroundColor: "#22262E" }} />
              <View style={{ height: 6, width: "92%", borderRadius: 3, backgroundColor: "rgba(0,0,0,0.10)" }} />
              <View style={{ height: 14, width: 52, borderRadius: 999, backgroundColor: "#F3F4F6", marginTop: 2 }} />
            </View>
          </View>

          {/* 右列：锁态卡轮廓 + 清单卡轮廓 */}
          <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
            <View
              style={{
                height: 112,
                borderRadius: 14,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.05)",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: 10,
              }}
            >
              <View style={{ width: 22, height: 24, borderRadius: 8, backgroundColor: "#22262E" }} />
              <View style={{ height: 7, width: 38, borderRadius: 3.5, backgroundColor: "rgba(0,0,0,0.18)" }} />
            </View>
            <View
              style={{
                borderRadius: 14,
                backgroundColor: "#FFFFFF",
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.05)",
                padding: 10,
                gap: 6,
              }}
            >
              <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "rgba(0,0,0,0.10)" }} />
              <View style={{ height: 8, width: "84%", borderRadius: 4, backgroundColor: "#22262E" }} />
              <View style={{ height: 6, width: "68%", borderRadius: 3, backgroundColor: "rgba(0,0,0,0.12)" }} />
              <View style={{ flexDirection: "row", gap: 4, marginTop: 2 }}>
                <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: "#22262E" }} />
                <View style={{ height: 16, width: 40, borderRadius: 999, backgroundColor: "#F3F4F6" }} />
              </View>
            </View>
          </View>

          <View
            accessibilityElementsHidden
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              width: 28,
              backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0.14), rgba(0,0,0,0))",
              opacity: spineShadowOpacity,
              pointerEvents: "none",
            }}
          />
        </View>

        {/* 顶层：沿左侧书脊 3D 翻开的实体封面 */}
        <View
          accessibilityElementsHidden
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            borderTopLeftRadius: 4,
            borderBottomLeftRadius: 4,
            borderTopRightRadius: 12,
            borderBottomRightRadius: 12,
            backgroundColor: isMemory ? "#FAF8F4" : "#528A8A",
            overflow: "hidden",
            opacity: coverOpacity,
            backfaceVisibility: "hidden",
            transformOrigin: "0% 50%",
            transform: [{ perspective: 920 }, { rotateY: coverRotY }],
            boxShadow: "0 18px 36px -14px rgba(0,0,0,0.28), inset 2px 0 0 rgba(255,255,255,0.25)",
            pointerEvents: "none",
          }}
        >
          <View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 10,
              width: 1.5,
              backgroundColor: isMemory ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.32)",
            }}
          />
          {isMemory ? (
            <MemoryCoverFace countLabel={props.memoryCount} scale={1.55} />
          ) : (
            <SoulCoverFace countLabel={props.soulCount} scale={1.55} />
          )}
        </View>
      </View>
    </View>
  )
}

/** 记忆书架：两本手账风 3D 精装本（长期记忆 / 人格底稿），支持宽窄自适应。 */
export function MemoryBookshelf(props: {
  botName: () => string
  memoryCount: () => number
  latestPreview: () => string
  memoryLoading: () => boolean
  soulChars: () => number
  soulPreview: () => string
  soulLoading: () => boolean
  onSelect: (book: MemoryBookKind) => void
}) {
  const shelfW = signal(396)
  const bookSize = () => journalBookSize(shelfW())

  return (
    <View
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) shelfW.set(bounds.size.width)
      }}
      style={{
        flex: 1,
        minHeight: 0,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
        paddingVertical: 16,
        gap: 20,
      }}
    >
      <View style={{ alignItems: "center", gap: 3 }}>
        <Text style={{ fontSize: 14.5, fontWeight: "600", letterSpacing: -0.2, color: "#18181B" }}>
          {t("mem.shelfHeading", { name: props.botName() })}
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.44)" }}>
          {t("mem.shelfSub")}
        </Text>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: bookSize().gap,
        }}
      >
        <JournalBook
          variant="stripe"
          width={bookSize().width}
          title={t("mem.longTermTitle")}
          subtitle="VOL. 01"
          washiLabel="MEMORY"
          footer={props.memoryLoading() ? "…" : t("mem.countShort", { count: props.memoryCount() })}
          color="#F4C95D"
          paperColor="#FAF8F4"
          backColor="#D9D2C4"
          textColor="#18181B"
          bandColor="#3B6688"
          ribbonColor="#C85A47"
          accessibilityLabel={t("mem.openLongTerm")}
          onPress={() => props.onSelect("memory")}
        />

        <JournalBook
          variant="simple"
          width={bookSize().width}
          title={t("mem.soulTitle")}
          subtitle="VOL. 02"
          footer={props.soulLoading() ? "…" : props.soulChars() > 0 ? t("mem.charCount", { count: props.soulChars() }) : t("mem.blank")}
          color="#528A8A"
          backColor="#3C6868"
          textColor="#FFFFFF"
          bandColor="#C28448"
          ribbonColor="#E6B24C"
          dark
          accessibilityLabel={t("mem.openSoul")}
          onPress={() => props.onSelect("soul")}
        />
      </View>

      {/* 克制中性纸质摘录卡 */}
      <View style={{ width: "100%", maxWidth: 348, flexDirection: "row", gap: 10 }}>
        <Button
          onPress={() => props.onSelect("memory")}
          accessibilityLabel={t("mem.viewLongTerm")}
          style={{
            flex: 1,
            minWidth: 0,
            borderRadius: 10,
            backgroundColor: "#FFFFFF",
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.07)",
            paddingHorizontal: 11,
            paddingVertical: 10,
            gap: 4,
            alignItems: "flex-start",
            boxShadow: "0 2px 8px -6px rgba(0,0,0,0.12)",
            ...MOTION_FEEDBACK,
          }}
          hoverStyle={{ borderColor: "rgba(0,0,0,0.14)" }}
          activeStyle={{ transform: [{ scale: 0.985 }] }}
        >
          <View style={{ width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#18181B" }}>{t("mem.longTermTitle")}</Text>
            <Text style={{ fontSize: 10, color: "rgba(0,0,0,0.42)" }}>
              {props.memoryLoading() ? "…" : t("mem.countShort", { count: props.memoryCount() })}
            </Text>
          </View>
          <Text style={{ numberOfLines: 2, fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.52)" }}>
            {props.latestPreview() || t("mem.latestEmpty")}
          </Text>
        </Button>

        <Button
          onPress={() => props.onSelect("soul")}
          accessibilityLabel={t("mem.viewSoul")}
          style={{
            flex: 1,
            minWidth: 0,
            borderRadius: 10,
            backgroundColor: "#FFFFFF",
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.07)",
            paddingHorizontal: 11,
            paddingVertical: 10,
            gap: 4,
            alignItems: "flex-start",
            boxShadow: "0 2px 8px -6px rgba(0,0,0,0.12)",
            ...MOTION_FEEDBACK,
          }}
          hoverStyle={{ borderColor: "rgba(0,0,0,0.14)" }}
          activeStyle={{ transform: [{ scale: 0.985 }] }}
        >
          <View style={{ width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#18181B" }}>{t("mem.soulTitle")}</Text>
            <Text style={{ fontSize: 10, color: "rgba(0,0,0,0.42)" }}>
              {props.soulLoading() ? "…" : props.soulChars() > 0 ? t("mem.charCount", { count: props.soulChars() }) : t("mem.blank")}
            </Text>
          </View>
          <Text style={{ numberOfLines: 2, fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.52)" }}>
            {props.soulPreview() || t("mem.soulPreviewEmpty")}
          </Text>
        </Button>
      </View>
    </View>
  )
}

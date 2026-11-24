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
} from "nsh"
import { Button } from "nsh/base"
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../components/src/kit/motion"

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
          长期记忆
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
            人格底稿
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
            backgroundColor: isMemory ? "#F5F4F0" : "#3A3632",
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

/** Geist 风格 3D 精装书：书脊光泽 + 右缘纸页厚度 + 悬停 3D 倾角。 */
function GeistBook(props: {
  title: string
  subtitle?: string
  footer: string
  bg: string
  stripeColor?: string
  dark?: boolean
  label: string
  onPress: () => void
}) {
  const fg = props.dark ? "#FAFAFA" : "#18181B"
  const muted = props.dark ? "rgba(255,255,255,0.48)" : "rgba(0,0,0,0.46)"
  return (
    <Button
      onPress={props.onPress}
      accessibilityLabel={props.label}
      style={{
        position: "relative",
        width: 138,
        height: 168,
        borderTopLeftRadius: 3,
        borderBottomLeftRadius: 3,
        borderTopRightRadius: 7,
        borderBottomRightRadius: 7,
        backgroundColor: props.bg,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: props.dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.08)",
        boxShadow:
          "0 1px 2px rgba(0,0,0,0.06), 0 8px 20px -6px rgba(0,0,0,0.16), 0 18px 34px -12px rgba(0,0,0,0.14), inset 0 1px 0 rgba(255,255,255,0.24)",
        transform: [{ perspective: 900 }, { rotateY: "0deg" }, { translateY: 0 }],
        transitionProperty: "transform, shadow",
        transitionDuration: 260,
        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      hoverStyle={{
        transform: [{ perspective: 900 }, { rotateY: "-16deg" }, { translateY: -4 }],
        boxShadow:
          "8px 14px 28px -10px rgba(0,0,0,0.26), 2px 4px 10px rgba(0,0,0,0.10), inset 0 1px 0 rgba(255,255,255,0.32)",
      }}
      activeStyle={{
        transform: [{ perspective: 900 }, { rotateY: "-8deg" }, { scale: 0.98 }],
      }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      {/* 顶部彩色条纹（Geist Book 经典色带） */}
      <If when={!!props.stripeColor}>
        <View
          accessibilityElementsHidden
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            left: 0,
            height: 44,
            backgroundColor: props.stripeColor,
            pointerEvents: "none",
          }}
        />
      </If>

      {/* 左侧书脊光泽与折痕（Geist bind gradient） */}
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: 18,
          backgroundImage: props.dark
            ? "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.16) 28%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.35) 64%, rgba(255,255,255,0.08) 80%, rgba(255,255,255,0) 100%)"
            : "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.42) 26%, rgba(255,255,255,0) 48%, rgba(0,0,0,0.07) 64%, rgba(255,255,255,0.22) 82%, rgba(255,255,255,0) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* 右缘纸页切口 */}
      <View
        accessibilityElementsHidden
        style={{
          position: "absolute",
          top: 4,
          bottom: 4,
          right: 0,
          width: 5,
          backgroundImage: "linear-gradient(90deg, #E4E4E7 0%, #FAF9F6 50%, #ECE9E2 100%)",
          borderLeftWidth: 0.5,
          borderLeftColor: "rgba(0,0,0,0.10)",
          pointerEvents: "none",
        }}
      />

      {/* 封面排版：标题 + 角标 */}
      <View
        style={{
          flex: 1,
          paddingTop: props.stripeColor ? 56 : 22,
          paddingLeft: 22,
          paddingRight: 16,
          paddingBottom: 14,
          justifyContent: "space-between",
        }}
      >
        <View style={{ gap: 5 }}>
          <If when={!!props.subtitle}>
            <Text
              style={{
                fontSize: 9.5,
                fontWeight: "600",
                letterSpacing: 1.1,
                color: muted,
              }}
            >
              {props.subtitle}
            </Text>
          </If>
          <Text
            style={{
              fontSize: 15,
              lineHeight: 20,
              fontWeight: "600",
              letterSpacing: -0.3,
              color: fg,
            }}
          >
            {props.title}
          </Text>
        </View>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: props.dark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.18)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: 4,
                height: 4,
                borderRadius: 999,
                backgroundColor: props.dark ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.38)",
              }}
            />
          </View>
          <Text style={{ fontSize: 10, fontWeight: "500", color: muted }}>
            {props.footer}
          </Text>
        </View>
      </View>
    </Button>
  )
}

/** 记忆书架：两本 Geist 风格 3D 精装书（长期记忆 / 人格底稿），无底座支架。 */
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
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
        paddingVertical: 16,
        gap: 22,
      }}
    >
      <View style={{ alignItems: "center", gap: 3 }}>
        <Text style={{ fontSize: 14.5, fontWeight: "600", letterSpacing: -0.2, color: "#18181B" }}>
          {`${props.botName()}的记忆`}
        </Text>
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.44)" }}>
          选择一本书翻开
        </Text>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 18,
        }}
      >
        <GeistBook
          title="长期记忆"
          subtitle="ARCHIVE 01"
          footer={props.memoryLoading() ? "…" : `${props.memoryCount()} 条`}
          bg="#FAFAFA"
          stripeColor="#FFDF7D"
          label="打开长期记忆"
          onPress={() => props.onSelect("memory")}
        />

        <GeistBook
          title="人格底稿"
          subtitle="ARCHIVE 02"
          footer={props.soulLoading() ? "…" : props.soulChars() > 0 ? `${props.soulChars()} 字` : "空白"}
          bg="#18181B"
          dark
          label="打开人格底稿"
          onPress={() => props.onSelect("soul")}
        />
      </View>

      {/* 克制中性纸质摘录卡 */}
      <View style={{ width: "100%", maxWidth: 348, flexDirection: "row", gap: 10 }}>
        <Button
          onPress={() => props.onSelect("memory")}
          accessibilityLabel="查看长期记忆摘要"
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#18181B" }}>长期记忆</Text>
            <Text style={{ fontSize: 10, color: "rgba(0,0,0,0.42)" }}>
              {props.memoryLoading() ? "…" : `${props.memoryCount()} 条`}
            </Text>
          </View>
          <Text style={{ numberOfLines: 2, fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.52)" }}>
            {props.latestPreview() || "暂无记录，点开写下第一条"}
          </Text>
        </Button>

        <Button
          onPress={() => props.onSelect("soul")}
          accessibilityLabel="查看人格底稿摘要"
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#18181B" }}>人格底稿</Text>
            <Text style={{ fontSize: 10, color: "rgba(0,0,0,0.42)" }}>
              {props.soulLoading() ? "…" : props.soulChars() > 0 ? `${props.soulChars()} 字` : "空白"}
            </Text>
          </View>
          <Text style={{ numberOfLines: 2, fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.52)" }}>
            {props.soulPreview() || "写下说话口吻与做事原则"}
          </Text>
        </Button>
      </View>
    </View>
  )
}

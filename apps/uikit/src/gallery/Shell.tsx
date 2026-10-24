// 预览外壳：左侧组件导航 + 右侧示例页，顶部一条工具栏切换
// 「移动端 / 平板 / 网页端 / 桌面端」视口与明暗外观。
//
// 这不是 HeroUI 的组件，是本 kit 的容器（README 里说明）。分栏在窄窗口下
// 自动折叠成抽屉式导航，这样在 iPhone 上 `nsh run --target ios` 也能用。

import { signal, Scroll, Text, View, type JSX } from "nsh"
import { token } from "nsh"
import type { StyleProp, ViewStyle } from "nsh"
import { Icon } from "../components/Icon"
import { radius } from "../theme"
import {
  currentFrame,
  currentScheme,
  FRAME_LABELS,
  FRAMES,
  Frame,
  frameWidth,
  setColorMode,
  setFrame,
  type FrameName,
} from "../viewport"
import type { Group } from "./index"

const tc = (n: string) => token(n as never)

/** 视口切换按钮（HeroUI 的 ToggleButtonGroup 外观：连体分段控件）。 */
export function ViewportBar(props: {
  /** 侧栏折叠开关（窄屏时出现）。 */
  onToggleNav?: () => void
  navOpen?: boolean
}) {
  const frame = () => currentFrame()
  const modes: FrameName[] = ["mobile", "tablet", "web", "desktop", "fit"]
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: tc("border"),
        backgroundColor: tc("background"),
      }}
    >
      <If when={!!props.onToggleNav}>
        <View onPress={props.onToggleNav} role="button" accessibilityLabel="组件列表" style={{ padding: 6 }}>
          <Icon name={props.navOpen ? "x" : "list"} size={18} color={tc("foreground")} />
        </View>
      </If>
      <View style={{ flex: 1 }} />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          padding: 3,
          borderRadius: radius["2xl"],
          backgroundColor: tc("default"),
        }}
      >
        <Each of={modes}>
          {(m) => (
            <SegBtn label={FRAME_LABELS[m()]} active={frame() === m()} onPress={() => setFrame(m())} />
          )}
        </Each>
      </View>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 2,
          padding: 3,
          borderRadius: radius["2xl"],
          backgroundColor: tc("default"),
        }}
      >
        <IconBtn
          icon="sun"
          label="浅色"
          active={currentScheme() === "light"}
          onPress={() => setColorMode("light")}
        />
        <IconBtn
          icon="moon"
          label="深色"
          active={currentScheme() === "dark"}
          onPress={() => setColorMode("dark")}
        />
        <IconBtn
          icon="monitor"
          label="跟随系统"
          active={currentScheme() === "system"}
          onPress={() => setColorMode("system")}
        />
      </View>
    </View>
  )
}

function SegBtn(props: { label: string; active: boolean; onPress: () => void }) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityState={{ selected: props.active }}
      accessibilityLabel={props.label}
      activeStyle={{ backgroundColor: props.active ? tc("segment") : tc("surface-hover") }}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: radius.lg,
        backgroundColor: props.active ? tc("segment") : "transparent",
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontWeight: "500",
          color: props.active ? tc("segment-foreground") : tc("muted"),
        }}
      >
        {props.label}
      </Text>
    </View>
  )
}

function IconBtn(props: { icon: "sun" | "moon" | "monitor"; label: string; active: boolean; onPress: () => void }) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      style={{
        width: 28,
        height: 26,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius.lg,
        backgroundColor: props.active ? tc("segment") : "transparent",
      }}
    >
      <Icon
        name={props.icon}
        size={15}
        color={props.active ? tc("foreground") : tc("muted")}
      />
    </View>
  )
}

/** 侧栏宽度（pt）。 */
const NAV_WIDTH = 232
/** `contentStyle` 的内边距（下面算内容高度时要加回去）。 */
const NAV_PAD_H = 10
const NAV_PAD_V = 14
/** 自绘指示条：宽 4pt，距右边缘 2pt，比轨道两端各缩进 2pt。 */
const BAR_THICK = 4
const BAR_MARGIN = 2

/**
 * 左侧导航：分组 + 组件名。
 *
 * 滚动条是**自己画的**（COMPAT C-V4）。NSH 的 `<Scroll>` 本来有系统指示条
 * （`scrollbar` 默认 true），但那是 overlay 式的：macOS 用 `NSScrollView` 的
 * `autohidesScrollers`，web 端也是滚一下、700ms 后淡出。画廊的侧栏是常驻导航，
 * 需要一条**一直在**的细条，所以在 `<Scroll>` 上关掉系统指示条
 * （`scrollbar={false}`），叠一条按 `onScroll` 的 `offset` / `contentSize` /
 * `size` 算出来的 4pt 细条：内容不溢出就不显示，隐藏时也不接按下。
 */
export function NavList(props: {
  groups: Group[]
  current: string
  onPick: (name: string) => void
  style?: StyleProp<ViewStyle>
}) {
  /** 内容高度（首帧由内容层的 `onLayout` 给，滚动时用 `contentSize` 校正）。 */
  const contentHeight = signal(0)
  /** 视口高度（`Scroll` 自己的 `onLayout`，滚动时用 `size` 校正）。 */
  const viewHeight = signal(0)
  /** 滚动偏移。 */
  const offsetY = signal(0)

  /** 轨道可走的长度（视口高减去两端缩进）。 */
  const track = () => Math.max(0, viewHeight() - 2 * BAR_MARGIN)

  /** 指示条的长度与位置；内容不溢出时为 0（细条整个隐藏）。 */
  const thumb = () => {
    const content = contentHeight()
    const view = viewHeight()
    const t = track()
    if (!(content > view) || !(t > 0) || !(view > 0)) return { len: 0, top: 0 }
    const len = Math.min(t, Math.max(32, (t * view) / content))
    const progress = Math.min(Math.max(offsetY() / (content - view), 0), 1)
    return { len, top: progress * (t - len) }
  }

  return (
    <View
      style={[
        {
          width: NAV_WIDTH,
          flex: 1,
          minHeight: 0,
          position: "relative",
          overflow: "hidden",
          backgroundColor: tc("background"),
        },
        props.style,
      ]}
    >
      <Scroll
        scrollbar={false}
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: NAV_PAD_H, paddingVertical: NAV_PAD_V }}
        onLayout={(b) => viewHeight.set(b.size.height)}
        onScroll={(e) => {
          // 拖拽中途才有事件：首次滚动前靠 `onLayout`，之后用精确值。
          if (e.contentSize.height > 0) contentHeight.set(e.contentSize.height)
          if (e.size.height > 0) viewHeight.set(e.size.height)
          offsetY.set(e.offset.y)
        }}
      >
        <View
          style={{ gap: 14 }}
          onLayout={(b) => contentHeight.set(b.size.height + 2 * NAV_PAD_V)}
        >
          <Each of={props.groups}>
            {(g) => (
              <View style={{ gap: 2 }}>
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    letterSpacing: 0.6,
                    color: tc("muted"),
                    paddingHorizontal: 10,
                    paddingBottom: 4,
                  }}
                >
                  {g().title}
                </Text>
                <Each of={g().entries}>
                  {(e) => (
                    <View
                      onPress={() => props.onPick(e().name)}
                      role="button"
                      accessibilityLabel={e().name}
                      accessibilityState={{ selected: props.current === e().name }}
                      activeStyle={{ backgroundColor: tc("default") }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: radius.lg,
                        backgroundColor:
                          props.current === e().name ? tc("segment") : "transparent",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: props.current === e().name ? "600" : "400",
                          color:
                            props.current === e().name ? tc("foreground") : tc("muted"),
                        }}
                      >
                        {e().name}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>

      {/* 常驻细条：内容溢出时从顶部滑到底部；不溢出时高度为 0。 */}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: BAR_MARGIN,
          bottom: BAR_MARGIN,
          right: BAR_MARGIN,
          width: BAR_THICK,
          borderRadius: BAR_THICK / 2,
          overflow: "hidden",
          backgroundColor: tc("default"),
        }}
      >
        <View
          style={{
            width: BAR_THICK,
            height: thumb().len,
            borderRadius: BAR_THICK / 2,
            backgroundColor: tc("border-tertiary"),
            transform: [{ translateY: thumb().top }],
          }}
        />
      </View>
    </View>
  )
}

/**
 * 画框区：把示例页按所选视口宽度装进一个"手机 / 平板 / 网页 / 桌面"的画框里，
 * 这样同一组件在不同宽度下真实重排。
 */
export function Stage(props: { children?: JSX.Element }) {
  const w = () => FRAMES[currentFrame()]
  const fit = () => currentFrame() === "fit"
  return (
    <Scroll
      horizontal
      scrollbar={false}
      style={{
        flex: 1,
        backgroundColor: fit() ? tc("background") : tc("background-tertiary"),
      }}
      contentStyle={{
        flexDirection: "row",
        alignItems: "stretch",
        paddingVertical: fit() ? 0 : 16,
        paddingHorizontal: fit() ? 0 : 12,
        minWidth: "100%",
      }}
    >
      <View style={{ flexGrow: fit() ? 1 : 0, minWidth: fit() ? 0 : undefined }}>
        <Frame width={w()}>
          <View style={{ flex: 1 }}>{props.children}</View>
        </Frame>
      </View>
    </Scroll>
  )
}

/** 顶部标题栏（本来属于 HeroUI 文档站，这里简化成一行）。 */
export function TopBar() {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: tc("border"),
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: radius.lg,
          backgroundColor: tc("accent"),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "700", color: tc("accent-foreground") }}>H</Text>
      </View>
      <Text style={{ fontSize: 14, fontWeight: "600", color: tc("foreground") }}>
        HeroUI 组件复刻 · nsh
      </Text>
      <View style={{ flex: 1 }} />
      <Text style={{ fontSize: 11, color: tc("muted") }}>
        {String(Math.round(frameWidth()))} pt
      </Text>
    </View>
  )
}

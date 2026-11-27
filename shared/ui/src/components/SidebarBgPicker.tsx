// SidebarBgPicker —— 侧栏背景档位选择器（设置 → 通用 → 外观）。
//
// 画的是一张缩略图：圆角底板上叠一块白色「内容面板」与左侧一条小杠，
// 让人一眼看出「这层渐变是给侧栏的」；选中的那张右上角挂一枚蓝色对勾
// 徽标（白描边 + 阴影，压在缩略图边界上）。
//
// 交互走 uisdk 的行为层（对齐 ui-sdk.dev）：
// - `createSelection` 管单选与选中态（`onSelectionChange` 即回写偏好）；
// - `createRovingFocus` 管方向键（上下左右都可用，跳过禁用项），容器可聚焦；
// - 视觉仍是本文件自己的样式，行为层不参与。
//
// 约定（COMPAT C-44）：
// - 渐变档与纯色档走**同一张缩略图**：纯色档没有 `gradient`，只用 `color`。
// - 选中态用 `<If>` 双实例（style 派生值会冻结，C-28），不用条件表达式。
// - 徽标的对勾用画廊 lucide 图标（`Icons`），不手绘路径。

import { Text, View, effect } from "nsh"
import { createRovingFocus, createSelection } from "../../../uisdk/src"
import { SIDEBAR_BG_ORDER, SIDEBAR_BGS, sidebarBg, type SidebarBgId } from "../theme"
import { Icons } from "../../../components/src/Icons"
import { t } from "../i18n"
import { MOTION_FEEDBACK, TCssEase, TDuration } from "../../../components/src/kit/motion"

/** 单张缩略图。 */
function BgThumb(props: {
  id: SidebarBgId
  selected: boolean
  focused: boolean
  onPress: (id: SidebarBgId) => void
}) {
  const bg = () => SIDEBAR_BGS[props.id]
  const name = () => t(`sidebarBg.${props.id}` as "sidebarBg.petal" | "sidebarBg.haze" | "sidebarBg.meadow" | "sidebarBg.dusk" | "sidebarBg.solid")
  /** 描边环：选中是实 accent 环（键盘焦点再外扩一圈），未选中是细描边 + 轻影。 */
  const ring = () => {
    if (props.selected) {
      return props.focused
        ? "0 0 0 2px #0A84FF, 0 0 0 5px rgba(10,132,255,0.22), 0 12px 24px -14px rgba(0,0,0,0.5)"
        : "0 0 0 2px #0A84FF, 0 12px 24px -14px rgba(0,0,0,0.5)"
    }
    return props.focused
      ? "0 0 0 3px rgba(10,132,255,0.22), 0 10px 20px -14px rgba(0,0,0,0.4)"
      : "0 0 0 1px rgba(0,0,0,0.07), 0 8px 16px -12px rgba(0,0,0,0.35)"
  }
  return (
    <View
      onPress={() => props.onPress(props.id)}
      role="button"
      accessibilityLabel={t("sidebarBg.a11y", { name: name() })}
      accessibilityState={{ selected: props.selected }}
      style={{
        width: 76,
        alignItems: "center",
        gap: 8,
        paddingTop: 2,
        borderRadius: 16,
        ...MOTION_FEEDBACK,
      }}
      hoverStyle={{ transform: [{ scale: 1.02 }] }}
      activeStyle={{ transform: [{ scale: 0.97 }] }}
    >
      {/* 底板：渐变要按圆角裁切，所以 `overflow: hidden` 只在这一层；
          徽标是它的**兄弟**节点，否则会被裁掉。 */}
      <View
        style={{
          position: "relative",
          borderRadius: 14,
          boxShadow: ring(),
          transitionProperty: "shadow",
          transitionDuration: TDuration.medium,
          transitionTimingFunction: TCssEase.smoothOut,
        }}
      >
        <View
          style={{
            width: 76,
            height: 48,
            borderRadius: 12,
            overflow: "hidden",
            backgroundColor: bg().color,
            backgroundImage: bg().gradient,
          }}
        >
          {/* 白面板：示意「内容区压在这层背景上」。 */}
          <View
            style={{
              position: "absolute",
              right: 8,
              top: 8,
              bottom: 8,
              left: 25,
              borderRadius: 6,
              backgroundColor: "rgba(255,255,255,0.94)",
            }}
          />
          {/* 左侧小杠：示意侧栏的窄条。 */}
          <View
            style={{
              position: "absolute",
              left: 9,
              top: 13,
              width: 10,
              height: 3,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.2)",
            }}
          />
        </View>
        {/* 选中徽标：蓝色圆 + 白对勾（压在缩略图右上角外沿）。 */}
        <If when={props.selected}>
          <View
            style={{
              position: "absolute",
              right: -6,
              top: -6,
              width: 20,
              height: 20,
              borderRadius: 999,
              backgroundColor: "#0A84FF",
              borderWidth: 2,
              borderColor: "#fff",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 3px 8px rgba(10,132,255,0.35)",
            }}
          >
            <Icons name="check" size={11} color="#fff" strokeWidth={3} />
          </View>
        </If>
      </View>
      <Text
        style={{
          numberOfLines: 1,
          fontSize: 12,
          fontWeight: props.selected ? "600" : "500",
          color: props.selected ? "#0A84FF" : "rgba(0,0,0,0.55)",
          transitionProperty: "colors",
          transitionDuration: TDuration.fast,
        }}
      >
        {name()}
      </Text>
    </View>
  )
}

/** 背景档位选择器：一张横向可换行的缩略图排。 */
export default function SidebarBgPicker(props: {
  value: () => SidebarBgId
  onChange: (id: SidebarBgId) => void
}) {
  /** 存量偏好可能被手改成未知档位：归一到纯色档，别让「一个都没选中」。 */
  const current = () => sidebarBg(props.value()).id
  const items = () => SIDEBAR_BG_ORDER.map((id) => ({ id }))

  const selection = createSelection({
    items,
    mode: "single",
    defaultSelected: [current()],
    onSelectionChange: (ids) => {
      const next = ids[0]
      if (next) props.onChange(next as SidebarBgId)
    },
  })
  const roving = createRovingFocus({
    items,
    orientation: "both",
    loop: true,
    defaultActiveId: current(),
  })

  // 偏好被别处改写：同步选中态，不重复回调 `onChange`。
  effect(() => selection.setSelected([current()]))

  const onKeyDown = (event: {
    key: string
    modifiers?: { shift?: boolean; alt?: boolean }
  }) => {
    if (!roving.handleKey(event.key, event.modifiers)) return
    const active = roving.activeId()
    if (active) selection.select(active)
  }

  return (
    // 上内边距给角标留位（徽标压在缩略图边界上，会往上溢 5pt）。
    <View
      focusable
      onKeyDown={onKeyDown}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingTop: 7, paddingBottom: 2 }}
    >
      <Each of={SIDEBAR_BG_ORDER} key={(id) => id}>
        {(id) => (
          <BgThumb
            id={id()}
            selected={selection.isSelected(id())}
            focused={roving.activeId() === id()}
            onPress={(next) => {
              roving.setActive(next)
              selection.select(next)
            }}
          />
        )}
      </Each>
    </View>
  )
}

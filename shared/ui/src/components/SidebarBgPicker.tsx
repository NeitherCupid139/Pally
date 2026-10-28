// SidebarBgPicker —— 侧栏背景档位选择器（设置 → 通用 → 外观）。
//
// 画的是一张缩略图：圆角底板上叠一块白色「内容面板」与左侧一条小杠，
// 让人一眼看出「这层渐变是给侧栏的」；选中的那张右上角挂一枚蓝色对勾
// 徽标（白描边 + 阴影，压在缩略图边界上）。
//
// 约定（COMPAT C-44）：
// - 渐变档与纯色档走**同一张缩略图**：纯色档没有 `gradient`，只用 `color`。
// - 选中态用 `<If>` 双实例（style 派生值会冻结，C-28），不用条件表达式。
// - 徽标的对勾用画廊 lucide 图标（`Icons`），不手绘路径。

import { Text, View } from "nsh"
import { SIDEBAR_BG_ORDER, SIDEBAR_BGS, sidebarBg, type SidebarBgId } from "../theme"
import { Icons } from "../../../components/src/Icons"

/** 单张缩略图。 */
function BgThumb(props: {
  id: SidebarBgId
  selected: boolean
  onPress: (id: SidebarBgId) => void
}) {
  const bg = () => SIDEBAR_BGS[props.id]
  const name = () => bg().label
  return (
    <View
      onPress={() => props.onPress(props.id)}
      role="button"
      accessibilityLabel={`侧栏背景：${name()}`}
      accessibilityState={{ selected: props.selected }}
      style={{
        width: 60,
        alignItems: "center",
        gap: 6,
      }}
    >
      {/* 底板：渐变要按圆角裁切，所以 `overflow: hidden` 只在这一层；
          徽标是它的**兄弟**节点，否则会被裁掉。 */}
      <View style={{ position: "relative" }}>
        <View
          style={{
            width: 60,
            height: 40,
            borderRadius: 10,
            overflow: "hidden",
            backgroundColor: bg().color,
            backgroundImage: bg().gradient,
          }}
        >
          {/* 白面板：示意「内容区压在这层背景上」。 */}
          <View
            style={{
              position: "absolute",
              right: 6,
              top: 6,
              bottom: 6,
              left: 20,
              borderRadius: 5,
              backgroundColor: "rgba(255,255,255,0.92)",
            }}
          />
          {/* 左侧小杠：示意侧栏的窄条。 */}
          <View
            style={{
              position: "absolute",
              left: 7,
              top: 11,
              width: 8,
              height: 2.5,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.18)",
            }}
          />
        </View>
        {/* 选中徽标：蓝色圆 + 白对勾（压在缩略图右上角外沿）。 */}
        <If when={props.selected}>
          <View
            style={{
              position: "absolute",
              right: -5,
              top: -5,
              width: 18,
              height: 18,
              borderRadius: 999,
              backgroundColor: "#0A84FF",
              borderWidth: 2,
              borderColor: "#fff",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icons name="check" size={10} color="#fff" strokeWidth={3} />
          </View>
        </If>
      </View>
      <Text
        numberOfLines={1}
        style={{
          fontSize: 12,
          fontWeight: props.selected ? "600" : "400",
          color: props.selected ? "#141414" : "rgba(0,0,0,0.55)",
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
  return (
    // 上内边距给角标留位（徽标压在缩略图边界上，会往上溢 5pt）。
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 5 }}>
      <Each of={SIDEBAR_BG_ORDER} key={(id) => id}>
        {(id) => (
          <BgThumb
            id={id()}
            selected={current() === id()}
            onPress={(next) => props.onChange(next)}
          />
        )}
      </Each>
    </View>
  )
}

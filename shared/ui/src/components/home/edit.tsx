// home/edit.tsx —— 主页编辑模式的卡壳 / 拖拽改宽手柄 / 添加弹窗（自 Home.tsx 拆出，纯搬移）。

import { PanResponder, Text, View, signal, type JSX } from "nsh"
import { definePrimitive } from "../../../../uisdk/src"
import { StyledButton } from "../../../../components/src/kit/kit"
import { glass } from "../../theme"
import { FOCUS_RING } from "../../../../components/src/kit/motion"
import { Icons } from "../../../../components/src/Icons"
import { WIDGETS, type Size, type Slot } from "./widgets"

/**
 * 改宽手柄的行为（uisdk 的 `definePrimitive`）：拖拽会话与 1/4 卡宽吸附阈值
 * 归行为层，手势源仍是 NSH 的 PanResponder；视觉样式在本文件。
 */
const frameResize = definePrimitive({
  name: "frame-resize-handle",
  state: (options: {
    width: () => number
    onResize: (s: Size) => void
    desktop: boolean
  }) => ({ ...options, dragging: false, base: 0 }),
  api: (context) => ({
    begin: () => context.patch({ dragging: true, base: context.get().width() }),
    drag: (dx: number) => {
      const state = context.get()
      if (state.base <= 0) return
      // 往右拖过 1/4 卡宽 → 满行（m）；往左拖过 1/4 → 半行（s）。
      if (dx > state.base * 0.25) state.onResize("m")
      else if (dx < -state.base * 0.25) state.onResize("s")
    },
    end: () => context.patch({ dragging: false }),
  }),
});

export function FrameResizeHandle(props: {
  desktop: boolean
  width: () => number
  name: string
  onResize: (s: Size) => void
}) {
  const resize = frameResize({
    width: props.width,
    onResize: props.onResize,
    desktop: props.desktop,
  })
  const dragging = () => resize.state().dragging
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => props.desktop,
    onMoveShouldSetPanResponder: () => props.desktop,
    onPanResponderGrant: () => resize.api.begin(),
    onPanResponderMove: (_e, gs) => resize.api.drag(gs.dx),
    onPanResponderRelease: () => resize.api.end(),
    onPanResponderTerminate: () => resize.api.end(),
  })

  return (
    <View
      {...pan.panHandlers}
      role="button"
      accessibilityLabel={`拖动调整${props.name}的宽度`}
      style={{
        position: "absolute",
        right: 8,
        bottom: 8,
        zIndex: 21,
        width: 32,
        height: 32,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 999,
        cursor: "ew-resize",
        ...glass,
        transform: dragging() ? [{ scale: 1.08 }] : undefined,
      }}
      hoverStyle={{ backgroundColor: "#F7F7F7" }}
      activeStyle={{ backgroundColor: "#F0F0F0", transform: [{ scale: 1.08 }] }}
      focusStyle={{ boxShadow: FOCUS_RING }}
    >
      <Icons name="scaling" size={15} strokeWidth={2.2} color="rgba(0,0,0,0.7)" />
    </View>
  )
}

export function Frame(props: {
  slot: () => Slot
  editing: () => boolean
  index: () => number
  count: () => number
  desktop: boolean
  onRemove: () => void
  onResize: (s: Size) => void
  onMove: (delta: number) => void
  children: JSX.Element
}) {
  const slot = () => props.slot()
  const name = WIDGETS[slot().id].name
  /** 本卡实测宽（`onLayout`），拖拽吸附的阈值按它的 1/4 算。 */
  const width = signal(0)
  return (
    <View
      onLayout={({ bounds }) => width.set(bounds.size.width)}
      style={{
        position: "relative",
        minWidth: 0,
        // 网格是 2 列（桌面）：l / m 占满一行（span 2），s 占一格。
        // 不能写 span 3 —— taffy 对超出显式列数的 span 会撑出隐式第三列。
        gridColumn: props.desktop && slot().size !== "s" ? "span 2" : undefined,
      }}
    >
      {props.children}
      <If when={props.editing()}>
        {/* Blocks clicks into the widget while arranging */}
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            zIndex: 10,
            borderRadius: 24,
            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)",
          }}
        />
        <View style={{ position: "absolute", left: -8, top: -8, zIndex: 20 }}>
          {/* 移除组件：画廊 Danger Soft 图标钮（原自绘玻璃小圆）。 */}
          <StyledButton
            label={`移除${name}`}
            icon="minus"
            iconOnly
            variant={6}
            size="sm"
            onPress={props.onRemove}
          />
        </View>
        <View
          style={{
            position: "absolute",
            bottom: 10,
            left: 0,
            right: 0,
            alignSelf: "center",
            zIndex: 20,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 999,
            padding: 4,
            ...glass,
          }}
          hoverStyle={{ backgroundColor: "#F7F7F7" }}
          activeStyle={{ backgroundColor: "#F0F0F0" }}
          focusStyle={{ boxShadow: FOCUS_RING }}
        >
          {/* 排序箭头：画廊 Ghost 图标钮，到头就 `disabled`（访问器，不挂载时定死）。 */}
          <StyledButton
            label={`把${name}前移`}
            icon="chevron-left"
            iconOnly
            variant={4}
            size="sm"
            disabled={() => props.index() === 0}
            onPress={() => props.onMove(-1)}
          />
          <StyledButton
            label={`把${name}后移`}
            icon="chevron-right"
            iconOnly
            variant={4}
            size="sm"
            disabled={() => props.index() === props.count() - 1}
            onPress={() => props.onMove(1)}
          />
        </View>
        {/* 拖拽改宽手柄：桌面端才生效（移动端单列，尺寸无意义）。
            抓右下角左右拖，过阈值吸附到半行 / 满行；指示手势用 `cursor`。 */}
        <If when={props.desktop}>
          <FrameResizeHandle
            desktop={props.desktop}
            width={width}
            name={name}
            onResize={props.onResize}
          />
        </If>
      </If>
    </View>
  )
}

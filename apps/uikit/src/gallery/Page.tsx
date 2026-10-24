// 每个组件的「示例页」共用的版式。
//
// 版式取自 HeroUI 文档站：一个组件页 = 标题 + 一句话说明 + 若干「示例段」，
// 每段有标题、活体示例和该示例用到的代码/说明。
//
// 与文档站的差异（COMPAT C-G1）：不含 Copy Markdown / Figma / Storybook 这些
// 外部链接，也没有代码高亮块（NSH 的 TextView 能渲 Markdown，但这段是给
// 人看得懂的最小版式）。

import { Scroll, Text, View, type JSX } from "nsh"
import { token } from "nsh"
import type { StyleProp, ViewStyle } from "nsh"
import { Icon, type IconName } from "../components/Icon"
import { radius } from "../theme"
import { isNarrowFrame, useFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/** 一个组件页：标题 + 描述 + 示例段。 */
export function Page(props: {
  title: string
  description?: string
  /** HeroUI 文档侧边栏里该组件所属分组的名字。 */
  children?: JSX.Element
}) {
  return (
    <Scroll style={{ flex: 1 }} contentStyle={{ paddingBottom: 96 }}>
      <View
        style={{
          width: "100%",
          maxWidth: 900,
          alignSelf: "center",
          paddingHorizontal: isNarrowFrame() ? 16 : 32,
          paddingTop: 24,
          gap: 28,
        }}
      >
        <View style={{ gap: 6 }}>
          <Text
            role="header"
            style={{ fontSize: 28, fontWeight: "600", letterSpacing: -0.6, color: tc("foreground") }}
          >
            {props.title}
          </Text>
          <If when={!!props.description}>
            <Text style={{ fontSize: 15, lineHeight: 22, color: tc("muted") }}>
              {props.description ?? ""}
            </Text>
          </If>
        </View>
        {props.children}
      </View>
    </Scroll>
  )
}

/** 一个示例段：小标题 + 说明 + 放到「画框」里的活体示例。 */
export function Example(props: {
  title: string
  /** 这个示例演示什么（HeroUI 文档里那段说明）。 */
  note?: string
  /** 示例区底部的代码/API 提示。 */
  hint?: string
  /** 示例表面：默认放在 `bg-surface` 的卡片里；`plain` 直接贴在页面底色上。 */
  surface?: "card" | "plain"
  /** 内容布局：`row`（默认，换行）/ `column` / `center`。 */
  layout?: "row" | "column" | "center"
  /** 固定高度（滚动区示例用）。 */
  height?: number
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const layout = () => props.layout ?? "row"
  const frame = useFrame()
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontSize: 16, fontWeight: "600", color: tc("foreground") }}>
        {props.title}
      </Text>
      <If when={!!props.note}>
        <Text style={{ fontSize: 13, lineHeight: 20, color: tc("muted") }}>{props.note ?? ""}</Text>
      </If>
      <View
        style={[
          {
            width: "100%",
            height: props.height,
            padding: props.surface === "plain" ? 0 : 20,
            borderRadius: props.surface === "plain" ? 0 : radius["3xl"],
            backgroundColor: props.surface === "plain" ? "transparent" : tc("surface"),
            borderWidth: props.surface === "plain" ? 0 : 1,
            borderColor: props.surface === "plain" ? undefined : tc("border"),
            flexDirection:
              layout() === "row" ? (frame.narrow ? "column" : "row") : "column",
            flexWrap: "wrap",
            alignItems: layout() === "center" ? "center" : layout() === "row" ? (frame.narrow ? "stretch" : "center") : "stretch",
            justifyContent: layout() === "center" ? "center" : "flex-start",
            gap: 12,
          },
          props.style,
        ]}
      >
        {props.children}
      </View>
      <If when={!!props.hint}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
          <View style={{ marginTop: 2 }}>
            <Icon name="info" size={12} color={tc("muted")} />
          </View>
          <Text style={{ flex: 1, fontSize: 12, lineHeight: 18, color: tc("muted") }}>
            {props.hint ?? ""}
          </Text>
        </View>
      </If>
    </View>
  )
}

/** 一组「变体 × 状态」的小标签行（示例区里区分每个样例）。 */
export function Row(props: { label?: string; children?: JSX.Element; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: "column", gap: 6, alignItems: "flex-start" }, props.style]}>
      <If when={!!props.label}>
        <Text style={{ fontSize: 11, fontWeight: "500", color: tc("muted") }}>
          {props.label ?? ""}
        </Text>
      </If>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {props.children}
      </View>
    </View>
  )
}

/** 示例区里的小标题（分组多个样例时用）。 */
export function Caption(props: { children?: JSX.Element | string }) {
  return (
    <Text style={{ fontSize: 12, fontWeight: "600", color: tc("muted"), letterSpacing: 0.4 }}>
      {props.children ?? ""}
    </Text>
  )
}

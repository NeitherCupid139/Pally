// 组件页：Button / ButtonGroup / ToggleButton / ToggleButtonGroup / Toolbar。
//
// 依据 button.css、button-group.css、toggle-button.css、toggle-button-group.css、
// toolbar.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page, Row } from "./Page"
import { Button, ButtonWithIcon } from "../components/Button"
import { Icon } from "../components/Icon"
import { radius, shadow } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

export function ButtonPage() {
  const pending = signal(false)
  return (
    <Page
      title="Button"
      description="可点按钮：7 种视觉变体 × 3 档尺寸，另有图标模式、加载与禁用状态。"
    >
      <Example
        title="变体"
        note="primary 实心强调色；secondary/tertiary 用 default 底；outline 只有描边；ghost 无底色；danger/danger-soft 用于破坏性操作。"
      >
        <Row label="primary / secondary / tertiary">
          <Button variant="primary">保存</Button>
          <Button variant="secondary">取消</Button>
          <Button variant="tertiary">稍后</Button>
        </Row>
        <Row label="outline / ghost">
          <Button variant="outline">导出</Button>
          <Button variant="ghost">跳过</Button>
        </Row>
        <Row label="danger / danger-soft">
          <Button variant="danger">删除</Button>
          <Button variant="danger-soft">撤销授权</Button>
        </Row>
      </Example>

      <Example title="尺寸" note="sm 36pt / md 40pt / lg 44pt（触摸屏；桌面上各矮 4pt）。">
        <Button variant="primary" size="sm">小</Button>
        <Button variant="primary" size="md">中</Button>
        <Button variant="primary" size="lg">大</Button>
      </Example>

      <Example title="带图标" note="图标 20pt（sm 为 16pt），与文字间距 8pt。">
        <ButtonWithIcon variant="primary" icon="plus" label="新建 bot" />
        <ButtonWithIcon variant="outline" icon="download" label="导出" />
        <ButtonWithIcon variant="ghost" icon="arrow-right" label="下一步" iconPosition="end" />
      </Example>

      <Example title="只有图标" note="正方形按钮，边长等于该尺寸的高度。">
        <Button variant="secondary" isIconOnly accessibilityLabel="更多">
          <Icon name="more-horizontal" size={18} color={tc("default-foreground")} />
        </Button>
        <Button variant="tertiary" isIconOnly accessibilityLabel="设置">
          <Icon name="settings" size={18} color={tc("foreground")} />
        </Button>
        <Button variant="danger" isIconOnly accessibilityLabel="删除">
          <Icon name="trash" size={18} color={tc("danger-foreground")} />
        </Button>
      </Example>

      <Example title="加载与禁用" note="加载中换成转圈并拦下按下；禁用整体 50% 不透明度。">
        <Button
          variant="primary"
          isPending={pending()}
          onPress={() => {
            pending.set(true)
            setTimeout(() => pending.set(false), 2000)
          }}
        >
          {pending() ? "处理中" : "点我加载"}
        </Button>
        <Button variant="primary" isDisabled>不可用</Button>
        <Button variant="outline" isDisabled>不可用的描边按钮</Button>
      </Example>

      <Example
        title="占满宽度"
        note="`.button--full-width`：在窄屏表单底部很常见。"
        layout="column"
      >
        <Button variant="primary" fullWidth>继续</Button>
      </Example>
    </Page>
  )
}

/** button-group.css：相邻按钮连成一排，组间用 1px 分隔线。
 *  `--horizontal` / `--vertical`，首尾按钮补端部圆角。 */
export function ButtonGroupPage() {
  const view = signal<"list" | "grid">("list")
  return (
    <Page
      title="ButtonGroup"
      description="把相关按钮并排连成一个控件；分隔线由组统一画，端部按钮保留圆角。"
    >
      <Example title="水平" note="组内按钮去掉自己的圆角，只在首尾留外墙圆角。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
            overflow: "hidden",
          }}
        >
          <View
            onPress={() => view.set("list")}
            role="button"
            accessibilityState={{ selected: view() === "list" }}
            style={{
              paddingHorizontal: 14,
              height: 36,
              justifyContent: "center",
              backgroundColor: view() === "list" ? tc("surface") : "transparent",
              borderRadius: view() === "list" ? radius["3xl"] : 0,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "500", color: tc("foreground") }}>
              列表
            </Text>
          </View>
          <View style={{ width: 1, height: 20, backgroundColor: tc("separator") }} />
          <View
            onPress={() => view.set("grid")}
            role="button"
            accessibilityState={{ selected: view() === "grid" }}
            style={{
              paddingHorizontal: 14,
              height: 36,
              justifyContent: "center",
              backgroundColor: view() === "grid" ? tc("surface") : "transparent",
              borderRadius: view() === "grid" ? radius["3xl"] : 0,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "500", color: tc("foreground") }}>
              网格
            </Text>
          </View>
        </View>
      </Example>

      <Example title="带图标的组合" note="HeroUI 示例里常见的工具栏式分组。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            padding: 3,
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
          }}
        >
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="加粗">
            <Icon name="pencil" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="链接">
            <Icon name="link" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="列表">
            <Icon name="list" size={15} color={tc("foreground")} />
          </Button>
        </View>
      </Example>
    </Page>
  )
}

/** toggle-button.css：与 Button 同形，但用 `selected` 表达开关态（aria-pressed）。
 *  toggle-button-group.css：一组连体切换按钮，可单选或多选。 */
export function ToggleButtonPage() {
  const on = signal(true)
  const range = signal<"day" | "week" | "month">("week")
  return (
    <Page
      title="ToggleButton"
      description="有开/关（选中/未选中）两态的按钮，状态由调用方持有。"
    >
      <Example title="单个切换" note="选中态用 `selected` 表达，无障碍上是一个 aria-pressed 按钮。">
        <View
          onPress={() => on.update((v) => !v)}
          role="button"
          accessibilityState={{ selected: on() }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            height: 40,
            paddingHorizontal: 16,
            borderRadius: radius["3xl"],
            backgroundColor: on() ? tc("accent") : tc("default"),
          }}
        >
          <Icon
            name="star-filled"
            size={16}
            color={on() ? tc("accent-foreground") : tc("muted")}
          />
          <Text
            style={{
              fontSize: 14,
              fontWeight: "500",
              color: on() ? tc("accent-foreground") : tc("default-foreground"),
            }}
          >
            {on() ? "已收藏" : "收藏"}
          </Text>
        </View>
      </Example>

      <Example title="单选组" note="组内互斥：HeroUI 的 ToggleButtonGroup 放进 RadioGroup 即可。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 3,
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
            alignSelf: "flex-start",
          }}
        >
          <Each of={["day", "week", "month"] as const}>
            {(k) => (
              <View
                onPress={() => range.set(k())}
                role="radio"
                accessibilityState={{ checked: range() === k(), selected: range() === k() }}
                style={{
                  paddingHorizontal: 14,
                  height: 32,
                  justifyContent: "center",
                  borderRadius: radius["2xl"],
                  backgroundColor: range() === k() ? tc("segment") : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "500",
                    color: range() === k() ? tc("segment-foreground") : tc("muted"),
                  }}
                >
                  {k() === "day" ? "日" : k() === "week" ? "周" : "月"}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </Example>

      <Example title="多选组" note="多选时每个按钮各自持有 selected。">
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Button variant="outline" size="sm">全部</Button>
          <Button variant="outline" size="sm">进行中</Button>
          <Button variant="outline" size="sm">已完成</Button>
        </View>
      </Example>
    </Page>
  )
}

/** toolbar.css：`grid grid-flow-col items-center gap-2`；`--attached` 是
 *  带阴影的圆角工具条（`rounded-3xl bg-surface p-1 shadow-overlay`）。 */
export function ToolbarPage() {
  return (
    <Page title="Toolbar" description="一排可聚焦的控件，方向键在组内移动；常带分隔线。">
      <Example title="附着式" note="`rounded-3xl bg-surface p-1 shadow-overlay`，里面放按钮与竖分隔线。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            padding: 4,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().overlay,
          }}
        >
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="加粗">
            <Icon name="pencil" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="行内代码">
            <Icon name="code" size={15} color={tc("foreground")} />
          </Button>
          <View style={{ width: 1, height: 18, backgroundColor: tc("separator"), marginHorizontal: 4 }} />
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="列表">
            <Icon name="list" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="图片">
            <Icon name="image" size={15} color={tc("foreground")} />
          </Button>
        </View>
      </Example>

      <Example
        title="竖排"
        note="`--vertical` 换 `grid-flow-row`；窄屏时工具条常折成竖排。"
        layout={isNarrowFrame() ? "row" : "column"}
      >
        <View
          style={{
            flexDirection: isNarrowFrame() ? "row" : "column",
            gap: 2,
            padding: 4,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().overlay,
          }}
        >
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="上移">
            <Icon name="chevron-up" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="下移">
            <Icon name="chevron-down" size={15} color={tc("foreground")} />
          </Button>
          <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="删除">
            <Icon name="trash" size={15} color={tc("foreground")} />
          </Button>
        </View>
      </Example>
    </Page>
  )
}

/** toggle-button-group.css：一组连体切换按钮；`--horizontal/--vertical` 走向，
 *  `--attached`（默认）把相邻按钮的圆角与分隔线去掉，`--full-width` 撑满。 */
export function ToggleButtonGroupPage() {
  const align = signal<"left" | "center" | "right">("left")
  const bold = signal(true)
  const italic = signal(false)
  return (
    <Page
      title="ToggleButtonGroup"
      description="一组连体开关按钮：可单选（互斥）或多选（各自独立），按钮之间共用一条边。"
    >
      <Example title="单选" note="组内互斥；选中的按钮用 segment 底，非选中是 muted 字。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 3,
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
            alignSelf: "flex-start",
          }}
        >
          <Each of={["left", "center", "right"] as const}>
            {(k, i) => (
              <View
                onPress={() => align.set(k())}
                role="radio"
                accessibilityState={{ checked: align() === k(), selected: align() === k() }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  height: 32,
                  paddingHorizontal: 14,
                  justifyContent: "center",
                  borderTopLeftRadius: i() === 0 ? radius["2xl"] : 0,
                  borderBottomLeftRadius: i() === 0 ? radius["2xl"] : 0,
                  borderTopRightRadius: i() === 2 ? radius["2xl"] : 0,
                  borderBottomRightRadius: i() === 2 ? radius["2xl"] : 0,
                  backgroundColor: align() === k() ? tc("segment") : "transparent",
                }}
              >
                <Icon
                  name={k() === "left" ? "list" : k() === "center" ? "grid" : "sliders"}
                  size={14}
                  color={align() === k() ? tc("segment-foreground") : tc("muted")}
                />
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "500",
                    color: align() === k() ? tc("segment-foreground") : tc("muted"),
                  }}
                >
                  {k() === "left" ? "左" : k() === "center" ? "中" : "右"}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </Example>

      <Example title="多选" note="多选时每个按钮各自持有 selected，可以同时亮多个。">
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 3,
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
            alignSelf: "flex-start",
          }}
        >
          <GroupToggle icon="pencil" label="粗体" active={bold()} onPress={() => bold.update((v) => !v)} first />
          <GroupToggle icon="code" label="斜体" active={italic()} onPress={() => italic.update((v) => !v)} />
        </View>
      </Example>

      <Example title="整行宽度" note="`--full-width`：`w-full` 且每个按钮平分宽度（`flex-1`）。">
        <View
          style={{
            flexDirection: "row",
            width: "100%",
            maxWidth: 420,
            padding: 3,
            borderRadius: radius["3xl"],
            backgroundColor: tc("default"),
          }}
        >
          <Each of={["日", "周", "月", "季"]}>
            {(k) => (
              <View
                onPress={() => {}}
                role="button"
                style={{
                  flex: 1,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: radius["2xl"],
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "500", color: tc("muted") }}>{k()}</Text>
              </View>
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

function GroupToggle(props: {
  icon: "pencil" | "code"
  label: string
  active: boolean
  onPress: () => void
  first?: boolean
}) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityState={{ selected: props.active }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 32,
        paddingHorizontal: 14,
        borderTopLeftRadius: props.first ? radius["2xl"] : 0,
        borderBottomLeftRadius: props.first ? radius["2xl"] : 0,
        borderTopRightRadius: props.first ? 0 : radius["2xl"],
        borderBottomRightRadius: props.first ? 0 : radius["2xl"],
        backgroundColor: props.active ? tc("segment") : "transparent",
      }}
    >
      <Icon name={props.icon} size={14} color={props.active ? tc("segment-foreground") : tc("muted")} />
      <Text
        style={{
          fontSize: 13,
          fontWeight: "500",
          color: props.active ? tc("segment-foreground") : tc("muted"),
        }}
      >
        {props.label}
      </Text>
    </View>
  )
}

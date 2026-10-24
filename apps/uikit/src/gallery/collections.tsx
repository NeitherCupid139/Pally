// 组件页：Slider / ListBox / TagGroup / Autocomplete / ComboBox。
//
// 依据 slider.css、list-box.css、list-box-item.css、tag.css、tag-group.css、
// autocomplete.css、combo-box.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page, Row } from "./Page"
import { Button } from "../components/Button"
import { InputField, Label, Description } from "../components/Forms"
import { Icon } from "../components/Icon"
import { radius, shadow } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/* ── Slider ────────────────────────────────────────────────────────────────
 * slider.css：
 *   容器 grid：label / output 一行，track 跨两列
 *   .slider__track  20pt 高、rounded-xl、bg-default；两端各留 12pt 的"border"
 *                   给拇指腾位置（`border-x-[0.75rem] border-x-transparent`）
 *   .slider__fill   绝对定位的 accent 段
 *   .slider__thumb  28pt 宽（含 2pt 外扩），内部 ::after 是 24×16 的 accent-foreground 方块
 */
export function SliderPage() {
  const v = signal(40)
  const range = signal<[number, number]>([20, 70])
  return (
    <Page title="Slider" description="滑块：轨道 + 填充 + 拇指；可用于单值或区间。">
      <Example title="单值" note="拇指是一条横向的小方块（HeroUI 的 ::after），不是圆点。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <Slider label="并发任务数" value={v()} onChange={(n) => v.set(n)} />
        </View>
      </Example>

      <Example title="区间" note="两个拇指共享一条轨道，中间段是 accent 填充。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <RangeSlider label="价格区间" values={range()} onChange={(a, b) => range.set([a, b])} />
          <Text style={{ fontSize: 12, color: tc("muted") }}>
            ¥{String(range()[0])} – ¥{String(range()[1])}
          </Text>
        </View>
      </Example>

      <Example title="步进与禁用" note="step 决定粒度；禁用整体 50%。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <Slider label="每档 5" value={45} step={5} onChange={() => {}} output={false} />
        </View>
        <View style={{ width: "100%", maxWidth: 420, opacity: 0.5 }}>
          <Slider label="禁用" value={60} onChange={() => {}} />
        </View>
      </Example>
    </Page>
  )
}

export function Slider(props: {
  label?: string
  value: number
  min?: number
  max?: number
  step?: number
  /** 不显示右上角数值。 */
  output?: boolean
  onChange: (value: number) => void
}) {
  const min = () => props.min ?? 0
  const max = () => props.max ?? 100
  const pct = () => ((props.value - min()) / (max() - min())) * 100
  return (
    <View style={{ width: "100%", gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>{props.label ?? ""}</Text>
        <If when={props.output !== false}>
          <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
            {String(props.value)}
          </Text>
        </If>
      </View>
      {/* 轨道：外层留 12pt 给拇指 */}
      <View style={{ height: 20, paddingHorizontal: 12, justifyContent: "center" }}>
        <View
          style={{
            height: 20,
            borderRadius: radius.xl,
            backgroundColor: tc("default"),
            justifyContent: "center",
          }}
        >
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: `${String(pct())}%` as `${number}%`,
              borderRadius: radius.xl,
              backgroundColor: tc("accent"),
            }}
          />
        </View>
        <View
          style={{
            position: "absolute",
            left: `${String(pct())}%` as `${number}%`,
            marginLeft: -14,
            width: 28,
            height: 20,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 24,
              height: 16,
              borderRadius: radius.lg,
              backgroundColor: tc("accent-foreground"),
              boxShadow: shadow().surface,
            }}
          />
        </View>
      </View>
    </View>
  )
}

export function RangeSlider(props: {
  label?: string
  values: [number, number]
  min?: number
  max?: number
  onChange: (a: number, b: number) => void
}) {
  const min = () => props.min ?? 0
  const max = () => props.max ?? 100
  const p = (v: number) => ((v - min()) / (max() - min())) * 100
  return (
    <View style={{ width: "100%", gap: 4 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>{props.label ?? ""}</Text>
        <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
          {String(props.values[0])} – {String(props.values[1])}
        </Text>
      </View>
      <View style={{ height: 20, paddingHorizontal: 12, justifyContent: "center" }}>
        <View style={{ height: 20, borderRadius: radius.xl, backgroundColor: tc("default") }}>
          <View
            style={{
              position: "absolute",
              left: `${String(p(props.values[0]))}%` as `${number}%`,
              width: `${String(p(props.values[1]) - p(props.values[0]))}%` as `${number}%`,
              top: 0,
              bottom: 0,
              backgroundColor: tc("accent"),
            }}
          />
        </View>
        <Each of={[props.values[0], props.values[1]]} key="index">
          {(v) => (
            <View
              style={{
                position: "absolute",
                left: `${String(p(v()))}%` as `${number}%`,
                marginLeft: -14,
                width: 28,
                height: 20,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 24,
                  height: 16,
                  borderRadius: radius.lg,
                  backgroundColor: tc("accent-foreground"),
                  boxShadow: shadow().surface,
                }}
              />
            </View>
          )}
        </Each>
      </View>
    </View>
  )
}

/* ── ListBox ───────────────────────────────────────────────────────────────
 * list-box.css：`p-1`，相邻项 4pt 间距（`& > * + * { mt-1 }`）
 * list-box-item.css：`min-h-9 rounded-lg px-3 gap-3`，悬停 bg-default，
 * 选中项右侧一个 16pt 的对勾，按下 scale 0.98。
 */
export function ListBoxPage() {
  const single = signal("b")
  const multi = signal<Record<string, boolean>>({ x: true, z: true })
  const options = [
    { key: "a", label: "客户发现", description: "从公开信息里找有扩张信号的公司" },
    { key: "b", label: "合同审阅", description: "按你的合规清单逐条比对" },
    { key: "c", label: "日报汇总", description: "把今天的进展写成一段话" },
  ]
  return (
    <Page title="ListBox" description="可选列表：单选或多选；每项 36pt 高，选中项右侧打勾。">
      <Example title="单选" note="整行可点，选中态同时用底色与对勾表达。" layout="column">
        <View
          style={{
            width: "100%",
            maxWidth: 420,
            padding: 4,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().surface,
          }}
        >
          <Each of={options}>
            {(o) => (
              <ListItem
                label={o().label}
                description={o().description}
                selected={single() === o().key}
                onPress={() => single.set(o().key)}
              />
            )}
          </Each>
        </View>
      </Example>

      <Example title="多选" note="多选时对勾仍然在右侧，但选中的行不会再互斥。" layout="column">
        <View
          style={{
            width: "100%",
            maxWidth: 420,
            padding: 4,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().surface,
          }}
        >
          <Each of={["x", "y", "z"]}>
            {(k) => (
              <ListItem
                label={k() === "x" ? "允许读文件" : k() === "y" ? "允许写文件" : "允许访问网络"}
                selected={!!multi()[k()]}
                onPress={() => multi.update((m) => ({ ...m, [k()]: !m[k()] }))}
              />
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

function ListItem(props: {
  label: string
  description?: string
  selected: boolean
  onPress: () => void
}) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityState={{ selected: props.selected }}
      hoverStyle={{ backgroundColor: tc("default") }}
      activeStyle={{ transform: [{ scale: 0.98 }] }}
      style={{
        minHeight: 36,
        paddingHorizontal: 12,
        paddingVertical: 8,
        paddingRight: 28,
        borderRadius: radius.lg,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        backgroundColor: props.selected ? tc("default") : "transparent",
      }}
    >
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>{props.label}</Text>
        <If when={!!props.description}>
          <Text style={{ fontSize: 12, color: tc("muted") }}>{props.description ?? ""}</Text>
        </If>
      </View>
      <If when={props.selected}>
        <View style={{ position: "absolute", right: 8 }}>
          <Icon name="check" size={16} color={tc("default-foreground")} strokeWidth={2.5} />
        </View>
      </If>
    </View>
  )
}

/* ── TagGroup ──────────────────────────────────────────────────────────────
 * tag.css：`inline-flex items-center gap-1 rounded-xl px-2 py-1 text-xs`；
 * 选中 `bg-accent-soft text-accent-soft-foreground`；
 * `--surface` 变体用 surface 底；`--lg` px-2.5 py-1.5 text-sm。
 * tag-group.css：`flex flex-col gap-1`，列表 `flex flex-wrap gap-1.5`。
 */
export function TagGroupPage() {
  const tags = signal(["合规", "外联", "日报", "对账"])
  const picked = signal<Record<string, boolean>>({ 外联: true })
  return (
    <Page title="TagGroup" description="可聚焦的标签列表：可选中、可删除，支持键盘在标签间移动。">
      <Example title="可选中" note="选中态是 accent-soft 底 + accent-soft-foreground 字。" layout="column">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={tags()}>
            {(t) => (
              <View
                onPress={() => picked.update((p) => ({ ...p, [t()]: !p[t()] }))}
                role="button"
                accessibilityState={{ selected: !!picked()[t()] }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: radius.xl,
                  backgroundColor: picked()[t()] ? tc("accent-soft") : tc("default"),
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "500",
                    color: picked()[t()] ? tc("accent-soft-foreground") : tc("default-foreground"),
                  }}
                >
                  {t()}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </Example>

      <Example title="可删除" note="标签右侧一个 12pt 的叉；点击后从列表移除。" layout="column">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={tags()}>
            {(t) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: radius.xl,
                  backgroundColor: tc("default"),
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "500", color: tc("default-foreground") }}>
                  {t()}
                </Text>
                <View
                  onPress={() => tags.update((list) => list.filter((x) => x !== t()))}
                  role="button"
                  accessibilityLabel={`移除 ${t()}`}
                  style={{ padding: 1 }}
                >
                  <Icon name="x" size={12} color={tc("muted")} />
                </View>
              </View>
            )}
          </Each>
        </View>
        <If when={tags().length === 0}>
          <Text style={{ fontSize: 13, color: tc("muted") }}>标签都删完了</Text>
        </If>
      </Example>

      <Example title="尺寸与变体" note="sm px-2 py-0.5 / md 默认 / lg px-2.5 py-1.5 且 text-sm。">
        <Tag size="sm" label="小" />
        <Tag label="中" />
        <Tag size="lg" label="大" />
        <Tag variant="surface" label="surface 底" />
      </Example>
    </Page>
  )
}

function Tag(props: { label: string; size?: "sm" | "md" | "lg"; variant?: "default" | "surface" }) {
  const size = () => props.size ?? "md"
  return (
    <View
      style={{
        paddingHorizontal: size() === "lg" ? 10 : 8,
        paddingVertical: size() === "lg" ? 6 : size() === "sm" ? 2 : 4,
        borderRadius: size() === "lg" ? radius["2xl"] : radius.xl,
        backgroundColor: props.variant === "surface" ? tc("surface") : tc("default"),
      }}
    >
      <Text
        style={{
          fontSize: size() === "lg" ? 14 : 12,
          fontWeight: "500",
          color: props.variant === "surface" ? tc("surface-foreground") : tc("default-foreground"),
        }}
      >
        {props.label}
      </Text>
    </View>
  )
}

/* ── Autocomplete / ComboBox ───────────────────────────────────────────────
 * autocomplete.css / combo-box.css：一个可输入的字段（Input 外观）+ 下方
 * 展开的列表；过滤器在每次输入时重排。两者的差别很细：Autocomplete 的选项
 * 是自由文本（可新建），ComboBox 是严格选项集。
 */
const CITIES = [
  "北京", "上海", "广州", "深圳", "杭州", "成都", "南京", "武汉", "西安", "苏州",
]

export function AutocompletePage() {
  const q = signal("")
  const picked = signal("")
  const matches = () => CITIES.filter((c) => q() === "" || c.includes(q()))
  return (
    <Page title="Autocomplete" description="带过滤的输入：边打字边缩小候选，选中后回填到输入框。">
      <Example title="城市" note="列表最多显示 5 条；没有匹配时给空状态。" layout="column">
        <View style={{ width: "100%", maxWidth: 320, gap: 4 }}>
          <Label>城市</Label>
          <InputField
            value={q()}
            onChange={(t) => {
              q.set(t)
              picked.set("")
            }}
            placeholder="输入以筛选"
            prefixIcon="search"
          />
          <View
            style={{
              borderRadius: radius.xl,
              backgroundColor: tc("overlay"),
              boxShadow: shadow().overlay,
              padding: 4,
              gap: 2,
            }}
          >
            <If
              when={matches().length > 0}
              else={
                <View style={{ padding: 10 }}>
                  <Text style={{ fontSize: 13, color: tc("muted") }}>没有匹配的城市</Text>
                </View>
              }
            >
              <Each of={matches().slice(0, 5)}>
                {(c) => (
                  <View
                    onPress={() => {
                      picked.set(c())
                      q.set(c())
                    }}
                    role="button"
                    hoverStyle={{ backgroundColor: tc("default") }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: radius.md,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Icon name="map-pin" size={13} color={tc("muted")} />
                    <Text style={{ flex: 1, fontSize: 14, color: tc("overlay-foreground") }}>{c()}</Text>
                    <If when={picked() === c()}>
                      <Icon name="check" size={14} color={tc("accent")} />
                    </If>
                  </View>
                )}
              </Each>
            </If>
          </View>
        </View>
      </Example>
    </Page>
  )
}

export function ComboBoxPage() {
  const open = signal(false)
  const picked = signal("")
  const options = ["claude-sonnet", "claude-opus", "gpt-5", "本地 llama 3", "本地 qwen"]
  return (
    <Page title="ComboBox" description="可搜索的下拉选择：输入过滤，但只能从给定选项里选。">
      <Example title="模型" note="选中后输入框变成只读的当前值，右侧出现下拉箭头。" layout="column">
        <View style={{ width: "100%", maxWidth: 320, gap: 6 }}>
          <Label>默认模型</Label>
          <View onPress={() => open.update((v) => !v)} role="combobox" accessibilityState={{ expanded: open() }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                minHeight: 36,
                paddingHorizontal: 12,
                borderRadius: radius.field,
                borderWidth: 1,
                borderColor: open() ? tc("field-border-focus") : tc("border"),
                backgroundColor: tc("field"),
                boxShadow: shadow().surface,
              }}
            >
              <Text
                style={{
                  flex: 1,
                  fontSize: 15,
                  color: picked() ? tc("field-foreground") : tc("field-placeholder"),
                }}
              >
                {picked() || "选一个模型"}
              </Text>
              <Icon name="chevrons-up-down" size={14} color={tc("muted")} />
            </View>
          </View>
          <If when={open()}>
            <View
              style={{
                borderRadius: radius.xl,
                backgroundColor: tc("overlay"),
                boxShadow: shadow().overlay,
                padding: 4,
                gap: 2,
              }}
            >
              <Each of={options}>
                {(o) => (
                  <View
                    onPress={() => {
                      picked.set(o())
                      open.set(false)
                    }}
                    role="button"
                    hoverStyle={{ backgroundColor: tc("default") }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: radius.md,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ flex: 1, fontSize: 14, color: tc("overlay-foreground") }}>{o()}</Text>
                    <If when={picked() === o()}>
                      <Icon name="check" size={14} color={tc("accent")} />
                    </If>
                  </View>
                )}
              </Each>
            </View>
          </If>
          <Description>当前：{picked() || "未选择"}</Description>
        </View>
      </Example>
    </Page>
  )
}

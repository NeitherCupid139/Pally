// 组件页：Calendar / RangeCalendar / DateField / DatePicker / DateRangePicker /
// TimeField。
//
// 依据 calendar.css、range-calendar.css、date-field.css、date-picker.css、
// date-range-picker.css、time-field.css。
//
// 差异（COMPAT C-D1）：HeroUI 的这些组件建立在 React Aria 的国际化日期引擎上
//（按 locale 排月份名、按日历系统换算、时区与夏令时）。NSH 没有等价引擎，这里
// 用 JS `Date` 做格里高利历 + 中文月份名，克隆了视觉与交互，但没有多日历系统、
// 时区与相对日期解析。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page, Row } from "./Page"
import { Button } from "../components/Button"
import { Icon } from "../components/Icon"
import { InputField, Label, SelectTrigger, TextField } from "../components/Forms"
import { radius, shadow } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

const MONTHS = [
  "一月", "二月", "三月", "四月", "五月", "六月",
  "七月", "八月", "九月", "十月", "十一月", "十二月",
]
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"]

/** 一个 7 列日历网格的日期单元。`month` 是 0 起的月份。 */
function daysOfMonth(year: number, month: number): (number | null)[] {
  const first = new Date(year, month, 1)
  // 周一为一周起点：getDay() 的周日是 0，这里转成 0=周一。
  const shift = (first.getDay() + 6) % 7
  const total = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = []
  for (let i = 0; i < shift; i++) cells.push(null)
  for (let d = 1; d <= total; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

const sameDay = (a: Date, y: number, m: number, d: number) =>
  a.getFullYear() === y && a.getMonth() === m && a.getDate() === d

/**
 * calendar.css：
 *   容器 264pt 宽（w-63），头行左侧标题、右侧两个 24pt 的圆形切换按钮
 *   （默认 accent-soft-foreground，悬停 default 底）
 *   星期行 12pt muted；格子 aspect-square rounded-3xl text-sm
 *   今天：accent-soft 底 + accent-soft-foreground 字
 *   选中：accent 底 + accent-foreground 字
 *   本月之外：muted + 50% 不透明
 */
export function CalendarPage() {
  const year = signal(2026)
  const month = signal(9) // 2026-10
  const picked = signal(new Date(2026, 9, 24))
  const today = new Date()

  const move = (delta: number) => {
    const m = month() + delta
    if (m < 0) {
      month.set(11)
      year.update((y) => y - 1)
    } else if (m > 11) {
      month.set(0)
      year.update((y) => y + 1)
    } else {
      month.set(m)
    }
  }

  return (
    <Page title="Calendar" description="月历网格：今天有底色、选中日是强调色，左右箭头翻月。">
      <Example title="单月" note="周一为每周第一天；格子等比正方、圆角 radius-3xl。" layout="column">
        <Calendar
          year={year()}
          month={month()}
          picked={picked()}
          today={today}
          onPrev={() => move(-1)}
          onNext={() => move(1)}
          onPick={(d) => picked.set(new Date(year(), month(), d))}
        />
        <Text style={{ fontSize: 13, color: tc("muted") }}>
          选中：{picked().getFullYear()} 年 {String(picked().getMonth() + 1)} 月 {String(picked().getDate())} 日
        </Text>
      </Example>

      <Example title="并排两个月" note="范围选择（RangeCalendar）常见布局；宽屏并排、窄屏上下。" layout="column">
        <View style={{ flexDirection: isNarrowFrame() ? "column" : "row", gap: 24 }}>
          <Calendar year={year()} month={month()} picked={picked()} today={today} onPrev={() => move(-1)} onNext={() => move(1)} onPick={(d) => picked.set(new Date(year(), month(), d))} />
          <Calendar
            year={month() === 11 ? year() + 1 : year()}
            month={month() === 11 ? 0 : month() + 1}
            picked={picked()}
            today={today}
            onPrev={() => move(-1)}
            onNext={() => move(1)}
            onPick={(d) => picked.set(new Date(year(), month() + 1, d))}
          />
        </View>
      </Example>
    </Page>
  )
}

function Calendar(props: {
  year: number
  month: number
  picked: Date
  today: Date
  onPrev: () => void
  onNext: () => void
  onPick: (day: number) => void
}) {
  return (
    <View style={{ width: 264, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2, paddingBottom: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
          {props.year} 年 {MONTHS[props.month]}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <NavBtn icon="chevron-left" onPress={props.onPrev} />
          <NavBtn icon="chevron-right" onPress={props.onNext} />
        </View>
      </View>
      <View style={{ flexDirection: "row" }}>
        <Each of={WEEKDAYS}>
          {(w) => (
            <View style={{ flex: 1, alignItems: "center", paddingBottom: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: "500", color: tc("muted") }}>{w()}</Text>
            </View>
          )}
        </Each>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Each of={daysOfMonth(props.year, props.month)} key="index">
          {(d, i) => (
            <View style={{ width: `${100 / 7}%` as `${number}%`, aspectRatio: 1, padding: 2 }}>
              <If when={d() !== null} else={<View style={{ flex: 1 }} />}>
                <DayCell
                  day={d() ?? 0}
                  selected={sameDay(props.picked, props.year, props.month, d() ?? 0)}
                  today={sameDay(props.today, props.year, props.month, d() ?? 0)}
                  onPress={() => props.onPick(d() ?? 1)}
                />
              </If>
            </View>
          )}
        </Each>
      </View>
    </View>
  )
}

function DayCell(props: { day: number; selected: boolean; today: boolean; onPress: () => void }) {
  const bg = () =>
    props.selected ? tc("accent") : props.today ? tc("accent-soft") : "transparent"
  const fg = () =>
    props.selected
      ? tc("accent-foreground")
      : props.today
        ? tc("accent-soft-foreground")
        : tc("foreground")
  return (
    <View
      onPress={props.onPress}
      role="button"
      accessibilityLabel={`${String(props.day)} 日`}
      accessibilityState={{ selected: props.selected }}
      hoverStyle={{ backgroundColor: props.selected ? tc("accent-hover") : tc("default") }}
      activeStyle={{ transform: [{ scale: 0.95 }] }}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius["3xl"],
        backgroundColor: bg(),
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: "500", color: fg() }}>{String(props.day)}</Text>
    </View>
  )
}

function NavBtn(props: { icon: "chevron-left" | "chevron-right"; onPress: () => void }) {
  return (
    <View
      onPress={props.onPress}
      role="button"
      hoverStyle={{ backgroundColor: tc("default") }}
      style={{
        width: 24,
        height: 24,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius["2xl"],
      }}
    >
      <Icon name={props.icon} size={16} color={tc("accent-soft-foreground")} />
    </View>
  )
}

/* ── RangeCalendar ─────────────────────────────────────────────────────────
 * range-calendar.css 在 calendar 之上加"区间"的连续底色：区间端点是 accent，
 * 中间是 accent-soft，两端只在一侧收圆角。
 */
export function RangeCalendarPage() {
  const start = signal(new Date(2026, 9, 12))
  const end = signal(new Date(2026, 9, 18))
  const month = signal(9)
  const year = signal(2026)
  const inRange = (d: number) => {
    const t = new Date(year(), month(), d).getTime()
    return t >= start().getTime() && t <= end().getTime()
  }
  const isStart = (d: number) => sameDay(start(), year(), month(), d)
  const isEnd = (d: number) => sameDay(end(), year(), month(), d)
  return (
    <Page title="RangeCalendar" description="日期区间：两端是强调色，中间连成一条浅色带。">
      <Example title="十月中旬" note="点一个已选中的端点表示重新开始选（HeroUI 的行为）。">
        <View style={{ width: 264, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8 }}>
            <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
              {String(year())} 年 {MONTHS[month()]}
            </Text>
            <View style={{ flexDirection: "row", gap: 4 }}>
              <NavBtn icon="chevron-left" onPress={() => month.update((m) => (m === 0 ? 11 : m - 1))} />
              <NavBtn icon="chevron-right" onPress={() => month.update((m) => (m === 11 ? 0 : m + 1))} />
            </View>
          </View>
          <View style={{ flexDirection: "row" }}>
            <Each of={WEEKDAYS}>
              {(w) => (
                <View style={{ flex: 1, alignItems: "center", paddingBottom: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: "500", color: tc("muted") }}>{w()}</Text>
                </View>
              )}
            </Each>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <Each of={daysOfMonth(year(), month())} key="index">
              {(d, i) => (
                <View style={{ width: `${100 / 7}%` as `${number}%`, aspectRatio: 1, paddingVertical: 2 }}>
                  <If when={d() !== null} else={<View style={{ flex: 1 }} />}>
                    <View
                      onPress={() => {
                        const day = d() ?? 1
                        if (inRange(day) && !isStart(day)) {
                          end.set(new Date(year(), month(), day))
                        } else {
                          start.set(new Date(year(), month(), day))
                          end.set(new Date(year(), month(), day))
                        }
                      }}
                      role="button"
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: inRange(d() ?? 0) ? tc("accent-soft") : "transparent",
                        borderTopLeftRadius: isStart(d() ?? 0) ? radius["3xl"] : 0,
                        borderBottomLeftRadius: isStart(d() ?? 0) ? radius["3xl"] : 0,
                        borderTopRightRadius: isEnd(d() ?? 0) ? radius["3xl"] : 0,
                        borderBottomRightRadius: isEnd(d() ?? 0) ? radius["3xl"] : 0,
                      }}
                    >
                      <View
                        style={{
                          width: 30,
                          height: 30,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: isStart(d() ?? 0) || isEnd(d() ?? 0) ? radius["3xl"] : 0,
                          backgroundColor:
                            (inRange(d() ?? 0) && (isStart(d() ?? 0) || isEnd(d() ?? 0)))
                              ? tc("accent")
                              : "transparent",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "500",
                            color:
                              isStart(d() ?? 0) || isEnd(d() ?? 0)
                                ? tc("accent-foreground")
                                : tc("foreground"),
                          }}
                        >
                          {String(d() ?? "")}
                        </Text>
                      </View>
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </View>
      </Example>
    </Page>
  )
}

/* ── DateField / TimeField ─────────────────────────────────────────────────
 * date-field.css / time-field.css：`flex flex-col gap-1` + Label/描述，内部是
 * 一排分段输入（年 / 月 / 日），聚焦段有 focus ring。
 *
 * 差异（COMPAT C-D2）：这里用三个窄输入框表示"分段"，不做逐段跳焦与掩码。
 */
export function DateFieldPage() {
  const y = signal("2026")
  const m = signal("10")
  const d = signal("24")
  return (
    <Page title="DateField" description="分段式日期输入：年 / 月 / 日各一格，右侧一个日历按钮。">
      <Example title="基础" note="分段之间是 4pt 间距，整体与 Input 同一套字段外观。" layout="column">
        <View style={{ width: "100%", maxWidth: 280, gap: 4 }}>
          <Label>开始日期</Label>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: radius.field,
              borderWidth: 1,
              borderColor: tc("border"),
              backgroundColor: tc("field"),
              boxShadow: shadow().surface,
            }}
          >
            <SegmentInput value={y()} onChange={(t) => y.set(t)} width={52} placeholder="年" />
            <Text style={{ fontSize: 13, color: tc("muted") }}>年</Text>
            <SegmentInput value={m()} onChange={(t) => m.set(t)} width={36} placeholder="月" />
            <Text style={{ fontSize: 13, color: tc("muted") }}>月</Text>
            <SegmentInput value={d()} onChange={(t) => d.set(t)} width={36} placeholder="日" />
            <Text style={{ fontSize: 13, color: tc("muted") }}>日</Text>
            <View style={{ flex: 1 }} />
            <Icon name="calendar" size={14} color={tc("muted")} />
          </View>
        </View>
      </Example>
    </Page>
  )
}

function SegmentInput(props: { value: string; onChange: (t: string) => void; width: number; placeholder: string }) {
  return (
    <View style={{ width: props.width }}>
      <InputField
        value={props.value}
        onChange={props.onChange}
        placeholder={props.placeholder}
        variant="secondary"
        style={{ minHeight: 28, borderWidth: 0, boxShadow: undefined, paddingHorizontal: 0 }}
      />
    </View>
  )
}

export function TimeFieldPage() {
  const h = signal("09")
  const min = signal("30")
  return (
    <Page title="TimeField" description="时间段输入：时 / 分两格，右侧可带一个时钟按钮。">
      <Example title="基础" note="与 DateField 同一套分段外观。" layout="column">
        <View style={{ width: "100%", maxWidth: 220, gap: 4 }}>
          <Label>提醒时间</Label>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: radius.field,
              borderWidth: 1,
              borderColor: tc("border"),
              backgroundColor: tc("field"),
              boxShadow: shadow().surface,
            }}
          >
            <SegmentInput value={h()} onChange={(t) => h.set(t)} width={36} placeholder="hh" />
            <Text style={{ fontSize: 13, color: tc("muted") }}>:</Text>
            <SegmentInput value={min()} onChange={(t) => min.set(t)} width={36} placeholder="mm" />
            <View style={{ flex: 1 }} />
            <Icon name="clock" size={14} color={tc("muted")} />
          </View>
          <Text style={{ fontSize: 12, color: tc("muted") }}>
            每天 {h()}:{min()} 汇总一次
          </Text>
        </View>
      </Example>
    </Page>
  )
}

/* ── DatePicker / DateRangePicker ──────────────────────────────────────────
 * date-picker.css：触发器（`rounded-field` 的输入框）+ 点击后展开的日历浮层
 * （`bg-overlay` + `shadow-overlay`，圆角 radius-3xl）。
 */
export function DatePickerPage() {
  const open = signal(false)
  const year = signal(2026)
  const month = signal(9)
  const picked = signal(new Date(2026, 9, 24))
  return (
    <Page title="DatePicker" description="日期选择器：看起来像输入框，点开是日历浮层。">
      <Example title="基础" note="触发器沿用 Input 的字段样式，右侧日历图标提示可展开。" layout="column">
        <View style={{ width: "100%", maxWidth: 280, gap: 6 }}>
          <Label>截止日期</Label>
          <SelectTrigger
            value={`${String(picked().getFullYear())} 年 ${String(picked().getMonth() + 1)} 月 ${String(picked().getDate())} 日`}
            open={open()}
            onPress={() => open.update((v) => !v)}
          />
          <If when={open()}>
            <View
              style={{
                padding: 14,
                borderRadius: radius["3xl"],
                backgroundColor: tc("overlay"),
                boxShadow: shadow().overlay,
                alignSelf: "flex-start",
              }}
            >
              <Calendar
                year={year()}
                month={month()}
                picked={picked()}
                today={new Date()}
                onPrev={() => month.update((m) => (m === 0 ? 11 : m - 1))}
                onNext={() => month.update((m) => (m === 11 ? 0 : m + 1))}
                onPick={(d) => {
                  picked.set(new Date(year(), month(), d))
                  open.set(false)
                }}
              />
            </View>
          </If>
        </View>
      </Example>
    </Page>
  )
}

export function DateRangePickerPage() {
  return (
    <Page title="DateRangePicker" description="区间选择器：两个触发器（起 / 止）+ 一个双月日历浮层。">
      <Example title="基础" note="HeroUI 的组合是 DateRangePicker > DateInputGroup > DateField ×2。">
        <View style={{ flexDirection: isNarrowFrame() ? "column" : "row", alignItems: "center", gap: 8, width: "100%", maxWidth: 440 }}>
          <View style={{ flex: 1, width: "100%" }}>
            <TextField label="开始" defaultValue="2026-10-12" />
          </View>
          <Text style={{ fontSize: 13, color: tc("muted"), marginTop: 18 }}>至</Text>
          <View style={{ flex: 1, width: "100%" }}>
            <TextField label="结束" defaultValue="2026-10-18" />
          </View>
        </View>
      </Example>
      <Example title="快捷区间" note="文档里常见的「最近 7 天 / 30 天」预设。" layout="column">
        <Row>
          <Button variant="outline" size="sm">最近 7 天</Button>
          <Button variant="outline" size="sm">最近 30 天</Button>
          <Button variant="outline" size="sm">本月</Button>
        </Row>
      </Example>
    </Page>
  )
}

// 组件页：Tabs / Accordion / Disclosure / DisclosureGroup / Breadcrumbs /
// Pagination。
//
// 依据 tabs.css、accordion.css、disclosure.css、disclosure-group.css、
// breadcrumbs.css、pagination.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page } from "./Page"
import { Tab, Tabs } from "nsh/base"
import { Icon } from "../components/Icon"
import { Button } from "../components/Button"
import { radius } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/* ── Tabs ──────────────────────────────────────────────────────────────────
 * tabs.css：
 *   .tabs__list-container  bg-default，圆角 radius*2.5
 *   .tabs__list            inline-flex p-1（竖排时 flex-col gap-1，tab 最小 80pt 宽）
 *   .tabs__tab             h-8 rounded-3xl px-4 text-sm font-medium text-muted；
 *                          选中时 text-segment-foreground，相邻分隔线隐藏
 *   .tabs__separator       1px × 50% 的 muted/25 竖线
 *   .tabs__panel           w-full p-2；横向时 mt-4，竖向时 ms-4
 */
export function TabsPage() {
  const value = signal("overview")
  const vertical = signal("general")
  return (
    <Page title="Tabs" description="把内容分区：横向一排页签，选中项换成 segment 底色与前景色。">
      <Example title="横向" note="列表容器是 default 底 + radius*2.5 圆角，页签之间有一条细分隔线。">
        <View style={{ width: "100%", maxWidth: 560, gap: 8 }}>
          <View
            style={{
              alignSelf: "flex-start",
              borderRadius: radius["4xl"],
              backgroundColor: tc("default"),
              padding: 4,
            }}
          >
            <Tabs>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Each of={[
                  { key: "overview", label: "概览" },
                  { key: "tasks", label: "任务" },
                  { key: "logs", label: "日志" },
                ] as const}>
                  {(t, i) => (
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      <If when={i() > 0}>
                        <View
                          style={{
                            width: 1,
                            height: 16,
                            backgroundColor: tc("separator"),
                            opacity: value() === t().key ? 0 : 1,
                          }}
                        />
                      </If>
                      <Tab
                        selected={value() === t().key}
                        onPress={() => value.set(t().key)}
                        style={{
                          height: 32,
                          paddingHorizontal: 16,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: radius["3xl"],
                          backgroundColor: value() === t().key ? tc("segment") : "transparent",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "500",
                            color: value() === t().key ? tc("segment-foreground") : tc("muted"),
                          }}
                        >
                          {t().label}
                        </Text>
                      </Tab>
                    </View>
                  )}
                </Each>
              </View>
            </Tabs>
          </View>
          <View style={{ padding: 8 }}>
            <Text style={{ fontSize: 14, lineHeight: 22, color: tc("foreground") }}>
              {value() === "overview"
                ? "概览：今天执行了 11 条序列，3 件等你批准。"
                : value() === "tasks"
                  ? "任务：4 个在跑，2 个等待输入。"
                  : "日志：最近 50 条事件，全部可审计。"}
            </Text>
          </View>
        </View>
      </Example>

      <Example title="竖排" note="`data-orientation=vertical`：列表竖着排，每项至少 80pt 宽，面板右侧加 16pt 间距。">
        <View
          style={{
            flexDirection: isNarrowFrame() ? "column" : "row",
            gap: 16,
            width: "100%",
            maxWidth: 620,
          }}
        >
          <View
            style={{
              alignSelf: "flex-start",
              borderRadius: radius["4xl"],
              backgroundColor: tc("default"),
              padding: 4,
              gap: 4,
            }}
          >
            <Each of={["general", "appearance", "advanced"] as const}>
              {(k) => (
                <View
                  onPress={() => vertical.set(k())}
                  role="tab"
                  accessibilityState={{ selected: vertical() === k() }}
                  style={{
                    minWidth: 80,
                    height: 32,
                    paddingHorizontal: 16,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: radius["3xl"],
                    backgroundColor: vertical() === k() ? tc("segment") : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "500",
                      color: vertical() === k() ? tc("segment-foreground") : tc("muted"),
                    }}
                  >
                    {k() === "general" ? "通用" : k() === "appearance" ? "外观" : "高级"}
                  </Text>
                </View>
              )}
            </Each>
          </View>
          <View style={{ flex: 1, padding: 8 }}>
            <Text style={{ fontSize: 14, lineHeight: 22, color: tc("muted") }}>
              {vertical() === "general"
                ? "通用设置：语言、启动时打开的页面。"
                : vertical() === "appearance"
                  ? "外观：跟随系统 / 浅色 / 深色。"
                  : "高级：并行任务数、日志级别。"}
            </Text>
          </View>
        </View>
      </Example>
    </Page>
  )
}

/* ── Accordion ─────────────────────────────────────────────────────────────
 * accordion.css：
 *   .accordion__item::after  底部 1px separator 线（最后一项没有）
 *   .accordion__trigger      flex-1 items-center justify-between px-4 py-4
 *                            text-sm font-medium；展开时背景不变
 *   .accordion__indicator    ms-auto size-4 text-muted，展开时 -rotate-180
 *   .accordion__body-inner   px-4 pt-0 pb-4 text-muted
 */
export function AccordionPage() {
  const open = signal<Record<string, boolean>>({ one: true })
  const many = signal<Record<string, boolean>>({ a: true, b: true })
  const toggle = (set: typeof open, key: string) =>
    set.update((s) => ({ ...s, [key]: !s[key] }))

  return (
    <Page
      title="Accordion"
      description="可折叠的内容面板：允许单开或同时展开多项，标题行带一个会翻转的箭头。"
    >
      <Example title="单项展开" note="点开一项时其它项收起（HeroUI 的默认行为：allowsMultipleExpanded=false）。" layout="column">
        <View style={{ width: "100%", maxWidth: 560 }}>
          <Each of={[
            { key: "one", title: "bot 能访问哪些东西？", body: "只有你在设置里逐个打开的应用与目录。默认全关。" },
            { key: "two", title: "它会自己花钱吗？", body: "不会。涉及付费的动作会停下来等你批准，并按风险分级要求二次确认。" },
            { key: "three", title: "怎么停掉它？", body: "随时在会话里点停止；也可以直接杀掉本机的 pally 进程。" },
          ] as const}>
            {(item, i) => (
              <View style={{ position: "relative" }}>
                <View
                  onPress={() => {
                    const k = item().key
                    const next: Record<string, boolean> = {}
                    for (const it of ["one", "two", "three"]) next[it] = it === k ? !open()[it] : false
                    open.set(next)
                  }}
                  role="button"
                  accessibilityState={{ expanded: !!open()[item().key] }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
                    {item().title}
                  </Text>
                  <View
                    style={{
                      transform: [{ rotate: open()[item().key] ? "180deg" : "0deg" }],
                      transitionProperty: "transform",
                      transitionDuration: 250,
                    }}
                  >
                    <Icon name="chevron-down" size={16} color={tc("muted")} />
                  </View>
                </View>
                <If when={!!open()[item().key]}>
                  <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                    <Text style={{ fontSize: 14, lineHeight: 22, color: tc("muted") }}>
                      {item().body}
                    </Text>
                  </View>
                </If>
                <If when={i() < 2}>
                  <View style={{ height: 1, backgroundColor: tc("separator") }} />
                </If>
              </View>
            )}
          </Each>
        </View>
      </Example>

      <Example title="同时展开" note="allowsMultipleExpanded：每项各自独立开合。" layout="column">
        <View style={{ width: "100%", maxWidth: 560 }}>
          <Each of={[
            { key: "a", title: "权限范围", body: "按应用授予，按屏回收（ADR-0003）。" },
            { key: "b", title: "审计日志", body: "每个决定都留痕：谁、什么时候、因为什么。" },
          ] as const}>
            {(item) => (
              <View>
                <View
                  onPress={() => toggle(many, item().key)}
                  role="button"
                  accessibilityState={{ expanded: !!many()[item().key] }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 16,
                    paddingVertical: 16,
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
                    {item().title}
                  </Text>
                  <View
                    style={{
                      transform: [{ rotate: many()[item().key] ? "180deg" : "0deg" }],
                    }}
                  >
                    <Icon name="chevron-down" size={16} color={tc("muted")} />
                  </View>
                </View>
                <If when={!!many()[item().key]}>
                  <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
                    <Text style={{ fontSize: 14, lineHeight: 22, color: tc("muted") }}>
                      {item().body}
                    </Text>
                  </View>
                </If>
                <View style={{ height: 1, backgroundColor: tc("separator") }} />
              </View>
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

/* ── Disclosure / DisclosureGroup ──────────────────────────────────────────
 * disclosure.css：与 accordion 同一套触发器/指示器，但更"通用"（自己的
 * 触发器内容由调用方给）。disclosure-group.css 只是 `w-full` 的容器。
 */
export function DisclosurePage() {
  const open = signal(false)
  return (
    <Page title="Disclosure" description="单个可展开区：触发器完全由你给，指示器与展开动画沿用 accordion 那套。">
      <Example title="自定义触发器" note="HeroUI 允许把任意内容当触发器（这里放了一整行明细）。" layout="column">
        <View style={{ width: "100%", maxWidth: 560 }}>
          <View
            onPress={() => open.update((v) => !v)}
            role="button"
            accessibilityState={{ expanded: open() }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 16,
              borderRadius: radius["3xl"],
              backgroundColor: tc("surface"),
            }}
          >
            <Icon name="shield" size={18} color={tc("accent")} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
                这次任务用到了哪些权限
              </Text>
              <Text style={{ fontSize: 12, color: tc("muted") }}>
                3 项授予，1 项拒绝
              </Text>
            </View>
            <View style={{ transform: [{ rotate: open() ? "180deg" : "0deg" }] }}>
              <Icon name="chevron-down" size={16} color={tc("muted")} />
            </View>
          </View>
          <If when={open()}>
            <View style={{ padding: 16, gap: 8 }}>
              <Each of={[
                { ok: true, label: "读取 ~/Documents/客户清单.csv" },
                { ok: true, label: "打开浏览器访问 newsletter.example.com" },
                { ok: true, label: "写入草稿到邮件应用" },
                { ok: false, label: "访问系统钥匙串（被策略拒绝）" },
              ] as const}>
                {(p) => (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon
                      name={p().ok ? "check-circle" : "x-circle"}
                      size={14}
                      color={p().ok ? tc("success") : tc("danger")}
                    />
                    <Text style={{ fontSize: 13, color: tc("muted") }}>{p().label}</Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </View>
      </Example>
    </Page>
  )
}

export function DisclosureGroupPage() {
  return (
    <Page title="DisclosureGroup" description="把多个 Disclosure 收进一组，可协调它们的展开状态。">
      <Example title="多项并排" note="组本身只是容器（`w-full` + layout containment）；展开状态由组统一管理。">
        <View style={{ width: "100%", maxWidth: 560, gap: 8 }}>
          <Each of={[
            { icon: "lock" as const, title: "密钥管理", body: "密钥只进 macOS 钥匙串，界面上永不回显明文。" },
            { icon: "bell" as const, title: "通知", body: "只在需要你决定时推送，其余情况不打扰。" },
          ] as const}>
            {(row) => (
              <View
                style={{
                  padding: 16,
                  borderRadius: radius["3xl"],
                  backgroundColor: tc("surface"),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <Icon name={row().icon} size={16} color={tc("muted")} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "500", color: tc("foreground") }}>
                    {row().title}
                  </Text>
                  <Text style={{ fontSize: 12, color: tc("muted") }}>{row().body}</Text>
                </View>
                <Icon name="chevron-right" size={16} color={tc("muted")} />
              </View>
            )}
          </Each>
        </View>
      </Example>
    </Page>
  )
}

/* ── Breadcrumbs ───────────────────────────────────────────────────────────
 * breadcrumbs.css：`flex items-center gap-1.5`；link 是 `text-sm
 * text-muted`，当前项 `text-link`；分隔符 12pt。
 */
export function BreadcrumbsPage() {
  return (
    <Page title="Breadcrumbs" description="位置层级：每级一个可点链接，最后一级是当前页（不可点、用 link 色）。">
      <Example title="三层" note="分隔符用 chevron-right，尺寸 12pt、muted 色。">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <BreadcrumbItem label="设置" />
          <Icon name="chevron-right" size={12} color={tc("muted")} />
          <BreadcrumbItem label="连接" />
          <Icon name="chevron-right" size={12} color={tc("muted")} />
          <BreadcrumbItem label="本机 pally" current />
        </View>
      </Example>

      <Example title="带图标的首项" note="首页项常用一个房子图标做前缀。">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="home" size={13} color={tc("muted")} />
          <BreadcrumbItem label="bot" />
          <Icon name="chevron-right" size={12} color={tc("muted")} />
          <BreadcrumbItem label="调研助理" current />
        </View>
      </Example>
    </Page>
  )
}

function BreadcrumbItem(props: { label: string; current?: boolean }) {
  return (
    <View onPress={props.current ? undefined : () => {}} role={props.current ? undefined : "link"}>
      <Text
        style={{
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "500",
          color: props.current ? tc("link") : tc("muted"),
          textDecorationLine: props.current ? "none" : "underline",
          textDecorationColor: "transparent",
        }}
      >
        {props.label}
      </Text>
    </View>
  )
}

/* ── Pagination ────────────────────────────────────────────────────────────
 * pagination.css：`.pagination` 是 `flex flex-col sm:flex-row` 的容器；
 * `.pagination__link` 是 36pt 方块（`size-9 rounded-3xl`），当前页用
 * default 底，其余透明。
 */
export function PaginationPage() {
  const page = signal(2)
  const total = 8
  return (
    <Page title="Pagination" description="分页：一页一个 36pt 方块，当前页有底色；旁边接上/下一页。">
      <Example title="基础" note="宽屏时摘要与页码同一行，窄屏时上下两行。" layout="column">
        <View
          style={{
            flexDirection: isNarrowFrame() ? "column" : "row",
            alignItems: isNarrowFrame() ? "flex-start" : "center",
            justifyContent: "space-between",
            gap: 12,
            width: "100%",
            maxWidth: 560,
          }}
        >
          <Text style={{ fontSize: 14, color: tc("muted") }}>
            第 {String(page())} 页，共 {String(total)} 页
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <PagerBtn
              icon="chevron-left"
              disabled={page() === 1}
              onPress={() => page.update((p) => Math.max(1, p - 1))}
            />
            <Each of={Array.from({ length: 5 }, (_, i) => i + 1)} key="index">
              {(n) => (
                <View
                  onPress={() => page.set(n())}
                  role="button"
                  accessibilityState={{ selected: page() === n() }}
                  style={{
                    width: 36,
                    height: 36,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: radius["3xl"],
                    backgroundColor: page() === n() ? tc("default") : "transparent",
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "500",
                      color: page() === n() ? tc("foreground") : tc("muted"),
                    }}
                  >
                    {String(n())}
                  </Text>
                </View>
              )}
            </Each>
            <Text style={{ fontSize: 14, color: tc("muted") }}>…</Text>
            <View
              onPress={() => page.set(total)}
              role="button"
              style={{
                width: 36,
                height: 36,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius["3xl"],
                backgroundColor: page() === total ? tc("default") : "transparent",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "500", color: tc("muted") }}>
                {String(total)}
              </Text>
            </View>
            <PagerBtn
              icon="chevron-right"
              disabled={page() === total}
              onPress={() => page.update((p) => Math.min(total, p + 1))}
            />
          </View>
        </View>
      </Example>

      <Example title="带摘要与按钮" note="HeroUI 的 pagination 也常配一行「每页 N 条」的说明。">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Button variant="outline" size="sm">上一页</Button>
          <Text style={{ fontSize: 13, color: tc("muted") }}>2 / 8</Text>
          <Button variant="outline" size="sm">下一页</Button>
        </View>
      </Example>
    </Page>
  )
}

function PagerBtn(props: { icon: "chevron-left" | "chevron-right"; disabled?: boolean; onPress: () => void }) {
  return (
    <View
      onPress={props.disabled ? undefined : props.onPress}
      role="button"
      disabled={props.disabled}
      style={{
        width: 36,
        height: 36,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius["3xl"],
        opacity: props.disabled ? 0.35 : 1,
      }}
    >
      <Icon name={props.icon} size={16} color={tc("muted")} />
    </View>
  )
}

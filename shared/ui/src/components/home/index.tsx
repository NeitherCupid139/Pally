// Home —— 主页：widget 看板 + 编辑模式（自 Home.tsx 拆出；各部件在 home/ 子目录）。

import {
  Text,
  View,
  computed,
  effect,
  openUrl,
  signal,
  windowSize,
  type JSX,
} from "nsh"
import { StyledButton } from "../../../../components/src/kit/kit"
import { ScrollShadow } from "../../../../components/src/kit/kit-controls"
import { CloseButton } from "../../../../components/src/kit/kit-buttons"
import { Modal } from "../../../../components/src/kit/kit-overlays"
import { Icons } from "../../../../components/src/Icons"
import type { AppId } from "../../data"
import { useIsDesktop } from "../../lib"
import { getItem, setItem } from "../../store"
import { glass } from "../../theme"
import Avatar, { AppTile } from "../Avatar"
import { CLI_BOT, type Task } from "../Tasks"
import { liveMails, liveMailUnreadCount } from "../../bridge"
import { Tile } from "./common"
import {
  CalendarTile,
  HealthTile,
  MailTile,
  MusicTile,
  NotesTile,
  PhotosTile,
  RemindersTile,
  WeatherTile,
} from "./tiles"
import { DEFAULT_LAYOUT, LAYOUT_KEY, parseLayout, WIDGETS, type Slot, type WidgetId } from "./widgets"
import { Frame } from "./edit"
import { BoardWidget } from "./board"
import { TodaySummary, WeatherInline, greet } from "./summary"

export default function Home(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。
   *  `tasks` 由 App 的 computed 算好（deriveTasks 全仓只跑一次，C-47）。 */
  tasks: () => Task[]
  userName: () => string
  connections: () => Record<AppId, boolean>
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  onConnect: (app: AppId) => void
  onOpen: (botId: string) => void
  onNew: () => void
  /** 打开右侧时间线面板（App 持有开关）。 */
  onTimeline: () => void
  /** 时间线是否开着——开着时右上角那枚入口钮自行隐藏（人工指示）。 */
  timelineOpen: () => boolean
  /** 打开「任务」页（本机任务 / 建议 / 联邦面板都在那一页）。
   *  两端都没有原生入口，只能由 Home 给；不给 = 不显示该钮。 */
  onTasks?: () => void
  /** 打开设置。移动端侧栏不可见、导航栏也没有入口——不给就等于设置页不可达。 */
  onSettings?: () => void
  /** 新建 bot（对话框）。移动端同样无侧栏入口；会话的基本前提。 */
  onNewBot?: () => void
}) {
  // 布局先以默认值渲染，存量（`nsh` 0.3 `Storage`，异步）读到即替换。
  const layout = signal<Slot[]>(DEFAULT_LAYOUT)
  getItem(LAYOUT_KEY)
    .then((raw) => {
      if (raw !== null) layout.set(parseLayout(raw))
    })
    .catch(() => {})
  const editing = signal(false)
  /** 「添加组件」弹窗开关（编辑态那枚「+」打开）。 */
  const pickerOpen = signal(false)
  const desktop = useIsDesktop()
  effect(() => {
    const snapshot = JSON.stringify(layout())
    void setItem(LAYOUT_KEY, snapshot).catch(() => {
      /* storage unavailable: layout lasts for this session */
    })
  })

  const now = new Date()
  // NSH：props 不能解构（解构即快照），派生值都写成 accessor（COMPAT C-28）。
  // 真实 CLI 任务与演示任务同表：本机任务排前面（它们是真的）。
  // computed：tasks（App 层已算好）不变就不重算；一次遍历分出三桶
  // （原来是 needs/working/done 各自 filter 全表 = 每读一遍扫三遍）。
  const tasks = () => props.tasks()
  const buckets = computed(() => {
    const needs: Task[] = []
    const working: Task[] = []
    const done: Task[] = []
    for (const t of tasks()) {
      if (t.kind === "needs") needs.push(t)
      else if (t.kind === "working") working.push(t)
      else done.push(t)
    }
    done.reverse()
    return { needs, working, done }
  })
  const needs = () => buckets().needs
  const working = () => buckets().working
  const done = () => buckets().done
  const date = now.toLocaleDateString("zh-CN", {
    weekday: "long",
    month: "long",
    day: "numeric",
  })

  const render = (id: WidgetId): JSX.Element => {
    switch (id) {
      case "board":
        return (
          <BoardWidget
            needs={needs()}
            working={working()}
            done={done()}
            onOpen={props.onOpen}
            desktop={desktop}
          />
        )
      case "calendar": {
        const conn = props.connections()
        const provider: AppId = conn.calendar
          ? "calendar"
          : conn.gcal
            ? "gcal"
            : conn["outlook-calendar"]
              ? "outlook-calendar"
              : "calendar"
        const title =
          provider === "gcal"
            ? "Google 日历"
            : provider === "outlook-calendar"
              ? "Outlook 日历"
              : "Apple 日历"
        const url =
          provider === "gcal"
            ? "https://calendar.google.com"
            : provider === "outlook-calendar"
              ? "https://outlook.live.com/calendar/"
              : "ical://"
        return (
          <CalendarTile
            app={provider}
            title={title}
            on={() => props.connections().calendar || props.connections().gcal || props.connections()["outlook-calendar"]}
            onConnect={props.onConnect}
            onPress={() => void openUrl(url)}
          />
        )
      }
      case "reminders":
        return (
          <RemindersTile
            on={() => props.connections().reminders}
            onConnect={props.onConnect}
            onPress={() => void openUrl("x-apple-reminderkit://")}
          />
        )
      case "weather":
        return (
          <WeatherTile
            on={() => props.connections().weather}
            onConnect={props.onConnect}
            onPress={props.onTimeline}
          />
        )
      case "mail":
        return (
          <MailTile
            on={() => props.connections().mail}
            onConnect={props.onConnect}
            onPress={() => void openUrl("message://")}
          />
        )
      case "health":
        return (
          <HealthTile
            on={() => props.connections().health}
            onConnect={props.onConnect}
            onPress={() => props.onOpen("b-health")}
          />
        )
      case "music":
        return (
          <MusicTile
            on={() => props.connections().music}
            onConnect={props.onConnect}
            onPress={() => void openUrl("music://")}
          />
        )
      case "notes":
        return (
          <NotesTile
            on={() => props.connections().notes}
            onConnect={props.onConnect}
            onPress={() => void openUrl("notes://")}
          />
        )
      case "photos":
        return (
          <PhotosTile
            on={() => props.connections().photos}
            onConnect={props.onConnect}
            onPress={() => void openUrl("photos-redirect://")}
          />
        )
    }
  }

  const move = (from: number, to: number) =>
    layout.update((l) => {
      if (to < 0 || to >= l.length || from === to) return l
      const next = [...l]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
  // accessor：布局变化（增删组件）后可加清单要实时跟随（C-28）。
  const hidden = () =>
    (Object.keys(WIDGETS) as WidgetId[]).filter((id) => !layout().some((s) => s.id === id))
  /** 从弹窗添加一个组件：追加到布局末尾，取默认尺寸（弹窗不关，可连着加）。 */
  const addWidget = (id: WidgetId) =>
    layout.update((l) => [
      ...l,
      { id, size: DEFAULT_LAYOUT.find((d) => d.id === id)?.size ?? "s" },
    ])

  return (
    <If when={props.visible()}>
    {/* 顶部常驻行（2026-10-28 人工指示：「打开时间线」应该在整屏右上角，跟对话页
        那个「查看电脑」的位置一样）。与 `Chat.tsx` 同构：整页是「[常驻条][滚动
        内容]」的纵列——56pt 的条不随内容滚动、按钮推在最右、贴住内容区右缘。
        原先这枚钮放在滚动内容里那层 1180 居中列的右上角：窗口一宽就离开屏幕
        右缘（只到居中列的边），内容一滚还跟着走。 */}
    <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        <View
          style={{
            height: 56,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            paddingHorizontal: 8,
          }}
        >
          {/* 打开/收起右侧工作面板 */}
          <StyledButton
            label={props.timelineOpen() ? "收起右侧面板" : "打开右侧面板"}
            icon="panel-right"
            iconOnly
            variant={props.timelineOpen() ? 2 : 3}
            size="lg"
            onPress={props.onTimeline}
          />
        </View>
      </View>
    <ScrollShadow
      style={{ minWidth: 0, flex: 1, backgroundColor: "#fff" }}
      contentStyle={{}}
    >
      <View
        style={{
          alignSelf: "center",
          width: "100%",
          maxWidth: 1180,
          paddingHorizontal: desktop ? 28 : 16,
          paddingBottom: desktop ? 32 : 96,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            paddingTop: desktop ? 8 : 4,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
              {date}
            </Text>
            {/* 问候语靠左；「此刻」贴这一行的最右（建议在左、天气在右，人工指示）。
                中间用 flex 撑开；窄屏放不下时整块换到下一行。 */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-end",
                flexWrap: "wrap",
                gap: desktop ? 14 : 8,
              }}
            >
              <Text
                style={{
                  marginTop: 2,
                  fontSize: desktop ? 34 : 30,
                  fontWeight: "600",
                  lineHeight: desktop ? 41 : 37,
                  letterSpacing: -0.68,
                }}
              >
                {editing()
                  ? "自定义主页"
                  : `${greet(now.getHours())}！${props.userName()}`}
              </Text>
              {/* 撑开中间，把「此刻」顶到最右。 */}
              <View style={{ flex: 1, minWidth: 0 }} />
              <If when={!editing()}>
                <View style={{ marginBottom: desktop ? 8 : 6, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  {props.onTasks ? (
                    <View
                      onPress={() => props.onTasks?.()}
                      role="button"
                      accessibilityLabel="打开任务"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: "rgba(0,0,0,0.05)",
                      }}
                    >
                      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.62)" }}>任务</Text>
                    </View>
                  ) : null}
                  {props.onNewBot ? (
                    <View
                      onPress={() => props.onNewBot?.()}
                      role="button"
                      accessibilityLabel="新建 bot"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: "rgba(0,0,0,0.05)",
                      }}
                    >
                      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.62)" }}>新建</Text>
                    </View>
                  ) : null}
                  {props.onSettings ? (
                    <View
                      onPress={() => props.onSettings?.()}
                      role="button"
                      accessibilityLabel="打开设置"
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: "rgba(0,0,0,0.05)",
                      }}
                    >
                      <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.62)" }}>设置</Text>
                    </View>
                  ) : null}
                  <WeatherInline />
                </View>
              </If>
            </View>
          </View>
        </View>

        <If when={!editing()}>
          <TodaySummary
            tasks={tasks}
            needs={() => needs().length}
            working={() => working().length}
            done={() => done().length}
            desktop={desktop}
            onTimeline={props.onTimeline}
            onOpen={props.onOpen}
          />
        </If>

        {layout().length ? (
          <View
            style={{
              marginTop: 20,
              display: "grid",
              // 小部件一行两张（人工指示）：桌面 2 列，移动 1 列；容器 maxWidth 1180 不变。
              // `Frame` 的跨列随之只有 span 2 / span 1 两档（C-45）。
              gridTemplateColumns: desktop ? "repeat(2, 1fr)" : "1fr",
              gridAutoFlow: desktop ? "dense" : "row",
              gap: 12,
            }}
          >
            <Each of={layout()} key={(s) => s.id}>
              {(slot, i) => (
                <Frame
                  slot={slot}
                  editing={() => editing()}
                  index={i}
                  count={() => layout().length}
                  desktop={desktop}
                  onRemove={() =>
                    layout.update((l) => l.filter((x) => x.id !== slot().id))
                  }
                  onResize={(size) =>
                    layout.update((l) =>
                      l.map((x) => (x.id === slot().id ? { ...x, size } : x)),
                    )
                  }
                  onMove={(d) => move(i(), i() + d)}
                >
                  {render(slot().id)}
                </Frame>
              )}
            </Each>
          </View>
        ) : (
          <View
            style={{
              marginTop: 20,
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              borderRadius: 24,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: "rgba(0,0,0,0.15)",
              paddingHorizontal: 24,
              paddingVertical: 48,
            }}
          >
            <Text style={{ fontSize: 15, textAlign: "center", color: "rgba(0,0,0,0.5)" }}>
              主页还是空的，加几个组件开始吧。
            </Text>
            {!editing() && (
              <StyledButton
                label="添加组件"
                icon="plus"
                variant={0}
                size="lg"
                onPress={() => {
                  editing.set(true)
                  pickerOpen.set(true)
                }}
              />
            )}
          </View>
        )}

        {/* 添加组件 / 完成：人工指示「设置按钮应该在这个卡片的最底部」——
            2026-10-28 从页头右上角那块挪到内容最底下，单独一行居中。编辑态在
            「完成」旁加一枚带文案的「添加组件」钮（点开画廊 Modal 选择，可连着加），
            浏览态仍是那枚 glass「自定义主页」。 */}
        <View style={{ marginTop: 28, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 }}>
          {editing() ? (
            <>
              <StyledButton
                label="添加组件"
                icon="plus"
                variant={1}
                size="lg"
                onPress={() => pickerOpen.set(true)}
              />
              <StyledButton label="完成" icon="check" size="lg" onPress={() => editing.set(false)} />
            </>
          ) : (
            <StyledButton
              label="自定义主页"
              icon="sliders-horizontal"
              iconOnly
              variant={1}
              size="lg"
              onPress={() => editing.set(true)}
            />
          )}
        </View>

        {/* 添加组件弹窗（画廊 Modal 挂在根 surface 顶层）：列出未上主页的组件，
            点一下就追加到布局末尾、弹窗不关，可以连着加多个；底部带「恢复默认」。 */}
        <Modal open={() => pickerOpen()} onClose={() => pickerOpen.set(false)} width={520} padding={0}>
          <View
            style={{
              borderRadius: 24,
              backgroundColor: "#fff",
              width: 520,
              maxWidth: windowSize().width - 32,
              overflow: "hidden",
              flexDirection: "column",
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: 20,
                paddingTop: 20,
                paddingBottom: 14,
                borderBottomWidth: 1,
                borderBottomColor: "rgba(0,0,0,0.06)",
              }}
            >
              <View style={{ minWidth: 0, flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>添加组件</Text>
                <Text style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                  点一下加到主页底部，可以连着加；还有 {hidden().length} 个没上主页
                </Text>
              </View>
              <CloseButton label="关闭" onPress={() => pickerOpen.set(false)} />
            </View>
            {/* 列表区给显式高度（`ScrollShadow` 无高度时 `flex: 1`，在自高弹窗里会塔）：
                每行约 72pt，封顶屏高的 0.6。 */}
            <ScrollShadow
              height={Math.min(
                Math.round(windowSize().height * 0.6),
                hidden().length ? hidden().length * 72 + 8 : 120,
              )}
              edge="#fff"
              contentStyle={{ padding: 14 }}
            >
              {hidden().length ? (
                <View style={{ flexDirection: "column", gap: 8 }}>
                  {hidden().map((id) => (
                    <View
                      onPress={() => addWidget(id)}
                      role="button"
                      accessibilityLabel={`添加${WIDGETS[id].name}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        borderRadius: 16,
                        backgroundColor: "#F4F4F1",
                        padding: 12,
                      }}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          flexShrink: 0,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 12,
                          backgroundColor: "#fff",
                        }}
                      >
                        {WIDGETS[id].icon}
                      </View>
                      <View style={{ minWidth: 0, flex: 1 }}>
                        <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "500", letterSpacing: -0.2 }}>
                          {WIDGETS[id].name}
                        </Text>
                        <Text style={{ numberOfLines: 1, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
                          {WIDGETS[id].desc}
                        </Text>
                      </View>
                      {/* 装饰性加号：整行就是热区，这里不再单独挂 onPress（免得加两次）。 */}
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          flexShrink: 0,
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 999,
                          ...glass,
                        }}
                      >
                        <Icons name="plus" size={16} strokeWidth={2.2} color="rgba(0,0,0,0.7)" />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View
                  style={{
                    borderRadius: 20,
                    backgroundColor: "#F4F4F1",
                    paddingHorizontal: 16,
                    paddingVertical: 20,
                  }}
                >
                  <Text style={{ fontSize: 14, textAlign: "center", color: "rgba(0,0,0,0.45)" }}>
                    所有组件都已在主页上。移除一个才能换别的。
                  </Text>
                </View>
              )}
            </ScrollShadow>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingHorizontal: 20,
                paddingVertical: 12,
                borderTopWidth: 1,
                borderTopColor: "rgba(0,0,0,0.06)",
              }}
            >
              <Text style={{ flex: 1, fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>
                箭头调整顺序；拖组件右下角手柄改宽度（仅大屏）
              </Text>
              <StyledButton
                label="恢复默认"
                variant={4}
                size="sm"
                onPress={() => layout.set(DEFAULT_LAYOUT)}
              />
            </View>
          </View>
        </Modal>
      </View>
    </ScrollShadow>
    </View>
    </If>
  )
}

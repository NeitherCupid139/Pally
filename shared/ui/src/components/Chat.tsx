// Chat —— 单个 bot 的会话页：头部 / 消息流 / Composer（输入 + 附件 + 录音条）。
//
// 平台差异（编号见 COMPAT.md）：
// - 输入用 `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给，C-4）。
// - 自动增高有原生行为，无 `scrollHeight` 可读（C-4）。
// - 滚到底用 `ref.scrollToEnd()`，不是 `scrollTo({top: scrollHeight})`。
// - 录音波形 40 根 `pulse` 柱（无逐根相位偏移的自定义 keyframe，C-3）。
// - Composer 的「添加」菜单是画廊 KitPopover + MenuBody（C-8 已解除：点外部 / ESC 收起）。

import { Button, Input } from "nsh/base"
import { Text, View, effect, signal, type YNode } from "nsh"
import type { Bot } from "../data"
import { KitPopover, StyledButton } from "../../../../apps/gallery/src/kit"
import { ScrollShadow } from "../../../../apps/gallery/src/kit-controls"
import { MenuBody } from "../../../../apps/gallery/src/kit-navigation"
import { AlertDialog } from "../../../../apps/gallery/src/kit-overlays"
import { STATUS } from "../theme"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import MessageView, { Typing, type Actions } from "./Messages"

function Composer(props: {
  bot: Bot
  enterToSend: boolean
  onSend: (text: string, attachment?: string) => void
}) {
  const text = signal("")
  const rec = signal(false)
  const secs = signal(0)
  const menu = signal(false)
  /** KitPopover 的锚点（Add 钮的包壳）。 */
  const anchor = signal<YNode | null>(null)
  /** 输入框本体：包壳被点（没点在文字上）时用它把焦点交回输入框。 */
  const inputRef = signal<YNode | null>(null)
  /** 输入框当前是否有焦点。包壳只在没焦点时插手，避免把一个已经放好的
   *  插入点又 `focus()` 回末尾。 */
  const inputFocused = signal(false)
  /** 一次性提示（几秒后自动消失）；语音转写未接入时用它说清楚。 */
  const notice = signal("")

  effect(() => {
    if (!rec()) return
    secs.set(0)
    const t = setInterval(() => secs.update((s) => s + 1), 1000)
    return () => clearInterval(t)
  })

  effect(() => {
    if (!notice()) return
    const t = setTimeout(() => notice.set(""), 5000)
    return () => clearTimeout(t)
  })

  const canSend = () => !!text().trim()
  const send = () => {
    if (!canSend()) return
    props.onSend(text().trim())
    text.set("")
  }
  const stopRec = () => {
    rec.set(false)
    // 语音转写要宿主听写能力（nsh 无录音/ASR API，P0 也没有）。这里**不编造
    // 转写结果**，只说明真实状态——录音时长本身是真的。
    notice.set(`已录制 ${secs()} 秒，但语音转写尚未接入，可以直接打字。`)
  }
  // 「添加附件」已随假数据清理移除（2026-10-27）：NSH Picker 目前只有
  // 图片档且会话附件没有上传后端（conversation.* 未实现，见 COMPAT）。
  const pick = (k: "app" | "schedule") => {
    menu.set(false)
    if (k === "app") text.set("帮我把 Notion 连上，这样你就能 ")
    if (k === "schedule") text.set("每周一早上 9 点，")
  }

  return (
    <View
      style={{
        borderRadius: 28,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.08)",
        backgroundColor: "#fff",
        padding: 8,
        boxShadow:
          "0 1px 2px rgba(0,0,0,.04), 0 12px 32px -14px rgba(0,0,0,.18)",
      }}
    >
      {/* 一次性提示（语音转写未接入等真实状态） */}
      <If when={!!notice()}>
        <View
          style={{
            marginBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 12,
            backgroundColor: "#FEF3C7",
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <Icons name="info" size={13} color="#B45309" />
          <Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: "#8A4B08" }}>
            {notice()}
          </Text>
        </View>
      </If>
      <View
        style={{
          flexDirection: "row",
          alignItems: text().includes("\n") ? "flex-end" : "center",
          gap: 8,
        }}
      >
        <View style={{ position: "relative" }}>
          {/* 人工指示（2026-10-22）：Add 不显示文字，是纯图标圆按钮
              （平台原生按钮没有「图标+文字胶囊」的等价物——
              去掉文字两条路径才同形）。 */}
          <View ref={(node) => anchor.set(node)}>
            <StyledButton
              label="添加"
              icon="plus"
              iconOnly
              variant={3}
              size="lg"
              onPress={() => menu.update((m) => !m)}
            />
          </View>
          <KitPopover
            open={menu}
            anchor={anchor}
            width={224}
            placement="top"
            align="start"
            onClose={() => menu.set(false)}
          >
            <MenuBody
              items={[
                { label: "连接应用", icon: "plug" },
                { label: "定时运行", icon: "calendar" },
              ]}
              picked={() => ""}
              onPick={(label) => pick(label === "连接应用" ? "app" : "schedule")}
            />
          </KitPopover>
        </View>

        {rec() ? (
          <View
            style={{
              height: 40,
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 4,
            }}
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: "#FF3B30",
                animationName: "pulse",
                animationDuration: "1s",
                animationIterationCount: "infinite",
              }}
            />
            <Text
              style={{
                fontSize: 14,
                color: "rgba(0,0,0,0.5)",
                fontVariant: ["tabular-nums"],
              }}
            >
              0:{String(secs()).padStart(2, "0")}
            </Text>
            <View
              style={{
                height: 24,
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 3,
                overflow: "hidden",
              }}
            >
              {Array.from({ length: 40 }).map((_, i) => (
                <View
                  style={{
                    width: 3,
                    height: "100%",
                    flexShrink: 0,
                    borderRadius: 999,
                    backgroundColor: "rgba(0,0,0,0.7)",
                    animationName: "pulse",
                    animationDuration: "0.9s",
                    animationIterationCount: "infinite",
                    animationDelay: `${(i * 97) % 900}ms`,
                  }}
                />
              ))}
            </View>
          </View>
        ) : (
          /* 文字的垂直居中由**这一层包壳**保证，不靠输入框内部的剩余空间
             （人工报告 2026-10-28：区域居中了、文字没有）：输入框只按自己的
             行高定高，40pt 的包壳用 `justifyContent: center` 把它摆在正中，
             文字中线就与左右两枚 40pt 圆钮的中线齐平。此前给输入框同时设
             `minHeight: 40` + `paddingVertical: 8`，盒内会剩下「顶对齐 + 底部
             余量」，而那段余量多大取决于平台的行盒高度（`lineHeight` 只是
             上限）——不可控，所以文字总会偏。包壳仍按 40pt 接点击：点空白
             处等于点输入框（`ref.focus()`），命中区不缩水。 */
          <View
            onPress={() => {
              if (!inputFocused()) inputRef()?.focus()
            }}
            style={{ flex: 1, minWidth: 0, minHeight: 40, justifyContent: "center" }}
          >
            <Input
              ref={(node) => inputRef.set(node)}
              multiline
              value={text()}
              onChange={(t: string) => text.set(t)}
              onFocus={() => inputFocused.set(true)}
              onBlur={() => inputFocused.set(false)}
              placeholder={`给 ${props.bot.name} 发消息`}
              onSubmit={(e: { text: string }) => {
                void e
                send()
              }}
              style={{
                width: "100%",
                fontSize: 15.5,
                lineHeight: 22,
                textAlignVertical: "center",
                placeholderColor: "rgba(0,0,0,0.35)",
              }}
            />
          </View>
        )}

        {/* 发送键三态（Kit 无单按钮换图标语义 → 静态三实例 + If 切换，C-28）。 */}
        <If
          when={rec()}
          else={
            <If
              when={canSend()}
              else={
                <StyledButton
                  label="语音输入"
                  icon="mic"
                  iconOnly
                  size="lg"
                  disabled
                  onPress={() => rec.set(true)}
                />
              }
            >
              <StyledButton label="发送" icon="arrow-up" iconOnly size="lg" onPress={send} />
            </If>
          }
        >
          <StyledButton label="停止录音" icon="square" iconOnly size="lg" onPress={stopRec} />
        </If>
      </View>
    </View>
  )
}

export default function Chat(props: {
  /** 数据一律走访问器：值传进来就冻在挂载那一刻（COMPAT C-28）。 */
  bot: () => Bot
  bots: () => Bot[]
  typing: () => boolean
  desktop: boolean
  enterToSend: () => boolean
  /** 显隐也走访问器；根节点包 `<If>`（不渲染时子树卸载，与原 `return null` 等价——
   *  组件自身的信号活着，子树里的局部状态（草稿 / 搜索词）会重置）。 */
  visible: () => boolean
  actions: Actions
  onBack: () => void
  onHome: () => void
  onSend: (text: string, attachment?: string) => void
  /** 打开右侧时间线面板（App 持有开关）。 */
  onTimeline: () => void
  /** 时间线是否开着——开着时那枚入口钮自行隐藏（人工指示）。 */
  timelineOpen: () => boolean
}) {
  const scroller = signal<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null)
  /** 「查看电脑」当前没有画面可看（P1 运行时），点开给真实说明而不是死按钮。 */
  const computerInfo = signal(false)

  // NSH：props 不能解构（解构即快照），动态值一律经 `props.` 读（COMPAT C-28）。
  const bot = () => props.bot()

  // 新消息或打字状态变化时滚到底（用 `ref.scrollToEnd()`）。
  effect(() => {
    void bot().id
    void bot().messages.length
    void props.typing()
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 30)
    return () => clearTimeout(t)
  })

  const st = () => STATUS[props.typing() ? "working" : bot().status]
  const sub = () => (bot().members ? `${bot().members!.length} 位助理` : null)

  return (
    <If when={props.visible()}>
    <AlertDialog
      open={() => computerInfo()}
      onOpenChange={(open) => computerInfo.set(open)}
      status="default"
      size="sm"
      heading="电脑画面还没接上"
      body="bot 的远程电脑由运行时提供，这条通道属于 P1；现在它干的活会以任务形式出现在「任务」页，进度与等待确认都在那里。"
      cancel="知道了"
    />
    <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        {/* 顶部导航行：左返回 ｜ 居中 bot 信息卡 ｜ 右查看电脑 */}
        <View
          style={{
            height: 56,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 8,
            position: "relative",
          }}
        >
          {/* 左：返回（Outline 效果，variant 3） */}
          <StyledButton
            label="返回"
            icon="chevron-left"
            iconOnly
            variant={3}
            size="lg"
            onPress={props.onBack}
          />

          {/* 中：头像 + 名称 + 状态指示灯，绝对居中，圆角卡片。
              用 nsh/base Button 保证点击有效（pointerEvents 穿透靠 zIndex 让
              左右两侧按钮不被这一层拦截）。 */}
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              alignItems: "center",
              zIndex: -1,
            }}
          >
            <Button
              accessibilityLabel={`${bot().name}，当前状态：${st().label}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: "rgba(0,0,0,0.05)",
                borderRadius: 20,
                paddingVertical: 6,
                paddingHorizontal: 12,
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
              activeStyle={{ backgroundColor: "rgba(0,0,0,0.11)" }}
            >
              <Avatar look={bot()} members={bot().members} size={26} />
              <Text
                numberOfLines={1}
                style={{ fontSize: 15, fontWeight: "600", letterSpacing: -0.15 }}
              >
                {bot().name}
              </Text>
              {/* 仅保留状态指示灯，不显示文字 */}
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 999,
                  backgroundColor: st().color,
                }}
              />
            </Button>
          </View>

          {/* 右：时间线 + 查看电脑（推到最右） */}
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {/* 时间线开着时这枚入口钮收起（人工指示），关闭后才重新出现。Outline 效果（variant 3）。 */}
            <If when={!props.timelineOpen()}>
              <StyledButton
                label="打开时间线"
                icon="calendar-clock"
                iconOnly
                variant={3}
                size="lg"
                onPress={props.onTimeline}
              />
            </If>
            <View style={{ position: "relative" }}>
              <StyledButton
                label="查看电脑"
                icon="monitor"
                iconOnly
                variant={3}
                size="lg"
                onPress={() => computerInfo.set(true)}
              />
              {/* 工作指示灯：Kit 按钮没有 badge 槽位，叠在右上角。 */}
              <If when={props.typing() || bot().status === "working"}>
                <View
                  style={{
                    position: "absolute",
                    right: 2,
                    top: 2,
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    backgroundColor: "#22A355",
                    borderWidth: 2,
                    borderColor: "#fff",
                  }}
                />
              </If>
            </View>
          </View>
        </View>
      </View>

      <ScrollShadow
        scrollerRef={(r) => scroller.set(r as never)}
        style={{ flex: 1 }}
        contentStyle={{
          // 消息流封顶 1200 居中（与底部输入框解耦）：宽屏自动留白、窄屏铺满只留
          // 16pt。不用固定 padding 撑间距——那在不同屏宽下表现不一致（人工指示）。
          maxWidth: 1200,
          width: "100%",
          alignSelf: "center",
          paddingHorizontal: 16,
          paddingBottom: 144,
          paddingTop: 24,
          gap: 16,
        }}
      >
        <Each of={bot().messages} key={(m) => m.id}>
          {(m) => <MessageView m={m} bot={bot()} bots={props.bots()} a={props.actions} />}
        </Each>
        <If when={props.typing()}>
          <Typing bot={bot()} />
        </If>
      </ScrollShadow>

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
        <View style={{ height: 40, backgroundImage: "linear-gradient(to bottom, transparent, #fff)" }} />
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 12, paddingBottom: 12 }}>
          {/* 输入框列宽与消息流解耦：恢复原来的 780pt 上限（人工指示）。 */}
          <View style={{ maxWidth: 780, width: "100%", alignSelf: "center" }}>
            <Composer bot={bot()} enterToSend={props.enterToSend()} onSend={props.onSend} />
          </View>
        </View>
      </View>
    </View>
    </If>
  )
}


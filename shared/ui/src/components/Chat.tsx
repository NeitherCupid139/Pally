// Chat —— 单个 bot 的会话页：头部 / 消息流 / Composer（输入 + 附件 + 录音条）。
//
// 平台差异（编号见 COMPAT.md）：
// - 输入用 `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给，C-4）。
// - 自动增高有原生行为，无 `scrollHeight` 可读（C-4）。
// - 滚到底用 `ref.scrollToEnd()`，不是 `scrollTo({top: scrollHeight})`。
// - 录音波形 40 根 `pulse` 柱（无逐根相位偏移的自定义 keyframe，C-3）。
// - Composer 的「添加」菜单是画廊 KitPopover + MenuBody（C-8 已解除：点外部 / ESC 收起）。

import { Input } from "nsh/base"
import { Scroll, Text, View, effect, signal, type YNode } from "nsh"
import type { Bot } from "../data"
import { cn } from "../lib"
import { KitPopover, StyledButton } from "../../../../apps/components/src/kit"
import { MenuBody } from "../../../../apps/components/src/kit-navigation"
import { STATUS } from "../theme"
import Avatar from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import MessageView, { Typing, type Actions } from "./Messages"
import { GlassButton } from "./ui"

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

  effect(() => {
    if (!rec()) return
    secs.set(0)
    const t = setInterval(() => secs.update((s) => s + 1), 1000)
    return () => clearInterval(t)
  })

  const canSend = () => !!text().trim()
  const send = () => {
    if (!canSend()) return
    props.onSend(text().trim())
    text.set("")
  }
  const stopRec = () => {
    rec.set(false)
    // 语音转写占位：真实转写属宿主能力（P0 无），给一句通用提示。
    const t = "完成后在这里发我一份简要总结。"
    text.update((p) => (p ? `${p} ${t}` : t))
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
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ position: "relative" }}>
          {/* 人工指示（2026-10-22）：Add 不显示文字，是纯图标圆按钮
              （平台原生按钮没有「图标+文字胶囊」的等价物——
              去掉文字两条路径才同形）。 */}
          <View ref={(node) => anchor.set(node)}>
            <GlassButton
              label="添加"
              pressed={menu()}
              onClick={() => menu.update((m) => !m)}
            >
              <Icons name="plus" size={20} color="#141414" strokeWidth={1.75} />
            </GlassButton>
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
          <Input
            multiline
            value={text()}
            onChange={(t: string) => text.set(t)}
            placeholder={`给 ${props.bot.name} 发消息`}
            onSubmit={(e: { text: string }) => {
              void e
              send()
            }}
            style={{
              flex: 1,
              minHeight: 40,
              paddingVertical: 9,
              fontSize: 16,
              placeholderColor: "rgba(0,0,0,0.35)",
            }}
          />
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
}) {
  const scroller = signal<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null)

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
  const sub = () => (bot().members ? `${bot().members!.length} 个 bot` : null)

  return (
    <If when={props.visible()}>
    <View style={{ minWidth: 0, flex: 1, flexDirection: "column", backgroundColor: "#fff" }}>
      <View
        style={{
          zIndex: 10,
          flexShrink: 0,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(0,0,0,0.06)",
          backgroundColor: "rgba(255,255,255,0.85)",
        }}
      >
        <View
          style={{
            height: 56,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 8,
          }}
        >
          <StyledButton
            label="返回"
            icon="chevron-left"
            iconOnly
            variant={1}
            size="lg"
            onPress={props.onBack}
          />
          {/* 主页入口（2026-10-27 人工反馈）：桌面会话页此前只能靠返回键
              回主页，补一颗显式的主页按钮（deskHome 互斥接管 Home/Chat）。 */}
          <If when={props.desktop}>
            <StyledButton
              label="主页"
              icon="house"
              iconOnly
              variant={1}
              size="lg"
              onPress={props.onHome}
            />
          </If>
          <Avatar look={bot()} members={bot().members} size={30} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              numberOfLines={1}
              style={{ fontSize: 16, fontWeight: "600", letterSpacing: -0.16 }}
            >
              {bot().name}
            </Text>
            <View
              style={{
                marginTop: 2,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 999,
                  backgroundColor: st().color,
                }}
              />
              <Text style={{ fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}>
                {sub() ?? st().label}
              </Text>
            </View>
          </View>
          <View style={{ position: "relative" }}>
            <StyledButton
              label="查看电脑"
              icon="monitor"
              variant={1}
              size="lg"
              onPress={props.actions.openComputer}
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

      <Scroll
        ref={(r: unknown) => scroller.set(r as never)}
        style={{ flex: 1 }}
        contentStyle={{
          maxWidth: 780,
          paddingHorizontal: 14,
          paddingBottom: 144,
          paddingTop: 24,
          gap: 10,
        }}
      >
        <Each of={bot().messages}>
          {(m) => (
            <View>
              <MessageView m={m} bot={bot()} bots={props.bots()} a={props.actions} />
            </View>
          )}
        </Each>
        {props.typing() && <Typing />}
      </Scroll>

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
        <View style={{ height: 40, backgroundImage: "linear-gradient(to bottom, transparent, #fff)" }} />
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 12, paddingBottom: 12 }}>
          <View style={{ maxWidth: 780, width: "100%", alignSelf: "center" }}>
            <Composer bot={bot()} enterToSend={props.enterToSend()} onSend={props.onSend} />
          </View>
        </View>
      </View>
    </View>
    </If>
  )
}

export { cn }
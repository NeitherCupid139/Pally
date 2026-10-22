// Chat —— 与 apps/design/src/components/Chat.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - `<textarea>` → `<Input multiline>`（NSH 的原生输入，自动换行与键盘行为由系统给）。
// - 自动增高（设计稿的 useLayoutEffect + scrollHeight）→ `multiline` 的原生行为。
// - `useState` → `signal`；`scrollTo({top: scrollHeight})` → `ref.scrollToEnd()`。
// - 录音波形条：设计稿是 40 个自定义 keyframe 动画；这里用内置 `pulse` 近似。

import { Input, Scroll, Text, View, effect, signal } from "nsh"
import type { Bot } from "../data"
import { cn } from "../lib"
import { BarButton } from "../nativeui"
import { STATUS } from "../theme"
import Avatar from "./Avatar"
import { Icon } from "./Icon"
import MessageView, { Typing, type Actions } from "./Messages"
import { GlassButton } from "./ui"

function Composer({
  bot,
  onSend,
}: {
  bot: Bot
  enterToSend: boolean
  onSend: (text: string, attachment?: string) => void
}) {
  const text = signal("")
  const att = signal<string | null>(null)
  const rec = signal(false)
  const secs = signal(0)
  const menu = signal(false)

  effect(() => {
    if (!rec()) return
    secs.set(0)
    const t = setInterval(() => secs.update((s) => s + 1), 1000)
    return () => clearInterval(t)
  })

  const canSend = () => !!text().trim() || !!att()
  const send = () => {
    if (!canSend()) return
    onSend(text().trim(), att() ?? undefined)
    text.set("")
    att.set(null)
  }
  const stopRec = () => {
    rec.set(false)
    // 语音转写占位：真实转写属宿主能力（P0 无），给一句通用提示。
    const t = "完成后在这里发我一份简要总结。"
    text.update((p) => (p ? `${p} ${t}` : t))
  }
  const pick = (k: "file" | "app" | "schedule") => {
    menu.set(false)
    if (k === "file") att.set("q4-pipeline.csv")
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
      {att() && (
        <View
          style={{
            alignSelf: "flex-start",
            marginBottom: 4,
            marginLeft: 4,
            marginTop: 4,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderRadius: 14,
            backgroundColor: "#F4F4F1",
            paddingVertical: 6,
            paddingLeft: 10,
            paddingRight: 6,
          }}
        >
          <Icon name="file" size={15} color="rgba(0,0,0,0.5)" />
          <Text style={{ fontSize: 13.5 }}>{att()}</Text>
          <View
            onPress={() => att.set(null)}
            accessibilityRole="button"
            accessibilityLabel="移除附件"
            style={{
              width: 20,
              height: 20,
              borderRadius: 999,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="x" size={13} color="rgba(0,0,0,0.4)" />
          </View>
        </View>
      )}

      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ position: "relative" }}>
          {/* 人工指示（2026-10-22）：Add 不显示文字，是纯图标圆按钮
              （文字版只活在设计稿的桌面预览里，且平台原生按钮没有
              「图标+文字胶囊」的等价物——去掉文字两条路径才同形）。 */}
          <GlassButton
            label="添加"
            pressed={menu()}
            onClick={() => menu.update((m) => !m)}
          >
            <Icon name="plus" size={20} color="#141414" strokeWidth={1.75} />
          </GlassButton>
          {menu() && (
            <View
              style={{
                position: "absolute",
                bottom: 48,
                left: 0,
                zIndex: 20,
                width: 240,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: "rgba(0,0,0,0.06)",
                backgroundColor: "#fff",
                padding: 6,
                boxShadow: "0 16px 40px -12px rgba(0,0,0,.25)",
              }}
            >
              {(
                [
                  ["file", "paperclip", "添加附件"],
                  ["app", "plug", "连接应用"],
                  ["schedule", "clock", "定时运行"],
                ] as const
              ).map(([k, ico, label]) => (
                <View
                  onPress={() => pick(k)}
                  accessibilityRole="button"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <Icon name={ico} size={17} color="rgba(0,0,0,0.5)" />
                  <Text style={{ fontSize: 14.5 }}>{label}</Text>
                </View>
              ))}
            </View>
          )}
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
            onChangeText={(t: string) => text.set(t)}
            placeholder={`给 ${bot.name} 发消息`}
            placeholderTextColor="rgba(0,0,0,0.35)"
            onSubmitEditing={() => send()}
            style={{ flex: 1, minHeight: 40, paddingVertical: 9, fontSize: 16 }}
          />
        )}

        <View
          onPress={() => (rec() ? stopRec() : canSend() ? send() : rec.set(true))}
          accessibilityRole="button"
          accessibilityLabel={rec() ? "停止录音" : canSend() ? "发送" : "语音输入"}
          style={{
            width: 40,
            height: 40,
            flexShrink: 0,
            borderRadius: 999,
            backgroundColor: "#141414",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {rec() ? (
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#fff" }} />
          ) : canSend() ? (
            <Icon name="arrowUp" size={19} strokeWidth={2.2} color="#fff" />
          ) : (
            <Icon name="mic" size={18} color="#fff" />
          )}
        </View>
      </View>
    </View>
  )
}

export default function Chat(props: {
  bot: Bot
  bots: Bot[]
  typing: boolean
  visible: boolean
  deskHidden?: boolean
  enterToSend: boolean
  actions: Actions
  onBack: () => void
  onSend: (text: string, attachment?: string) => void
}) {
  const scroller = signal<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null)

  // NSH：props 不能解构（解构即快照），动态值一律经 `props.` 读（COMPAT C-28）。
  const bot = () => props.bot

  // 新消息或打字状态变化时滚到底（对应设计稿的 useEffect + scrollTo）。
  effect(() => {
    void bot().id
    void bot().messages.length
    void props.typing
    const s = scroller()
    if (!s) return
    const t = setTimeout(() => s.scrollToEnd({ animated: true }), 30)
    return () => clearTimeout(t)
  })

  const st = () => STATUS[props.typing ? "working" : bot().status]
  const sub = () => (bot().members ? `${bot().members!.length} 个 bot` : null)

  if (!props.visible) return null

  return (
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
          <BarButton
            icon="chevronLeft"
            label="返回"
            onClick={props.onBack}
            size={40}
          >
            <Icon name="chevronLeft" size={22} strokeWidth={2.2} color="#141414" />
          </BarButton>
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
          <BarButton
            icon="monitor"
            label={`${bot().name} 的电脑`}
            text="查看电脑"
            onClick={props.actions.openComputer}
            size={40}
            badge={props.typing || bot().status === "working"}
          >
            <Icon name="monitor" size={19} color="#141414" />
          </BarButton>
        </View>
      </View>

      <Scroll
        ref={(r: unknown) => scroller.set(r as never)}
        style={{ flex: 1 }}
        contentContainerStyle={{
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
              <MessageView m={m()} bot={bot()} bots={props.bots} a={props.actions} />
            </View>
          )}
        </Each>
        {props.typing && <Typing />}
      </Scroll>

      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
        <View style={{ height: 40, backgroundImage: "linear-gradient(to bottom, transparent, #fff)" }} />
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 12, paddingBottom: 12 }}>
          <View style={{ maxWidth: 780, width: "100%", alignSelf: "center" }}>
            <Composer bot={bot()} enterToSend={props.enterToSend} onSend={props.onSend} />
          </View>
        </View>
      </View>
    </View>
  )
}

export { cn }
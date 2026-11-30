// Headless fixture for testing MessageView cell reuse across message kinds.
import { Text, View, mount, signal } from "nsgo"
import MessageView, { type Actions } from "../src/components/Messages"
import { DEFAULT_LOOK, type Bot, type Message } from "../src/data"

const bot = signal<Bot>({
  id: "b1",
  name: "Alex",
  desc: "助理",
  ...DEFAULT_LOOK,
  time: "刚刚",
  unread: false,
  pinned: false,
  messages: [],
})

const msg = signal<Message>({ id: "m1", kind: "bot", text: "这是助理回复" })

const noopActions: Actions = {
  edit: () => {},
  stick: () => {},
  quote: () => {},
  remove: () => {},
}

function ActionBtn(props: { label: string; onPress: () => void }) {
  return (
    <View role="button" accessibilityLabel={props.label} onPress={props.onPress}>
      <Text>{props.label}</Text>
    </View>
  )
}

function MessageReuseFixture() {
  return (
    <View style={{ flex: 1, padding: 24, gap: 16 }}>
      <ActionBtn
        label="切换成用户消息"
        onPress={() => msg.set({ id: "m2", kind: "user", text: "这是用户发送的内容" })}
      />
      <ActionBtn
        label="切换成卡片消息"
        onPress={() =>
          msg.set({
            id: "m3",
            kind: "card",
            card: { type: "quote", data: { text: "知行合一", author: "王阳明" } },
          })
        }
      />
      <ActionBtn
        label="切换回助理消息"
        onPress={() => msg.set({ id: "m4", kind: "bot", text: "这是第二条助理回复" })}
      />
      <MessageView m={() => msg()} bot={() => bot()} a={noopActions} />
    </View>
  )
}

mount(MessageReuseFixture)

// 临时压测入口：长会话 + 自动流式涨字，用于 --fps / --trace 观测聊天页开销。
import { Text, View, mount, signal } from "nsgo"
import Chat from "./src/components/Chat"
import { DEFAULT_LOOK, type Bot, type Message } from "./src/data"
import type { Actions } from "./src/components/Messages"

const HISTORY = 60
const history: Message[] = Array.from({ length: HISTORY }, (_, i) =>
  i % 2 === 0
    ? { id: `u-${i}`, kind: "user", text: `第 ${i} 个问题：帮我把这段内容整理一下`, sentAt: 1_700_000_000_000 + i * 60_000 }
    : {
        id: `b-${i}`,
        kind: "bot",
        text: `### 第 ${i} 条回复\n\n这是历史消息，带**加粗**、\`行内代码\`、列表与一段代码：\n\n- 第一项\n- 第二项\n\n\`\`\`ts\nconst value = ${i}\nconsole.log(value)\n\`\`\`\n`,
        sentAt: 1_700_000_000_000 + i * 60_000 + 1000,
      },
)

const STREAM =
  ("# 举重与有氧的训练安排\n\n" +
  "下面给一份每周四练的安排，动作按**力量优先、有氧收尾**排序。\n\n" +
  "## 周一 · 下肢\n\n" +
  "1. 深蹲 4 组 × 6 次，组间休息 150 秒\n" +
  "2. 罗马尼亚硬拉 3 组 × 8 次\n" +
  "3. 保加利亚分腿蹲 3 组 × 10 次\n\n" +
  "热身至少 8 分钟，最后一组留 2 次余量。\n\n" +
  "## 周三 · 上肢\n\n" +
  "卧推 4 组 × 6 次，引体向上 4 组 × 8 次，肩上推举 3 组 × 10 次。\n\n" +
  "```ts\nconst week = [\"周一\", \"周三\", \"周五\", \"周日\"]\nconst sessions = week.map((day) => ({ day, done: false }))\n```\n\n" +
  "## 周五 · 全身循环\n\n" +
  "- 壶铃摆动 30 秒 × 6 轮\n- 划船机 500 米 × 4 轮\n- 平板支撑 45 秒 × 3 轮\n\n" +
  "## 周日 · 低强度有氧\n\n" +
  "快走或骑行 40–60 分钟，心率保持在最大心率的 60%–70%。\n\n" +
  "如果睡眠不足或静息心率明显偏高，当天直接改成散步，不要硬顶。\n\n").repeat(6)

const bots = signal<Bot[]>([
  {
    ...DEFAULT_LOOK,
    id: "bench-bot",
    name: "压测助理",
    time: "刚刚",
    messages: [...history, { id: "stream", kind: "bot", text: "准备中……", sentAt: Date.now() }],
  },
])

const typing = signal(true)
let step = 0
function tick() {
  step += 1
  const target = Math.min(STREAM.length, Math.ceil((STREAM.length * step) / 420))
  bots.update((list) =>
    list.map((bot) =>
      bot.id === "bench-bot"
        ? {
            ...bot,
            messages: bot.messages.map((m) => (m.id === "stream" ? { ...m, text: STREAM.slice(0, target) } : m)),
          }
        : bot,
    ),
  )
  if (step >= 420) {
    // 循环压测：短暂停后从头再来，方便随时截图读面板。
    setTimeout(() => {
      step = 0
      typing.set(true)
      tick()
    }, 600)
    return
  }
  setTimeout(tick, 16)
}

const noop = () => {}
const actions: Actions = {
  edit: noop,
  stick: noop,
  retry: noop,
  compose: noop,
  quote: noop,
  regenerate: noop,
  remove: noop,
  startSelect: noop,
}

function BenchApp() {
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <Chat
        bot={() => bots()[0]!}
        bots={bots}
        typing={typing}
        replying={typing}
        desktop
        enterToSend={() => false}
        visible={() => true}
        actions={actions}
        onSend={noop}
        onSidePanel={noop}
        sideOpen={() => false}
      />
      <View style={{ position: "absolute", top: 8, left: 8 }}>
        <Text>聊天压测：{typing() ? "流式写入中" : "完成"}</Text>
      </View>
    </View>
  )
}

mount(BenchApp)
setTimeout(tick, 800)

import { open, test } from "nsgo/test"

const ENTRY = new URL("../App.tsx", import.meta.url).pathname
const VIEW = { network: {}, width: 1280, height: 800 }
// 截图与真实引导流程要真机渲染：`NSH_VISUAL=1 nsh test shared/ui --target`。
// headless 不画窗口，截不了图也走不完整引导，整组跳过而不是假装通过。
const visual = process.env.NSH_VISUAL === "1" ? test : test.skip

visual("视觉冒烟：引导页 → 主界面", async () => {
  const app = await open(ENTRY, VIEW)
  await app.waitFor("创建助理")
  await app.screenshot("/tmp/pally-onboarding.png")
  await app.press("跳过")
  await app.waitFor("等待处理")
  await app.screenshot("/tmp/pally-home.png")
})

visual("视觉冒烟：会话页", async () => {
  const app = await open(ENTRY, VIEW)
  await app.waitFor("创建助理")
  await app.press("跳过")
  await app.waitFor("等待处理")
  await app.press("新建助理或群组")
  await app.press("招募助理")
  await app.waitFor("招募新助理")
  await app.type("text:例如：Alex", "Alex")
  await app.waitFor("确认招募")
  await app.press("确认招募")
  await app.waitFor("你创建了 Alex")
  await app.screenshot("/tmp/pally-chat.png")
  // 语音键曾是 disabled 死键：按下后应切到「停止录音」并出现波形。
  await app.press("语音输入")
  await app.waitFor("停止录音")
  await app.screenshot("/tmp/pally-recording.png")
})

// 极简 agent 模拟器：连 Relay 的 /agent，注册成功后把 hreq 原样回一个 200。
//
// 用途：`apps/server/scripts/smoke-local.sh` 用它验证**数据面**（帧转发），
// 不需要真的跑 `pally serve --relay`。
//
// 用法：node agent-emul.mjs <port> <device_id> <ticket>
const [port, device, ticket] = process.argv.slice(2)
if (!port || !device || !ticket) {
  console.error("用法：node agent-emul.mjs <port> <device_id> <ticket>")
  process.exit(2)
}

const ws = new WebSocket(
  `ws://127.0.0.1:${port}/agent?device=${encodeURIComponent(device)}`,
)

ws.addEventListener("open", () => ws.send(JSON.stringify({ t: "register", ticket })))

ws.addEventListener("message", (ev) => {
  let f
  try {
    f = JSON.parse(ev.data)
  } catch {
    return
  }
  if (f.t === "registered") console.log("REGISTERED")
  if (f.t === "error") console.log(`ERROR ${f.message}`)
  if (f.t === "hreq") {
    const body = Buffer.from(
      JSON.stringify({ from: "emulated-agent", path: f.path }),
      "utf8",
    ).toString("base64")
    ws.send(
      JSON.stringify({
        t: "hres",
        id: f.id,
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    ws.send(JSON.stringify({ t: "hchunk", id: f.id, b: body }))
    ws.send(JSON.stringify({ t: "hend", id: f.id }))
  }
})

ws.addEventListener("close", (e) => {
  console.log(`CLOSED ${e.code}`)
  process.exit(0)
})
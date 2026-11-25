/**
 * 桌面 / 移动端登录的两个服务端页面（浏览器侧）：
 *
 * 1. `/desktop/login?provider=&port=&state=` —— 直接跳到 provider 的授权页；
 * 2. `/desktop/complete?port=&state=` —— OAuth 回调落地页（已有会话 cookie），
 *    生成一次性令牌并 302 到本机回环回调，CLI 用它换会话 token。
 *
 * 不再有设备码 / 人工批准页：流程是「点登录 → Google/GitHub/Microsoft 授权页 →
 * 自动回到 App」。参数只接受白名单 provider、1024-65535 端口与固定字符集 state，
 * 页面里不拼任意 HTML（值一律 JSON 注入并转义 `<`）。
 */

const escapeHtml = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

/** 注入 `<script>` 的 JSON：转义 `<`，避免 `</script>` 截断。 */
const scriptJson = (value: unknown): string => JSON.stringify(value).replaceAll("<", "\\u003c")

const pageShell = (title: string, body: string): string => `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
         max-width: 420px; margin: 12vh auto; padding: 0 20px; text-align: center; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 8px 0; opacity: .8; }
  #error { color: #dc2626; min-height: 1.6em; }
</style>
</head>
<body>
${body}
<p id="error"></p>
</body>
</html>`

/** `/desktop/login`：同一 origin 下调用 Better Auth 的 social sign-in，然后跳去 provider。 */
export function loginPage(provider: string, port: number, state: string): string {
  const callback = `/desktop/complete?port=${port}&state=${encodeURIComponent(state)}`
  return pageShell(
    "Pally 登录",
    `<h1>正在前往 ${escapeHtml(provider)} 登录…</h1>
<p>完成授权后会自动回到 Pally。</p>
<script>
const provider = ${scriptJson(provider)};
const callbackURL = ${scriptJson(callback)};
const fail = (msg) => { document.getElementById("error").textContent = msg };
(async () => {
  try {
    const r = await fetch("/api/auth/sign-in/social", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider, callbackURL }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.url) throw new Error(body.message || body.error || ("HTTP " + r.status));
    location.href = body.url;
  } catch (e) { fail(e.message) }
})();
</script>`,
  )
}

/** `/desktop/complete`：用浏览器里的会话换一次性令牌，交给本机回环。 */
export function completePage(port: number, state: string): string {
  return pageShell(
    "Pally 登录完成",
    `<h1>正在完成登录…</h1>
<p>稍后会回到 Pally；这个页面可以关闭。</p>
<script>
const port = ${scriptJson(port)};
const state = ${scriptJson(state)};
const fail = (msg) => { document.getElementById("error").textContent = msg };
(async () => {
  try {
    const r = await fetch("/api/auth/one-time-token/generate", { credentials: "include" });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.token) throw new Error(body.message || "登录未完成，请回到 Pally 重试");
    const q = new URLSearchParams({ token: body.token, state });
    location.href = "http://127.0.0.1:" + port + "/callback?" + q.toString();
  } catch (e) { fail(e.message) }
})();
</script>`,
  )
}

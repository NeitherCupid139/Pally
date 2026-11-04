/**
 * 设备授权验证页（RFC 8628 §3.3）——用户在这里完成 OAuth 登录并批准 CLI。
 *
 * 安全边界：
 * - 只展示服务端已知的 provider（`configuredProviders`），不接收任意回跳地址；
 *   `callbackURL` 固定为当前页。
 * - user code 只从 query 读取并在浏览器端做格式校验，不拼进 HTML。
 * - 批准/拒绝都要求已登录会话（Better Auth 端点自身校验 cookie）。
 */

import { configuredProviders, type AuthEnv } from "./auth"

const escapeHtml = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
export function devicePage(env: AuthEnv): string {
  const providers = configuredProviders(env)
    .map(
      (p) =>
        `<button class="provider" data-provider="${escapeHtml(p.id)}">使用 ${escapeHtml(
          p.label,
        )} 登录</button>`,
    )
    .join("\n")
  const providersJson = JSON.stringify(providers).replaceAll("<", "\\u003c")

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pally 设备登录</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
         max-width: 420px; margin: 12vh auto; padding: 0 20px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { margin: 8px 0; opacity: .8; }
  input { width: 100%; box-sizing: border-box; padding: 10px 12px; font: inherit;
          letter-spacing: 2px; text-transform: uppercase; border-radius: 8px;
          border: 1px solid #8884; background: transparent; color: inherit; }
  button { display: block; width: 100%; padding: 10px 12px; font: inherit; margin-top: 8px;
           border-radius: 8px; border: 1px solid #8884; background: #2563eb; color: #fff;
           cursor: pointer; }
  button.secondary { background: transparent; color: inherit; }
  button.provider { background: transparent; color: inherit; }
  #error { color: #dc2626; min-height: 1.6em; }
  .code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 18px;
          letter-spacing: 2px; text-align: center; padding: 10px; border-radius: 8px;
          background: #8881; }
</style>
</head>
<body>
<h1>批准 Pally 登录</h1>
<p id="lead">正在检查设备授权码…</p>
<div id="code-wrap" hidden><div class="code" id="code"></div></div>
<div id="signin" hidden>
  <p>先登录，再批准这台设备。</p>
  ${providers || "<p>本服务未配置任何登录方式。</p>"}
</div>
<div id="approve" hidden>
  <p>这台设备请求访问你的 Pally 账户。只有在你亲自发起了登录时才批准。</p>
  <p id="request"></p>
  <button id="allow">批准</button>
  <button id="deny" class="secondary">拒绝</button>
</div>
<p id="error"></p>
<script>
const PROVIDERS = ${providersJson};
const params = new URLSearchParams(location.search);
const raw = (params.get("user_code") || "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 16);
const $ = (id) => document.getElementById(id);
const show = (id, on) => { $(id).hidden = !on };
const fail = (msg) => { $("error").textContent = msg };

async function json(url, init) {
  const r = await fetch(url, { credentials: "include", ...init });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.message || body.error || ("HTTP " + r.status));
  return body;
}

async function main() {
  const session = await json("/api/auth/get-session").catch(() => null);
  if (!raw) {
    $("lead").textContent = "请输入命令行里显示的设备码。";
    const input = document.createElement("input");
    input.id = "code-input";
    input.placeholder = "例如 ABCD-1234";
    input.autocomplete = "one-time-code";
    $("lead").after(input);
    const go = document.createElement("button");
    go.textContent = "继续";
    go.onclick = () => {
      const v = input.value.replace(/[^A-Za-z0-9-]/g, "").toUpperCase();
      if (v) location.search = "?user_code=" + encodeURIComponent(v);
    };
    input.after(go);
    input.focus();
    return;
  }
  $("code").textContent = raw.toUpperCase().replace(/^(.{4})(?!$)/, "$1-");
  show("code-wrap", true);
  if (!session || !session.user) {
    $("lead").textContent = "登录后即可批准这台设备。";
    show("signin", true);
    for (const btn of document.querySelectorAll("[data-provider]")) {
      btn.onclick = async () => {
        try {
          const body = await json("/api/auth/sign-in/social", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              provider: btn.dataset.provider,
              callbackURL: location.pathname + location.search,
            }),
          });
          if (!body.url) throw new Error("登录跳转地址缺失");
          location.href = body.url;
        } catch (e) { fail(e.message); }
      };
    }
    return;
  }
  $("lead").textContent = "已登录为 " + (session.user.email || session.user.name || "当前用户");
  let request;
  try {
    request = await json("/api/auth/device?user_code=" + encodeURIComponent(raw));
  } catch (e) {
    fail("设备码无效或已过期：" + e.message);
    return;
  }
  $("request").textContent =
    "客户端：" + (request.client_id || "未知") +
    (request.scope ? " · 范围：" + request.scope : "");
  show("approve", true);
  $("allow").onclick = async () => {
    try {
      await json("/api/auth/device/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode: raw }),
      });
      $("lead").textContent = "已批准，请回到命令行。";
      show("approve", false);
    } catch (e) { fail(e.message); }
  };
  $("deny").onclick = async () => {
    try {
      await json("/api/auth/device/deny", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode: raw }),
      });
      $("lead").textContent = "已拒绝。";
      show("approve", false);
    } catch (e) { fail(e.message); }
  };
}
main().catch((e) => {
  $("lead").textContent = "加载失败";
  fail(e.message);
});
</script>
</body>
</html>`
}
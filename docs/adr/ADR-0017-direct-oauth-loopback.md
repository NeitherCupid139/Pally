# ADR-0017：登录直连 OAuth，本机回环接收一次性令牌

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0017 |
| 状态 | 已采纳（取代 ADR-0015 的登录传输部分：设备授权码 → 直连 OAuth + 本机回环） |
| 关联 | ADR-0015（Better Auth 身份、会话归属）；`API_SPEC.md` §3.4；`DEPLOYMENT.md` §5；`DATA_MODEL.md` §3 |

## 背景

ADR-0015 用 RFC 8628 设备授权码把浏览器会话交给 CLI：用户先看到设备码与「批准这台设备」页面，再点一次批准。实际使用中这被理解为「登录还要授权码」，而且比第三方登录本身多两步（打开批准页、点批准）。用户要求：点登录后**直接进入对应 provider 的授权页**，授权完回到 App。

## 决策

### D1 浏览器直连 provider，不经设备码/批准页

- `POST /v1/account/login/start { provider }`（CLI 本机，原生专用）：
  - CLI 在 `127.0.0.1` 绑定**随机端口**的一次性 HTTP 监听，生成随机 `state`；
  - 返回 `<账户服务>/desktop/login?provider=…&port=…&state=…`，由宿主用系统浏览器打开。
- `/desktop/login` 是同源的极小落地页：调 Better Auth `/api/auth/sign-in/social`，
  带 `callbackURL=/desktop/complete?port=…&state=…`，然后**立刻跳 provider 授权页**。
- `/desktop/complete` 在 OAuth 回调后（浏览器已有会话 cookie）调用 Better Auth
  `GET /api/auth/one-time-token/generate`，把一次性令牌 302 给
  `http://127.0.0.1:<port>/callback?token=…&state=…`。
- CLI 校验 `state` 后 `POST /api/auth/one-time-token/verify { token }` 换会话 token，
  写 OS Keychain（`secret::SecretKind::AccountSession`）。

### D2 安全边界

- **不再有设备码与批准页**：不存在「别人发来的设备码被误批准」这类钓鱼面。
- `state` 一次性（32 hex），`/callback` 只接受 `state` 完全匹配的请求；不匹配回 400 继续等。
- 一次性令牌 TTL 5 分钟、哈希存库、verify 即消费（Better Auth `one-time-token` 插件）。
- 回环监听只绑 `127.0.0.1`，端口随机，进程退出/取消即关闭（超时 5 分钟）。
- 会话 token 仍只进 Keychain：不落配置、不进日志、不下发 TSX 模块。
- provider 必须出现在服务端 `GET /v1/auth/providers` 的白名单里；`port` 限制 1024–65535，
  `state` 限制固定字符集，落地页用 JSON 注入并转义 `<`，不做任意 HTML 拼接。
- 登录仍只有第三方 OAuth（无邮箱口令）。

### D3 端点与职责

- CLI（原生专用）：`POST /v1/account/login/start`、`POST /v1/account/login/cancel`；
  保留 `GET /v1/account/session`、`POST /v1/account/logout`。
- 账户服务（公开只读）：`GET /v1/auth/providers`、`GET /desktop/login`、`GET /desktop/complete`。
- 宿主只负责「打开返回的 URL」与展示状态；登录判定与令牌处理都在 CLI/服务端。
- `deviceAuthorization` 插件与 `/device` 页面删除；`deviceCode` 表保留但不再写入。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 保留设备授权码（RFC 8628） | 多一个批准页，用户明确拒绝；对桌面/移动这种本机有浏览器的场景没有收益 |
| 设备码页面自动批准（已登录即通过） | 链接可被转发，等于把「批准」变成 GET 副作用，存在把会话交给第三方的钓鱼面 |
| 自定义 URL scheme 深链回 App | 桌面壳以裸二进制运行时无 scheme 注册；且回调仍要在服务端生成令牌，回环比深链更少平台前提 |
| 直接把浏览器 cookie 给 CLI | cookie 属浏览器会话，跨进程复制既不可行也不该做；一次性令牌是唯一最小暴露面 |

## 后果

- 登录路径：点按钮 → provider 授权页 → 回到 App（浏览器页仅作中转，通常一闪而过）。
- 需要浏览器可访问账户服务；本机回环端口必须允许本进程连接（默认允许）。
- OAuth 应用登记的回调地址不变：`<BETTER_AUTH_URL>/api/auth/callback/<provider>`。
- 取消/超时由 CLI 关闭回环监听；浏览器里没完成的授权自然过期。

# ADR-0015：登录用 Better Auth，身份在服务端，客户端只存短期会话

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0015 |
| 状态 | 被 ADR-0017 取代（登录传输：设备授权码 → 直连 OAuth + 本机回环一次性令牌） |
| 关联 | ADR-0004（控制面 / 数据面分层）；ADR-0014（开源核心 + 闭源插件）；`API_SPEC.md` §3；`DEPLOYMENT.md` §5；`DATA_MODEL.md` §3 |

## 背景

`shared/ui` 的 Onboarding 一直用 mock 账户：点一下任一 provider 就把硬编码邮箱写进本地 signal（`onboarding/badge-card.tsx` 原 `mockEmail`），CLI 侧没有任何账户端点。任何发行版里的「已登录」都只是界面假象。

产品要同时满足两件事：

1. 官方发行版有真实登录（Google / Microsoft / GitHub），而账号服务与供应商密钥不公开；
2. 开源核心可以公开，且不能把「登录实现」变成绕过付费或身份的捷径。

## 决策

### D1 身份在服务端，Better Auth 承载

- `apps/server` 新增 `/api/auth/*`（Better Auth）与 `/device`（设备授权验证页）。只做**身份**：OAuth 登录、会话、设备授权码。
- 订阅档位、配额、计费判定**不在这里**，仍按 ADR-0014 走私有插件；因此开源仓库里没有任何收费逻辑。
- 数据库继续用控制面 D1（`user` / `session` / `account` / `verification` / `deviceCode`，见 `schema.sql`）。不存任务正文、不存模型 Key。

### D2 CLI 是 public client，走 RFC 8628 设备授权码

- CLI 没有可信回调地址，也没有 client secret：`POST /api/auth/device/code` 拿设备码，用户在浏览器里登录并批准，`POST /api/auth/device/token` 轮询到会话 token。
- 会话 token 只进 OS Keychain（`secret::SecretKind::AccountSession`），不写 `config.toml`、不进日志、不返回给 TSX 模块。
- 账户服务基址来自 `PALLY_ACCOUNT_URL` 或 `config.toml` 的 `[account] base_url`；未配置 = 不启用登录（开源自建版可以完全不接）。

### D3 客户端判定永远不是边界

Better Auth 的实现、设备授权协议与登录页都在开源仓库里，**这不会降低安全性**：client secret、供应商密钥、会话签名密钥都在服务端；客户端本地只有短期 token。

- 本地 `GET /v1/account/session` 只是缓存，服务端每个受保护请求仍独立验会话。
- 撤销由服务端生效：`POST /api/auth/sign-out` + 本机删除 Keychain 条目。
- 若商业能力需要「只有订阅可用」，判定必须是私有插件的 `Admission` 挂点 + 服务端验票；`Feature` 只影响展示，不能当付费墙。

### D4 宿主只转发意图

`shared/ui` 的登录按钮发 `accountLogin` 命令；桌面 / iOS 宿主调用 CLI 的 `POST /v1/account/device/start`、打开浏览器，并由 CLI 在后台轮询到批准。模块只从快照读 `account` 事实，不做登录判定（铁律 1）。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 客户端内置校验 / 硬编码账号名单 | 开源即可 bypass，patch 二进制也可 bypass；安全边界错位 |
| 自研 OAuth 与设备授权码 | Better Auth 已覆盖 OAuth、会话、设备流；重复自研违背 ADR-0006 的复用精神 |
| 邮箱口令登录 | PRD 的登录方式只保留三家第三方；早期曾留 `PALLY_AUTH_DEV_LOGIN=1` 本地联调口子，现已**移除**（服务端固定 `emailAndPassword.enabled = false`，`/device` 不再渲染邮箱表单） |
| 把登录写进私有插件 | 身份是控制面能力，不是收费能力；登录开源不泄露任何秘密。收费仍留在私有插件 |

## 后果

- 开源版与官方版的差异收敛为「是否配置账户服务 + 是否编入商业插件」，登录协议本身公开可审。
- 官方发行的源码不逐字节可复现（ADR-0014 已接受）；但即使全部公开，秘密仍在服务端。
- 新增部署要求：`BETTER_AUTH_SECRET`、各家 OAuth client id/secret、`BETTER_AUTH_URL`，以及 `schema.sql` 的 Better Auth 表。

## 当前实现

- 服务端：`apps/server/src/auth.ts`（Better Auth + `bearer` + `deviceAuthorization`，D1 直连）、`apps/server/src/device-page.ts`（验证 / 批准页）、`schema.sql`（五张表）。
- CLI：`apps/cli/src/account/mod.rs`（设备码、轮询、刷新、登出）、`pally account login|status|logout`、IPC `GET /v1/account/session` + `POST /v1/account/device/start|logout`。
- 宿主：桌面 / iOS 桥新增 `accountLogin` / `accountLogout` 命令与快照 `account` 段；`shared/ui` 删掉 mock 登录。
- 不变量：token 不下发模块；`device/start` 与 `logout` 原生专用；服务端未配置时登录入口明确失败，不静默假登录。
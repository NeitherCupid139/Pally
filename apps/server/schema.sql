-- Pally 控制面 D1 schema（P1.1）。
-- 与 apps/cli SQLite `devices` 表同形（store/mod.rs v3 迁移），只追加不改历史。
-- 硬边界：不存模型 Key、不存会话正文；secret 只存哈希。

CREATE TABLE IF NOT EXISTS devices (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    secret_hash   TEXT NOT NULL,
    created_at    INTEGER NOT NULL,
    revoked_at    INTEGER,
    last_seen     INTEGER,
    device_pubkey TEXT
);

CREATE TABLE IF NOT EXISTS kv (
    -- 单行表：'instance_key' → 实例密钥（签票据的 HMAC key，64 hex）。
    k            TEXT PRIMARY KEY,
    v            TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- 账户与登录（Better Auth，P1.1 起）。
-- 只存身份：用户、会话、第三方账号映射、验证码、设备授权码。
-- 日期按 Better Auth 的 SQLite 约定存 ISO-8601 字符串；布尔存 0/1。
-- 不存任务正文、模型 Key、订阅或配额。
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "user" (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,
    emailVerified INTEGER NOT NULL DEFAULT 0,
    image         TEXT,
    createdAt     TEXT NOT NULL,
    updatedAt     TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_unique" ON "user" (email);

CREATE TABLE IF NOT EXISTS "session" (
    id        TEXT PRIMARY KEY,
    expiresAt TEXT NOT NULL,
    token     TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    ipAddress TEXT,
    userAgent TEXT,
    userId    TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "session_token_unique" ON "session" (token);
CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" (userId);

CREATE TABLE IF NOT EXISTS "account" (
    id                    TEXT PRIMARY KEY,
    accountId             TEXT NOT NULL,
    providerId            TEXT NOT NULL,
    userId                TEXT NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
    accessToken           TEXT,
    refreshToken          TEXT,
    idToken               TEXT,
    accessTokenExpiresAt  TEXT,
    refreshTokenExpiresAt TEXT,
    scope                 TEXT,
    password              TEXT,
    createdAt             TEXT NOT NULL,
    updatedAt             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" (userId);

CREATE TABLE IF NOT EXISTS "verification" (
    id         TEXT PRIMARY KEY,
    identifier TEXT NOT NULL,
    value      TEXT NOT NULL,
    expiresAt  TEXT NOT NULL,
    createdAt  TEXT NOT NULL,
    updatedAt  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS "verification_identifier_idx" ON "verification" (identifier);

CREATE TABLE IF NOT EXISTS "deviceCode" (
    id              TEXT PRIMARY KEY,
    deviceCode      TEXT NOT NULL,
    userCode        TEXT NOT NULL,
    userId          TEXT,
    expiresAt       TEXT NOT NULL,
    status          TEXT NOT NULL,
    lastPolledAt    TEXT,
    pollingInterval INTEGER,
    clientId        TEXT,
    scope           TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS "deviceCode_deviceCode_unique" ON "deviceCode" (deviceCode);

-- ---------------------------------------------------------------------------
-- 订阅与充值（Dodo Payments，ADR-0016）。
-- 只存订单事实与权益状态；不存卡号/支付凭据（卡在 Dodo 托管收银台，PCI 红线）。
-- 权益按登录用户 ID 对齐（subject_key = u:<user_id>，旧账号回落 e:<email>）。
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS billing_orders (
    webhook_id     TEXT PRIMARY KEY,   -- 幂等键 = Dodo webhook-id（重投递只记一条）
    event_type     TEXT NOT NULL,      -- payment.succeeded / subscription.active / …
    customer_email TEXT,
    product_id     TEXT,
    amount         REAL,
    currency       TEXT,
    status         TEXT NOT NULL,
    occurred_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS billing_entitlements (
    email      TEXT PRIMARY KEY,       -- 旧版匹配键；升级后由 0003 迁移新增 subject_key
    plan       TEXT NOT NULL,          -- free / pro（DODO_PLAN；新档位由 webhook metadata 写入）
    status     TEXT NOT NULL,          -- active / canceled
    updated_at INTEGER NOT NULL
);

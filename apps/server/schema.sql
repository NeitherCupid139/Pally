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

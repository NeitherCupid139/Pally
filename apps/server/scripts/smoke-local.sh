#!/bin/bash
# apps/server 的本机端到端冒烟（**不需要 Cloudflare 账号**）。
#
# 用 wrangler 的本地模拟（Miniflare）跑真实 worker 代码：
#   D1（设备表）+ Durable Object 绑定 + Hono 路由，全部是真实执行路径。
#
# 覆盖：健康、登录方式发现、注册、列表、换票、心跳、公钥、撤销后换票被拒、数据面路由语义。
# 失败即非零退出。用法：apps/server/scripts/smoke-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${PALLY_SMOKE_PORT:-8791}"
PERSIST="$(mktemp -d)"
LOG="$(mktemp)"
WRANGLER=./node_modules/.bin/wrangler

cleanup() {
    kill "${EMU_PID:-}" 2>/dev/null || true
    kill "${WR_PID:-}" 2>/dev/null || true
    pkill -f "wrangler dev --port $PORT" 2>/dev/null || true
    rm -rf "$PERSIST"
    rm -f "$LOG"
}
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; echo "--- wrangler log ---" >&2; tail -30 "$LOG" >&2 || true; exit 1; }

[ -x "$WRANGLER" ] || { echo "缺少 wrangler：先在 apps/server 里 bun install" >&2; exit 1; }

echo "== 1. 建本地 D1 并导入 schema =="
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" --file=schema.sql >/dev/null 2>&1 \
    || fail "schema 导入失败"
"$WRANGLER" d1 migrations apply pally-control --local --persist-to "$PERSIST" >/dev/null 2>&1 \
    || fail "D1 migration 失败"
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" --command '
INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES
  ("smoke-owner", "Smoke", "smoke@example.test", 1, "2026-11-14T00:00:00.000Z", "2026-11-14T00:00:00.000Z"),
  ("other-owner", "Other", "other@example.test", 1, "2026-11-14T00:00:00.000Z", "2026-11-14T00:00:00.000Z");
INSERT INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES
  ("smoke-session", "2099-01-01T00:00:00.000Z", "smoke-token", "2026-11-14T00:00:00.000Z", "2026-11-14T00:00:00.000Z", "smoke-owner"),
  ("other-session", "2099-01-01T00:00:00.000Z", "other-token", "2026-11-14T00:00:00.000Z", "2026-11-14T00:00:00.000Z", "other-owner");
' >/dev/null 2>&1 || fail "测试账户会话预置失败"

# 数据面用 `TICKET_SECRET` 验票，控制面用 D1 的 `instance_key` 签票；本地把两者
# 设成同一把**固定**密钥，才能跑「签票 → 注册隧道」这条链（生产里对应
# `wrangler secret put TICKET_SECRET < ~/.pally/ipc.key`）。
SMOKE_KEY="1111111111111111111111111111111111111111111111111111111111111111"
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" \
    --command "INSERT OR IGNORE INTO kv (k, v) VALUES ('instance_key', '$SMOKE_KEY')" >/dev/null 2>&1 \
    || fail "预置 instance_key 失败"

LEGACY_ID="dev_00000000000000000000000000000001"
LEGACY_SECRET="$(python3 -c 'print("a" * 64)')"
LEGACY_HASH="$(printf '%s' "$LEGACY_SECRET" | python3 -c 'import hashlib,sys; print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')"
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" \
    --command "INSERT INTO devices (id, name, secret_hash, created_at, revoked_at, owner_id) VALUES ('$LEGACY_ID', 'legacy', '$LEGACY_HASH', 1, NULL, NULL)" >/dev/null 2>&1 \
    || fail "预置旧无主设备失败"

echo "== 2. 起 worker（本地模拟）=="
"$WRANGLER" dev --port "$PORT" --persist-to "$PERSIST" --ip 127.0.0.1 \
    --var "TICKET_SECRET:$SMOKE_KEY" >"$LOG" 2>&1 &
WR_PID=$!
B="http://127.0.0.1:$PORT"
for _ in $(seq 1 60); do
    if curl -fsS "$B/v1/health" >/dev/null 2>&1; then break; fi
    sleep 1
done
curl -fsS "$B/v1/health" >/dev/null 2>&1 || fail "worker 没起来"

echo "== 3. 健康 =="
curl -s "$B/v1/health" | grep -q '"control_plane":"d1"' || fail "health 形状不对"

# 账户登录只走第三方 OAuth，本地冒烟没有凭据；这里只校验登录方式发现端点不泄漏
# 开发登录开关（邮箱口令入口已移除）。
echo "== 3b. 登录方式发现 =="
PROV=$(curl -s "$B/v1/auth/providers")
echo "$PROV" | grep -q '"providers":\[' || fail "providers 形状不对：$PROV"
if echo "$PROV" | grep -q 'dev_login'; then fail "不应再暴露 dev_login：$PROV"; fi
curl -s "$B/device?user_code=ABCD" | grep -q 'dev-login' && fail "/device 仍有开发登录表单"

echo '== 4. 设备注册必须登录，且只进入自己的账户列表 =='
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/device/register" -H 'content-type: application/json' -d '{"name":"anonymous"}')
[ "$code" = "401" ] || fail "未登录注册未被拒绝（${code}）"
REG=$(curl -s -X POST "$B/v1/device/register" -H 'authorization: Bearer smoke-token' -H 'content-type: application/json' -d '{"name":"smoke"}')
echo "$REG" | grep -q '"device_id"' || fail "注册失败：$REG"
DID=$(echo "$REG" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_id"])')
SEC=$(echo "$REG" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_secret"])')

echo "== 5. 列表 =="
curl -s "$B/v1/device/list" -H 'authorization: Bearer smoke-token' | python3 -c '
import sys, json
d = json.load(sys.stdin)["data"]
assert isinstance(d, list) and d, "列表为空"
assert any(x["id"].startswith("dev_") for x in d)
' || fail "列表不对"
curl -s "$B/v1/device/list" -H 'authorization: Bearer other-token' | python3 -c '
import sys, json
assert json.load(sys.stdin)["data"] == [], "设备泄露给了其他账户"
' || fail "账户设备隔离失败"

echo '== 5a. 迁移遗留的无主设备不能再换票 =='
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/auth/ticket" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$LEGACY_ID\",\"device_secret\":\"$LEGACY_SECRET\"}")
[ "$code" = "401" ] || fail "无主旧设备仍可换票（${code}）"

echo "== 5b. 邀请只存密文、一次性领取并禁止跨账户创建 =="
PAIR_ID="0123456789abcdef0123456789abcdef"
CIPHER=$(python3 -c 'print("A"*64)')
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/device/pairing" -H 'authorization: Bearer other-token' -H 'content-type: application/json' \
    -d "{\"id\":\"$PAIR_ID\",\"device_id\":\"$DID\",\"ciphertext\":\"$CIPHER\"}")
[ "$code" = "404" ] || fail "其他账户可为该设备建邀请（${code}）"
curl -fsS -X POST "$B/v1/device/pairing" -H 'authorization: Bearer smoke-token' -H 'content-type: application/json' \
    -d "{\"id\":\"$PAIR_ID\",\"device_id\":\"$DID\",\"ciphertext\":\"$CIPHER\"}" >/dev/null || fail "邀请创建失败"
CLAIM=$(curl -s -X POST "$B/v1/device/pairing/claim" -H 'content-type: application/json' -d "{\"id\":\"$PAIR_ID\"}")
echo "$CLAIM" | grep -q "\"ciphertext\":\"$CIPHER\"" || fail "邀请领取未返回加密内容：$CLAIM"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/device/pairing/claim" -H 'content-type: application/json' -d "{\"id\":\"$PAIR_ID\"}")
[ "$code" = "404" ] || fail "邀请可重复领取（${code}）"

echo "== 6. 换票 + 心跳 + 公钥 =="
T=$(curl -s -X POST "$B/v1/auth/ticket" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"device_secret\":\"$SEC\"}")
TK=$(echo "$T" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["ticket"])') || fail "换票失败：$T"
curl -s -X POST "$B/v1/device/heartbeat" -H 'content-type: application/json' \
    -d "{\"device_ticket\":\"$TK\"}" | grep -q '"last_seen"' || fail "心跳失败"
PUB=$(python3 -c 'print("a"*64)')
curl -s -X POST "$B/v1/device/pubkey" -H "x-pally-token: $TK" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"pubkey\":\"$PUB\"}" | grep -q "$PUB" || fail "公钥写入失败"

echo "== 7. 撤销后换票必须 401 =="
curl -s -X POST "$B/v1/device/revoke" -H 'authorization: Bearer smoke-token' -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\"}" >/dev/null
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/auth/ticket" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"device_secret\":\"$SEC\"}")
[ "$code" = "401" ] || fail "撤销后仍能换票（${code}）"

echo "== 8. 数据面路由语义 =="
code=$(curl -s -o /dev/null -w '%{http_code}' "$B/agent")
[ "$code" = "426" ] || fail "/agent 非 WS 应 426，实际 $code"
code=$(curl -s -o /dev/null -w '%{http_code}' "$B/c/dev_0123456789abcdef0123456789abcdef/v1/health")
[ "$code" = "502" ] || fail "/c/<dev> 无 agent 应 502，实际 $code"

echo "== 9. 数据面帧转发（模拟 agent 注册 → 经 /c/ 转发）=="
TUN=$(curl -s -X POST "$B/v1/device/register" -H 'authorization: Bearer smoke-token' -H 'content-type: application/json' -d '{"name":"tunnel"}')
TD=$(echo "$TUN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_id"])') || fail "隧道设备注册失败"
TS=$(echo "$TUN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_secret"])')
TT=$(curl -s -X POST "$B/v1/auth/ticket" -H 'content-type: application/json'     -d "{\"device_id\":\"$TD\",\"device_secret\":\"$TS\"}" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["ticket"])') || fail "隧道票据获取失败"

bun scripts/agent-emul.mjs "$PORT" "$TD" "$TT" >"$PERSIST/agent.log" 2>&1 &
EMU_PID=$!
disown "$EMU_PID" 2>/dev/null || true
sleep 3
grep -q REGISTERED "$PERSIST/agent.log" || fail "agent 未能注册：$(cat "$PERSIST/agent.log")"
OUT=$(curl -s "$B/c/$TD/v1/health")
echo "$OUT" | grep -q '"from":"emulated-agent"' || fail "隧道转发失败：$OUT"
kill "$EMU_PID" 2>/dev/null || true

echo
echo "apps/server 本地冒烟通过：控制面全链路（含撤销）+ 数据面路由语义 + 帧转发。"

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

[ -x "$WRANGLER" ] || { echo "缺少 wrangler：先在 apps/server 里 pnpm install" >&2; exit 1; }

echo "== 1. 建本地 D1 并导入 schema =="
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" --file=schema.sql >/dev/null 2>&1 \
    || fail "schema 导入失败"

# 数据面用 `TICKET_SECRET` 验票，控制面用 D1 的 `instance_key` 签票；本地把两者
# 设成同一把**固定**密钥，才能跑「签票 → 注册隧道」这条链（生产里对应
# `wrangler secret put TICKET_SECRET < ~/.pally/ipc.key`）。
SMOKE_KEY="1111111111111111111111111111111111111111111111111111111111111111"
"$WRANGLER" d1 execute pally-control --local --persist-to "$PERSIST" \
    --command "INSERT OR IGNORE INTO kv (k, v) VALUES ('instance_key', '$SMOKE_KEY')" >/dev/null 2>&1 \
    || fail "预置 instance_key 失败"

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

echo '== 4. 注册（这一步曾因 c.env.DB 为 undefined 全线 500）=='
REG=$(curl -s -X POST "$B/v1/device/register" -H 'content-type: application/json' -d '{"name":"smoke"}')
echo "$REG" | grep -q '"device_id"' || fail "注册失败：$REG"
DID=$(echo "$REG" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_id"])')
SEC=$(echo "$REG" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_secret"])')

echo "== 5. 列表 =="
curl -s "$B/v1/device/list" | python3 -c '
import sys, json
d = json.load(sys.stdin)["data"]
assert isinstance(d, list) and d, "列表为空"
assert any(x["id"].startswith("dev_") for x in d)
' || fail "列表不对"

echo "== 6. 换票 + 心跳 + 公钥 =="
T=$(curl -s -X POST "$B/v1/auth/ticket" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"device_secret\":\"$SEC\"}")
TK=$(echo "$T" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["ticket"])') || fail "换票失败：$T"
curl -s -X POST "$B/v1/device/heartbeat" -H "x-pally-token: $TK" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\"}" | grep -q '"last_seen"' || fail "心跳失败"
PUB=$(python3 -c 'print("a"*64)')
curl -s -X POST "$B/v1/device/pubkey" -H "x-pally-token: $TK" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"pubkey\":\"$PUB\"}" | grep -q "$PUB" || fail "公钥写入失败"

echo "== 7. 撤销后换票必须 401 =="
curl -s -X POST "$B/v1/device/revoke" -H "x-pally-token: $TK" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\"}" >/dev/null
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$B/v1/auth/ticket" -H 'content-type: application/json' \
    -d "{\"device_id\":\"$DID\",\"device_secret\":\"$SEC\"}")
[ "$code" = "401" ] || fail "撤销后仍能换票（$code）"

echo "== 8. 数据面路由语义 =="
code=$(curl -s -o /dev/null -w '%{http_code}' "$B/agent")
[ "$code" = "426" ] || fail "/agent 非 WS 应 426，实际 $code"
code=$(curl -s -o /dev/null -w '%{http_code}' "$B/c/dev_0123456789abcdef0123456789abcdef/v1/health")
[ "$code" = "502" ] || fail "/c/<dev> 无 agent 应 502，实际 $code"

echo "== 9. 数据面帧转发（模拟 agent 注册 → 经 /c/ 转发）=="
TUN=$(curl -s -X POST "$B/v1/device/register" -H 'content-type: application/json' -d '{"name":"tunnel"}')
TD=$(echo "$TUN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_id"])') || fail "隧道设备注册失败"
TS=$(echo "$TUN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["device_secret"])')
TT=$(curl -s -X POST "$B/v1/auth/ticket" -H 'content-type: application/json'     -d "{\"device_id\":\"$TD\",\"device_secret\":\"$TS\"}" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["ticket"])') || fail "隧道票据获取失败"

node scripts/agent-emul.mjs "$PORT" "$TD" "$TT" >"$PERSIST/agent.log" 2>&1 &
EMU_PID=$!
disown "$EMU_PID" 2>/dev/null || true
sleep 3
grep -q REGISTERED "$PERSIST/agent.log" || fail "agent 未能注册：$(cat "$PERSIST/agent.log")"
OUT=$(curl -s "$B/c/$TD/v1/health")
echo "$OUT" | grep -q '"from":"emulated-agent"' || fail "隧道转发失败：$OUT"
kill "$EMU_PID" 2>/dev/null || true

echo
echo "apps/server 本地冒烟通过：控制面全链路（含撤销）+ 数据面路由语义 + 帧转发。"
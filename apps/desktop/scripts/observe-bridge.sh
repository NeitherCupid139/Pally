#!/bin/bash
# 观察桌面壳的**真实 IPC 流量**（无屏幕时也能验证壳是否在轮询）。
#
# 做法：起一个记录日志的本地代理（`$PROXY_PORT` → CLI 端口），把 `~/.pally/ipc.json`
# 的 `addr` 指过去，再启动 `pally-desktop`；壳的每个请求都会打进日志。
#
# 为什么需要它：macOS 壳在无 GUI 会话（容器 / SSH / 无人值守）里不会出现可见窗口，
# 但**界面与桥仍然会运行**——只看窗口会误判成「没跑」。
#
# 用法：
#   apps/desktop/scripts/observe-bridge.sh [秒数，默认 12]
#   apps/desktop/scripts/observe-bridge.sh --assert [秒数]   # 断言模式：不满足即非零退出
#
# 断言模式（供本地门禁）检查两件事：
#   1) 首轮快照打到了 **十二段**（task/approval/mail/reminders/calendar/suggest/fed inbox/fed peers/resources/deliverables/account/connectors）；
#   2) 首轮之后进入静止 → 至少 3 次 sync 探测，且**没有**再出现全量列表请求
#      （否则说明「sync 探测驱动」退化成每轮全拉）。
# 前置：已 `cargo build` 出 `target/debug/{pally,pally-desktop}`。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd ../.. && pwd)"
ASSERT=0
if [ "${1:-}" = "--assert" ]; then ASSERT=1; shift; fi
SECS="${1:-12}"
CLI_PORT=8787
PROXY_PORT="${PALLY_PROXY_PORT:-8962}"
DATA="${PALLY_DATA_DIR:-${TMPDIR:-/tmp}/pally-observe}"
IPC="$HOME/.pally/ipc.json"
LOG="${TMPDIR:-/tmp}/pally-observe-proxy.log"

cleanup() {
    kill "${DESKTOP_PID:-}" 2>/dev/null || true
    kill "${PROXY_PID:-}" 2>/dev/null || true
    kill "${SERVE_PID:-}" 2>/dev/null || true
    if [ -n "${IPC_BACKUP:-}" ] && [ -f "$IPC_BACKUP" ]; then
        cp "$IPC_BACKUP" "$IPC"
        rm -f "$IPC_BACKUP"
    fi
}
trap cleanup EXIT

mkdir -p "$DATA"
rm -f "$LOG"
( cd "$ROOT" && env PALLY_SECRET_BACKEND=memory PALLY_DATA_DIR="$DATA" \
    PALLY_BIND="127.0.0.1:$CLI_PORT" ./target/debug/pally serve >/dev/null 2>&1 & echo $! > /tmp/pally-observe-serve.pid )
SERVE_PID=$(cat /tmp/pally-observe-serve.pid)
sleep 3

# 记录日志的本地代理
cat > "${TMPDIR:-/tmp}/pally-observe-proxy.py" <<'PY'
import http.server, urllib.request, time, os
UP = os.environ["UP"]
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _do(self):
        body = None
        n = int(self.headers.get('content-length') or 0)
        if n: body = self.rfile.read(n)
        req = urllib.request.Request(UP + self.path, data=body, method=self.command)
        for k, v in self.headers.items():
            if k.lower() not in ('host', 'content-length', 'connection'):
                req.add_header(k, v)
        try:
            with urllib.request.urlopen(req) as r: data, code = r.read(), r.status
        except urllib.error.HTTPError as e: data, code = e.read(), e.code
        print(f"{time.strftime('%H:%M:%S')} {self.command} {self.path} -> {code}", flush=True)
        self.send_response(code)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    do_GET = _do
    do_POST = _do
http.server.ThreadingHTTPServer(('127.0.0.1', int(os.environ["PORT"])), H).serve_forever()
PY
env UP="http://127.0.0.1:$CLI_PORT" PORT="$PROXY_PORT" \
    python3 "${TMPDIR:-/tmp}/pally-observe-proxy.py" > "$LOG" 2>&1 &
PROXY_PID=$!
disown "$PROXY_PID" 2>/dev/null || true
sleep 1

# 把发现文件指向代理
mkdir -p "$(dirname "$IPC")"
[ -f "$IPC" ] && { IPC_BACKUP="${TMPDIR:-/tmp}/pally-observe-ipc.json"; cp "$IPC" "$IPC_BACKUP"; }
python3 - "$DATA/ipc.json" "$IPC" "$PROXY_PORT" <<'PY'
import json, sys
src, dst, port = sys.argv[1], sys.argv[2], int(sys.argv[3])
d = json.load(open(src))
d["addr"] = f"127.0.0.1:{port}"
json.dump(d, open(dst, "w"))
PY

pkill -f pally-desktop 2>/dev/null || true   # 清掉陈旧实例：两个壳同时轮询会让日志出现重复请求
sleep 1
( cd "$ROOT" && ./target/debug/pally-desktop >/dev/null 2>&1 & echo $! > /tmp/pally-observe-desktop.pid )
DESKTOP_PID=$(cat /tmp/pally-observe-desktop.pid)
disown "$DESKTOP_PID" 2>/dev/null || true
sleep "$SECS"

echo "== 桌面壳的 IPC 请求（$SECS 秒内）=="
cat "$LOG"
echo
echo "判据：首轮应打出「sync 探测 + 十二段列表」，此后静止时**只有**"
echo "      \`GET /v1/sync/latest\`（每 2s 一拍）——这正是 P1.3 的设计。"

if [ "$ASSERT" = "1" ]; then
    missing=0
    for p in /v1/task/list /v1/approval/list /v1/connector/mail/list \
             /v1/connector/reminders/list /v1/connector/calendar/list \
             /v1/suggest/list /v1/federation/inbox /v1/federation/peers \
             /v1/resources /v1/deliverables /v1/account/session /v1/connectors; do
        if ! grep -q "GET $p" "$LOG"; then
            echo "FAIL: 首轮快照缺少 ${p}（桥没挂载或某段请求没发）" >&2
            missing=1
        fi
    done
    probes=$(grep -c "GET /v1/sync/latest" "$LOG" || true)
    if [ "$probes" -lt 3 ]; then
        echo "FAIL: 只观测到 $probes 次 sync 探测（期望 ≥3，2s 一拍）" >&2
        missing=1
    fi
    # 稳态判据：**最后一次全量请求之后**必须只剩探测，且至少 3 次。
    # （启动阶段允许若干次全量重建：新事件陆续到达、calendar 读取要几秒。）
    last_full=$(grep -nE "GET /v1/(task/list|approval/list|account/session|connectors|connector/|suggest/list|federation/|resources|deliverables)" \
        "$LOG" | tail -1 | cut -d: -f1 || true)
    probes_after=0
    if [ -n "$last_full" ]; then
        probes_after=$(tail -n "+$((last_full + 1))" "$LOG" \
            | grep -c "GET /v1/sync/latest" || true)
    fi
    if [ "$probes_after" -lt 3 ]; then
        echo "FAIL: 最后一次全量之后只观测到 $probes_after 次探测（期望 ≥3）——静止期未稳定" >&2
        missing=1
    fi
    if [ "$missing" = "1" ]; then exit 1; fi
    echo "ASSERT OK: 十二段齐全，静止期只有 sync 探测（$probes 次）"
fi
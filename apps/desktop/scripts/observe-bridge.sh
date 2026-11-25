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
#   1) 首轮快照打到了 **十三段**（task/approval/mail/reminders/calendar/suggest/fed inbox/fed peers/resources/deliverables/account/connectors/notifications）；
#   2) 首轮之后进入静止 → 至少 3 次 sync 探测，且**没有**再出现全量列表请求
#      （否则说明「sync 探测驱动」退化成每轮全拉）。
# 前置：已 `cargo build` 出 `target/debug/{pally,pally-desktop}`。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd ../.. && pwd)"
ASSERT=0
if [ "${1:-}" = "--assert" ]; then ASSERT=1; shift; fi
SECS="${1:-12}"
# CLI 端口：默认让内核分配（:0），避免与机器上已有的 `pally serve` 撞端口——
# 撞端口时新实例起不来，脚本会拿着**旧的** ipc.json 继续跑，断言必然全红。
CLI_PORT=0
PROXY_PORT="${PALLY_PROXY_PORT:-0}"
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
# 等 CLI 写出自己的 ipc.json（端口由内核分配，必须从文件里读）。
for _ in $(seq 1 40); do
    [ -f "$DATA/ipc.json" ] && break
    sleep 0.25
done
if [ ! -f "$DATA/ipc.json" ]; then
    echo "FAIL: pally serve 没写出 $DATA/ipc.json（端口冲突或启动失败）" >&2
    exit 1
fi
CLI_PORT=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['addr'].rsplit(':',1)[1])" "$DATA/ipc.json")

# 记录日志的本地代理
cat > "${TMPDIR:-/tmp}/pally-observe-proxy.py" <<'PY'
import http.server, urllib.request, time, os
import socketserver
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
server = None
# `HTTPServer.server_bind` 会做一次反向 DNS（getfqdn）——无 DNS 的环境里
# 这一步会卡住几十秒，代理根本来不及写端口文件。这里只做裸 bind。
class Server(http.server.ThreadingHTTPServer):
    def server_bind(self):
        socketserver.TCPServer.server_bind(self)
        host, port = self.server_address[:2]
        self.server_name = host
        self.server_port = port
server = Server(('127.0.0.1', int(os.environ["PORT"])), H)
with open(os.environ["PORT_FILE"], "w") as f:
    f.write(str(server.server_address[1]))
server.serve_forever()
PY
PORT_FILE="${TMPDIR:-/tmp}/pally-observe-proxy.port"
rm -f "$PORT_FILE"
env UP="http://127.0.0.1:$CLI_PORT" PORT="$PROXY_PORT" PORT_FILE="$PORT_FILE" \
    python3 "${TMPDIR:-/tmp}/pally-observe-proxy.py" > "$LOG" 2>&1 &
PROXY_PID=$!
disown "$PROXY_PID" 2>/dev/null || true
# 代理端口同样是内核分配（:0），避免撞上别的进程；端口写在文件里（stdout 会被缓冲）。
for _ in $(seq 1 40); do
    [ -s "$PORT_FILE" ] && break
    sleep 0.25
done
PROXY_PORT=$(cat "$PORT_FILE" 2>/dev/null || true)
if [ -z "$PROXY_PORT" ]; then
    echo "FAIL: 记录代理没起来（端口冲突？）" >&2
    exit 1
fi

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

# 单实例（apps/desktop/src/instance.rs）：上一轮残留的壳会占着 flock，
# 新起的壳只会「激活已有实例」而不启动桥——日志里就一条请求都没有。
# 断言前先清干净（pkill 已在上面执行，这里等它真正退出）。
for _ in 1 2 3 4 5 6 7 8 9 10; do
    pgrep -f pally-desktop >/dev/null 2>&1 || break
    sleep 0.5
done
sleep 1
( cd "$ROOT" && ./target/debug/pally-desktop >/dev/null 2>&1 & echo $! > /tmp/pally-observe-desktop.pid )
DESKTOP_PID=$(cat /tmp/pally-observe-desktop.pid)
disown "$DESKTOP_PID" 2>/dev/null || true
sleep "$SECS"

echo "== 桌面壳的 IPC 请求（$SECS 秒内）=="
cat "$LOG"
echo
echo "判据：首轮应打出「sync 探测 + 十三段列表」，此后静止时**只有**"
echo "      \`GET /v1/sync/latest\`（每 2s 一拍）——这正是 P1.3 的设计。"

if [ "$ASSERT" = "1" ]; then
    missing=0
    for p in /v1/task/list /v1/approval/list /v1/connector/mail/list \
             /v1/connector/reminders/list /v1/connector/calendar/list \
             /v1/suggest/list /v1/notifications/pending \
             /v1/federation/inbox /v1/federation/peers \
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
    last_full=$(grep -nE "GET /v1/(task/list|approval/list|account/session|connectors|connector/|suggest/list|notifications/pending|federation/|resources|deliverables)" \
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
    echo "ASSERT OK: 十三段齐全，静止期只有 sync 探测（$probes 次）"
fi
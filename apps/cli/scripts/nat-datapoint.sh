#!/usr/bin/env bash
# P3.3 采点：一条命令拿到「这个网络」的 NAT 分类，并打印可直接贴进
# docs/ROADMAP.md P3.3 / docs/ACCEPTANCE-RUNBOOK.md §5 的摘要（IP 全部脱敏）。
#
# 用法：
#   apps/cli/scripts/nat-datapoint.sh            # 按默认路由（开着代理 TUN 时测到的是代理隧道，会被标出）
#   apps/cli/scripts/nat-datapoint.sh en0        # 绑物理网卡：绕开代理 TUN，用真实解析器取 STUN 真实 IP
#
# 环境变量：PALLY（二进制路径，默认 target/debug/pally）、RESOLVER（真实解析器，默认 223.5.5.5）。
# 不写任何文件；原始 JSON 想留档自己重定向 `pally relay nat --json`。
set -euo pipefail

IFACE="${1:-}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
PALLY="${PALLY:-$ROOT/target/debug/pally}"
RESOLVER="${RESOLVER:-223.5.5.5}"
HOSTS=(stun.l.google.com:19302 stun1.l.google.com:19302 stun.cloudflare.com:3478 stun.miwifi.com:3478 stun.chat.bilibili.com:3478)

[[ -x "$PALLY" ]] || { echo "找不到 pally 二进制：${PALLY}（先 cargo build -p pally，或设 PALLY=）" >&2; exit 2; }

args=()
if [[ -n "$IFACE" ]]; then
  # 绑物理网卡时系统解析器可能返回 fake-IP（198.18/15），所以用显式解析器拿真实 IP。
  for hp in "${HOSTS[@]}"; do
    h="${hp%:*}"; p="${hp#*:}"
    ip="$(dig @"$RESOLVER" +short +time=3 "$h" A 2>/dev/null | grep -E '^[0-9]+\.' | head -1 || true)"
    [[ -n "$ip" ]] && args+=(--server "$ip:$p")
  done
  [[ ${#args[@]} -ge 4 ]] || { echo "经 $RESOLVER 只解析到 $(( ${#args[@]} / 2 )) 台 STUN，不够比较（≥2）" >&2; exit 3; }
  args+=(--interface "$IFACE")
fi

tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
# `${args[@]+"${args[@]}"}`：macOS 自带 bash 3.2 下空数组 + set -u 会报 unbound。
"$PALLY" relay nat ${args[@]+"${args[@]}"} --json > "$tmp"

python3 -I - "$tmp" "${IFACE:-默认路由}" <<'PY'
import json, sys, datetime
r = json.load(open(sys.argv[1], encoding="utf-8")); path = sys.argv[2]
ans = [s for s in r["servers"] if s["mapped"]]
ports = sorted({s["mapped"].rsplit(":", 1)[1] for s in ans})
rtts = sorted(round(s["rtt_ms"]) for s in ans)
label = {"no_nat": "无 NAT", "endpoint_independent": "锥形（EIM）",
         "address_dependent": "对称型（ADM/APDM）", "inconclusive": "无法判定"}[r["mapping"]]
tun = r["egress_looks_like_proxy_tun"]
print(f"日期        {datetime.date.today()}")
print(f"出口路径    {path}" + ("   ⚠ 出口落 198.18/15 = 代理 TUN 隧道，不是物理网络" if tun else ""))
print(f"应答        {len(ans)}/{len(r['servers'])}；映射端口种数 {len(ports)}；端口保持 {'是' if r['port_preserved'] else '否'}")
print(f"判定        {label}")
print(f"RTT(ms)     {rtts}")
print()
print("—— 可贴进 ROADMAP P3.3 / RUNBOOK §5 的一行 ——")
where = "经代理 TUN 隧道" if tun else (f"绑 {path}" if path != "默认路由" else "默认路由")
print(f"**{datetime.date.today()} 网络数据点**（{where}）：{label}——{len(ans)}/{len(r['servers'])} 应答，"
      f"映射端口 {len(ports)} 种{'（端口保持）' if r['port_preserved'] else ''}；RTT {min(rtts) if rtts else '-'}–{max(rtts) if rtts else '-'} ms。"
      + ("**此数据描述代理隧道，不代表物理网络。**" if tun else ""))
PY

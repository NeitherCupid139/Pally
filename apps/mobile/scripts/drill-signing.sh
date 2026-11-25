#!/bin/bash
# P1.9 设备端演练（模拟器）：签名下发 → 验签加载 → 吊销拒绝。
#
# 这是**可重复的实证**，不是一次性手工记录。判据（ROADMAP P1.9）：
# 「可下发一个非关键界面并成功吊销」。
#
# 步骤：
#   1. 生成 root/release 密钥 → certify → publish（签出 .nshpkg）
#   2. 把 root 公钥临时装进壳的信任根（Trust/trusted-roots.json）
#   3. 构建并装进模拟器，把 .nshpkg 放进 Application Support/Pally/packages/
#   4. 启动 → 断言日志出现「运行已验签下载包」
#   5. 生成吊销清单（序列 1，吊销 release key）→ 随包装进 Trust/
#   6. 重新构建启动 → 断言日志出现「revoked」且应用仍能启动（回退内置模块）
#   7. 还原被临时改动的跟踪文件，卸载测试 App
#
# 用法：apps/mobile/scripts/drill-signing.sh
# 前置：xcodegen、nsh（版本见 .nsh-version）、一个可用的 iOS 模拟器。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd ../.. && pwd)"
WORK="${TMPDIR:-/tmp}/pally-drill"
DEVICE="${PALLY_SIM:-iPhone 17}"
BUNDLE=dev.pally.Pally
ROOTS=Trust/trusted-roots.json

cleanup() {
    git -C "$ROOT" checkout -- apps/mobile/$ROOTS 2>/dev/null || true
    rm -f Trust/revocations.nshrevoke
    xcrun simctl uninstall "$DEVICE" "$BUNDLE" 2>/dev/null || true
}
trap cleanup EXIT

rm -rf "$WORK" && mkdir -p "$WORK"
echo "== 1. 密钥与签名包 =="
nsh keygen "$WORK/root" >/dev/null
nsh keygen "$WORK/release" >/dev/null
ROOT_PUB=$(cat "$WORK/root.pub")
nsh certify --root "$WORK/root.secret" --key "$WORK/release.pub" \
    --apps "dev.pally.*" --days 365 --out "$WORK/release.cert" >/dev/null
(cd "$ROOT" && nsh publish shared/ui --key "$WORK/release.secret" \
    --cert "$WORK/release.cert" --out "$WORK/pally.nshpkg" >/dev/null)
nsh verify "$WORK/pally.nshpkg" --root "$WORK/root.pub" >/dev/null
echo "   签出并验签通过：$(basename "$WORK/pally.nshpkg")"

echo "== 2. 临时信任根 =="
python3 - "$ROOTS" "$ROOT_PUB" <<'PY'
import json, sys
p, pub = sys.argv[1], sys.argv[2]
open(p, "w").write(json.dumps([pub], indent=2) + "\n")
PY

echo "== 3. 构建 + 安装 + 投放包 =="
xcodegen generate >/dev/null
build_and_install() {
    xcodebuild -project Pally.xcodeproj -scheme Pally -sdk iphonesimulator \
        -destination "platform=iOS Simulator,name=$DEVICE" -derivedDataPath build/DD \
        build 2>&1 | grep -q "BUILD SUCCEEDED"
    xcrun simctl terminate "$DEVICE" "$BUNDLE" >/dev/null 2>&1 || true
    xcrun simctl install "$DEVICE" build/DD/Build/Products/Debug-iphonesimulator/Pally.app
}
build_and_install
DATA=$(xcrun simctl get_app_container "$DEVICE" "$BUNDLE" data)
mkdir -p "$DATA/Library/Application Support/Pally/packages"
cp "$WORK/pally.nshpkg" "$DATA/Library/Application Support/Pally/packages/"

echo "== 4. 启动并断言「运行已验签下载包」=="
launch_and_log() {
    xcrun simctl launch "$DEVICE" "$BUNDLE" >/dev/null
    sleep 8
    xcrun simctl spawn "$DEVICE" log show --last 1m --predicate \
        'process == "Pally" AND eventMessage CONTAINS "pally:"' 2>/dev/null
}
LOG=$(launch_and_log)
if ! grep -q "运行已验签下载包" <<<"$LOG"; then
    echo "FAIL: 没有运行已验签下载包" >&2
    printf '%s\n' "$LOG" | tail -20 >&2
    exit 1
fi
echo "   OK: $(grep -o '运行已验签下载包.*' <<<"$LOG" | head -1)"

echo "== 5. 吊销清单（吊销 release key）=="
# 取 release key id：`nsh verify --root` 的输出里才有 "release key <id>"。
RELEASE_KEY=$(nsh verify "$WORK/pally.nshpkg" --root "$WORK/root.pub" \
    | grep -o 'release key [0-9a-f]*' | awk '{print $3}')
[ -n "$RELEASE_KEY" ] || { echo "FAIL: 取不到 release key id" >&2; exit 1; }
nsh revoke --root "$WORK/root.secret" --key "$RELEASE_KEY" \
    --sequence 1 --out Trust/revocations.nshrevoke >/dev/null
VERIFY_OUT=$(nsh verify "$WORK/pally.nshpkg" --root "$WORK/root.pub" \
    --revocations Trust/revocations.nshrevoke 2>&1 || true)
if grep -q "revoked" <<<"$VERIFY_OUT"; then
    echo "   已吊销 release key ${RELEASE_KEY}；离线验签拒绝该包"
else
    echo "FAIL: 吊销清单没有生效（离线验签仍通过）：$VERIFY_OUT" >&2
    exit 1
fi

echo "== 6. 重新构建启动并断言拒绝 =="
build_and_install
LOG=$(launch_and_log)
if ! grep -q "revoked" <<<"$LOG"; then
    echo "FAIL: 吊销后仍加载了包（或未记录拒绝原因）" >&2
    printf '%s\n' "$LOG" | tail -20 >&2
    exit 1
fi
echo "   OK: $(grep -o '下载包验签/打开失败.*' <<<"$LOG" | head -1)"

echo
echo "P1.9 设备端演练通过：可下发 → 可验签加载 → 可吊销拒绝（应用回退内置模块，不崩）。"
echo "边界：在**模拟器**上完成；真机的装包/吊销演练仍需人工（同一套代码路径）。"
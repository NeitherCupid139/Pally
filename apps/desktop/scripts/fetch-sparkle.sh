#!/bin/sh
# 下载并解压固定版本的 Sparkle 2（ADR-0028）。产物在 apps/desktop/vendor/，
# 不入库；发布构建前必须先跑本脚本（build.rs 检测到 framework 才链接）。
set -eu
cd "$(dirname "$0")/.."

VERSION="2.6.4"
SHA256="50612a06038abc931f16011d7903b8326a362c1074dabccb718404ce8e585f0b"
URL="https://github.com/sparkle-project/Sparkle/releases/download/${VERSION}/Sparkle-${VERSION}.tar.xz"
TMP="${TMPDIR:-/tmp}/Sparkle-${VERSION}.tar.xz"
DEST="vendor"

mkdir -p "$DEST"
if [ ! -f "$TMP" ]; then
    echo "下载 Sparkle ${VERSION}…"
    curl -fL "$URL" -o "$TMP"
fi
echo "${SHA256}  ${TMP}" | shasum -a 256 -c -

rm -rf "$DEST/Sparkle.framework" "$DEST/bin"
tar -xf "$TMP" -C "$DEST" Sparkle.framework
mkdir -p "$DEST/bin"
tar -xf "$TMP" -C "$DEST" ./bin/sign_update ./bin/generate_appcast 2>/dev/null \
    || tar -xf "$TMP" -C "$DEST" bin/sign_update bin/generate_appcast

echo "Sparkle ${VERSION} 已就位：$PWD/$DEST"

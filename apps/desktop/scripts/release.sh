#!/bin/sh
# 桌面发布链（ADR-0028）：构建 → .app → 签名 → 公证 → 更新包 → appcast。
#
# 必需：
#   PALLY_CODESIGN_IDENTITY   Developer ID Application 证书名
# 真机升级验收还需要：
#   PALLY_NOTARY_PROFILE      notarytool keychain profile
#   PALLY_UPDATE_ARCHIVE_URL  更新包的公网 URL（写进 appcast）
#   SPARKLE_ED_PRIVATE_KEY_FILE  Sparkle EdDSA 私钥文件（或 Keychain 默认 ed25519）
set -eu
cd "$(dirname "$0")/.."

: "${PALLY_CODESIGN_IDENTITY:?set PALLY_CODESIGN_IDENTITY}"
version=$(sed -n 's/^version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' Cargo.toml | head -n1)
build="${PALLY_BUILD_NUMBER:-1}"

[ -f vendor/Sparkle.framework/Versions/B/Sparkle ] || {
    echo "missing Sparkle.framework - run scripts/fetch-sparkle.sh" >&2
    exit 1
}

echo "== build =="
( cd ../.. && cargo build --release -p pally-desktop )
./make-app.sh release

echo "== notarize =="
app="build/Pally.app"
zip="build/Pally-${version}.zip"
ditto -c -k --keepParent "$app" "$zip"
if [ -n "${PALLY_NOTARY_PROFILE:-}" ]; then
    xcrun notarytool submit "$zip" --keychain-profile "$PALLY_NOTARY_PROFILE" --wait
    xcrun stapler staple "$app"
    rm -f "$zip"
    ditto -c -k --keepParent "$app" "$zip"
else
    echo "PALLY_NOTARY_PROFILE 未设置：跳过公证（仅本地/内部分发）"
fi

echo "== sparkle signature =="
if [ -n "${SPARKLE_ED_PRIVATE_KEY_FILE:-}" ]; then
    sig=$(vendor/bin/sign_update -p --ed-key-file "$SPARKLE_ED_PRIVATE_KEY_FILE" "$zip")
else
    sig=$(vendor/bin/sign_update -p "$zip")
fi
len=$(stat -f%z "$zip")

if [ -n "${PALLY_UPDATE_ARCHIVE_URL:-}" ]; then
    python3 scripts/make-appcast.py \
        --version "$version" --build "$build" \
        --url "$PALLY_UPDATE_ARCHIVE_URL" \
        --signature "$sig" --length "$len" \
        --out build/appcast.xml
    echo "appcast: build/appcast.xml"
else
    echo "PALLY_UPDATE_ARCHIVE_URL 未设置：只产出签名"
    echo "signature: $sig"
    echo "length: $len"
fi

echo "完成：$PWD/$zip"

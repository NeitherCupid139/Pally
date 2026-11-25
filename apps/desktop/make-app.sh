#!/bin/sh
# 把 cargo 产物包成最小的 Pally.app（P0.10：首方模块已嵌在二进制里，Resources 为空）。
# 用法: ./make-app.sh [debug|release]   （默认 release）
set -eu
cd "$(dirname "$0")"

profile="${1:-release}"
case "$profile" in
    debug | release) ;;
    *) echo "usage: ./make-app.sh [debug|release]" >&2; exit 2 ;;
esac

app="build/Pally.app"

# 版本单一真源：Cargo.toml。Info.plist 里不再写死（旧值 0.3.0 与 Cargo 0.3.1 漂移过）。
version=$(sed -n 's/^version[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' Cargo.toml | head -n1)
[ -n "$version" ] || { echo "cannot read version from Cargo.toml" >&2; exit 1; }

# cargo 工作区的产物在仓库根 target/（共享），成员本地 target/ 只在单独构建时才有。
if [ -x "target/$profile/pally-desktop" ]; then
    bin="target/$profile/pally-desktop"
elif [ -x "../../target/$profile/pally-desktop" ]; then
    bin="../../target/$profile/pally-desktop"
else
    echo "missing pally-desktop ($profile) - run: cargo build" >&2
    exit 1
fi

rm -rf "$app"
mkdir -p "$app/Contents/MacOS"
cp "$bin" "$app/Contents/MacOS/pally-desktop"
# 模块字节码已内嵌，但 Image 的 `asset:/…` 与签名包信任材料仍是真实目录：
# 必须放在可执行文件旁（main.rs 的 asset_dir() / packages.rs 的 trust_dir() 先找这里）。
[ -d assets ] || { echo "missing apps/desktop/assets - run cargo build first" >&2; exit 1; }
cp -R assets "$app/Contents/MacOS/assets"
cp -R trust  "$app/Contents/MacOS/trust"

# 应用更新（ADR-0028）：有 vendor 就把 framework 放进 Contents/Frameworks；
# build.rs 已按 @executable_path/../Frameworks 写 rpath。
if [ -d vendor/Sparkle.framework ]; then
    mkdir -p "$app/Contents/Frameworks"
    cp -R vendor/Sparkle.framework "$app/Contents/Frameworks/"
fi

sparkle_feed="${PALLY_UPDATE_FEED_URL:-}"
sparkle_key="${PALLY_SPARKLE_PUBLIC_KEY:-}"
sparkle_plist=""
if [ -n "$sparkle_feed" ] && [ -n "$sparkle_key" ]; then
    sparkle_plist="    <key>SUFeedURL</key>                <string>${sparkle_feed}</string>
    <key>SUPublicEDKey</key>              <string>${sparkle_key}</string>
    <key>SUEnableAutomaticChecks</key>    <true/>
    <key>SUScheduledCheckInterval</key>   <integer>86400</integer>"
fi
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key>                 <string>Pally</string>
    <key>CFBundleDisplayName</key>          <string>Pally</string>
    <key>CFBundleIdentifier</key>           <string>dev.pally.desktop</string>
    <key>CFBundleExecutable</key>           <string>pally-desktop</string>
    <key>CFBundlePackageType</key>          <string>APPL</string>
    <key>CFBundleShortVersionString</key>   <string>${version}</string>
    <key>CFBundleVersion</key>              <string>${PALLY_BUILD_NUMBER:-1}</string>
    <key>LSMinimumSystemVersion</key>       <string>14.0</string>
    <key>NSPrincipalClass</key>             <string>NSApplication</string>
    <key>NSHighResolutionCapable</key>      <true/>
    <!-- 位置（ADR-0043）：`location_current` 工具经宿主原生取一次位，系统弹的
         授权框文案就是这句；没有它 CoreLocation 直接不给授权。 -->
    <key>NSLocationWhenInUseUsageDescription</key>
    <string>用于在助理需要时取一次当前位置（天气 / 附近 / 路线等）；坐标只发给你自己的 Pally。</string>
    <!-- 语音输入：使用系统麦克风与语音识别将语音转为对话文字。 -->
    <key>NSMicrophoneUsageDescription</key>
    <string>用于语音输入，将你说的话转为文字发送给助理。</string>
    <key>NSSpeechRecognitionUsageDescription</key>
    <string>用于语音输入，通过系统语音识别将你说的话转为文字。</string>
${sparkle_plist}
</dict>
</plist>
PLIST

# 可选签名：本地开发默认不签；发布链传 PALLY_CODESIGN_IDENTITY。
if [ -n "${PALLY_CODESIGN_IDENTITY:-}" ]; then
    if [ -d "$app/Contents/Frameworks/Sparkle.framework" ]; then
        codesign --force --deep --options runtime \
            --sign "$PALLY_CODESIGN_IDENTITY" "$app/Contents/Frameworks/Sparkle.framework"
    fi
    codesign --force --options runtime --sign "$PALLY_CODESIGN_IDENTITY" "$app"
fi

echo "打包完成: $PWD/$app"

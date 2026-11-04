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
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleName</key>                 <string>Pally</string>
    <key>CFBundleDisplayName</key>          <string>Pally</string>
    <key>CFBundleIdentifier</key>           <string>dev.pally.desktop</string>
    <key>CFBundleExecutable</key>           <string>pally-desktop</string>
    <key>CFBundlePackageType</key>          <string>APPL</string>
    <key>CFBundleShortVersionString</key>   <string>0.3.0</string>
    <key>CFBundleVersion</key>              <string>1</string>
    <key>LSMinimumSystemVersion</key>       <string>14.0</string>
    <key>NSPrincipalClass</key>             <string>NSApplication</string>
    <key>NSHighResolutionCapable</key>      <true/>
</dict>
</plist>
PLIST

echo "打包完成: $PWD/$app"

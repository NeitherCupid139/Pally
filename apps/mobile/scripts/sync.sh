#!/bin/sh
# 准备 iOS 壳的两个外部产物（都是生成物，不入库）：
#   1. NativeShell.xcframework  <- NSH 同版本 release 的 nsh-embed-ios.zip
#      （0.5 起 `nsh component add ios` 只装 runtime/ios，不含 XCFramework）
#   2. shared/ui 的构建产物      -> Pally/nsh/（随包内置的应用资源）
# 跑完再执行: xcodegen generate && xcodebuild ...
set -eu
cd "$(dirname "$0")/.."

# 版本单一真源：仓库根 `.nsh-version`（apps/desktop/build.rs 同读这份）。读不到
# 时回落字面量，保证脚本在残缺 checkout 里也能跑。
NSH_VERSION=$(cat ../../.nsh-version 2>/dev/null || echo 0.5.0)
# SDK 布局：解压 `nsh-embed-ios.zip` 后把 `embed/ios` 放到 `~/.nsh/embed/ios`；
# 也支持 `PALLY_NSH_EMBED` 显式指定，以及旧 Homebrew 的 `libexec/embed/ios`。
if [ -n "${PALLY_NSH_EMBED:-}" ]; then
    embed="$PALLY_NSH_EMBED"
elif [ -d "$HOME/.nsh/embed/ios" ]; then
    embed="$HOME/.nsh/embed/ios"
else
    embed="$(brew --cellar)/nsh/$NSH_VERSION/libexec/embed/ios"
fi

if [ ! -d "$embed/NativeShell.xcframework" ]; then
    echo "NativeShell.xcframework 不存在：$embed" >&2
    echo "请下载同版本 release 的 nsh-embed-ios.zip，解压到 ~/.nsh/embed/ios（0.5 的 component add ios 只装运行器）；" >&2
    echo "或用 PALLY_NSH_EMBED 指向解压后的 embed/ios 目录（见 docs/TECH_STACK.md §8）" >&2
    exit 1
fi

mkdir -p Frameworks
rm -rf Frameworks/NativeShell.xcframework
cp -R "$embed/NativeShell.xcframework" Frameworks/

# 首方模块随包内置：构建产物作为资源进 .app，不走签名下载
nsh build ../../shared/ui --release --out Pally/nsh

# 组件画廊（Layer 3）：独立 app，同样随包内置；从主界面「组件」入口打开
nsh build ../gallery --release --out Pally/nsh-gallery

# 宿主能力授予 JSON 单源：与 apps/desktop/src/main.rs 的 include_str! 同一份，
# 拷进 Pally 资源由 HomeViewController 读取（两端的 grant 永远一致）。
cp ../../shared/host-capabilities.json Pally/host-capabilities.json

echo "sync 完成: Frameworks/NativeShell.xcframework + Pally/nsh/ + Pally/nsh-gallery/ + Pally/host-capabilities.json"

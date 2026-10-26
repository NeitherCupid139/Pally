#!/bin/sh
# 准备 iOS 壳的两个外部产物（都是生成物，不入库）：
#   1. NativeShell.xcframework  <- brew 安装的 nsh（版本锁 NSH_VERSION）
#   2. shared/ui 的构建产物      -> Pally/nsh/（随包内置的应用资源）
# 跑完再执行: xcodegen generate && xcodebuild ...
set -eu
cd "$(dirname "$0")/.."

NSH_VERSION=0.3.0
# 发行包布局：0.2.0 起是 `~/.nsh/embed/ios`（install.sh 安装到 ~/.nsh）；
# 0.1.1 是 Homebrew 的 `$(brew --cellar)/nsh/<ver>/libexec/embed/ios`。
if [ -n "${PALLY_NSH_EMBED:-}" ]; then
    embed="$PALLY_NSH_EMBED"
elif [ -d "$HOME/.nsh/embed/ios" ]; then
    embed="$HOME/.nsh/embed/ios"
else
    embed="$(brew --cellar)/nsh/$NSH_VERSION/libexec/embed/ios"
fi

if [ ! -d "$embed/NativeShell.xcframework" ]; then
    echo "NativeShell.xcframework 不存在：$embed" >&2
    echo "先装锁版本的 nsh（curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v$NSH_VERSION sh），" >&2
    echo "或用 PALLY_NSH_EMBED 指向 embed/ios 目录（见 docs/TECH_STACK.md §8）" >&2
    exit 1
fi

mkdir -p Frameworks
rm -rf Frameworks/NativeShell.xcframework
cp -R "$embed/NativeShell.xcframework" Frameworks/

# 首方模块随包内置：构建产物作为资源进 .app，不走签名下载
nsh build ../../shared/ui --release --out Pally/nsh

# 组件画廊（Layer 3）：独立 app，同样随包内置；从主界面「组件」入口打开
nsh build ../components --release --out Pally/nsh-gallery

echo "sync 完成: Frameworks/NativeShell.xcframework + Pally/nsh/ + Pally/nsh-gallery/"

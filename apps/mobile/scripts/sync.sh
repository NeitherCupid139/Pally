#!/bin/sh
# 准备 iOS 壳的两个外部产物（都是生成物，不入库）：
#   1. NativeShell.xcframework  <- brew 安装的 nsh（版本锁 NSH_VERSION）
#   2. shared/ui 的构建产物      -> Pally/nsh/（随包内置的应用资源）
# 跑完再执行: xcodegen generate && xcodebuild ...
set -eu
cd "$(dirname "$0")/.."

NSH_VERSION=0.1.1
embed="${PALLY_NSH_EMBED:-$(brew --cellar)/nsh/$NSH_VERSION/libexec/embed/ios}"

if [ ! -d "$embed/NativeShell.xcframework" ]; then
    echo "NativeShell.xcframework 不存在：$embed" >&2
    echo "先安装锁版本的 nsh（brew install nsh@$NSH_VERSION 或 brew install nsh），" >&2
    echo "或用 PALLY_NSH_EMBED 指向 embed/ios 目录（见 docs/SPEC-TECH-STACK.md SS8）" >&2
    exit 1
fi

mkdir -p Frameworks
rm -rf Frameworks/NativeShell.xcframework
cp -R "$embed/NativeShell.xcframework" Frameworks/

# 首方模块随包内置：构建产物作为资源进 .app，不走签名下载
nsh build ../../shared/ui --release --out Pally/nsh

echo "sync 完成: Frameworks/NativeShell.xcframework + Pally/nsh/"

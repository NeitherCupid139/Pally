#!/usr/bin/env bash
# [INPUT]: 依赖 nsgo CLI 与仓库根 main.go 的 PALLY_GALLERY=1 入口
# [OUTPUT]: 启动 Pally 组件画廊开发会话（仓库根原生 TSX 热更新）
# [POS]: scripts/ 下的画廊启动脚本，从仓库根以 PALLY_GALLERY=1 启动 nsgo dev。
# [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
set -euo pipefail

cd "$(dirname "$0")/.."
exec env PALLY_GALLERY=1 nsgo dev "$@"

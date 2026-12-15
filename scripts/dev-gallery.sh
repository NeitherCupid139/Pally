#!/usr/bin/env bash
# [INPUT]: 依赖 nsgo CLI 与 :gallery 源码项目
# [OUTPUT]: 启动 Pally 组件画廊开发会话
# [POS]: scripts/ 下的画廊启动脚本，从仓库根转发所有参数给 nsgo dev :gallery。
# [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
set -euo pipefail

cd "$(dirname "$0")/.."
exec nsgo dev :gallery "$@"

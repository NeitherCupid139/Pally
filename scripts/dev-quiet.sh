#!/usr/bin/env bash
# [INPUT]: 依赖 nsgo CLI 与 :quiet 源码项目
# [OUTPUT]: 启动 Pally Quiet 编辑器复刻开发会话
# [POS]: scripts/ 下的 Quiet 复刻页启动脚本，从仓库根转发所有参数给 nsgo dev :quiet。
# [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
set -euo pipefail

cd "$(dirname "$0")/.."
exec nsgo dev :quiet "$@"

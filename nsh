#!/usr/bin/env bash
# ==============================================================================
# Pally NSH Workspace Command Router & Runner
#
# 在 Pally 仓库中统一扩展 nsh 命令，将 desktop、cli 等非纯 TSX 目标智能路由至
# 对应的 Cargo 与环境命令，同时完全保留并透传系统 NativeShell 的所有原生能力。
#
# 用法：
#   nsh run desktop [args...]         运行 macOS 桌面壳 (apps/desktop)
#   nsh run cli [args...]             运行 Agent CLI 运行时 (apps/cli)
#   nsh run serve [args...]           启动 CLI 本地 IPC 监听服务 (快捷方式)
#   nsh run ui [args...]              在开发宿主中运行主应用界面 (shared/ui)
#   nsh run gallery [args...]         在开发宿主中运行组件画廊 (apps/gallery)
#
# 辅助与检查：
#   nsh check [cli|desktop|ui|gallery|all] 编译与类型检查
#   nsh build [cli|desktop|ui|gallery]     构建目标
#   nsh test [cli|gallery|all]             运行测试
#   nsh setup                              一键将 nsh 路由函数配置进 ~/.zshrc
#   nsh <other...>                         原样透传给 NativeShell (nsh.dev)
# ==============================================================================

set -eo pipefail

# 1. 查找并锁定仓库根目录
if git rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git rev-parse --show-toplevel)"
else
  REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

# 2. 寻找真实的系统 NSH 可执行文件 (优先锁定 0.3.0)
resolve_real_nsh() {
  if [ -n "$NSH_BIN" ] && [ -x "$NSH_BIN" ]; then
    echo "$NSH_BIN"
    return 0
  fi
  if [ -n "$NSH" ] && [ -x "$NSH" ] && [ "$NSH" != "$REPO_ROOT/nsh" ]; then
    echo "$NSH"
    return 0
  fi
  if [ -x "$HOME/.nsh/bin/nsh" ]; then
    echo "$HOME/.nsh/bin/nsh"
    return 0
  fi
  local found
  found="$(which -a nsh 2>/dev/null | grep -v "^$REPO_ROOT/nsh$" | head -n 1 || true)"
  if [ -n "$found" ] && [ -x "$found" ]; then
    echo "$found"
    return 0
  fi
  if [ -x "/opt/homebrew/bin/nsh" ]; then
    echo "/opt/homebrew/bin/nsh"
    return 0
  fi
  echo "nsh"
}

REAL_NSH="$(resolve_real_nsh)"

# 3. 安装 shell 拦截函数到 ~/.zshrc
setup_zsh() {
  local zshrc="$HOME/.zshrc"
  local marker="# >>> Pally NSH workspace router >>>"
  if [ -f "$zshrc" ] && grep -q "$marker" "$zshrc"; then
    echo "✓ ~/.zshrc 已配置 Pally nsh 路由函数，无需重复添加。"
    echo "→ 若当前终端尚未生效，请执行：source ~/.zshrc"
    return 0
  fi

  cat >> "$zshrc" << 'EOF'

# >>> Pally NSH workspace router >>>
nsh() {
  local git_root
  git_root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  if [ -n "$git_root" ] && [ -x "$git_root/nsh" ]; then
    "$git_root/nsh" "$@"
  else
    command nsh "$@"
  fi
}
# <<< Pally NSH workspace router <<<
EOF
  echo "✓ 已成功将 nsh 路由函数写入 ~/.zshrc！"
  echo "→ 请执行以下命令让当前终端立即生效："
  echo "    source ~/.zshrc"
}

# 4. 路由处理
case "$1" in
  setup|--setup|--install-alias)
    setup_zsh
    exit 0
    ;;

  run)
    shift
    target="$1"
    case "$target" in
      desktop)
        shift
        cargo_args=()
        bin_args=()
        seen_dash_dash=false

        for arg in "$@"; do
          if [ "$seen_dash_dash" = true ]; then
            bin_args+=("$arg")
          elif [ "$arg" = "--" ]; then
            seen_dash_dash=true
          elif [ "$arg" = "--release" ] || [ "$arg" = "-r" ] || [[ "$arg" == --features* ]]; then
            cargo_args+=("$arg")
          else
            bin_args+=("$arg")
          fi
        done

        echo "🚀 启动 Pally 桌面宿主壳 (apps/desktop)..."
        if [ ${#bin_args[@]} -gt 0 ]; then
          exec cargo run --manifest-path "$REPO_ROOT/apps/desktop/Cargo.toml" "${cargo_args[@]}" -- "${bin_args[@]}"
        else
          exec cargo run --manifest-path "$REPO_ROOT/apps/desktop/Cargo.toml" "${cargo_args[@]}"
        fi
        ;;

      cli)
        shift
        cargo_args=()
        bin_args=()
        seen_dash_dash=false

        for arg in "$@"; do
          if [ "$seen_dash_dash" = true ]; then
            bin_args+=("$arg")
          elif [ "$arg" = "--" ]; then
            seen_dash_dash=true
          elif [ "$arg" = "--release" ] || [ "$arg" = "-r" ] || [[ "$arg" == --features* ]]; then
            cargo_args+=("$arg")
          else
            bin_args+=("$arg")
          fi
        done

        if [ ${#bin_args[@]} -gt 0 ]; then
          exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "${cargo_args[@]}" -- "${bin_args[@]}"
        else
          exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "${cargo_args[@]}"
        fi
        ;;

      serve)
        shift
        echo "🌐 启动 Pally CLI 本地 IPC 监听 (apps/cli serve)..."
        exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" -- serve "$@"
        ;;

      ui)
        shift
        echo "📱 启动 shared/ui 界面开发宿主..."
        exec "$REAL_NSH" run "$REPO_ROOT/shared/ui" "$@"
        ;;

      gallery)
        shift
        echo "🎨 启动 apps/gallery 组件画廊..."
        exec "$REAL_NSH" run "$REPO_ROOT/apps/gallery" "$@"
        ;;

      *)
        exec "$REAL_NSH" run "$target" "$@"
        ;;
    esac
    ;;

  check)
    shift
    target="$1"
    case "$target" in
      cli)
        echo "🔍 [1/1] 检查 apps/cli (cargo clippy & check)..."
        (cd "$REPO_ROOT/apps/cli" && cargo clippy && cargo check)
        ;;
      desktop)
        echo "🔍 [1/1] 检查 apps/desktop (cargo check)..."
        (cd "$REPO_ROOT/apps/desktop" && cargo check)
        ;;
      ui)
        echo "🔍 [1/1] 检查 shared/ui (nsh check)..."
        (cd "$REPO_ROOT/shared/ui" && "$REAL_NSH" check)
        ;;
      gallery)
        echo "🔍 [1/1] 检查 apps/gallery (nsh check)..."
        (cd "$REPO_ROOT/apps/gallery" && "$REAL_NSH" check)
        ;;
      all)
        echo "🔍 === 开始全面检查 (PR Checklist) ==="
        echo "1. apps/cli..."
        (cd "$REPO_ROOT/apps/cli" && cargo clippy && cargo check)
        echo "2. apps/desktop..."
        (cd "$REPO_ROOT/apps/desktop" && cargo check)
        echo "3. shared/ui..."
        (cd "$REPO_ROOT/shared/ui" && "$REAL_NSH" check)
        echo "4. apps/gallery..."
        (cd "$REPO_ROOT/apps/gallery" && "$REAL_NSH" check)
        echo "✓ 全部检查通过！"
        ;;
      *)
        exec "$REAL_NSH" check "$target" "$@"
        ;;
    esac
    ;;

  build)
    shift
    target="$1"
    case "$target" in
      cli)
        shift
        exec cargo build --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "$@"
        ;;
      desktop)
        shift
        exec cargo build --manifest-path "$REPO_ROOT/apps/desktop/Cargo.toml" "$@"
        ;;
      ui)
        shift
        exec "$REAL_NSH" build "$REPO_ROOT/shared/ui" "$@"
        ;;
      gallery)
        shift
        exec "$REAL_NSH" build "$REPO_ROOT/apps/gallery" "$@"
        ;;
      *)
        exec "$REAL_NSH" build "$target" "$@"
        ;;
    esac
    ;;

  test)
    shift
    target="$1"
    case "$target" in
      cli)
        shift
        exec cargo test --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "$@"
        ;;
      gallery)
        shift
        exec "$REAL_NSH" test "$REPO_ROOT/apps/gallery" "$@"
        ;;
      all)
        echo "🧪 [1/2] 运行 CLI 单元测试..."
        cargo test --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml"
        echo "🧪 [2/2] 运行画廊无头测试..."
        "$REAL_NSH" test "$REPO_ROOT/apps/gallery"
        echo "✓ 测试完毕！"
        ;;
      *)
        exec "$REAL_NSH" test "$target" "$@"
        ;;
    esac
    ;;

  *)
    # 其它所有命令透传系统 NativeShell nsh CLI
    exec "$REAL_NSH" "$@"
    ;;
esac

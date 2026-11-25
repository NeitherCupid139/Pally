#!/usr/bin/env bash
# ==============================================================================
# Pally NSH Workspace Command Router & Runner
#
# 在 Pally 仓库中统一扩展 nsh 命令，将 desktop、cli 等非纯 TSX 目标智能路由至
# 对应的 Cargo 与环境命令，同时完全保留并透传系统 NativeShell 的所有原生能力。
#
# 用法（与 apps/ 目录 1:1 对应，彻底消除歧义）：
#   nsh run cli                       启动本地后端 = pally serve（Rust，业务真源）
#   nsh run cli <子命令…>             运行 CLI 子命令（如 nsh run cli task list）
#   nsh run dev [target] [args...]    以开发模式运行（默认 desktop；指向本地 server）
#   nsh run server [args...]          启动云端中转 = Hono (apps/server, wrangler dev)
#   nsh run desktop [args...]         运行 macOS 桌面壳 (apps/desktop)
#   nsh run ui [args...]              在开发宿主中运行主应用界面 (shared/ui)
#   nsh run gallery [args...]         在开发宿主中运行组件画廊 (apps/gallery)
#
# 辅助与检查：
#   nsh check [cli|server|desktop|ui|gallery|all] 编译与类型检查
#   nsh build [cli|desktop|ui|gallery]            构建目标
#   nsh test [cli|server|gallery|all]             运行测试
#   nsh setup                                     一键将 nsh 路由函数配置进 ~/.zshrc
#   nsh <other...>                                原样透传给 NativeShell (nsh.dev)
# ==============================================================================

set -eo pipefail

# 1. 查找并锁定仓库根目录
if git rev-parse --show-toplevel >/dev/null 2>&1; then
  REPO_ROOT="$(git rev-parse --show-toplevel)"
else
  REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

# 2. 寻找真实的系统 NSH 可执行文件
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
show_help() {
  cat << 'EOF'
==============================================================================
Pally NSH Workspace Command Router (nsh.dev)
==============================================================================

目标运行（与 apps/ 目录 1:1 对应，消除前后端与中转歧义）：
  nsh run cli [args...]             启动本地 Rust Agent 运行时 (pally serve)
                                    或执行 CLI 子命令 (如 nsh run cli task list)
  nsh run dev [target] [args...]    以开发模式运行（默认 desktop；指向本地 server）
  nsh run server [args...]          启动云端中转层 (apps/server, Hono on Workers)
  nsh run desktop [args...]         运行 macOS 桌面宿主壳 (apps/desktop)
  nsh run ui [args...]              在开发宿主中运行主应用界面 (shared/ui)
  nsh run gallery [args...]         在开发宿主中运行组件画廊 (apps/gallery)

辅助与检查：
  nsh check [cli|server|desktop|ui|gallery|all]  编译与类型检查
  nsh build [cli|desktop|ui|gallery]             构建目标产物
  nsh test [cli|server|gallery|all]              运行测试与冒烟
  nsh setup                                      一键配置 ~/.zshrc 路由函数

口径约定（消除歧义）：
  - 本地 Agent (Rust, 业务真源) ：nsh run cli
  - 云端中转 (Hono, 身份与转发) ：nsh run server
  - 其他原生 nsh 命令直接原样透传 NativeShell。
EOF
}

case "$1" in
  ""|help|--help|-h)
    show_help
    exit 0
    ;;

  setup|--setup|--install-alias)
    setup_zsh
    exit 0
    ;;

  run)
    shift
    # 服务地址由路由器统一决定：dev → 本地 wrangler dev；默认 → 已部署 Cloudflare Worker。
    # 这里显式覆盖环境变量，优先级高于 ~/.pally/.env 与 config.toml，保证同一条命令的语义稳定。
    if [ "$1" = "dev" ]; then
      shift
      export PALLY_ACCOUNT_URL="http://localhost:8787"
      export PALLY_RELAY_URL="ws://localhost:8787"
      echo "🔧 开发模式：账户 / Relay 指向 http://localhost:8787"
      if [ -z "$1" ]; then
        set -- desktop
      fi
    else
      export PALLY_ACCOUNT_URL="https://pally-server.2694674113.workers.dev"
      # 本地默认只走 loopback IPC，不强制连接云端 Relay（避免纯本地对话空耗资源）；
      # 需要手机/异地远程访问时，可显式设置 PALLY_RELAY_URL 或传 `--relay <url>`。
    fi
    target="$1"
    case "$target" in
      ""|help|--help|-h)
        cat << 'EOF'
用法：nsh run <target> [args...]

目标列表（与 apps/ 目录 1:1 对应，消除歧义）：
  cli       启动本地 Rust Agent 运行时 (无参启动 pally serve，有参透传子命令)
  dev       以开发模式运行目标（默认 desktop），账户 / Relay 指向本地 server
  server    启动云端中转层 (apps/server, Hono on Workers → wrangler dev)
  desktop   运行 macOS 桌面宿主壳 (apps/desktop)
  ui        在开发宿主中运行主应用界面 (shared/ui)
  gallery   在开发宿主中运行组件画廊 (apps/gallery)

口径约定：
  - nsh run cli    → 本地 Rust Agent（业务真源，无参等价 pally serve）
  - nsh run server → 云端 Hono 中转（apps/server，仅做转发与身份，不做业务决策）
  - nsh run dev    → 本地 server；不带 dev → 已部署的 Cloudflare Worker
EOF
        exit 0
        ;;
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
          # 带子命令：`nsh run cli task list` = `pally task list`
          exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "${cargo_args[@]}" -- "${bin_args[@]}"
        fi
        # 无参 = 启动本地后端（pally serve）。命名口径：cli=本地后端（Rust，
        # 业务真源），server=云端中转（Hono）——消除「后端」一词的歧义。
        echo "🌐 启动本地后端 (pally serve)..."
        exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" "${cargo_args[@]}" -- serve
        ;;

      server)
        shift
        echo "☁️  启动云端中转 (apps/server, Hono on Workers → wrangler dev)..."
        exec bun run --cwd "$REPO_ROOT/apps/server" dev "$@"
        ;;

      sever)
        # 容错：常见拼写错误（漏输入 r）
        shift
        echo "💡 提示：识别为 'nsh run server'（云端中转 Hono）..."
        exec bun run --cwd "$REPO_ROOT/apps/server" dev "$@"
        ;;

      serve)
        # 兼容与引导：明确指出推荐使用 nsh run cli
        shift
        echo "⚠️  提示：为消除 'serve' 与 'server' 的歧义，建议直接使用："
        echo "   - 启动本地 Rust 运行时：nsh run cli"
        echo "   - 启动 Hono 云端中转：  nsh run server"
        echo "🌐 正在按本地运行时启动 (pally serve)..."
        exec cargo run --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml" -- serve "$@"
        ;;

      ui)
        shift
        echo "📱 启动 shared/ui 界面开发宿主（含独立 mock 桥入口）..."
        # 0.6.0 的开发宿主对单帧有 16 MiB 上限：Pally 的 debug 包
        # （bundle.nshc + bundle.js.map）约 16.3 MB，超限后宿主连上即被掐断、
        # 无限重连（日志只有 connected / disconnected）。`--release` 去掉行表与
        # source map（约 1.7 MB），热重载与模拟桥照常。要给错误栈找回行号时显式
        # 传 `--debug`（包体降到 16 MiB 以下时也可用）。
        ui_args=()
        ui_release=1
        for ui_arg in "$@"; do
          case "$ui_arg" in
            --debug) ui_release=0 ;;
            --release) ui_release=0; ui_args+=("$ui_arg") ;;
            *) ui_args+=("$ui_arg") ;;
          esac
        done
        if [ "$ui_release" = 1 ]; then
          ui_args+=(--release)
        fi
        exec "$REAL_NSH" run "$REPO_ROOT/shared/ui/DevApp.tsx" "${ui_args[@]}"
        ;;

      gallery)
        shift
        echo "🎨 启动 apps/gallery 组件画廊..."
        # 同 ui：0.6.0 开发宿主单帧上限 16 MiB，gallery debug 包（16.0 MB bytecode
        # + bundle.js.map）超限后宿主连上即断、无限重连。默认走 `--release`
        # 去掉行表与 source map，需要错误栈行号时显式传 `--debug`。
        gallery_args=()
        gallery_release=1
        for gallery_arg in "$@"; do
          case "$gallery_arg" in
            --debug) gallery_release=0 ;;
            --release) gallery_release=0; gallery_args+=("$gallery_arg") ;;
            *) gallery_args+=("$gallery_arg") ;;
          esac
        done
        if [ "$gallery_release" = 1 ]; then
          gallery_args+=(--release)
        fi
        exec "$REAL_NSH" run "$REPO_ROOT/apps/gallery" "${gallery_args[@]}"
        ;;

      *)
        # 透传分支：$@ 里本来就带着 target 在首位，别再拼一遍——重复传参会让
        # `nsh check App.tsx` / `nsh test --filter=…` 这类调用被真实 nsh 拒掉。
        exec "$REAL_NSH" run "$@"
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
      server)
        echo "🔍 [1/1] 检查 apps/server (bun run check)..."
        (cd "$REPO_ROOT/apps/server" && bun run check)
        ;;
      desktop)
        echo "🔍 [1/1] 检查 apps/desktop (cargo check)..."
        (cd "$REPO_ROOT/apps/desktop" && cargo check)
        ;;
      ui)
        echo "🔍 [1/1] 检查 shared/ui (nsh check)..."
        (cd "$REPO_ROOT/shared/ui" && "$REAL_NSH" check && "$REAL_NSH" check DevApp.tsx)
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
        (cd "$REPO_ROOT/shared/ui" && "$REAL_NSH" check && "$REAL_NSH" check DevApp.tsx)
        echo "4. apps/gallery..."
        (cd "$REPO_ROOT/apps/gallery" && "$REAL_NSH" check)
        echo "5. apps/server..."
        (cd "$REPO_ROOT/apps/server" && bun run check)
        echo "✓ 全部检查通过！"
        ;;
      *)
        exec "$REAL_NSH" check "$@"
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
        exec "$REAL_NSH" build "$@"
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
      server)
        shift
        echo "🧪 [1/1] 运行 apps/server 本机端到端冒烟..."
        exec "$REPO_ROOT/apps/server/scripts/smoke-local.sh" "$@"
        ;;
      gallery)
        shift
        exec "$REAL_NSH" test "$REPO_ROOT/apps/gallery" "$@"
        ;;
      all)
        echo "🧪 [1/3] 运行 CLI 单元测试..."
        cargo test --manifest-path "$REPO_ROOT/apps/cli/Cargo.toml"
        echo "🧪 [2/3] 运行画廊无头测试..."
        "$REAL_NSH" test "$REPO_ROOT/apps/gallery"
        echo "🧪 [3/3] 运行 apps/server 本地冒烟..."
        "$REPO_ROOT/apps/server/scripts/smoke-local.sh"
        echo "✓ 测试完毕！"
        ;;
      *)
        exec "$REAL_NSH" test "$@"
        ;;
    esac
    ;;

  *)
    # 其它所有命令透传系统 NativeShell nsh CLI
    exec "$REAL_NSH" "$@"
    ;;
esac

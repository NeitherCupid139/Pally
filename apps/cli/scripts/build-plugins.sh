#!/usr/bin/env bash
# 构建生态插件 cdylib（websearch / webfetch 等 FFI 插件）到 dist/plugins/。
#
# 背景：这些 crate 是 rpi-plugin-sdk FFI 插件（工具逻辑私有，只有 FFI 入口），
# rlib 链接拿不到任何东西；正确的接入方式 = 编译产物（.dylib/.so）放进
# `<data_dir>/plugins/`，由 pally 启动时的 load_extension_tools 载入（经
# wrap_builtin → GuardedRunner 过策略 / 审计）。
#
# 实现：把各插件 crate 的 registry 解包源码拷进 scratch workspace 当 member——
# member 按其声明的 crate-type 全量编译，cdylib 产物拷到目标目录。
#
# 用法：./scripts/build-plugins.sh [输出目录]（默认 <repo>/dist/plugins）
set -euo pipefail

registry_src="${CARGO_REGISTRY_SRC:-$HOME/.cargo/registry/src}"
candidates=("$registry_src"/index.crates.io-*)
if [ "${#candidates[@]}" -ne 1 ]; then
  echo "registry 源目录不唯一，请设 CARGO_REGISTRY_SRC=<…/index.crates.io-…>" >&2
  exit 1
fi
src_root="${candidates[0]}"

out="${1:-$(dirname "$0")/../../dist/plugins}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

members=()
targets=()
for name_ver in rpi-websearch-0.1.7 rpi-webfetch-0.1.7; do
  src="$src_root/$name_ver"
  [ -d "$src" ] || { echo "缺 $src（先 cargo fetch）" >&2; exit 1; }
  cp -R "$src" "$tmp/$name_ver"
  chmod -R u+w "$tmp/$name_ver"
  members+=("\"$name_ver\"")
  lib_name="${name_ver%-*}"
  lib_name="${lib_name//-/_}"
  targets+=("$tmp/target/release/lib${lib_name}.dylib" "$tmp/target/release/lib${lib_name}.so")
done

{
  printf '[workspace]\nmembers = [\n'
  for m in "${members[@]}"; do printf '  %s,\n' "$m"; done
  printf ']\nresolver = "2"\n'
} > "$tmp/Cargo.toml"

(cd "$tmp" && cargo build --release --quiet)

mkdir -p "$out"
found=0
for f in "${targets[@]}"; do
  [ -e "$f" ] || continue
  cp "$f" "$out/"
  echo "已产出 $(basename "$f") -> $out/"
  found=1
done
if [ "$found" -eq 0 ]; then
  echo "没有找到插件产物（检查依赖版本与平台）" >&2
  exit 1
fi
echo "完成：$out"

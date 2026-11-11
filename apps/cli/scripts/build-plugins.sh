#!/usr/bin/env bash
+# 构建 rpi 生态插件 cdylib，并安装到 pally 的数据目录。
#
+# 这些 crate 是 rpi-plugin-sdk 的 FFI 插件（工具逻辑在 cdylib 里），rlib 链接
+# 拿不到工具；pally 启动时从 <data_dir>/plugins 加载（loop::load_extension_tools）。
#
+# 用法：
+#   ./scripts/build-plugins.sh                 # 安装到 ${PALLY_DATA_DIR:-$HOME/.pally}/plugins
+#   ./scripts/build-plugins.sh <输出目录>       # 安装到指定目录
+#   ./scripts/build-plugins.sh --dist          # 只输出到仓库 dist/plugins
+#   PALLY_OFFLINE=1 ./scripts/build-plugins.sh # 依赖已缓存时离线构建
set -euo pipefail

+dist=0
+out=""
+for a in "$@"; do
+  case "$a" in
+    --dist) dist=1 ;;
+    -h|--help)
+      sed -n '2,12p' "$0"
+      exit 0
+      ;;
+    *) out="$a" ;;
+  esac
+done
+if [ -z "$out" ]; then
+  if [ "$dist" -eq 1 ]; then
+    out="$(cd "$(dirname "$0")/../.." && pwd)/dist/plugins"
+  else
+    out="${PALLY_DATA_DIR:-$HOME/.pally}/plugins"
+  fi
+fi
+
registry_src="${CARGO_REGISTRY_SRC:-$HOME/.cargo/registry/src}"
candidates=("$registry_src"/index.crates.io-*)
if [ "${#candidates[@]}" -ne 1 ]; then
  echo "registry 源目录不唯一，请设 CARGO_REGISTRY_SRC=<…/index.crates.io-…>" >&2
  exit 1
fi
src_root="${candidates[0]}"

+# 与 ADR-0006 记录的生态扩展版本对齐；升级时整组同步并复核 ABI。
+plugins=(
+  rpi-todo-0.3.1
+  rpi-goal-0.2.1
+  rpi-plan-mode-0.2.1
+  rpi-ask-user-0.1.8
+  rpi-subagents-0.1.11
+  rpi-websearch-0.1.7
+  rpi-webfetch-0.1.7
+)
+
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

members=()
+lib_names=()
+for name_ver in "${plugins[@]}"; do
  src="$src_root/$name_ver"
+  [ -d "$src" ] || {
+    echo "缺 $src（先 cargo fetch，或核对 registry 里的插件版本）" >&2
+    exit 1
+  }
  cp -R "$src" "$tmp/$name_ver"
  chmod -R u+w "$tmp/$name_ver"
  members+=("\"$name_ver\"")
  lib_name="${name_ver%-*}"
+  lib_names+=("${lib_name//-/_}")
done

+# 临时 workspace 不继承仓库根的 [profile.release]，默认 release 不 strip：
+# 产物带着整张符号表（websearch/webfetch 各 ~4.3 MB，多半是符号与未裁剪的
+# HTTP/TLS 死代码）。这里对齐根 profile（strip + thin-LTO + 单 codegen unit），
+# 内嵌进 pally 的字节随之变小；strip 只去符号表，FFI 导出表保留，dlopen 不受影响。
{
  printf '[workspace]\nmembers = [\n'
  for m in "${members[@]}"; do printf '  %s,\n' "$m"; done
+  printf ']\nresolver = "2"\n\n'
+  printf '[profile.release]\nopt-level = 3\nlto = "thin"\ncodegen-units = 1\nstrip = true\n'
} > "$tmp/Cargo.toml"

+cargo_args=(build --release --quiet)
+if [ "${PALLY_OFFLINE:-0}" = "1" ]; then
+  cargo_args+=(--offline)
+fi
+# macOS 上如出现 rust-objcopy / libLLVM 的 strip 警告可忽略：产物照常生成。
+(cd "$tmp" && cargo "${cargo_args[@]}")

mkdir -p "$out"
found=0
+for lib_name in "${lib_names[@]}"; do
+  for ext in dylib so dll; do
+    f="$tmp/target/release/lib${lib_name}.${ext}"
+    [ -e "$f" ] || continue
+    cp -f "$f" "$out/"
+    echo "已产出 $(basename "$f") -> $out/"
+    found=1
+  done
done
if [ "$found" -eq 0 ]; then
+  echo "没有找到插件产物（检查依赖版本、target 与平台）" >&2
  exit 1
fi
+echo "完成：$out（重启 pally / pally serve 后生效）"

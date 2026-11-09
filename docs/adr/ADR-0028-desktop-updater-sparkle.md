# ADR-0028：桌面应用更新走 Sparkle 2

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0028 |
| 状态 | 已采纳 |
| 关联 | `TECH_STACK.md` §2；`DEPLOYMENT.md` §4.2；`apps/desktop/scripts/fetch-sparkle.sh`；`apps/desktop/scripts/release.sh` |

## 背景

macOS 桌面壳目前只能手动替换 `.app`。自研更新器要自己处理下载、EdDSA 验签、原子替换、失败回滚、权限提升、Gatekeeper 与公证，任何一处做错都比「没有更新」更危险。

Sparkle 2 是 macOS 的事实标准更新框架：appcast + EdDSA 签名 + 原子替换 + 内置 UI/回滚。仓库已有「复用优先」铁律（`ARCHITECTURE.md` §0）。

## 决策

1. **使用 Sparkle 2**，不引入第二套更新协议、不写自研替换逻辑。
2. `Sparkle.framework` 由 `apps/desktop/scripts/fetch-sparkle.sh` 下载固定版本并校验 SHA256；`vendor/` 不入库。
3. `build.rs` 仅在 `vendor/Sparkle.framework` 存在时链接 framework 并写 `@executable_path/../Frameworks` rpath；没有 vendor 的开发构建仍可编译，更新菜单提示未编入。
4. `make-app.sh` 把 framework 放进 `Contents/Frameworks`；Info.plist 写 `SUFeedURL`、`SUPublicEDKey`、`SUEnableAutomaticChecks`、`SUScheduledCheckInterval`（值来自发布环境变量）。
5. `scripts/release.sh` 负责构建、签名、公证、zip、`sign_update` 与 appcast 生成；EdDSA 私钥不进仓库。
6. 更新包必须经 HTTPS 分发；appcast 的 `sparkle:edSignature` 是唯一信任根；版本/build 单调递增。

## 后果

- **正面**：更新链复用成熟实现；失败回滚、授权、替换由 Sparkle 负责；仓库只维护发布脚本与配置。
- **负面**：发布需要 Apple Developer ID 证书与公证凭据；`Sparkle.framework` 是二进制依赖，必须固定版本并校验；没有证书的本地构建只能验证「菜单/框架接线」，不能宣称自动更新已验收。
- **边界**：Sparkle 只更新桌面 `.app`；`.nshpkg` 模块下发仍走 ADR-0007 的签名链，两者互不替代。

# ADR-0028：macOS 桌面应用更新使用 Sparkle 2

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0028 |
| 状态 | 已采纳 |
| 负责 | macOS `.app` 的更新框架、发布包验证与更新元数据 |
| 不负责 | NSH 模块签名分发（ADR-0007）及 iOS/其他平台更新器 |
| 上游 | `TECH_STACK.md` §2 |
| 下游 | `DEPLOYMENT.md` §4.2；`apps/desktop/scripts/fetch-sparkle.sh`、`release.sh` |

## 背景

桌面应用若自行处理下载、签名验证、原子替换、失败回滚、权限提升与 Gatekeeper 集成，会自行承担一条高风险的更新链。更新失败或签名校验错误可能损坏安装或导致恶意包执行。

## 决策

- macOS 桌面更新采用 Sparkle 2；不自研替换器，也不另建更新协议。
- 发布脚本下载固定版本的 `Sparkle.framework` 并校验 SHA-256；下载产物保存在 `vendor/`，不提交到仓库。
- 构建只在框架文件存在时链接 Sparkle 并设置 Frameworks rpath。无 Sparkle 的开发构建仍可编译，但应明确显示更新功能未编入。
- `.app` 打包时将框架放入 `Contents/Frameworks`，并通过发布环境配置 appcast feed、EdDSA 公钥与自动检查选项。
- 发布流程负责构建、代码签名、公证、归档、`sign_update` 签名和 appcast 生成；EdDSA 私钥不得进入仓库。
- 更新包通过 HTTPS 分发；appcast 的 `sparkle:edSignature` 用于验证更新包，版本与 build 编号必须单调递增。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 自研更新器 | 需要自己正确处理签名、原子替换、回滚和系统安全策略，风险与维护成本过高 |
| 使用其他更新协议并与 Sparkle 并行 | 增加第二套发布链与用户行为，不带来必要收益 |

## 后果

- 下载、验签、替换和失败恢复复用成熟的 macOS 更新框架。
- 正式发布需要 Apple Developer ID、公证凭据及受保护的 EdDSA 签名密钥。
- 未编入 Sparkle 的本地构建不能作为自动更新已通过验收的证据。
- Sparkle 只更新桌面 `.app`；第三方 `.nshpkg` 仍使用 ADR-0007 的独立签名与吊销流程。

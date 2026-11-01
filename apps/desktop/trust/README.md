# `trust/` —— 签名下发的信任材料（P1.9 设备端）

这两个文件由 `src/packages.rs` 在启动时读取（**不是** `assets/`——那是
`build.rs` 从 `shared/ui` 构建产物拷来的生成目录，会被覆盖）：

| 文件 | 内容 | 必需 |
| --- | --- | --- |
| `trusted-roots.json` | JSON 字符串数组，每项一个 **base64 根公钥**（`nsh keygen` 的 `root.pub` 内容） | 否（缺省/空数组 = 不信任任何下发包） |
| `revocations.nshrevoke` | 根签名的吊销清单（`nsh revoke --root … --out …`） | 否 |

**离线吊销策略**：清单随包内置，启动时 `TrustStore::update_revocations` 接受；
此后状态（已接受的序列号与各 app 最高 build）持久化在
`~/Library/Application Support/Pally/trust/nsh-trust.json`。序列号回退或签名根不符
的清单一律拒绝——离线环境不会「回滚吊销」。下载包放在
`~/Library/Application Support/Pally/packages/*.nshpkg`，启动时验签后运行；
验签失败回退随包内置的首方模块。

生成与发布命令见 [`docs/DEPLOYMENT.md`](../../../docs/DEPLOYMENT.md) §9。
`*.secret` 与 `keys/` 已在仓库 `.gitignore`（私钥永不入库）。

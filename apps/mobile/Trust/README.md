# `Trust/` —— 签名下发的信任材料（P1.9 设备端，iOS）

随 App 打包为资源（`project.yml` 的 folder reference），由
`Pally/TrustedPackages.swift` 读取：

| 文件 | 内容 | 必需 |
| --- | --- | --- |
| `trusted-roots.json` | JSON 字符串数组，每项一个 base64 根公钥（`nsh keygen` 的 `root.pub`） | 否（空 = 不信任任何下发包） |
| `revocations.nshrevoke` | 根签名的吊销清单 | 否 |

离线吊销策略与桌面端一致：清单随包内置，`NshTrust.updateRevocations` 只接受
更新序列；状态持久化在 Application Support/Pally/trust，序列回退一律拒绝。
下载包放 Application Support/Pally/packages/*.nshpkg，`loadPackage(at:trust:)`
验签通过才运行，否则回退随包内置模块。发布命令见 `docs/DEPLOYMENT.md` §9。
设备端演练（可重复，含断言）：`apps/mobile/scripts/drill-signing.sh`
——签出包 → 临时信任根 → 投放 → 断言加载成功 → 吊销 → 断言拒绝。
真机演练同一代码路径，仍需人工（见 `docs/DEPLOYMENT.md` §9.1）。

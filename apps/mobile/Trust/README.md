# `Trust/` —— iOS 壳的签名下发信任材料

随 App 打包为资源（`project.yml` 里的 folder reference），由
`Pally/TrustedPackages.swift` 读取：

| 文件 | 内容 | 必需 |
| --- | --- | --- |
| `trusted-roots.json` | JSON 字符串数组，每项一个 base64 根公钥（`nsh keygen` 的 `root.pub`）；仓库里当前是空数组 | 否（空 = 不信任任何下发包） |
| `revocations.nshrevoke` | 根签名的吊销清单；仓库里当前不存在 | 否 |

## 验签与加载

- `TrustedPackages.makeTrust` 用 `NshTrust` 装载随包根公钥与内置吊销清单；
  任一步失败都不阻断启动，调用方回退内置模块。
- 下载包放 `Application Support/Pally/packages/`，取修改时间最新的
  `*.nshpkg`，`openPackage(at:)` 验签通过才运行；否则回退随包内置模块。

## 离线吊销

清单随包内置，`updateRevocations` 只接受更新序列；状态（序列号 + 各 app 最高
build）持久化在 `Application Support/Pally/trust`。序列回退或签名根不符的清单一律
拒绝——离线环境不会「回滚吊销」。内置清单比已接受的旧属于正常情况，只记日志、
不阻断启动。桌面端同款策略见
[apps/desktop/trust/README.md](../../desktop/trust/README.md)。

## 密钥与轮换

- **私钥永不入库**：`keys/` 与 `*.secret` 在仓库 `.gitignore`；根密钥离线保存，
  发布密钥日常使用。`Trust/` 只放根公钥（公开材料）。
- 生产打包前把 `trusted-roots.json` 替换为部署方的根公钥；空数组表示拒绝所有
  下发包。
- 轮换发布密钥：`nsh certify` 用根钥给新发布钥授权（限定 app id 与期限），
  再用 `nsh revoke` 把旧发布钥写入吊销清单；`--sequence` 必须递增，否则设备端
  按回退拒绝。

生成、发布与吊销命令见 [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md) §9。

## 设备端演练

[scripts/drill-signing.sh](../scripts/drill-signing.sh) 在模拟器上跑完整闭环并断言
结果（失败即非零退出）：

1. `nsh keygen` root/release → `certify`（`dev.pally.*`）→ `publish shared/ui`
   → `verify`；
2. 把 root 公钥临时写进 `Trust/trusted-roots.json`；
3. `xcodegen generate` 后构建并装进模拟器，把 `.nshpkg` 放进
   `Application Support/Pally/packages/`；
4. 启动 → 断言日志出现「运行已验签下载包」；
5. `nsh revoke` 生成序列递增的吊销清单放进 `Trust/`，断言离线验签报 `revoked`；
6. 重新构建启动 → 断言日志出现验签失败且应用仍能启动（回退内置模块）；
7. 结束时还原被临时改动的跟踪文件、卸载测试 App（`trap` 保证）。

用法：`apps/mobile/scripts/drill-signing.sh`。前置：`xcodegen`、`nsh`
（版本见 `.nsh-version`）、一个可用的 iOS 模拟器（`PALLY_SIM` 可指定设备名）。
真机演练走同一代码路径，仍是人工步骤。
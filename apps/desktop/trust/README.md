# `trust/` —— 桌面壳的签名下发信任材料

`src/packages.rs` 在启动时读本目录（**不是** `assets/`：后者是 `build.rs` 从
`shared/ui` 构建产物拷来的生成目录，会被覆盖）。查找顺序：`PALLY_TRUST_DIR`
→ 可执行文件旁的 `trust/`（打包产物）→ 源码树。

| 文件 | 内容 | 必需 |
| --- | --- | --- |
| `trusted-roots.json` | JSON 字符串数组，每项一个 base64 根公钥（`nsh keygen` 的 `root.pub` 内容）；仓库里当前是空数组 | 否（缺省 / 空数组 = 不信任任何下发包） |
| `revocations.nshrevoke` | 根签名的吊销清单（`nsh revoke --root … --out …`）；仓库里当前不存在 | 否 |

## 验签与加载

- `PackageTrust::open` 装载信任根与内置吊销清单；任一步失败都**不阻断启动**，
  由调用方回退随包内置的首方模块（签名是增强项，不是启动前提）。
- 下载包放 `~/Library/Application Support/Pally/packages/*.nshpkg`，取修改时间
  最新的一个，经 `nsh_engine::verify_package` 验签并落 assets；验签失败回退内置模块。
- 验签不等于接受：包先运行，1.5s 后仍存活才 `accept_latest` 记录其 build。
  没接受成功时旧 build 仍可验证运行。

## 离线吊销

清单随包内置，启动时 `TrustStore::update_revocations` 只接受**更新序列**；
已接受的序列号与各 app 最高 build 持久化在
`~/Library/Application Support/Pally/trust/nsh-trust.json`。序列号回退或签名根
不符的清单一律拒绝——离线环境不会「回滚吊销」。内置清单比已接受的旧属于正常
情况，只记日志、不阻断启动。

## 密钥与轮换

- **私钥永不入库**：`keys/` 与 `*.secret` 在仓库 `.gitignore`；根密钥离线保存，
  发布密钥日常使用。
- 信任根只放**根公钥**（公开材料）。生产打包前把 `trusted-roots.json` 替换为
  部署方的根公钥；空数组表示拒绝所有下发包。
- 轮换发布密钥：`nsh certify` 用根钥给新发布钥授权（限定 app id 与期限），
  再用 `nsh revoke` 把旧发布钥写入吊销清单；`--sequence` 必须递增，否则设备端
  按回退拒绝。

生成、发布与吊销命令见 [docs/DEPLOYMENT.md](../../../docs/DEPLOYMENT.md) §9；
iOS 侧同款策略见
[apps/mobile/Trust/README.md](../../mobile/Trust/README.md)。
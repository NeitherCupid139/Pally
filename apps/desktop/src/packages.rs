//! 签名包加载（P1.9 设备端）—— 验签 + 离线吊销。
//!
//! 用 NSH 的 [`nsh_engine::package::TrustStore`]（不自己实现密码学）：
//! - **信任根**：`trust/trusted-roots.json`（JSON 字符串数组，base64 公钥；
//!   仓库里默认空数组——生产部署在打包前替换为自己的根公钥）。
//! - **吊销**：`trust/revocations.nshrevoke`（可选）。**离线策略**：吊销清单
//!   随包内置，首次启动 `update_revocations` 接受；此后状态（已接受的序列号
//!   与各 app 的最高 build）持久化在 `~/Library/Application Support/Pally/trust`
//!   的 `nsh-trust.json`。签名根不同或序列号回退的清单一律拒绝（`TrustStore`
//!   的 `StaleRevocations` 语义）——离线环境下不会「回滚吊销」。
//! - **加载**：`~/Library/Application Support/Pally/packages/*.nshpkg` 里最新的
//!   一个；验签失败/无包时回退随包内置的首方模块（开机不会被签名包绑架）。
//!
//! 边界：验签只决定「能不能跑这个包」；包内模块仍受 `grantCapabilities`
//! 与策略引擎约束（`PERMISSIONS.md`）。

use std::path::{Path, PathBuf};

use nsh_engine::package::{PublicKey, Revocations, TrustStore};

/// 设备端信任上下文。
pub struct PackageTrust {
    store: TrustStore,
    assets_root: PathBuf,
}

impl PackageTrust {
    /// 打开状态目录并装载内置信任根与吊销清单。
    ///
    /// 任何一步失败都**不让启动失败**：返回 `Err` 由调用方回退内置模块
    /// （签名是增强项，不是启动前提）。
    pub fn open(trust_dir: &Path) -> Result<Self, String> {
        let state_dir = state_dir()?.join("trust");
        std::fs::create_dir_all(&state_dir).map_err(|e| format!("{}: {e}", state_dir.display()))?;
        let mut store = TrustStore::open(&state_dir).map_err(|e| e.to_string())?;

        // 信任根：JSON 字符串数组（base64 公钥）。空数组 = 不信任任何下发包。
        let roots_path = trust_dir.join("trusted-roots.json");
        if let Ok(raw) = std::fs::read_to_string(&roots_path) {
            let keys: Vec<String> = serde_json::from_str(&raw)
                .map_err(|e| format!("{} 不是字符串数组：{e}", roots_path.display()))?;
            for b64 in keys {
                let root = PublicKey::from_base64(&b64).map_err(|e| {
                    format!(
                        "信任根非法（{}）：{e}",
                        b64.chars().take(8).collect::<String>()
                    )
                })?;
                store.add_root(root);
            }
        }

        // 吊销清单：离线随包；`update_revocations` 拒绝过期序列（不会回滚）。
        let mut revocations_sequence = 0;
        let rev_path = trust_dir.join("revocations.nshrevoke");
        if let Ok(raw) = std::fs::read_to_string(&rev_path) {
            match Revocations::from_json(&raw).and_then(|list| {
                store
                    .update_revocations(list)
                    .map_err(|e| nsh_engine::package::Error::State(e.to_string()))
            }) {
                Ok(seq) => revocations_sequence = seq,
                Err(e) => {
                    // 内置清单比已接受的旧（正常：升级后才更新内置清单）或签名不符。
                    eprintln!("pally: 内置吊销清单未采用：{e}");
                }
            }
        }

        eprintln!(
            "pally: 信任根 {} 个，内置吊销清单序列 {revocations_sequence}",
            store.roots().len()
        );
        Ok(Self {
            store,
            assets_root: state_dir.join("assets"),
        })
    }

    /// 找到并验签下载目录里最新的包，返回（可运行的 bundle, 包 sha256）。
    /// 失败返回原因（调用方回退内置模块）。
    pub fn load_downloaded(&mut self) -> Result<(nsh_engine::Bundle, String), String> {
        let dir = state_dir()?.join("packages");
        let newest = std::fs::read_dir(&dir)
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "nshpkg"))
            .max_by_key(|e| e.metadata().and_then(|m| m.modified()).ok());
        let Some(entry) = newest else {
            return Err("没有可加载的签名包".into());
        };
        let path = entry.path();
        let bytes = std::fs::read(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        // `verify_package` 严格校验（签名/证书/吊销/hash/build 不倒退）并落 assets；
        // 不 `accept_package`——首帧健康后才接受，失败可回退旧包（NSH 语义）。
        let loaded = nsh_engine::verify_package(&self.store, &bytes, &self.assets_root)?;
        let sha = loaded.receipt.sha256.clone();
        Ok((loaded.bundle, sha))
    }

    /// 包已跑稳：记录其 build，旧 build 从此拒绝（重读最新包验签后 accept）。
    pub fn accept_latest(&mut self) -> Result<(), String> {
        let dir = state_dir()?.join("packages");
        let newest = std::fs::read_dir(&dir)
            .map_err(|e| format!("{}: {e}", dir.display()))?
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "nshpkg"))
            .max_by_key(|e| e.metadata().and_then(|m| m.modified()).ok())
            .ok_or("没有可接受的签名包")?;
        let bytes = std::fs::read(newest.path()).map_err(|e| e.to_string())?;
        let loaded = nsh_engine::verify_package(&self.store, &bytes, &self.assets_root)?;
        nsh_engine::accept_package(&mut self.store, &loaded).map_err(|e| e.to_string())
    }
}

/// 信任材料目录：`PALLY_TRUST_DIR` → 可执行文件旁的 `trust/`（打包产物）
/// → 源码树（`cargo run`）。与 `assets/` 分开——后者是构建生成目录。
pub fn trust_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os("PALLY_TRUST_DIR") {
        let path = PathBuf::from(dir);
        if path.is_dir() {
            return path;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            let beside = parent.join("trust");
            if beside.is_dir() {
                return beside;
            }
        }
    }
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/trust"))
}

/// `~/Library/Application Support/Pally`（与 NSH 的 app 目录同名）。
fn state_dir() -> Result<PathBuf, String> {
    // `PALLY_STATE_DIR` 覆盖（测试与 dev 用；生产走系统惯例目录）。
    if let Some(dir) = std::env::var_os("PALLY_STATE_DIR") {
        return Ok(PathBuf::from(dir));
    }
    let home = std::env::var_os("HOME").ok_or("找不到 HOME")?;
    Ok(PathBuf::from(home)
        .join("Library")
        .join("Application Support")
        .join("Pally"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use nsh_engine::package::{revoke, SecretKey};

    /// 离线吊销策略：内置清单只接受更新序列；回退被拒（不会「回滚吊销」）。
    #[test]
    fn offline_revocations_accept_newer_and_reject_stale() {
        let root = SecretKey::generate().expect("root key");
        let trust_dir =
            std::env::temp_dir().join(format!("pally-trust-policy-{}", std::process::id()));
        let state_dir = trust_dir.join("state");
        std::fs::create_dir_all(&trust_dir).expect("trust dir");
        // 信任根：root 公钥（base64 数组）。
        std::fs::write(
            trust_dir.join("trusted-roots.json"),
            serde_json::to_string(&[root.public().to_base64()]).expect("json"),
        )
        .expect("roots");

        // SAFETY(测试)：只在本测试内设置，且本测试独占该变量。
        unsafe { std::env::set_var("PALLY_STATE_DIR", &state_dir) };

        // 序列 1 的清单：接受。
        std::fs::write(
            trust_dir.join("revocations.nshrevoke"),
            revoke(&root, 1, &["deadbeef".into()], &[]).to_json(),
        )
        .expect("rev1");
        PackageTrust::open(&trust_dir).expect("open with list 1");

        // 同序列再签：过期（StaleRevocations）→ 拒绝但不阻断启动。
        std::fs::write(
            trust_dir.join("revocations.nshrevoke"),
            revoke(&root, 1, &["cafebabe".into()], &[]).to_json(),
        )
        .expect("rev1b");
        PackageTrust::open(&trust_dir).expect("stale list must not abort startup");

        // 新序列 2：接受（覆盖旧清单）。
        std::fs::write(
            trust_dir.join("revocations.nshrevoke"),
            revoke(&root, 2, &["deadbeef".into(), "cafebabe".into()], &[]).to_json(),
        )
        .expect("rev2");
        PackageTrust::open(&trust_dir).expect("open with list 2");
        let after_two =
            std::fs::read_to_string(state_dir.join("trust/nsh-trust.json")).expect("state file");

        // 再塞序列 1（回滚）：被拒，持久化状态一字不变。
        std::fs::write(
            trust_dir.join("revocations.nshrevoke"),
            revoke(&root, 1, &["deadbeef".into()], &[]).to_json(),
        )
        .expect("rev1c");
        PackageTrust::open(&trust_dir).expect("rollback must not abort startup");
        let after_rollback =
            std::fs::read_to_string(state_dir.join("trust/nsh-trust.json")).expect("state file");
        assert_eq!(after_rollback, after_two, "sequence 1 回滚必须被拒");

        std::fs::remove_dir_all(&trust_dir).ok();
    }

    #[test]
    fn missing_assets_yield_empty_trust() {
        // 资源目录不存在：不 panic、不信任任何根（回退内置模块）。
        let dir = std::env::temp_dir().join(format!("pally-trust-test-{}", std::process::id()));
        let mut trust = PackageTrust::open(&dir).expect("open");
        // 没有已下载的包：load_downloaded 返回错误（调用方回退内置），不崩。
        assert!(trust.load_downloaded().is_err());
    }
}

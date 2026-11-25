//! `pally secret` —— 模型 Key 的写 / 查 / 删（OS Keychain）。

use clap::Subcommand;

use crate::error::Result;
use crate::secret;

#[derive(Subcommand)]
pub enum SecretCmd {
    /// 从 stdin 读入并写入 Keychain
    Set,
    /// 只检查有没有配置（不打印明文）
    Check,
    /// 删除
    Clear,
}

pub fn run(cmd: SecretCmd) -> Result<()> {
    let s = secret::Store::open(secret::SecretKind::ModelApiKey)?;
    match cmd {
        SecretCmd::Set => {
            let mut buf = String::new();
            eprintln!("粘贴 API Key 后回车（不会回显到日志）：");
            std::io::stdin().read_line(&mut buf)?;
            s.set(secret::SecretKind::ModelApiKey, buf.trim())?;
            println!(
                "已写入 {}。",
                if s.is_keychain() {
                    "OS Keychain"
                } else {
                    "进程内存（本机无 Keychain）"
                }
            );
            Ok(())
        }
        SecretCmd::Check => {
            match s.get(secret::SecretKind::ModelApiKey)? {
                Some(v) => println!("已配置（长度 {}，不打印明文）", v.len()),
                None => println!("未配置"),
            }
            Ok(())
        }
        SecretCmd::Clear => {
            s.delete()?;
            println!("已删除");
            Ok(())
        }
    }
}

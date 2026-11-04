//! `pally account` —— 账户登录 / 状态 / 登出（Better Auth 设备授权码）。
//!
//! 只做身份；配额与订阅不在这一层。token 存 Keychain（`account-session`）。

use clap::Subcommand;

use crate::account;
use crate::config::Config;
use crate::error::Result;

#[derive(Subcommand)]
pub enum AccountCmd {
    /// 设备授权码登录：终端显示设备码，浏览器里完成 OAuth 并批准
    Login {
        /// 覆盖账户服务基址（默认取 PALLY_ACCOUNT_URL / config.toml [account]）
        #[arg(long)]
        base: Option<String>,
        /// 不自动打开浏览器（无桌面环境 / 远程终端）
        #[arg(long)]
        no_open: bool,
    },
    /// 查看当前登录状态（向服务端核对一次）
    Status,
    /// 登出：撤销服务端会话并删除本机 token
    Logout,
}

pub async fn run(cfg: Config, cmd: AccountCmd) -> Result<()> {
    match cmd {
        AccountCmd::Login { base, no_open } => {
            account::login(&cfg, base.as_deref(), !no_open).await?;
            Ok(())
        }
        AccountCmd::Status => match account::refresh().await? {
            Some(s) => {
                println!("已登录：{}", s.email);
                println!("用户：{}（{}）", s.name, s.user_id);
                println!("服务：{}", s.base);
                println!("会话到期：{}", s.expires_at);
                Ok(())
            }
            None => {
                println!("未登录");
                Ok(())
            }
        },
        AccountCmd::Logout => {
            account::logout().await?;
            println!("已登出");
            Ok(())
        }
    }
}

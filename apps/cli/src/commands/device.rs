//! `pally device` —— 设备注册与连接票据（P0.12 最小控制面）。

use clap::Subcommand;

use pally::config::Config;
use pally::error::Result;
use pally::runtime;
use pally::runtime::Runtime;
use pally::util::fmt_time;

#[derive(Subcommand)]
pub enum DeviceCmd {
    /// 注册一台设备（打印一次性 device_secret——只在终端出现这一次）
    Register {
        /// 设备名，如 "iPhone 17"
        name: String,
    },
    /// 列出设备
    List,
    /// 撤销设备（即时生效：它的票据立刻不可用）
    Revoke { id: String },
}

pub fn run(cfg: Config, cmd: DeviceCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        DeviceCmd::Register { name } => {
            let (record, secret) = rt.register_device(&name)?;
            println!("已注册设备 {}（{}）", record.id, record.name);
            println!("device_secret（只显示这一次，请立即交给设备）：");
            println!("{secret}");
            println!();
            println!(
                "设备侧凭它调 POST /v1/auth/ticket 换短期票据（{} 分钟）即可连接本 CLI。",
                runtime::TICKET_TTL_SECS / 60
            );
            Ok(())
        }
        DeviceCmd::List => {
            let list = rt.list_devices()?;
            if list.is_empty() {
                println!("（没有注册过设备）");
                return Ok(());
            }
            println!("{:<22} {:<16} {:<10} 名称", "ID", "注册时间", "状态");
            for d in list {
                println!(
                    "{:<22} {:<16} {:<10} {}",
                    d.id,
                    fmt_time(d.created_at),
                    if d.active() { "active" } else { "revoked" },
                    d.name
                );
            }
            Ok(())
        }
        DeviceCmd::Revoke { id } => {
            rt.revoke_device(&id)?;
            println!("已撤销 {id}（它的票据即刻全部失效）");
            Ok(())
        }
    }
}

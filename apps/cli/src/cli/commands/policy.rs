//! `pally policy` —— 风险分级规则的查看与试算。

use clap::Subcommand;

use crate::config::Config;
use crate::error::{self, Result};
use crate::policy;
use crate::runtime::Runtime;
use crate::tools;

#[derive(Subcommand)]
pub enum PolicyCmd {
    /// 打印分级规则
    Show,
    /// 对一条动作试算风险等级（不执行）
    Test {
        /// 动作类别，如 fs.write / net.share / shell.exec
        action: String,
        /// 资源标识
        #[arg(long, default_value = "")]
        resource: String,
        /// 参数 JSON
        #[arg(long, default_value = "{}")]
        params: String,
    },
}

pub async fn run(cfg: Config, cmd: PolicyCmd) -> Result<()> {
    match cmd {
        PolicyCmd::Show => {
            println!("{}", policy_table());
            Ok(())
        }
        PolicyCmd::Test {
            action,
            resource,
            params,
        } => {
            let rt = Runtime::open(cfg)?;
            let params: serde_json::Value = serde_json::from_str(&params)
                .map_err(|e| error::Error::config(format!("参数不是合法 JSON：{e}")))?;
            let a = policy::Action::new(action, resource, params);
            let d = rt.evaluate(&tools::ExecRequest {
                tool: "probe".into(),
                params: serde_json::Value::Null,
                resource: a.resource.clone(),
                action: Some(a.action.clone()),
            });
            println!("风险等级 : {}", d.risk.as_str());
            println!("直接执行 : {}", if d.allowed { "是" } else { "否" });
            println!("需要审批 : {}", if d.needs_approval { "是" } else { "否" });
            println!(
                "二次认证 : {}",
                if d.requires_second_factor {
                    "是"
                } else {
                    "否"
                }
            );
            println!("参数哈希 : {}", a.parameters_hash());
            println!("理由     : {}", d.reason);
            Ok(())
        }
    }
}

/// R0–R3 分级与动态上调规则的终端说明。
fn policy_table() -> &'static str {
    r#"风险分级（由 Policy Engine 确定性判定，不由模型决定）

  R0  只读低风险      fs.read / fs.list / fs.grep / fs.find / audit.*
                      → 已有权限内自动执行
  R1  可逆本地操作    fs.write / fs.edit / connector.read
                      → 按配置自动执行，留审计
  R2  对外披露/通信   shell.exec / net.share / federation.send / calendar.write / mail.send
                      → 默认逐次确认；仅窄范围持续规则可自动
  R3  高影响副作用    key.* / device.* / approval.* / grant.* / payment.* / 越界路径
                      → 逐次强确认，部分要求二次认证

动态上调（敏感性 / 对象 / 可逆性）：
  · 命中 secret / credential / .env / id_rsa / token  → R3
  · 命中 rm -rf / mkfs / drop table 等不可逆操作       → R3
  · 资源位于系统目录（/etc /usr /System）              → 至少 R2
  · fs.* 路径经词法归一后不在工作目录（--work-dir）内   → 直接拒绝（不可审批）
  · shell.exec 基础 R2；命中上面两条可逆性/敏感性标记时 R3

不可下调：工具声明的风险是判定下限（如 mail_send 声明 R2），策略引擎只会持平或上调。
结果未知：工具调用失败且副作用是否发生不可知时，不自动重放；声明不可重试的工具
  （mail_* / MCP 外挂）下一次同参调用会升级为人工确认，批准后才执行。"#
}

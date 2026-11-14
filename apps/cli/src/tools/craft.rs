//! `craft_build` —— 把工作区里的 craft 应用（模型现写的 TSX）编成宿主可**原地加载**
//! 的 ES module（ADR-0037）。
//!
//! 为什么是工具而不是让模型敲 `pally craft build`：`bash` 是 R2（任意命令，逐次确认），
//! 而「编译我刚写的界面」是可逆的本地动作，不该每次都弹审批。工具走同一条
//! Executor 管线（策略 R1 / 幂等 / 审计），风险口径与 `fs.write` 同级。
//!
//! 工具只**编译**，不安装、不加载、不授予任何能力：产物是否被宿主加载、能拿到什么，
//! 都由宿主按「声明 ∩ 授予」独断（`docs/PERMISSIONS.md`）。

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};

/// `craft_build`：编译 `<work_dir>/craft/<id>/` 下的应用。
#[derive(Clone)]
pub struct CraftBuildTool {
    work_dir: PathBuf,
}

impl CraftBuildTool {
    pub fn new(work_dir: impl Into<PathBuf>) -> Self {
        Self {
            work_dir: work_dir.into(),
        }
    }
}

#[async_trait]
impl ToolRunner for CraftBuildTool {
    fn name(&self) -> &str {
        "craft_build"
    }

    fn description(&self) -> &str {
        "把一个 craft 小应用（你在工作区里写的 TSX 界面）编译成宿主能**原地加载**的产物，\
         不需要重启应用。应用在 `craft/<id>/`：入口 `App.tsx`（同目录的 .tsx/.ts 可以互相 import），\
         界面只用 nsh 的原生元素（import 自 \"nsh\"；Button 等基础组件 import 自 \"nsh/base\"）——\
         没有 npm 包、没有浏览器 API、没有网络。数据与副作用不能自己发起：craft 应用是**界面**，\
         它要么显示宿主给它的东西，要么把意图交给宿主执行（宿主按策略/审批放行）。\
         改完界面再调一次本工具即可，产物覆盖旧的。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "id": {
                    "type": "string",
                    "description": "应用 id（就是 `craft/<id>/` 这个目录名；小写字母、数字、`.` `_` `-`）"
                }
            },
            "required": ["id"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let id = params["id"]
            .as_str()
            .ok_or_else(|| Error::tool("craft_build", "缺少 id 参数"))?
            .to_owned();
        let work_dir = self.work_dir.clone();
        // nsh-bundler 自己起 tokio runtime：必须在阻塞线程池里跑，否则 panic。
        let app = id.clone();
        let built = tokio::task::spawn_blocking(move || crate::craft::build(&work_dir, &app))
            .await
            .map_err(|e| Error::tool("craft_build", format!("构建线程 panic：{e}")))?;

        match built {
            Ok(built) => Ok(ToolOutcome {
                text: format!(
                    "已编译 craft 应用 `{}`（入口 {}，产物 build/bundle.js，{} 字节）。\
                     界面改完再调一次即可；用户在应用里点开它就能看到。",
                    built.id, built.entry, built.bytes
                ),
                details: serde_json::json!({
                    "id": built.id,
                    "entry": built.entry,
                    "bundle": built.bundle,
                    "bytes": built.bytes,
                    "natives": built.natives,
                }),
                is_error: false,
                terminate: false,
            }),
            // 编译失败是模型可修的错误：把编译器的原文（含代码框）回给模型，别丢成异常。
            Err(e) => Ok(ToolOutcome {
                text: e.to_string(),
                details: serde_json::json!({ "id": id, "built": false }),
                is_error: true,
                terminate: false,
            }),
        }
    }
}

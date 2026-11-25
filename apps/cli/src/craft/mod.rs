//! Craft —— 模型现写的 NSH（[nsh.dev](https://nsh.dev/)）小应用：TSX 源 → 宿主
//! 可**原地加载**的 ES module。
//!
//! 三件事决定了这里怎么写：
//!
//! 1. **编译器不重写**（铁律 10）：nsh 的 JSX 编译器发布在 crates.io 上
//!    （`nsh-bundler = "=0.6.0"`，与 `.nsh-version` 同版、与宿主同一个运行时），
//!    它把 TSX/TS 编成「只 import 原生模块（`nsh`、`nsh/base`、`nsh:rt`）的
//!    ES module」；本模块只做目录、身份、产物落盘与清单。
//! 2. **不重启**：宿主换应用是原地换（macOS `AppView::load` 的语义是
//!    「Runs `app`, replacing what ran.」；iOS `NshAppView.loadBundle(at:)`）。
//!    本模块产出那份产物，进程与壳都不重启。
//! 3. **权限不扩张**：craft 应用只是界面。产物里带 `capabilities.json`（应用
//!    **声明**的能力），是否放行由宿主按「声明 ∩ 授予」独断；取数一律经宿主桥
//!    的受限命令，副作用仍走 CLI 的 Policy / Approval（ADR-0037）。
//!
//! 目录布局（`<work_dir>/craft/<app-id>/`：放在工作区里，模型才写得到 —— 文件工具
//! 只允许 `work_dir` 内的路径，`<data_dir>` 在工具够不着的地方）：
//!
//! ```text
//! App.tsx                  模型写的入口；同目录的 .tsx / .ts 可被 import
//! nsh.json                 可选；给了就以它的 name / capabilities 为准
//! build/bundle.js          构建产物（宿主加载的就是它：ES module）
//! build/bundle.js.map      源映射
//! build/app.json           产物身份：`id`（`dev.pally.craft.<app-id>`）与 `schemes`
//! build/capabilities.json  声明能力（缺省 `{}`：什么都不声明）
//! build/meta.json          构建清单（`schema_version = 1`）
//! ```

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::{Error, Result};

/// 构建清单版本。字段**只增不改**；不认识的高版本清单按未构建处理。
pub const SCHEMA_VERSION: u32 = 1;

/// 产物 app id 的命名空间：让 craft 应用的存储（NSH 按 app id 分目录）
/// 与首方模块 `dev.pally.app` 天然隔离。
pub const ID_PREFIX: &str = "dev.pally.craft.";

/// app-id 上限：够长，且不进文件名/路径（id 直接当目录名）。
const MAX_ID_LEN: usize = 64;

/// 入口候选，按优先级。`App.tsx` 是 nsh 自己的约定（`nsh build` 找它）。
const ENTRY_CANDIDATES: &[&str] = &["App.tsx", "app.tsx", "index.tsx", "main.tsx"];

/// 一个已构建的 craft 应用（`build/meta.json`）：只记事实，不含正文与密钥。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Built {
    pub schema_version: u32,
    /// 目录名（app-id）。
    pub id: String,
    /// 展示名（`nsh.json` 的 `name`，缺省用 id）。
    pub title: String,
    /// 入口，相对应用目录。
    pub entry: String,
    /// 产物，相对应用目录。
    pub bundle: String,
    /// `bundle.js` 字节数。
    pub bytes: u64,
    /// 构建号（每次构建 +1；nsh 的回滚保护要求单调）。
    pub build: u64,
    /// 构建时刻（毫秒时间戳）。
    pub built_at: i64,
    /// 应用 import 的原生模块（宿主必须服务它们，`Bundle::natives`）。
    pub natives: Vec<String>,
    /// 应用声明的 URL schemes（`nsh.json` 的 `schemes`）。
    pub url_schemes: Vec<String>,
    /// 应用 import 的静态资源（相对应用目录，`asset:/…` 指它们）。
    pub assets: Vec<String>,
    /// 应用声明的能力（`nsh.json` 的 `capabilities`；缺省 `{}`）。
    pub capabilities: Value,
}

/// 列表里的一行：目录里可能有应用、也可能还没构建过。
#[derive(Debug, Clone, Serialize)]
pub struct App {
    pub id: String,
    /// 应用目录（绝对路径）。
    pub dir: String,
    /// 入口文件名；没有可编译的入口时为 `None`。
    pub entry: Option<String>,
    /// 构建清单；没构建过则 `None`。
    pub built: Option<Built>,
}

/// craft 根目录。
pub fn root(work_dir: &Path) -> PathBuf {
    work_dir.join("craft")
}

/// app-id 是否合法：非空、≤64、`[a-z0-9._-]`、首字符是字母或数字。
///
/// id 直接当目录名，所以这里与 nsh 的 `app_dir_name` 同口径：不接受路径分隔符、
/// `.` / `..`，且不走绝对路径。
pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID_LEN
        && id != "."
        && id != ".."
        && id.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'))
}

/// 某个 craft 应用的目录（校验 id；不保证目录存在）。
pub fn app_dir(work_dir: &Path, id: &str) -> Result<PathBuf> {
    if !valid_id(id) {
        return Err(Error::config(format!(
            "craft app-id 不合法：{id}（只接受小写字母、数字、`.` `_` `-`，≤{MAX_ID_LEN} 字符，首字符是字母或数字）"
        )));
    }
    Ok(root(work_dir).join(id))
}

/// 应用目录里可编译的入口（相对文件名）。
pub fn find_entry(app: &Path) -> Option<String> {
    for name in ENTRY_CANDIDATES {
        if app.join(name).is_file() {
            return Some((*name).to_owned());
        }
    }
    // 没有约定名时，接受唯一的顶层 .tsx（模型给别的名字也认）。
    let mut found: Vec<String> = std::fs::read_dir(app)
        .ok()?
        .filter_map(|e| e.ok())
        .filter_map(|e| e.file_name().to_str().map(str::to_owned))
        .filter(|n| {
            let lower = n.to_ascii_lowercase();
            lower.ends_with(".tsx") && !n.starts_with('.')
        })
        .collect();
    found.sort();
    if found.len() == 1 {
        Some(found.remove(0))
    } else {
        None
    }
}

/// 新建一个可编译的最小应用（目录、`nsh.json`、`App.tsx` 模板）。
///
/// 已存在 `App.tsx` 时拒绝覆盖 —— 模板不该悄悄盖掉模型写的东西。
pub fn scaffold(work_dir: &Path, id: &str, title: &str) -> Result<PathBuf> {
    let app = app_dir(work_dir, id)?;
    let entry = app.join("App.tsx");
    if entry.exists() {
        return Err(Error::config(format!(
            "{} 已存在，不覆盖（要重建请先自行删除）",
            entry.display()
        )));
    }
    std::fs::create_dir_all(&app)?;
    let config = app.join("nsh.json");
    if !config.exists() {
        let json = serde_json::json!({
            "id": format!("{ID_PREFIX}{id}"),
            "name": title,
            "version": "0.1.0",
            "build": 1,
            // 声明为空：craft 应用不向宿主多要任何能力（ADR-0037）。
            "capabilities": {},
        });
        std::fs::write(&config, serde_json::to_string_pretty(&json)?)?;
    }
    std::fs::write(&entry, TEMPLATE)?;
    Ok(app)
}

/// 模板：只用 `nsh` 的原生元素，不 import 任何包外文件。
const TEMPLATE: &str = r#"import { mount, signal, Text, View } from "nsh"

function App() {
  const count = signal(0)
  return (
    <View style={{ flex: 1, padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 20, fontWeight: "600" }}>Hello, Craft</Text>
      <Text onPress={() => count.set(count() + 1)}>点了 {count()} 次</Text>
    </View>
  )
}

mount(App)
"#;

/// 构建一个 craft 应用：TSX → `build/bundle.js`（ES module，只 import 原生模块）。
///
/// 同步阻塞（nsh-bundler 自己起 tokio runtime），调用方在 async 上下文里要
/// 用 `spawn_blocking` 包起来（见 `cli/commands/craft.rs`）。
pub fn build(work_dir: &Path, id: &str) -> Result<Built> {
    let app = app_dir(work_dir, id)?;
    if !app.is_dir() {
        return Err(Error::config(format!(
            "craft 应用不存在：{}（先 `pally craft new <id>`，或让模型把 App.tsx 写到那里）",
            app.display()
        )));
    }
    let entry_name = find_entry(&app).ok_or_else(|| {
        Error::config(format!(
            "{} 里没有入口：需要 App.tsx（或唯一的顶层 .tsx）",
            app.display()
        ))
    })?;

    // `nsh.json` 是应用自己的身份与声明来源，但**产物身份**始终加命名空间前缀：
    // 模型写的 id 不该决定宿主的存储目录。
    let config: Value = std::fs::read_to_string(app.join("nsh.json"))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or(Value::Null);
    let title = config
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or(id)
        .to_owned();
    let capabilities = config
        .get("capabilities")
        .cloned()
        .unwrap_or_else(|| serde_json::json!({}));
    let build_number = previous_build(&app).saturating_add(1);

    let mut app_info = nsh_bundler::AppInfo::default();
    app_info.id = Some(format!("{ID_PREFIX}{id}"));
    app_info.name = Some(title.clone());
    app_info.version = Some("0.1.0".to_owned());
    app_info.build = Some(build_number);

    let options = nsh_bundler::BundleOptions {
        entry: app.join(&entry_name),
        // 产物保持可读：craft 应用是模型现写的代码，出问题时人要能读它。
        minify: false,
        development: false,
        app: app_info,
        // 不切 chunk：单文件产物最省事，宿主 `Bundle::read` 直接吃。
        split: false,
        // 宿主服务哪些 UI set，就按哪些编译（桌面壳默认 `vec![nsh_base::registry()]`）。
        ui_sets: vec![nsh_base::registry().into()],
        asset_root_from: None,
    };

    let bundle = nsh_bundler::bundle(&options)
        .map_err(|e| Error::config(format!("craft 构建失败：{}", e.plain)))?;

    let out = app.join("build");
    std::fs::create_dir_all(&out)?;
    std::fs::write(out.join("bundle.js"), &bundle.code)?;
    match &bundle.source_map {
        Some(map) => std::fs::write(out.join("bundle.js.map"), map)?,
        None => {
            let _ = std::fs::remove_file(out.join("bundle.js.map"));
        }
    }
    let url_schemes = bundle.links.schemes().to_vec();
    let identity = serde_json::json!({
        "id": format!("{ID_PREFIX}{id}"),
        "name": title,
        "version": "0.1.0",
        "build": build_number,
        "schemes": url_schemes,
    });
    std::fs::write(
        out.join("app.json"),
        serde_json::to_string_pretty(&identity)?,
    )?;
    std::fs::write(
        out.join("capabilities.json"),
        serde_json::to_string_pretty(&capabilities)?,
    )?;

    let built = Built {
        schema_version: SCHEMA_VERSION,
        id: id.to_owned(),
        title,
        entry: entry_name,
        bundle: "build/bundle.js".to_owned(),
        build: build_number,
        bytes: bundle.code.len() as u64,
        built_at: crate::util::now_ms(),
        natives: bundle.natives,
        url_schemes,
        assets: bundle
            .assets
            .iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect(),
        capabilities,
    };
    std::fs::write(out.join("meta.json"), serde_json::to_string_pretty(&built)?)?;
    Ok(built)
}

/// 上一次的构建号（清单里没有就算 0）：构建号必须单调，产物与包的身份才有意义。
fn previous_build(app: &Path) -> u64 {
    std::fs::read_to_string(app.join("build/meta.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|v| v.get("build").and_then(Value::as_u64))
        .unwrap_or(0)
}

/// 列出 craft 应用（已构建与未构建都列）。
pub fn list(work_dir: &Path) -> Vec<App> {
    let root = root(work_dir);
    let Ok(entries) = std::fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut apps: Vec<App> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_dir())
        .filter_map(|e| e.file_name().to_str().map(str::to_owned))
        .filter(|id| valid_id(id))
        .map(|id| {
            let app = root.join(&id);
            App {
                id,
                dir: app.to_string_lossy().into_owned(),
                entry: find_entry(&app),
                built: read_meta(&app),
            }
        })
        .collect();
    apps.sort_by(|a, b| a.id.cmp(&b.id));
    apps
}

/// 读构建清单；版本不认识或没有就当选未构建。
fn read_meta(app: &Path) -> Option<Built> {
    let raw = std::fs::read_to_string(app.join("build/meta.json")).ok()?;
    let meta: Built = serde_json::from_str(&raw).ok()?;
    (meta.schema_version == SCHEMA_VERSION).then_some(meta)
}

/// 读产物（宿主取的就是它：ES module 文本）。
pub fn read_bundle(work_dir: &Path, id: &str) -> Result<String> {
    let path = app_dir(work_dir, id)?.join("build/bundle.js");
    std::fs::read_to_string(&path).map_err(|e| {
        Error::config(format!(
            "读不到 {}：{e}（先 `pally craft build {id}`）",
            path.display()
        ))
    })
}

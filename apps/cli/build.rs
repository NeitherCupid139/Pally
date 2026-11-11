//! 构建期把官方 rpi 生态插件（cdylib）内嵌进 pally 二进制（ADR-0032）。
//! 进二进制。插件工具语义依赖插件宿主的会话生命周期，rlib 直连只拿到注册壳，
//! 故必须保持 cdylib 形态；这里把七个官方 cdylib 随包内嵌，运行时由
//! `builtin_plugins::ensure` 按版本戳解包到 `<data_dir>/plugins`，开箱即用。
//! 内嵌空清单并打告警，运行时再告警一次（todo / goal / … 工具不可用）。
//! CI 快路径：`PALLY_PLUGINS_DIR` 指向已构建好的 cdylib 目录，跳过嵌套构建。
/// 从 `build-plugins.sh` 的 `plugins=( … )` 数组解析 name-version 列表，
/// name-version → cdylib 文件名（`lib` + 下划线名 + 平台扩展名）。
    let script = manifest.join("scripts").join("build-plugins.sh");
    // 逃生口（与桌面壳 NSH_ALLOW_STUB 同义）：显式不内嵌插件——跳过构建，
    // 内嵌空清单并打告警，运行时再告警一次。不静默降级。
            "cargo:warning=PALLY_PLUGINS_ALLOW_STUB=1：未内嵌官方插件；\
             todo/goal/plan-mode/ask-user/delegate_task/websearch/webfetch 工具将不可用。"
                    .unwrap_or_else(|e| panic!("复制插件 {f} 失败：{e}"));
        "未能从 build-plugins.sh 解析出插件列表".to_string()
        format!("缺少插件产物 {missing:?}（来源 {}）", source_dir.display())
        "官方 rpi 插件内嵌失败：{reason}。\n\
         先 cargo fetch 缓存插件源码，或设 PALLY_PLUGINS_DIR=<预构建目录>；\n\
         仅想在无插件环境编译？设 PALLY_PLUGINS_ALLOW_STUB=1（内嵌空清单，运行时告警）。"
/// 嵌套构建：调 `build-plugins.sh` 输出到 `plugins_out`。用隔离 target 与净化
        Ok(_) => println!("cargo:warning=build-plugins.sh 退出非零（详见上方 cargo 输出）"),
        Err(e) => println!("cargo:warning=运行 build-plugins.sh 失败：{e}"),
/// （`OUT_DIR/plugins`），故 cdylib 必须先落到那里。

//! 可画宿主原生组件的登记表（2026-11-13）：**注册即登记**，能力探针据此报名单。
//!
//! 以前探针手里有一份手抄的组件名清单：新增组件忘了往里加，就成了「宿主明明能画、
//! 模块却以为不能」，静默回落 TSX 兜底——没有任何报错。现在组件只能经
//! [`register`] 注册，名字在注册那一刻记下来，抄漏无处可漏。
//!
//! 只登记**可画**的组件（模块会按名字分流到原生渲染）。`PallyBridge` 是数据通道、
//! 探针自身是报名单的喇叭：两者都不进名单，仍直接 `components.register`。
//!
//! 注册发生在 `load` 之前的主线程，读取只发生在探针工厂里（同一线程）；用 `Mutex`
//! 只为满足 `static` 的 `Sync`。

use std::sync::Mutex;

use nsh_platform_macos::{ComponentFactory, Components};

static REGISTERED: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());

/// 注册一个可画组件并登记它的名字——**新组件必须走这里**（别直接 `components.register`，
/// 那样名字进不了名单，模块就永远走 TSX 兜底）。
pub(crate) fn register(components: &Components, name: &'static str, factory: ComponentFactory) {
    components.register(name, factory);
    crate::sync::lock(&REGISTERED).push(name);
}

/// 已登记（= 已注册）的组件名，按注册顺序。
pub(crate) fn registered() -> Vec<&'static str> {
    crate::sync::lock(&REGISTERED).clone()
}

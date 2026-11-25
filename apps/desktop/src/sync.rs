//! 宿主 glue 的锁取用：中毒也接着用，不再把一次 panic 叠成永久 abort。
//!
//! 宿主 glue 的 panic 会穿过 ObjC 帧直接打穿进程（nsh 里没有 `catch_unwind`），
//! 所以「锁中毒 → `.expect()` 再 panic」等于把一次崩溃坐实成每次必崩。
//! 这些锁护的都是简单标量 / 集合（录音会话、语音状态、通知基线），中毒者
//! 留下的不会是半更新结构，接着用是安全的。

/// 取锁并忽略中毒：`PoisonError` 直接解出内层 guard。
pub(crate) fn lock<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

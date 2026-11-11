//! 跨模块共用的小工具（时间 / 展示格式化）。
//!
//! 过去 `now_ms` / `short` / `truncate` / `fmt_time` 在 main、runtime、tools、
//! api 各自复制了一份；收敛到这里单一真源。

/// 当前 Unix 毫秒时间戳。
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

+/// 在**非 runtime 上下文**的线程上跑一段阻塞代码，取回结果。
+///
+/// `reqwest::blocking` 的客户端不能建在 async 上下文里：它探测用的
+/// current-thread runtime 在 async 线程上 drop 时，tokio 不允许阻塞，直接 panic
+/// （debug 构建必现）。所有同步 HTTP 都从这里绕开。
+pub fn off_runtime<T, F>(f: F) -> T
+where
+    F: FnOnce() -> T + Send + 'static,
+    T: Send + 'static,
+{
+    std::thread::spawn(f)
+        .join()
+        .unwrap_or_else(|payload| std::panic::resume_unwind(payload))
+}
+
/// 展示用短 id：取尾部 8 位（UUIDv7 前 48 位是毫秒时间戳，取前缀会撞）。
pub fn short(id: &str) -> String {
    let mut start = id.len().saturating_sub(8);
    while start < id.len() && !id.is_char_boundary(start) {
        start += 1;
    }
    id[start..].to_string()
}

/// 截断到 n 个字符（超出补省略号）。
pub fn truncate(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        return s.to_string();
    }
    let cut: String = s.chars().take(n).collect();
    format!("{cut}…")
}

/// 毫秒时间戳 → `MM-dd HH:MM:SS`（非法 / 非正值显示 `-`）。
pub fn fmt_time(ms: i64) -> String {
    if ms <= 0 {
        return "-".into();
    }
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|d| d.format("%m-%d %H:%M:%S").to_string())
        .unwrap_or_else(|| "-".into())
}

/// 宽松解析常见时间字符串为毫秒时间戳（解析失败返回 None）。
/// 接受 RFC2822（邮件）、RFC3339/ISO8601（日历）。
pub fn parse_time_ms(s: &str) -> Option<i64> {
    use chrono::{DateTime, Utc};
    if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
        return Some(dt.with_timezone(&Utc).timestamp_millis());
    }
    if let Ok(dt) = DateTime::parse_from_rfc2822(s) {
        return Some(dt.with_timezone(&Utc).timestamp_millis());
    }
    None
}

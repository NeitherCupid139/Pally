//! 跨模块共用的小工具（时间 / 展示格式化）。
//!
//! 过去 `now_ms` / `short` / `truncate` / `fmt_time` 在 main、runtime、tools、
//! api 各自复制了一份；收敛到这里单一真源。

/// 当前 Unix 毫秒时间戳。
pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_takes_tail() {
        let id = "0190a1b2-c3d4-7e5f-8a9b-c0d1e2f3a4b5";
        assert_eq!(short(id), "e2f3a4b5");
        assert_eq!(short("12345678"), "12345678");
        assert_eq!(short("abc"), "abc");
    }

    #[test]
    fn truncate_adds_ellipsis() {
        assert_eq!(truncate("hello", 10), "hello");
        assert_eq!(truncate("你好世界测试", 4), "你好世界…");
    }
}

//! 断线退避重连（P1.3）—— 纯状态机，时钟可注入，便于确定性验证。
//!
//! 策略：指数退避 + **全抖动（full jitter）**——在 `[0, min(cap, base·2^n)]`
//! 内均匀取值。这是 AWS 架构博客验证过的做法：比「退避值 ± 固定抖动」更能
//! 分散重连风暴。上限 [`RECONNECT_MAX_SECS`]，无放弃次数（个人 Agent 应
//! 永远重试；放弃是用户的决定，不是进程的）。
//!
//! 与续传的关系：重连成功后带 `last_acked_seq` 续传，本模块只管「隔多久再试」，
//! 不理解连接内容。

use std::time::Duration;

/// 首次重连等待基数。
pub const RECONNECT_BASE: Duration = Duration::from_secs(1);
/// 等待上限（一次指数抬升封顶）。
pub const RECONNECT_MAX: Duration = Duration::from_secs(60);

/// 指数退避 + 全抖动的等待时长。
///
/// `attempt` 从 0 计（第一次重连是 attempt 0）；
/// `rng01` 是调用方给的 `[0,1)` 随机数（可注入，测试确定）。
pub fn backoff_delay(attempt: u32, rng01: f64, base: Duration, max: Duration) -> Duration {
    // base·2^attempt，饱和乘法防溢出（attempt 可无限增长）。
    let exponential = base
        .checked_mul(2u32.saturating_pow(attempt.min(62)))
        .unwrap_or(max);
    let capped = exponential.min(max);
    debug_assert!((0.0..1.0).contains(&rng01), "rng01 必须在 [0,1)");
    let jitter_secs = capped.as_secs_f64() * rng01.clamp(0.0, 0.999_999);
    Duration::from_millis((jitter_secs * 1000.0) as u64).max(Duration::from_millis(1))
}

/// 重连决策器：调用方在每次连接失败后调用 [`ReconnectState::failed`]，
/// 拿到下次尝试要等多久；成功后调 [`ReconnectState::reset`]。
#[derive(Debug, Clone, Default)]
pub struct ReconnectState {
    attempt: u32,
}

impl ReconnectState {
    pub fn new() -> Self {
        Self { attempt: 0 }
    }

    /// 连接失败：推进尝试计数，返回下次等待时长（全抖动已生效）。
    pub fn failed(&mut self, rng01: f64) -> Duration {
        let delay = backoff_delay(self.attempt, rng01, RECONNECT_BASE, RECONNECT_MAX);
        self.attempt = self.attempt.saturating_add(1);
        delay
    }

    /// 连接成功：清零（下次断线从头退避，不继承历史）。
    pub fn reset(&mut self) {
        self.attempt = 0;
    }

    /// 当前尝试计数（观测用）。
    pub fn attempt(&self) -> u32 {
        self.attempt
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exponential_growth_is_capped() {
        // 无抖动（rng→1）时序列 = (base·2^n − ε)：999ms, 1s, 3s, 7s, 15s, 31s, 59s…
        let near_one = 0.999_999;
        assert_eq!(
            backoff_delay(0, near_one, RECONNECT_BASE, RECONNECT_MAX).as_millis(),
            999
        );
        assert_eq!(
            backoff_delay(1, near_one, RECONNECT_BASE, RECONNECT_MAX).as_secs(),
            1
        );
        assert_eq!(
            backoff_delay(2, near_one, RECONNECT_BASE, RECONNECT_MAX).as_secs(),
            3
        );
        assert_eq!(
            backoff_delay(3, near_one, RECONNECT_BASE, RECONNECT_MAX).as_secs(),
            7
        );
        assert_eq!(
            backoff_delay(7, near_one, RECONNECT_BASE, RECONNECT_MAX).as_secs(),
            59 // min(128s, 60s) · 0.999999 = 59
        );
        assert_eq!(
            backoff_delay(20, near_one, RECONNECT_BASE, RECONNECT_MAX).as_secs(),
            59 // 饱和封顶：2^20·1s 远超 60s
        );
    }

    #[test]
    fn jitter_never_exceeds_cap_and_never_zero() {
        for attempt in 0..12u32 {
            for rng in [0.0f64, 0.3, 0.7, 0.999_999] {
                let d = backoff_delay(attempt, rng, RECONNECT_BASE, RECONNECT_MAX);
                assert!(d >= Duration::from_millis(1), "全抖动下界 1ms");
                assert!(d <= RECONNECT_MAX, "不超过封顶");
            }
        }
    }

    #[test]
    fn huge_attempt_does_not_overflow() {
        // u32::MAX 次失败后仍返回有效时长（saturating_pow + checked_mul）。
        let d = backoff_delay(u32::MAX, 0.5, RECONNECT_BASE, RECONNECT_MAX);
        assert!(d <= RECONNECT_MAX);
    }

    #[test]
    fn state_advances_and_resets() {
        let mut st = ReconnectState::new();
        let d1 = st.failed(0.5);
        let d2 = st.failed(0.5);
        assert!(
            d2.as_millis() >= d1.as_millis() / 2,
            "指数抬升（同 rng 下不保证单调，但期望区间扩大）"
        );
        assert_eq!(st.attempt(), 2);
        st.reset();
        assert_eq!(st.attempt(), 0);
        let d3 = st.failed(0.5);
        assert!(d3 < RECONNECT_MAX);
    }
}

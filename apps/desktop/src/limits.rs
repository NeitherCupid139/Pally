//! 沙箱限额分级（P1.10）—— 按屏类型给 NSH VM 不同的 [`Limits`]。
//!
//! 依据：`nsh-core` 的 `Limits`（memory_bytes / stack_bytes / load_budget /
//! call_budget / max_op_values / max_canvas_ops / max_nodes）。默认是
//! 「嵌入式模块」档（256 MB 堆）；本壳按界面用途调档：
//!
//! | 屏 | 内存 | 节点上限 | 理由 |
//! | --- | --- | --- | --- |
//! | 主 app（会话/任务/设置） | 768 MB | 400k | 常驻长会话 + 大列表，收益最高 |
//! | 组件画廊 | 512 MB | 600k | 单屏铺全部组件示例，节点数远超业务页 |
//!
//! 原则（PRD §3.4 / 铁律）：限额只影响**沙箱资源**，不参与业务判定；
//! 超限由引擎按 `nsh-core` 的语义终止/报错，壳不做降级猜测。
//! 开发宿主（`nsh dev`）走 NSH 自带默认，不在这里改。

use std::time::Duration;

use nsh_platform_macos::Limits;

/// 主 app：常驻长会话 + 任务/审批/连接器列表，给足堆与节点。
pub fn main_app() -> Limits {
    Limits {
        memory_bytes: 768 << 20,
        max_nodes: 400_000,
        // 加载预算沿用默认（10s）；主包约 380 KB，远小于该时限。
        ..Limits::default()
    }
}

/// 组件画廊：一屏铺大量示例组件（含 Canvas / List 虚拟化格），节点上限抬高。
pub fn gallery() -> Limits {
    Limits {
        memory_bytes: 512 << 20,
        max_nodes: 600_000,
        // 画廊的重绘比业务页密集；单次调用预算放宽到 3s（默认 2s）。
        call_budget: Duration::from_secs(3),
        ..Limits::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tiers_are_ordered_and_sane() {
        let main = main_app();
        let gal = gallery();
        // 主 app 堆最大；画廊节点上限最高；两者都不低于嵌入式默认。
        assert!(main.memory_bytes >= Limits::default().memory_bytes);
        assert!(gal.memory_bytes >= Limits::default().memory_bytes);
        assert!(main.memory_bytes > gal.memory_bytes || main.max_nodes != gal.max_nodes);
        assert!(gal.max_nodes > main.max_nodes);
        // 限额不得低于保守下限（防止手滑把主 app 调成 64MB 之类）。
        assert!(main.memory_bytes >= 512 << 20);
        assert!(main.max_nodes >= 200_000);
    }
}

//! 任务后反思（自进化第三级）：任务失败时后台一次轻量 LLM 调用提炼教训
//! （Reflexion 同款——只在失败时写），产出 0–2 条**候选**（Soul 调整句 /
//! 长期记忆事实）落 `suggestions` 表。执行永远由用户 accept 触发——注入前
//! 必经人审（Cursor Memories 的教训：未经人审的持久事实不得自动注入）。

use crate::engine::{ModelDescriptor, ModelProvider};
use crate::error::Result;
use crate::proactive::Suggestion;
use crate::store::Store;

/// 过去 24h 最多生成几条反思提案（防失败风暴刷屏；与 proactive 预算同口径）。
const DAILY_BUDGET: u32 = 3;
/// 单条提案正文上限（字符）。
const PROPOSAL_MAX_CHARS: usize = 120;

const REFLECTION_SYSTEM: &str = "你是个人助理的自我复盘器。给你一次失败任务的概述，\
提炼 0-2 条对以后有长期价值的教训，每条一行、以 `soul: ` 或 `memory: ` 开头：\
soul = 对助理做事或说话方式的调整（会写进人格底稿），\
memory = 关于用户的事实、偏好或约定（会写进长期记忆）。\
只写长期有效的，不写一次性细节，不写道歉或空话。没有值得记的就什么都不输出。";

/// 解析模型输出：每行 `soul: ` / `memory: ` 前缀，各最多一条、共最多两条；
/// 空行 / 无前缀 / 超限行丢弃。
fn parse_proposals(raw: &str) -> Vec<(bool, String)> {
    let mut out = Vec::new();
    let mut soul_seen = false;
    let mut mem_seen = false;
    for line in raw.lines() {
        let line = line.trim();
        let (is_soul, body) = match line.strip_prefix("soul:") {
            Some(b) => (true, b),
            None => match line.strip_prefix("memory:") {
                Some(b) => (false, b),
                None => continue,
            },
        };
        let body = body.trim();
        if body.is_empty() || (is_soul && soul_seen) || (!is_soul && mem_seen) {
            continue;
        }
        if is_soul {
            soul_seen = true;
        } else {
            mem_seen = true;
        }
        out.push((is_soul, crate::util::truncate(body, PROPOSAL_MAX_CHARS)));
        if out.len() >= 2 {
            break;
        }
    }
    out
}

/// 生成并落库一次失败任务的反思提案。模型不可用（faux / 离线 / 无 Key）由
/// 调用方在 resolve 阶段跳过；这里失败也只返回 Err 由 spawn 侧吞掉——
/// 反思是尽力而为，绝不影响主流程。返回实际落库条数。
pub async fn run_reflection(
    store: Store,
    provider: ModelProvider,
    model: ModelDescriptor,
    task_id: String,
    title: String,
    error: String,
    bot_id: Option<String>,
) -> Result<usize> {
    // 预算：只数反思来源，别被 proactive 的建议量挤占。
    let day_ago = crate::util::now_ms() - 24 * 60 * 60 * 1000;
    if store.recent_suggestion_count_source("reflection", day_ago)? >= DAILY_BUDGET {
        return Ok(0);
    }
    let prompt = format!(
        "任务标题：{}\n失败原因：{}\n\n提炼教训（每行以 soul: 或 memory: 开头，最多 2 行）：",
        crate::util::truncate(&title, 100),
        crate::util::truncate(&error, 300)
    );
    let raw = crate::engine::complete_once(&provider, &model, REFLECTION_SYSTEM, &prompt).await?;
    let now = crate::util::now_ms();
    let mut inserted = 0;
    for (is_soul, body) in parse_proposals(&raw) {
        // Soul 调整必须有归属助理（按标题前缀解析），否则没法注入，直接跳过。
        if is_soul && bot_id.is_none() {
            continue;
        }
        let s = Suggestion {
            id: format!("sug_{}", uuid::Uuid::now_v7().simple()),
            source: if is_soul {
                "reflection:soul".into()
            } else {
                "reflection:memory".into()
            },
            // soul 提案挂 bot id（accept 时知道往谁身上追加）；memory 提案挂任务 id（溯源）。
            ext_id: if is_soul {
                bot_id.clone().expect("soul 需要 bot_id")
            } else {
                task_id.clone()
            },
            title: if is_soul {
                "Soul 调整建议".into()
            } else {
                "长期记忆建议".into()
            },
            detail: body,
            risk: "R1".into(),
            reason: format!("任务 {} 失败后的自我复盘", task_id),
            status: "pending".into(),
            created_at: now,
        };
        let dedupe = format!(
            "reflection:{}:{}:{}",
            task_id,
            if is_soul { "soul" } else { "memory" },
            inserted
        );
        if store.insert_suggestion_dedup(&s, &dedupe, now)?.is_some() {
            inserted += 1;
        }
    }
    Ok(inserted)
}

#[cfg(test)]
mod reflection_tests {
    use super::*;
    // 测试脚手架直接引 faux provider（session/mod.rs 同款先例；生产代码的
    // rpi-* 引用仍只在 loop/，ADR-0006 不受影响）。
    use rpi_ai::providers::faux::{FauxProvider, FauxScript};

    #[test]
    fn parse_keeps_prefixed_lines_and_caps() {
        let raw = "soul: 回复再短一点\n随便一句话\nmemory: 用户对花生过敏\nsoul: 第二条 soul 应被丢弃\nmemory: 第二条 memory 应被丢弃";
        let out = parse_proposals(raw);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0], (true, "回复再短一点".to_string()));
        assert_eq!(out[1], (false, "用户对花生过敏".to_string()));
        assert!(parse_proposals("soul:\n没有前缀的行").is_empty());
    }

    // 端到端：faux provider 给固定复盘输出 → 提案落 suggestions（pending）。
    #[tokio::test]
    async fn run_reflection_persists_pending_proposals() {
        let s = Store::in_memory().expect("in-memory store");
        let script = FauxScript::new().with_text("soul: 回复再短一点\nmemory: 用户对花生过敏");
        let provider = FauxProvider::new(script);
        let model = provider.default_model().clone();
        let n = run_reflection(
            s.clone(),
            provider,
            model,
            "t1".into(),
            "bot:b1:整理周报".into(),
            "模型超时".into(),
            Some("b1".into()),
        )
        .await
        .expect("reflection ok");
        assert_eq!(n, 2);
        let pending = s.list_suggestions("pending", 10).unwrap();
        assert_eq!(pending.len(), 2);
        let soul = pending
            .iter()
            .find(|p| p.source == "reflection:soul")
            .unwrap();
        assert_eq!(soul.ext_id, "b1"); // soul 提案挂 bot id
        assert_eq!(soul.detail, "回复再短一点");
        let mem = pending
            .iter()
            .find(|p| p.source == "reflection:memory")
            .unwrap();
        assert_eq!(mem.ext_id, "t1"); // memory 提案挂任务 id
                                      // 预算内重跑：dedupe_key 带序号会再落两条，但 24h 总量到 3 后封顶。
        let script2 = FauxScript::new().with_text("soul: 更简短");
        let provider2 = FauxProvider::new(script2);
        let model2 = provider2.default_model().clone();
        let n2 = run_reflection(
            s.clone(),
            provider2,
            model2,
            "t2".into(),
            "bot:b1:另一件事".into(),
            "又失败了".into(),
            Some("b1".into()),
        )
        .await
        .expect("second ok");
        assert_eq!(n2, 1); // 只落 1 条就到 DAILY_BUDGET=3
        let n3 = run_reflection(
            s.clone(),
            FauxProvider::new(FauxScript::new().with_text("soul: 再来")),
            {
                let p = FauxProvider::new(FauxScript::new());
                p.default_model().clone()
            },
            "t3".into(),
            "bot:b1:第三件事".into(),
            "还失败".into(),
            Some("b1".into()),
        )
        .await
        .expect("third ok");
        assert_eq!(n3, 0); // 预算耗尽，静默为 0
    }
}

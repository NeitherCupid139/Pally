//! IM 自动回复：入站消息 → 绑定助理的聊天回合 → 回复发回通道。
//!
//! 绑定存在才派发（`im.json` 的 `bindings` 表；未绑定 = 面板手动模式，静默
//! 跳过）。回合走与 UI 完全同一条 [`chat_send`] 管线——turn 锁 / steering /
//! 审批 / 审计 `chat:<bot>` 全都生效，对话自然落进该助理的会话 feed。回复
//! 等待：即时窗（`REPLY_WAIT_SECS`）之后继续轮询 chat feed 至多 90s，连续
//! 两轮无新行视为稳定后**一次性**发回通道；等不到（审批闸门 / 超时 / 静默）
//! 就不发——不伪造回复。

use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::im::{ImManager, Message, Provider, MAX_TEXT_CHARS};
use crate::runtime::chat::{chat_send, ChatIntent, SILENT};
use crate::runtime::Runtime;

/// feed 轮询间隔。
const POLL_MS: u64 = 2000;
/// 回复等待上限：审批闸门 / 长工具链的回合不无限等。
const MAX_WAIT_SECS: u64 = 90;
/// 连续几轮 feed 无新行视为回复已稳定。
const STABLE_POLLS: u32 = 2;

/// 入站消息钩子：出站 / 空文本 / 未绑定 / 无运行时都静默跳过。
/// 各 provider 的缓存插入点在**真正插入新消息**后调用（去重在上游完成）。
pub(crate) fn hook_inbound(manager: &Arc<ImManager>, provider: Provider, message: &Message) {
    if message.outgoing || message.text.trim().is_empty() {
        return;
    }
    let Some(bot_id) = manager.binding(provider) else {
        return;
    };
    let Some(rt) = manager.runtime() else {
        return;
    };
    let manager = Arc::clone(manager);
    let chat_id = message.chat_id.clone();
    let text = message.text.clone();
    tokio::spawn(async move {
        if let Err(e) = reply_once(&rt, &manager, provider, &bot_id, &chat_id, &text).await {
            tracing::warn!(
                target: "pally::im",
                provider = provider.as_str(),
                error = %e,
                "IM 自动回复失败"
            );
        }
    });
}

async fn reply_once(
    rt: &Arc<Runtime>,
    manager: &Arc<ImManager>,
    provider: Provider,
    bot_id: &str,
    chat_id: &str,
    text: &str,
) -> crate::error::Result<()> {
    let outcome = chat_send(
        rt,
        Some(bot_id),
        text,
        ChatIntent {
            title: None,
            model_profile: None,
            project: None,
            edit_seq: None,
        },
        false,
    )
    .await?;
    let after = outcome.user_seq;

    // 等回复稳定：回合在途时 assistant 行持续追加，连续两轮无新行即收口。
    let deadline = Instant::now() + Duration::from_secs(MAX_WAIT_SECS);
    let mut last: Vec<String> = Vec::new();
    let mut stable = 0u32;
    loop {
        tokio::time::sleep(Duration::from_millis(POLL_MS)).await;
        let rows = rt
            .store
            .chat_assistant_since(Some(bot_id), after, 50)
            .unwrap_or_default();
        let texts: Vec<String> = rows
            .into_iter()
            .filter(|row| row.text.trim() != SILENT)
            .map(|row| row.text)
            .collect();
        if !texts.is_empty() && texts == last {
            stable += 1;
            if stable >= STABLE_POLLS {
                break;
            }
        } else {
            stable = 0;
            last = texts;
        }
        if Instant::now() >= deadline {
            break;
        }
    }

    if last.is_empty() {
        tracing::info!(
            target: "pally::im",
            provider = provider.as_str(),
            bot = %bot_id,
            "IM 回合无文本回复（审批闸门 / 超时 / 静默），不回写通道"
        );
        return Ok(());
    }
    // 只让最新一轮发回通道：等待期间又来了新用户消息（新回合接管）就放弃，
    // 回复由新回合的钩子负责——否则同一段回复会被两个钩子各发一次。
    let newer_turn = rt
        .store
        .recent_chat_messages(bot_id, 50)
        .unwrap_or_default()
        .into_iter()
        .rev()
        .find(|row| row.role == "user")
        .map(|row| row.seq > after)
        .unwrap_or(false);
    if newer_turn {
        tracing::info!(
            target: "pally::im",
            provider = provider.as_str(),
            bot = %bot_id,
            "IM 回合已被更新的用户消息接管，本轮不回写通道"
        );
        return Ok(());
    }
    let reply: String = last.join("\n").chars().take(MAX_TEXT_CHARS).collect();
    manager.send(provider, chat_id, &reply).await?;
    tracing::info!(
        target: "pally::im",
        provider = provider.as_str(),
        bot = %bot_id,
        chars = reply.chars().count(),
        "IM 自动回复已发回通道"
    );
    Ok(())
}

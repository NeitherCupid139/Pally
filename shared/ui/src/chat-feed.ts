// 对话 feed 快照的应用判定（ADR-0033/0040）：壳按 `pally.chatSeq` 游标增量消费
// assistant 行，但 CLI 对 A2UI 流回合的 feed 行是「回合开始即插空行、正文随帧
// 原地 UPDATE」（`store/a2ui.rs` 的 `a2ui_start_stream` / 帧变更），行号 seq 不变。
// 只按 `seq > 游标` 判新时，游标一旦越过在途回合的空占位行，完成后的正文就永远
// 到不了——表现就是「发了消息，对话里不显示回复」（2026-11-17 人工报）。
// 所以除新行外，正文相对上次见到的快照有变化的旧行也要重放；从未记录过正文的
// 旧行（上游历史，或旧版本按旧逻辑被跳过的行）补放一次——应用按稳定 id 幂等，
// 已在会话里的行原位更新，不会重复；空正文行由应用层的 hasText 守卫拦住。

/** 快照行参与应用判定只需要这两个字段（bridge 的 `ChatFeedRow` 结构兼容）。 */
export interface ChatFeedRowLite {
  seq: number
  text: string
}

/** 快照行 → 本轮要应用的行（新行在前，其余按快照顺序）。泛型保住调用方的完整行
 * 类型（应用层还要读 `bot_id` / `created_at` / `source_message_id`）。
 * `cursor` 是调用时刻的游标（select 内部不推进游标，由调用方按返回的新行推进）。 */
export function selectChatRowsToApply<T extends ChatFeedRowLite>(
  rows: T[],
  cursor: number,
  consumedTexts: ReadonlyMap<number, string>,
): T[] {
  const fresh: T[] = []
  const restale: T[] = []
  for (const row of rows) {
    const seen = consumedTexts.get(row.seq)
    if (seen === undefined) {
      if (row.seq > cursor) fresh.push(row)
      else restale.push(row)
    } else if (seen !== row.text) {
      restale.push(row)
    }
  }
  return [...fresh, ...restale]
}

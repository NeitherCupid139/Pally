// composer-mention.ts —— 输入框 `@` 提及的纯解析、过滤与提示词序列化。
//
// 支持四类对象：目录（dir）/ 文件（file）/ 技能（skill）/ 应用（app）。
// 纯函数不依赖宿主或 UI，便于在 headless 测试里确定性校验。

import type { AppId } from "./data"

export type ComposerMentionKind = "dir" | "file" | "skill" | "app"
export type ComposerMentionTab = "all" | "files" | "skills" | "apps"

export interface WorkspaceFileEntry {
  path: string
  name: string
  kind: "dir" | "file"
}

export interface ComposerMentionItem {
  /** 跨类唯一键，用于去重与渲染 key（如 `dir:src` / `file:README.md` / `skill:s1` / `app:mail`）。 */
  key: string
  kind: ComposerMentionKind
  /** 业务标识：目录/文件为相对路径，技能为 skill id，应用为 AppId。 */
  id: string
  /** 展示名。 */
  label: string
  /** 辅助说明：目录/文件为相对路径，技能为指令摘要，应用为分类说明。 */
  detail?: string
  /** 应用类条目的图标标识。 */
  appId?: AppId
}

export interface ActiveMentionMatch {
  /** `@` 符号在输入框正文中的起始下标。 */
  start: number
  /** 当前提及片段的结束下标（等于正文末尾）。 */
  end: number
  /** `@` 之后的检索词（不含空白）。 */
  query: string
}

/** 邮箱等场景里 `@` 紧跟在字母 / 数字 / 点号之后，不应误触发 `@` 菜单。 */
const EMAIL_LOCAL_CHAR = /[A-Za-z0-9._+-]/

/**
 * 识别输入框末尾正在输入的 `@query` 片段：
 * - `@` 必须在行首，或紧跟空白/非邮箱字符（如中文标点、括号、汉字）；
 * - `@` 之后不能含空白字符或另一个 `@`。
 */
export function parseActiveMention(text: string): ActiveMentionMatch | null {
  if (!text) return null
  const at = text.lastIndexOf("@")
  if (at < 0) return null
  if (at > 0 && EMAIL_LOCAL_CHAR.test(text[at - 1])) return null
  const query = text.slice(at + 1)
  if (/[\s@]/.test(query)) return null
  return { start: at, end: text.length, query }
}

/** 选中某项后把输入框里的 `@query` 片段摘掉，并规整相邻多余空格。 */
export function stripActiveMention(text: string, match: ActiveMentionMatch): string {
  const before = text.slice(0, match.start)
  const after = text.slice(match.end)
  if (before.endsWith(" ") && after.startsWith(" ")) {
    return before + after.slice(1)
  }
  return before + after
}

/** 按当前标签与检索词过滤并排序候选项。 */
export function filterMentionItems(
  items: readonly ComposerMentionItem[],
  tab: ComposerMentionTab,
  query: string,
  limit = 40,
): ComposerMentionItem[] {
  const q = query.trim().toLowerCase()
  const byTab = items.filter((item) => {
    if (tab === "all") return true
    if (tab === "files") return item.kind === "dir" || item.kind === "file"
    if (tab === "skills") return item.kind === "skill"
    return item.kind === "app"
  })
  if (!q) return byTab.slice(0, limit)

  const scored: Array<{ rank: number; item: ComposerMentionItem }> = []
  for (const item of byTab) {
    const label = item.label.toLowerCase()
    const id = item.id.toLowerCase()
    const detail = (item.detail ?? "").toLowerCase()
    let rank = -1
    if (label === q || id === q) rank = 0
    else if (label.startsWith(q) || id.startsWith(q)) rank = 1
    else if (label.includes(q)) rank = 2
    else if (id.includes(q) || detail.includes(q)) rank = 3
    if (rank >= 0) scored.push({ rank, item })
  }
  scored.sort((a, b) => a.rank - b.rank)
  return scored.slice(0, limit).map((s) => s.item)
}

/** 发送消息时把已选中的 `@` 芯片序列化成结构化上下文前缀，交由 CLI 助理消费。 */
export function formatMentionPrompt(item: ComposerMentionItem): string {
  switch (item.kind) {
    case "dir":
      return `[引用目录: ${item.id}]`
    case "file":
      return `[引用文件: ${item.id}]`
    case "skill":
      return `[使用技能: ${item.label}]`
    case "app":
      return `[使用应用: ${item.label}]`
  }
}

/** 各类型在芯片与菜单里的标签与配色。 */
export const MENTION_KIND_META: Record<
  ComposerMentionKind,
  { tag: string; color: string; bg: string; border: string }
> = {
  dir: { tag: "目录", color: "#D97706", bg: "rgba(217,119,6,0.10)", border: "rgba(217,119,6,0.35)" },
  file: { tag: "文件", color: "#2563EB", bg: "rgba(37,99,235,0.10)", border: "rgba(37,99,235,0.35)" },
  skill: { tag: "技能", color: "#7C3AED", bg: "rgba(124,58,237,0.10)", border: "rgba(124,58,237,0.35)" },
  app: { tag: "应用", color: "#059669", bg: "rgba(5,150,105,0.10)", border: "rgba(5,150,105,0.35)" },
}

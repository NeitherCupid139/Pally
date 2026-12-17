// [INPUT]: 依赖 nsgo 的 Storage 与 ./git 的 Agent 调用包装、./settings 的类型
// [OUTPUT]: 导出 AiMessage/AiSession、createAiSession、loadAiSessions、persistAiSessions、agentNameOf、runAgentReply、cleanCodeReply
// [POS]: editor/ 的 AI 会话数据层。多会话持久化到本地 Storage，单会话消息上限 120 条；runAgentReply 在内置模型与外部 CLI Agent 之间路由。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Storage } from "nsgo";
import { type AgentInfo, type AgentMessage, builtinChat, runExternalAgent } from "./git";

export interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: string;
}

export interface AiSession {
  id: string;
  title: string;
  agentId: string;
  messages: AiMessage[];
  createdAt: string;
}

export const AI_SESSIONS_KEY = "pally.editor.ai.sessions.v1";
export const AI_ACTIVE_KEY = "pally.editor.ai.active.v1";

let seq = 0;
function uid(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

function nowLabel(): string {
  const d = new Date();
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

export function createAiSession(agentId: string, title?: string): AiSession {
  return {
    id: uid("s"),
    title: title ?? "新对话",
    agentId,
    messages: [],
    createdAt: new Date().toISOString(),
  };
}

export async function loadAiSessions(): Promise<{ sessions: AiSession[]; activeId: string } | null> {
  try {
    const raw = await Storage.getItem(AI_SESSIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiSession[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const sessions = parsed
      .filter((s) => s && Array.isArray(s.messages))
      .map((s) => ({ ...s, messages: s.messages.slice(-120) }))
      .slice(-20);
    if (sessions.length === 0) return null;
    const active = (await Storage.getItem(AI_ACTIVE_KEY)) || sessions[sessions.length - 1].id;
    return { sessions, activeId: sessions.some((s) => s.id === active) ? active : sessions[sessions.length - 1].id };
  } catch {
    return null;
  }
}

export async function persistAiSessions(sessions: AiSession[], activeId: string): Promise<void> {
  try {
    await Storage.setItem(AI_SESSIONS_KEY, JSON.stringify(sessions.slice(-20)));
    await Storage.setItem(AI_ACTIVE_KEY, activeId);
  } catch {
    // 忽略存储不可用
  }
}

export function agentNameOf(agents: AgentInfo[], agentId: string): string {
  if (agentId === "builtin") return "内置模型";
  return agents.find((a) => a.id === agentId)?.name ?? agentId;
}

export function messageOf(role: AiMessage["role"], content: string): AiMessage {
  return { id: uid("m"), role, content, at: nowLabel() };
}

export function nextSessionTitle(prompt: string): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  return clean.length > 22 ? clean.slice(0, 22) + "…" : clean || "新对话";
}

export async function runAgentReply(
  agentId: string,
  prompt: string,
  history: AgentMessage[],
  provider: string,
  model: string,
  apiKey: string,
): Promise<string> {
  if (agentId === "builtin") {
    return builtinChat(provider, model, apiKey, [...history, { role: "user", content: prompt }]);
  }
  return runExternalAgent(agentId, prompt);
}

/** 从回复中提取代码块或整段内容，用于提交信息与冲突文件回写。 */
export function extractReplyContent(reply: string): string {
  const fence = /```[a-zA-Z0-9_-]*\n([\s\S]*?)```/m.exec(reply);
  if (fence && fence[1]) return fence[1].trim();
  return reply.trim();
}

export function firstLineOf(reply: string): string {
  const text = extractReplyContent(reply);
  const line = text.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? text;
  return line.replace(/^["'`]+|["'`]+$/g, "").slice(0, 120);
}

// [INPUT]: 依赖 Go 桥模块 pally/native 的 git 与 Agent 函数
// [OUTPUT]: 导出 GitChange/GitStatus/GitCommit/AgentInfo/AgentMessage 类型与 fetchGitStatus/fetchGitLog/fetchGitShow/fetchGitDiff/commitGit/fetchGitConflicts/readRepoFile/writeRepoFile/fetchAgents/runExternalAgent/builtinChat 等包装
// [POS]: editor/ 的 Git 与 Agent 数据层。解析桥返回的 JSON，统一错误与空结果，供侧栏、Diff 页与 AI 面板调用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  builtinChat as goBuiltinChat,
  detectAgents,
  gitCommit,
  gitConflicts,
  gitDiff,
  gitLog,
  gitShow,
  gitStatus,
  readRepoFile as goReadRepoFile,
  runExternalAgent as goRunExternalAgent,
  runtimeInfo,
  workspaceRoot,
  writeRepoFile as goWriteRepoFile,
} from "pally/native";

export interface GitChange {
  path: string;
  code: string;
  status: string;
  staged: boolean;
  unstaged: boolean;
}

export interface GitStatus {
  branch: string;
  changes: GitChange[];
  error?: string;
}

export interface GitCommit {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  refs: string;
}

export interface GitConflict {
  path: string;
  code: string;
  status: string;
}

export interface AgentInfo {
  id: string;
  name: string;
  desc: string;
  command: string;
  available: boolean;
}

export interface AgentMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export async function fetchGitStatus(): Promise<GitStatus> {
  try {
    const raw = await gitStatus();
    const parsed = JSON.parse(raw) as GitStatus;
    return {
      branch: parsed.branch || "main",
      changes: Array.isArray(parsed.changes) ? parsed.changes : [],
      error: parsed.error,
    };
  } catch (err) {
    return { branch: "", changes: [], error: String(err) };
  }
}

export async function fetchGitLog(limit: number): Promise<GitCommit[]> {
  try {
    const raw = await gitLog(limit);
    const parsed = JSON.parse(raw) as GitCommit[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchGitShow(hash: string): Promise<string> {
  return gitShow(hash);
}

export async function fetchGitDiff(path: string): Promise<string> {
  return gitDiff(path);
}

export async function commitGit(message: string): Promise<string> {
  return gitCommit(message);
}

export async function fetchGitConflicts(): Promise<GitConflict[]> {
  try {
    const raw = await gitConflicts();
    const parsed = JSON.parse(raw) as GitConflict[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function readRepoFile(path: string): Promise<string> {
  return goReadRepoFile(path);
}

export async function writeRepoFile(path: string, content: string): Promise<string> {
  return goWriteRepoFile(path, content);
}

export async function fetchAgents(): Promise<AgentInfo[]> {
  try {
    const raw = await detectAgents();
    const parsed = JSON.parse(raw) as AgentInfo[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function runExternalAgent(id: string, prompt: string): Promise<string> {
  return goRunExternalAgent(id, prompt);
}

export async function builtinChat(provider: string, model: string, apiKey: string, messages: AgentMessage[]): Promise<string> {
  return goBuiltinChat(provider, model, apiKey, JSON.stringify(messages));
}

export function workspaceRootOf(): string {
  try {
    return workspaceRoot();
  } catch {
    return "";
  }
}

export function runtimeInfoOf(): string {
  try {
    return runtimeInfo();
  } catch {
    return "";
  }
}

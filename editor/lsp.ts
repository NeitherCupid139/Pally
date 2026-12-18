// [INPUT]: 依赖 pally/native 的 lspComplete 与 lspStatus
// [OUTPUT]: 导出 LspCompletionItem、LspCompletionPayload、LspServerStatus、completeAt、lspServers
// [POS]: editor/ 的 LSP 数据层。把当前文件内容与光标位置发给 Go 桥，由语言服务器（未安装时退回文档内标识符）返回补全项。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { lspComplete as goLspComplete, lspStatus as goLspStatus } from "pally/native";

export interface LspPosition {
  line: number;
  column: number;
}

export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}

export interface LspCompletionItem {
  label: string;
  kind?: string;
  detail?: string;
  insertText?: string;
  filterText?: string;
  sortText?: string;
  documentation?: string;
  range?: LspRange | null;
}

export interface LspCompletionPayload {
  source: "lsp" | "fallback";
  server?: string;
  message?: string;
  items: LspCompletionItem[];
}

export interface LspServerStatus {
  name: string;
  command: string;
  available: boolean;
}

function emptyPayload(message: string): LspCompletionPayload {
  return { source: "fallback", items: [], message };
}

export async function completeAt(
  fileId: string,
  language: string,
  content: string,
  line: number,
  column: number,
  query: string,
): Promise<LspCompletionPayload> {
  try {
    const raw = await goLspComplete(fileId, language, content, line, column, query);
    const parsed = JSON.parse(raw) as LspCompletionPayload;
    return {
      source: parsed.source === "lsp" ? "lsp" : "fallback",
      server: parsed.server,
      message: parsed.message,
      items: Array.isArray(parsed.items) ? parsed.items : [],
    };
  } catch (err) {
    return emptyPayload(String(err));
  }
}

export async function lspServers(): Promise<Record<string, LspServerStatus>> {
  try {
    const raw = await goLspStatus();
    return JSON.parse(raw) as Record<string, LspServerStatus>;
  } catch {
    return {};
  }
}

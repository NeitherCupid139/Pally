// [INPUT]: 无运行时依赖（纯数据契约）
// [OUTPUT]: 导出 OutputCategory、SourceKind、SourceSection、Notebook、BookSession、NotebookSource、NotebookCitation、NotebookMessage、KnowledgeIdea、ResearchTodo、TodoStatus、ArtifactKind、StudioSkill、StudioArtifact
// [POS]: 书籍研究工作台统一契约层。支持全局无约束条目（notebookId 为 null）与单书强绑定资产；每本书持有可折叠历史会话（BookSession）、可完整通读的文献分节（SourceSection）与按文稿/音视/演练/展示四类归档的目录精华。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type OutputCategory = "doc" | "media" | "practice" | "visual";

export type SourceKind = "pdf" | "web" | "audio" | "video" | "note";

export type ArtifactKind =
  | "paper"
  | "speaking"
  | "vocabulary"
  | "reading"
  | "broadcast"
  | "video"
  | "slides"
  | "image"
  | "board";

export type ArtifactStatus = "draft" | "working" | "done";
export type TodoStatus = "planned" | "doing" | "done";

export interface SourceSection {
  id: string;
  heading: string;
  body: string;
}

export interface Notebook {
  id: string;
  title: string;
  icon: string;
  summary: string;
  prompts: string[];
  updatedAt: string;
}

export interface BookSession {
  id: string;
  notebookId: string;
  title: string;
  updatedAt: string;
}

export interface NotebookSource {
  id: string;
  notebookId: string | null;
  title: string;
  kind: SourceKind;
  meta: string;
  excerpt: string;
  overview: string[];
  sections: SourceSection[];
  checked: boolean;
  addedAt: string;
}

export interface NotebookCitation {
  index: number;
  sourceId: string;
  title: string;
}

export interface NotebookMessage {
  id: string;
  notebookId: string;
  sessionId: string;
  side: "user" | "assistant";
  text: string;
  time: string;
  citations?: NotebookCitation[];
  pending?: boolean;
}

export interface KnowledgeIdea {
  id: string;
  notebookId: string | null;
  title: string;
  content: string;
  sourceTitle?: string;
  tags: string[];
  updatedAt: string;
}

export interface ResearchTodo {
  id: string;
  notebookId: string | null;
  title: string;
  detail: string;
  status: TodoStatus;
  tag: string;
  owner: string;
}

export interface StudioRole {
  id: string;
  name: string;
  title: string;
  initials: string;
}

export interface StudioTemplate {
  id: string;
  name: string;
  description: string;
}

export interface StudioSkill {
  id: string;
  name: string;
  shortName: string;
  category: OutputCategory;
  slashKey: string;
  description: string;
  icon: string;
  kind: ArtifactKind;
  roles: StudioRole[];
  templates: StudioTemplate[];
  accept: string[];
  systemPrompt: string;
}

export interface StudioArtifact {
  id: string;
  notebookId: string;
  skillId: string;
  category: OutputCategory;
  kind: ArtifactKind;
  title: string;
  summary: string;
  content: string;
  tags: string[];
  owner: string;
  status: ArtifactStatus;
  updatedAt: string;
  sourceCount: number;
  colors: string[];
  review?: Record<string, number>;
}

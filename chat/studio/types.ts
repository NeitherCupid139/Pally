// [INPUT]: 无运行时依赖（纯数据契约）
// [OUTPUT]: 导出 OutputCategory、SourceKind、SourceSection、ChapterMedia、BookChapter、Notebook、BookSession、NotebookSource、VoiceScore、NotebookMessage、KnowledgeIdea、ResearchTodo、TodoStatus、ArtifactKind、StudioSkill、StudioArtifact
// [POS]: 书籍工作台统一契约层。区分左栏书籍文稿章节（BookChapter，内含插画/视频/音频等富媒体块）与右栏探究及生成成果（NotebookMessage + StudioArtifact），支持语音评分（VoiceScore）与全局待办/资源库/灵感共享状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type OutputCategory = "doc" | "media" | "visual";

export type SourceKind = "pdf" | "web" | "audio" | "video" | "note";

export type ArtifactKind =
  | "paper"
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

export interface ChapterMedia {
  id: string;
  kind: "illustration" | "video" | "audio";
  title: string;
  caption: string;
  duration?: string;
  colors?: string[];
}

export interface BookChapter {
  id: string;
  notebookId: string;
  title: string;
  summary: string;
  content: string;
  media?: ChapterMedia[];
  practicePrompt?: string;
  updatedAt: string;
}

export interface Notebook {
  id: string;
  title: string;
  icon: string;
  summary: string;
  spaceId?: string;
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

export interface VoiceScore {
  overall: number;
  fluency: number;
  accuracy: number;
  naturalness: number;
}

export interface NotebookMessage {
  id: string;
  notebookId: string;
  sessionId: string;
  side: "user" | "assistant";
  text: string;
  time: string;
  isVoice?: boolean;
  voiceScore?: VoiceScore;
  artifactId?: string;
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
}

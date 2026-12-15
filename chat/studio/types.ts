// [INPUT]: 无运行时依赖（纯数据契约）
// [OUTPUT]: 导出书籍工作台、MDX 章节、页边批注（MarginAnnotation）、FSRS 复习卡（ReviewCard）与个人学习设置（StudySettings）完整契约
// [POS]: 书籍工作台统一契约层。承接左栏章节、MDX 文档内嵌块、右侧页边批注线程、个人学习 Agent 自动出题与 FSRS 间隔重复复习状态。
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
export type QuizKind = "choice" | "cloze" | "qa" | "voice";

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

export interface AnnotationAnchor {
  quote: string;
  prefix: string;
  suffix: string;
  from?: number;
  to?: number;
}

export interface AnnotationReply {
  id: string;
  side: "user" | "assistant";
  text: string;
  time: string;
  suggestedRewrite?: string;
  applied?: boolean;
  citations?: string[];
  pending?: boolean;
}

export interface MarginAnnotation {
  id: string;
  notebookId: string;
  chapterId: string;
  kind: "note" | "ai" | "highlight";
  anchor: AnnotationAnchor;
  replies: AnnotationReply[];
  resolved?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FSRSCardState {
  dueMs: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: number;
  lastReviewMs: number;
  retrievability: number;
}

export interface FSRSPreviewOption {
  rating: number;
  label: string;
  intervalLabel: string;
  card: FSRSCardState;
}

export interface ReviewCard {
  id: string;
  notebookId: string;
  chapterId: string;
  annotationId?: string;
  kind: QuizKind;
  front: string;
  back: string;
  options?: string[];
  explanation?: string;
  sourceQuote?: string;
  fsrs: FSRSCardState;
  createdAt: string;
}

export interface StudySettings {
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  dailyGoal: number;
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

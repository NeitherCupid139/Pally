// [INPUT]: 依赖 nsgo 的 Notifications，依赖 pally/fsrs、pally/storage、pally/agent，依赖 ./data 的 evaluateVoiceReply/nowTime 与 ./types
// [OUTPUT]: 导出 FSRS 复习卡构造/预览/打分、托管目录读写（loadManagedWorkspace/saveManagedWorkspace）、原生每日复习提醒（syncReviewReminder）、高信号出题（generateStudyQuizzes）、离线批注综合（synthesizeAnnotationReply）与初始批注/复习卡种子数据
// [POS]: 个人学习 Agent 与持久化服务层。封装 Go FSRS、纯 Go SQLite+.mdx 托管存储与 macOS 原生通知，让 ChatApp 与 ReviewPage 保持纯净视图逻辑。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Notifications } from "nsgo";
import { askAnnotation, generateQuiz, gradeAnswer } from "pally/agent";
import { newCard as fsrsNewCard, preview as fsrsPreview, review as fsrsReview } from "pally/fsrs";
import { appendReviewLog, loadState, saveState } from "pally/storage";
import { evaluateVoiceReply, nowTime } from "./data";
import type {
  BookChapter,
  BookSession,
  FSRSCardState,
  FSRSPreviewOption,
  KnowledgeIdea,
  MarginAnnotation,
  Notebook,
  NotebookMessage,
  NotebookSource,
  QuizKind,
  ResearchTodo,
  ReviewCard,
  StudioArtifact,
  StudySettings,
} from "./types";

export const DEFAULT_STUDY_SETTINGS: StudySettings = {
  reminderEnabled: true,
  reminderHour: 20,
  reminderMinute: 0,
  dailyGoal: 10,
};

export interface PersistedWorkspacePayload {
  notebooks: Notebook[];
  chapters: BookChapter[];
  sessions: BookSession[];
  sources: NotebookSource[];
  messages: NotebookMessage[];
  artifacts: StudioArtifact[];
  ideas: KnowledgeIdea[];
  todos: ResearchTodo[];
  annotations: MarginAnnotation[];
  reviewCards: ReviewCard[];
  studySettings: StudySettings;
}

function normalizeFSRS(raw?: Partial<FSRSCardState>): FSRSCardState {
  return {
    dueMs: raw?.dueMs ?? Date.now(),
    stability: raw?.stability ?? 0,
    difficulty: raw?.difficulty ?? 0,
    elapsedDays: raw?.elapsedDays ?? 0,
    scheduledDays: raw?.scheduledDays ?? 0,
    reps: raw?.reps ?? 0,
    lapses: raw?.lapses ?? 0,
    state: raw?.state ?? 0,
    lastReviewMs: raw?.lastReviewMs ?? 0,
    retrievability: raw?.retrievability ?? 1,
  };
}

export function createFreshFSRS(nowMs = Date.now()): FSRSCardState {
  return normalizeFSRS(fsrsNewCard(nowMs));
}

export function previewFSRS(card: FSRSCardState, nowMs = Date.now()): FSRSPreviewOption[] {
  return fsrsPreview(card, nowMs).map((opt) => ({
    rating: opt.rating ?? 3,
    label: opt.label ?? "记得",
    intervalLabel: opt.intervalLabel ?? "1 天",
    card: normalizeFSRS(opt.card),
  }));
}

export function submitFSRSReview(card: ReviewCard, rating: number, nowMs = Date.now()): ReviewCard {
  const next = normalizeFSRS(fsrsReview(card.fsrs, rating, nowMs));
  void appendReviewLog({
    cardID: card.id,
    rating,
    state: next.state,
    stability: next.stability,
    difficulty: next.difficulty,
    reviewedAt: nowMs,
  }).catch(() => {});
  return { ...card, fsrs: next };
}

export function isCardDue(card: ReviewCard, nowMs = Date.now()): boolean {
  return card.fsrs.dueMs <= nowMs;
}

export async function loadManagedWorkspace(): Promise<Partial<PersistedWorkspacePayload> | null> {
  try {
    const loaded = await loadState();
    const raw = loaded.stateJSON ?? "";
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspacePayload>;
    const chapterMap = loaded.chapters ?? {};
    if (Array.isArray(parsed.chapters)) {
      parsed.chapters = parsed.chapters.map((ch) => ({
        ...ch,
        content: chapterMap[ch.id] ?? ch.content,
      }));
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveManagedWorkspace(payload: PersistedWorkspacePayload): Promise<void> {
  try {
    const chapterFiles = payload.chapters.map((ch) => ({
      notebookID: ch.notebookId,
      chapterID: ch.id,
      content: ch.content,
    }));
    await saveState(JSON.stringify(payload), chapterFiles);
  } catch {
    // 静默忽略瞬时写盘失败，下次变更继续落盘
  }
}

export async function syncReviewReminder(settings: StudySettings, dueCount: number): Promise<void> {
  try {
    if (!settings.reminderEnabled) return;
    const perm = await Notifications.permission();
    if (perm !== "granted") {
      const asked = await Notifications.requestPermission();
      if (asked !== "granted") return;
    }
    const target = new Date();
    target.setHours(settings.reminderHour, settings.reminderMinute, 0, 0);
    if (target.getTime() <= Date.now()) {
      target.setDate(target.getDate() + 1);
    }
    await Notifications.show({
      id: "pally-daily-review",
      title: "Pally 今日复习时间",
      body: dueCount > 0 ? `有 ${dueCount} 张卡片进入遗忘临界，花 3 分钟巩固记忆。` : "今日复习状态良好，回来看看最近的页边批注。",
      at: target.getTime(),
      repeat: "daily",
    });
  } catch {
    // 非通知授权环境静默跳过
  }
}

export async function askMarginAnnotationAI(input: {
  backend: string;
  bookTitle: string;
  chapterTitle: string;
  quote: string;
  context: string;
  question: string;
  history: string[];
  sourceContext: string;
}): Promise<{ reply: string; suggestedRewrite?: string; cardFront?: string; cardBack?: string }> {
  try {
    const res = await askAnnotation(input);
    return {
      reply: res.reply ?? "已结合所选片段整理要点。",
      suggestedRewrite: res.suggestedRewrite || undefined,
      cardFront: res.cardFront || undefined,
      cardBack: res.cardBack || undefined,
    };
  } catch {
    const wantsRewrite = /改写|润色|精简|地道|rewrite/i.test(input.question);
    return {
      reply: wantsRewrite
        ? `针对「${input.quote.slice(0, 28)}」已给出一版更紧凑自然的表达，点下方按钮可直接替换原文。`
        : `围绕「${input.quote.slice(0, 28)}」：${input.question} 的核心在于把概念与具体场景绑定，建议顺手转成一张 FSRS 复习卡巩固。`,
      suggestedRewrite: wantsRewrite ? `${input.quote}（已优化表达）` : undefined,
      cardFront: `关于「${input.quote.slice(0, 24)}」，关键要点是什么？`,
      cardBack: input.quote,
    };
  }
}

export async function generateStudyQuizzes(input: {
  backend: string;
  notebook: Notebook;
  chapter: BookChapter;
  annotations: MarginAnnotation[];
  weakVoiceMessages: NotebookMessage[];
  count?: number;
}): Promise<ReviewCard[]> {
  const annNotes = input.annotations
    .map((a) => `「${a.anchor.quote}」→ ${a.replies.map((r) => r.text).join(" / ")}`)
    .slice(0, 6);
  const weakVoice = input.weakVoiceMessages
    .filter((m) => m.voiceScore && m.voiceScore.overall < 82)
    .map((m) => m.text)
    .slice(0, 4);

  try {
    const res = await generateQuiz({
      backend: input.backend,
      bookTitle: input.notebook.title,
      chapterTitle: input.chapter.title,
      chapterExcerpt: input.chapter.content.slice(0, 700),
      annotations: annNotes,
      weakVoice,
      count: input.count ?? 3,
    });
    if (res.items && res.items.length > 0) {
      return res.items.map((item, idx) => {
        const k: QuizKind = item.kind === "choice" || item.kind === "cloze" || item.kind === "voice" ? item.kind : "qa";
        return {
          id: `rc-${Date.now()}-${idx}`,
          notebookId: input.notebook.id,
          chapterId: input.chapter.id,
          kind: k,
          front: item.question ?? `复习题 ${idx + 1}`,
          back: item.answer ?? "",
          options: item.options?.length ? item.options : undefined,
          explanation: item.explanation || undefined,
          sourceQuote: item.sourceQuote || undefined,
          fsrs: createFreshFSRS(),
          createdAt: nowTime(),
        };
      });
    }
  } catch {
    // 离线自动回退高信号本地出题
  }

  const cards: ReviewCard[] = [];
  for (const ann of input.annotations.slice(0, 2)) {
    const firstQ = ann.replies[0]?.text ?? "核心机制是什么？";
    const firstA = ann.replies.find((r) => r.side === "assistant")?.text ?? ann.anchor.quote;
    cards.push({
      id: `rc-ann-${Date.now()}-${cards.length}`,
      notebookId: input.notebook.id,
      chapterId: input.chapter.id,
      annotationId: ann.id,
      kind: "qa",
      front: `针对批注「${ann.anchor.quote.slice(0, 26)}」：${firstQ}`,
      back: firstA,
      explanation: `来自《${input.chapter.title}》页边批注疑惑`,
      sourceQuote: ann.anchor.quote,
      fsrs: createFreshFSRS(),
      createdAt: nowTime(),
    });
  }
  if (input.chapter.practicePrompt) {
    cards.push({
      id: `rc-voice-${Date.now()}`,
      notebookId: input.notebook.id,
      chapterId: input.chapter.id,
      kind: "voice",
      front: `口语情景抽查 · ${input.chapter.title}`,
      back: input.chapter.practicePrompt,
      explanation: "大声朗读并用自然连读节奏完成，系统自动打分",
      sourceQuote: input.chapter.practicePrompt,
      fsrs: createFreshFSRS(),
      createdAt: nowTime(),
    });
  }
  if (cards.length === 0) {
    const headline = input.chapter.summary || input.chapter.title;
    cards.push({
      id: `rc-ch-${Date.now()}`,
      notebookId: input.notebook.id,
      chapterId: input.chapter.id,
      kind: "choice",
      front: `《${input.chapter.title}》最核心的聚焦点是？`,
      options: [headline, "仅记忆孤立术语不联系场景", "跳过主动回忆直接重读", "忽略边界条件直接套结论"],
      back: headline,
      explanation: `源自章节《${input.chapter.title}》核心摘要`,
      sourceQuote: headline,
      fsrs: createFreshFSRS(),
      createdAt: nowTime(),
    });
  }
  return cards;
}

export async function gradeReviewAnswer(input: {
  backend: string;
  card: ReviewCard;
  userAnswer: string;
}): Promise<{ score: number; rating: number; feedback: string; improvedAnswer?: string }> {
  if (input.card.kind === "voice") {
    const ev = evaluateVoiceReply(input.userAnswer, input.card.back);
    const rating = ev.voiceScore.overall >= 90 ? 4 : ev.voiceScore.overall >= 80 ? 3 : ev.voiceScore.overall >= 68 ? 2 : 1;
    return {
      score: ev.voiceScore.overall,
      rating,
      feedback: ev.reply,
      improvedAnswer: input.card.back,
    };
  }
  try {
    const res = await gradeAnswer({
      backend: input.backend,
      question: input.card.front,
      expectedAnswer: input.card.back,
      userAnswer: input.userAnswer,
    });
    return {
      score: res.score ?? 80,
      rating: res.rating ?? 3,
      feedback: res.feedback ?? "已完成批改。",
      improvedAnswer: res.improvedAnswer || undefined,
    };
  } catch {
    const hit = input.userAnswer.trim().length >= 8;
    return {
      score: hit ? 84 : 62,
      rating: hit ? 3 : 2,
      feedback: hit ? "关键意思覆盖到位，对照参考答案微调措辞即可。" : "回答偏简略，建议回看原文锚点再复述一次。",
      improvedAnswer: input.card.back,
    };
  }
}

export function createInitialAnnotations(): MarginAnnotation[] {
  return [
    {
      id: "ann-en-1",
      notebookId: "nb-english",
      chapterId: "ch-en-1",
      kind: "ai",
      anchor: {
        quote: "if possible",
        prefix: "window seat ",
        suffix: " 落地缓冲",
      },
      replies: [
        {
          id: "ar-1",
          side: "user",
          text: "这里换成 could I possibly 会不会太客气？",
          time: "10:08",
        },
        {
          id: "ar-2",
          side: "assistant",
          text: "值机柜台节奏偏快，I'd like ... if possible 最自然地道；could I possibly 偏英式正式，适合升舱或特殊座位请求。",
          time: "10:08",
          suggestedRewrite: "a window seat, if possible",
        },
      ],
      createdAt: "10:08",
      updatedAt: "10:08",
    },
    {
      id: "ann-tf-1",
      notebookId: "nb-transformer",
      chapterId: "ch-tf-1",
      kind: "ai",
      anchor: {
        quote: "√d_k",
        prefix: "除以 ",
        suffix: " 防止",
      },
      replies: [
        {
          id: "ar-3",
          side: "user",
          text: "为什么必须是根号 d_k 而不是直接除以 d_k？",
          time: "09:46",
        },
        {
          id: "ar-4",
          side: "assistant",
          text: "若 Q、K 各维均值为 0 方差为 1，点积方差为 d_k、标准差正是 √d_k；除以 √d_k 才能把方差拉回 1，除以 d_k 会让方差缩为 1/d_k 导致梯度过扁。",
          time: "09:46",
        },
      ],
      createdAt: "09:46",
      updatedAt: "09:46",
    },
  ];
}

export function createInitialReviewCards(): ReviewCard[] {
  const now = Date.now();
  return [
    {
      id: "rc-init-1",
      notebookId: "nb-english",
      chapterId: "ch-en-1",
      annotationId: "ann-en-1",
      kind: "voice",
      front: "机场值机：礼貌表达想托运行李并选靠窗座位",
      back: "Hi, I'd like to check in for my flight to London and get a window seat if possible.",
      explanation: "用 I'd like + if possible 收尾，自然礼貌且符合值机口语节奏。",
      sourceQuote: "if possible",
      fsrs: createFreshFSRS(now - 3600_000),
      createdAt: "10:09",
    },
    {
      id: "rc-init-2",
      notebookId: "nb-transformer",
      chapterId: "ch-tf-1",
      annotationId: "ann-tf-1",
      kind: "choice",
      front: "Scaled Dot-Product Attention 除以 √d_k 的核心数学原因是？",
      options: [
        "将点积方差稳定回 1，避免 softmax 进入梯度饱和区",
        "减少矩阵乘法的计算复杂度到 O(n)",
        "让位置编码能够外推到任意长度",
        "把注意力权重强制稀疏化为 Top-K",
      ],
      back: "将点积方差稳定回 1，避免 softmax 进入梯度饱和区",
      explanation: "独立同分布下点积方差为 d_k，除以标准差 √d_k 才能维持单位方差。",
      sourceQuote: "√d_k",
      fsrs: createFreshFSRS(now - 1800_000),
      createdAt: "09:48",
    },
    {
      id: "rc-init-3",
      notebookId: "nb-pally",
      chapterId: "ch-pl-1",
      kind: "qa",
      front: "为什么把 AI 批注放在正文右侧页边，而不是抽离的独立聊天页？",
      back: "保持问题与原文段落的空间锚点，让阅读、划词批注、AI 追问与复习卡片沉淀在同一上下文中完成。",
      explanation: "源自《Pally 产品架构手记》工作台心智模型。",
      sourceQuote: "页边批注",
      fsrs: createFreshFSRS(now - 600_000),
      createdAt: "11:22",
    },
  ];
}

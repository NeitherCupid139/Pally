// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Speech/Text/token/View，依赖 ../components/ui 的 Badge/Button/Icon/Input/Select/toast/cn，依赖 ./studio/study 与 ./studio/types
// [OUTPUT]: 导出 ReviewPage 个人学习 Agent 复习队列页（FSRS 四档评分、AI 自动出题、口语抽查、原文锚点直达与每日定时提醒设置）
// [POS]: 全局复习页面，与 ExploreHomePage/TodoPage/LibraryPage/IdeaPage 同级，由 ChatApp 侧栏「复习」入口挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, Scroll, signal, Speech, Text, token, View } from "nsgo";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { Select, type SelectOption } from "../components/ui/select";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import {
  generateStudyQuizzes,
  gradeReviewAnswer,
  isCardDue,
  previewFSRS,
  submitFSRSReview,
  syncReviewReminder,
} from "./studio/study";
import type {
  BookChapter,
  MarginAnnotation,
  Notebook,
  NotebookMessage,
  ReviewCard,
  StudySettings,
} from "./studio/types";

const REMINDER_HOURS: SelectOption[] = [
  { value: "8", title: "08:00" },
  { value: "12", title: "12:00" },
  { value: "19", title: "19:00" },
  { value: "20", title: "20:00" },
  { value: "21", title: "21:00" },
  { value: "22", title: "22:00" },
];

export function ReviewPage(props: {
  cards: ReviewCard[];
  notebooks: Notebook[];
  chapters: BookChapter[];
  annotations: MarginAnnotation[];
  messages: NotebookMessage[];
  backend: string;
  initialBookId?: string;
  settings: StudySettings;
  onUpdateCard: (next: ReviewCard) => void;
  onAddCards: (cards: ReviewCard[]) => void;
  onDeleteCard: (id: string) => void;
  onUpdateSettings: (next: StudySettings) => void;
  onOpenChapter: (notebookId: string, chapterId: string) => void;
}) {
  const filterBookId = signal<string>(props.initialBookId ?? "all");

  effect(() => {
    if (props.initialBookId) {
      filterBookId.set(props.initialBookId);
    }
  });
  const showAllMode = signal(false);
  const revealed = signal(false);
  const answerDraft = signal("");
  const pickedOption = signal<string | null>(null);
  const gradeResult = signal<{ score: number; rating: number; feedback: string; improvedAnswer?: string } | null>(null);
  const grading = signal(false);
  const generating = signal(false);
  const listening = signal(false);
  const speechSession = signal<ReturnType<typeof Speech.start> | null>(null);

  const bookOptions = (): SelectOption[] => [
    { value: "all", title: "全部书籍" },
    ...props.notebooks.map((n) => ({ value: n.id, title: n.title })),
  ];

  const scopedCards = () => {
    const bid = filterBookId();
    return bid === "all" ? props.cards : props.cards.filter((c) => c.notebookId === bid);
  };

  const dueCards = () => scopedCards().filter((c) => isCardDue(c)).sort((a, b) => a.fsrs.dueMs - b.fsrs.dueMs);
  const queue = () => (showAllMode() ? scopedCards() : dueCards());
  const current = (): ReviewCard | null => queue()[0] ?? null;

  const bookOf = (id: string) => props.notebooks.find((n) => n.id === id);
  const chapterOf = (id: string) => props.chapters.find((c) => c.id === id);

  const resetCardInteraction = () => {
    revealed.set(false);
    answerDraft.set("");
    pickedOption.set(null);
    gradeResult.set(null);
  };

  const handleRate = (rating: number) => {
    const card = current();
    if (!card) return;
    const updated = submitFSRSReview(card, rating);
    props.onUpdateCard(updated);
    resetCardInteraction();
    toastManager.success("FSRS 已调度下次复习", `稳定性 ${updated.fsrs.stability.toFixed(1)} 天`);
  };

  const handleGradeText = (textOverride?: string) => {
    const card = current();
    const ans = (textOverride ?? answerDraft()).trim();
    if (!card || !ans || grading()) return;
    grading.set(true);
    gradeReviewAnswer({ backend: props.backend, card, userAnswer: ans })
      .then((res) => {
        gradeResult.set(res);
        revealed.set(true);
      })
      .finally(() => grading.set(false));
  };

  const toggleVoiceAnswer = () => {
    if (listening()) {
      speechSession()?.stop();
      listening.set(false);
      speechSession.set(null);
      return;
    }
    try {
      const card = current();
      const lang = card && /[A-Za-z]{4,}/.test(card.back) ? "en-US" : "zh-CN";
      const s = Speech.start({ lang, interim: false });
      speechSession.set(s);
      listening.set(true);
      s.on("result", (ev) => {
        if (ev.isFinal && ev.text.trim()) {
          const spoken = ev.text.trim();
          answerDraft.set(spoken);
          handleGradeText(spoken);
        }
      });
      s.on("end", () => {
        listening.set(false);
        speechSession.set(null);
      });
    } catch (err) {
      listening.set(false);
      toastManager.error("语音暂不可用", err instanceof Error ? err.message : String(err));
    }
  };

  const handleAutoQuiz = () => {
    if (generating()) return;
    const targetNb =
      filterBookId() === "all"
        ? props.notebooks[0]
        : props.notebooks.find((n) => n.id === filterBookId()) ?? props.notebooks[0];
    if (!targetNb) return;
    const ch = props.chapters.find((c) => c.notebookId === targetNb.id);
    if (!ch) return;
    generating.set(true);
    generateStudyQuizzes({
      backend: props.backend,
      notebook: targetNb,
      chapter: ch,
      annotations: props.annotations.filter((a) => a.notebookId === targetNb.id),
      weakVoiceMessages: props.messages.filter((m) => m.notebookId === targetNb.id),
      count: 3,
    })
      .then((created) => {
        if (created.length > 0) {
          props.onAddCards(created);
          toastManager.success(`已自动出题 ${created.length} 道`, `基于《${targetNb.title}》批注与薄弱点`);
        }
      })
      .finally(() => generating.set(false));
  };

  const toggleReminder = () => {
    const next: StudySettings = { ...props.settings, reminderEnabled: !props.settings.reminderEnabled };
    props.onUpdateSettings(next);
    void syncReviewReminder(next, dueCards().length);
    toastManager.info(
      next.reminderEnabled ? "已开启每日复习提醒" : "已关闭每日提醒",
      next.reminderEnabled ? `每天 ${String(next.reminderHour).padStart(2, "0")}:00 汇总提醒` : "可随时重新开启",
    );
  };

  const changeReminderHour = (val: string | null) => {
    const hour = parseInt(val ?? "20", 10);
    if (isNaN(hour)) return;
    const next: StudySettings = { ...props.settings, reminderEnabled: true, reminderHour: hour, reminderMinute: 0 };
    props.onUpdateSettings(next);
    void syncReviewReminder(next, dueCards().length);
    toastManager.success("提醒时间已更新", `每天 ${String(hour).padStart(2, "0")}:00`);
  };

  const previewOptions = () => {
    const c = current();
    return c ? previewFSRS(c.fsrs) : [];
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex h-14 shrink-0 flex-row items-center justify-between gap-3 border-b border-border px-6">
        <View class="flex flex-row items-center gap-2">
          <Icon name="brain" size={16} color={token("primary")} />
          <Text class="text-sm font-semibold text-foreground">今日复习</Text>
          <Badge variant={dueCards().length > 0 ? "default" : "secondary"} size="sm">
            到期 {dueCards().length} / 共 {scopedCards().length}
          </Badge>
        </View>

        <View class="flex flex-row items-center gap-2">
          <View class="w-40">
            <Select
              size="sm"
              items={bookOptions()}
              value={filterBookId()}
              accessibilityLabel="按书籍筛选复习卡"
              onChange={(v) => {
                filterBookId.set(v ?? "all");
                resetCardInteraction();
              }}
            />
          </View>
          <Button size="xs" variant={showAllMode() ? "secondary" : "ghost"} onPress={() => showAllMode.set(!showAllMode())}>
            {showAllMode() ? "仅看今日到期" : "提前复习全部"}
          </Button>
          <Button size="xs" variant="outline" disabled={generating()} onPress={handleAutoQuiz}>
            <Icon name="sparkles" size={12} color={token("primary")} />
            {generating() ? "出题中…" : "AI 自动出题"}
          </Button>
          <Button
            size="xs"
            variant={props.settings.reminderEnabled ? "secondary" : "ghost"}
            onPress={toggleReminder}
          >
            <Icon name="bell" size={12} color={token(props.settings.reminderEnabled ? "primary" : "muted-foreground")} />
            {props.settings.reminderEnabled ? "提醒开" : "提醒关"}
          </Button>
          {props.settings.reminderEnabled ? (
            <View class="w-24">
              <Select
                size="sm"
                items={REMINDER_HOURS}
                value={String(props.settings.reminderHour)}
                accessibilityLabel="每日复习提醒时间"
                onChange={changeReminderHour}
              />
            </View>
          ) : null}
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-2xl flex-col gap-5 px-6 py-8">
        {!current() ? (
          <View class="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/18 px-8 py-14">
            <Icon name="circle-check" size={32} color={token("primary")} />
            <Text class="text-base font-semibold text-foreground">今日到期卡片已全部清空</Text>
            <View class="flex flex-row items-center gap-2 pt-2">
              <Button size="sm" variant="outline" onPress={() => showAllMode.set(true)}>
                浏览全部 {scopedCards().length} 张卡
              </Button>
              <Button size="sm" disabled={generating()} onPress={handleAutoQuiz}>
                <Icon name="sparkles" size={13} color={token("primary-foreground")} />
                从批注自动出新题
              </Button>
            </View>
          </View>
        ) : (
          <View class="flex flex-col gap-4 rounded-2xl border border-border bg-popover p-6 shadow-xs">
            <View class="flex flex-row items-center justify-between gap-2">
              <View class="flex flex-row items-center gap-1.5">
                <Badge variant="secondary" size="sm">
                  {current()!.kind === "choice"
                    ? "选择"
                    : current()!.kind === "cloze"
                      ? "填空"
                      : current()!.kind === "voice"
                        ? "口语"
                        : "主动回忆"}
                </Badge>
                <Badge variant="outline" size="sm">
                  记忆 {Math.round((current()!.fsrs.retrievability ?? 1) * 100)}% · {current()!.fsrs.reps} 次
                </Badge>
                <Text class="text-xs text-muted-foreground">
                  {bookOf(current()!.notebookId)?.title ?? "书籍"} · {chapterOf(current()!.chapterId)?.title ?? "章节"}
                </Text>
              </View>
              <View class="flex flex-row items-center gap-1">
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() => props.onOpenChapter(current()!.notebookId, current()!.chapterId)}
                >
                  <Icon name="book-open" size={12} color={token("foreground")} />
                  回到原文
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  accessibilityLabel="删除此复习卡"
                  onPress={() => {
                    props.onDeleteCard(current()!.id);
                    resetCardInteraction();
                  }}
                >
                  <Icon name="trash" size={12} color={token("muted-foreground")} />
                </Button>
              </View>
            </View>

            <Text class="text-lg font-semibold leading-relaxed text-foreground">{current()!.front}</Text>

            {current()!.sourceQuote ? (
              <View class="border-l-2 border-primary/40 bg-muted/24 px-3 py-1.5">
                <Text class="text-xs text-muted-foreground">锚点：“{current()!.sourceQuote}”</Text>
              </View>
            ) : null}

            {current()!.options && current()!.options!.length > 0 ? (
              <View class="flex flex-col gap-2">
                {current()!.options!.map((opt) => {
                  const isPicked = pickedOption() === opt;
                  const isRight = revealed() && opt === current()!.back;
                  return (
                    <View
                      role="button"
                      accessibilityLabel={`选择 ${opt}`}
                      onPress={() => {
                        pickedOption.set(opt);
                        revealed.set(true);
                      }}
                      class={cn(
                        "flex cursor-pointer flex-row items-center gap-2 rounded-xl border px-4 py-2.5 transition-colors",
                        isRight
                          ? "border-primary bg-primary/10"
                          : isPicked
                            ? "border-destructive/60 bg-destructive/10"
                            : "border-border bg-muted/20 hover:bg-accent",
                      )}
                    >
                      <Text class="text-sm text-foreground">{opt}</Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View class="flex flex-col gap-2">
                <View class="flex flex-row items-center gap-2">
                  <View class="min-w-0 flex-1">
                    <Input
                      placeholder={current()!.kind === "voice" ? "点击右侧麦克风开口作答，或直接键入…" : "先试着用自己的话复述答案…"}
                      accessibilityLabel="复习作答输入框"
                      value={answerDraft()}
                      onChange={(t) => answerDraft.set(t)}
                      onSubmit={() => handleGradeText()}
                    />
                  </View>
                  <Button
                    size="icon-sm"
                    variant={listening() ? "destructive" : "outline"}
                    accessibilityLabel={listening() ? "停止语音作答" : "语音作答"}
                    onPress={toggleVoiceAnswer}
                  >
                    <Icon name={listening() ? "square" : "mic"} size={14} color={token(listening() ? "destructive-foreground" : "foreground")} />
                  </Button>
                  <Button size="sm" variant="outline" disabled={!answerDraft().trim() || grading()} onPress={() => handleGradeText()}>
                    {grading() ? "判分中" : "AI 判分"}
                  </Button>
                </View>
                {!revealed() ? (
                  <Button size="sm" onPress={() => revealed.set(true)}>显示参考答案</Button>
                ) : null}
              </View>
            )}

            {gradeResult() ? (
              <View class="flex flex-col gap-1 rounded-xl border border-primary/30 bg-primary/[0.05] px-3.5 py-2.5">
                <View class="flex flex-row items-center gap-2">
                  <Badge variant="default" size="sm">AI 评分 {gradeResult()!.score}</Badge>
                  <Text class="text-xs text-foreground">{gradeResult()!.feedback}</Text>
                </View>
              </View>
            ) : null}

            {revealed() ? (
              <View class="flex flex-col gap-3 border-t border-border pt-4">
                <View class="flex flex-col gap-1 rounded-xl bg-muted/32 px-4 py-3">
                  <Text class="text-sm font-medium leading-relaxed text-foreground">{current()!.back}</Text>
                  {current()!.explanation ? (
                    <Text class="text-xs leading-relaxed text-muted-foreground">{current()!.explanation}</Text>
                  ) : null}
                </View>

                <View class="flex flex-row items-center gap-2">
                  {previewOptions().map((opt) => (
                    <Button
                      size="sm"
                      variant={opt.rating === 3 ? "default" : opt.rating === 1 ? "destructive" : "outline"}
                      class="flex-1 flex-col gap-0.5 py-2"
                      onPress={() => handleRate(opt.rating)}
                    >
                      <Text class={cn("text-xs font-semibold", opt.rating === 3 ? "text-primary-foreground" : opt.rating === 1 ? "text-destructive-foreground" : "text-foreground")}>
                        {opt.label}
                      </Text>
                      <Text class={cn("text-[10px]", opt.rating === 3 ? "text-primary-foreground/80" : opt.rating === 1 ? "text-destructive-foreground/80" : "text-muted-foreground")}>
                        {opt.intervalLabel}
                      </Text>
                    </Button>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        )}
      </Scroll>
    </View>
  );
}

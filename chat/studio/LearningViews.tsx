// [INPUT]: 依赖 nsgo 的 Speech/signal/Text/View，依赖 ../components/ui 的 Button/toast 与 ./types
// [OUTPUT]: 导出 VocabularyView、ReadingQuizView、SpeechPracticeView
// [POS]: Studio 学习闭环视图。词卡按复习盒显示间隔并接收“记住了”；阅读题按答案即时批改；口语/广播用系统语音识别听写并给出词面重合评分。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Speech, Text, View } from "nsgo";
import { Button } from "../../components/ui/button";
import { toastManager } from "../../components/ui/toast";

interface QuizOption { key: string; text: string }
interface Quiz { id: number; question: string; options: QuizOption[] }

function parseWords(content: string): string[] {
  return content.split("\n").filter((line) => line.startsWith("## ") && !line.startsWith("## 复习")).map((line) => line.slice(3).trim());
}

function parseQuizzes(content: string): { quizzes: Quiz[]; answers: Record<number, string> } {
  const quizzes: Quiz[] = [];
  const answers: Record<number, string> = {};
  let current: Quiz | null = null;
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    const heading = line.match(/^## Quiz\s+(\d+)/);
    if (heading) {
      current = { id: Number(heading[1]), question: "", options: [] };
      quizzes.push(current);
      continue;
    }
    const answer = line.match(/^(\d+)\.\s*([A-D])/);
    if (answer) {
      answers[Number(answer[1])] = answer[2];
      continue;
    }
    if (!current || line === "" || line.startsWith("## ")) continue;
    const option = line.match(/^- ([A-D])\.\s*(.+)$/);
    if (option) {
      current.options.push({ key: option[1], text: option[2] });
    } else if (!line.startsWith("- ")) {
      current.question = line;
    }
  }
  return { quizzes, answers };
}

function overlapScore(target: string, heard: string): number {
  const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1);
  const expected = words(target);
  if (expected.length === 0 || heard.trim() === "") return 0;
  const got = new Set(words(heard));
  const hits = expected.filter((w) => got.has(w)).length;
  return Math.round((hits / expected.length) * 100);
}

export function VocabularyView(props: { content: string; review?: Record<string, number>; onReview: (word: string) => void }) {
  const words = parseWords(props.content);
  const days = [1, 2, 4, 7, 15];
  return (
    <View class="flex flex-col gap-2">
      {words.map((word) => {
        const box = Math.min(props.review?.[word] ?? 0, days.length - 1);
        return (
          <View class="flex flex-row items-center gap-2 rounded-lg border border-border px-3 py-2">
            <View class="min-w-0 flex-1 flex-col">
              <Text class="text-sm font-medium text-foreground">{word}</Text>
              <Text class="text-[11px] text-muted-foreground">复习盒 {box + 1} · {days[box]} 天后</Text>
            </View>
            <Button size="sm" variant="outline" onPress={() => props.onReview(word)}>记住了</Button>
          </View>
        );
      })}
    </View>
  );
}

export function ReadingQuizView(props: { content: string }) {
  const { quizzes, answers } = parseQuizzes(props.content);
  const picked = signal<Record<number, string>>({});
  return (
    <View class="flex flex-col gap-3">
      {quizzes.map((quiz) => (
        <View class="flex flex-col gap-2 rounded-lg border border-border p-3">
          <Text class="text-xs font-medium text-foreground">{quiz.id}. {quiz.question}</Text>
          {quiz.options.map((option) => {
            const selected = picked()[quiz.id] === option.key;
            const correct = answers[quiz.id] === option.key;
            return (
              <Button
                size="sm"
                variant={selected ? (correct ? "default" : "destructive") : "outline"}
                onPress={() => picked.set({ ...picked(), [quiz.id]: option.key })}
              >
                {option.key}. {option.text}{selected && correct ? " ✓" : ""}
              </Button>
            );
          })}
          {picked()[quiz.id] ? (
            <Text class="text-[11px] text-muted-foreground">
              {picked()[quiz.id] === answers[quiz.id] ? "回答正确。" : `正确答案：${answers[quiz.id] ?? "—"}`}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function SpeechPracticeView(props: { target: string; label: string }) {
  const session = signal<ReturnType<typeof Speech.start> | null>(null);
  const heard = signal("");
  const listening = signal(false);
  const score = () => overlapScore(props.target, heard());

  const start = () => {
    try {
      const s = Speech.start({ lang: "en-US", interim: false });
      session.set(s);
      heard.set("");
      s.on("result", (event) => { if (event.isFinal) heard.set(event.text); });
      s.on("end", (event) => {
        listening.set(false);
        session.set(null);
        if (event.error) toastManager.error("语音识别结束", event.error);
      });
      listening.set(true);
    } catch (error) {
      toastManager.error("语音不可用", error instanceof Error ? error.message : String(error));
    }
  };
  const stop = () => {
    session()?.stop();
    listening.set(false);
  };

  return (
    <View class="flex flex-col gap-2 rounded-lg border border-border p-3">
      <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      <Text class="text-sm leading-relaxed text-foreground">{props.target || "等待跟读文本"}</Text>
      <View class="flex flex-row items-center gap-2">
        <Button size="sm" onPress={() => listening() ? stop() : start()}>{listening() ? "停止" : "开始跟读"}</Button>
        <Text class="text-xs tabular-nums text-muted-foreground">识别：{heard() || "—"}</Text>
        {heard() ? <Text class="ml-auto text-sm font-semibold text-primary">{score()} 分</Text> : null}
      </View>
    </View>
  );
}

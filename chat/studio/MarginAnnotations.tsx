// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/ButtonFace/Icon/Input/Menu/cn 与 ./types
// [OUTPUT]: 导出 MarginAnnotations 右侧页边批注栏（飞书式线程：人工批注、AI 追问、@资料引用、一键采纳改写、一键转 FSRS 复习卡）
// [POS]: 正文右侧 Margin 专用批注容器。按锚点顺序承接当前章节的全部批注与 AI 局部问答线程，与正文高亮双向联动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button, ButtonFace } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Menu, MenuItem } from "../../components/ui/menu";
import { cn } from "../../components/ui/utils";
import type { BookChapter, MarginAnnotation, NotebookSource } from "./types";

export function MarginAnnotations(props: {
  annotations: MarginAnnotation[];
  activeId: string | null;
  sources: NotebookSource[];
  chapters: BookChapter[];
  busyAnnotationId?: string | null;
  onSelect: (id: string) => void;
  onAddNoteReply: (annotationId: string, text: string, citations?: string[]) => void;
  onAskAI: (annotationId: string, question: string, citations?: string[]) => void;
  onApplyRewrite: (annotationId: string, replyId: string, rewrite: string) => void;
  onConvertToCard: (annotation: MarginAnnotation) => void;
  onResolve: (annotationId: string) => void;
  onDelete: (annotationId: string) => void;
  onQuickChapterNote?: () => void;
}) {
  const showResolved = signal(false);
  const replyDrafts = signal<Record<string, string>>({});
  const replyCitations = signal<Record<string, string[]>>({});

  const visible = () => {
    const list = props.annotations.filter((a) => (showResolved() ? true : !a.resolved));
    return [...list].sort((a, b) => (a.anchor.from ?? 0) - (b.anchor.from ?? 0));
  };
  const resolvedCount = () => props.annotations.filter((a) => a.resolved).length;

  const draftOf = (id: string) => replyDrafts()[id] ?? "";
  const setDraftOf = (id: string, val: string) => {
    replyDrafts.set({ ...replyDrafts(), [id]: val });
  };
  const citationsOf = (id: string) => replyCitations()[id] ?? [];
  const addCitationOf = (id: string, label: string) => {
    const cur = citationsOf(id);
    if (cur.includes(label)) return;
    replyCitations.set({ ...replyCitations(), [id]: [...cur, label] });
  };
  const clearDraft = (id: string) => {
    const nextD = { ...replyDrafts() };
    delete nextD[id];
    replyDrafts.set(nextD);
    const nextC = { ...replyCitations() };
    delete nextC[id];
    replyCitations.set(nextC);
  };

  const submitReply = (annId: string, askAI: boolean) => {
    const text = draftOf(annId).trim();
    if (!text) return;
    const cits = citationsOf(annId);
    clearDraft(annId);
    if (askAI) props.onAskAI(annId, text, cits);
    else props.onAddNoteReply(annId, text, cits);
  };

  return (
    <View class="flex min-h-0 w-80 shrink-0 flex-col border-l border-border/70 bg-muted/14">
      <View class="flex shrink-0 flex-row items-center justify-between border-b border-border/60 px-3.5 py-2.5">
        <View class="flex flex-row items-center gap-1.5">
          <Icon name="message-square" size={13} color={token("muted-foreground")} />
          <Text class="text-xs font-semibold text-foreground">页边批注</Text>
          <Badge variant="secondary" size="sm">{visible().length}</Badge>
        </View>
        <View class="flex flex-row items-center gap-1">
          {props.onQuickChapterNote ? (
            <Button
              size="icon-xs"
              variant="ghost"
              accessibilityLabel="新建本章页边批注"
              onPress={props.onQuickChapterNote}
            >
              <Icon name="plus" size={13} color={token("foreground")} />
            </Button>
          ) : null}
          {resolvedCount() > 0 ? (
            <Button size="xs" variant="ghost" onPress={() => showResolved.set(!showResolved())}>
              {showResolved() ? "隐藏已解决" : `已解决 ${resolvedCount()}`}
            </Button>
          ) : null}
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-2.5 p-3 pb-36">
        {visible().length === 0 ? (
          <View class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border/80 px-4 py-8">
            <Icon name="highlighter" size={18} color={token("muted-foreground")} />
            <Text class="text-center text-xs text-muted-foreground">划选正文即可批注或向 AI 追问</Text>
          </View>
        ) : (
          <Each of={visible()} key={(a) => a.id}>
            {(ann) => {
              const active = () => props.activeId === ann().id;
              const isBusy = () => props.busyAnnotationId === ann().id;
              return (
                <View
                  role="button"
                  accessibilityLabel={`聚焦批注 ${ann().anchor.quote.slice(0, 16)}`}
                  onPress={() => props.onSelect(ann().id)}
                  class={cn(
                    "flex flex-col gap-2 rounded-2xl border p-3 transition-colors",
                    ann().resolved
                      ? "border-border/60 bg-muted/20 opacity-65"
                      : active()
                        ? "border-primary bg-popover shadow-sm"
                        : "border-border bg-popover/90 hover:border-border/90 hover:bg-popover",
                  )}
                >
                  <View class="flex flex-row items-start gap-1.5">
                    <View class="min-w-0 flex-1 border-l-2 border-primary/50 pl-2">
                      <Text class="text-[11px] leading-snug text-muted-foreground" style={{ numberOfLines: 2 }}>
                        “{ann().anchor.quote}”
                      </Text>
                    </View>
                    <View class="flex shrink-0 flex-row items-center gap-0.5">
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        accessibilityLabel="转为 FSRS 复习卡"
                        onPress={() => props.onConvertToCard(ann())}
                      >
                        <Icon name="sparkles" size={12} color={token("primary")} />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        accessibilityLabel={ann().resolved ? "重新打开批注" : "标记已解决"}
                        onPress={() => props.onResolve(ann().id)}
                      >
                        <Icon
                          name="circle-check"
                          size={12}
                          color={token(ann().resolved ? "primary" : "muted-foreground")}
                        />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        accessibilityLabel="删除批注"
                        onPress={() => props.onDelete(ann().id)}
                      >
                        <Icon name="trash" size={12} color={token("muted-foreground")} />
                      </Button>
                    </View>
                  </View>

                  <View class="flex flex-col gap-2">
                    {ann().replies.map((rep) => (
                      <View
                        class={cn(
                          "flex flex-col gap-1 rounded-xl px-2.5 py-2",
                          rep.side === "assistant" ? "bg-muted/42" : "bg-primary/[0.06]",
                        )}
                      >
                        <View class="flex flex-row items-center justify-between gap-1">
                          <Text class="text-[10px] font-semibold text-muted-foreground">
                            {rep.side === "assistant" ? "AI 批注" : "我"}
                          </Text>
                          <Text class="text-[10px] text-muted-foreground">{rep.time}</Text>
                        </View>
                        {rep.citations && rep.citations.length > 0 ? (
                          <View class="flex flex-row flex-wrap gap-1">
                            {rep.citations.map((c) => (
                              <Badge variant="outline" size="sm">@{c}</Badge>
                            ))}
                          </View>
                        ) : null}
                        <Text class="text-xs leading-relaxed text-foreground">{rep.text}</Text>
                        {rep.suggestedRewrite && !rep.applied ? (
                          <View class="mt-1 flex flex-col gap-1.5 rounded-lg border border-primary/30 bg-background/80 p-2">
                            <Text class="text-[11px] leading-snug text-foreground">{rep.suggestedRewrite}</Text>
                            <Button
                              size="xs"
                              variant="outline"
                              onPress={() => props.onApplyRewrite(ann().id, rep.id, rep.suggestedRewrite!)}
                            >
                              采纳并替换原文
                            </Button>
                          </View>
                        ) : rep.applied ? (
                          <Text class="text-[10px] text-primary">已写回正文</Text>
                        ) : null}
                      </View>
                    ))}
                  </View>

                  {active() && !ann().resolved ? (
                    <View class="flex flex-col gap-1.5 border-t border-border/60 pt-2">
                      {citationsOf(ann().id).length > 0 ? (
                        <View class="flex flex-row flex-wrap gap-1">
                          {citationsOf(ann().id).map((c) => (
                            <Badge variant="secondary" size="sm">@{c}</Badge>
                          ))}
                        </View>
                      ) : null}
                      <Input
                        size="sm"
                        placeholder="写批注或向 AI 追问…"
                        accessibilityLabel="批注回复输入"
                        value={draftOf(ann().id)}
                        onChange={(t) => setDraftOf(ann().id, t)}
                        onSubmit={() => submitReply(ann().id, true)}
                      />
                      <View class="flex flex-row items-center justify-between gap-1">
                        <Menu
                          placement="top"
                          align="start"
                          popupClass="w-52"
                          accessibilityLabel="引用资料或章节"
                          trigger={
                            <ButtonFace size="xs" variant="ghost" class="gap-1">
                              <Icon name="at-sign" size={11} color={token("muted-foreground")} />
                              <Text class="text-[11px] text-muted-foreground">引用</Text>
                            </ButtonFace>
                          }
                        >
                          {props.sources.slice(0, 6).map((s) => (
                            <MenuItem icon="file-text" onSelect={() => addCitationOf(ann().id, s.title)}>
                              {s.title}
                            </MenuItem>
                          ))}
                          {props.chapters.slice(0, 4).map((ch) => (
                            <MenuItem icon="book-open" onSelect={() => addCitationOf(ann().id, ch.title)}>
                              {ch.title}
                            </MenuItem>
                          ))}
                        </Menu>
                        <View class="flex flex-row items-center gap-1">
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={!draftOf(ann().id).trim() || isBusy()}
                            onPress={() => submitReply(ann().id, false)}
                          >
                            记批注
                          </Button>
                          <Button
                            size="xs"
                            disabled={!draftOf(ann().id).trim() || isBusy()}
                            onPress={() => submitReply(ann().id, true)}
                          >
                            <Icon name="sparkles" size={11} color={token("primary-foreground")} />
                            {isBusy() ? "思考中" : "问 AI"}
                          </Button>
                        </View>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            }}
          </Each>
        )}
      </Scroll>
    </View>
  );
}

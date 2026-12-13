// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 pally/agent.askAgent，依赖 pally/studio.FilePicker，依赖 ../../components/ui 的 Badge/Button/ButtonFace/Dialog/Icon/Menu/Select/toast，依赖 ../Composer、./ArtifactStage、./SourceReaderView、./SourcesPanel、./StudioPanel、./data、./types
// [OUTPUT]: 导出 StudioApp 书籍三栏研究工作台
// [POS]: 书籍三栏主舞台。左栏绑定本书文献/灵感/待办，中栏 Content 在沉浸阅读、历史会话探究（含 `/` 指令、单个生成菜单与回复底部转为…）与精华消费（含迷你播客吸顶条）间流转，右栏目录按文稿/音视/演练/展示四类收纳精华。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { askAgent } from "pally/agent";
import { FilePicker } from "pally/studio";
import { Badge } from "../../components/ui/badge";
import { Button, ButtonFace } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Menu, MenuItem, MenuSeparator } from "../../components/ui/menu";
import { Select, type SelectOption } from "../../components/ui/select";
import { toastManager } from "../../components/ui/toast";
import { Composer } from "../Composer";
import { ArtifactStage } from "./ArtifactStage";
import { buildLocalArtifact, nowTime, OUTPUT_CATEGORIES, SKILLS, synthesizeLocalAnswer } from "./data";
import { SourceReaderView } from "./SourceReaderView";
import { SourcesPanel } from "./SourcesPanel";
import { StudioPanel } from "./StudioPanel";
import type {
  BookSession,
  KnowledgeIdea,
  Notebook,
  NotebookCitation,
  NotebookMessage,
  NotebookSource,
  ResearchTodo,
  SourceKind,
  SourceSection,
  StudioArtifact,
  StudioSkill,
  TodoStatus,
} from "./types";

const BACKENDS: SelectOption[] = [
  { value: "pi", title: "Pi" },
  { value: "opencode", title: "OpenCode" },
  { value: "claude", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

const QUICK_CONVERT_IDS = ["paper", "broadcast", "reading", "vocabulary", "slides", "board"];

export function StudioApp(props: {
  notebook: Notebook;
  session: BookSession;
  mode: "read" | "explore";
  onModeChange: (mode: "read" | "explore") => void;
  sources: NotebookSource[];
  ideas: KnowledgeIdea[];
  todos: ResearchTodo[];
  messages: NotebookMessage[];
  artifacts: StudioArtifact[];
  onToggleSource: (id: string) => void;
  onToggleAllSources: (checked: boolean) => void;
  onAddFiles: (files: { name?: string; path?: string; mime?: string; size: number }[]) => void;
  onAddTextSource: (input: { title: string; kind: SourceKind; excerpt: string }) => void;
  onRemoveSource: (id: string) => void;
  onAppendMessage: (msg: NotebookMessage) => void;
  onReplaceMessage: (id: string, patch: Partial<NotebookMessage>) => void;
  onAddArtifact: (artifact: StudioArtifact) => void;
  onUpdateArtifact: (artifact: StudioArtifact) => void;
  onSaveIdea: (input: { title: string; content: string; sourceTitle?: string }) => void;
  onPromoteIdea: (idea: KnowledgeIdea) => void;
  onSaveTodo: (input: { title: string; detail: string; tag?: string }) => void;
  onMoveTodo: (id: string, status: TodoStatus) => void;
  onNewSession: () => void;
  onOpenSearch: () => void;
}) {
  const leftOpen = signal(true);
  const rightOpen = signal(true);
  const centerMode = () => props.mode;
  const setCenterMode = (m: "read" | "explore") => props.onModeChange(m);
  const readingSourceId = signal<string | null>(props.sources[0]?.id ?? null);
  const activeArtifactId = signal<string | null>(null);
  const highlightedSourceId = signal<string | null>(null);
  const pinnedPodcastId = signal<string | null>(null);
  const miniPlaying = signal(true);
  const backend = signal("pi");
  const draft = signal("");
  const busy = signal(false);
  const implOpen = signal(false);
  const templateId = signal(SKILLS[0].templates[0].id);

  const checkedSources = () => props.sources.filter((s) => s.checked);
  const readingSource = (): NotebookSource | null => {
    const id = readingSourceId();
    return props.sources.find((s) => s.id === id) ?? props.sources[0] ?? null;
  };
  const activeArtifact = (): StudioArtifact | null => {
    const id = activeArtifactId();
    if (!id) return null;
    return props.artifacts.find((a) => a.id === id) ?? null;
  };
  const pinnedPodcast = (): StudioArtifact | null => {
    const id = pinnedPodcastId();
    if (!id) return null;
    return props.artifacts.find((a) => a.id === id) ?? null;
  };
  const skillOfArtifact = (a: StudioArtifact | null): StudioSkill =>
    SKILLS.find((s) => s.id === a?.skillId) ?? SKILLS[0];
  const templateOptions = (): SelectOption[] =>
    skillOfArtifact(activeArtifact()).templates.map((t) => ({ value: t.id, title: t.name }));

  const slashMatches = (): StudioSkill[] => {
    const raw = draft().trim();
    if (!raw.startsWith("/")) return [];
    const q = raw.slice(1).toLowerCase();
    return SKILLS.filter((s) => !q || s.slashKey.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.id.includes(q));
  };

  const addRefs = (files: { name?: string; path?: string; mime?: string; size: number }[]) => {
    props.onAddFiles(files);
  };

  const reviewWord = (word: string) => {
    const current = activeArtifact();
    if (!current) return;
    const rev = current.review ?? {};
    const box = Math.min((rev[word] ?? 0) + 1, 4);
    props.onUpdateArtifact({ ...current, review: { ...rev, [word]: box } });
    toastManager.success("已加入复习", `${word} · ${[1, 2, 4, 7, 15][box]} 天后`);
  };

  const openReader = (sourceId: string, highlight = false) => {
    readingSourceId.set(sourceId);
    highlightedSourceId.set(highlight ? sourceId : null);
    activeArtifactId.set(null);
    setCenterMode("read");
  };

  const generateArtifact = (skill: StudioSkill, customTitle?: string, seedText?: string) => {
    const artifact = buildLocalArtifact(props.notebook, skill, checkedSources(), seedText, customTitle);
    props.onAddArtifact(artifact);
    activeArtifactId.set(artifact.id);
    templateId.set(skill.templates[0]?.id ?? "summary");
    draft.set("");
    toastManager.success(`已归入目录 · ${skill.name}`, `基于 ${artifact.sourceCount} 份文献`);
  };

  const buildCitations = (list: NotebookSource[]): NotebookCitation[] =>
    list.slice(0, 3).map((s, idx) => ({ index: idx + 1, sourceId: s.id, title: s.title }));

  const send = (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy()) return;

    if (prompt.startsWith("/")) {
      const hit = slashMatches()[0];
      if (hit) {
        generateArtifact(hit);
        return;
      }
    }

    const checked = checkedSources();
    const citations = buildCitations(checked);
    const pendingId = `nm-${Date.now() + 1}`;
    props.onAppendMessage({
      id: `nm-${Date.now()}`,
      notebookId: props.notebook.id,
      sessionId: props.session.id,
      side: "user",
      text: prompt,
      time: nowTime(),
    });
    props.onAppendMessage({
      id: pendingId,
      notebookId: props.notebook.id,
      sessionId: props.session.id,
      side: "assistant",
      text: "正在结合参考文献探究…",
      time: nowTime(),
      pending: true,
    });
    draft.set("");
    busy.set(true);

    const contextSummary = checked
      .map((s, i) => `[${i + 1}] ${s.title}：${s.excerpt}`)
      .join("\n");

    askAgent({
      backend: backend(),
      mode: "书籍探究助手",
      modeDescription: "基于用户勾选参考文献严谨探究，提炼清晰结论并支持后续浓缩成精华。",
      stack: "Markdown",
      stackDescription: `书籍：《${props.notebook.title}》 · 会话：${props.session.title}。参考文献：\n${contextSummary || "暂无文献"}`,
      role: "研究协作者",
      roleTitle: "深度探究",
      prompt,
      pageTitle: props.notebook.title,
      colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
      tags: ["探究"],
    })
      .then((result) => {
        const answer = (result.code && result.code.trim().length > (result.reply?.length ?? 0))
          ? result.code.trim()
          : (result.reply ?? synthesizeLocalAnswer(prompt, checked));
        props.onReplaceMessage(pendingId, { text: answer, citations, pending: false, time: nowTime() });
      })
      .catch(() => {
        props.onReplaceMessage(pendingId, {
          text: synthesizeLocalAnswer(prompt, checked),
          citations,
          pending: false,
          time: nowTime(),
        });
      })
      .finally(() => busy.set(false));
  };

  const askFromPassage = (source: NotebookSource, section: SourceSection) => {
    activeArtifactId.set(null);
    setCenterMode("explore");
    send(`针对《${source.title}》中「${section.heading}」这一节，请帮我深挖它的核心逻辑与隐含前提。`);
  };

  const runDeepenWithACP = () => {
    const target = activeArtifact();
    if (!target || busy()) return;
    const skill = skillOfArtifact(target);
    const tpl = skill.templates.find((t) => t.id === templateId()) ?? skill.templates[0];
    const checked = checkedSources();
    implOpen.set(false);
    busy.set(true);

    askAgent({
      backend: backend(),
      mode: skill.name,
      modeDescription: skill.systemPrompt,
      stack: tpl?.name ?? skill.name,
      stackDescription: checked.map((s) => `${s.title}：${s.excerpt}`).join("\n"),
      role: skill.roles[0]?.name ?? "研究员",
      roleTitle: skill.roles[0]?.title ?? "深化",
      prompt: `基于勾选参考文献深化「${target.title}」，输出完整、高质量的 ${skill.name}。`,
      pageTitle: target.title,
      colors: target.colors,
      tags: target.tags,
    })
      .then((result) => {
        props.onUpdateArtifact({
          ...target,
          title: result.title ?? target.title,
          summary: result.summary ?? target.summary,
          content: result.code || result.reply || target.content,
          colors: result.colors ?? target.colors,
          tags: result.tags ?? target.tags,
          status: "done",
          updatedAt: nowTime(),
        });
        toastManager.success("ACP 已深化精华", target.title);
      })
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        toastManager.info("ACP 未连接", detail);
      })
      .finally(() => busy.set(false));
  };

  return (
    <Dialog open={implOpen()} onOpenChange={(open) => { if (!open) implOpen.set(false); }}>
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border px-4 py-2.5">
          {!leftOpen() ? (
            <Button size="icon-xs" variant="ghost" accessibilityLabel="展开左栏" onPress={() => leftOpen.set(true)}>
              <Icon name="panel-left" size={15} color={token("foreground")} />
            </Button>
          ) : null}
          <Icon name={props.notebook.icon} size={16} color={token("foreground")} />
          <Text class="max-w-[200px] text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
            {props.notebook.title}
          </Text>

          <View class="ml-2 flex flex-row items-center gap-1 rounded-full border border-border bg-muted/40 p-0.5">
            <Button
              size="xs"
              variant={!activeArtifact() && centerMode() === "read" ? "default" : "ghost"}
              onPress={() => {
                activeArtifactId.set(null);
                setCenterMode("read");
              }}
            >
              阅读
            </Button>
            <Button
              size="xs"
              variant={!activeArtifact() && centerMode() === "explore" ? "default" : "ghost"}
              onPress={() => {
                activeArtifactId.set(null);
                setCenterMode("explore");
              }}
            >
              探究
            </Button>
          </View>

          {!activeArtifact() && centerMode() === "explore" ? (
            <View class="flex flex-row items-center gap-1">
              <Badge variant="outline" size="sm">{props.session.title}</Badge>
              <Button size="icon-xs" variant="ghost" accessibilityLabel="新建探究会话" onPress={props.onNewSession}>
                <Icon name="plus" size={13} color={token("muted-foreground")} />
              </Button>
            </View>
          ) : null}

          <View class="min-w-0 flex-1" />

          <View class="w-28">
            <Select
              size="sm"
              items={BACKENDS}
              value={backend()}
              accessibilityLabel="选择 ACP Agent"
              onChange={(v) => backend.set(v ?? "pi")}
            />
          </View>
          <Button size="icon-xs" variant="ghost" accessibilityLabel="搜索书籍与文献" onPress={props.onOpenSearch}>
            <Icon name="search" size={15} color={token("foreground")} />
          </Button>
          {!rightOpen() ? (
            <Button size="icon-xs" variant="ghost" accessibilityLabel="展开目录栏" onPress={() => rightOpen.set(true)}>
              <Icon name="panel-right" size={15} color={token("foreground")} />
            </Button>
          ) : null}
        </View>

        <View class="flex min-h-0 flex-1 flex-row">
          {leftOpen() ? (
            <SourcesPanel
              sources={props.sources}
              ideas={props.ideas}
              todos={props.todos}
              activeReadId={!activeArtifact() && centerMode() === "read" ? (readingSource()?.id ?? null) : null}
              highlightedId={highlightedSourceId()}
              onReadSource={(id) => openReader(id, false)}
              onToggle={props.onToggleSource}
              onToggleAll={props.onToggleAllSources}
              onAddFiles={addRefs}
              onAddText={props.onAddTextSource}
              onRemove={props.onRemoveSource}
              onAddIdea={(input) => props.onSaveIdea(input)}
              onPromoteIdea={props.onPromoteIdea}
              onAddTodo={(input) => props.onSaveTodo(input)}
              onMoveTodo={props.onMoveTodo}
              onCollapse={() => leftOpen.set(false)}
            />
          ) : null}

          <View class="flex min-w-0 flex-1 flex-col bg-background">
            {pinnedPodcast() && activeArtifact()?.id !== pinnedPodcast()?.id ? (
              <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border bg-muted/32 px-4 py-1.5">
                <Icon name="headphones" size={14} color={token("foreground")} />
                <Text class="min-w-0 flex-1 text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                  {pinnedPodcast()!.title}
                </Text>
                <Button size="xs" variant="outline" onPress={() => miniPlaying.set(!miniPlaying())}>
                  {miniPlaying() ? "暂停" : "播放"}
                </Button>
                <Button size="xs" variant="ghost" onPress={() => activeArtifactId.set(pinnedPodcast()!.id)}>
                  打开
                </Button>
                <Button size="icon-xs" variant="ghost" accessibilityLabel="关闭迷你播放条" onPress={() => pinnedPodcastId.set(null)}>
                  <Icon name="x" size={12} color={token("muted-foreground")} />
                </Button>
              </View>
            ) : null}

            {activeArtifact() ? (
              <View class="flex min-h-0 flex-1 flex-col">
                <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border/70 px-5 py-2">
                  <Button size="xs" variant="ghost" onPress={() => activeArtifactId.set(null)}>
                    <Icon name="arrow-left" size={13} color={token("foreground")} />
                    返回{centerMode() === "read" ? "阅读" : "探究"}
                  </Button>
                  <View class="ml-auto flex flex-row items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      onPress={() => {
                        const a = activeArtifact();
                        if (!a) return;
                        props.onSaveIdea({ title: a.title, content: a.summary + "\n" + a.content.slice(0, 140), sourceTitle: a.title });
                      }}
                    >
                      <Icon name="lightbulb" size={12} color={token("foreground")} />
                      存灵感
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onPress={() => {
                        const a = activeArtifact();
                        if (!a) return;
                        props.onSaveTodo({ title: `复盘：${a.title}`, detail: a.summary, tag: "精华" });
                      }}
                    >
                      <Icon name="list-checks" size={12} color={token("foreground")} />
                      转待办
                    </Button>
                    <Button
                      size="xs"
                      disabled={busy()}
                      onPress={() => {
                        templateId.set(skillOfArtifact(activeArtifact()).templates[0]?.id ?? "summary");
                        implOpen.set(true);
                      }}
                    >
                      <Icon name="sparkles" size={12} color={token("primary-foreground")} />
                      ACP 深化
                    </Button>
                  </View>
                </View>
                <ArtifactStage
                  artifact={activeArtifact()!}
                  busy={busy()}
                  onReview={reviewWord}
                  onPinPodcast={(a) => {
                    pinnedPodcastId.set(a.id);
                    miniPlaying.set(true);
                    toastManager.info("已固定迷你播放条", "切回阅读或探究仍可边听边看");
                  }}
                  onTraceSource={() => {
                    const target = checkedSources()[0] ?? props.sources[0];
                    if (target) openReader(target.id, true);
                  }}
                  onMistakeToTodo={(title) => props.onSaveTodo({ title, detail: "来自做题测验错题复盘", tag: "错题" })}
                />
              </View>
            ) : centerMode() === "read" ? (
              <SourceReaderView
                source={readingSource()}
                highlighted={highlightedSourceId() !== null && highlightedSourceId() === readingSource()?.id}
                onAskPassage={askFromPassage}
                onSaveIdea={props.onSaveIdea}
                onSaveTodo={props.onSaveTodo}
                onGoExplore={() => setCenterMode("explore")}
              />
            ) : (
              <View class="flex min-h-0 flex-1 flex-col">
                <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-2xl flex-col gap-5 px-6 py-6">
                  <View class="flex flex-col gap-3 rounded-2xl border border-border bg-muted/24 p-4">
                    <View class="flex flex-row items-center gap-2.5">
                      <View class="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-popover">
                        <Icon name={props.notebook.icon} size={16} color={token("foreground")} />
                      </View>
                      <View class="min-w-0 flex-1 flex-col">
                        <Text class="text-sm font-semibold text-foreground">{props.session.title}</Text>
                        <Text class="text-[11px] text-muted-foreground">{checkedSources().length} 份已选参考文献</Text>
                      </View>
                    </View>
                    <View class="flex flex-row flex-wrap gap-1.5">
                      {props.notebook.prompts.map((prompt) => (
                        <View
                          role="button"
                          accessibilityLabel={`探讨 ${prompt}`}
                          onPress={() => send(prompt)}
                          class="cursor-pointer rounded-full border border-border bg-popover px-3 py-1 transition-colors hover:bg-accent"
                        >
                          <Text class="text-[11px] text-foreground">{prompt}</Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  <Each of={props.messages} key={(m) => m.id}>
                    {(msg) => (
                      <View class={msg().side === "user" ? "flex flex-col items-end" : "flex flex-col items-start gap-2"}>
                        {msg().side === "user" ? (
                          <View class="max-w-[82%] rounded-2xl bg-primary px-3.5 py-2.5">
                            <Text class="text-xs leading-relaxed text-primary-foreground">{msg().text}</Text>
                          </View>
                        ) : (
                          <View class="flex w-full flex-col gap-2.5 rounded-2xl border border-border bg-popover p-4">
                            <Text class="text-xs leading-relaxed text-foreground">{msg().text}</Text>
                            {msg().citations && (msg().citations?.length ?? 0) > 0 ? (
                              <View class="flex flex-row flex-wrap items-center gap-1.5">
                                {msg().citations!.map((cite) => (
                                  <View
                                    role="button"
                                    accessibilityLabel={`阅读引用 ${cite.title}`}
                                    onPress={() => openReader(cite.sourceId, true)}
                                    class="flex cursor-pointer flex-row items-center gap-1 rounded-full border border-border bg-muted/48 px-2 py-0.5 hover:bg-accent"
                                  >
                                    <Text class="text-[10px] font-semibold text-foreground">[{cite.index}]</Text>
                                    <Text class="max-w-[140px] text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                                      {cite.title}
                                    </Text>
                                  </View>
                                ))}
                              </View>
                            ) : null}
                            {!msg().pending ? (
                              <View class="flex flex-row items-center gap-1.5 border-t border-border/60 pt-2">
                                <Menu
                                  placement="top"
                                  align="start"
                                  popupClass="w-44"
                                  accessibilityLabel="转为目录精华"
                                  trigger={
                                    <ButtonFace size="xs" variant="outline" class="gap-1">
                                      <Icon name="sparkles" size={11} color={token("foreground")} />
                                      <Text class="text-xs text-foreground">转为…</Text>
                                    </ButtonFace>
                                  }
                                >
                                  {QUICK_CONVERT_IDS.map((sid) => {
                                    const sk = SKILLS.find((s) => s.id === sid) ?? SKILLS[0];
                                    return (
                                      <MenuItem
                                        icon={sk.icon}
                                        onSelect={() => generateArtifact(sk, undefined, msg().text)}
                                      >
                                        {sk.name}
                                      </MenuItem>
                                    );
                                  })}
                                </Menu>
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onPress={() => props.onSaveIdea({
                                    title: msg().text.slice(0, 18).replace(/\n/g, " "),
                                    content: msg().text,
                                    sourceTitle: msg().citations?.[0]?.title,
                                  })}
                                >
                                  <Icon name="lightbulb" size={12} color={token("muted-foreground")} />
                                  存灵感
                                </Button>
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onPress={() => props.onSaveTodo({
                                    title: msg().text.slice(0, 22).replace(/\n/g, " "),
                                    detail: msg().text.slice(0, 90),
                                    tag: "深研",
                                  })}
                                >
                                  <Icon name="list-checks" size={12} color={token("muted-foreground")} />
                                  转待办
                                </Button>
                                <Text class="ml-auto text-[10px] text-muted-foreground">{msg().time}</Text>
                              </View>
                            ) : null}
                          </View>
                        )}
                      </View>
                    )}
                  </Each>
                </Scroll>

                <View class="mx-auto flex w-full max-w-2xl shrink-0 flex-col gap-2 px-6 pb-4 pt-2">
                  {slashMatches().length > 0 ? (
                    <View class="flex flex-row flex-wrap items-center gap-1.5 rounded-xl border border-border bg-popover p-2 shadow-xs">
                      {slashMatches().map((sk) => (
                        <View
                          role="button"
                          accessibilityLabel={`指令生成 ${sk.name}`}
                          onPress={() => generateArtifact(sk)}
                          class="flex cursor-pointer flex-row items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 hover:bg-accent"
                        >
                          <Icon name={sk.icon} size={13} color={token("foreground")} />
                          <Text class="text-xs font-medium text-foreground">/{sk.slashKey}</Text>
                          <Text class="text-[11px] text-muted-foreground">{sk.name}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <Composer
                    value={draft()}
                    onChange={(t) => draft.set(t)}
                    onSubmit={send}
                    disabled={busy()}
                    placeholder={`基于 ${checkedSources().length} 份文献探究，或输入 / 浓缩为播客、PPT、做题…`}
                    leftActions={
                      <>
                        <FilePicker
                          accessibilityLabel="导入"
                          accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                          multiple
                          onPick={(e) => addRefs(e.files)}
                        />
                        <Menu
                          placement="top"
                          align="start"
                          popupClass="w-48"
                          accessibilityLabel="浓缩生成精华"
                          trigger={
                            <ButtonFace size="xs" variant="outline" class="gap-1">
                              <Icon name="sparkles" size={12} color={token("foreground")} />
                              <Text class="text-xs text-foreground">生成</Text>
                            </ButtonFace>
                          }
                        >
                          {OUTPUT_CATEGORIES.map((cat, idx) => (
                            <>
                              {idx > 0 ? <MenuSeparator /> : null}
                              {SKILLS.filter((s) => s.category === cat.id).map((sk) => (
                                <MenuItem icon={sk.icon} onSelect={() => generateArtifact(sk)}>
                                  {cat.name} · {sk.name}
                                </MenuItem>
                              ))}
                            </>
                          ))}
                        </Menu>
                      </>
                    }
                  />
                </View>
              </View>
            )}
          </View>

          {rightOpen() ? (
            <StudioPanel
              skills={SKILLS}
              artifacts={props.artifacts}
              activeArtifactId={activeArtifactId()}
              checkedSourceCount={checkedSources().length}
              busy={busy()}
              onGenerate={(sk, title) => generateArtifact(sk, title)}
              onSelectArtifact={(id) => activeArtifactId.set(id)}
              onCollapse={() => rightOpen.set(false)}
            />
          ) : null}
        </View>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>交给 ACP Agent 深化精华</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Text class="text-xs font-medium text-muted-foreground">输出模板</Text>
          <Select
            items={templateOptions()}
            value={templateId()}
            accessibilityLabel="选择深化模板"
            onChange={(v) => templateId.set(v ?? templateOptions()[0]?.value ?? "summary")}
          />
          <Text class="text-xs font-medium text-muted-foreground">ACP Agent</Text>
          <Select
            items={BACKENDS}
            value={backend()}
            accessibilityLabel="选择 ACP 后端"
            onChange={(v) => backend.set(v ?? "pi")}
          />
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={runDeepenWithACP}>开始深化</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

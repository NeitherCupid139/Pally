// [INPUT]: 依赖 nsgo 的 effect/signal/Speech/Text/token/View，依赖 pally/agent.askAgent，依赖 pally/studio.FilePicker，依赖 ../../components/ui 的 Button/ButtonFace/Dialog/Icon/Menu/Select/toast，依赖 ../Composer、./ArtifactStage、./BookSessionsPanel、./ExploreDrawer、./data、./types
// [OUTPUT]: 导出 StudioApp 书籍工作台主舞台
// [POS]: 书籍主舞台。顶栏左上角按需以悬浮浮层展开历史会话（BookSessionsPanel）；中栏正面富媒体正文阅读与章节编辑翻页（ArtifactStage）叠加底部居中悬浮输入框（支持直接提问、中英双语语音评分、文件导入与生成 PPT/播客/视频）；顶栏右侧按需展开右栏（ExploreDrawer）管理生成物、探究对话与本书资料上下文。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Speech, Text, token, View } from "nsgo";
import { askAgent } from "pally/agent";
import { FilePicker } from "pally/studio";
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
import { BookSessionsPanel } from "./BookSessionsPanel";
import { buildLocalArtifact, evaluateVoiceReply, nowTime, OUTPUT_CATEGORIES, SKILLS, synthesizeLocalAnswer } from "./data";
import { ExploreDrawer } from "./ExploreDrawer";
import type {
  BookChapter,
  BookSession,
  Notebook,
  NotebookMessage,
  NotebookSource,
  StudioArtifact,
  StudioSkill,
} from "./types";

const BACKENDS: SelectOption[] = [
  { value: "pi", title: "Pi" },
  { value: "opencode", title: "OpenCode" },
  { value: "claude", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

export function StudioApp(props: {
  notebook: Notebook;
  session: BookSession;
  sessions: BookSession[];
  chapters: BookChapter[];
  activeChapterId: string | null;
  initialArtifactId?: string | null;
  defaultBackend?: string;
  defaultVoiceLang?: "en-US" | "zh-CN";
  messages: NotebookMessage[];
  allBookMessages: NotebookMessage[];
  artifacts: StudioArtifact[];
  sources: NotebookSource[];
  onSelectChapter: (chapterId: string) => void;
  onUpdateChapter: (chapter: BookChapter) => void;
  onDeleteChapter: (chapterId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (title: string) => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  onAddFiles: (files: { name?: string; path?: string; mime?: string; size: number }[]) => void;
  onToggleSource: (id: string) => void;
  onDeleteSource: (id: string) => void;
  onAppendMessage: (msg: NotebookMessage) => void;
  onReplaceMessage: (id: string, patch: Partial<NotebookMessage>) => void;
  onAddArtifact: (artifact: StudioArtifact) => void;
  onUpdateArtifact: (artifact: StudioArtifact) => void;
  onDeleteArtifact: (id: string) => void;
  onPromoteArtifactToChapter: (artifact: StudioArtifact) => void;
  onSaveIdea: (input: { title: string; content: string; sourceTitle?: string }) => void;
  onSaveTodo: (input: { title: string; detail: string; tag?: string }) => void;
  onOpenSearch: () => void;
}) {
  const leftOpen = signal(false);
  const rightOpen = signal(false);
  const rightTab = signal<"outputs" | "explore" | "sources">("outputs");
  const previewArtifactId = signal<string | null>(props.initialArtifactId ?? null);
  const pinnedPodcastId = signal<string | null>(null);
  const miniPlaying = signal(true);
  const backend = signal(props.defaultBackend ?? "pi");
  const voiceLang = signal<"en-US" | "zh-CN">(
    props.defaultVoiceLang ?? (props.notebook.spaceId === "language" ? "en-US" : "zh-CN"),
  );
  const draft = signal("");
  const listening = signal(false);
  const speechSession = signal<ReturnType<typeof Speech.start> | null>(null);
  const busy = signal(false);
  const implOpen = signal(false);
  const templateId = signal(SKILLS[0].templates[0].id);

  effect(() => {
    void props.activeChapterId;
    if (!props.initialArtifactId) {
      previewArtifactId.set(null);
    }
  });

  effect(() => {
    const initArt = props.initialArtifactId;
    if (initArt) {
      previewArtifactId.set(initArt);
      rightOpen.set(true);
      rightTab.set("outputs");
    }
  });

  effect(() => {
    if (props.notebook.spaceId === "language") voiceLang.set("en-US");
    else if (props.defaultVoiceLang) voiceLang.set(props.defaultVoiceLang);
  });

  const activeChapter = (): BookChapter | null => {
    const id = props.activeChapterId;
    if (id) {
      const hit = props.chapters.find((c) => c.id === id);
      if (hit) return hit;
    }
    return props.chapters[0] ?? null;
  };

  const previewArtifact = (): StudioArtifact | null => {
    const id = previewArtifactId();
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
    skillOfArtifact(previewArtifact()).templates.map((t) => ({ value: t.id, title: t.name }));

  const slashMatches = (): StudioSkill[] => {
    const raw = draft().trim();
    if (!raw.startsWith("/")) return [];
    const q = raw.slice(1).toLowerCase();
    return SKILLS.filter((s) => !q || s.slashKey.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.id.includes(q));
  };

  const sourceContextSummary = (): string => {
    const activeSources = props.sources.filter((s) => s.checked);
    if (activeSources.length === 0) return "";
    return `\n参考资料：${activeSources.map((s) => `《${s.title}》${s.excerpt.slice(0, 60)}`).join("；")}`;
  };

  const generateArtifact = (skill: StudioSkill, customTitle?: string, seedText?: string) => {
    const artifact = buildLocalArtifact(props.notebook, skill, seedText, customTitle);
    props.onAddArtifact(artifact);
    props.onAppendMessage({
      id: `nm-art-${Date.now()}`,
      notebookId: props.notebook.id,
      sessionId: props.session.id,
      side: "assistant",
      text: `已生成「${artifact.title}」，已收录到右侧生成物列表。`,
      time: nowTime(),
      artifactId: artifact.id,
    });
    rightOpen.set(true);
    rightTab.set("outputs");
    previewArtifactId.set(artifact.id);
    templateId.set(skill.templates[0]?.id ?? "summary");
    draft.set("");
    toastManager.success(`已生成 · ${skill.name}`, artifact.title);
  };

  const sendText = (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy()) return;

    if (prompt.startsWith("/")) {
      const hit = slashMatches()[0];
      if (hit) {
        generateArtifact(hit);
        return;
      }
    }

    const ch = activeChapter();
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
      text: "正在结合本章内容探究…",
      time: nowTime(),
      pending: true,
    });
    draft.set("");
    rightOpen.set(true);
    rightTab.set("explore");
    busy.set(true);

    askAgent({
      backend: backend(),
      mode: "书籍探究助手",
      modeDescription: "基于当前书籍与打开章节进行清晰探究，并支持沉淀为 PPT、播客、视频与简报。",
      stack: "Markdown",
      stackDescription: `书籍：《${props.notebook.title}》 · 当前章节：${ch?.title ?? "概览"}。摘要：${ch?.summary ?? props.notebook.summary}${sourceContextSummary()}`,
      role: "研究协作者",
      roleTitle: "深度探究",
      prompt,
      pageTitle: ch?.title ?? props.notebook.title,
      colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
      tags: ["探究"],
    })
      .then((result) => {
        const answer = (result.code && result.code.trim().length > (result.reply?.length ?? 0))
          ? result.code.trim()
          : (result.reply ?? synthesizeLocalAnswer(prompt, ch?.title));
        props.onReplaceMessage(pendingId, { text: answer, pending: false, time: nowTime() });
      })
      .catch(() => {
        props.onReplaceMessage(pendingId, {
          text: synthesizeLocalAnswer(prompt, ch?.title),
          pending: false,
          time: nowTime(),
        });
      })
      .finally(() => busy.set(false));
  };

  const sendVoice = (spoken: string) => {
    const text = spoken.trim();
    if (!text) return;
    const ch = activeChapter();
    props.onAppendMessage({
      id: `nm-${Date.now()}`,
      notebookId: props.notebook.id,
      sessionId: props.session.id,
      side: "user",
      text,
      time: nowTime(),
      isVoice: true,
    });
    const { reply, voiceScore } = evaluateVoiceReply(text, ch?.practicePrompt);
    props.onAppendMessage({
      id: `nm-${Date.now() + 1}`,
      notebookId: props.notebook.id,
      sessionId: props.session.id,
      side: "assistant",
      text: reply,
      time: nowTime(),
      voiceScore,
    });
    rightOpen.set(true);
    rightTab.set("explore");
    toastManager.success(`语音评分 ${voiceScore.overall} 分`, `流利 ${voiceScore.fluency} · 准确 ${voiceScore.accuracy} · 自然 ${voiceScore.naturalness}`);
  };

  const toggleVoice = () => {
    if (listening()) {
      speechSession()?.stop();
      listening.set(false);
      speechSession.set(null);
      return;
    }
    try {
      const ch = activeChapter();
      const lang = ch?.practicePrompt ? "en-US" : voiceLang();
      const s = Speech.start({ lang, interim: false });
      speechSession.set(s);
      listening.set(true);
      let finalText = "";
      s.on("result", (event) => {
        if (event.isFinal && event.text.trim()) {
          finalText = event.text.trim();
          sendVoice(finalText);
        }
      });
      s.on("end", (event) => {
        listening.set(false);
        speechSession.set(null);
        if (event.error) {
          toastManager.error("语音识别结束", event.error);
        } else if (!finalText) {
          toastManager.info("未检测到语音", "请贴近麦克风重试，或直接发送文字");
        }
      });
    } catch (error) {
      listening.set(false);
      toastManager.error("语音暂不可用", error instanceof Error ? error.message : String(error));
    }
  };

  const toggleVoiceLang = () => {
    const next = voiceLang() === "en-US" ? "zh-CN" : "en-US";
    voiceLang.set(next);
    toastManager.info("语音识别语言已切换", next === "en-US" ? "English (en-US)" : "中文 (zh-CN)");
  };

  const runDeepenWithACP = () => {
    const target = previewArtifact();
    if (!target || busy()) return;
    const skill = skillOfArtifact(target);
    const tpl = skill.templates.find((t) => t.id === templateId()) ?? skill.templates[0];
    implOpen.set(false);
    busy.set(true);

    askAgent({
      backend: backend(),
      mode: skill.name,
      modeDescription: skill.systemPrompt,
      stack: tpl?.name ?? skill.name,
      stackDescription: `书籍：《${props.notebook.title}》 · 生成物：${target.title}\n${target.content.slice(0, 600)}${sourceContextSummary()}`,
      role: skill.roles[0]?.name ?? "作者",
      roleTitle: skill.roles[0]?.title ?? "深化",
      prompt: `围绕《${props.notebook.title}》深化「${target.title}」，输出完整、高质量的 ${skill.name}。`,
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
        toastManager.success("ACP 已深化生成物", target.title);
      })
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        toastManager.info("ACP 未连接", detail);
      })
      .finally(() => busy.set(false));
  };

  return (
    <Dialog
      open={implOpen()}
      onOpenChange={(open) => { if (!open) implOpen.set(false); }}
      class="flex min-h-0 flex-1 flex-col"
    >
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex h-14 shrink-0 flex-row items-center border-b border-border px-4">
          <View class="flex flex-1 flex-row items-center">
            <Button
              size="icon-xs"
              variant={leftOpen() ? "outline" : "ghost"}
              accessibilityLabel={leftOpen() ? "收起历史会话" : "展开历史会话"}
              onPress={() => leftOpen.set(!leftOpen())}
            >
              <Icon name="panel-left" size={15} color={token("foreground")} />
            </Button>
          </View>

          <View class="flex min-w-0 flex-row items-center justify-center gap-2 px-3">
            <Icon name={props.notebook.icon} size={15} color={token("foreground")} />
            <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {previewArtifact()
                ? `${props.notebook.title} · ${previewArtifact()!.title}`
                : activeChapter()
                  ? `${props.notebook.title} · ${activeChapter()!.title}`
                  : props.notebook.title}
            </Text>
          </View>

          <View class="flex flex-1 flex-row items-center justify-end gap-1.5">
            {previewArtifact() ? (
              <Button
                size="xs"
                disabled={busy()}
                onPress={() => {
                  templateId.set(skillOfArtifact(previewArtifact()).templates[0]?.id ?? "summary");
                  implOpen.set(true);
                }}
              >
                <Icon name="sparkles" size={12} color={token("primary-foreground")} />
                ACP 深化
              </Button>
            ) : null}
            <Button
              size="xs"
              variant={rightOpen() ? "outline" : "ghost"}
              accessibilityLabel={rightOpen() ? "收起右侧边栏" : "展开右侧边栏查看生成物与探究"}
              onPress={() => rightOpen.set(!rightOpen())}
            >
              {rightOpen() ? "收起" : `生成物 ${props.artifacts.length}`}
              <Icon name="panel-right" size={15} color={token("foreground")} />
            </Button>
          </View>
        </View>

        <View class="relative flex min-h-0 flex-1 flex-row">
          {leftOpen() ? (
            <>
              <View
                role="button"
                accessibilityLabel="关闭历史会话浮层"
                onPress={() => leftOpen.set(false)}
                class="absolute inset-0 z-10 bg-background/40"
              />
              <BookSessionsPanel
                class="absolute inset-y-0 left-0 z-20 shadow-lg"
                sessions={props.sessions}
                activeSessionId={props.session.id}
                messages={props.allBookMessages}
                onSelectSession={(id) => {
                  props.onSelectSession(id);
                  rightOpen.set(true);
                  rightTab.set("explore");
                  leftOpen.set(false);
                }}
                onCreateSession={(title) => {
                  props.onCreateSession(title);
                  rightOpen.set(true);
                  rightTab.set("explore");
                  leftOpen.set(false);
                }}
                onRenameSession={props.onRenameSession}
                onDeleteSession={props.onDeleteSession}
              />
            </>
          ) : null}

          <View class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
            {pinnedPodcast() && previewArtifact()?.id !== pinnedPodcast()?.id ? (
              <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border bg-muted/32 px-4 py-1.5">
                <Icon name="headphones" size={14} color={token("foreground")} />
                <Text class="min-w-0 flex-1 text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                  {pinnedPodcast()!.title}
                </Text>
                <Button size="xs" variant="outline" onPress={() => miniPlaying.set(!miniPlaying())}>
                  {miniPlaying() ? "暂停" : "播放"}
                </Button>
                <Button size="xs" variant="ghost" onPress={() => previewArtifactId.set(pinnedPodcast()!.id)}>
                  打开
                </Button>
                <Button size="icon-xs" variant="ghost" accessibilityLabel="关闭迷你播放条" onPress={() => pinnedPodcastId.set(null)}>
                  <Icon name="x" size={12} color={token("muted-foreground")} />
                </Button>
              </View>
            ) : null}

            <ArtifactStage
              chapter={activeChapter()}
              chapters={props.chapters}
              previewArtifact={previewArtifact()}
              busy={busy()}
              onClosePreview={() => previewArtifactId.set(null)}
              onSelectChapter={props.onSelectChapter}
              onUpdateChapter={props.onUpdateChapter}
              onDeleteChapter={props.onDeleteChapter}
              onDeleteArtifact={props.onDeleteArtifact}
              onPromoteArtifactToChapter={props.onPromoteArtifactToChapter}
              onSaveChapterIdea={props.onSaveIdea}
              onPinPodcast={(a) => {
                pinnedPodcastId.set(a.id);
                miniPlaying.set(true);
                toastManager.info("已固定迷你播放条", "返回正文仍可边听边看");
              }}
              onStartVoicePractice={toggleVoice}
            />

            <View class="absolute bottom-4 left-6 right-6 flex flex-col gap-2">
              {listening() ? (
                <View class="mx-auto flex w-full max-w-2xl flex-row items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-popover px-3.5 py-2 shadow-sm">
                  <View class="flex flex-row items-center gap-2">
                    <Icon name="mic" size={13} color={token("destructive")} />
                    <Text class="text-xs font-medium text-foreground">
                      正在聆听语音（{voiceLang() === "en-US" ? "English" : "中文"}）… 说完自动评分
                    </Text>
                  </View>
                  <Button size="xs" variant="destructive" onPress={toggleVoice}>停止录音</Button>
                </View>
              ) : null}

              {slashMatches().length > 0 ? (
                <View class="mx-auto flex w-full max-w-2xl flex-row flex-wrap items-center gap-1.5 rounded-xl border border-border bg-popover p-2 shadow-sm">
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

              <View class="mx-auto w-full max-w-2xl rounded-2xl bg-popover shadow-md">
                <Composer
                  value={draft()}
                  onChange={(t) => draft.set(t)}
                  onSubmit={sendText}
                  disabled={busy()}
                  placeholder={listening() ? "正在聆听你的语音…" : "针对本章直接提问、点击语音开口评分，或输入 / 生成 PPT、播客、视频…"}
                  leftActions={
                    <>
                      <FilePicker
                        accessibilityLabel="导入"
                        accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                        multiple
                        onPick={(e) => {
                          props.onAddFiles(e.files);
                          rightOpen.set(true);
                          rightTab.set("sources");
                        }}
                      />
                      <Menu
                        placement="top"
                        align="start"
                        popupClass="w-44"
                        accessibilityLabel="生成 PPT 播客或视频"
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
                  rightActions={
                    <>
                      <Button
                        size="xs"
                        variant="ghost"
                        accessibilityLabel="切换语音识别语言"
                        onPress={toggleVoiceLang}
                      >
                        {voiceLang() === "en-US" ? "EN" : "中"}
                      </Button>
                      <Button
                        size="icon-xs"
                        variant={listening() ? "destructive" : "ghost"}
                        accessibilityLabel={listening() ? "停止语音输入" : "语音输入并评分"}
                        onPress={toggleVoice}
                      >
                        <Icon
                          name={listening() ? "square" : "mic"}
                          size={14}
                          color={token(listening() ? "destructive-foreground" : "foreground")}
                        />
                      </Button>
                    </>
                  }
                />
              </View>
            </View>
          </View>

          {rightOpen() ? (
            <ExploreDrawer
              notebook={props.notebook}
              activeChapter={activeChapter()}
              sessionTitle={props.session.title}
              messages={props.messages}
              artifacts={props.artifacts}
              sources={props.sources}
              previewArtifactId={previewArtifact()?.id ?? null}
              tab={rightTab()}
              onTabChange={(t) => rightTab.set(t)}
              backend={backend()}
              busy={busy()}
              onBackendChange={(v) => backend.set(v)}
              onQuickPrompt={sendText}
              onGenerate={generateArtifact}
              onSelectArtifact={(id) => previewArtifactId.set(id)}
              onDeleteArtifact={props.onDeleteArtifact}
              onAddFiles={props.onAddFiles}
              onToggleSource={props.onToggleSource}
              onDeleteSource={props.onDeleteSource}
              onSaveIdea={props.onSaveIdea}
              onSaveTodo={props.onSaveTodo}
              onClose={() => rightOpen.set(false)}
            />
          ) : null}
        </View>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>交给 ACP Agent 深化生成物</DialogTitle>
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

// [INPUT]: 依赖 nsgo 的 Clipboard/Each/Scroll/signal/Text/token/View，依赖 pally/studio.FilePicker，依赖 ../../components/ui 的 Badge/Button/ButtonFace/Icon/Menu/Select/toast，依赖 ./data、./types
// [OUTPUT]: 导出 ExploreDrawer 书籍右侧边栏（生成物 + 探究 + 资料）
// [POS]: 书籍右翼侧边栏（默认收起，由顶栏右侧按钮或底部悬浮框提问唤起）。顶部切换「生成物」「探究」与「资料」：生成物支持按类筛选与删除；探究呈现当前会话问答、语音评分、复制与「转为…」生成入口；资料呈现本书导入文献并支持勾选控制 AI 引用上下文。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, Scroll, signal, Text, token, View } from "nsgo";
import { FilePicker } from "pally/studio";
import { Badge } from "../../components/ui/badge";
import { Button, ButtonFace } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Menu, MenuItem, MenuSeparator } from "../../components/ui/menu";
import { Select, type SelectOption } from "../../components/ui/select";
import { toastManager } from "../../components/ui/toast";
import { cn } from "../../components/ui/utils";
import { OUTPUT_CATEGORIES, SKILLS, SOURCE_KIND_META } from "./data";
import type {
  BookChapter,
  Notebook,
  NotebookMessage,
  NotebookSource,
  OutputCategory,
  StudioArtifact,
  StudioSkill,
} from "./types";

const BACKENDS: SelectOption[] = [
  { value: "pi", title: "Pi" },
  { value: "opencode", title: "OpenCode" },
  { value: "claude", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

const QUICK_CONVERT_IDS = ["paper", "broadcast", "video", "slides", "board", "image"];

const KIND_ICON: Record<StudioArtifact["kind"], string> = {
  paper: "file-text",
  broadcast: "headphones",
  video: "video",
  slides: "presentation",
  board: "grid",
  image: "image",
};

const KIND_TAG: Record<StudioArtifact["kind"], string> = {
  paper: "简报",
  broadcast: "播客",
  video: "视频",
  slides: "PPT",
  board: "画板",
  image: "插画",
};

export function ExploreDrawer(props: {
  notebook: Notebook;
  activeChapter: BookChapter | null;
  sessionTitle?: string;
  messages: NotebookMessage[];
  artifacts: StudioArtifact[];
  sources: NotebookSource[];
  previewArtifactId: string | null;
  tab: "outputs" | "explore" | "sources";
  onTabChange: (tab: "outputs" | "explore" | "sources") => void;
  backend: string;
  busy: boolean;
  onBackendChange: (next: string) => void;
  onQuickPrompt: (prompt: string) => void;
  onGenerate: (skill: StudioSkill, customTitle?: string, seedText?: string) => void;
  onSelectArtifact: (id: string) => void;
  onDeleteArtifact?: (id: string) => void;
  onAddFiles?: (files: { name?: string; path?: string; mime?: string; size: number }[]) => void;
  onToggleSource?: (id: string) => void;
  onDeleteSource?: (id: string) => void;
  onSaveIdea: (input: { title: string; content: string; sourceTitle?: string }) => void;
  onSaveTodo: (input: { title: string; detail: string; tag?: string }) => void;
  onClose: () => void;
}) {
  const catFilter = signal<"all" | OutputCategory>("all");
  const artifactById = (id?: string) => (id ? props.artifacts.find((a) => a.id === id) ?? null : null);
  const filteredArtifacts = () => {
    const f = catFilter();
    return f === "all" ? props.artifacts : props.artifacts.filter((a) => a.category === f);
  };
  const checkedSourceCount = () => props.sources.filter((s) => s.checked).length;

  const copyMessage = (text: string) => {
    Clipboard.writeText(text)
      .then(() => toastManager.success("已复制回复", "内容已写入剪贴板"))
      .catch(() => toastManager.error("复制失败", "请重试"));
  };

  return (
    <View class="flex min-h-0 w-96 shrink-0 flex-col border-l border-border bg-background">
      <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-3 py-2.5">
        <View class="flex flex-row items-center gap-0.5 rounded-full border border-border bg-muted/40 p-0.5">
          <Button
            size="xs"
            variant={props.tab === "outputs" ? "default" : "ghost"}
            onPress={() => props.onTabChange("outputs")}
          >
            生成物 {props.artifacts.length}
          </Button>
          <Button
            size="xs"
            variant={props.tab === "explore" ? "default" : "ghost"}
            onPress={() => props.onTabChange("explore")}
          >
            探究
          </Button>
          <Button
            size="xs"
            variant={props.tab === "sources" ? "default" : "ghost"}
            onPress={() => props.onTabChange("sources")}
          >
            资料 {props.sources.length}
          </Button>
        </View>

        <View class="ml-auto w-24">
          <Select
            size="sm"
            items={BACKENDS}
            value={props.backend}
            accessibilityLabel="选择 ACP Agent"
            onChange={(v) => props.onBackendChange(v ?? "pi")}
          />
        </View>
        <Button size="icon-xs" variant="ghost" accessibilityLabel="收起右侧边栏" onPress={props.onClose}>
          <Icon name="x" size={14} color={token("muted-foreground")} />
        </Button>
      </View>

      {props.tab === "outputs" ? (
        <View class="flex min-h-0 flex-1 flex-col">
          <View class="flex shrink-0 flex-row items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
            <View class="flex flex-row items-center gap-1">
              <Button size="xs" variant={catFilter() === "all" ? "secondary" : "ghost"} onPress={() => catFilter.set("all")}>
                全部
              </Button>
              {OUTPUT_CATEGORIES.map((cat) => (
                <Button
                  size="xs"
                  variant={catFilter() === cat.id ? "secondary" : "ghost"}
                  onPress={() => catFilter.set(cat.id)}
                >
                  {cat.name}
                </Button>
              ))}
            </View>
            <Menu
              placement="bottom"
              align="end"
              popupClass="w-44"
              accessibilityLabel="新建生成物"
              trigger={
                <ButtonFace size="xs" variant="outline" class="gap-1">
                  <Icon name="plus" size={12} color={token("foreground")} />
                  <Text class="text-xs text-foreground">生成</Text>
                </ButtonFace>
              }
            >
              {OUTPUT_CATEGORIES.map((cat, idx) => (
                <>
                  {idx > 0 ? <MenuSeparator /> : null}
                  {SKILLS.filter((s) => s.category === cat.id).map((sk) => (
                    <MenuItem icon={sk.icon} onSelect={() => props.onGenerate(sk)}>
                      {cat.name} · {sk.name}
                    </MenuItem>
                  ))}
                </>
              ))}
            </Menu>
          </View>

          <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-2 p-3">
            {filteredArtifacts().length === 0 ? (
              <View class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-8">
                <Icon name="sparkles" size={20} color={token("muted-foreground")} />
                <Text class="text-xs text-muted-foreground">
                  {catFilter() === "all"
                    ? "暂无生成物，可在底部悬浮框输入 /PPT 或点击右上角生成"
                    : "该分类暂无生成物，可切换全部或新建"}
                </Text>
              </View>
            ) : (
              <Each of={filteredArtifacts()} key={(a) => a.id}>
                {(artifact) => (
                  <View
                    role="button"
                    accessibilityLabel={`查看生成物 ${artifact().title}`}
                    onPress={() => props.onSelectArtifact(artifact().id)}
                    class={cn(
                      "flex cursor-pointer flex-row items-center gap-2.5 rounded-xl border p-3 transition-colors",
                      artifact().id === props.previewArtifactId
                        ? "border-primary bg-accent"
                        : "border-border bg-popover hover:bg-accent/60",
                    )}
                  >
                    <View
                      class="flex size-8 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: artifact().colors[0] ?? "#E7E9F5" }}
                    >
                      <Icon name={KIND_ICON[artifact().kind] ?? "file-text"} size={15} color={token("foreground")} />
                    </View>
                    <View class="min-w-0 flex-1 flex-col gap-0.5">
                      <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                        {artifact().title}
                      </Text>
                      <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                        {artifact().summary}
                      </Text>
                      <View class="flex flex-row items-center gap-1.5 pt-0.5">
                        <Badge variant="outline" size="sm">{KIND_TAG[artifact().kind]}</Badge>
                        <Text class="text-[10px] text-muted-foreground">{artifact().updatedAt}</Text>
                      </View>
                    </View>
                    {props.onDeleteArtifact ? (
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        accessibilityLabel={`删除 ${artifact().title}`}
                        onPress={() => props.onDeleteArtifact?.(artifact().id)}
                      >
                        <Icon name="trash" size={12} color={token("muted-foreground")} />
                      </Button>
                    ) : null}
                    <Icon name="chevron-right" size={14} color={token("muted-foreground")} />
                  </View>
                )}
              </Each>
            )}
          </Scroll>
        </View>
      ) : props.tab === "sources" ? (
        <View class="flex min-h-0 flex-1 flex-col">
          <View class="flex shrink-0 flex-row items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2">
            <Text class="text-xs text-muted-foreground">
              已启用 {checkedSourceCount()} / {props.sources.length} 份参与问答
            </Text>
            {props.onAddFiles ? (
              <FilePicker
                accessibilityLabel="+ 导入"
                accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                multiple
                onPick={(e) => props.onAddFiles?.(e.files)}
              />
            ) : null}
          </View>
          <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-2 p-3">
            {props.sources.length === 0 ? (
              <View class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-8">
                <Icon name="folder-open" size={20} color={token("muted-foreground")} />
                <Text class="text-xs text-muted-foreground">本书暂未挂载参考资料，点击右上角或底部导入文件</Text>
              </View>
            ) : (
              <Each of={props.sources} key={(s) => s.id}>
                {(src) => (
                  <View
                    class={cn(
                      "flex flex-col gap-1.5 rounded-xl border p-3 transition-colors",
                      src().checked ? "border-primary/40 bg-popover" : "border-border bg-muted/24 opacity-70",
                    )}
                  >
                    <View class="flex flex-row items-center gap-2">
                      <Button
                        size="icon-xs"
                        variant={src().checked ? "default" : "outline"}
                        accessibilityLabel={src().checked ? "停用该资料上下文" : "启用该资料上下文"}
                        onPress={() => props.onToggleSource?.(src().id)}
                      >
                        <Icon
                          name="circle-check"
                          size={12}
                          color={token(src().checked ? "primary-foreground" : "muted-foreground")}
                        />
                      </Button>
                      <Text class="min-w-0 flex-1 text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                        {src().title}
                      </Text>
                      {props.onDeleteSource ? (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          accessibilityLabel={`移除资料 ${src().title}`}
                          onPress={() => props.onDeleteSource?.(src().id)}
                        >
                          <Icon name="trash" size={12} color={token("muted-foreground")} />
                        </Button>
                      ) : null}
                    </View>
                    <Text class="text-[11px] leading-relaxed text-muted-foreground" style={{ numberOfLines: 2 }}>
                      {src().excerpt}
                    </Text>
                    <View class="flex flex-row items-center gap-1.5">
                      <Badge variant="outline" size="sm">{SOURCE_KIND_META[src().kind].label}</Badge>
                      <Text class="text-[10px] text-muted-foreground">{src().meta}</Text>
                    </View>
                  </View>
                )}
              </Each>
            )}
          </Scroll>
        </View>
      ) : (
        <Scroll class="min-h-0 flex-1" contentClass="flex min-h-full w-full flex-col justify-end gap-3.5 px-3.5 py-4">
          <View class="flex flex-col gap-2 rounded-2xl border border-border bg-muted/24 p-3">
            <View class="flex flex-row items-center justify-between gap-2">
              <Text class="min-w-0 flex-1 text-xs font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                {props.activeChapter?.title ?? props.notebook.title}
              </Text>
              {props.sessionTitle ? (
                <Badge variant="outline" size="sm">{props.sessionTitle}</Badge>
              ) : null}
            </View>
            <View class="flex flex-row flex-wrap gap-1.5">
              {props.notebook.prompts.map((prompt) => (
                <View
                  role="button"
                  accessibilityLabel={`探讨 ${prompt}`}
                  onPress={() => props.onQuickPrompt(prompt)}
                  class="cursor-pointer rounded-full border border-border bg-popover px-2.5 py-1 transition-colors hover:bg-accent"
                >
                  <Text class="text-[11px] text-foreground">{prompt}</Text>
                </View>
              ))}
            </View>
          </View>

          <Each of={props.messages} key={(m) => m.id}>
            {(msg) => {
              const linked = () => artifactById(msg().artifactId);
              return (
                <View class={msg().side === "user" ? "flex flex-col items-end" : "flex flex-col items-start gap-2"}>
                  {msg().side === "user" ? (
                    <View class="flex max-w-[88%] flex-col gap-1 rounded-2xl bg-primary px-3 py-2">
                      {msg().isVoice ? (
                        <View class="flex flex-row items-center gap-1">
                          <Icon name="mic" size={11} color={token("primary-foreground")} />
                          <Text class="text-[10px] font-medium text-primary-foreground/85">语音消息</Text>
                        </View>
                      ) : null}
                      <Text class="text-xs leading-relaxed text-primary-foreground">{msg().text}</Text>
                    </View>
                  ) : (
                    <View class="flex w-full flex-col gap-2 rounded-2xl border border-border bg-popover p-3">
                      {msg().voiceScore ? (
                        <View class="flex flex-row flex-wrap items-center gap-1.5 rounded-xl bg-muted/40 px-2.5 py-1.5">
                          <Badge variant="default" size="sm">综合 {msg().voiceScore!.overall} 分</Badge>
                          <Text class="text-[10px] tabular-nums text-muted-foreground">
                            流利 {msg().voiceScore!.fluency} · 准确 {msg().voiceScore!.accuracy} · 自然 {msg().voiceScore!.naturalness}
                          </Text>
                        </View>
                      ) : null}
                      <Text class="text-xs leading-relaxed text-foreground">{msg().text}</Text>
                      {linked() ? (
                        <View
                          role="button"
                          accessibilityLabel={`打开生成物 ${linked()!.title}`}
                          onPress={() => props.onSelectArtifact(linked()!.id)}
                          class="flex cursor-pointer flex-row items-center gap-2 rounded-xl border border-border bg-muted/32 px-2.5 py-2 hover:bg-accent"
                        >
                          <Icon name={KIND_ICON[linked()!.kind] ?? "file-text"} size={14} color={token("foreground")} />
                          <View class="min-w-0 flex-1 flex-col">
                            <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>{linked()!.title}</Text>
                            <Text class="text-[10px] text-muted-foreground">{KIND_TAG[linked()!.kind]} · 点击预览</Text>
                          </View>
                          <Icon name="chevron-right" size={12} color={token("muted-foreground")} />
                        </View>
                      ) : null}
                      {!msg().pending ? (
                        <View class="flex flex-row items-center gap-1 border-t border-border/60 pt-2">
                          <Menu
                            placement="top"
                            align="start"
                            popupClass="w-40"
                            accessibilityLabel="转为生成物"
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
                                  onSelect={() => props.onGenerate(sk, undefined, msg().text)}
                                >
                                  {sk.name}
                                </MenuItem>
                              );
                            })}
                          </Menu>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            accessibilityLabel="复制回复"
                            onPress={() => copyMessage(msg().text)}
                          >
                            <Icon name="copy" size={12} color={token("muted-foreground")} />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            accessibilityLabel="存为灵感"
                            onPress={() => props.onSaveIdea({
                              title: msg().text.slice(0, 18).replace(/\n/g, " "),
                              content: msg().text,
                              sourceTitle: props.activeChapter?.title ?? props.notebook.title,
                            })}
                          >
                            <Icon name="lightbulb" size={12} color={token("muted-foreground")} />
                          </Button>
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            accessibilityLabel="转为待办"
                            onPress={() => props.onSaveTodo({
                              title: msg().text.slice(0, 22).replace(/\n/g, " "),
                              detail: msg().text.slice(0, 90),
                              tag: "探究",
                            })}
                          >
                            <Icon name="list-checks" size={12} color={token("muted-foreground")} />
                          </Button>
                          <Text class="ml-auto text-[10px] text-muted-foreground">{msg().time}</Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            }}
          </Each>
        </Scroll>
      )}
    </View>
  );
}

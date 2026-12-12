// [INPUT]: 依赖 nsgo 的 signal/Text/View，依赖 pally/agent.askAgent 的 ACP Agent 桥，依赖 ../components/ui 的 Button/Icon/Select/SegmentedControl/toast 与 ./Composer、./idea-* 工作台件
// [OUTPUT]: 导出 IdeaPage 灵感工作台页
// [POS]: 工作区灵感页。左侧画板列表可新建与切换，中央三色画板随 Agent 改稿刷新，右侧角色阵容、会话与目标栈实现代码按画板隔离；底部指令框选中角色直发 ACP Agent，顶部切换公司模式、目标技术栈与 Agent 后端。设计层固定 TSX，NSGo 档直接落地，其它档只生成 UI 层。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { askAgent } from "pally/agent";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Select, type SelectOption } from "../components/ui/select";
import { SegmentedControl, SegmentedControlItem } from "../components/ui/segmented-control";
import { toastManager } from "../components/ui/toast";
import { Composer } from "./Composer";
import { IdeaAgentPanel } from "./idea-agent-panel";
import { IdeaCanvas } from "./idea-canvas";
import { AGENT_BACKENDS, INITIAL_ARTBOARDS, INITIAL_CONVERSATIONS, MODES, TECH_STACKS } from "./idea-data";
import type { IdeaAgentResult, IdeaArtboard, IdeaMessage, IdeaModeId, IdeaStackId } from "./idea-types";
import type { ChatMemberData } from "./types";

const STACK_OPTIONS: SelectOption[] = TECH_STACKS.map((s) => ({ value: s.id, title: s.name }));

function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function IdeaPage() {
  const mode = signal<IdeaModeId>("design");
  const stack = signal<IdeaStackId>("nsgo");
  const backend = signal("pi");
  const roleId = signal("design-h");
  const pageId = signal("i1");
  const pages = signal<IdeaArtboard[]>(INITIAL_ARTBOARDS);
  const conversations = signal<Record<string, IdeaMessage[]>>(INITIAL_CONVERSATIONS);
  const draft = signal("");
  const busy = signal(false);

  const modeOf = () => MODES.find((m) => m.id === mode()) ?? MODES[0];
  const stackOf = () => TECH_STACKS.find((s) => s.id === stack()) ?? TECH_STACKS[0];
  const roleOf = () => modeOf().roles.find((r) => r.id === roleId()) ?? modeOf().roles[0];
  const pageOf = () => pages().find((p) => p.id === pageId()) ?? pages()[0];
  const feedOf = (id: string) => conversations()[id] ?? [];
  const setFeed = (id: string, next: IdeaMessage[]) => conversations.set({ ...conversations(), [id]: next });
  const members = (): ChatMemberData[] => modeOf().roles.map((r) => ({ id: r.id, name: r.name, initials: r.initials, role: r.title }));

  const switchMode = (id: IdeaModeId) => {
    if (id === mode()) return;
    const next = MODES.find((m) => m.id === id) ?? MODES[0];
    mode.set(next.id);
    roleId.set(next.roles[0].id);
    toastManager.info(`已切到${next.name}模式`, "角色阵容与建议指令已同步");
  };

  const newPage = () => {
    const page: IdeaArtboard = {
      id: `p-${Date.now()}`,
      title: "未命名画板",
      summary: "等待 Agent 创作",
      colors: ["#E7E9F5", "#A8B4F0", "#5566C9"],
      tags: ["新页面"],
      author: roleOf().name,
      likes: 0,
    };
    pages.set([...pages(), page]);
    pageId.set(page.id);
    conversations.set({ ...conversations(), [page.id]: [] });
    toastManager.success("已新建画板", "在底部输入指令，让角色开始创作");
  };

  const sendPrompt = (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy()) return;
    const target = pageId();
    const page = pageOf();
    const role = roleOf();
    const config = modeOf();
    const userId = `u-${Date.now()}`;
    const pendingId = `a-${Date.now()}`;
    setFeed(target, [
      ...feedOf(target),
      { id: userId, roleId: "me", roleName: "我", text: prompt, time: nowTime() },
      { id: pendingId, roleId: role.id, roleName: role.name, text: "正在创作…", time: nowTime(), pending: true },
    ]);
    draft.set("");
    busy.set(true);

    askAgent({
      backend: backend(),
      mode: config.name,
      modeDescription: config.description,
      stack: stackOf().name,
      stackDescription: stackOf().description,
      role: role.name,
      roleTitle: role.title,
      prompt,
      pageTitle: page.title,
      colors: page.colors,
      tags: page.tags,
    })
      .then((result) => {
        const safe: IdeaAgentResult = {
          title: result.title ?? page.title,
          summary: result.summary ?? "已更新画板",
          reply: result.reply ?? "已完成。",
          colors: result.colors ?? page.colors,
          tags: result.tags ?? page.tags,
          code: result.code ?? "",
        };
        pages.set(pages().map((p) => p.id === target
          ? { ...p, title: safe.title, summary: safe.summary, colors: safe.colors, tags: safe.tags, author: role.name, code: safe.code || p.code }
          : p));
        setFeed(target, feedOf(target).map((m) => m.id === pendingId
          ? { ...m, text: safe.reply, pending: false, time: nowTime() }
          : m));
        toastManager.success(`${role.name} 已改稿`, safe.summary);
      })
      .catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        setFeed(target, feedOf(target).map((m) => m.id === pendingId
          ? { ...m, roleName: "系统", text: detail, pending: false, time: nowTime() }
          : m));
        toastManager.error("Agent 调用失败", detail);
      })
      .finally(() => busy.set(false));
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="shrink-0 border-b border-border px-5 py-3">
        <View class="flex flex-row items-center gap-4">
          <View class="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text class="text-base font-semibold text-foreground">灵感工作台</Text>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{modeOf().description}</Text>
          </View>
          <Select
            items={STACK_OPTIONS}
            value={stack()}
            size="sm"
            class="w-36"
            accessibilityLabel="选择目标技术栈"
            onChange={(v) => stack.set((v as IdeaStackId) ?? "nsgo")}
          />
          <Select
            items={AGENT_BACKENDS}
            value={backend()}
            size="sm"
            class="w-32"
            accessibilityLabel="选择 Agent 后端"
            onChange={(v) => backend.set(v ?? "pi")}
          />
          <SegmentedControl value={mode()} onChange={(v) => switchMode(v as IdeaModeId)}>
            {MODES.map((m) => (
              <SegmentedControlItem value={m.id}>{m.name}</SegmentedControlItem>
            ))}
          </SegmentedControl>
        </View>
      </View>
      <View class="flex min-h-0 flex-1 flex-row">
        <View class="flex w-52 shrink-0 flex-col border-r border-border bg-muted/20">
          <View class="flex shrink-0 flex-row items-center justify-between px-3 py-3">
            <Text class="text-xs font-medium text-muted-foreground">画板</Text>
            <Button size="icon-sm" variant="ghost" accessibilityLabel="新建画板" onPress={newPage}>
              <Icon name="plus" size={16} color={token("foreground")} />
            </Button>
          </View>
          <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-1 p-2">
            <Each of={pages()} key={(p) => p.id}>
              {(p) => (
                <View
                  role="button"
                  accessibilityLabel={`打开画板 ${p().title}`}
                  onPress={() => pageId.set(p().id)}
                  class={`flex cursor-pointer flex-row items-center gap-2 rounded-lg px-2 py-1.5 ${p().id === pageId() ? "bg-accent" : "hover:bg-muted"}`}
                >
                  <View class="size-8 shrink-0 rounded-md" style={{ backgroundColor: p().colors[1] }} />
                  <View class="min-w-0 flex-1 flex-col">
                    <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>{p().title}</Text>
                    <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>{p().tags.join(" · ")}</Text>
                  </View>
                </View>
              )}
            </Each>
          </Scroll>
        </View>
        <View class="flex min-w-0 flex-1 flex-col">
          <View class="flex min-h-0 flex-1 flex-row">
            <IdeaCanvas artboard={pageOf()} roleName={roleOf().name} busy={busy()} />
            <IdeaAgentPanel
              roles={modeOf().roles}
              activeRoleId={roleId()}
              messages={feedOf(pageId())}
              suggestions={modeOf().suggestions}
              code={pageOf().code ?? ""}
              stackName={stackOf().name}
              busy={busy()}
              onSelectRole={(id) => roleId.set(id)}
            />
          </View>
          <View class="shrink-0 flex-col gap-2 border-t border-border px-4 py-3">
            <View class="flex flex-row items-center gap-1.5">
              {modeOf().roles.map((r) => (
                <Button
                  size="sm"
                  variant={r.id === roleId() ? "default" : "outline"}
                  onPress={() => roleId.set(r.id)}
                >
                  {r.name}
                </Button>
              ))}
            </View>
            <Composer
              value={draft()}
              onChange={(t) => draft.set(t)}
              onSubmit={sendPrompt}
              disabled={busy()}
              placeholder={`把需求告诉 ${roleOf().name}…`}
              members={members()}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

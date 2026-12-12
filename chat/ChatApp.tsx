// [INPUT]: 依赖 ./ChatConversation、./ChatMessage、./ChatExtras、./ChatActions、./ChatReplyPreview、./Composer、./TodoPage、./IdeaPage、./LibraryPage 与 ./types，依赖 ../components/ui 的 Avatar/Button/ButtonFace/CommandPalette/Icon/Menu/Sidebar
// [OUTPUT]: 导出 ChatApp 应用级工作区演示页
// [POS]: 应用工作区。左侧 Sidebar 顶部项目切换、搜索与收起三钮并列，三固定页（待办/灵感/资源库）、总群置顶与可折叠 Agent 分组（行右加号新建会话）；顶栏与侧栏搜索共用命令面板检索页面和会话，不抢画廊 ⌘K；右侧随视图切看板/画板/资源库或聊天流，消息按会话隔离。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { computed, signal, Text, token, View, type YNode } from "nsgo";
import { Avatar, AvatarGroup, AvatarGroupCount } from "../components/ui/avatar";
import { Button, ButtonFace } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from "../components/ui/menu";
import { Separator } from "../components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  SidebarUserMenu,
  useSidebar,
} from "../components/ui/sidebar";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { ChatConversation } from "./ChatConversation";
import { ChatMessageActionToolbar } from "./ChatActions";
import {
  ChatDatePill,
  ChatDeliveryIndicator,
  ChatTypingIndicator,
  ChatUnreadDivider,
} from "./ChatExtras";
import { ChatMessage, ChatMessageText } from "./ChatMessage";
import { ChatReplyPreview, type ChatReplyDismissal } from "./ChatReplyPreview";
import { Composer } from "./Composer";
import { IdeaPage } from "./IdeaPage";
import { LibraryPage } from "./LibraryPage";
import { TodoPage } from "./TodoPage";
import type { ChatMemberData, ChatMessageData } from "./types";

const MEMBERS: ChatMemberData[] = [
  { id: "casey", name: "Casey", initials: "C", role: "设计", online: true },
  { id: "you", name: "You", initials: "Y", role: "我", online: true },
  { id: "mara", name: "Mara", initials: "M", role: "工程", online: true },
  { id: "jonas", name: "Jonas", initials: "J", role: "产品", online: false },
];

type PageId = "todo" | "idea" | "library";
type View = { kind: "page"; id: PageId } | { kind: "session"; id: string };

interface Session {
  id: string;
  name: string;
  meta: string;
  badge?: string;
}

interface AgentGroup {
  id: string;
  name: string;
  sessions: Session[];
}

const FIXED_PAGES: { id: PageId; name: string; icon: string }[] = [
  { id: "todo", name: "待办", icon: "list-checks" },
  { id: "idea", name: "灵感", icon: "lightbulb" },
  { id: "library", name: "资源库", icon: "folder-open" },
];

const PROJECTS = [
  { id: "pally", name: "Pally 工作台", icon: "layers" },
  { id: "client", name: "客户门户", icon: "briefcase" },
  { id: "lab", name: "实验室", icon: "wrench" },
];

const GENERAL_SESSION: Session = { id: "general", name: "总群", meta: "全员 · 20 位成员" };

const INITIAL_AGENTS: AgentGroup[] = [
  {
    id: "design",
    name: "设计 Agent",
    sessions: [
      { id: "product", name: "产品讨论组", meta: "12 位成员 · 3 人在线" },
      { id: "review", name: "设计走查", meta: "6 位成员 · 全部在线", badge: "2" },
    ],
  },
  {
    id: "engineering",
    name: "工程 Agent",
    sessions: [{ id: "api", name: "接口联调", meta: "4 位成员 · 2 人在线" }],
  },
  {
    id: "research",
    name: "调研 Agent",
    sessions: [{ id: "feedback", name: "用户反馈", meta: "资料收集" }],
  },
];

const INITIAL_MESSAGES: ChatMessageData[] = [
    {
      id: "m1",
      side: "incoming",
      author: "Casey",
      initials: "C",
      text: "新版的设计走查排在今天下午三点，麻烦大家提前看下走查清单。",
      time: "09:41",
      reactions: [{ emoji: "👍", count: 2, selected: true, label: "赞同" }],
    },
    {
      id: "m2",
      side: "incoming",
      author: "Casey",
      initials: "C",
      text: "另外首页的动效规范更新了一版，@Mara 你看下对组件库的影响。",
      time: "09:42",
      grouped: true,
      mentions: ["Mara"],
    },
    {
      id: "m3",
      side: "outgoing",
      text: "收到，我先把清单过一遍，动效那部分下午对齐。",
      time: "09:44",
      status: "read",
    },
    {
      id: "m4",
      side: "incoming",
      author: "Mara",
      initials: "M",
      text: "影响不大，token 层加了两个动效变量就够了，其余组件不动。",
      time: "09:47",
    },
    {
      id: "m5",
      side: "incoming",
      author: "Mara",
      initials: "M",
      text: "走查前我把 PR 提上来，你们 review 一下就可以合。",
      time: "09:47",
      grouped: true,
    },
  ];

const REPLIES = [
  "收到，我晚点看一下。",
  "这个方案可以，就按你说的推进。",
  "+1，顺手把边界条件也补上。",
  "已更新到文档里了，你们看下。",
];

function nowTime(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function briefMessages(name: string): ChatMessageData[] {
  return [
    { id: `${name}-1`, side: "incoming", author: "Casey", initials: "C", text: `欢迎来到「${name}」，这条是演示消息。`, time: "09:30" },
    { id: `${name}-2`, side: "outgoing", text: "收到，稍后处理。", time: "09:31", status: "read" },
  ];
}

export function ChatApp(props: { onBack?: () => void; class?: string }) {
  const view = signal<View>({ kind: "session", id: "general" });
  const agents = signal<AgentGroup[]>(INITIAL_AGENTS);
  const projectId = signal(PROJECTS[0].id);
  const expandedAgents = signal<Record<string, boolean>>({ design: true, engineering: true, research: false });
  const paletteOpen = signal(false);
  const projectOf = () => PROJECTS.find((p) => p.id === projectId()) ?? PROJECTS[0];
  const sessionId = () => (view().kind === "session" ? view().id : "");
  const sessionList = () => [GENERAL_SESSION, ...agents().flatMap((a) => a.sessions)];
  const sessionOf = () => sessionList().find((s) => s.id === sessionId()) ?? sessionList()[0];
  const paletteItems = computed((): CommandEntryItem[] => [
    ...FIXED_PAGES.map((p) => ({ id: `page:${p.id}`, label: p.name, description: "页面", icon: p.icon, group: "页面" })),
    { id: `session:${GENERAL_SESSION.id}`, label: GENERAL_SESSION.name, description: GENERAL_SESSION.meta, icon: "messages-square", group: "会话" },
    ...agents().flatMap((a) => a.sessions.map((s) => ({
      id: `session:${s.id}`,
      label: s.name,
      description: `${a.name} · ${s.meta}`,
      icon: "message-circle",
      group: "会话",
    }))),
  ]);
  const onPaletteSelect = (id: string) => {
    if (id.startsWith("page:")) view.set({ kind: "page", id: id.slice(5) as PageId });
    else if (id.startsWith("session:")) openSession(id.slice(8));
  };
  const messagesBySession = signal<Record<string, ChatMessageData[]>>({
    general: INITIAL_MESSAGES,
    product: INITIAL_MESSAGES,
    review: briefMessages("设计走查"),
    api: briefMessages("接口联调"),
    feedback: briefMessages("用户反馈"),
  });
  const messages = () => messagesBySession()[sessionId()] ?? [];
  const setMessages = (next: ChatMessageData[]) => messagesBySession.set({ ...messagesBySession(), [sessionId()]: next });
  const draft = signal("");
  const typing = signal(false);
  const replyFocus = signal<{ message: ChatMessageData; node: YNode | null } | null>(null);
  const dismissal = signal<ChatReplyDismissal | null>(null);
  const replyCount = signal(0);
  const bubbleRefs = new Map<string, { current: YNode | null }>();
  const holderFor = (id: string) => {
    let holder = bubbleRefs.get(id);
    if (!holder) {
      holder = { current: null };
      bubbleRefs.set(id, holder);
    }
    return holder;
  };
  const openSession = (id: string) => {
    view.set({ kind: "session", id });
    draft.set("");
    replyFocus.set(null);
    dismissal.set(null);
    typing.set(false);
  };
  const switchProject = (id: string) => {
    if (id === projectId()) return;
    projectId.set(id);
    view.set({ kind: "session", id: "general" });
    toastManager.success("已切换项目", PROJECTS.find((p) => p.id === id)?.name ?? id);
  };
  const toggleAgent = (id: string) => expandedAgents.set({ ...expandedAgents(), [id]: !expandedAgents()[id] });
  const newSession = (agentId: string) => {
    const id = `session-${Date.now()}`;
    agents.set(agents().map((a) => a.id === agentId
      ? { ...a, sessions: [...a.sessions, { id, name: `新会话 ${a.sessions.length + 1}`, meta: "刚刚创建" }] }
      : a));
    messagesBySession.set({ ...messagesBySession(), [id]: briefMessages("新会话") });
    expandedAgents.set({ ...expandedAgents(), [agentId]: true });
    openSession(id);
    toastManager.success("已新建会话", "演示：会话仅存在于本地状态");
  };
  const startReply = (m: ChatMessageData) => {
    dismissal.set(null);
    replyFocus.set({ message: m, node: holderFor(m.id).current });
  };
  const append = (msg: ChatMessageData) => setMessages([...messages(), msg]);
  const toggleReaction = (id: string) => {
    setMessages(messages().map((m) => {
      if (m.id !== id) return m;
      const reactions = [...(m.reactions ?? [])];
      const idx = reactions.findIndex((r) => r.emoji === "👍");
      if (idx >= 0) {
        const r = reactions[idx];
        reactions[idx] = { ...r, count: r.selected ? r.count - 1 : r.count + 1, selected: !r.selected };
        if (reactions[idx].count <= 0) reactions.splice(idx, 1);
      } else {
        reactions.push({ emoji: "👍", count: 1, selected: true, label: "赞同" });
      }
      return { ...m, reactions };
    }));
  };
  const send = (text: string) => {
    const focus = replyFocus();
    append({
      id: `m-${Date.now()}`,
      side: "outgoing",
      text,
      time: nowTime(),
      status: "sent",
      replyTo: focus ? { author: focus.message.author ?? "我", preview: focus.message.text } : undefined,
    });
    if (focus) dismissal.set("send");
    typing.set(true);
    const fire = () => {
      typing.set(false);
      const n = replyCount();
      replyCount.set(n + 1);
      const author = n % 2 === 0 ? "Casey" : "Mara";
      const last = messages()[messages().length - 1];
      append({
        id: `r-${Date.now()}`,
        side: "incoming",
        author,
        initials: author[0],
        text: REPLIES[n % REPLIES.length],
        time: nowTime(),
        grouped: Boolean(last && last.side === "incoming" && last.author === author),
      });
    };
    try {
      setTimeout(fire, 1100);
    } catch {
      fire();
    }
  };
  const footerOf = (m: ChatMessageData) => (
    <View class="flex flex-row items-center gap-1.5 px-1 pt-0.5">
      {m.time ? <Text class="text-[10px] text-muted-foreground">{m.time}</Text> : null}
      {m.side === "outgoing" && m.status ? (
        <ChatDeliveryIndicator status={m.status} label={m.status} />
      ) : null}
    </View>
  );

  return (
    <SidebarProvider>
      <WorkspaceSidebar
        view={view()}
        project={projectOf()}
        projects={PROJECTS}
        agents={agents()}
        expandedAgents={expandedAgents()}
        onPage={(id) => view.set({ kind: "page", id })}
        onSession={openSession}
        onNewSession={newSession}
        onSwitchProject={switchProject}
        onToggleAgent={toggleAgent}
        onSearch={() => paletteOpen.set(true)}
      />
      <SidebarInset>
        {view().kind === "page" ? (
          view().id === "todo" ? <TodoPage /> : view().id === "idea" ? <IdeaPage /> : <LibraryPage />
        ) : (
    <View class={cn("flex min-h-0 flex-1 flex-col bg-popover", props.class)}>
      <View class="flex flex-row items-center gap-3 px-4 py-3">
        {props.onBack ? (
          <Button size="icon-sm" variant="ghost" accessibilityLabel="返回画廊" onPress={props.onBack}>
            <Icon name="arrow-left" size={16} color={token("foreground")} />
          </Button>
        ) : null}
        <AvatarGroup>
          <Avatar size={32} name="Casey" fallback="C" />
          <Avatar size={32} name="Mara" fallback="M" />
          <Avatar size={32} name="Jonas" fallback="J" />
          <AvatarGroupCount size={32}>+9</AvatarGroupCount>
        </AvatarGroup>
        <View class="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>{sessionOf().name}</Text>
          <Text class="text-xs text-muted-foreground">{sessionOf().meta}</Text>
        </View>
        <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索消息" onPress={() => paletteOpen.set(true)}>
          <Icon name="search" size={16} color={token("foreground")} />
        </Button>
        <Button size="icon-sm" variant="ghost" accessibilityLabel="语音通话">
          <Icon name="phone" size={16} color={token("foreground")} />
        </Button>
        <Button size="icon-sm" variant="ghost" accessibilityLabel="更多">
          <Icon name="ellipsis-vertical" size={16} color={token("foreground")} />
        </Button>
      </View>
      <Separator />
      <ChatConversation
        label={`${sessionOf().name}对话`}
        jumpLabel="跳到最新"
        class="min-h-0 flex-1"
        overlay={
          replyFocus() ? (
            <ChatReplyPreview
              side={replyFocus()?.message.side ?? "incoming"}
              author={replyFocus()?.message.author ?? "我"}
              replyLabel={
                replyFocus()?.message.side === "outgoing"
                  ? "回复自己的消息"
                  : `回复 ${replyFocus()?.message.author ?? ""}`
              }
              cancelLabel="取消回复"
              firstInGroup={!replyFocus()?.message.grouped}
              sourceNode={replyFocus()?.node ?? null}
              dismissal={dismissal()}
              onCancel={() => dismissal.set("cancel")}
              onExited={() => {
                replyFocus.set(null);
                dismissal.set(null);
              }}
              avatar={
                replyFocus()?.message.initials ? (
                  <Avatar
                    size={28}
                    name={replyFocus()?.message.author}
                    fallback={replyFocus()?.message.initials}
                  />
                ) : undefined
              }
            >
              <ChatMessageText
                text={replyFocus()?.message.text ?? ""}
                mentions={replyFocus()?.message.mentions}
              />
            </ChatReplyPreview>
          ) : null
        }
      >
        <View class="flex flex-col gap-4">
          <ChatDatePill>今天</ChatDatePill>
          <Each of={messages()} key={(m) => m.id}>
            {(m) => (
              <View>
                {m().id === "m4" ? <ChatUnreadDivider>未读</ChatUnreadDivider> : null}
                <ChatMessage
                  message={m()}
                  bubbleRef={holderFor(m().id)}
                  footer={footerOf(m())}
                  actions={
                    <ChatMessageActionToolbar
                      side={m().side}
                      onQuickReact={() => toggleReaction(m().id)}
                      quickReactEmoji="👍"
                      onReply={() => startReply(m())}
                    />
                  }
                />
              </View>
            )}
          </Each>
          <ChatTypingIndicator label="Casey 正在输入…" visible={typing()} />
        </View>
      </ChatConversation>
      <View class="flex shrink-0 flex-col gap-2.5 px-4 pb-4">
        <Composer
          value={draft()}
          onChange={(t) => draft.set(t)}
          onSubmit={send}
          placeholder="写一条消息…输入 @ 提及成员"
          members={MEMBERS}
          leftActions={
            <>
              <Button size="icon-sm" variant="ghost" accessibilityLabel="发送图片">
                <Icon name="image" size={16} color={token("foreground")} />
              </Button>
              <Button size="icon-sm" variant="ghost" accessibilityLabel="添加附件">
                <Icon name="paperclip" size={16} color={token("foreground")} />
              </Button>
              <Button size="icon-sm" variant="ghost" accessibilityLabel="表情">
                <Icon name="sparkles" size={16} color={token("foreground")} />
              </Button>
            </>
          }
        />
      </View>
    </View>
        )}
      </SidebarInset>
      <CommandPalette
        open={paletteOpen()}
        onOpenChange={(o) => paletteOpen.set(o)}
        items={paletteItems()}
        placeholder="搜索页面或会话…"
        shortcut={false}
        onSelect={onPaletteSelect}
      />
    </SidebarProvider>
  );
}

function WorkspaceSidebar(props: {
  view: View;
  project: (typeof PROJECTS)[number];
  projects: (typeof PROJECTS)[number][];
  agents: AgentGroup[];
  expandedAgents: Record<string, boolean>;
  onPage: (id: PageId) => void;
  onSession: (id: string) => void;
  onNewSession: (agentId: string) => void;
  onSwitchProject: (id: string) => void;
  onToggleAgent: (id: string) => void;
  onSearch: () => void;
}) {
  const { collapsed } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <View class="flex flex-row items-center gap-2 px-2 py-1">
          {collapsed() ? null : (
            <Menu
              placement="bottom"
              align="start"
              popupClass="w-56"
              accessibilityLabel="切换项目"
              trigger={
                <ButtonFace variant="ghost" class="min-w-0 flex-1 justify-start gap-2 px-1.5">
                  <Icon name={props.project.icon} size={16} color={token("sidebar-foreground")} />
                  <Text class="min-w-0 flex-1 text-left text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                    {props.project.name}
                  </Text>
                  <Icon name="chevron-down" size={14} color={token("sidebar-foreground")} style={{ opacity: 0.7 }} />
                </ButtonFace>
              }
            >
              {props.projects.map((p) => (
                <MenuCheckboxItem checked={p.id === props.project.id} onSelect={() => props.onSwitchProject(p.id)}>
                  {p.name}
                </MenuCheckboxItem>
              ))}
            </Menu>
          )}
          <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索消息" onPress={props.onSearch}>
            <Icon name="search" size={16} color={token("sidebar-foreground")} />
          </Button>
          <SidebarTrigger />
        </View>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>页面</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {FIXED_PAGES.map((p) => (
                <SidebarMenuItem>
                  <SidebarMenuButton icon={p.icon} label={p.name} isActive={props.view.kind === "page" && props.view.id === p.id} onPress={() => props.onPage(p.id)} />
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>会话</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton icon="messages-square" label={GENERAL_SESSION.name} isActive={props.view.kind === "session" && props.view.id === GENERAL_SESSION.id} onPress={() => props.onSession(GENERAL_SESSION.id)} />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {props.agents.map((agent) => {
          const expanded = Boolean(props.expandedAgents[agent.id]);
          return (
            <SidebarGroup>
              <SidebarMenuItem>
                <SidebarMenuButton icon={expanded ? "chevron-down" : "chevron-right"} label={agent.name} onPress={() => props.onToggleAgent(agent.id)} />
                <SidebarMenuAction icon="circle-plus" onPress={() => props.onNewSession(agent.id)} />
              </SidebarMenuItem>
              {expanded ? (
                <SidebarGroupContent>
                  <SidebarMenu>
                    {agent.sessions.map((sess) => (
                      <SidebarMenuItem>
                        <SidebarMenuButton icon="message-circle" label={sess.name} isActive={props.view.kind === "session" && props.view.id === sess.id} onPress={() => props.onSession(sess.id)} />
                        {sess.badge ? <SidebarMenuBadge>{sess.badge}</SidebarMenuBadge> : null}
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              ) : null}
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
          <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：未接真实账户体系")}>个人资料</MenuItem>
          <MenuItem icon="settings" onSelect={() => toastManager.info("设置", "演示：未接真实设置")}>设置</MenuItem>
          <MenuSeparator />
          <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未结束真实会话")}>退出登录</MenuItem>
        </SidebarUserMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

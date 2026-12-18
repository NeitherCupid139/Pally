// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、components/ui 的 Badge/Button/Empty/Icon/Input/Switch/Tabs/TabsList/TabsTab、../data 的 USER_FILE、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 PluginsView（插件与技能）、SchedulesView（定时任务）、LibraryView（资料空间）、RemoteView（远程环境）、InboxView（站内信）五个工作区页面视图
// [POS]: mavis/components 的工作区功能页集合。承载侧栏所有导航项与站内信视图，由 MavisApp 与 gallery/pages 同源复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "../../components/ui/empty";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { USER_FILE } from "../data";
import { C, FONT, MONO } from "../theme";

interface PluginItem {
  id: string;
  name: string;
  kind: "plugin" | "skill";
  tag: string;
  version: string;
  enabled: boolean;
  icon: string;
}

const INITIAL_PLUGINS: PluginItem[] = [
  { id: "nsgo", name: "NSGo Native", kind: "skill", tag: "框架", version: "0.6.0", enabled: true, icon: "sparkles" },
  { id: "git-bridge", name: "Git 工作区桥", kind: "plugin", tag: "版本控制", version: "1.4.2", enabled: true, icon: "git-branch" },
  { id: "jimo", name: "即墨 Markdown", kind: "plugin", tag: "编辑器", version: "0.9.1", enabled: true, icon: "file-text" },
  { id: "ghostty", name: "Ghostty 终端", kind: "plugin", tag: "终端", version: "1.1.0", enabled: true, icon: "terminal" },
  { id: "pdf-ocr", name: "中文 PDF 编码修复", kind: "skill", tag: "文档", version: "2.0.3", enabled: true, icon: "file-code" },
  { id: "browser", name: "Ego Browser", kind: "skill", tag: "自动化", version: "1.2.0", enabled: false, icon: "globe" },
];

export function PluginsView() {
  const tab = signal<"all" | "plugin" | "skill">("all");
  const query = signal("");
  const items = signal<PluginItem[]>(INITIAL_PLUGINS);

  const visible = () => {
    const q = query().trim().toLowerCase();
    return items().filter((it) => {
      if (tab() !== "all" && it.kind !== tab()) return false;
      if (q && !`${it.name} ${it.tag}`.toLowerCase().includes(q)) return false;
      return true;
    });
  };

  const toggle = (id: string, on: boolean) => {
    items.update((list) => list.map((it) => (it.id === id ? { ...it, enabled: on } : it)));
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>插件・技能</Text>
        <Badge variant="secondary" size="sm">{`${items().filter((i) => i.enabled).length}/${items().length}`}</Badge>
        <View class="min-w-2 flex-1" />
        <View style={{ width: 220 }}>
          <Input placeholder="筛选插件或技能…" value={query()} onChange={(t) => query.set(t)} />
        </View>
      </View>
      <View class="flex shrink-0 flex-row items-center px-6 pt-3">
        <Tabs value={tab()} onChange={(v) => tab.set(v as "all" | "plugin" | "skill")}>
          <TabsList variant="text">
            <TabsTab value="all">全部</TabsTab>
            <TabsTab value="plugin">插件</TabsTab>
            <TabsTab value="skill">技能</TabsTab>
          </TabsList>
        </Tabs>
      </View>
      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 24, gap: 10 }}>
        {visible().length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>无匹配项</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <Each of={visible()} key={(it) => it.id}>
            {(it) => (
              <View class="flex flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                <View class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <Icon name={it().icon} size={18} color={token("foreground")} />
                </View>
                <View class="flex min-w-0 flex-1 flex-row items-center gap-2">
                  <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "500", color: C.text, numberOfLines: 1 }}>
                    {it().name}
                  </Text>
                  <Badge variant="outline" size="sm">{it().tag}</Badge>
                  <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>{`v${it().version}`}</Text>
                </View>
                <Switch
                  checked={it().enabled}
                  accessibilityLabel={`切换 ${it().name}`}
                  onChange={(on) => toggle(it().id, on)}
                />
              </View>
            )}
          </Each>
        )}
      </Scroll>
    </View>
  );
}

interface ScheduleItem {
  id: string;
  name: string;
  cron: string;
  lastRun: string;
  status: "ok" | "running" | "paused";
  enabled: boolean;
}

const INITIAL_SCHEDULES: ScheduleItem[] = [
  { id: "sch-1", name: "每日晨间代码变更汇总", cron: "0 9 * * 1-5", lastRun: "今天 09:00", status: "ok", enabled: true },
  { id: "sch-2", name: "仓库静态门禁与依赖巡检", cron: "0 */6 * * *", lastRun: "2 小时前", status: "ok", enabled: true },
  { id: "sch-3", name: "安全生产月进度周报归档", cron: "0 17 * * 4", lastRun: "上周四", status: "paused", enabled: false },
];

export function SchedulesView() {
  const jobs = signal<ScheduleItem[]>(INITIAL_SCHEDULES);
  const draftName = signal("");
  let seq = 4;

  const addJob = () => {
    const name = draftName().trim();
    if (!name) return;
    draftName.set("");
    jobs.update((list) => [
      { id: `sch-${seq++}`, name, cron: "0 10 * * *", lastRun: "待首次运行", status: "ok", enabled: true },
      ...list,
    ]);
  };

  const toggleJob = (id: string, on: boolean) => {
    jobs.update((list) =>
      list.map((j) => (j.id === id ? { ...j, enabled: on, status: on ? "ok" : "paused" } : j)),
    );
  };

  const runNow = (id: string) => {
    jobs.update((list) =>
      list.map((j) => (j.id === id ? { ...j, enabled: true, status: "running", lastRun: "刚刚触发" } : j)),
    );
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>定时</Text>
        <Badge variant="secondary" size="sm">{`${jobs().filter((j) => j.enabled).length} 运行中`}</Badge>
        <View class="min-w-2 flex-1" />
        <View style={{ width: 220 }}>
          <Input placeholder="新建定时任务名称…" value={draftName()} onChange={(t) => draftName.set(t)} />
        </View>
        <Button size="sm" variant="default" onPress={addJob} disabled={draftName().trim() === ""}>
          <Icon name="plus" size={14} color={token("primary-foreground")} />
          新建
        </Button>
      </View>
      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 24, gap: 10 }}>
        <Each of={jobs()} key={(j) => j.id}>
          {(j) => {
            const dotColor = () =>
              j().status === "running" ? C.accent : j().status === "ok" ? "#15a06a" : C.text4;
            return (
              <View class="flex flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dotColor(), flexShrink: 0 }} />
                <View class="flex min-w-0 flex-1 flex-row items-center gap-2.5">
                  <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "500", color: C.text, numberOfLines: 1 }}>
                    {j().name}
                  </Text>
                  <Badge variant="outline" size="sm">{j().cron}</Badge>
                </View>
                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3, flexShrink: 0 }}>{j().lastRun}</Text>
                <Button size="xs" variant="ghost" onPress={() => runNow(j().id)}>
                  <Icon name="play" size={12} color={token("foreground")} />
                  运行
                </Button>
                <Switch
                  checked={j().enabled}
                  accessibilityLabel={`启停 ${j().name}`}
                  onChange={(on) => toggleJob(j().id, on)}
                />
              </View>
            );
          }}
        </Each>
      </Scroll>
    </View>
  );
}

interface LibraryDoc {
  id: string;
  name: string;
  kind: "doc" | "code" | "media";
  ext: string;
  size: string;
  updated: string;
  preview: string;
}

const LIBRARY_DOCS: LibraryDoc[] = [
  {
    id: "lib-pdf",
    name: USER_FILE.name,
    kind: "doc",
    ext: "PDF",
    size: "2.4 MB",
    updated: "今天",
    preview: "主题：人人讲安全、个个会应急——排查整治风险隐患\n时间：2026年6月1日-30日\n六大板块：学习安全论述、隐患排查整治、重点领域治理、消防安全、应急演练、安全文化宣传。",
  },
  {
    id: "lib-arch",
    name: "CLAUDE.md",
    kind: "doc",
    ext: "MD",
    size: "2.3 KB",
    updated: "10 分钟前",
    preview: "project: Pally - NSGo TSX 应用\nstack: NSGo 0.6.0 + TSX + Tailwind 风格类 + Go 1.27",
  },
  {
    id: "lib-bridge",
    name: "bridge/editor_bridge.go",
    kind: "code",
    ext: "GO",
    size: "16.8 KB",
    updated: "昨天",
    preview: "package bridge\n// 向 TSX 注册 pally/native：gitStatus / gitLog / gitDiff / gitCommit / detectAgents",
  },
  {
    id: "lib-tokens",
    name: "theme.yaml",
    kind: "code",
    ext: "YAML",
    size: "2.5 KB",
    updated: "2 天前",
    preview: "radius: 10\nlight / dark 中性色语义令牌定义",
  },
  {
    id: "lib-avatar",
    name: "agent-avatars.png",
    kind: "media",
    ext: "PNG",
    size: "96 KB",
    updated: "3 天前",
    preview: "Coder / General 96px 栅格化头像素材包。",
  },
];

export function LibraryView() {
  const filter = signal<"all" | "doc" | "code" | "media">("all");
  const query = signal("");
  const selectedId = signal<string | null>(LIBRARY_DOCS[0].id);

  const visible = () => {
    const q = query().trim().toLowerCase();
    return LIBRARY_DOCS.filter((d) => {
      if (filter() !== "all" && d.kind !== filter()) return false;
      if (q && !`${d.name} ${d.ext}`.toLowerCase().includes(q)) return false;
      return true;
    });
  };

  const selected = () => LIBRARY_DOCS.find((d) => d.id === selectedId()) ?? null;

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>资料空间</Text>
        <Badge variant="secondary" size="sm">{`${LIBRARY_DOCS.length} 份`}</Badge>
        <View class="min-w-2 flex-1" />
        <View style={{ width: 220 }}>
          <Input placeholder="检索资料…" value={query()} onChange={(t) => query.set(t)} />
        </View>
      </View>
      <View class="flex shrink-0 flex-row items-center px-6 pt-3">
        <Tabs value={filter()} onChange={(v) => filter.set(v as "all" | "doc" | "code" | "media")}>
          <TabsList variant="text">
            <TabsTab value="all">全部</TabsTab>
            <TabsTab value="doc">文档</TabsTab>
            <TabsTab value="code">代码</TabsTab>
            <TabsTab value="media">媒体</TabsTab>
          </TabsList>
        </Tabs>
      </View>
      <View class="flex min-h-0 flex-1 flex-row">
        <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 20, gap: 8 }}>
          <Each of={visible()} key={(d) => d.id}>
            {(d) => {
              const active = () => selectedId() === d().id;
              return (
                <View
                  role="button"
                  accessibilityLabel={d().name}
                  onPress={() => selectedId.set(d().id)}
                  class="flex cursor-pointer flex-row items-center gap-3 rounded-xl border px-3.5 py-2.5"
                  style={{
                    borderColor: active() ? C.text : C.border,
                    backgroundColor: active() ? C.fill : C.bg,
                  }}
                >
                  <Icon
                    name={d().kind === "code" ? "file-code" : "file-text"}
                    size={16}
                    color={token("foreground")}
                  />
                  <Text
                    style={{
                      fontFamily: FONT,
                      flex: 1,
                      minWidth: 0,
                      fontSize: 13,
                      fontWeight: "500",
                      color: C.text,
                      numberOfLines: 1,
                    }}
                  >
                    {d().name}
                  </Text>
                  <Badge variant="outline" size="sm">{d().ext}</Badge>
                  <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>{d().size}</Text>
                </View>
              );
            }}
          </Each>
        </Scroll>
        {selected() ? (
          <View class="flex w-[320px] shrink-0 flex-col border-l border-border bg-card p-5">
            <View class="flex flex-row items-center justify-between gap-2 pb-3">
              <Text style={{ fontFamily: FONT, flex: 1, fontSize: 14, fontWeight: "600", color: C.text, numberOfLines: 2 }}>
                {selected()?.name ?? ""}
              </Text>
              <Badge variant="secondary" size="sm">{selected()?.ext ?? ""}</Badge>
            </View>
            <Scroll class="min-h-0 flex-1 rounded-lg bg-muted/50" contentStyle={{ padding: 12 }}>
              <Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 20, color: C.text2 }}>
                {selected()?.preview ?? ""}
              </Text>
            </Scroll>
          </View>
        ) : null}
      </View>
    </View>
  );
}

interface RemoteHost {
  id: string;
  name: string;
  address: string;
  region: string;
  latency: string;
  connected: boolean;
}

const INITIAL_HOSTS: RemoteHost[] = [
  { id: "h-1", name: "mac-studio-build", address: "ssh://dev@10.0.1.24", region: "局域网", latency: "2 ms", connected: true },
  { id: "h-2", name: "sg-sandbox-01", address: "wss://sbx-sg.pally.dev", region: "新加坡", latency: "48 ms", connected: false },
  { id: "h-3", name: "us-gpu-worker", address: "ssh://gpu@198.51.100.8", region: "美西", latency: "142 ms", connected: false },
];

export function RemoteView() {
  const hosts = signal<RemoteHost[]>(INITIAL_HOSTS);
  const draftAddr = signal("");
  let seq = 4;

  const toggleHost = (id: string) => {
    hosts.update((list) => list.map((h) => (h.id === id ? { ...h, connected: !h.connected } : h)));
  };

  const addHost = () => {
    const addr = draftAddr().trim();
    if (!addr) return;
    draftAddr.set("");
    hosts.update((list) => [
      { id: `h-${seq++}`, name: addr.replace(/^[a-z]+:\/\//, "").split("/")[0], address: addr, region: "自定义", latency: "—", connected: true },
      ...list,
    ]);
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>远程</Text>
        <Badge variant="secondary" size="sm">{`${hosts().filter((h) => h.connected).length} 已连接`}</Badge>
        <View class="min-w-2 flex-1" />
        <View style={{ width: 240 }}>
          <Input placeholder="ssh://user@host" value={draftAddr()} onChange={(t) => draftAddr.set(t)} />
        </View>
        <Button size="sm" variant="default" onPress={addHost} disabled={draftAddr().trim() === ""}>
          <Icon name="plus" size={14} color={token("primary-foreground")} />
          添加
        </Button>
      </View>
      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 24, gap: 10 }}>
        <Each of={hosts()} key={(h) => h.id}>
          {(h) => (
            <View class="flex flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
              <View class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Icon name="server" size={18} color={token("foreground")} />
              </View>
              <View class="flex min-w-0 flex-1 flex-col gap-0.5">
                <View class="flex flex-row items-center gap-2">
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: h().connected ? "#15a06a" : C.text4,
                    }}
                  />
                  <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "500", color: C.text }}>{h().name}</Text>
                  <Badge variant="outline" size="sm">{h().region}</Badge>
                </View>
                <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>{h().address}</Text>
              </View>
              <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>{h().latency}</Text>
              <Button
                size="sm"
                variant={h().connected ? "outline" : "default"}
                onPress={() => toggleHost(h().id)}
              >
                {h().connected ? "断开" : "连接"}
              </Button>
            </View>
          )}
        </Each>
      </Scroll>
    </View>
  );
}

interface InboxMessage {
  id: string;
  title: string;
  source: string;
  time: string;
  unread: boolean;
  body: string;
}

const INITIAL_INBOX: InboxMessage[] = [
  {
    id: "msg-1",
    title: "每日晨间代码变更汇总已完成",
    source: "定时",
    time: "09:00",
    unread: true,
    body: "共扫描 3 笔提交，静态门禁全部通过，无阻塞告警。",
  },
  {
    id: "msg-2",
    title: "中文 PDF 编码修复已完成解析",
    source: "Coder",
    time: "昨天",
    unread: true,
    body: "已提取《2026年安全生产月活动方案》六大板块与每周四汇报要求。",
  },
  {
    id: "msg-3",
    title: "mac-studio-build 远程会话已恢复",
    source: "远程",
    time: "2 天前",
    unread: false,
    body: "SSH 通道延迟 2 ms，工作区挂载正常。",
  },
];

export function InboxView() {
  const filter = signal<"all" | "unread">("all");
  const messages = signal<InboxMessage[]>(INITIAL_INBOX);
  const activeId = signal<string | null>(INITIAL_INBOX[0].id);

  const visible = () => messages().filter((m) => (filter() === "unread" ? m.unread : true));
  const unreadCount = () => messages().filter((m) => m.unread).length;
  const activeMsg = () => messages().find((m) => m.id === activeId()) ?? null;

  const openMsg = (id: string) => {
    activeId.set(id);
    messages.update((list) => list.map((m) => (m.id === id ? { ...m, unread: false } : m)));
  };

  const markAllRead = () => {
    messages.update((list) => list.map((m) => ({ ...m, unread: false })));
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>站内信</Text>
        <Badge variant="secondary" size="sm">{`${unreadCount()} 未读`}</Badge>
        <View class="min-w-2 flex-1" />
        <Button size="sm" variant="outline" onPress={markAllRead} disabled={unreadCount() === 0}>
          <Icon name="check" size={14} color={token("foreground")} />
          全部已读
        </Button>
      </View>
      <View class="flex shrink-0 flex-row items-center px-6 pt-3">
        <Tabs value={filter()} onChange={(v) => filter.set(v as "all" | "unread")}>
          <TabsList variant="text">
            <TabsTab value="all">全部</TabsTab>
            <TabsTab value="unread">未读</TabsTab>
          </TabsList>
        </Tabs>
      </View>
      <View class="flex min-h-0 flex-1 flex-row">
        <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 20, gap: 8 }}>
          {visible().length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>暂无未读消息</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <Each of={visible()} key={(m) => m.id}>
              {(m) => {
                const selected = () => activeId() === m().id;
                return (
                  <View
                    role="button"
                    accessibilityLabel={m().title}
                    onPress={() => openMsg(m().id)}
                    class="flex cursor-pointer flex-row items-center gap-3 rounded-xl border px-3.5 py-2.5"
                    style={{
                      borderColor: selected() ? C.text : C.border,
                      backgroundColor: selected() ? C.fill : C.bg,
                    }}
                  >
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        backgroundColor: m().unread ? C.accent : "transparent",
                        flexShrink: 0,
                      }}
                    />
                    <Text
                      style={{
                        fontFamily: FONT,
                        flex: 1,
                        minWidth: 0,
                        fontSize: 13,
                        fontWeight: m().unread ? "600" : "400",
                        color: C.text,
                        numberOfLines: 1,
                      }}
                    >
                      {m().title}
                    </Text>
                    <Badge variant="outline" size="sm">{m().source}</Badge>
                    <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text3 }}>{m().time}</Text>
                  </View>
                );
              }}
            </Each>
          )}
        </Scroll>
        {activeMsg() ? (
          <View class="flex w-[320px] shrink-0 flex-col gap-3 border-l border-border bg-card p-5">
            <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: C.text }}>
              {activeMsg()?.title ?? ""}
            </Text>
            <View class="flex flex-row items-center gap-2">
              <Badge variant="secondary" size="sm">{activeMsg()?.source ?? ""}</Badge>
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>{activeMsg()?.time ?? ""}</Text>
            </View>
            <Text style={{ fontFamily: FONT, fontSize: 13, lineHeight: 22, color: C.text2 }}>
              {activeMsg()?.body ?? ""}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

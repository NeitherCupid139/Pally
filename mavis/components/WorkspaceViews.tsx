// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、components/ui 的 Badge/Button/Empty/Icon/Input/Switch/Tabs/TabsList/TabsTab、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 PluginsView（插件与技能，由 SettingsDialog 挂载）与 InboxView（站内信，由 Footer 铃铛进入）
// [POS]: mavis/components 的辅助视图集合。原定时已并入 CicdView，资料空间与远程一级菜单已下线，本文件仅保留设置弹窗与站内信视图。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "../../components/ui/empty";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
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
    source: "CI/CD",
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
    title: "PR #42 预览构建已就绪",
    source: "PRs",
    time: "2 天前",
    unread: false,
    body: "feat/ade-sdlc 静态门禁与构建通过，等待代码审查。",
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

// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、components/ui 的 Badge/Button/Empty/Icon/Input/Switch/Tabs/TabsList/TabsTab、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 PluginsView（语音引擎与练习技能清单，由 SettingsDialog 挂载）与 InboxView（提醒列表，由 Footer 铃铛进入）
// [POS]: mavis/components 的辅助视图集合，承载语音设置弹窗的技能页与提醒视图。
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
  { id: "qwen3-asr", name: "Qwen3-ASR Q6_K", kind: "plugin", tag: "语音识别", version: "0.6B", enabled: true, icon: "mic" },
  { id: "qwen3-tts", name: "Qwen3-TTS Q8_0", kind: "plugin", tag: "语音合成", version: "0.6B", enabled: true, icon: "volume" },
  { id: "silero-vad", name: "Silero VAD", kind: "plugin", tag: "实时打断", version: "6.2", enabled: true, icon: "radio" },
  { id: "mix-ko", name: "英韩混搭教练", kind: "skill", tag: "对话", version: "1.0.0", enabled: true, icon: "languages" },
  { id: "hanja", name: "汉字词繁体注记", kind: "skill", tag: "词本", version: "1.0.0", enabled: true, icon: "book-marked" },
  { id: "tts-lru", name: "TTS LRU 缓存", kind: "plugin", tag: "存储", version: "1.0.0", enabled: true, icon: "database" },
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
    title: "本地语音三件套已就绪",
    source: "语音引擎",
    time: "刚刚",
    unread: true,
    body: "已校验 qwen3-asr-0.6b:q6_k、qwen3-tts-0.6b (Q8_0) 与 silero-vad，点击底部「实时」即可自动托管启动。",
  },
  {
    id: "msg-2",
    title: "英韩混搭练习提示",
    source: "练习",
    time: "今天",
    unread: false,
    body: "开启实时 VAD 对话时建议佩戴耳机，防止扬声器回声触发误打断。",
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

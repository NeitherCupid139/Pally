// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Badge/Button/Icon/Input/Select/Spinner/Tabs、../ai 的会话类型与 ../git 的 AgentInfo、../theme 的 V()
// [OUTPUT]: 导出 AIPanel（中部编辑区标签页内的 AI 助手：多会话切换、Agent 选择、消息流与输入框）
// [POS]: editor/components 的 AI 对话标签页内容。以 embedded 模式嵌入中部编辑区岛屿；会话可新建/切换/删除，Agent 可选内置模型或本机 Claude Code/Codex/OpenCode/Gemini，消息持久化由 EditorApp 负责。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { type AiSession } from "../ai";
import { type AgentInfo } from "../git";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Select } from "../../components/ui/select";
import { Spinner } from "../../components/ui/spinner";
import { Textarea } from "../../components/ui/textarea";
import { V } from "../theme";

export function AIPanel(props: {
  sessions: AiSession[];
  activeId: string;
  agents: AgentInfo[];
  busy: boolean;
  uiFont: string;
  embedded?: boolean;
  onClose: () => void;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onSelectAgent: (id: string) => void;
  onSend: (text: string) => void;
  onOpenSettings: () => void;
}) {
  const draft = signal("");
  const active = () => props.sessions.find((s) => s.id === props.activeId) ?? props.sessions[0];
  const agentItems = () => [
    { value: "builtin", title: "内置模型（设置 → AI）" },
    ...props.agents.map((a) => ({
      value: a.id,
      title: a.available ? a.name : `${a.name}（未安装）`,
      disabled: !a.available,
    })),
  ];
  const send = () => {
    const text = draft().trim();
    if (!text || props.busy) return;
    draft.set("");
    props.onSend(text);
  };
  const agent = () => active()?.agentId ?? "builtin";
  const agentName = () => {
    if (agent() === "builtin") return "内置模型";
    return props.agents.find((a) => a.id === agent())?.name ?? agent();
  };

  return (
    <View
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      style={{
        backgroundColor: V().sidebar,
        borderRadius: props.embedded ? 0 : 12,
        borderWidth: props.embedded ? 0 : 1,
        borderColor: props.embedded ? "transparent" : V().islandBorder,
      }}
    >
      <View
        class="flex shrink-0 flex-row items-center"
        style={{ height: 35, paddingLeft: 12, paddingRight: 8, gap: 6, borderBottomWidth: 1, borderBottomColor: V().line }}
      >
        <Icon name="sparkles" size={15} color={V().blue} />
        <Text style={{ flex: 1, fontSize: 12, fontWeight: "700", letterSpacing: 0.3, color: V().textBright, fontFamily: props.uiFont }}>
          AI 助手
        </Text>
        <View
          role="button"
          accessibilityLabel="新建会话"
          onPress={props.onNewSession}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="plus" size={14} color={V().text} />
        </View>
        <View
          role="button"
          accessibilityLabel="AI 设置"
          onPress={props.onOpenSettings}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="settings" size={14} color={V().text} />
        </View>
        <View
          role="button"
          accessibilityLabel="关闭 AI 面板"
          onPress={props.onClose}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="x" size={13} color={V().muted} />
        </View>
      </View>

      <Scroll
        horizontal
        class="shrink-0"
        contentStyle={{ flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 8, paddingRight: 8, paddingTop: 6, paddingBottom: 6 }}
      >
        {props.sessions.map((session) => {
          const selected = session.id === props.activeId;
          return (
            <View
              class="flex flex-row items-center rounded-full"
              style={{
                paddingLeft: 9,
                paddingRight: 4,
                height: 24,
                gap: 4,
                backgroundColor: selected ? V().accent : V().inputBg,
              }}
              hoverStyle={{ backgroundColor: selected ? V().accentBright : V().hover }}
            >
              <View
                role="button"
                accessibilityLabel={`切换会话 ${session.title}`}
                onPress={() => props.onSelectSession(session.id)}
                class="flex flex-row items-center"
                style={{ height: 24, gap: 4 }}
              >
                <Text style={{ fontSize: 11, color: selected ? "#ffffff" : V().text, fontFamily: props.uiFont, numberOfLines: 1 }}>
                  {session.title}
                </Text>
              </View>
              <View
                role="button"
                accessibilityLabel={`删除会话 ${session.title}`}
                onPress={() => props.onDeleteSession(session.id)}
                class="items-center justify-center rounded-full"
                style={{ width: 16, height: 16 }}
              >
                <Icon name="x" size={10} color={selected ? "#ffffff" : V().muted} />
              </View>
            </View>
          );
        })}
      </Scroll>

      <View class="flex shrink-0 flex-row items-center" style={{ gap: 8, paddingLeft: 10, paddingRight: 10, paddingBottom: 8 }}>
        <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 3 }}>
          <Text style={{ fontSize: 10, color: V().muted, fontFamily: props.uiFont }}>当前 Agent</Text>
          <Select
            size="sm"
            items={agentItems()}
            value={agent()}
            onChange={(v) => {
              if (v) props.onSelectAgent(v);
            }}
          />
        </View>
        <View class="flex flex-col items-end" style={{ gap: 4 }}>
          <Badge variant={agent() === "builtin" ? "info" : "success"} size="sm">
            {agentName()}
          </Badge>
          <Text style={{ fontSize: 10, color: V().muted, fontFamily: props.uiFont }}>
            {props.busy ? "思考中…" : `${active()?.messages.length ?? 0} 条消息`}
          </Text>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: V().line }} />

      <Scroll
        class="min-h-0 flex-1"
        contentStyle={{ paddingLeft: 12, paddingRight: 12, paddingTop: 10, paddingBottom: 12, gap: 10 }}
      >
        {active() && active()!.messages.length === 0 ? (
          <View class="flex flex-col" style={{ gap: 8, paddingTop: 16 }}>
            <Text style={{ fontSize: 13, color: V().text, fontFamily: props.uiFont }}>
              有什么可以帮你？
            </Text>
            <Text style={{ fontSize: 11, lineHeight: 17, color: V().muted, fontFamily: props.uiFont }}>
              可以让我解释代码、生成 Git 提交信息、排查合并冲突，或直接调用本机的 Claude Code / Codex / OpenCode 处理任务。
            </Text>
            {["解释当前文件", "总结工作区更改", "检查合并冲突"].map((suggestion) => (
              <View
                role="button"
                accessibilityLabel={`发送建议：${suggestion}`}
                onPress={() => {
                  if (props.busy) return;
                  props.onSend(suggestion);
                }}
                class="flex flex-row items-center rounded-lg"
                style={{ paddingTop: 7, paddingBottom: 7, paddingLeft: 10, paddingRight: 10, gap: 6, backgroundColor: V().hover }}
              >
                <Icon name="sparkles" size={12} color={V().blue} />
                <Text style={{ fontSize: 12, color: V().text, fontFamily: props.uiFont }}>{suggestion}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {active()
          ? active()!.messages.map((msg) => {
              const mine = msg.role === "user";
              return (
                <View
                  class="flex flex-col rounded-xl"
                  style={{
                    alignSelf: mine ? "flex-end" : "flex-start",
                    maxWidth: "92%",
                    paddingTop: 8,
                    paddingBottom: 8,
                    paddingLeft: 10,
                    paddingRight: 10,
                    gap: 4,
                    backgroundColor: mine ? V().selection : V().panel,
                    borderWidth: 1,
                    borderColor: V().line,
                  }}
                >
                  <View class="flex flex-row items-center" style={{ gap: 5 }}>
                    <Icon name={mine ? "type" : "sparkles"} size={11} color={mine ? V().text : V().blue} />
                    <Text style={{ fontSize: 10, color: V().muted, fontFamily: props.uiFont }}>
                      {mine ? "你" : agentName()} · {msg.at}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, lineHeight: 18, color: V().text, fontFamily: props.uiFont }}>
                    {msg.content}
                  </Text>
                </View>
              );
            })
          : null}
        {props.busy ? (
          <View class="flex flex-row items-center" style={{ gap: 6, paddingLeft: 4 }}>
            <Spinner size={12} color={V().muted} />
            <Text style={{ fontSize: 11, color: V().muted, fontFamily: props.uiFont }}>
              {agentName()} 正在处理…
            </Text>
          </View>
        ) : null}
      </Scroll>

      <View
        class="flex shrink-0 flex-col"
        style={{ paddingTop: 8, paddingBottom: 10, paddingLeft: 10, paddingRight: 10, gap: 6, borderTopWidth: 1, borderTopColor: V().line }}
      >
        <Textarea
          size="sm"
          value={draft()}
          placeholder={agent() === "builtin" ? "向内置模型提问，Enter 发送…" : `交给 ${agentName()} 处理，Enter 发送…`}
          onChange={(text) => draft.set(text)}
          onSubmit={() => send()}
          class="min-h-[54px]"
        />
        <View class="flex flex-row items-center justify-between">
          <Text style={{ fontSize: 10, color: V().muted, fontFamily: props.uiFont }}>
            {agent() === "builtin" ? "使用 设置 → AI 中配置的模型" : "复用本机 CLI 登录态"}
          </Text>
          <Button size="xs" variant="default" loading={props.busy} disabled={draft().trim() === ""} onPress={send}>
            发送
          </Button>
        </View>
      </View>
    </View>
  );
}

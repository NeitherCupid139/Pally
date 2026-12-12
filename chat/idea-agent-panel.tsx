// [INPUT]: 依赖 nsgo 的 Scroll/Text/View，依赖 ../components/ui/avatar 与 ./idea-types 的角色/消息契约
// [OUTPUT]: 导出 IdeaAgentPanel 角色阵容、会话与目标栈代码面板
// [POS]: 灵感工作台的协作侧栏。上段列出当前模式角色，选中即成为下一条指令的收件人；中段按画板展示消息流；下段展示当前目标技术栈的实现代码，选 NSGo 时为可落地 TSX，其它栈为 UI 层片段。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { cn } from "../components/ui/utils";
import type { IdeaMessage, IdeaRole } from "./idea-types";

export function IdeaAgentPanel(props: {
  roles: IdeaRole[];
  activeRoleId: string;
  messages: IdeaMessage[];
  suggestions: string[];
  code: string;
  stackName: string;
  busy: boolean;
  onSelectRole: (id: string) => void;
}) {
  return (
    <View class="flex w-64 shrink-0 flex-col border-l border-border bg-popover">
      <View class="shrink-0 border-b border-border px-3 py-3">
        <Text class="text-xs font-medium text-muted-foreground">协作角色</Text>
      </View>
      <Scroll class="shrink-0" contentClass="flex flex-col gap-1 p-2">
        {props.roles.map((role) => (
          <View
            role="button"
            accessibilityLabel={`对话 ${role.name}`}
            onPress={() => props.onSelectRole(role.id)}
            class={cn(
              "cursor-pointer flex-row items-center gap-2 rounded-lg px-2 py-1.5",
              role.id === props.activeRoleId ? "bg-accent" : "hover:bg-muted",
            )}
          >
            <Avatar size={24} name={role.name} fallback={role.initials} />
            <View class="min-w-0 flex-1 flex-col">
              <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>{role.name}</Text>
              <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>{role.title}</Text>
            </View>
          </View>
        ))}
      </Scroll>
      <View class="shrink-0 border-y border-border px-3 py-2">
        <Text class="text-xs font-medium text-muted-foreground">创作记录</Text>
      </View>
      <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-3 p-3">
        {props.messages.length === 0 ? (
          <View class="flex flex-col gap-2">
            {props.suggestions.map((text) => (
              <View class="rounded-lg border border-border px-2 py-2">
                <Text class="text-xs text-muted-foreground">{text}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {props.messages.map((message) => (
          <View class={cn("flex flex-col gap-1", message.pending && "opacity-60")}>
            <Text class="text-[10px] text-muted-foreground">{message.roleName} · {message.time}</Text>
            <View class="rounded-lg bg-muted px-2 py-1.5">
              <Text class="text-xs text-foreground">{message.text}</Text>
            </View>
          </View>
        ))}
      </Scroll>
      <View class="shrink-0 border-t border-border px-3 py-2">
        <Text class="text-xs font-medium text-muted-foreground">实现代码 · {props.stackName}</Text>
      </View>
      <Scroll class="max-h-44 shrink-0" contentClass="p-3">
        {props.code ? (
          <Text class="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-foreground">{props.code}</Text>
        ) : (
          <Text class="text-xs text-muted-foreground">Agent 改稿后在此显示目标栈实现。</Text>
        )}
      </Scroll>
    </View>
  );
}

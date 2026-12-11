// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 View/Text/signal/token，依赖 ../components/ui/button、icon、utils 与 ./types
// [OUTPUT]: 导出 Composer 组件
// [POS]: Chat 输入框。12px 圆角边框面，左附加动作、右发送钮；输入 @ 弹出成员建议，选中插入提及。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View, type JSX } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { cn } from "../components/ui/utils";
import type { ChatMemberData } from "./types";

export interface ComposerProps {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  members?: ChatMemberData[];
  leftActions?: JSX.Element;
  rightActions?: JSX.Element;
  class?: string;
  testID?: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

export function Composer(props: ComposerProps) {
  const internal = signal(props.value ?? "");
  const textOf = () => props.value ?? internal();
  const setText = (t: string) => {
    internal.set(t);
    props.onChange?.(t);
  };
  const submit = () => {
    const t = textOf().trim();
    if (!t || props.disabled) return;
    props.onSubmit?.(t);
    setText("");
  };
  const mentionQueryOf = () => {
    const t = textOf();
    const m = t.match(/@([\w\u4e00-\u9fa5-]*)$/);
    return m ? m[1] : null;
  };
  const suggestionsOf = () => {
    const q = mentionQueryOf();
    if (q === null || !props.members) return [];
    const needle = q.toLowerCase();
    return props.members.filter((mm) => mm.name.toLowerCase().includes(needle)).slice(0, 5);
  };
  const canSubmit = () => textOf().trim().length > 0 && !props.disabled;

  return (
    <View class={cn("relative flex flex-col", props.class)}>
      {suggestionsOf().length > 0 ? (
        <View class="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg">
          <Each of={suggestionsOf()} key={(mm) => mm.id}>
            {(mm) => (
              <View
                role="button"
                accessibilityLabel={`提及 ${mm().name}`}
                onPress={() => {
                  const t = textOf().replace(/@[\w\u4e00-\u9fa5-]*$/, `@${mm().name} `);
                  setText(t);
                }}
                class="flex min-h-8 cursor-pointer flex-row items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent"
              >
                <View class="size-6 items-center justify-center rounded-full bg-muted">
                  <Text class="text-[10px] font-medium text-muted-foreground">{mm().initials}</Text>
                </View>
                <Text class="flex-1 text-sm text-foreground">{mm().name}</Text>
                {mm().role ? <Text class="text-xs text-muted-foreground">{mm().role}</Text> : null}
              </View>
            )}
          </Each>
        </View>
      ) : null}
      <View
        class={cn(
          "flex flex-col rounded-xl border border-input bg-background pb-[7px] text-foreground shadow-xs transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24 dark:bg-input/32",
          props.invalid && "border-destructive/36",
          props.disabled && "opacity-64",
        )}
      >
        <BaseInput
          multiline
          value={textOf()}
          placeholder={props.placeholder ?? "写一条消息…"}
          disabled={props.disabled}
          testID={props.testID}
          accessibilityLabel="输入消息"
          onChange={(e) => setText(e.value)}
          onSubmit={() => submit()}
          class="max-h-36 min-h-[42px] w-full bg-transparent px-[11px] py-2 text-sm text-foreground outline-none"
        />
        <View class="mx-[7px] flex flex-row items-center justify-between gap-2">
          <View class="flex flex-row items-center gap-1">{props.leftActions}</View>
          <View class="ml-auto flex flex-row items-center gap-1">
            {props.rightActions}
            <Button
              size="icon"
              disabled={!canSubmit()}
              accessibilityLabel="发送"
              onPress={submit}
            >
              <Icon name="arrow-up" size={16} color={token(canSubmit() ? "primary-foreground" : "muted-foreground")} />
            </Button>
          </View>
        </View>
      </View>
    </View>
  );
}

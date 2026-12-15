// [INPUT]: 依赖 nsgo 的 signal/token/View，依赖 ../components/ui 的 Button/Icon/Textarea/utils
// [OUTPUT]: 导出 Composer 卡片式 AI 输入组件
// [POS]: 书内 AI 输入框。编辑区与工具栏上下分层：左侧导入与生成，右侧模型/语音与发送；发送圆钮按内容可用性切换状态，提交后清空。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, token, View, type JSX } from "nsgo";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Textarea } from "../components/ui/textarea";
import { cn } from "../components/ui/utils";

export interface ComposerProps {
  value?: string;
  placeholder?: string;
  disabled?: boolean;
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
  const canSend = () => !props.disabled && textOf().trim().length > 0;

  const setText = (text: string) => {
    internal.set(text);
    props.onChange?.(text);
  };

  const submit = () => {
    const text = textOf().trim();
    if (!text || props.disabled) return;
    props.onSubmit?.(text);
    setText("");
  };

  return (
    <View
      class={cn("mx-auto flex w-full flex-col gap-1 rounded-[20px] border border-border bg-popover p-2 shadow-md", props.class)}
      testID={props.testID}
    >
      <View class="flex flex-col px-1 py-1">
        <Textarea
          unstyled
          accessibilityLabel="输入消息"
          placeholder={props.placeholder ?? "输入消息，输入 / 使用指令…"}
          value={textOf()}
          disabled={props.disabled}
          onChange={setText}
          onSubmit={submit}
          class="w-full text-sm leading-relaxed"
        />
      </View>

      <View class="flex flex-row items-center justify-between gap-1">
        <View class="flex min-w-0 flex-row items-center gap-1">{props.leftActions}</View>
        <View class="flex shrink-0 flex-row items-center gap-1">
          {props.rightActions}
          <Button
            size="icon-sm"
            variant={canSend() ? "default" : "secondary"}
            class="rounded-full"
            disabled={!canSend()}
            accessibilityLabel="发送消息"
            onPress={submit}
          >
            <Icon
              name="arrow-up"
              size={15}
              color={token(canSend() ? "primary-foreground" : "muted-foreground")}
            />
          </Button>
        </View>
      </View>
    </View>
  );
}

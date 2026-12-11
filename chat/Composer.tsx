// [INPUT]: 依赖 ../components/ui/composer 的 Composer 家族，依赖 ../components/ui/avatar 与 ./types
// [OUTPUT]: 导出 Composer 组件
// [POS]: Chat 输入框。自适应单行（桌面最小两行）边框面，输入 @ 弹出成员建议（16px 头像行），选中插入提及；左侧附加动作、右侧圆形发送钮，提交后清空。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View, type JSX } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import {
  Composer as UiComposer,
  ComposerActionGroup,
  ComposerActions,
  ComposerInput,
  ComposerItem,
  ComposerList,
  ComposerPopup,
  ComposerSubmit,
  useComposer,
} from "../components/ui/composer";
import { Icon } from "../components/ui/icon";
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

function MentionSuggestions(props: { members?: ChatMemberData[] }) {
  const composer = useComposer();
  const renderSuggestions = () => {
    const query = composer.queryOf();
    if (!query || query.trigger !== "@" || !props.members) return null;
    const needle = query.query.toLowerCase();
    const matched = props.members.filter((m) => m.name.toLowerCase().includes(needle)).slice(0, 5);
    if (matched.length === 0) return null;
    return (
      <ComposerPopup>
        <ComposerList>
          {matched.map((m) => (
            <ComposerItem value={m.name} highlighted={m === matched[0]}>
              <Avatar size={16} name={m.name} fallback={m.initials} />
              <Text class="min-w-0 flex-1 text-sm text-foreground" style={{ numberOfLines: 1 }}>
                {m.name}
              </Text>
              {m.role ? <Text class="text-xs text-muted-foreground">{m.role}</Text> : null}
            </ComposerItem>
          ))}
        </ComposerList>
      </ComposerPopup>
    );
  };
  return <View>{renderSuggestions()}</View>;
}

export function Composer(props: ComposerProps) {
  const internal = signal(props.value ?? "");
  const textOf = () => props.value ?? internal();
  const setText = (t: string) => {
    internal.set(t);
    props.onChange?.(t);
  };
  return (
    <UiComposer
      layout="adaptive"
      value={textOf()}
      disabled={props.disabled}
      invalid={props.invalid}
      class={props.class}
      testID={props.testID}
      onValueChange={setText}
      onSubmit={(text) => {
        const trimmed = text.trim();
        if (!trimmed) return;
        props.onSubmit?.(trimmed);
        setText("");
      }}
    >
      <MentionSuggestions members={props.members} />
      <ComposerInput
        placeholder={props.placeholder ?? "写一条消息…"}
        minRows={2}
        accessibilityLabel="输入消息"
      />
      <ComposerActions>
        {props.leftActions ? (
          <ComposerActionGroup>{props.leftActions}</ComposerActionGroup>
        ) : null}
        <ComposerActionGroup align="end">
          {props.rightActions}
          <ComposerSubmit class="rounded-full">
            <Icon name="arrow-up" size={18} color={token("primary-foreground")} />
          </ComposerSubmit>
        </ComposerActionGroup>
      </ComposerActions>
    </UiComposer>
  );
}

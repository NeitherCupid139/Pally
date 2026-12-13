// [INPUT]: 依赖 ../components/ui/composer 的 Composer 家族，依赖 ../components/ui/avatar 与 ./types
// [OUTPUT]: 导出 Composer 组件
// [POS]: Chat 输入框。同一自适应组件按换行在胶囊单行与圆角多行间切换，@ 弹出成员建议并插入提及；左侧附件动作常驻，右侧发送只保留图标本体，聚焦仅显示光标，提交后清空。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View, type JSX } from "nsgo";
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
        accessibilityLabel="输入消息"
      />
      <ComposerActions>
        {props.leftActions ? (
          <ComposerActionGroup>{props.leftActions}</ComposerActionGroup>
        ) : null}
        <ComposerActionGroup align="end">
          {props.rightActions}
          <ComposerSubmit />
        </ComposerActionGroup>
      </ComposerActions>
    </UiComposer>
  );
}

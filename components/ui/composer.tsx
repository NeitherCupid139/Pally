// [INPUT]: 依赖 nsgo/base 的 Input，依赖 nsgo 的 signal/Text/token/View，依赖 ./icon、./input、./utils 与 ./motion
// [OUTPUT]: 导出 Composer 与类型 ComposerProps、ComposerInputMode
// [POS]: components/ui 的双模胶囊对话输入栏。唯一真相源：左侧 40px 圆形语音/键盘切换钮 + 右侧 44px 胶囊主区（语音态「点击说话 / 正在倾听…点击结束」，文字态无聚焦环输入 + foreground 光标 + 焦点防抖标记 + 34px 圆形向上箭头发送钮），按钮统一 MOTION.quick 过渡，首页 VoiceChatStage 与画廊 ComposerDemo 完全共用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, token, View } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Icon } from "./icon";
import { markInputPointerDown } from "./input";
import { MOTION } from "./motion";
import { cn } from "./utils";

export type ComposerInputMode = "voice" | "text";

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  placeholder?: string;
  /** 输入模式：voice 语音胶囊 / text 文字输入；缺省内部自管理，默认 "text" */
  mode?: ComposerInputMode;
  onModeChange?: (mode: ComposerInputMode) => void;
  /** 语音态是否正在倾听 */
  listening?: boolean;
  onToggleListening?: () => void;
  voiceIdleLabel?: string;
  voiceListeningLabel?: string;
  class?: string;
  accessibilityLabel?: string;
}

export function Composer(props: ComposerProps) {
  const innerMode = signal<ComposerInputMode>(props.mode ?? "text");
  const innerListening = signal(false);
  const toggleHovered = signal(false);
  const sendHovered = signal(false);

  const activeMode = (): ComposerInputMode => props.mode ?? innerMode();
  const isListening = (): boolean => props.listening ?? innerListening();
  const canSend = () => props.value.trim().length > 0;

  const handleToggleMode = () => {
    const next: ComposerInputMode = activeMode() === "voice" ? "text" : "voice";
    innerMode.set(next);
    innerListening.set(false);
    props.onModeChange?.(next);
  };

  const handleToggleListening = () => {
    if (props.onToggleListening) {
      props.onToggleListening();
      return;
    }
    innerListening.set(!innerListening());
  };

  const handleSend = () => {
    if (!canSend()) return;
    props.onSend();
  };

  return (
    <View
      accessibilityLabel={props.accessibilityLabel ?? "对话输入栏"}
      class={cn("flex w-full flex-row items-center gap-2.5", props.class)}
    >
      <View
        role="button"
        accessibilityLabel={activeMode() === "voice" ? "切换到打字" : "切换到语音"}
        onPress={handleToggleMode}
        onMouseEnter={() => toggleHovered.set(true)}
        onMouseLeave={() => toggleHovered.set(false)}
        hoverStyle={{ backgroundColor: token("accent") }}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: token("border"),
          backgroundColor: token("muted"),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          cursor: "pointer",
          transitionProperty: "background-color",
          transitionDuration: MOTION.quick.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
      >
        <Icon
          name={activeMode() === "voice" ? "keyboard" : "mic"}
          size={18}
          color={token("foreground")}
          hovered={toggleHovered()}
        />
      </View>

      {activeMode() === "voice" ? (
        <View
          role="button"
          accessibilityLabel={isListening() ? "结束说话" : "点击说话"}
          onPress={handleToggleListening}
          style={{
            flex: 1,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: isListening() ? token("primary") : token("border"),
            backgroundColor: isListening() ? token("muted") : token("background"),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            cursor: "pointer",
            transitionProperty: "border-color, background-color",
            transitionDuration: MOTION.quick.ms,
            transitionTimingFunction: MOTION.smoothOut,
          }}
        >
          <Icon
            name={isListening() ? "audio-lines" : "mic"}
            size={18}
            color={isListening() ? token("primary") : token("foreground")}
          />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: "500",
              color: token("foreground"),
            }}
          >
            {isListening()
              ? (props.voiceListeningLabel ?? "正在倾听…点击结束")
              : (props.voiceIdleLabel ?? "点击说话")}
          </Text>
        </View>
      ) : (
        <View
          onPressDown={markInputPointerDown}
          style={{
            flex: 1,
            height: 44,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: token("border"),
            backgroundColor: token("background"),
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: 16,
            paddingRight: 5,
            gap: 8,
          }}
        >
          <BaseInput
            value={props.value}
            placeholder={props.placeholder ?? "输入消息…"}
            onChange={(e) => props.onChange(e.value)}
            onSubmit={handleSend}
            onFocus={markInputPointerDown}
            style={{
              flex: 1,
              fontSize: 13.5,
              color: token("foreground"),
              caretColor: token("foreground"),
              backgroundColor: "transparent",
              boxShadow: "none",
            }}
          />
          <View
            role="button"
            accessibilityLabel="发送消息"
            onPress={handleSend}
            onMouseEnter={() => sendHovered.set(true)}
            onMouseLeave={() => sendHovered.set(false)}
            hoverStyle={{
              backgroundColor: canSend() ? token("primary") : token("accent"),
              opacity: canSend() ? 0.9 : 1,
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: canSend() ? token("primary") : token("muted"),
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              cursor: "pointer",
              transitionProperty: "background-color, opacity",
              transitionDuration: MOTION.quick.ms,
              transitionTimingFunction: MOTION.smoothOut,
            }}
          >
            <Icon
              name="arrow-up-line"
              size={16}
              color={canSend() ? token("primary-foreground") : token("muted-foreground")}
              hovered={sendHovered()}
            />
          </View>
        </View>
      )}
    </View>
  );
}

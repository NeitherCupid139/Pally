// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils
// [OUTPUT]: 导出 Switch 组件
// [POS]: components/ui 的开关。30x18 轨道，16px 圆拇指，选中主色，未选输入边框色。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { cn } from "./utils";

export interface SwitchProps {
  checked?: boolean;
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (checked: boolean) => void;
}

export function Switch(props: SwitchProps) {
  const isOn = () => props.checked ?? false;
  return (
    <View
      role="switch"
      disabled={props.disabled}
      accessibilityState={{ checked: isOn(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onChange?.(!isOn());
      }}
      class={cn(
        "inline-flex h-[18px] w-[30px] shrink-0 cursor-pointer items-center rounded-full p-px outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        props.disabled && "cursor-not-allowed opacity-64",
        props.class,
      )}
      classList={{
        "bg-primary": isOn(),
        "bg-input": !isOn(),
      }}
    >
      <View
        class="size-4 rounded-full bg-background shadow-xs"
        style={{ marginLeft: isOn() ? 12 : 0, transitionProperty: "margin-left", transitionDuration: "150ms" }}
      />
    </View>
  );
}

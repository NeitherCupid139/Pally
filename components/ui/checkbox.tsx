// [INPUT]: 依赖 nsgo 的 View/token，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Checkbox 与 CheckboxGroup 组件
// [POS]: components/ui 的勾选框。16px 方框，选中填主色白勾，不确定态为横杠；Group 纵向间距 12px。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { cn } from "./utils";

export type CheckboxChecked = boolean | "indeterminate";

export interface CheckboxProps {
  checked?: CheckboxChecked;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (checked: boolean) => void;
}

export function Checkbox(props: CheckboxProps) {
  const isOn = () => props.checked === true;
  const isIndeterminate = () => props.checked === "indeterminate";
  const isActive = () => isOn() || isIndeterminate();
  return (
    <View
      role="checkbox"
      disabled={props.disabled}
      accessibilityState={{ checked: isIndeterminate() ? "mixed" : isOn(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) props.onChange?.(!isOn());
      }}
      class={cn(
        "relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-input bg-background shadow-xs outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background dark:bg-input/32",
        props.invalid && "border-destructive/36",
        props.disabled && "cursor-not-allowed opacity-64",
        props.class,
      )}
      classList={{
        "border-primary bg-primary shadow-none": isActive(),
      }}
    >
      {isActive() ? (
        <Icon
          name={isIndeterminate() ? "minus-bold" : "check-bold"}
          size={12}
          color={isIndeterminate() ? token("foreground") : token("primary-foreground")}
        />
      ) : null}
    </View>
  );
}

export function CheckboxGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-col items-start gap-3", props.class)}>{props.children}</View>;
}

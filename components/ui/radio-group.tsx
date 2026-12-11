// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils
// [OUTPUT]: 导出 RadioGroup 与 Radio 组件
// [POS]: components/ui 的单选。Group 纵向 12px 间距并向 Radio 分发当前值；Radio 16px 圆框选中点。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface RadioGroupState {
  value?: string;
  onChange?: (value: string) => void;
}

const RadioContext = context<RadioGroupState>({});

export function RadioGroup(props: {
  value?: string;
  defaultValue?: string;
  disabled?: boolean;
  class?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}) {
  return (
    <RadioContext.Provider value={{ value: props.value ?? props.defaultValue, onChange: props.onChange }}>
      <View role="radiogroup" class={cn("flex flex-col gap-3", props.class)}>
        {props.children}
      </View>
    </RadioContext.Provider>
  );
}

export interface RadioProps {
  value: string;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}

export function Radio(props: RadioProps) {
  const group = RadioContext();
  const selected = props.checked ?? (group.value !== undefined ? group.value === props.value : false);
  const select = () => {
    if (props.disabled) return;
    props.onChange?.(props.value);
    group.onChange?.(props.value);
  };
  const label = props.label ?? (typeof props.children === "string" ? props.children : undefined);
  return (
    <View
      role="radio"
      disabled={props.disabled}
      accessibilityState={{ checked: selected, disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel ?? label}
      testID={props.testID}
      onPress={select}
      class={cn("inline-flex shrink-0 cursor-pointer flex-row items-center gap-2", props.class)}
    >
      <View
        class={cn(
          "relative inline-flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background shadow-xs outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background dark:bg-input/32",
          props.invalid && "border-destructive/36",
          props.disabled && "cursor-not-allowed opacity-64",
          selected && "border-primary bg-primary shadow-none",
        )}
      >
        {selected ? <View class="size-[6px] rounded-full bg-primary-foreground" /> : null}
      </View>
      {label ? <Text class="text-sm text-foreground">{label}</Text> : props.children}
    </View>
  );
}

export const RadioGroupItem = Radio;

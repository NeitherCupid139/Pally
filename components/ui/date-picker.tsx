// [INPUT]: 依赖 nsgo/base 的 DatePicker，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 DatePicker 组件
// [POS]: components/ui 的日期选择。输入框形态触发（日历图标在左），弹出日历白面。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { DatePicker as BaseDatePicker, type DatePickerValue } from "nsgo/base";
import { Icon } from "./icon";
import { cn } from "./utils";

export interface DatePickerProps {
  value?: DatePickerValue;
  defaultValue?: DatePickerValue;
  range?: boolean;
  placeholder?: string;
  dateFormat?: string;
  disabled?: boolean;
  invalid?: boolean;
  cleanable?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: DatePickerValue) => void;
}

function valueText(value: DatePickerValue | undefined): string {
  if (!value) return "";
  if (Array.isArray(value)) {
    const [a, b] = value;
    if (a && b) return `${a} – ${b}`;
    return a ?? b ?? "";
  }
  return value;
}

export function DatePicker(props: DatePickerProps) {
  const labelOf = () => valueText(props.value) || props.placeholder || "选择日期";
  const hasValue = () => Boolean(valueText(props.value));
  return (
    <BaseDatePicker
      value={props.value}
      defaultValue={props.defaultValue}
      range={props.range}
      dateFormat={props.dateFormat}
      disabled={props.disabled}
      invalid={props.invalid}
      cleanable={props.cleanable}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      class={cn("w-full min-w-44", props.class)}
      rootClass={cn(
        "relative inline-flex min-h-8 w-full items-center gap-2 rounded-lg border border-input bg-background px-[11px] text-left text-sm text-foreground shadow-xs outline-none dark:bg-input/32",
        props.invalid && "border-destructive/36",
        props.disabled && "pointer-events-none opacity-64",
      )}
      popupClass="overflow-hidden rounded-lg border border-border bg-popover p-2 shadow-lg"
      calendarClass="w-fit"
      itemClass="size-9 items-center justify-center rounded-lg text-sm text-foreground"
      trigger={
        <View class="min-w-0 flex-1 flex-row items-center gap-2">
          <Icon name="calendar" size={16} color={token("muted-foreground")} />
          <Text
            class="flex-1 text-sm"
            classList={{
              "text-foreground": hasValue(),
              "text-muted-foreground/72": !hasValue(),
            }}
            style={{ numberOfLines: 1 }}
          >
            {labelOf()}
          </Text>
        </View>
      }
    />
  );
}

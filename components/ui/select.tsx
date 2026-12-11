// [INPUT]: 依赖 nsgo/base 的 Select，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Select 组件与 SelectOption 类型
// [POS]: components/ui 的下拉单选。触发器为输入框形态，弹出层白面描边，选中行带勾。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { Select as BaseSelect, type SelectItem } from "nsgo/base";
import { Icon } from "./icon";
import { cn } from "./utils";

export type { SelectItem };
export type SelectOption = SelectItem;
export type SelectSize = "sm" | "default" | "lg";

export interface SelectProps {
  items: SelectItem[];
  value?: string | null;
  defaultValue?: string;
  placeholder?: string;
  size?: SelectSize;
  disabled?: boolean;
  invalid?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string | null) => void;
}

const TRIGGER_SIZE: Record<SelectSize, string> = {
  default: "min-h-8 px-[11px] text-sm",
  lg: "min-h-9 px-[11px] text-sm",
  sm: "min-h-7 gap-1.5 px-[9px] text-sm",
};

export function Select(props: SelectProps) {
  const size = props.size ?? "default";
  const labelOf = () =>
    props.items.find((i) => i.value === props.value)?.title ?? props.placeholder ?? "请选择";
  const hasValue = () => Boolean(props.value);
  return (
    <BaseSelect
      items={props.items}
      value={props.value ?? null}
      defaultValue={props.defaultValue}
      disabled={props.disabled}
      invalid={props.invalid}
      searchable={props.searchable}
      searchPlaceholder={props.searchPlaceholder}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      class={cn("w-full min-w-36", props.class)}
      rootClass={cn(
        "relative inline-flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-[11px] text-left text-foreground shadow-xs outline-none dark:bg-input/32",
        TRIGGER_SIZE[size],
        props.invalid && "border-destructive/36",
        props.disabled && "pointer-events-none opacity-64",
      )}
      popupClass="min-w-36 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg"
      listClass="p-0"
      itemClass="min-h-7 cursor-default items-center gap-2 rounded-sm px-2 py-1 text-sm text-foreground"
      searchClass="border-b border-border px-2 py-1.5"
      trigger={
        <View class="min-w-0 flex-1 flex-row items-center justify-between gap-2">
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
          <Icon name="chevrons-up-down" size={16} color={token("foreground")} />
        </View>
      }
      renderItem={(entry) => {
        const isSelected = props.value !== undefined && entry.value === props.value;
        return (
          <View class={cn("min-h-7 cursor-default flex-row items-center gap-2 rounded-sm px-2 py-1", entry.disabled && "pointer-events-none opacity-64")}>
            <View class="w-4 items-center justify-center">
              {isSelected ? <Icon name="check-bold" size={14} color={token("foreground")} /> : null}
            </View>
            <Text class="min-w-0 flex-1 text-sm text-foreground">{entry.title ?? entry.value}</Text>
          </View>
        );
      }}
    />
  );
}

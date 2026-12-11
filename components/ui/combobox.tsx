// [INPUT]: 依赖 nsgo/base 的 Combobox，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Combobox 组件
// [POS]: components/ui 的可搜索下拉。输入框形态触发，弹出列表选中行带勾，支持多选。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { Combobox as BaseCombobox, type SelectItem } from "nsgo/base";
import { Icon } from "./icon";
import { cn } from "./utils";

export interface ComboboxProps {
  items: SelectItem[];
  value?: string[];
  defaultValue?: string[];
  query?: string;
  placeholder?: string;
  multiple?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string[]) => void;
  onQueryChange?: (query: string) => void;
  emptyText?: string;
}

export function Combobox(props: ComboboxProps) {
  return (
    <BaseCombobox
      items={props.items}
      value={props.value}
      defaultValue={props.defaultValue}
      query={props.query}
      placeholder={props.placeholder}
      multiple={props.multiple ?? false}
      disabled={props.disabled}
      invalid={props.invalid}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onQueryChange={(e) => props.onQueryChange?.(e.query)}
      class={cn("w-full", props.class)}
      inputClass={cn(
        "min-h-8 w-full rounded-lg border border-input bg-background px-[11px] text-sm text-foreground shadow-xs outline-none dark:bg-input/32",
        props.invalid && "border-destructive/36",
        props.disabled && "opacity-64",
      )}
      popupClass="min-w-36 overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-lg"
      listClass="p-0"
      itemClass="min-h-7 cursor-default items-center gap-2 rounded-sm px-2 py-1 text-sm text-foreground"
      triggerButton={
        <View class="items-center justify-center">
          <Icon name="chevrons-up-down" size={16} color={token("foreground")} />
        </View>
      }
      empty={
        <View class="px-2 py-6 text-center">
          <Text class="text-sm text-muted-foreground">{props.emptyText ?? "无匹配项"}</Text>
        </View>
      }
    />
  );
}

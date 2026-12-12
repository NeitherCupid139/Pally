// [INPUT]: 依赖 nsgo/base 的 Select，依赖 ./icon、./input、./overlay 与 ./utils
// [OUTPUT]: 导出 Select 组件与 SelectOption 类型
// [POS]: components/ui 的下拉单选。触发器为输入框形态（xs/5 投影加顶部内高光，图标 16px 八成透明右收 4px），弹出层宽同触发器外盒、在触发框下方 8px 打开不遮挡，白面描边 lg/5 投影，选中行 accent 底带 16px 勾；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { Select as BaseSelect, type SelectItem } from "nsgo/base";
import { Icon } from "./icon";
import { UNSTYLED_FIELD_CLASS } from "./input";
import { OVERLAY_DROPDOWN } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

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

const TRIGGER_MINH: Record<SelectSize, string> = {
  default: "min-h-8",
  lg: "min-h-9",
  sm: "min-h-7",
};

const TRIGGER_PAD: Record<SelectSize, string> = {
  default: "px-[11px]",
  lg: "px-[11px]",
  sm: "px-[9px]",
};

export function Select(props: SelectProps) {
  const size = props.size ?? "default";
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
      {...OVERLAY_DROPDOWN}
      class={cn("w-full min-w-36", props.class)}
      rootClass={cn(
        `relative inline-flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-background text-left text-foreground shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition ${MOTION.quick.className} dark:bg-input/32 dark:shadow-[0_1px_2px_0_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]`,
        TRIGGER_MINH[size],
        props.invalid && "border-destructive/36",
        props.disabled && "pointer-events-none opacity-64",
      )}
      startingClass="opacity-0 scale-97"
      endingClass="opacity-0 scale-99"
      popupClass={cn("overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]", MOTION.fast.className)}
      listClass="p-1"
      itemClass="min-h-7 cursor-default items-center gap-2 rounded-sm py-1 pl-2 pr-4 text-sm text-foreground selected:bg-accent hover:bg-accent"
      searchClass={cn("border-b border-border px-2 py-1.5 outline-none", UNSTYLED_FIELD_CLASS)}
      trigger={
        <View class={cn("min-w-0 flex-1 flex-row items-center justify-between gap-2", TRIGGER_PAD[size])}>
          <Text
            class="flex-1 text-sm"
            classList={{
              "text-foreground": Boolean(props.value),
              "text-muted-foreground/72": !props.value,
            }}
            style={{ numberOfLines: 1 }}
          >
            {props.items.find((i) => i.value === props.value)?.title ?? props.placeholder ?? "请选择"}
          </Text>
          <Icon name="chevrons-up-down" size={16} color={token("foreground")} style={{ opacity: 0.8, marginRight: -4 }} />
        </View>
      }
      renderItem={(entry) => {
        const isSelected = props.value !== undefined && entry.value === props.value;
        return (
          <View class={cn("min-h-7 cursor-default flex-row items-center gap-2 rounded-sm py-1 pl-2 pr-4", entry.disabled && "pointer-events-none opacity-64")}>
            <View class="w-4 items-center justify-center">
              {isSelected ? <Icon name="check-bold" size={16} color={token("foreground")} /> : null}
            </View>
            <Text class="min-w-0 flex-1 text-sm text-foreground">{entry.title ?? entry.value}</Text>
          </View>
        );
      }}
    />
  );
}

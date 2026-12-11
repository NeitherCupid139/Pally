// [INPUT]: 依赖 nsgo/base 的 Calendar，依赖 ./utils
// [OUTPUT]: 导出 Calendar 组件与 CalendarValue 类型
// [POS]: components/ui 的日历。36px 格，选中日主色底白字，范围态中段 accent 底。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { Calendar as BaseCalendar, type DatePickerValue } from "nsgo/base";
import { cn } from "./utils";

export type CalendarValue = DatePickerValue;

export interface CalendarProps {
  value?: DatePickerValue;
  defaultValue?: DatePickerValue;
  range?: boolean;
  numberOfMonths?: number;
  disabled?: boolean;
  class?: string;
  testID?: string;
  onChange?: (value: DatePickerValue) => void;
}

export function Calendar(props: CalendarProps) {
  return (
    <View class={cn("w-auto", props.class)}>
      <BaseCalendar
        value={props.value}
        defaultValue={props.defaultValue}
        range={props.range}
        numberOfMonths={props.numberOfMonths ?? 1}
        testID={props.testID}
        onChange={(e) => props.onChange?.(e.value)}
        class="w-auto"
        itemClass="size-9 items-center justify-center rounded-lg text-sm text-foreground"
        headerClass="items-center justify-center px-1 py-1"
        monthClass="w-full"
      />
    </View>
  );
}

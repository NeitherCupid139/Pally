// [INPUT]: 依赖 nsgo/base 的 Slider，依赖 ./utils
// [OUTPUT]: 导出 Slider 与 SliderValue 组件
// [POS]: components/ui 的滑杆。4px 输入色轨道、主色已选段、16px 白拇指描边。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Slider as BaseSlider } from "nsgo/base";
import { cn } from "./utils";

export interface SliderProps {
  value?: number | [number, number];
  defaultValue?: number | [number, number];
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  invalid?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: number | [number, number]) => void;
  onChangeEnd?: (value: number | [number, number]) => void;
}

export function Slider(props: SliderProps) {
  return (
    <BaseSlider
      value={props.value}
      defaultValue={props.defaultValue}
      min={props.min ?? 0}
      max={props.max ?? 100}
      step={props.step ?? 1}
      disabled={props.disabled}
      invalid={props.invalid}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onChangeEnd={(e) => props.onChangeEnd?.(e.value)}
      class={cn("w-full min-w-44", props.disabled && "opacity-64", props.class)}
      trackClass="h-1 rounded-full bg-input"
      indicatorClass="h-1 rounded-full bg-primary"
      thumbClass="size-4 rounded-full border border-input bg-white shadow-xs outline-none dark:border-background"
    />
  );
}

export function SliderValue(props: { value: number | [number, number]; format?: (v: number) => string; class?: string }) {
  const textOf = () =>
    Array.isArray(props.value)
      ? props.value.map((v) => (props.format ? props.format(v) : String(v))).join(" – ")
      : props.format
        ? props.format(props.value)
        : String(props.value);
  return (
    <View class={cn("flex flex-row justify-end", props.class)}>
      <Text class="text-sm text-foreground">{textOf()}</Text>
    </View>
  );
}

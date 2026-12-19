// [INPUT]: 依赖 nsgo 的 Text/View 与 nsgo/base 的 Slider，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Slider 与 SliderValue 组件
// [POS]: components/ui 的滑杆。按 nsgo/ui/slider.go 槽位对齐：root/track 占满 24px 命中热区，indicator 为居中 8px 输入色底轨（左右内缩拇指半宽防裁切），range 为 info 蓝已选段，thumb 为实色纯白 26×18 圆角胶囊（仅过渡边框与阴影，不拦截拖动位移）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Slider as BaseSlider } from "nsgo/base";
import { MOTION } from "./motion";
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

const SLIDER_HIT_H = 24;
const SLIDER_TRACK_H = 8;
const SLIDER_THUMB_W = 26;
const SLIDER_THUMB_H = 18;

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
      class={cn("h-6 w-full min-w-44", props.disabled && "opacity-64", props.class)}
      trackClass="h-full w-full cursor-pointer"
      indicatorClass="rounded-full bg-input"
      indicatorStyle={{
        height: SLIDER_TRACK_H,
        marginTop: (SLIDER_HIT_H - SLIDER_TRACK_H) / 2,
        marginLeft: SLIDER_THUMB_W / 2,
        marginRight: SLIDER_THUMB_W / 2,
      }}
      rangeClass="rounded-full bg-info"
      thumbClass="cursor-grab rounded-full border border-black/15 shadow-sm outline-none hover:border-black/28 hover:shadow-md active:cursor-grabbing active:border-black/38 active:shadow-lg"
      thumbStyle={{
        width: SLIDER_THUMB_W,
        height: SLIDER_THUMB_H,
        backgroundColor: "#ffffff",
        transitionProperty: "border-color, box-shadow",
        transitionDuration: MOTION.quick.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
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

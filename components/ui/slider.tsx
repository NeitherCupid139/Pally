// [INPUT]: 依赖 nsgo 的 Text/View/token 与 nsgo/base 的 Slider，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Slider 与 SliderValue 组件
// [POS]: components/ui 的滑杆。按 nsgo/ui/slider.go 槽位对齐：外层绘制全宽底轨（贯穿拇指下方防截断），BaseSlider 的 indicator 作为左右内缩半拇指宽的值域 rail，range 端点严格落在拇指水平中心（单值滑杆向左补齐至轨道起点，区间滑杆保持两端居中），thumb 为无描边实色纯白 26×18 圆角胶囊（hover/拖动支持缩放与阴影过渡，不拦截拖动位移）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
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
  const isRange = Array.isArray(props.value) || Array.isArray(props.defaultValue);
  return (
    <View
      style={{ position: "relative", width: "100%" }}
      class={cn("w-full", props.disabled && "opacity-64", props.class)}
    >
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: (SLIDER_HIT_H - SLIDER_TRACK_H) / 2,
          height: SLIDER_TRACK_H,
          borderRadius: 999,
          backgroundColor: token("input"),
        }}
      />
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
        class="h-6 w-full"
        trackClass="h-full w-full cursor-pointer"
        indicatorClass=""
        indicatorStyle={{
          height: SLIDER_TRACK_H,
          marginTop: (SLIDER_HIT_H - SLIDER_TRACK_H) / 2,
          marginLeft: SLIDER_THUMB_W / 2,
          marginRight: SLIDER_THUMB_W / 2,
        }}
        rangeClass="rounded-full bg-info"
        rangeStyle={isRange ? undefined : { marginLeft: -SLIDER_THUMB_W / 2 }}
        thumbClass="cursor-grab rounded-full shadow-sm outline-none hover:scale-110 hover:shadow-md group-hover/slider-track:scale-110 group-hover/slider-track:shadow-md active:cursor-grabbing active:scale-[1.3] active:shadow-lg group-active/slider-track:scale-[1.3] group-active/slider-track:shadow-lg"
        thumbStyle={{
          width: SLIDER_THUMB_W,
          height: SLIDER_THUMB_H,
          backgroundColor: "#ffffff",
          transitionProperty: "transform, box-shadow",
          transitionDuration: MOTION.quick.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
      />
    </View>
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

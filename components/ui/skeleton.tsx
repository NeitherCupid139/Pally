// [INPUT]: 依赖 nsgo 的 View/Animated/createAnimatedValue/colorScheme/effect/reduceMotion，依赖 ./utils
// [OUTPUT]: 导出 Skeleton 组件
// [POS]: components/ui 的加载占位。muted 底上 120deg 高光带以 2s 线性自左向右横扫循环，phase 指定相位（0..1）使多块错峰成波浪；尺寸由 class 给定。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Animated, colorScheme, createAnimatedValue, effect, reduceMotion, View } from "nsgo";
import { cn } from "./utils";

const SWEEP_MS = 2000;

export function Skeleton(props: { class?: string; style?: Record<string, unknown>; phase?: number }) {
  const phase = Math.min(Math.max(props.phase ?? 0, 0), 0.999);
  const sweep = createAnimatedValue(phase);
  const shift = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: ["-50%", "0%"],
    extrapolate: "clamp",
  });
  effect(() => {
    if (reduceMotion()) return;
    Animated.timing(sweep, { toValue: 1, duration: (1 - phase) * SWEEP_MS, easing: "linear" }).start(({ finished }: { finished: boolean }) => {
      if (!finished) return;
      sweep.set(0);
      Animated.loop(Animated.timing(sweep, { toValue: 1, duration: SWEEP_MS, easing: "linear" })).start();
    });
  });
  const highlight = colorScheme() === "dark" ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.64)";
  return (
    <View class={cn("overflow-hidden rounded-sm bg-muted", props.class)} style={props.style}>
      <View
        class="absolute inset-y-0 left-0 w-[200%]"
        style={{
          backgroundImage: `linear-gradient(120deg, transparent 40%, ${highlight} 50%, transparent 60%)`,
          transform: [{ translateX: shift }],
        }}
      />
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 View/Animated/createAnimatedValue/colorScheme/effect/reduceMotion，依赖 ./utils
// [OUTPUT]: 导出 Skeleton 组件
// [POS]: components/ui 的加载占位。muted 底上 120deg 高光带以 2s 线性循环横扫，尺寸由 class 给定。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Animated, colorScheme, createAnimatedValue, effect, reduceMotion, View } from "nsgo";
import { cn } from "./utils";

export function Skeleton(props: { class?: string; style?: Record<string, unknown> }) {
  const sweep = createAnimatedValue(0);
  const shift = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "-50%"],
    extrapolate: "clamp",
  });
  effect(() => {
    if (reduceMotion()) return;
    Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 2000, easing: "linear" })).start();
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

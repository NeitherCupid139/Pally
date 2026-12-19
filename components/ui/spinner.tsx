// [INPUT]: 依赖 ./icon 的 Icon、./motion 的 MOTION_LOOP 与 nsgo 的 reduceMotion/token
// [OUTPUT]: 导出 Spinner 组件
// [POS]: components/ui 加载态。Button 的 loading 指示器与各处等待态取用，尊重 reduceMotion。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { reduceMotion, token } from "nsgo";
import { Icon } from "./icon";
import { MOTION_LOOP } from "./motion";

export function Spinner(props: { size?: number; color?: string; class?: string }) {
  const size = props.size ?? 16;
  return (
    <Icon
      name="loader-circle"
      size={size}
      color={props.color ?? token("foreground")}
      class={props.class}
      style={reduceMotion() ? undefined : { animationName: "spin", animationDuration: `${MOTION_LOOP.spin}ms`, animationIterationCount: "infinite" }}
    />
  );
}

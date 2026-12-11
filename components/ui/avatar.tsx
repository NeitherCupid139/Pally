// [INPUT]: 依赖 nsgo/base 的 Avatar，依赖 nsgo 的 View/Text/context 与 ./utils
// [OUTPUT]: 导出 Avatar/AvatarGroup/AvatarGroupCount 组件
// [POS]: components/ui 的人像。字重 500，回落首字母（bg-border），字号为尺寸的 0.375 倍；组内自第二枚起按尺寸 30% 负边距重叠。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Text, View, type JSX } from "nsgo";
import { Avatar as BaseAvatar } from "nsgo/base";
import { cn } from "./utils";

const AvatarGroupCtx = context<{ claim: () => number } | null>(null);

export interface AvatarProps {
  src?: string;
  name?: string;
  fallback?: string;
  size?: number;
  class?: string;
  fallbackClass?: string;
  children?: JSX.Element;
}

export function Avatar(props: AvatarProps) {
  const size = props.size ?? 32;
  const group = AvatarGroupCtx();
  const groupIndex = group ? group.claim() : 0;
  const initials =
    props.fallback ??
    (props.name ? props.name.trim().slice(0, 1).toUpperCase() : undefined) ??
    (typeof props.children === "string" ? props.children : undefined);
  const fontSize = Math.round(size * 0.375);
  return (
    <BaseAvatar
      src={props.src}
      name={props.name}
      class={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full align-middle",
        props.class,
      )}
      style={{ width: size, height: size, ...(group && groupIndex > 0 ? { marginLeft: -size * 0.3 } : {}) }}
      fallback={
        initials ? (
          <View class="absolute inset-0 items-center justify-center rounded-full bg-border">
            <Text class={cn("font-medium text-foreground leading-none", props.fallbackClass)} style={{ fontSize }}>{initials}</Text>
          </View>
        ) : undefined
      }
    />
  );
}

export function AvatarGroup(props: { class?: string; children?: JSX.Element }) {
  let claimed = 0;
  return (
    <AvatarGroupCtx.Provider value={{ claim: () => claimed++ }}>
      <View class={cn("flex w-auto flex-row items-center", props.class)}>{props.children}</View>
    </AvatarGroupCtx.Provider>
  );
}

export function AvatarGroupCount(props: { class?: string; children?: JSX.Element; size?: number }) {
  const child = props.children;
  return (
    <Avatar
      size={props.size ?? 32}
      class={props.class}
      fallbackClass="text-muted-foreground"
      fallback={typeof child === "string" || typeof child === "number" ? String(child) : undefined}
    />
  );
}

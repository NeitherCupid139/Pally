// [INPUT]: 依赖 nsgo/base 的 Avatar，依赖 nsgo 的 View/Text 与 ./utils
// [OUTPUT]: 导出 Avatar/AvatarGroup/AvatarGroupCount 组件
// [POS]: components/ui 的人像。图片缺失时回落首字母（name 取首字或 fallback 文本）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { Avatar as BaseAvatar } from "nsgo/base";
import { cn } from "./utils";

export interface AvatarProps {
  src?: string;
  name?: string;
  fallback?: string;
  size?: number;
  class?: string;
  children?: JSX.Element;
}

export function Avatar(props: AvatarProps) {
  const size = props.size ?? 32;
  const initials =
    props.fallback ??
    (props.name ? props.name.trim().slice(0, 1).toUpperCase() : undefined) ??
    (typeof props.children === "string" ? props.children : undefined);
  const fontSize = Math.round(size * 0.375);
  return (
    <BaseAvatar
      src={props.src}
      name={props.name}
      class={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full align-middle font-medium", props.class)}
      style={{ width: size, height: size }}
      fallback={
        initials ? (
          <View class="absolute inset-0 items-center justify-center rounded-full bg-border">
            <Text class="font-medium text-muted-foreground" style={{ fontSize }}>{initials}</Text>
          </View>
        ) : undefined
      }
    />
  );
}

export function AvatarGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex w-fit flex-row items-center", props.class)}>{props.children}</View>;
}

export function AvatarGroupCount(props: { class?: string; children?: JSX.Element; size?: number }) {
  const child = props.children;
  return (
    <Avatar
      size={props.size ?? 32}
      class={props.class}
      fallback={typeof child === "string" || typeof child === "number" ? String(child) : undefined}
    />
  );
}

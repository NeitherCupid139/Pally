// [INPUT]: 依赖 nsgo 的 View/Text/token，依赖 ./icon 与 ./spinner
// [OUTPUT]: 导出 Button 组件与 ButtonVariant/ButtonSize 类型
// [POS]: components/ui 的动作入口。触发型控件的默认形态，loading 时以 Spinner 覆盖内容保持宽度。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { Spinner } from "./spinner";
import { cn } from "./utils";

export type ButtonVariant =
  | "default"
  | "destructive"
  | "destructive-outline"
  | "ghost"
  | "link"
  | "outline"
  | "secondary";
export type ButtonSize =
  | "default"
  | "icon"
  | "icon-lg"
  | "icon-sm"
  | "icon-xl"
  | "icon-xs"
  | "lg"
  | "sm"
  | "xl"
  | "xs";

const SIZE_CLASS: Record<ButtonSize, string> = {
  default: "h-8 px-[11px] text-sm",
  icon: "size-8",
  "icon-lg": "size-9",
  "icon-sm": "size-7",
  "icon-xl": "size-10",
  "icon-xs": "size-6 rounded-md",
  lg: "h-9 px-[13px] text-sm",
  sm: "h-7 gap-1.5 px-[9px] text-sm",
  xl: "h-10 px-[15px] text-base",
  xs: "h-6 gap-1 rounded-md px-[7px] text-xs",
};

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default:
    "border-primary bg-primary text-primary-foreground shadow-primary/24 shadow-xs hover:bg-primary/90 active:bg-primary/90",
  destructive:
    "border-destructive bg-destructive text-white shadow-destructive/24 shadow-xs hover:bg-destructive/90 active:bg-destructive/90",
  "destructive-outline":
    "border-input bg-popover text-destructive-foreground shadow-xs hover:border-destructive/32 hover:bg-destructive/4 active:border-destructive/32 active:bg-destructive/4 dark:bg-input/32",
  ghost: "border-transparent text-foreground hover:bg-accent active:bg-accent",
  link: "border-transparent text-foreground underline-offset-4 hover:underline active:underline",
  outline:
    "border-input bg-popover text-foreground shadow-xs hover:bg-accent/50 active:bg-accent/50 dark:bg-input/32 dark:hover:bg-input/64 dark:active:bg-input/64",
  secondary:
    "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/90 active:bg-secondary/80",
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  default: "text-primary-foreground",
  destructive: "text-white",
  "destructive-outline": "text-destructive-foreground",
  ghost: "text-foreground",
  link: "text-foreground",
  outline: "text-foreground",
  secondary: "text-secondary-foreground",
};

const VARIANT_ICON_TOKEN: Record<ButtonVariant, string> = {
  default: "primary-foreground",
  destructive: "",
  "destructive-outline": "destructive-foreground",
  ghost: "foreground",
  link: "foreground",
  outline: "foreground",
  secondary: "secondary-foreground",
};

export interface ButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
  iconSize?: number;
  onPress?: () => void;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  children?: JSX.Element;
}

export function Button(props: ButtonProps) {
  const variantOf = () => props.variant ?? "default";
  const sizeOf = () => props.size ?? "default";
  const disabledOf = () => Boolean(props.loading || props.disabled);
  const iconColorOf = () =>
    VARIANT_ICON_TOKEN[variantOf()] ? token(VARIANT_ICON_TOKEN[variantOf()] as never) : "#ffffff";
  const child = props.children;
  const label =
    typeof child === "string" || typeof child === "number" ? (
      <Text class="font-medium" classList={{ [VARIANT_TEXT[variantOf()]]: true }}>{String(child)}</Text>
    ) : (
      child
    );
  return (
    <View
      role="button"
      disabled={disabledOf()}
      onPress={() => {
        if (!disabledOf()) props.onPress?.();
      }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      class={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64",
        props.class,
      )}
      classList={{
        [SIZE_CLASS[sizeOf()]]: true,
        [VARIANT_CLASS[variantOf()]]: true,
        "select-none": Boolean(props.loading),
      }}
    >
      <View class="flex-row items-center justify-center gap-2" classList={{ "opacity-0": Boolean(props.loading) }}>
        {props.icon ? <Icon name={props.icon} size={props.iconSize ?? 16} color={iconColorOf()} /> : null}
        {label}
      </View>
      {props.loading ? (
        <View class="absolute inset-0 items-center justify-center">
          <Spinner size={16} color={iconColorOf()} />
        </View>
      ) : null}
    </View>
  );
}

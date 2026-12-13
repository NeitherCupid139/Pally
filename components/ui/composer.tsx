// [INPUT]: 依赖 nsgo/base 的 Input，依赖 nsgo 的 View/Text 与 context/signal/effect/colorScheme，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Composer/ComposerInput/ComposerActions/ComposerActionGroup/ComposerSubmit/ComposerPopup/ComposerList/ComposerItem/ComposerStatus/ComposerToken 与 useComposer
// [POS]: components/ui 的富文本输入框。adaptive 形态按内容换行在胶囊单行与圆角多行间切换，聚焦只保留 foreground 光标；左侧附件动作两种形态常驻，右侧发送为图标本体可点，触发词建议浮层贴框上方。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, context, effect, Scroll, signal, Text, token, View, type JSX } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Icon } from "./icon";
import { cn } from "./utils";

export type ComposerLayout = "stacked" | "adaptive";
export type ComposerTokenVariant = "default" | "chip";

export interface ComposerQuery {
  trigger: string;
  query: string;
}

interface ComposerState {
  textOf: () => string;
  setText: (text: string) => void;
  disabledOf: () => boolean;
  invalidOf: () => boolean;
  readOnlyOf: () => boolean;
  layoutOf: () => ComposerLayout;
  multilineOf: () => boolean;
  setWrapped: (wrapped: boolean) => void;
  submit: () => void;
  queryOf: () => ComposerQuery | null;
  insertTriggerValue: (label: string) => void;
  setLeftSlot: (el: JSX.Element | null) => void;
}

const ComposerCtx = context<ComposerState | null>(null);

/** 当前 Composer 会话：文本、触发词查询与提交。 */
export function useComposer(): ComposerState {
  const ctx = ComposerCtx();
  if (!ctx) throw new Error("useComposer 必须在 Composer 内使用");
  return ctx;
}

function frameShadow(dark: boolean): string {
  return dark
    ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
    : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
}

export interface ComposerProps {
  value?: string;
  defaultValue?: string;
  layout?: ComposerLayout;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  allowEmpty?: boolean;
  submitDisabled?: boolean;
  class?: string;
  testID?: string;
  onValueChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
  children?: JSX.Element;
}

export function Composer(props: ComposerProps) {
  const internal = signal(props.defaultValue ?? "");
  const textOf = () => props.value ?? internal();
  const setText = (text: string) => {
    internal.set(text);
    props.onValueChange?.(text);
  };
  const wrapped = signal(false);
  const multilineOf = () => textOf().includes("\n") || wrapped();
  const layoutOf = () => props.layout ?? "stacked";
  const adaptiveSingleOf = () => layoutOf() === "adaptive" && !multilineOf();
  const queryOf = (): ComposerQuery | null => {
    const match = /(?:^|\s)([@#])([\w-]*)$/.exec(textOf());
    return match ? { trigger: match[1], query: match[2] } : null;
  };
  const submit = () => {
    if (props.disabled || props.readOnly || props.submitDisabled) return;
    const text = textOf();
    if (!props.allowEmpty && text.trim() === "") return;
    props.onSubmit?.(text);
  };
  const insertTriggerValue = (label: string) => {
    const query = queryOf();
    if (!query) return;
    const text = textOf();
    const cut = query.query.length;
    setText(text.slice(0, text.length - cut) + label + " ");
  };
  const leftSlot = signal<JSX.Element | null>(null);
  return (
    <ComposerCtx.Provider
      value={{
        textOf,
        setText,
        disabledOf: () => Boolean(props.disabled),
        invalidOf: () => Boolean(props.invalid),
        readOnlyOf: () => Boolean(props.readOnly),
        layoutOf,
        multilineOf,
        setWrapped: (v) => wrapped.set(v),
        submit,
        queryOf,
        insertTriggerValue,
        setLeftSlot: (el) => leftSlot.set(el),
      }}
    >
      <View
        testID={props.testID}
        class={cn(
          "relative flex min-w-0 border border-input bg-background pb-[7px] text-foreground dark:bg-input/32",
          props.invalid && "border-destructive/36",
          props.disabled && "opacity-64",
          props.class,
        )}
        classList={{
          "rounded-full": adaptiveSingleOf(),
          "rounded-[18px]": !adaptiveSingleOf(),
          "flex-row items-center pl-[7px] pr-[7px] pt-[7px]": adaptiveSingleOf(),
          "flex-col": !adaptiveSingleOf(),
        }}
        style={{
          boxShadow: props.disabled || props.invalid ? "none" : frameShadow(colorScheme() === "dark"),
        }}
      >
        <View classList={{ hidden: !adaptiveSingleOf() }}>{leftSlot()}</View>
        {props.children}
      </View>
    </ComposerCtx.Provider>
  );
}

export function ComposerInput(props: {
  placeholder?: string;
  minRows?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const ctx = useComposer();
  return (
    <View class="min-w-0 flex-1">
      <BaseInput
        multiline
        value={ctx.textOf()}
        placeholder={props.placeholder}
        disabled={ctx.disabledOf()}
        readonly={ctx.readOnlyOf()}
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => ctx.setText(e.value)}
        onSubmit={() => ctx.submit()}
        onLayout={(e) => {
          if (ctx.layoutOf() !== "adaptive") return;
          ctx.setWrapped(e.bounds.size.height > 30);
        }}
        class={cn(
          "w-full min-w-0 bg-transparent px-[11px] py-1 text-sm text-foreground outline-none placeholder:text-muted-foreground/72",
          props.class,
        )}
        style={{
          minHeight: (ctx.layoutOf() === "adaptive" ? 1 : (props.minRows ?? 2)) * 20 + 8,
          caretColor: token("foreground"),
        }}
      />
    </View>
  );
}

export function ComposerActions(props: { class?: string; children?: JSX.Element }) {
  return (
    <View
      class={cn(
        "mx-[7px] flex shrink-0 flex-row items-center justify-between gap-2",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function ComposerActionGroup(props: {
  align?: "start" | "end";
  class?: string;
  children?: JSX.Element;
}) {
  const ctx = ComposerCtx();
  const align = props.align ?? "start";
  const groupClass = cn(
    "flex min-w-0 flex-row flex-wrap items-center gap-1",
    align === "end" && "ml-auto justify-end",
    props.class,
  );
  if (!ctx || align !== "start") {
    return <View class={groupClass}>{props.children}</View>;
  }
  const slotNode = <View class={groupClass}>{props.children}</View>;
  effect(() => {
    const single = ctx.layoutOf() === "adaptive" && !ctx.multilineOf();
    ctx.setLeftSlot(single ? slotNode : null);
  });
  return (
    <View
      class={groupClass}
      classList={{ hidden: ctx.layoutOf() === "adaptive" && !ctx.multilineOf() }}
    >
      {props.children}
    </View>
  );
}

export function ComposerSubmit(props: {
  disabled?: boolean;
  icon?: string;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  children?: JSX.Element;
}) {
  const ctx = ComposerCtx();
  const disabledOf = () =>
    Boolean(props.disabled || ctx?.disabledOf() || (ctx ? ctx.textOf().trim() === "" : false));
  return (
    <View
      role="button"
      disabled={disabledOf()}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? "发送"}
      class={cn(
        "size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-72",
        disabledOf() && "pointer-events-none opacity-40",
        props.class,
      )}
      onPress={() => {
        props.onPress?.();
        ctx?.submit();
      }}
    >
      {props.children ?? <Icon name={props.icon ?? "arrow-up"} size={28} color={token("foreground")} />}
    </View>
  );
}

export function ComposerPopup(props: { class?: string; children?: JSX.Element }) {
  const ctx = useComposer();
  return (
    <>
      {ctx.queryOf() ? (
        <View
          class={cn(
            "absolute inset-x-0 bottom-full z-50 mb-1 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]",
            props.class,
          )}
        >
          {props.children}
        </View>
      ) : null}
    </>
  );
}

export function ComposerList(props: { class?: string; children?: JSX.Element }) {
  return (
    <Scroll class="max-h-64" contentClass={cn("p-1", props.class)}>
      <View class="flex flex-col">{props.children}</View>
    </Scroll>
  );
}

export function ComposerItem(props: {
  value?: string;
  label?: string;
  icon?: string;
  disabled?: boolean;
  highlighted?: boolean;
  class?: string;
  onPress?: () => void;
  children?: JSX.Element;
}) {
  const ctx = ComposerCtx();
  const child = props.children;
  const label =
    props.label ?? (typeof child === "string" || typeof child === "number" ? String(child) : undefined);
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityState={{ selected: props.highlighted, disabled: props.disabled }}
      onPress={() => {
        if (props.disabled) return;
        if (props.onPress) {
          props.onPress();
        } else if (ctx && props.value) {
          ctx.insertTriggerValue(props.value);
        } else if (ctx && label) {
          ctx.insertTriggerValue(label);
        }
      }}
      class={cn(
        "flex min-h-7 w-full cursor-default flex-row items-center gap-2 rounded-sm px-2 py-1 text-sm text-foreground",
        props.highlighted && "bg-accent text-accent-foreground",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
    >
      {props.icon ? (
        <Icon name={props.icon} size={16} color={token(props.highlighted ? "accent-foreground" : "foreground")} style={{ opacity: 0.8 }} />
      ) : null}
      {label !== undefined ? (
        <Text
          class="min-w-0 flex-1 text-sm text-foreground"
          classList={{ "text-accent-foreground": Boolean(props.highlighted) }}
          style={{ numberOfLines: 1 }}
        >
          {label}
        </Text>
      ) : (
        child
      )}
    </View>
  );
}

export function ComposerStatus(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View class={cn("px-3 py-2", props.class)}>
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-xs font-medium text-muted-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function ComposerToken(props: {
  variant?: ComposerTokenVariant;
  trigger?: string;
  label?: string;
  icon?: string;
  class?: string;
  children?: JSX.Element;
}) {
  const variant = props.variant ?? "default";
  const child = props.children;
  const label =
    props.label ?? (typeof child === "string" || typeof child === "number" ? String(child) : undefined);
  if (variant === "chip") {
    return (
      <View class={cn("inline-flex flex-row items-center gap-1 rounded-md bg-accent px-1.5 py-px", props.class)}>
        {props.icon ? <Icon name={props.icon} size={14} color={token("accent-foreground")} style={{ opacity: 0.8 }} /> : null}
        <Text class="text-sm text-accent-foreground">{label}</Text>
      </View>
    );
  }
  return (
    <Text class={cn("text-sm font-medium text-primary", props.class)}>
      {(props.trigger ?? "@") + (label ?? "")}
    </Text>
  );
}

// [INPUT]: 依赖 nsgo/base 的 Command/Dialog，依赖 nsgo 的 View/Text 与 signal/effect/keymap/token，依赖 ./button、./icon、./input、./kbd、./utils 与 ./entrance
// [OUTPUT]: 导出 Command/CommandPalette/CommandDialog/CommandDialogTrigger 与 CommandEntryItem 类型
// [POS]: components/ui 的命令面板。顶部搜索行（lg 输入），中部分组列表（行纵距 6px），底部快捷键提示；Palette 为受控弹层，Dialog 再包一个搜索触发器，均居中弹出（最大高 420px，lg/5 投影），平台淡入淡出配弹窗体 0.96→1 缩放入场（250ms smoothOut，关闭 150ms 回落）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, keymap, signal, Text, token, View, type JSX } from "nsgo";
import { Command as BaseCommand, Dialog as BaseDialog } from "nsgo/base";
import { Button } from "./button";
import { Icon } from "./icon";
import { UNSTYLED_FIELD_CLASS } from "./input";
import { Kbd } from "./kbd";
import { cn } from "./utils";
import { popupScale } from "./entrance";

export interface CommandEntryItem {
  id: string;
  label: string;
  description?: string;
  shortcut?: string;
  icon?: string;
  group?: string;
  disabled?: boolean;
  checked?: boolean;
  keywords?: string[];
}

export interface CommandProps {
  items: CommandEntryItem[];
  placeholder?: string;
  loading?: boolean;
  class?: string;
  testID?: string;
  onSelect?: (id: string) => void;
  onQueryChange?: (query: string) => void;
  footer?: JSX.Element;
}

export function Command(props: CommandProps) {
  return (
    <View class={cn("flex flex-col", props.class)}>
      <BaseCommand
        items={props.items}
        placeholder={props.placeholder ?? "输入命令或搜索…"}
        loading={props.loading}
        testID={props.testID}
        separator
        onSelect={(e) => props.onSelect?.(e.id)}
        onQueryChange={(e) => props.onQueryChange?.(e.query)}
        searchBarClass="flex flex-row items-center gap-2 border-b border-border px-2.5 py-1.5"
        searchClass={cn("min-w-0 flex-1 outline-none", UNSTYLED_FIELD_CLASS)}
        searchPrefix={<Icon name="search" size={16} color={token("muted-foreground")} />}
        listClass="max-h-[320px] p-2"
        itemClass="flex min-h-7 cursor-default flex-row items-center gap-2 rounded-sm py-1.5 pl-2 pr-4 text-sm text-foreground"
        groupClass="flex flex-col gap-0.5"
        separatorClass="mx-2 my-2 h-px bg-border"
        empty={
          <View class="items-center justify-center px-2 py-6">
            <Text class="text-sm text-muted-foreground">无结果</Text>
          </View>
        }
        renderItem={(entry) => {
          const item = props.items.find((i) => i.id === entry.id);
          return (
            <View class="flex flex-row items-center gap-2">
              {item?.icon ? <Icon name={item.icon} size={16} color={token("foreground")} style={{ opacity: 0.8, marginHorizontal: -2 }} /> : null}
              <View class="min-w-0 flex-1 flex-col">
                <Text class="text-sm text-foreground" style={{ numberOfLines: 1 }}>{entry.label}</Text>
                {entry.description ? (
                  <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{entry.description}</Text>
                ) : null}
              </View>
              {entry.shortcut ? (
                <Text class="ml-auto font-sans text-xs tracking-widest text-muted-foreground/72">{entry.shortcut}</Text>
              ) : null}
              {entry.checked ? <Icon name="check-bold" size={16} color={token("foreground")} /> : null}
            </View>
          );
        }}
        renderGroup={(group) =>
          group.heading ? (
            <View class="px-2 py-1.5">
              <Text class="text-xs font-medium text-muted-foreground">{group.heading}</Text>
            </View>
          ) : null
        }
      />
      {props.footer ?? (
        <View class="flex flex-row items-center justify-between gap-2 rounded-b-[15px] border-t border-border px-5 py-3">
          <View class="flex flex-row items-center gap-4">
            <View class="flex flex-row items-center gap-1.5">
              <Kbd>↵</Kbd>
              <Text class="text-xs text-muted-foreground">选择</Text>
            </View>
            <View class="flex flex-row items-center gap-1.5">
              <Kbd>↑↓</Kbd>
              <Text class="text-xs text-muted-foreground">移动</Text>
            </View>
            <View class="flex flex-row items-center gap-1.5">
              <Kbd>esc</Kbd>
              <Text class="text-xs text-muted-foreground">关闭</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

export function CommandDialogTrigger(props: { placeholder?: string; class?: string; onPress?: () => void }) {
  return (
    <Button variant="outline" class={cn("min-w-44 justify-start gap-2 font-normal text-muted-foreground", props.class)} onPress={props.onPress}>
      <View class="flex flex-1 flex-row items-center gap-2">
        <Icon name="search" size={16} color={token("muted-foreground")} />
        <Text class="flex-1 text-left text-sm text-muted-foreground/72">{props.placeholder ?? "搜索…"}</Text>
      </View>
      <Kbd>⌘K</Kbd>
    </Button>
  );
}

export interface CommandPaletteProps extends CommandProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shortcut?: boolean;
}

export function CommandPalette(props: CommandPaletteProps) {
  const { onOpenChange, shortcut, ...commandProps } = props;
  const scaleStyle = popupScale(() => props.open);
  if (shortcut ?? true) {
    effect(() => {
      const off = keymap.bind("mod+k", () => onOpenChange(!props.open));
      return off;
    });
  }
  return (
    <BaseDialog
      {...{ get open() { return props.open; } }}
      style={scaleStyle}
      onOpenChange={(e) => onOpenChange(e.open)}
      animation="fade"
      class="relative m-auto flex max-h-[420px] min-h-0 w-full min-w-0 max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(255,255,255,0.06)_inset]"
      backdropClass="bg-black/32 backdrop-blur-sm"
      accessibilityLabel="命令面板"
    >
      <Command {...commandProps} onSelect={(id) => { props.onSelect?.(id); onOpenChange(false); }} />
    </BaseDialog>
  );
}

export function CommandDialog(props: CommandProps & {
  triggerPlaceholder?: string;
  shortcut?: boolean;
}) {
  const open = signal(false);
  const { triggerPlaceholder, ...paletteProps } = props;
  return (
    <View>
      <CommandDialogTrigger placeholder={triggerPlaceholder} onPress={() => open.set(true)} />
      <CommandPalette {...paletteProps} open={open()} onOpenChange={(o) => open.set(o)} />
    </View>
  );
}

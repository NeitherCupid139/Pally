// [INPUT]: 依赖 nsgo 运行时（signal/colorScheme/setColorScheme/Scroll/Clipboard），依赖 ../components/ui 的 Sidebar 等组件、../chat/ChatApp 与 ./catalog、./pages
// [OUTPUT]: 导出 GalleryApp 画廊调试页（Sidebar 按段切换导航 + 全局命令面板 + 组件/页面/图标三段，组件详情为左舞台右文档分栏）
// [POS]: 应用根。左侧 Sidebar 随段切换成员：组件段列首页与分类组件，页面段列首页与页面项，图标段列首页与全部图标名（点击以名过滤图标墙）；列表单元格经 Each 按行键与选中态重建，复用不串名；搜索入口及 ⌘K 打开全局命令面板，按名称检索并跳转；收起钮在侧栏头部右侧，侧栏收起后顶栏左侧显展开钮；右侧直接呈现当前段选中项。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, computed, List, Scroll, setColorScheme, signal, Text, token, View, type JSX } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { ChatApp } from "../chat/ChatApp";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { ICON_ACCENTS, ICON_NAMES, Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { Popover } from "../components/ui/popover";
import { Slider } from "../components/ui/slider";
import {
  Sidebar,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenuButton,
  SidebarProvider,
} from "../components/ui/sidebar";
import { Tabs, TabsList, TabsTab } from "../components/ui/tabs";
import { toastManager, ToastProvider } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { CATALOG, type CatalogEntry, type CategoryId } from "./catalog";
import { DashboardPage, SettingsPage } from "./pages";

type Section = "components" | "pages" | "icons";
type PageId = "chat" | "settings" | "dashboard";

interface SideRow {
  key: string;
  kind: "home" | "header" | "component" | "page" | "icon";
  label: string;
  id: string;
  icon?: string;
}

const CAT_LABEL: Record<CategoryId, string> = {
  basic: "基础组件",
  form: "表单组件",
  nav: "导航与展示",
  overlay: "浮层组件",
  chat: "Chat",
};

const CAT_ORDER: CategoryId[] = ["basic", "form", "nav", "overlay", "chat"];

const CAT_ICON: Record<CategoryId, string> = {
  basic: "shapes",
  form: "app-window",
  nav: "compass",
  overlay: "layers",
  chat: "message-circle",
};

const PAGES: { id: PageId; name: string; zh: string; icon: string; blurb: string }[] = [
  { id: "chat", name: "Chat", zh: "聊天页面", icon: "message-circle", blurb: "完整会话：分组消息、回复、表情与 @提及输入。" },
  { id: "settings", name: "Settings", zh: "设置页面", icon: "settings", blurb: "表单拼装页：字段、开关、单选与保存动作。" },
  { id: "dashboard", name: "Dashboard", zh: "工作台页面", icon: "activity", blurb: "数据页：统计卡、趋势柱图、进度条与订单表。" },
];

export function GalleryApp() {
  const section = signal<Section>("components");
  const detailId = signal<string | null>(null);
  const pageId = signal<PageId>("chat");
  const query = signal("");
  const searching = signal(false);
  const sidebarOpen = signal(true);
  const paletteOpen = signal(false);


  const openComponent = (id: string) => {
    searching.set(false);
    query.set("");
    if (id === "chat") {
      section.set("pages");
      pageId.set("chat");
      return;
    }
    section.set("components");
    detailId.set(id);
  };
  const goHome = () => {
    section.set("components");
    searching.set(false);
    query.set("");
    detailId.set(null);
  };
  const openPage = (id: PageId) => {
    section.set("pages");
    searching.set(false);
    query.set("");
    pageId.set(id);
  };
  const onPaletteSelect = (id: string) => {
    if (id === "home") goHome();
    else if (id.startsWith("page:")) openPage(id.slice(5) as PageId);
    else openComponent(id);
  };

  const detailOf = (): CatalogEntry | null =>
    detailId() ? (CATALOG.find((en) => en.id === detailId()) ?? null) : null;

  const stepDetail = (dir: 1 | -1) => {
    const cur = detailOf();
    if (!cur) return;
    const idx = CATALOG.findIndex((en) => en.id === cur.id);
    const next = CATALOG[(idx + dir + CATALOG.length) % CATALOG.length];
    if (next.id === "chat") openPage("chat");
    else detailId.set(next.id);
  };

  const visibleEntries = computed((): CatalogEntry[] => {
    const q = query().trim().toLowerCase();
    return CATALOG.filter((en) => {
      if (searching() && q && !`${en.name} ${en.zh}`.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const paletteItems = computed((): CommandEntryItem[] => [
    { id: "home", label: "首页", description: "回到组件总览", icon: "house", group: "导航" },
    ...PAGES.map((p) => ({ id: `page:${p.id}`, label: `${p.name} · ${p.zh}`, description: p.blurb, icon: p.icon, group: "页面" })),
    ...CATALOG.map((en) => ({
      id: en.id,
      label: `${en.name} · ${en.zh}`,
      description: en.blurb,
      icon: CAT_ICON[en.cat],
      group: CAT_LABEL[en.cat],
    })),
  ]);

  const sideRows = computed((): SideRow[] => {
    if (section() === "pages") {
      return [
        { key: "home", kind: "home", label: "首页", id: "home", icon: "house" },
        { key: "h-pages", kind: "header", label: "页面", id: "pages" },
        ...PAGES.map(
          (p): SideRow => ({ key: `page-${p.id}`, kind: "page", label: `${p.name} · ${p.zh}`, id: p.id, icon: p.icon }),
        ),
      ];
    }
    if (section() === "icons") {
      return [
        { key: "home", kind: "home", label: "首页", id: "home", icon: "house" },
        ...ICON_NAMES.map(
          (n): SideRow => ({ key: `icon-${n}`, kind: "icon", label: n, id: n }),
        ),
      ];
    }
    return [
      { key: "home", kind: "home", label: "首页", id: "home", icon: "house" },
      ...CAT_ORDER.filter((cat) => cat !== "chat").flatMap((cat) => [
        { key: `h-${cat}`, kind: "header" as const, label: CAT_LABEL[cat], id: cat },
        ...CATALOG.filter((en) => en.cat === cat).map(
          (en): SideRow => ({ key: en.id, kind: "component", label: en.name, id: en.id }),
        ),
      ]),
    ];
  });

  const activeOf = (r: SideRow): boolean => {
    if (r.kind === "home") return section() === "components" && detailId() === null;
    if (r.kind === "component") return section() === "components" && detailId() === r.id;
    if (r.kind === "page") return section() === "pages" && pageId() === r.id;
    if (r.kind === "icon") return section() === "icons" && searching() && query() === r.id;
    return false;
  };
  const pressRow = (r: SideRow) => {
    if (r.kind === "home") goHome();
    else if (r.kind === "component") openComponent(r.id);
    else if (r.kind === "page") openPage(r.id as PageId);
    else if (r.kind === "icon") {
      searching.set(true);
      query.set(r.id);
    }
  };

  return (
    <ToastProvider>
      <SidebarProvider open={sidebarOpen()} onOpenChange={(o) => sidebarOpen.set(o)}>
        <Sidebar collapsible="offcanvas">
          <SidebarHeader>
            <View
              class="flex flex-row items-center gap-2 py-1.5 pr-2"
              style={{ paddingLeft: sidebarOpen() ? 8 + titleBar().left : 6 }}
            >
              {sidebarOpen() ? (
                searching() ? (
                  <View class="min-w-0 flex-1 pr-1">
                    <Input placeholder={section() === "icons" ? "搜索图标…" : "搜索组件…"} value={query()} onChange={(t) => query.set(t)} />
                  </View>
                ) : (
                  <Text class="min-w-0 flex-1 text-[15px] font-semibold text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                    画廊
                  </Text>
                )
              ) : null}
              {sidebarOpen() ? (
                <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索" onPress={() => paletteOpen.set(true)}>
                  <Icon name="search" size={16} color={token("foreground")} />
                </Button>
              ) : null}
              {sidebarOpen() ? (
                <Button size="icon-sm" variant="ghost" accessibilityLabel="收起侧栏" onPress={() => sidebarOpen.set(false)}>
                  <Icon name="panel-left" size={16} color={token("foreground")} />
                </Button>
              ) : null}
            </View>
          </SidebarHeader>
          <List
            each={sideRows()}
            keyExtractor={(r) => r.key}
            estimatedItemSize={32}
            class="min-h-0 flex-1"
            contentStyle={{ padding: 8, gap: 4 }}
          >
            {(row) => (
              <Each of={[{ r: row(), active: activeOf(row()) }]} key={(it) => `${it.r.key}:${it.active ? 1 : 0}`}>
                {(it) => (
                  <SideRowView
                    row={it().r}
                    isActive={() => it().active}
                    onPressRow={() => pressRow(row())}
                  />
                )}
              </Each>
            )}
          </List>
        </Sidebar>
        <SidebarInset>
          <TopBar
            section={section()}
            onSection={(s) => { section.set(s); searching.set(s === "icons"); query.set(""); }}
            sidebarOpen={sidebarOpen()}
            onToggleSidebar={() => sidebarOpen.set(!sidebarOpen())}
          />
          {section() === "pages" ? (
            <PageStage pageId={pageId()} />
          ) : section() === "icons" ? (
            <IconsSection query={query()} searching={searching()} />
          ) : detailOf() ? (
            <Detail
              entry={detailOf() as CatalogEntry}
              onPrev={() => stepDetail(-1)}
              onNext={() => stepDetail(1)}
            />
          ) : (
            <View class="flex min-h-0 flex-1 flex-col">
              <View class="flex flex-row items-center px-5 pt-4">
                <Text class="text-sm text-muted-foreground">
                  {query() ? `搜索“${query()}”` : "全部组件"} · {visibleEntries().length} 个
                </Text>
              </View>
              <List
                each={visibleEntries()}
                keyExtractor={(en) => en.id}
                numColumns={4}
                estimatedItemSize={248}
                class="min-h-0 flex-1"
                contentStyle={{ padding: 20, gap: 20, columnGap: 20 }}
                empty={() => (
                  <View class="w-full py-16">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>没有匹配的组件</EmptyTitle>
                        <EmptyDescription>换个分类，或清空搜索试试。</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </View>
                )}
              >
                {(en) => (
                  <Each of={[en()]} key={(e) => e.id}>
                    {(e) => <GalleryCard entry={e()} onOpen={() => openComponent(en().id)} />}
                  </Each>
                )}
              </List>
            </View>
          )}
        </SidebarInset>
      </SidebarProvider>
      <CommandPalette
        open={paletteOpen()}
        onOpenChange={(o) => paletteOpen.set(o)}
        items={paletteItems()}
        placeholder="搜索组件、页面或命令…"
        onSelect={onPaletteSelect}
      />
    </ToastProvider>
  );
}

function SideRowView(props: { row: SideRow; isActive: () => boolean; onPressRow: () => void }) {
  return props.row.kind === "header" ? (
    <SidebarGroupLabel>{props.row.label}</SidebarGroupLabel>
  ) : (
    <SidebarMenuButton
      icon={props.row.icon}
      label={props.row.label}
      isActive={props.isActive()}
      onPress={() => props.onPressRow()}
    />
  );
}

function TopBar(props: {
  section: Section;
  onSection: (s: Section) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}) {
  const dark = () => colorScheme() === "dark";
  return (
    <View
      class="flex h-14 shrink-0 flex-row items-center gap-3 border-b border-border"
      style={{ paddingRight: 16 + titleBar().right, paddingLeft: props.sidebarOpen ? 16 : titleBar().left + 8 }}
      desktop={{ windowDrag: true }}
    >
      {props.sidebarOpen ? null : (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={props.onToggleSidebar}>
          <Icon name="panel-left" size={16} color={token("foreground")} />
        </Button>
      )}
      <Tabs value={props.section} onChange={(v) => props.onSection(v as Section)}>
        <TabsList variant="text">
          <TabsTab value="components">组件</TabsTab>
          <TabsTab value="pages">页面</TabsTab>
          <TabsTab value="icons">图标</TabsTab>
        </TabsList>
      </Tabs>
      <View class="min-w-2 flex-1" />
      <Button
        size="icon-sm"
        variant="ghost"
        accessibilityLabel="切换深色模式"
        onPress={() => setColorScheme(dark() ? "light" : "dark")}
      >
        <Icon name={dark() ? "sun" : "moon"} size={16} color={token("foreground")} />
      </Button>
    </View>
  );
}

function PageStage(props: { pageId: PageId }) {
  return (
    <View class="min-h-0 flex-1 p-4">
      <View class="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-popover shadow-xs">
        {props.pageId === "chat" ? (
          <ChatApp />
        ) : props.pageId === "settings" ? (
          <SettingsPage />
        ) : (
          <DashboardPage />
        )}
      </View>
    </View>
  );
}

const ACCENTS = ICON_ACCENTS;

function IconsSection(props: { query: string; searching: boolean }) {
  const accent = signal("");
  const visibleIcons = computed((): string[] => {
    if (!props.searching) return ICON_NAMES;
    const q = props.query.trim().toLowerCase();
    if (!q) return ICON_NAMES;
    return ICON_NAMES.filter((n) => n.toLowerCase().includes(q));
  });
  const copy = (name: string) => {
    Clipboard.writeText(name)
      .then(() => toastManager.success("已复制图标名", name))
      .catch(() => toastManager.error("复制失败", name));
  };
  return (
    <View class="flex min-h-0 flex-1 flex-col gap-4 p-5">
      <View class="flex flex-row items-baseline gap-3">
        <Text class="text-lg font-semibold text-foreground">图标库</Text>
        <Text class="text-sm text-muted-foreground">共 {ICON_NAMES.length} 枚 · 点击复制名称</Text>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Text class="text-xs font-medium text-muted-foreground">强调色</Text>
        {ACCENTS.map((a) => (
          <View
            role="button"
            accessibilityLabel={`强调色 ${a.label}`}
            accessibilityState={{ selected: accent() === a.hex }}
            onPress={() => accent.set(accent() === a.hex ? "" : a.hex)}
            class={cn(
              "size-7 cursor-pointer items-center justify-center rounded-full border",
              accent() === a.hex ? "border-foreground" : "border-border hover:border-foreground/40",
            )}
          >
            <View class="size-4 rounded-full" style={{ backgroundColor: a.hex }} />
          </View>
        ))}
        <Text class="text-xs text-muted-foreground">{ACCENTS.find((a) => a.hex === accent())?.label ?? "按名多彩"}</Text>
      </View>
      <List
        each={visibleIcons()}
        keyExtractor={(n) => n}
        numColumns={8}
        estimatedItemSize={136}
        class="min-h-0 flex-1"
        contentStyle={{ gap: 8, columnGap: 8 }}
        empty={() => (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>没有匹配的图标</EmptyTitle>
              <EmptyDescription>换个关键词试试。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      >
        {(n) => (
          <Each of={[{ name: n(), accent: accent() }]} key={(it) => `${it.name}:${it.accent}`}>
            {(it) => (
              <View
                role="button"
                accessibilityLabel={`复制 ${it().name}`}
                testID={`icon-${it().name}`}
                onPress={() => copy(n())}
                class="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[28px] border border-border bg-background px-1 hover:bg-accent"
              >
                <Icon name={it().name} size={48} accent={it().accent || undefined} />
                <Text class="w-full text-center text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                  {it().name}
                </Text>
              </View>
            )}
          </Each>
        )}
      </List>
    </View>
  );
}

function GalleryCard(props: { entry: CatalogEntry; onOpen: () => void }) {
  const previewOf = () => {
    const en = props.entry;
    if (en.id === "chat") {
      return (
        <View class="flex-col items-center gap-2">
          <View class="flex flex-col gap-1.5">
            <View class="max-w-[180px] self-start rounded-2xl rounded-bl-md bg-foreground/4 px-3 py-2">
              <Text class="text-xs text-foreground">新版走查清单发你了</Text>
            </View>
            <View class="max-w-[180px] self-end rounded-2xl rounded-br-md bg-foreground/12 px-3 py-2">
              <Text class="text-xs text-foreground">收到，下午对齐</Text>
            </View>
          </View>
          <Text class="text-xs text-muted-foreground">完整会话演示</Text>
        </View>
      );
    }
    const Demo = en.Demo;
    return <Demo />;
  };
  return (
    <View class="min-w-0">
      <View
        role="button"
        accessibilityLabel={`打开 ${props.entry.name}`}
        onPress={props.onOpen}
        class="relative h-[190px] cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-border bg-background p-4 hover:bg-muted/40"
      >
        {previewOf()}
      </View>
      <View class="mt-2.5 flex flex-col gap-1 px-0.5">
        <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
          {props.entry.name} · {props.entry.zh}
        </Text>
        <View class="flex flex-row items-center gap-3">
          <Badge variant="outline" size="sm" class="ml-auto">{CAT_LABEL[props.entry.cat]}</Badge>
        </View>
      </View>
    </View>
  );
}

const ENUM_TOKEN = /^[a-z][a-z0-9-]*$/;
const NON_ENUM = new Set(["boolean", "string", "number"]);

function cleanPropName(raw: string): string {
  return raw.split("/")[0].split("(")[0].trim();
}

interface EnumGroup {
  name: string;
  values: string[];
  def: string;
}

function enumGroupsOf(entry: CatalogEntry): EnumGroup[] {
  return entry.props.flatMap((row) => {
    const tokens = row[1]
      .split("|")
      .map((t) => t.trim().replace(/…+$/, "").replace(/\.\.\.$/, ""))
      .filter((t) => t.length > 0);
    const values = tokens.filter((t) => ENUM_TOKEN.test(t) && !NON_ENUM.has(t));
    if (values.length < 2 || values.length !== tokens.length) return [];
    return [{ name: cleanPropName(row[0]), values, def: row[2] }];
  });
}

function statePropsOf(entry: CatalogEntry): string[] {
  return entry.props.filter((row) => row[1].includes("boolean")).map((row) => cleanPropName(row[0]));
}

function buildBlocks(entry: CatalogEntry, groups: EnumGroup[], states: string[]): [string, string][] {
  if (entry.blocks?.length) return entry.blocks;
  const variantBody = groups.length
    ? groups.map((g) => `${g.name} 提供 ${g.values.join(" / ")}，默认 ${g.def}`).join("；") + "。"
    : "无枚举变体 prop，形态由子组件组合与 class 决定，开放面见属性表。";
  const stateBody = states.length
    ? `布尔状态 prop：${states.join("、")}，默认见属性表；演示面以信号驱动，左侧舞台可直接操作验证。`
    : "无布尔状态 prop；交互状态由调用方以 value/onChange 信号驱动，演示面已内置信号可直接操作。";
  return [
    ["结构", `入口 components/ui/${entry.id}.tsx。${entry.blurb}演示由 gallery 册内组件自持信号状态，改演示不侵入组件本体。`],
    ["变体维度", variantBody],
    ["状态维度", stateBody],
    ["令牌与主题", "颜色、圆角与阴影取 theme.yaml（中性色系、radius 10），类名走 Tailwind 风格令牌；明暗跟随全局 colorScheme，左下切换舞台即同步令牌验证。"],
    ["文件边界", "用法片段即对外契约：复制后按既有信号命名接入（value/onChange、checked/onChange）；属性增减同步 catalog 条目。"],
  ];
}

function Detail(props: {
  entry: CatalogEntry;
  onPrev: () => void;
  onNext: () => void;
}) {
  const entry = props.entry;
  const groups = enumGroupsOf(entry);
  const states = statePropsOf(entry);
  const blocks = buildBlocks(entry, groups, states);
  const pressScale = signal(0.95);
  const pressMs = signal(150);
  const numOverrides = signal<Record<string, number>>({});
  const fmtNum = (v: number) => String(Math.round(v * 10) / 10);
  const numValue = (key: string, parsed: number, isScale: boolean, isMs: boolean) => {
    if (isScale) return pressScale() * 100;
    if (isMs) return pressMs();
    return numOverrides()[key] ?? parsed;
  };
  const bodyParts = (block: [string, string], bi: number) => {
    const parts = block[1].split(/(\d+(?:\.\d+)?)(%|ms|px)/g);
    const nodes: JSX.Element[] = [];
    let numIdx = 0;
    const pushText = (t: string) => {
      if (t) nodes.push(<Text class="min-w-0 shrink text-sm leading-relaxed text-muted-foreground">{t}</Text>);
    };
    for (let p = 1; p < parts.length; p += 3) {
      pushText(parts[p - 1]);
      const parsed = parseFloat(parts[p]);
      const unit = parts[p + 1];
      const key = `${entry.id}:${bi}:${numIdx}`;
      const isScale = entry.id === "button" && block[0] === "按压缩放" && unit === "%";
      const isMs = entry.id === "button" && block[0] === "按压缩放" && unit === "ms";
      const range = unit === "%" ? { min: 0, max: 100, step: 1 } : unit === "ms" ? { min: 0, max: 500, step: 10 } : { min: 0, max: 48, step: 1 };
      nodes.push(
        <Popover
          trigger={
            <View role="button" accessibilityLabel="调节数值" class="cursor-pointer rounded-md bg-accent px-1.5 py-0.5 hover:bg-accent/70">
              <Text class="text-sm font-medium leading-none text-foreground">{`${fmtNum(numValue(key, parsed, isScale, isMs))}${unit}`}</Text>
            </View>
          }
          placement="bottom"
          align="start"
          popupClass="w-56"
        >
          <View class="flex flex-col gap-2">
            <Text class="text-xs font-medium text-muted-foreground">{block[0]} · 数值调节</Text>
            <Slider
              value={numValue(key, parsed, isScale, isMs)}
              min={range.min}
              max={range.max}
              step={range.step}
              accessibilityLabel="数值调节"
              onChange={(v) => {
                const n = Array.isArray(v) ? v[0] : v;
                numOverrides.set({ ...numOverrides(), [key]: n });
                if (isScale) pressScale.set(n / 100);
                if (isMs) pressMs.set(n);
              }}
            />
            <Text class="text-sm text-foreground">{`${fmtNum(numValue(key, parsed, isScale, isMs))}${unit}`}</Text>
          </View>
        </Popover>,
      );
      numIdx++;
    }
    pushText(parts[parts.length - 1]);
    return nodes;
  };
  const Demo = entry.Demo;
  return (
    <View class="flex min-h-0 flex-1 flex-row">
      <View class="flex min-w-0 flex-1 flex-col">
        <View class="flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-background p-8">
          <Demo pressScale={pressScale()} durationMs={pressMs()} />
        </View>
      </View>
      <View class="flex w-[400px] shrink-0 flex-col border-l border-border bg-background">
        <Scroll class="min-h-0 flex-1">
          <View class="flex flex-col gap-5 p-6">
            <View class="flex flex-col gap-2">
              <Text class="text-[28px] font-semibold leading-tight text-foreground">{entry.zh}</Text>
              <View class="flex flex-row flex-wrap items-center gap-2">
                <Badge variant="secondary">{CAT_LABEL[entry.cat]}</Badge>
                <Badge variant="outline">{entry.name}</Badge>
              </View>
            </View>
            <View class="flex flex-col gap-3">
              <View class="flex flex-col gap-0.5">
                <Text class="text-base font-semibold text-foreground">设计与实现</Text>
              </View>
              {blocks.map((block, i) => (
                <View class="flex flex-row gap-3">
                  <Text class="w-5 shrink-0 text-sm text-muted-foreground">{i + 1}.</Text>
                  <View class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Text class="text-sm font-semibold text-foreground">{block[0]}</Text>
                    <View class="flex flex-row flex-wrap items-center gap-x-1">{bodyParts(block, i)}</View>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </Scroll>
        <View class="flex shrink-0 flex-row items-center justify-center gap-3 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onPress={props.onPrev}>
            <Icon name="chevron-left" size={14} color={token("foreground")} />
            上一个
          </Button>
          <Button size="sm" variant="outline" onPress={props.onNext}>
            下一个
            <Icon name="chevron-right" size={14} color={token("foreground")} />
          </Button>
        </View>
      </View>
    </View>
  );
}

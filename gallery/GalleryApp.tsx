// [INPUT]: 依赖 nsgo 运行时（signal/colorScheme/setColorScheme/Scroll/Clipboard），依赖 ../components/ui 的 Sidebar/Switch 等组件、../chat/ChatApp 与 ./catalog、./pages
// [OUTPUT]: 导出 GalleryApp 画廊调试页（Sidebar 导航 + 组件/页面/图标三段，组件详情为左舞台右文档分栏）
// [POS]: 应用根。左侧 Sidebar 组件导航（首页置顶、组件按类分组、页面组、图标），右侧内容随选中项切换；详情页左栏全幅舞台（底部舞台表面条+用法代码卡），右栏文档（效果调试面板+设计与实现五构件+属性表）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, computed, List, Scroll, setColorScheme, signal, Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { ChatApp } from "../chat/ChatApp";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { ICON_NAMES, Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "../components/ui/segmented-control";
import { Switch } from "../components/ui/switch";
import {
  Sidebar,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenuButton,
  SidebarProvider,
  SidebarTrigger,
} from "../components/ui/sidebar";
import { Tabs, TabsList, TabsTab } from "../components/ui/tabs";
import { toastManager, ToastProvider } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { CATALOG, formatCount, pseudoCounts, type CatalogEntry, type CategoryId } from "./catalog";
import { DashboardPage, SettingsPage } from "./pages";

type Section = "components" | "pages" | "icons";
type PageId = "chat" | "settings" | "dashboard";

interface SideRow {
  key: string;
  kind: "home" | "header" | "component" | "page" | "icons";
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

const PAGES: { id: PageId; name: string; zh: string; icon: string; blurb: string }[] = [
  { id: "chat", name: "Chat", zh: "聊天页面", icon: "message-circle", blurb: "完整会话：分组消息、回复、表情与 @提及输入。" },
  { id: "settings", name: "Settings", zh: "设置页面", icon: "settings", blurb: "表单拼装页：字段、开关、单选与保存动作。" },
  { id: "dashboard", name: "Dashboard", zh: "工作台页面", icon: "activity", blurb: "数据页：统计卡、趋势柱图、进度条与订单表。" },
];

export function GalleryApp() {
  const section = signal<Section>("components");
  const detailId = signal<string | null>(null);
  const pageId = signal<PageId>("chat");
  const favOnly = signal("all");
  const query = signal("");
  const searching = signal(false);
  const favorites = signal<Record<string, boolean>>({});
  const sidebarOpen = signal(true);

  const toggleFav = (id: string) => favorites.set({ ...favorites(), [id]: !favorites()[id] });

  const openComponent = (id: string) => {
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
    detailId.set(null);
  };
  const openPage = (id: PageId) => {
    section.set("pages");
    pageId.set(id);
  };
  const openIcons = () => section.set("icons");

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
      if (favOnly() === "fav" && !favorites()[en.id]) return false;
      if (searching() && q && !`${en.name} ${en.zh}`.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const sideRows: SideRow[] = [
    { key: "home", kind: "home", label: "首页", id: "home", icon: "house" },
    ...CAT_ORDER.flatMap((cat) => [
      { key: `h-${cat}`, kind: "header" as const, label: CAT_LABEL[cat], id: cat },
      ...CATALOG.filter((en) => en.cat === cat).map(
        (en): SideRow => ({ key: en.id, kind: "component", label: en.name, id: en.id }),
      ),
    ]),
    { key: "h-pages", kind: "header", label: "页面", id: "pages" },
    ...PAGES.map((p): SideRow => ({ key: `page-${p.id}`, kind: "page", label: p.zh, id: p.id, icon: p.icon })),
    { key: "icons", kind: "icons", label: "图标库", id: "icons", icon: "layout-grid" },
  ];

  return (
    <ToastProvider>
      <SidebarProvider open={sidebarOpen()} onOpenChange={(o) => sidebarOpen.set(o)}>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <View
              class="flex flex-row items-center gap-2 py-1.5 pr-2"
              style={{ paddingLeft: sidebarOpen() ? 8 + titleBar().left : 6 }}
            >
              {sidebarOpen() ? (
                <Text class="min-w-0 flex-1 text-[15px] font-semibold text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                  画廊
                </Text>
              ) : null}
              <SidebarTrigger />
            </View>
          </SidebarHeader>
          <List
            each={sideRows}
            keyExtractor={(r) => r.key}
            estimatedItemSize={32}
            class="min-h-0 flex-1"
            contentStyle={{ padding: 8, gap: 4 }}
          >
            {(row) => (
              <SideRowView
                row={row()}
                isActive={() => {
                  const r = row();
                  if (r.kind === "home") return section() === "components" && detailId() === null;
                  if (r.kind === "component") return section() === "components" && detailId() === r.id;
                  if (r.kind === "page") return section() === "pages" && pageId() === r.id;
                  if (r.kind === "icons") return section() === "icons";
                  return false;
                }}
                onPressRow={() => {
                  const r = row();
                  if (r.kind === "home") goHome();
                  else if (r.kind === "component") openComponent(r.id);
                  else if (r.kind === "page") openPage(r.id as PageId);
                  else if (r.kind === "icons") openIcons();
                }}
              />
            )}
          </List>
        </Sidebar>
        <SidebarInset>
          <TopBar
            section={section()}
            onSection={(s) => section.set(s)}
            favOnly={favOnly()}
            onFavOnly={(v) => favOnly.set(v)}
            searching={searching()}
            query={query()}
            onToggleSearch={() => searching.set(!searching())}
            onQuery={(t) => query.set(t)}
            onOpenChat={() => openPage("chat")}
          />
          {section() === "pages" ? (
            <PagesSection pageId={pageId()} onPage={(id) => pageId.set(id)} />
          ) : section() === "icons" ? (
            <IconsSection query={query()} searching={searching()} />
          ) : detailOf() ? (
            <Detail
              entry={detailOf() as CatalogEntry}
              fav={Boolean(favorites()[detailOf()?.id ?? ""])}
              onBack={() => detailId.set(null)}
              onToggleFav={() => toggleFav((detailOf() as CatalogEntry).id)}
              onPrev={() => stepDetail(-1)}
              onNext={() => stepDetail(1)}
            />
          ) : (
            <View class="flex min-h-0 flex-1 flex-col">
              <View class="flex flex-row items-center px-5 pt-4">
                <Text class="text-sm text-muted-foreground">
                  {query() ? `搜索“${query()}”` : "全部组件"} · {visibleEntries().length} 个
                </Text>
                <View class="ml-auto">
                  <SegmentedControl value={favOnly()} size="sm" onChange={(v) => favOnly.set(v)}>
                    <SegmentedControlItem value="all">全部组件</SegmentedControlItem>
                    <SegmentedControlItem value="fav">已收藏</SegmentedControlItem>
                  </SegmentedControl>
                </View>
              </View>
              <List
                each={visibleEntries()}
                keyExtractor={(en) => en.id}
                numColumns={4}
                estimatedItemSize={248}
                class="min-h-0 flex-1"
                contentStyle={{ padding: 20, gap: 20 }}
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
                  <GalleryCard entry={en()} onOpen={() => openComponent(en().id)} />
                )}
              </List>
            </View>
          )}
        </SidebarInset>
      </SidebarProvider>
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
  favOnly: string;
  onFavOnly: (v: string) => void;
  searching: boolean;
  query: string;
  onToggleSearch: () => void;
  onQuery: (t: string) => void;
  onOpenChat: () => void;
}) {
  const dark = () => colorScheme() === "dark";
  return (
    <View
      class="flex h-14 shrink-0 flex-row items-center gap-3 border-b border-border pl-4"
      style={{ paddingRight: 16 + titleBar().right }}
      desktop={{ windowDrag: true }}
    >
      <Tabs value={props.section} onChange={(v) => props.onSection(v as Section)}>
        <TabsList variant="underline">
          <TabsTab value="components">组件</TabsTab>
          <TabsTab value="pages">页面</TabsTab>
          <TabsTab value="icons">图标</TabsTab>
        </TabsList>
      </Tabs>
      <View class="min-w-2 flex-1" />
      {props.section === "components" ? (
        <SegmentedControl value={props.favOnly} size="sm" onChange={(v) => props.onFavOnly(v)}>
          <SegmentedControlItem value="all">全部组件</SegmentedControlItem>
          <SegmentedControlItem value="fav">已收藏</SegmentedControlItem>
        </SegmentedControl>
      ) : null}
      {props.searching && props.section !== "pages" ? (
        <View class="w-44">
          <Input placeholder={props.section === "icons" ? "搜索图标…" : "搜索组件…"} value={props.query} onChange={(t) => props.onQuery(t)} />
        </View>
      ) : null}
      {props.section !== "pages" ? (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索" onPress={props.onToggleSearch}>
          <Icon name="search" size={16} color={token("foreground")} />
        </Button>
      ) : null}
      <Button
        size="icon-sm"
        variant="ghost"
        accessibilityLabel="切换深色模式"
        onPress={() => setColorScheme(dark() ? "light" : "dark")}
      >
        <Icon name={dark() ? "sun" : "moon"} size={16} color={token("foreground")} />
      </Button>
      <Button variant="outline" size="sm" onPress={props.onOpenChat}>
        <Icon name="users" size={14} color={token("foreground")} />
        加入讨论
      </Button>
      <Button size="sm" onPress={props.onOpenChat}>
        打开 Chat
      </Button>
    </View>
  );
}

function PagesSection(props: { pageId: PageId; onPage: (id: PageId) => void }) {
  return (
    <View class="flex min-h-0 flex-1 flex-col">
      <View class="flex flex-row gap-3 px-4 pt-4">
        {PAGES.map((p) => (
          <View
            role="button"
            accessibilityLabel={p.zh}
            accessibilityState={{ selected: props.pageId === p.id }}
            onPress={() => props.onPage(p.id)}
            class={cn(
              "flex w-56 cursor-pointer flex-col gap-1.5 rounded-xl border bg-background p-4 shadow-xs",
              props.pageId === p.id ? "border-foreground/40 ring-1 ring-foreground/20" : "border-border hover:bg-accent/60",
            )}
          >
            <View class="flex flex-row items-center gap-2">
              <Icon name={p.icon} size={16} color={token("foreground")} />
              <Text class="text-sm font-semibold text-foreground">
                {p.name} · {p.zh}
              </Text>
            </View>
            <Text class="text-xs leading-relaxed text-muted-foreground">{p.blurb}</Text>
          </View>
        ))}
      </View>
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
    </View>
  );
}

const ACCENTS: { label: string; hex: string }[] = [
  { label: "蓝", hex: "#5393FF" },
  { label: "靛", hex: "#6366F1" },
  { label: "粉", hex: "#EC4899" },
  { label: "绿", hex: "#10B981" },
  { label: "琥珀", hex: "#F59E0B" },
];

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
        <Text class="text-xs text-muted-foreground">{ACCENTS.find((a) => a.hex === accent())?.label ?? "包默认蓝"}</Text>
      </View>
      <List
        each={visibleIcons()}
        keyExtractor={(n) => n}
        numColumns={8}
        estimatedItemSize={84}
        class="min-h-0 flex-1"
        contentStyle={{ gap: 8 }}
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
          <View
            role="button"
            accessibilityLabel={`复制 ${n()}`}
            testID={`icon-${n()}`}
            onPress={() => copy(n())}
            class="flex h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-1 hover:bg-accent"
          >
            <Icon name={n()} size={20} accent={accent() || undefined} />
            <Text class="w-full text-center text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
              {n()}
            </Text>
          </View>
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
          <View class="flex flex-row items-center gap-1">
            <Icon name="eye" size={12} color={token("muted-foreground")} />
            <Text class="text-xs text-muted-foreground">{formatCount(pseudoCounts(props.entry.id).views)}</Text>
          </View>
          <Badge variant="outline" size="sm" class="ml-auto">{CAT_LABEL[props.entry.cat]}</Badge>
        </View>
      </View>
    </View>
  );
}

type SurfaceId = "light" | "dark" | "muted";

const SURFACES: { id: SurfaceId; label: string; title: string; desc: string; stageClass: string }[] = [
  { id: "light", label: "浅色", title: "浅色舞台", desc: "语义色原样呈现：查默认底色上的对比、描边与阴影层级。", stageClass: "bg-background" },
  { id: "dark", label: "深色", title: "深色舞台", desc: "同步切换全局深色令牌：查暗底下描边、高亮与语义色的可辨度。", stageClass: "" },
  { id: "muted", label: "静默", title: "静默舞台", desc: "muted 衬底不换令牌：查组件与低对比背景的边界是否成立。", stageClass: "bg-muted/60" },
];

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
    ["文件边界", "用法片段即对外契约：复制后按既有信号命名接入（value/onChange、checked/onChange）；属性增减同步 catalog 条目与右侧属性表。"],
  ];
}

function Detail(props: {
  entry: CatalogEntry;
  fav: boolean;
  onBack: () => void;
  onToggleFav: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const entry = props.entry;
  const surface = signal<SurfaceId>(colorScheme() === "dark" ? "dark" : "light");
  const showFrame = signal(false);
  const idx = CATALOG.findIndex((en) => en.id === entry.id);
  const groups = enumGroupsOf(entry);
  const states = statePropsOf(entry);
  const blocks = buildBlocks(entry, groups, states);
  const activeSurface = () => SURFACES.find((s) => s.id === surface()) ?? SURFACES[0];
  const setSurface = (id: SurfaceId) => {
    surface.set(id);
    if (id === "light") setColorScheme("light");
    if (id === "dark") setColorScheme("dark");
  };
  const copyText = (text: string, msg: string) => {
    Clipboard.writeText(text)
      .then(() => toastManager.success(msg, text))
      .catch(() => toastManager.error("复制失败", text));
  };
  const Demo = entry.Demo;
  const counts = pseudoCounts(entry.id);
  return (
    <View class="flex min-h-0 flex-1 flex-row">
      <View class="flex min-w-0 flex-1 flex-col">
        <View
          class={cn("flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden p-8", activeSurface().stageClass)}
          style={surface() === "dark" ? { backgroundColor: "#101012" } : {}}
        >
          <Text class="mb-8 text-sm text-muted-foreground">
            {entry.name} · {entry.zh}
          </Text>
          {showFrame() ? (
            <View class="border border-dashed border-border p-4">
              <Demo />
            </View>
          ) : (
            <Demo />
          )}
        </View>
        <View class="flex shrink-0 flex-col gap-3 border-t border-border bg-background px-5 py-4">
          <View class="flex flex-row flex-wrap items-center gap-1.5">
            {SURFACES.map((s) => (
              <View
                role="button"
                accessibilityLabel={`切换${s.title}`}
                accessibilityState={{ selected: surface() === s.id }}
                onPress={() => setSurface(s.id)}
                class={cn("cursor-pointer rounded-full px-3 py-1", surface() === s.id ? "bg-foreground" : "bg-muted hover:bg-accent")}
              >
                <Text class={cn("text-xs font-medium", surface() === s.id ? "text-background" : "text-muted-foreground")}>{s.label}舞台</Text>
              </View>
            ))}
            <Text class="ml-auto text-xs text-muted-foreground">舞台表面 · 全局令牌同步</Text>
          </View>
          <View class="flex flex-row items-start gap-4">
            <View class="flex min-w-0 flex-1 flex-col gap-1">
              <Text class="text-lg font-semibold text-foreground">{activeSurface().title}</Text>
              <Text class="text-sm leading-relaxed text-muted-foreground">{activeSurface().desc}</Text>
            </View>
            <View class="relative w-72 shrink-0 overflow-hidden rounded-lg p-3" style={{ backgroundColor: "#17171a" }}>
              <Text class="font-mono text-[11px] leading-relaxed" style={{ color: "#d6d6da" }}>
                {entry.usage}
              </Text>
              <View
                role="button"
                accessibilityLabel="复制用法"
                onPress={() => copyText(entry.usage, "已复制用法")}
                class="absolute right-2 top-2 cursor-pointer rounded-md p-1"
                style={{ backgroundColor: "#26262b" }}
              >
                <Icon name="copy" size={12} color="#d6d6da" />
              </View>
            </View>
          </View>
        </View>
      </View>
      <View class="flex w-[400px] shrink-0 flex-col border-l border-border bg-background">
        <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border px-4 py-3">
          <Button size="sm" variant="outline" onPress={props.onBack}>
            <Icon name="arrow-left" size={14} color={token("foreground")} />
            返回画廊
          </Button>
          <View class="ml-auto flex flex-row items-center gap-1.5">
            <Text class="text-xs text-muted-foreground">
              No. {String(idx + 1).padStart(3, "0")} / {CATALOG.length}
            </Text>
            <Button size="icon-sm" variant={props.fav ? "destructive-outline" : "outline"} accessibilityLabel="收藏" onPress={props.onToggleFav}>
              <Icon name="heart" size={14} color={props.fav ? token("destructive-foreground") : token("foreground")} />
            </Button>
          </View>
        </View>
        <Scroll class="min-h-0 flex-1">
          <View class="flex flex-col gap-5 p-6">
            <View class="flex flex-col gap-2">
              <Text class="text-xs text-muted-foreground">
                {`No. ${String(idx + 1).padStart(3, "0")}  ${entry.name}`}
              </Text>
              <Text class="text-[28px] font-semibold leading-tight text-foreground">{entry.zh}</Text>
              <View class="flex flex-row flex-wrap items-center gap-2">
                <Badge variant="secondary">{CAT_LABEL[entry.cat]}</Badge>
                <Badge variant="outline">{entry.name}</Badge>
                <View class="flex flex-row items-center gap-1">
                  <Icon name="eye" size={12} color={token("muted-foreground")} />
                  <Text class="text-xs text-muted-foreground">{formatCount(counts.views)}</Text>
                </View>
                <View class="flex flex-row items-center gap-1">
                  <Icon name="heart" size={12} color={props.fav ? token("destructive") : token("muted-foreground")} />
                  <Text class="text-xs text-muted-foreground">{formatCount(counts.likes + (props.fav ? 1 : 0))}</Text>
                </View>
              </View>
            </View>
            <Text class="text-[15px] leading-relaxed text-muted-foreground">{entry.blurb}</Text>
            <View class="flex flex-col gap-3.5 rounded-xl border border-border bg-muted/30 p-4">
              <View class="flex flex-row items-center gap-2">
                <Text class="text-sm font-semibold text-foreground">效果调试</Text>
                <Badge variant="outline" size="sm">实时</Badge>
                <Text class="ml-auto text-xs text-muted-foreground">与左下舞台条同步</Text>
              </View>
              <View class="flex flex-col gap-1.5">
                <Text class="text-xs font-medium text-muted-foreground">舞台表面</Text>
                <SegmentedControl value={surface()} size="sm" onChange={(v) => setSurface(v as SurfaceId)}>
                  {SURFACES.map((s) => (
                    <SegmentedControlItem value={s.id}>{s.label}</SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </View>
              <View class="flex flex-row items-center gap-2">
                <Switch checked={showFrame()} onChange={(v) => showFrame.set(v)} accessibilityLabel="显示组件外框" />
                <View class="flex flex-1 flex-col gap-0.5">
                  <Text class="text-xs font-medium text-foreground">组件外框</Text>
                  <Text class="text-xs text-muted-foreground">虚线框出演示面包围盒，查溢出与留白</Text>
                </View>
              </View>
              {groups.map((g) => (
                <View class="flex flex-col gap-1.5">
                  <Text class="text-xs font-medium text-muted-foreground">变体 {g.name} · 点选复制 prop</Text>
                  <View class="flex flex-row flex-wrap gap-1.5">
                    {g.values.map((v) => (
                      <View
                        role="button"
                        accessibilityLabel={`复制 ${g.name} ${v}`}
                        onPress={() => copyText(`${g.name}="${v}"`, `已复制 ${g.name}="${v}"`)} 
                        class="cursor-pointer rounded-full border border-border bg-background px-2 py-0.5 hover:bg-accent"
                      >
                        <Text class="font-mono text-[11px] text-foreground">{v}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
              {states.length ? (
                <View class="flex flex-col gap-1.5">
                  <Text class="text-xs font-medium text-muted-foreground">状态 prop · 点选复制</Text>
                  <View class="flex flex-row flex-wrap gap-1.5">
                    {states.map((name) => (
                      <View
                        role="button"
                        accessibilityLabel={`复制 ${name} 状态`}
                        onPress={() => copyText(`${name}={true}`, `已复制 ${name}={true}`)}
                        class="cursor-pointer rounded-full border border-border bg-background px-2 py-0.5 hover:bg-accent"
                      >
                        <Text class="font-mono text-[11px] text-foreground">{name}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
              <View class="flex flex-row gap-2">
                <Button size="sm" variant="outline" onPress={() => copyText(entry.usage, "已复制用法")}>
                  <Icon name="copy" size={14} color={token("foreground")} />
                  复制用法
                </Button>
                <Button size="sm" variant="outline" onPress={() => copyText(`components/ui/${entry.id}.tsx`, "已复制文件路径")}>
                  复制路径
                </Button>
              </View>
            </View>
            <View class="flex flex-col gap-3">
              <View class="flex flex-col gap-0.5">
                <Text class="text-base font-semibold text-foreground">设计与实现</Text>
                <Text class="text-xs text-muted-foreground">五个构件，由属性表与文件边界实时推导</Text>
              </View>
              {blocks.map((block, i) => (
                <View class="flex flex-row gap-3">
                  <Text class="w-5 shrink-0 text-sm text-muted-foreground">{i + 1}.</Text>
                  <View class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Text class="text-sm font-semibold text-foreground">{block[0]}</Text>
                    <Text class="text-sm leading-relaxed text-muted-foreground">{block[1]}</Text>
                  </View>
                </View>
              ))}
            </View>
            <View class="flex flex-col gap-2">
              <Text class="text-sm font-semibold text-foreground">属性参考</Text>
              <View class="overflow-hidden rounded-xl border border-border">
                <View class="flex flex-row border-b border-border bg-muted/50 px-3 py-2">
                  <Text class="w-28 shrink-0 text-xs font-medium text-muted-foreground">名称</Text>
                  <Text class="flex-1 text-xs font-medium text-muted-foreground">类型</Text>
                  <Text class="w-20 shrink-0 text-xs font-medium text-muted-foreground">默认</Text>
                </View>
                {entry.props.map((row) => (
                  <View class="flex flex-row border-b border-border px-3 py-2">
                    <Text class="w-28 shrink-0 font-mono text-xs text-foreground">{row[0]}</Text>
                    <Text class="flex-1 font-mono text-xs leading-relaxed text-muted-foreground">{row[1]}</Text>
                    <Text class="w-20 shrink-0 font-mono text-xs leading-relaxed text-muted-foreground">{row[2]}</Text>
                  </View>
                ))}
              </View>
            </View>
            <Text class="font-mono text-[11px] text-muted-foreground">components/ui/{entry.id}.tsx · theme.yaml radius 10 · 明暗跟随</Text>
          </View>
        </Scroll>
        <View class="flex shrink-0 flex-row items-center justify-center gap-3 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onPress={props.onPrev}>
            <Icon name="chevron-left" size={14} color={token("foreground")} />
            上一个
          </Button>
          <Text class="text-xs text-muted-foreground">
            {entry.name} · {idx + 1}/{CATALOG.length}
          </Text>
          <Button size="sm" variant="outline" onPress={props.onNext}>
            下一个
            <Icon name="chevron-right" size={14} color={token("foreground")} />
          </Button>
        </View>
      </View>
    </View>
  );
}

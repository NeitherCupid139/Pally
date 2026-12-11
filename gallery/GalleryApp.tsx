// [INPUT]: 依赖 nsgo 运行时（signal/colorScheme/setColorScheme/Scroll/Clipboard），依赖 ../components/ui 的 Sidebar 等组件、../chat/ChatApp 与 ./catalog、./pages
// [OUTPUT]: 导出 GalleryApp 画廊调试页（Sidebar 导航 + 组件/页面/图标三段）
// [POS]: 应用根。左侧 Sidebar 组件导航（首页置顶、组件按类分组、页面组、图标），右侧内容随选中项切换。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, computed, List, Scroll, setColorScheme, signal, Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { ChatApp } from "../chat/ChatApp";
import { Avatar } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { ICON_NAMES, Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "../components/ui/segmented-control";
import { Separator } from "../components/ui/separator";
import {
  Sidebar,
  SidebarFooter,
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
                <>
                  <View class="size-7 shrink-0 items-center justify-center rounded-md bg-foreground">
                    <Text class="text-sm font-bold text-background">P</Text>
                  </View>
                  <Text class="min-w-0 flex-1 text-[15px] font-semibold text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                    Pally
                  </Text>
                </>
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
          <SidebarFooter>
            <Separator class="bg-sidebar-border" />
            <View class="flex flex-row items-center gap-2 px-2 py-1.5">
              <Avatar size={28} name="Casey" fallback="C" />
              <View class="min-w-0 flex-1 flex-col">
                <Text class="text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>Casey</Text>
                <Text class="text-xs text-sidebar-foreground/70">管理员</Text>
              </View>
            </View>
          </SidebarFooter>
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
                  <GalleryCard
                    entry={en()}
                    isFav={() => Boolean(favorites()[en().id])}
                    onOpen={() => openComponent(en().id)}
                    onToggleFav={() => toggleFav(en().id)}
                  />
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

function IconsSection(props: { query: string; searching: boolean }) {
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
            <Icon name={n()} size={20} color={token("foreground")} />
            <Text class="w-full text-center text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
              {n()}
            </Text>
          </View>
        )}
      </List>
    </View>
  );
}

function GalleryCard(props: {
  entry: CatalogEntry;
  isFav: () => boolean;
  onOpen: () => void;
  onToggleFav: () => void;
}) {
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
        <View class="absolute right-2 top-2">
          <View
            role="button"
            accessibilityLabel={props.isFav() ? "取消收藏" : "收藏"}
            accessibilityState={{ selected: props.isFav() }}
            onPress={props.onToggleFav}
            class="size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-popover shadow-xs hover:bg-accent"
          >
            <Icon name="heart" size={14} color={props.isFav() ? token("destructive") : token("muted-foreground")} />
          </View>
        </View>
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
          <View class="flex flex-row items-center gap-1">
            <Icon name="heart" size={12} color={props.isFav() ? token("destructive") : token("muted-foreground")} />
            <Text class="text-xs text-muted-foreground">
              {formatCount(pseudoCounts(props.entry.id).likes + (props.isFav() ? 1 : 0))}
            </Text>
          </View>
          <Badge variant="outline" size="sm" class="ml-auto">{CAT_LABEL[props.entry.cat]}</Badge>
        </View>
      </View>
    </View>
  );
}

function Detail(props: {
  entry: CatalogEntry;
  fav: boolean;
  onBack: () => void;
  onToggleFav: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const stageOf = () => {
    const Demo = props.entry.Demo;
    return <Demo />;
  };
  return (
    <Scroll class="min-h-0 flex-1">
      <View class="flex flex-col gap-5 p-5">
        <View class="flex flex-row items-center gap-3">
          <Button size="sm" variant="outline" onPress={props.onBack}>
            <Icon name="arrow-left" size={14} color={token("foreground")} />
            返回画廊
          </Button>
          <Text class="text-xl font-semibold text-foreground">{props.entry.name}</Text>
          <Text class="text-sm text-muted-foreground">{props.entry.zh}</Text>
          <Badge variant="secondary">{CAT_LABEL[props.entry.cat]}</Badge>
          <View class="ml-auto flex flex-row items-center gap-2">
            <Text class="text-xs text-muted-foreground">{formatCount(pseudoCounts(props.entry.id).views)} 浏览</Text>
            <Button size="sm" variant={props.fav ? "destructive-outline" : "outline"} onPress={props.onToggleFav}>
              <Icon name="heart" size={14} color={props.fav ? token("destructive-foreground") : token("foreground")} />
              {props.fav ? "已收藏" : "收藏"}
            </Button>
            <Button size="sm" variant="outline" onPress={props.onPrev}>上一个</Button>
            <Button size="sm" variant="outline" onPress={props.onNext}>下一个</Button>
          </View>
        </View>
        <Text class="max-w-2xl text-sm leading-relaxed text-muted-foreground">{props.entry.blurb}</Text>
        <View class="flex min-h-[300px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-background p-8 shadow-xs">
          {stageOf()}
        </View>
        <View class="flex flex-row gap-5">
          <View class="flex min-w-0 flex-1 flex-col gap-2">
            <Text class="text-sm font-semibold text-foreground">属性参考</Text>
            <View class="overflow-hidden rounded-xl border border-border">
              <View class="flex flex-row border-b border-border bg-muted/50 px-3 py-2">
                <Text class="w-44 text-xs font-medium text-muted-foreground">名称</Text>
                <Text class="flex-1 text-xs font-medium text-muted-foreground">类型</Text>
                <Text class="w-28 text-xs font-medium text-muted-foreground">默认</Text>
              </View>
              {props.entry.props.map((row) => (
                <View class="flex flex-row border-b border-border px-3 py-2">
                  <Text class="w-44 font-mono text-xs text-foreground">{row[0]}</Text>
                  <Text class="flex-1 font-mono text-xs text-muted-foreground">{row[1]}</Text>
                  <Text class="w-28 font-mono text-xs text-muted-foreground">{row[2]}</Text>
                </View>
              ))}
            </View>
          </View>
          <View class="flex w-80 shrink-0 flex-col gap-2">
            <Text class="text-sm font-semibold text-foreground">用法</Text>
            <View class="overflow-hidden rounded-xl border border-border bg-muted/40 p-3">
              <Text class="font-mono text-xs leading-relaxed text-foreground">{props.entry.usage}</Text>
            </View>
            <Separator class="my-1" />
            <Text class="text-xs leading-relaxed text-muted-foreground">
              组件位于 components/ui/{props.entry.id}.tsx，令牌取自 theme.yaml（radius 10、中性色），明暗自动跟随。
            </Text>
          </View>
        </View>
      </View>
    </Scroll>
  );
}

// [INPUT]: 依赖 nsgo 运行时（signal/colorScheme/setColorScheme/Scroll），依赖 ../components/ui 组件与 ../chat/ChatApp、./catalog
// [OUTPUT]: 导出 GalleryApp 画廊调试页（网格/详情/Chat 三视图）
// [POS]: 应用根。品牌 Pally，布局为左栏品牌墙 + 顶栏分类 + 卡片网格，点卡进详情调试面。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Scroll, setColorScheme, signal, Text, token, View, type JSX } from "nsgo";
import { ChatApp } from "../chat/ChatApp";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../components/ui/empty";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "../components/ui/segmented-control";
import { Separator } from "../components/ui/separator";
import { Tabs, TabsList, TabsTab } from "../components/ui/tabs";
import { ToastProvider } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { CATALOG, CATEGORIES, formatCount, pseudoCounts, type CatalogEntry } from "./catalog";

type ViewState = { kind: "grid" } | { kind: "detail"; id: string } | { kind: "chat" };

const CAT_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

export function GalleryApp() {
  const view = signal<ViewState>({ kind: "grid" });
  const category = signal<string>("all");
  const favOnly = signal("all");
  const query = signal("");
  const searching = signal(false);
  const favorites = signal<Record<string, boolean>>({});

  const toggleFav = (id: string) => {
    favorites.set({ ...favorites(), [id]: !favorites()[id] });
  };
  const visibleOf = (): CatalogEntry[] => {
    const q = query().trim().toLowerCase();
    return CATALOG.filter((en) => {
      if (category() !== "all" && en.cat !== category()) return false;
      if (favOnly() === "fav" && !favorites()[en.id]) return false;
      if (q && !`${en.name} ${en.zh}`.toLowerCase().includes(q)) return false;
      return true;
    });
  };
  const detailOf = (): CatalogEntry | null => {
    const v = view();
    if (v.kind !== "detail") return null;
    return CATALOG.find((en) => en.id === v.id) ?? null;
  };
  const stepDetail = (dir: 1 | -1) => {
    const cur = detailOf();
    if (!cur) return;
    const idx = CATALOG.findIndex((en) => en.id === cur.id);
    const next = CATALOG[(idx + dir + CATALOG.length) % CATALOG.length];
    view.set(next.id === "chat" ? { kind: "chat" } : { kind: "detail", id: next.id });
  };

  return (
    <ToastProvider>
      <View class="flex min-h-0 flex-1 flex-row bg-background text-foreground">
        <Rail />
        <View class="flex min-w-0 flex-1 flex-col">
          <TopBar
            category={category()}
            onCategory={(c) => category.set(c)}
            favOnly={favOnly()}
            onFavOnly={(v) => favOnly.set(v)}
            searching={searching()}
            query={query()}
            onToggleSearch={() => searching.set(!searching())}
            onQuery={(t) => query.set(t)}
            onOpenChat={() => view.set({ kind: "chat" })}
          />
          {view().kind === "chat" ? (
            <View class="min-h-0 flex-1 p-4">
              <View class="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-popover shadow-xs">
                <ChatApp onBack={() => view.set({ kind: "grid" })} />
              </View>
            </View>
          ) : view().kind === "detail" && detailOf() ? (
            <Detail
              entry={detailOf() as CatalogEntry}
              fav={Boolean(favorites()[detailOf()?.id ?? ""])}
              onBack={() => view.set({ kind: "grid" })}
              onToggleFav={() => toggleFav((detailOf() as CatalogEntry).id)}
              onPrev={() => stepDetail(-1)}
              onNext={() => stepDetail(1)}
            />
          ) : (
            <Scroll class="min-h-0 flex-1">
              <View class="flex flex-row flex-wrap gap-x-5 gap-y-7 p-5">
                <Each of={visibleOf()} key={(en) => en.id}>
                  {(en) => (
                    <GalleryCard
                      entry={en()}
                      fav={Boolean(favorites()[en().id])}
                      onOpen={() => view.set(en().id === "chat" ? { kind: "chat" } : { kind: "detail", id: en().id })}
                      onToggleFav={() => toggleFav(en().id)}
                    />
                  )}
                </Each>
                {visibleOf().length === 0 ? (
                  <View class="w-full py-16">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>没有匹配的组件</EmptyTitle>
                        <EmptyDescription>换个分类，或清空搜索试试。</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </View>
                ) : null}
              </View>
            </Scroll>
          )}
        </View>
      </View>
    </ToastProvider>
  );
}

function Rail() {
  return (
    <View class="relative w-[232px] shrink-0 flex-col overflow-hidden border-r border-border bg-background">
      <View class="flex h-14 flex-row items-center gap-2 px-4">
        <View class="size-7 items-center justify-center rounded-md bg-foreground">
          <Text class="text-sm font-bold text-background">P</Text>
        </View>
        <Text class="text-[17px] font-semibold text-foreground">Pally</Text>
        <View class="ml-auto">
          <Icon name="chevrons-left" size={16} color={token("muted-foreground")} />
        </View>
      </View>
      <View
        class="pointer-events-none absolute left-[-88px] top-[330px]"
        style={{ transform: [{ rotate: "-90deg" }] }}
      >
        <Text style={{ fontSize: 168, fontWeight: 800, letterSpacing: 2 }} class="text-foreground opacity-10">
          PALLY
        </Text>
      </View>
      <View
        class="pointer-events-none absolute right-[7px] top-[110px]"
        style={{ transform: [{ rotate: "90deg" }] }}
      >
        <Text class="text-[10px] tracking-widest text-muted-foreground">No. 001/055</Text>
      </View>
      <View
        class="pointer-events-none absolute right-[7px] top-[430px]"
        style={{ transform: [{ rotate: "90deg" }] }}
      >
        <Text class="text-[10px] tracking-widest text-muted-foreground">Since 2026</Text>
      </View>
      <View class="mt-auto">
        <View
          class="mx-0 h-14"
          style={{ backgroundImage: "linear-gradient(120deg,#84cc16,#facc15 45%,#38bdf8 80%)" }}
        />
        <View class="flex flex-col gap-2.5 px-4 pb-4 pt-3">
          <View class="flex flex-row items-center gap-2.5">
            <View class="size-7 items-center justify-center rounded-md bg-foreground">
              <Text class="text-xs font-bold text-background">P</Text>
            </View>
            <Text class="text-sm font-semibold text-foreground">Pally Pro</Text>
          </View>
          <View class="flex flex-row items-center gap-4">
            <View class="flex flex-row items-center gap-1.5">
              <Icon name="eye" size={14} color={token("muted-foreground")} />
              <Text class="text-sm font-medium text-foreground">28.4K</Text>
            </View>
            <View class="flex flex-row items-center gap-1.5">
              <Icon name="heart" size={14} color={token("muted-foreground")} />
              <Text class="text-sm font-medium text-foreground">3.1K</Text>
            </View>
          </View>
          <Text class="text-[11px] text-muted-foreground">© 2026 Pally · 隐私</Text>
        </View>
      </View>
    </View>
  );
}

function TopBar(props: {
  category: string;
  onCategory: (c: string) => void;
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
    <View class="flex h-14 shrink-0 flex-row items-center gap-3 border-b border-border px-4">
      <Tabs value={props.category} onChange={(v) => props.onCategory(v)}>
        <TabsList variant="underline">
          {CATEGORIES.map((c) => (
            <TabsTab value={c.id}>{c.label}</TabsTab>
          ))}
        </TabsList>
      </Tabs>
      <View class="min-w-2 flex-1" />
      <SegmentedControl value={props.favOnly} size="sm" onChange={(v) => props.onFavOnly(v)}>
        <SegmentedControlItem value="all">全部组件</SegmentedControlItem>
        <SegmentedControlItem value="fav">已收藏</SegmentedControlItem>
      </SegmentedControl>
      {props.searching ? (
        <View class="w-44">
          <Input placeholder="搜索组件…" value={props.query} onChange={(t) => props.onQuery(t)} />
        </View>
      ) : null}
      <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索" onPress={props.onToggleSearch}>
        <Icon name="search" size={16} color={token("foreground")} />
      </Button>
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

function GalleryCard(props: {
  entry: CatalogEntry;
  fav: boolean;
  onOpen: () => void;
  onToggleFav: () => void;
}) {
  const en = props.entry;
  const counts = pseudoCounts(en.id);
  const Demo = en.Demo;
  return (
    <View style={{ width: "23.6%" }} class="shrink-0">
      <View
        role="button"
        accessibilityLabel={`打开 ${en.name}`}
        onPress={props.onOpen}
        class="relative h-[190px] cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-border bg-background p-4 hover:bg-muted/40"
      >
        {en.id === "chat" ? (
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
        ) : (
          <Demo />
        )}
        <View class="absolute right-2 top-2">
          <View
            role="button"
            accessibilityLabel={props.fav ? "取消收藏" : "收藏"}
            accessibilityState={{ selected: props.fav }}
            onPress={props.onToggleFav}
            class="size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-popover shadow-xs hover:bg-accent"
          >
            <Icon name="heart" size={14} color={props.fav ? token("destructive") : token("muted-foreground")} />
          </View>
        </View>
      </View>
      <View class="mt-2.5 flex flex-col gap-1 px-0.5">
        <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
          {en.name} · {en.zh}
        </Text>
        <View class="flex flex-row items-center gap-3">
          <View class="flex flex-row items-center gap-1">
            <Icon name="eye" size={12} color={token("muted-foreground")} />
            <Text class="text-xs text-muted-foreground">{formatCount(counts.views)}</Text>
          </View>
          <View class="flex flex-row items-center gap-1">
            <Icon name="heart" size={12} color={props.fav ? token("destructive") : token("muted-foreground")} />
            <Text class="text-xs text-muted-foreground">{formatCount(counts.likes + (props.fav ? 1 : 0))}</Text>
          </View>
          <Badge variant="outline" size="sm" class="ml-auto">{CAT_LABEL[en.cat]}</Badge>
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
  const en = props.entry;
  const Demo = en.Demo;
  const counts = pseudoCounts(en.id);
  return (
    <Scroll class="min-h-0 flex-1">
      <View class="flex flex-col gap-5 p-5">
        <View class="flex flex-row items-center gap-3">
          <Button size="sm" variant="outline" onPress={props.onBack}>
            <Icon name="arrow-left" size={14} color={token("foreground")} />
            返回画廊
          </Button>
          <Text class="text-xl font-semibold text-foreground">{en.name}</Text>
          <Text class="text-sm text-muted-foreground">{en.zh}</Text>
          <Badge variant="secondary">{CAT_LABEL[en.cat]}</Badge>
          <View class="ml-auto flex flex-row items-center gap-2">
            <Text class="text-xs text-muted-foreground">{formatCount(counts.views)} 浏览</Text>
            <Button size="sm" variant={props.fav ? "destructive-outline" : "outline"} onPress={props.onToggleFav}>
              <Icon name="heart" size={14} color={props.fav ? token("destructive-foreground") : token("foreground")} />
              {props.fav ? "已收藏" : "收藏"}
            </Button>
            <Button size="sm" variant="outline" onPress={props.onPrev}>上一个</Button>
            <Button size="sm" variant="outline" onPress={props.onNext}>下一个</Button>
          </View>
        </View>
        <Text class="max-w-2xl text-sm leading-relaxed text-muted-foreground">{en.blurb}</Text>
        <View class="flex min-h-[300px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-background p-8 shadow-xs">
          <Demo />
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
              {en.props.map((row) => (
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
              <Text class="font-mono text-xs leading-relaxed text-foreground">{en.usage}</Text>
            </View>
            <Separator class="my-1" />
            <Text class="text-xs leading-relaxed text-muted-foreground">
              组件位于 components/ui/{en.id}.tsx，令牌取自 theme.yaml（radius 10、中性色），明暗自动跟随。
            </Text>
          </View>
        </View>
      </View>
    </Scroll>
  );
}

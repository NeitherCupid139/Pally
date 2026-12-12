// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/signal，依赖 ../components/ui 的 Avatar/Badge/Button/toast 与 utils
// [OUTPUT]: 导出 IdeaPage 灵感画板页
// [POS]: 工作区灵感页。Figma 风格画板集合：分类筛选、卡片网格、色块预览与作者署名；点卡片提示打开画板。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { toastManager } from "../components/ui/toast";

type Category = "all" | "ui" | "brand" | "motion";

interface Idea {
  id: string;
  title: string;
  category: Exclude<Category, "all">;
  author: string;
  initials: string;
  colors: string[];
  likes: number;
}

const CATEGORIES: { id: Category; name: string }[] = [
  { id: "all", name: "全部" },
  { id: "ui", name: "界面" },
  { id: "brand", name: "品牌" },
  { id: "motion", name: "动效" },
];

const CAT_LABEL: Record<Idea["category"], string> = { ui: "界面", brand: "品牌", motion: "动效" };

const IDEAS: Idea[] = [
  { id: "i1", title: "画廊首页探索", category: "ui", author: "Casey", initials: "C", colors: ["#E7E9F5", "#A8B4F0", "#5566C9"], likes: 18 },
  { id: "i2", title: "工作台数据卡", category: "ui", author: "Mara", initials: "M", colors: ["#F2EDE7", "#D8BFA8", "#9A6B45"], likes: 12 },
  { id: "i3", title: "品牌标识草稿", category: "brand", author: "Jonas", initials: "J", colors: ["#E6F3EE", "#9AD5BC", "#2F8A66"], likes: 25 },
  { id: "i4", title: "配色情绪板", category: "brand", author: "Casey", initials: "C", colors: ["#F5E9EF", "#E3A8C0", "#A23462"], likes: 9 },
  { id: "i5", title: "抽屉转场节奏", category: "motion", author: "Mara", initials: "M", colors: ["#E8EDF5", "#A9BEDF", "#3C639E"], likes: 14 },
  { id: "i6", title: "微交互集", category: "motion", author: "Jonas", initials: "J", colors: ["#F5F1E5", "#E0CE93", "#9A822A"], likes: 21 },
];

export function IdeaPage() {
  const category = signal<Category>("all");
  const visible = () => category() === "all" ? IDEAS : IDEAS.filter((i) => i.category === category());

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <View class="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-lg font-semibold text-foreground">灵感</Text>
          <Text class="text-xs text-muted-foreground">设计探索与情绪板集合。</Text>
        </View>
        <View class="flex flex-row gap-1.5">
          {CATEGORIES.map((c) => (
            <Button size="sm" variant={category() === c.id ? "default" : "outline"} onPress={() => category.set(c.id)}>
              {c.name}
            </Button>
          ))}
        </View>
      </View>
      <Scroll class="min-h-0 flex-1" contentClass="flex flex-row flex-wrap items-start gap-4 p-6">
        <Each of={visible()} key={(idea) => idea.id}>
          {(idea) => (
            <View
              role="button"
              accessibilityLabel={`打开画板 ${idea().title}`}
              onPress={() => toastManager.info("打开画板", `${idea().title} · 演示：未接真实画布`)}
              class="w-[236px] cursor-pointer overflow-hidden rounded-xl border border-border bg-popover shadow-xs transition-shadow hover:shadow-md"
            >
              <View class="flex h-32 flex-row items-end gap-1 px-3 pb-3" style={{ backgroundColor: idea().colors[0] }}>
                <View class="h-16 flex-1 rounded-md" style={{ backgroundColor: idea().colors[1] }} />
                <View class="h-10 w-8 rounded-md" style={{ backgroundColor: idea().colors[2] }} />
                <View class="h-20 w-6 rounded-md border border-background/32" style={{ backgroundColor: idea().colors[2] }} />
              </View>
              <View class="flex flex-col gap-2 p-3">
                <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>{idea().title}</Text>
                <View class="flex flex-row items-center gap-2">
                  <Badge variant="secondary" size="sm">{CAT_LABEL[idea().category]}</Badge>
                  <Text class="text-[11px] text-muted-foreground">♥ {idea().likes}</Text>
                  <View class="ml-auto flex flex-row items-center gap-1.5">
                    <Avatar size={20} name={idea().author} fallback={idea().initials} />
                    <Text class="text-[11px] text-muted-foreground">{idea().author}</Text>
                  </View>
                </View>
              </View>
            </View>
          )}
        </Each>
      </Scroll>
    </View>
  );
}

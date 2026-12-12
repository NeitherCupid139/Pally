// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/signal，依赖 ../components/ui 的 Badge/Button/Icon/toast
// [OUTPUT]: 导出 LibraryPage 资源库页
// [POS]: 工作区资源库页。图片/模型/字体/图标四类资源集合，分类筛选与卡片网格，卡片显示类型、格式与大小，点击提示使用资源。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { toastManager } from "../components/ui/toast";

type Category = "all" | "image" | "model" | "font" | "icon";

interface Asset {
  id: string;
  name: string;
  category: Exclude<Category, "all">;
  format: string;
  size: string;
  icon: string;
  tint: string;
}

const CATEGORIES: { id: Category; name: string }[] = [
  { id: "all", name: "全部" },
  { id: "image", name: "图片" },
  { id: "model", name: "模型" },
  { id: "font", name: "字体" },
  { id: "icon", name: "图标" },
];

const CAT_LABEL: Record<Asset["category"], string> = { image: "图片", model: "模型", font: "字体", icon: "图标" };

const ASSETS: Asset[] = [
  { id: "a1", name: "首页背景纹理", category: "image", format: "PNG", size: "2.4 MB", icon: "image", tint: "#A8B4F0" },
  { id: "a2", name: "空状态插画", category: "image", format: "SVG", size: "86 KB", icon: "image", tint: "#D8BFA8" },
  { id: "a3", name: "产品展示样机", category: "model", format: "GLB", size: "8.1 MB", icon: "cube", tint: "#9AD5BC" },
  { id: "a4", name: "低多边形座椅", category: "model", format: "GLB", size: "3.7 MB", icon: "cube", tint: "#E3A8C0" },
  { id: "a5", name: "Pally 正文字体", category: "font", format: "WOFF2", size: "142 KB", icon: "file-text", tint: "#A9BEDF" },
  { id: "a6", name: "等宽数字字体", category: "font", format: "WOFF2", size: "96 KB", icon: "file-text", tint: "#E0CE93" },
  { id: "a7", name: "kubai 图标集", category: "icon", format: "ICON", size: "2945 枚", icon: "sparkles", tint: "#5566C9" },
];

export function LibraryPage() {
  const category = signal<Category>("all");
  const visible = () => category() === "all" ? ASSETS : ASSETS.filter((a) => a.category === category());

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-col gap-3 border-b border-border px-6 py-4">
        <View class="flex flex-row items-center gap-3">
          <View class="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text class="text-lg font-semibold text-foreground">资源库</Text>
            <Text class="text-xs text-muted-foreground">图片、模型、字体与图标的统一集合。</Text>
          </View>
          <Badge variant="secondary">{ASSETS.length} 项资源</Badge>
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
        <Each of={visible()} key={(asset) => asset.id}>
          {(asset) => (
            <View
              role="button"
              accessibilityLabel={`使用资源 ${asset().name}`}
              onPress={() => toastManager.info("使用资源", `${asset().name} · 演示：未接入真实资源`)}
              class="w-[208px] cursor-pointer overflow-hidden rounded-xl border border-border bg-popover shadow-xs transition-shadow hover:shadow-md"
            >
              <View class="flex h-24 items-center justify-center" style={{ backgroundColor: asset().tint }}>
                <Icon name={asset().icon} size={32} color="#ffffff" />
              </View>
              <View class="flex flex-col gap-2 p-3">
                <Text class="text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>{asset().name}</Text>
                <View class="flex flex-row items-center gap-2">
                  <Badge variant="outline" size="sm">{CAT_LABEL[asset().category]}</Badge>
                  <Text class="text-[11px] text-muted-foreground">{asset().format}</Text>
                  <Text class="ml-auto text-[11px] text-muted-foreground">{asset().size}</Text>
                </View>
              </View>
            </View>
          )}
        </Each>
      </Scroll>
    </View>
  );
}

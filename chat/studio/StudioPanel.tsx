// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Dialog/Icon/Input/Select 与 ./data、./types
// [OUTPUT]: 导出 StudioPanel 书籍右栏「目录」分类面板
// [POS]: 书籍三栏右翼。叫「目录」，按文稿/音视/演练/展示四类安静收纳抽丝剥茧后生成的精华成果；不堆砌功能按钮墙，仅在栏头与分组旁留克制 `+` 弹窗按类生成。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { cn } from "../../components/ui/utils";
import { OUTPUT_CATEGORIES } from "./data";
import type { OutputCategory, StudioArtifact, StudioSkill } from "./types";

type CategoryFilter = "all" | OutputCategory;

const CATEGORY_FILTERS: { id: CategoryFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "doc", label: "文稿" },
  { id: "media", label: "音视" },
  { id: "practice", label: "演练" },
  { id: "visual", label: "展示" },
];

const CATEGORY_OPTIONS: SelectOption[] = OUTPUT_CATEGORIES.map((c) => ({ value: c.id, title: c.name }));

const KIND_ICON: Record<StudioArtifact["kind"], string> = {
  paper: "file-text",
  broadcast: "headphones",
  video: "video",
  reading: "book-open-check",
  vocabulary: "layers",
  speaking: "mic",
  slides: "presentation",
  board: "grid",
  image: "image",
};

const KIND_TAG: Record<StudioArtifact["kind"], string> = {
  paper: "简报",
  broadcast: "播客",
  video: "脚本",
  reading: "做题",
  vocabulary: "闪卡",
  speaking: "口语",
  slides: "PPT",
  board: "画板",
  image: "插画",
};

export function StudioPanel(props: {
  skills: StudioSkill[];
  artifacts: StudioArtifact[];
  activeArtifactId: string | null;
  checkedSourceCount: number;
  busy: boolean;
  onGenerate: (skill: StudioSkill, customTitle?: string) => void;
  onSelectArtifact: (id: string) => void;
  onCollapse: () => void;
}) {
  const filter = signal<CategoryFilter>("all");
  const createOpen = signal(false);
  const targetCat = signal<OutputCategory>("doc");
  const selectedSkillId = signal(props.skills[0].id);
  const customTitle = signal("");

  const skillsInCategory = (cat: OutputCategory) => props.skills.filter((s) => s.category === cat);
  const skillOptions = (): SelectOption[] =>
    skillsInCategory(targetCat()).map((s) => ({ value: s.id, title: s.name }));

  const openCreator = (cat: OutputCategory) => {
    targetCat.set(cat);
    const first = skillsInCategory(cat)[0] ?? props.skills[0];
    selectedSkillId.set(first.id);
    customTitle.set("");
    createOpen.set(true);
  };

  const switchCategory = (cat: OutputCategory) => {
    targetCat.set(cat);
    const first = skillsInCategory(cat)[0] ?? props.skills[0];
    selectedSkillId.set(first.id);
  };

  const confirmGenerate = () => {
    const skill = props.skills.find((s) => s.id === selectedSkillId()) ?? props.skills[0];
    props.onGenerate(skill, customTitle().trim() || undefined);
    customTitle.set("");
    createOpen.set(false);
  };

  const visibleCategories = () =>
    filter() === "all" ? OUTPUT_CATEGORIES : OUTPUT_CATEGORIES.filter((c) => c.id === filter());

  return (
    <Dialog open={createOpen()} onOpenChange={(open) => { if (!open) createOpen.set(false); }}>
      <View class="flex w-72 shrink-0 flex-col border-l border-border bg-muted/16">
        <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-3 py-2.5">
          <Text class="text-sm font-semibold text-foreground">目录</Text>
          <Text class="min-w-0 flex-1 text-[11px] tabular-nums text-muted-foreground">
            {props.artifacts.length}
          </Text>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={props.busy}
            accessibilityLabel="生成精华"
            onPress={() => {
              const cur = filter();
              openCreator(cur === "all" ? "doc" : cur);
            }}
          >
            <Icon name="plus" size={14} color={token("foreground")} />
          </Button>
          <Button size="icon-xs" variant="ghost" accessibilityLabel="收起目录栏" onPress={props.onCollapse}>
            <Icon name="panel-right" size={14} color={token("muted-foreground")} />
          </Button>
        </View>

        <View class="flex shrink-0 flex-row gap-0.5 border-b border-border/70 px-2 py-2">
          {CATEGORY_FILTERS.map((item) => (
            <Button
              size="xs"
              class="min-w-0 flex-1 px-1"
              variant={filter() === item.id ? "default" : "ghost"}
              onPress={() => filter.set(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </View>

        <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-4 p-3">
          {visibleCategories().map((cat) => {
            const list = () => props.artifacts.filter((a) => a.category === cat.id);
            return (
              <View class="flex flex-col gap-1.5">
                <View class="flex flex-row items-center gap-1.5 px-1">
                  <Icon name={cat.icon} size={13} color={token("muted-foreground")} />
                  <Text class="text-xs font-semibold text-foreground">{cat.name}</Text>
                  <Text class="text-[10px] tabular-nums text-muted-foreground">{list().length}</Text>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    class="ml-auto"
                    disabled={props.busy}
                    accessibilityLabel={`在${cat.name}生成`}
                    onPress={() => openCreator(cat.id)}
                  >
                    <Icon name="plus" size={12} color={token("muted-foreground")} />
                  </Button>
                </View>

                {list().length === 0 ? (
                  <View
                    role="button"
                    accessibilityLabel={`生成${cat.name}`}
                    onPress={() => { if (!props.busy) openCreator(cat.id); }}
                    class="flex cursor-pointer flex-row items-center justify-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2.5 hover:bg-accent/50"
                  >
                    <Icon name="plus" size={11} color={token("muted-foreground")} />
                    <Text class="text-[11px] text-muted-foreground">暂无{cat.name}</Text>
                  </View>
                ) : (
                  <Each of={list()} key={(a) => a.id}>
                    {(artifact) => (
                      <View
                        role="button"
                        accessibilityLabel={`打开目录 ${artifact().title}`}
                        onPress={() => props.onSelectArtifact(artifact().id)}
                        class={cn(
                          "flex cursor-pointer flex-row items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-colors",
                          artifact().id === props.activeArtifactId
                            ? "border-primary bg-accent"
                            : "border-border bg-popover hover:bg-accent/60",
                        )}
                      >
                        <View
                          class="flex size-7 shrink-0 items-center justify-center rounded-lg"
                          style={{ backgroundColor: artifact().colors[0] ?? "#E7E9F5" }}
                        >
                          <Icon name={KIND_ICON[artifact().kind] ?? "file-text"} size={14} color={token("foreground")} />
                        </View>
                        <View class="min-w-0 flex-1 flex-col gap-0.5">
                          <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                            {artifact().title}
                          </Text>
                          <View class="flex flex-row items-center gap-1.5">
                            <Badge variant="outline" size="sm">{KIND_TAG[artifact().kind]}</Badge>
                            <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                              {artifact().sourceCount} 文献 · {artifact().updatedAt}
                            </Text>
                          </View>
                        </View>
                      </View>
                    )}
                  </Each>
                )}
              </View>
            );
          })}
        </Scroll>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>浓缩精华到目录</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Select
            items={CATEGORY_OPTIONS}
            value={targetCat()}
            accessibilityLabel="选择目录分类"
            onChange={(v) => switchCategory((v as OutputCategory) ?? "doc")}
          />
          <Select
            items={skillOptions()}
            value={selectedSkillId()}
            accessibilityLabel="选择精华形态"
            onChange={(v) => selectedSkillId.set(v ?? skillOptions()[0]?.value ?? "paper")}
          />
          <Input
            placeholder="自定义标题（留空自动命名）"
            value={customTitle()}
            onChange={(t) => customTitle.set(t)}
          />
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={confirmGenerate}>基于 {props.checkedSourceCount} 份文献生成</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

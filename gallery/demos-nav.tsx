// [INPUT]: 依赖 ../components/ui 导航与展示组件与 nsgo 运行时
// [OUTPUT]: 导出导航类演示组件（标签/分段/面包屑/分页/表格/滚动/手风琴/折叠/工具栏/切换/计量/进度/日历/日期）
// [POS]: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../components/ui/accordion";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "../components/ui/breadcrumb";
import { Button } from "../components/ui/button";
import { Calendar } from "../components/ui/calendar";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../components/ui/collapsible";
import { DatePicker } from "../components/ui/date-picker";
import { Icon } from "../components/ui/icon";
import { Meter } from "../components/ui/meter";
import { PaginationNav } from "../components/ui/pagination";
import { Progress } from "../components/ui/progress";
import { Radio, RadioGroup } from "../components/ui/radio-group";
import { ScrollArea } from "../components/ui/scroll-area";
import { SegmentedControl, SegmentedControlItem } from "../components/ui/segmented-control";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { Tabs, TabsList, TabsPanel, TabsTab } from "../components/ui/tabs";
import { Toggle, ToggleGroup, ToggleGroupItem } from "../components/ui/toggle";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "../components/ui/toolbar";

export function TabsDemo() {
  const tab = signal("docs");
  const underline = signal("overview");
  return (
    <View class="flex-col gap-5">
      <Tabs value={tab()} onChange={(v) => tab.set(v)}>
        <TabsList>
          <TabsTab value="docs">文档</TabsTab>
          <TabsTab value="components">组件</TabsTab>
          <TabsTab value="chat">Chat</TabsTab>
        </TabsList>
        <TabsPanel value="docs">
          <Text class="text-sm text-muted-foreground">文档面板内容。</Text>
        </TabsPanel>
        <TabsPanel value="components">
          <Text class="text-sm text-muted-foreground">组件面板内容。</Text>
        </TabsPanel>
        <TabsPanel value="chat">
          <Text class="text-sm text-muted-foreground">Chat 面板内容。</Text>
        </TabsPanel>
      </Tabs>
      <Tabs value={underline()} onChange={(v) => underline.set(v)}>
        <TabsList variant="underline">
          <TabsTab value="overview">概览</TabsTab>
          <TabsTab value="specs">规格</TabsTab>
        </TabsList>
      </Tabs>
    </View>
  );
}

export function SegmentedDemo() {
  const v = signal("day");
  return (
    <View class="flex-col items-center gap-3">
      <SegmentedControl value={v()} onChange={(x) => v.set(x)}>
        <SegmentedControlItem value="day">日</SegmentedControlItem>
        <SegmentedControlItem value="week">周</SegmentedControlItem>
        <SegmentedControlItem value="month">月</SegmentedControlItem>
      </SegmentedControl>
      <Text class="text-xs text-muted-foreground">当前：{v()}</Text>
    </View>
  );
}

export function BreadcrumbDemo() {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink>首页</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbLink>组件</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbEllipsis />
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <BreadcrumbPage>Button</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

export function PaginationDemo() {
  const page = signal(5);
  return (
    <View class="w-full">
      <PaginationNav page={page()} totalPages={12} onChange={(p) => page.set(p)} />
    </View>
  );
}

const ROWS = [
  ["Ava Chen", "设计负责人", "在线"],
  ["Marco Ruiz", "工程师", "在线"],
  ["Nina Park", "产品经理", "休假"],
  ["Leo Fischer", "工程师", "在线"],
];

export function TableDemo() {
  return (
    <View class="w-full max-w-[480px]">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>成员</TableHead>
            <TableHead>角色</TableHead>
            <TableHead>状态</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map((r) => (
            <TableRow>
              <TableCell>{r[0]}</TableCell>
              <TableCell>{r[1]}</TableCell>
              <TableCell>{r[2]}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>共 4 人</TableCell>
            <TableCell />
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
      <TableCaption>团队成员一览</TableCaption>
    </View>
  );
}

export function ScrollAreaDemo() {
  const items = Array.from({ length: 12 }, (_, i) => `第 ${i + 1} 条记录`);
  return (
    <View class="h-36 w-56 overflow-hidden rounded-lg border border-border">
      <ScrollArea>
        <View class="flex-col gap-1 p-2">
          {items.map((t) => (
            <View class="rounded-md bg-muted/60 px-2.5 py-2">
              <Text class="text-sm text-foreground">{t}</Text>
            </View>
          ))}
        </View>
      </ScrollArea>
    </View>
  );
}

export function AccordionDemo() {
  const v = signal<string[]>(["a"]);
  return (
    <View class="w-64">
      <Accordion value={v()} onChange={(x) => v.set(x)}>
        <AccordionItem value="a">
          <AccordionTrigger>什么是设计令牌？</AccordionTrigger>
          <AccordionContent>
            <Text class="text-sm text-muted-foreground">一组命名的颜色、间距与圆角值，供所有组件引用。</Text>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="b">
          <AccordionTrigger>如何切换深色模式？</AccordionTrigger>
          <AccordionContent>
            <Text class="text-sm text-muted-foreground">令牌分浅色与深色两套，组件自动跟随当前外观。</Text>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="c">
          <AccordionTrigger>组件支持哪些尺寸？</AccordionTrigger>
          <AccordionContent>
            <Text class="text-sm text-muted-foreground">小、默认、大三档，高低与内边距同步缩放。</Text>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </View>
  );
}

export function CollapsibleDemo() {
  const open = signal(false);
  return (
    <View class="w-60">
      <Collapsible open={open()} onOpenChange={(v) => open.set(v)}>
        <CollapsibleTrigger>
          <View class="flex flex-row items-center gap-2 py-1">
            <Button size="sm" variant="outline" onPress={() => open.set(!open())}>{open() ? "收起详情" : "展开详情"}</Button>
          </View>
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <Text class="text-sm text-muted-foreground">折叠面板内的内容，展开后占位可见。</Text>
        </CollapsiblePanel>
      </Collapsible>
    </View>
  );
}

export function ToolbarDemo() {
  const bold = signal(true);
  const italic = signal(false);
  const align = signal("left");
  return (
    <Toolbar>
      <ToolbarGroup>
        <ToolbarButton icon="bold" pressed={bold()} onPressedChange={(v) => bold.set(v)} accessibilityLabel="加粗" />
        <ToolbarButton icon="italic" pressed={italic()} onPressedChange={(v) => italic.set(v)} accessibilityLabel="斜体" />
        <ToolbarButton icon="underline" accessibilityLabel="下划线" />
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup>
        <RadioGroup value={align()} onChange={(x) => align.set(x)} class="flex flex-row gap-1">
          <Radio value="left" accessibilityLabel="左对齐" />
          <Radio value="center" accessibilityLabel="居中" />
          <Radio value="right" accessibilityLabel="右对齐" />
        </RadioGroup>
      </ToolbarGroup>
    </Toolbar>
  );
}

export function ToggleDemo() {
  const fav = signal(false);
  return (
    <View class="flex-row flex-wrap items-center justify-center gap-2">
      <Toggle pressed={fav()} onPressedChange={(v) => fav.set(v)} icon="heart" accessibilityLabel="收藏" />
      <Toggle variant="outline" icon="star" accessibilityLabel="星标" />
      <Toggle size="sm" icon="pin" accessibilityLabel="固定" />
      <Toggle size="lg" variant="outline" icon="bookmark" accessibilityLabel="书签" />
    </View>
  );
}

export function ToggleGroupDemo() {
  const vals = signal<string[]>(["bold"]);
  return (
    <View class="flex-col items-center gap-2">
      <ToggleGroup value={vals()} multiple onChange={(x) => vals.set(x)}>
        <ToggleGroupItem value="bold" variant="outline" icon="bold" accessibilityLabel="加粗" />
        <ToggleGroupItem value="italic" variant="outline" icon="italic" accessibilityLabel="斜体" />
        <ToggleGroupItem value="underline" variant="outline" icon="underline" accessibilityLabel="下划线" />
      </ToggleGroup>
      <Text class="text-xs text-muted-foreground">已选：{vals().join(", ") || "无"}</Text>
    </View>
  );
}

export function MeterDemo() {
  const v = signal(72);
  return (
    <View class="w-60 flex-col gap-2">
      <Meter value={v()} max={100} />
      <View class="flex flex-row items-center gap-2">
        <Button size="xs" variant="outline" onPress={() => v.set(Math.max(0, v() - 12))}>−12</Button>
        <Button size="xs" variant="outline" onPress={() => v.set(Math.min(100, v() + 12))}>+12</Button>
        <Text class="text-xs tabular-nums text-muted-foreground">{v()} / 100</Text>
      </View>
    </View>
  );
}

export function ProgressDemo() {
  const v = signal(45);
  return (
    <View class="w-60 flex-col gap-3">
      <Progress value={v()} max={100} />
      <View class="flex flex-row items-center gap-2">
        <Button size="xs" variant="outline" onPress={() => v.set(Math.max(0, v() - 15))}>−15</Button>
        <Button size="xs" variant="outline" onPress={() => v.set(Math.min(100, v() + 15))}>+15</Button>
        <Text class="text-xs tabular-nums text-muted-foreground">{v()}%</Text>
      </View>
    </View>
  );
}

export function CalendarDemo() {
  const today = new Date();
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const v = signal<string | null>(iso(today));
  return (
    <View class="flex-col items-center gap-2">
      <Calendar value={v()} onChange={(x) => v.set(typeof x === "string" ? x : null)} />
      <Text class="text-xs text-muted-foreground">已选：{v() ?? "未选"}</Text>
    </View>
  );
}

export function DatePickerDemo() {
  const v = signal<string | null>(null);
  return (
    <View class="w-56 flex-col gap-2">
      <DatePicker value={v()} placeholder="选择日期" onChange={(x) => v.set(typeof x === "string" ? x : null)} cleanable />
      <Text class="text-xs text-muted-foreground">已选：{v() ?? "未选"}</Text>
    </View>
  );
}

export function NavIconsHint() {
  return (
    <View class="flex-row items-center gap-2">
      <Icon name="house" size={16} color="#262626" />
      <Text class="text-xs text-muted-foreground">工具栏用图标占位演示</Text>
    </View>
  );
}

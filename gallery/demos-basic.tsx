// [INPUT]: 依赖 ../components/ui 基础组件与 nsgo 运行时
// [OUTPUT]: 导出基础类演示组件（Button/Badge/Avatar/Separator/Skeleton/Spinner/Kbd/Label/Input/Textarea/Card/Alert/Empty/Frame/Group）
// [POS]: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../components/ui/alert";
import { Avatar, AvatarGroup, AvatarGroupCount } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "../components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Frame, FrameDescription, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "../components/ui/frame";
import { Group } from "../components/ui/group";
import { Input } from "../components/ui/input";
import { Kbd, KbdGroup } from "../components/ui/kbd";
import { Label } from "../components/ui/label";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import { Spinner } from "../components/ui/spinner";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";

export function ButtonDemo(props: Record<string, unknown>) {
  const loading = signal(false);
  return (
    <View class="flex-row flex-wrap items-center justify-center gap-2">
      <Button class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("默认按钮", "演示：点击已响应")}>默认</Button>
      <Button variant="secondary" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("次级按钮", "演示：点击已响应")}>次级</Button>
      <Button variant="outline" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("描边按钮", "演示：点击已响应")}>描边</Button>
      <Button variant="ghost" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("幽灵按钮", "演示：点击已响应")}>幽灵</Button>
      <Button
        variant="default"
        class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`}
        loading={loading()}
        onPress={() => {
          loading.set(true);
          setTimeout(() => loading.set(false), 1400);
        }}
      >
        {loading() ? "提交中" : "加载"}
      </Button>
      <Button variant="destructive" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("已删除", "演示：未删除真实数据")}>删除</Button>
      <Button variant="link" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("链接样式", "演示：点击已响应")}>链接样式</Button>
      <Button icon="plus" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.success("已新建", "演示：未创建真实数据")}>新建</Button>
      <Button variant="outline" icon="download" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.success("已导出", "演示：未生成真实文件")}>导出</Button>
      <Button variant="destructive" icon="trash-2" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} onPress={() => toastManager.info("已删除", "演示：未删除真实数据")}>删除</Button>
      <Button icon="search" size="icon" class={`active:scale-[${String(props.pressScale ?? 0.95)}] duration-[${String(props.durationMs ?? 150)}ms]`} accessibilityLabel="搜索" onPress={() => toastManager.info("搜索", "演示：点击已响应")} />
    </View>
  );
}

export function BadgeDemo() {
  return (
    <View class="flex-row flex-wrap items-center justify-center gap-2">
      <Badge>默认</Badge>
      <Badge variant="secondary">次级</Badge>
      <Badge variant="outline">描边</Badge>
      <Badge variant="success">成功</Badge>
      <Badge variant="warning">警告</Badge>
      <Badge variant="error">错误</Badge>
      <Badge variant="info">信息</Badge>
      <Badge variant="destructive">危险</Badge>
      <Badge size="lg">大号 12</Badge>
      <Badge size="sm">小号</Badge>
    </View>
  );
}

export function AvatarDemo() {
  return (
    <View class="flex-col items-center gap-3">
      <View class="flex-row items-center gap-3">
        <Avatar size={32} name="Casey" fallback="C" />
        <Avatar size={40} name="Mara" fallback="M" />
        <Avatar size={48} name="Jonas" fallback="J" />
      </View>
      <AvatarGroup>
        <Avatar size={32} name="Casey" fallback="C" />
        <Avatar size={32} name="Mara" fallback="M" />
        <Avatar size={32} name="Jonas" fallback="J" />
        <AvatarGroupCount size={32}>+9</AvatarGroupCount>
      </AvatarGroup>
    </View>
  );
}

export function SeparatorDemo() {
  return (
    <View class="w-56">
      <Text class="text-sm text-foreground">第一段内容</Text>
      <Separator class="my-3" />
      <Text class="text-sm text-foreground">第二段内容</Text>
      <View class="mt-3 flex h-10 flex-row items-center gap-3">
        <Text class="text-sm text-muted-foreground">左</Text>
        <Separator orientation="vertical" />
        <Text class="text-sm text-muted-foreground">右</Text>
      </View>
    </View>
  );
}

export function SkeletonDemo() {
  return (
    <View class="w-56 flex-col gap-3">
      <View class="flex flex-row items-center gap-3">
        <Skeleton class="size-10 rounded-full" phase={0} />
        <View class="flex flex-1 flex-col gap-2">
          <Skeleton class="h-3.5 w-32" phase={0.02} />
          <Skeleton class="h-3.5 w-48" phase={0.04} />
        </View>
      </View>
      <Skeleton class="h-24 w-full rounded-xl" phase={0.06} />
    </View>
  );
}

export function SpinnerDemo() {
  return (
    <View class="flex-row items-center justify-center gap-5">
      <Spinner size={16} />
      <Spinner size={24} />
      <Spinner size={32} />
      <Button loading onPress={() => {}}>处理中</Button>
    </View>
  );
}

export function KbdDemo() {
  return (
    <View class="flex-col items-center gap-3">
      <View class="flex flex-row items-center gap-2">
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
        <Text class="text-sm text-muted-foreground">打开命令面板</Text>
      </View>
      <View class="flex flex-row items-center gap-2">
        <KbdGroup>
          <Kbd>Ctrl</Kbd>
          <Kbd>C</Kbd>
        </KbdGroup>
        <Text class="text-sm text-muted-foreground">复制</Text>
      </View>
    </View>
  );
}

export function LabelDemo() {
  const agree = signal(false);
  return (
    <View class="flex-col gap-2">
      <Label>用户名</Label>
      <Label class="text-muted-foreground">次级标签</Label>
      <View class="flex flex-row items-center gap-2">
        <View
          role="checkbox"
          accessibilityState={{ checked: agree() }}
          onPress={() => agree.set(!agree())}
          class={cn("size-4 items-center justify-center rounded border border-input", agree() ? "bg-primary" : "bg-background")}
        >
          {agree() ? <Text class="text-[10px] text-primary-foreground">✓</Text> : null}
        </View>
        <Label>同意条款</Label>
      </View>
    </View>
  );
}

export function InputDemo() {
  const text = signal("");
  const invalid = signal(false);
  return (
    <View class="w-60 flex-col gap-3">
      <Input placeholder="请输入名称" value={text()} onChange={(t) => text.set(t)} />
      <Input placeholder="必填项（留空提交标红）" invalid={invalid()} onChange={(t) => invalid.set(t.trim() === "")} />
      <View class="flex flex-row gap-2">
        <Button size="sm" variant="outline" onPress={() => invalid.set(text().trim() === "")}>校验</Button>
        <Text class="self-center text-xs text-muted-foreground">当前：{text() || "（空）"}</Text>
      </View>
    </View>
  );
}

export function TextareaDemo() {
  const text = signal("");
  return (
    <View class="w-64">
      <Textarea placeholder="写点什么…" value={text()} onChange={(t) => text.set(t)} />
    </View>
  );
}

export function CardDemo() {
  return (
    <Card class="w-64">
      <CardHeader>
        <View class="flex flex-col gap-1.5">
          <CardTitle>团队成员</CardTitle>
          <CardDescription>共 12 人 · 3 人在线</CardDescription>
        </View>
        <CardAction>
          <Badge variant="success">在线</Badge>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <Text class="text-sm text-muted-foreground">卡片主体区域，放置说明文字或次级内容。</Text>
      </CardPanel>
      <CardFooter class="border-t border-border bg-muted/40 py-3">
        <Text class="text-xs text-muted-foreground">页脚区</Text>
      </CardFooter>
    </Card>
  );
}

export function AlertDemo() {
  return (
    <View class="w-72 flex-col gap-2">
      <Alert variant="success">
        <AlertTitle>保存成功</AlertTitle>
        <AlertDescription>修改已同步到云端。</AlertDescription>
      </Alert>
      <Alert variant="warning">
        <AlertTitle>配额提醒</AlertTitle>
        <AlertDescription>本月用量已达 80%。</AlertDescription>
        <AlertAction>
          <Button size="xs" variant="outline" onPress={() => toastManager.info("升级专业版", "演示：未接付费")}>升级</Button>
        </AlertAction>
      </Alert>
    </View>
  );
}

export function EmptyDemo() {
  return (
    <Empty class="min-h-0 py-2">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Text class="text-base text-foreground">▦</Text>
        </EmptyMedia>
        <EmptyTitle>暂无项目</EmptyTitle>
        <EmptyDescription>创建第一个项目后会显示在这里。</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" onPress={() => toastManager.success("已新建项目", "演示：未创建真实数据")}>新建项目</Button>
      </EmptyContent>
    </Empty>
  );
}

export function FrameDemo() {
  return (
    <Frame class="w-64">
      <FramePanel>
        <FrameHeader class="px-0 py-0 pb-2">
          <FrameTitle>框中框</FrameTitle>
          <FrameDescription>外层衬底、内层白面。</FrameDescription>
        </FrameHeader>
        <Text class="text-sm text-muted-foreground">面板内容区。</Text>
        <FrameFooter class="px-0 py-0 pt-2">
          <Text class="text-xs text-muted-foreground">页脚</Text>
        </FrameFooter>
      </FramePanel>
    </Frame>
  );
}

export function GroupDemo() {
  return (
    <Group>
      <Button variant="outline" class="rounded-r-none border-r-0" onPress={() => toastManager.info("前项", "演示：点击已响应")}>前项</Button>
      <Button variant="outline" class="rounded-l-none border-l-0" onPress={() => toastManager.info("后项", "演示：点击已响应")}>后项</Button>
    </Group>
  );
}

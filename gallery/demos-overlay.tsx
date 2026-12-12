// [INPUT]: 依赖 ../components/ui 浮层组件与 nsgo 运行时
// [OUTPUT]: 导出浮层类演示组件（对话框/确认框/抽屉/侧滑/气泡/提示/悬停卡/菜单/右键/命令/通知/侧栏）
// [POS]: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button, ButtonFace } from "../components/ui/button";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../components/ui/alert-dialog";
import { CommandDialog } from "../components/ui/command";
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
} from "../components/ui/context-menu";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "../components/ui/dialog";
import {
  Drawer,
  DrawerDescription,
  DrawerClose,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from "../components/ui/drawer";
import { Icon } from "../components/ui/icon";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
} from "../components/ui/menu";
import { Popover, PopoverDescription, PopoverTitle } from "../components/ui/popover";
import { PreviewCard } from "../components/ui/preview-card";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "../components/ui/sheet";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  SidebarUserMenu,
  useSidebar,
} from "../components/ui/sidebar";
import { toastManager } from "../components/ui/toast";
import { Tooltip } from "../components/ui/tooltip";
import { token } from "nsgo";

export function DialogDemo() {
  return (
    <Dialog>
      <DialogTrigger variant="outline">打开对话框</DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>编辑项目</DialogTitle>
          <DialogDescription>修改项目名称与描述，完成后点保存。</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <Text class="text-sm text-muted-foreground">此处为表单区，字段由调用方排版。</Text>
        </DialogPanel>
        <DialogFooter>
          <DialogClose variant="outline">取消</DialogClose>
          <DialogClose>保存</DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function AlertDialogDemo() {
  const deleted = signal(false);
  return (
    <View class="flex-col items-center gap-2">
      <AlertDialog>
        <AlertDialogTrigger variant="destructive-outline">删除项目</AlertDialogTrigger>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>确定要删除吗？</AlertDialogTitle>
            <AlertDialogDescription>删除后无法恢复，此操作不可撤销。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose variant="outline">取消</AlertDialogClose>
            <AlertDialogClose
              variant="destructive"
              onPress={() => deleted.set(true)}
            >
              删除
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
      {deleted() ? <Text class="text-xs text-muted-foreground">已删除（演示态）</Text> : null}
    </View>
  );
}

export function DrawerDemo() {
  return (
    <Drawer>
      <DrawerTrigger variant="outline">打开抽屉</DrawerTrigger>
      <DrawerPopup>
        <DrawerHeader>
          <DrawerTitle>分享链接</DrawerTitle>
          <DrawerDescription>把链接发给协作成员即可查看。</DrawerDescription>
        </DrawerHeader>
        <DrawerPanel>
          <Text class="text-sm text-muted-foreground">抽屉内容区，可放列表或表单。</Text>
        </DrawerPanel>
        <DrawerFooter>
          <DrawerClose variant="outline">关闭</DrawerClose>
          <DrawerClose>复制链接</DrawerClose>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  );
}

export function SheetDemo() {
  return (
    <Sheet>
      <SheetTrigger variant="outline">打开侧栏面板</SheetTrigger>
      <SheetPopup side="right">
        <SheetHeader>
          <SheetTitle>通知设置</SheetTitle>
          <SheetDescription>选择接收通知的方式。</SheetDescription>
        </SheetHeader>
        <SheetPanel>
          <Text class="text-sm text-muted-foreground">面板内容区。</Text>
        </SheetPanel>
        <SheetFooter>
          <SheetClose variant="outline">取消</SheetClose>
          <SheetClose>保存</SheetClose>
        </SheetFooter>
      </SheetPopup>
    </Sheet>
  );
}

export function PopoverDemo() {
  return (
    <Popover
      trigger={
        <ButtonFace variant="outline">
          <Icon name="user" size={16} color={token("foreground")} />
          查看资料
        </ButtonFace>
      }
    >
      <View class="flex flex-row items-center gap-3">
        <Avatar size={40} name="Casey" fallback="C" />
        <View class="flex flex-col gap-0.5">
          <PopoverTitle>Casey</PopoverTitle>
          <PopoverDescription>设计负责人 · 在线</PopoverDescription>
        </View>
      </View>
      <Text class="text-sm text-muted-foreground">浮层卡内容，内边距 16px。</Text>
    </Popover>
  );
}

export function TooltipDemo() {
  return <Tooltip content="这是一个提示" trigger={<Button variant="outline" size="sm">悬停查看</Button>} />;
}

export function PreviewCardDemo() {
  return (
    <PreviewCard
      trigger={
        <Button variant="link" class="px-0">
          @Casey
        </Button>
      }
    >
      <View class="flex flex-row items-center gap-3">
        <Avatar size={40} name="Casey" fallback="C" />
        <View class="flex flex-col gap-0.5">
          <Text class="text-sm font-medium text-popover-foreground">Casey</Text>
          <Text class="text-xs text-muted-foreground">设计负责人</Text>
        </View>
      </View>
      <Text class="text-sm text-muted-foreground">悬停预览卡，延迟 400ms 打开。</Text>
    </PreviewCard>
  );
}

export function MenuDemo() {
  const dark = signal(false);
  const density = signal("comfortable");
  return (
    <Menu
      trigger={
        <ButtonFace variant="outline">
          更多操作
          <Icon name="chevron-down" size={16} color={token("foreground")} />
        </ButtonFace>
      }
    >
      <MenuGroup>
        <MenuGroupLabel>文件</MenuGroupLabel>
        <MenuItem icon="file-text" onSelect={() => toastManager.success("已新建文档", "演示：未创建真实文档")}>新建文档</MenuItem>
        <MenuItem icon="copy" onSelect={() => toastManager.success("已复制", "演示：未写入真实剪贴板")}>
          <View class="flex flex-1 flex-row items-center justify-between">
            <Text class="text-sm text-foreground">复制</Text>
            <MenuShortcut>⌘C</MenuShortcut>
          </View>
        </MenuItem>
        <MenuItem icon="download" onSelect={() => toastManager.success("已导出", "演示：未生成真实文件")}>导出</MenuItem>
      </MenuGroup>
      <MenuSeparator />
      <MenuCheckboxItem checked={dark()} onSelect={() => dark.set(!dark())}>深色模式</MenuCheckboxItem>
      <MenuRadioGroup value={density()} onChange={(v) => density.set(v)}>
        <MenuGroupLabel>密度</MenuGroupLabel>
        <MenuRadioItem value="comfortable">舒适</MenuRadioItem>
        <MenuRadioItem value="compact">紧凑</MenuRadioItem>
      </MenuRadioGroup>
      <MenuSeparator />
      <MenuItem variant="destructive" icon="trash-2" onSelect={() => toastManager.info("已删除", "演示：未删除真实数据")}>删除</MenuItem>
    </Menu>
  );
}

export function ContextMenuDemo() {
  return (
    <ContextMenu
      trigger={
        <View class="h-20 w-52 items-center justify-center rounded-lg border border-dashed border-border bg-muted/40">
          <Text class="text-sm text-muted-foreground">右键点我</Text>
        </View>
      }
    >
      <ContextMenuItem icon="copy" onSelect={() => toastManager.success("已复制", "演示：未写入真实剪贴板")}>复制</ContextMenuItem>
      <ContextMenuItem icon="pencil" onSelect={() => toastManager.success("已重命名", "演示：未改真实名称")}>
          <View class="flex flex-1 flex-row items-center justify-between">
            <Text class="text-sm text-foreground">重命名</Text>
            <ContextMenuShortcut>⌘R</ContextMenuShortcut>
          </View>
        </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" icon="trash-2" onSelect={() => toastManager.info("已删除", "演示：未删除真实数据")}>删除</ContextMenuItem>
    </ContextMenu>
  );
}

const COMMAND_ITEMS = [
  { id: "new", label: "新建文档", shortcut: "⌘N", icon: "file-text", group: "文件" },
  { id: "open", label: "打开项目", shortcut: "⌘O", icon: "folder", group: "文件" },
  { id: "chat", label: "打开 Chat", shortcut: "⌘J", icon: "message-circle", group: "导航" },
  { id: "theme", label: "切换主题", icon: "sun", group: "导航" },
  { id: "settings", label: "设置", shortcut: "⌘,", icon: "settings", group: "导航" },
];

export function CommandDemo() {
  return (
    <CommandDialog
      items={COMMAND_ITEMS}
      placeholder="输入命令或搜索…"
      shortcut={false}
      onSelect={(id) => {
        const item = COMMAND_ITEMS.find((i) => i.id === id);
        toastManager.success(item?.label ?? id, "演示：命令已触发");
      }}
    />
  );
}

export function ToastDemo() {
  return (
    <View class="flex flex-row flex-wrap items-center justify-center gap-2">
      <Button variant="outline" size="sm" onPress={() => toastManager.success("保存成功", "修改已同步到云端")}>成功</Button>
      <Button variant="outline" size="sm" onPress={() => toastManager.error("保存失败", "网络异常，请重试")}>错误</Button>
      <Button variant="outline" size="sm" onPress={() => toastManager.info("新版本可用", "点此查看更新内容")}>信息</Button>
      <Button variant="outline" size="sm" onPress={() => toastManager.add({ title: "已撤销", actionLabel: "撤销", type: "plain" })}>带动作</Button>
    </View>
  );
}

export function SidebarDemo() {
  return (
    <View class="min-h-0 w-full flex-1 overflow-hidden rounded-lg border border-border">
      <SidebarProvider>
        <SidebarDemoBody />
      </SidebarProvider>
    </View>
  );
}

function SidebarDemoBody() {
  const active = signal("inbox");
  const { collapsed } = useSidebar();
  return (
    <>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <View class="flex flex-row items-center gap-2 px-2 py-1">
              {collapsed() ? null : (
                <>
                  <Avatar size={24} name="Pally" fallback="P" />
                  <Text class="min-w-0 flex-1 text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                    Pally
                  </Text>
                </>
              )}
              <SidebarTrigger />
            </View>
          </SidebarHeader>
          <SidebarSeparator />
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>导航</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton icon="house" label="首页" isActive={active() === "inbox"} onPress={() => active.set("inbox")} />
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton icon="message-circle" label="Chat" onPress={() => active.set("chat")} />
                    <SidebarMenuBadge>3</SidebarMenuBadge>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton icon="settings" label="设置" onPress={() => active.set("settings")} />
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>
            <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
              <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：未接真实账户体系")}>个人资料</MenuItem>
              <MenuItem icon="settings" onSelect={() => toastManager.info("设置", "演示：未接真实设置")}>设置</MenuItem>
              <MenuItem icon="bell" onSelect={() => toastManager.info("通知", "演示：暂无新通知")}>通知</MenuItem>
              <MenuSeparator />
              <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未结束真实会话")}>退出登录</MenuItem>
            </SidebarUserMenu>
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <View class="flex flex-1 flex-col items-center justify-center gap-2 p-4">
            <Badge variant="secondary">主内容区</Badge>
            <Text class="text-sm text-muted-foreground">点侧栏右上角图标折叠/展开，折叠后图标水平居中。</Text>
          </View>
        </SidebarInset>
    </>
  );
}

export function SidebarUserMenuDemo() {
  return (
    <View class="w-60 overflow-hidden rounded-lg border border-border">
      <SidebarProvider>
        <SidebarUserMenuDemoBody />
      </SidebarProvider>
    </View>
  );
}

function SidebarUserMenuDemoBody() {
  const { collapsed } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <View class="flex flex-row items-center gap-2 px-2 py-1">
          {collapsed() ? null : (
            <Text class="min-w-0 flex-1 text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
              Pally
            </Text>
          )}
          <SidebarTrigger />
        </View>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>导航</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton icon="house" label="首页" isActive />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
          <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：未接真实账户体系")}>个人资料</MenuItem>
          <MenuItem icon="settings" onSelect={() => toastManager.info("设置", "演示：未接真实设置")}>设置</MenuItem>
          <MenuSeparator />
          <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未结束真实会话")}>退出登录</MenuItem>
        </SidebarUserMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

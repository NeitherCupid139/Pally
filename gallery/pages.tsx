// [INPUT]: 依赖 ../components/ui 的表单、展示与 Sidebar 组件、../chat/ChatApp 与 nsgo 运行时
// [OUTPUT]: 导出 SettingsPage 整页演示组件与 ChatApp 再导出
// [POS]: 画廊“页面”段的组合页。设置页与 Chat 会话页均以 Sidebar 组件搭侧边栏壳（菜单切换、底部头像菜单、折叠只留图标），非单组件演示。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Button } from "../components/ui/button";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "../components/ui/input-group";
import { Label } from "../components/ui/label";
import { MenuItem, MenuSeparator } from "../components/ui/menu";
import { Radio, RadioGroup } from "../components/ui/radio-group";
import { Separator } from "../components/ui/separator";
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
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  SidebarUserMenu,
  useSidebar,
} from "../components/ui/sidebar";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";

export { ChatApp } from "../chat/ChatApp";

const SETTINGS_NAV = [
  { id: "profile", label: "个人资料", icon: "user" },
  { id: "notify", label: "通知", icon: "bell" },
  { id: "security", label: "安全", icon: "lock" },
  { id: "appearance", label: "外观", icon: "palette" },
];

export function SettingsPage() {
  return (
    <SidebarProvider>
      <SettingsBody />
    </SidebarProvider>
  );
}

function SettingsBody() {
  const tab = signal("profile");
  const name = signal("Casey");
  const bio = signal("设计负责人，关注设计系统与动效规范。");
  const emailNotify = signal(true);
  const pushNotify = signal(false);
  const theme = signal("system");
  const { collapsed } = useSidebar();
  return (
    <>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <View class="flex flex-row items-center gap-2 px-2 py-1">
            {collapsed() ? null : (
              <Text class="min-w-0 flex-1 text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                设置
              </Text>
            )}
            <SidebarTrigger />
          </View>
        </SidebarHeader>
        <SidebarSeparator />
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>偏好</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {SETTINGS_NAV.map((n) => (
                  <SidebarMenuItem>
                    <SidebarMenuButton icon={n.icon} label={n.label} isActive={tab() === n.id} onPress={() => tab.set(n.id)} />
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
            <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：已在设置页")}>个人资料</MenuItem>
            <MenuItem icon="bell" onSelect={() => tab.set("notify")}>通知设置</MenuItem>
            <MenuSeparator />
            <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未接真实账户体系")}>退出登录</MenuItem>
          </SidebarUserMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
      <View class="min-w-0 flex-1 flex-col gap-5 overflow-hidden p-6">
        <View class="flex flex-col gap-1">
          <Text class="text-lg font-semibold text-foreground">设置</Text>
          <Text class="text-sm text-muted-foreground">管理账号资料与偏好，本页由表单组件拼装。</Text>
        </View>
        <Separator />
        <View class="flex flex-row items-center gap-4">
          <Avatar size={56} name="Casey" fallback="C" />
          <View class="flex flex-col gap-1.5">
            <Text class="text-sm font-medium text-foreground">头像</Text>
            <View class="flex flex-row gap-2">
              <Button size="sm" variant="outline" onPress={() => toastManager.info("更换头像", "演示：未接真实上传")}>更换</Button>
              <Button size="sm" variant="ghost" onPress={() => toastManager.info("移除头像", "演示：未接真实删除")}>移除</Button>
            </View>
          </View>
        </View>
        <View class="flex max-w-md flex-col gap-4">
          <Field>
            <FieldLabel>名称</FieldLabel>
            <InputGroup>
              <InputGroupInput placeholder="你的名字" value={name()} onChange={(t) => name.set(t)} />
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel>邮箱</FieldLabel>
            <InputGroup>
              <InputGroupInput placeholder="you@example.com" value="casey@pally.app" />
              <InputGroupAddon align="inline-end">
                <InputGroupText>@pally.app</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription>用于登录与通知，变更后需验证。</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>简介</FieldLabel>
            <Textarea value={bio()} onChange={(t) => bio.set(t)} />
          </Field>
        </View>
        <Separator />
        <View class="flex max-w-md flex-col gap-3">
          <Text class="text-sm font-medium text-foreground">通知</Text>
          <View class="flex flex-row items-center justify-between">
            <Label>邮件通知</Label>
            <Switch checked={emailNotify()} onChange={(v) => emailNotify.set(v)} />
          </View>
          <View class="flex flex-row items-center justify-between">
            <Label>推送通知</Label>
            <Switch checked={pushNotify()} onChange={(v) => pushNotify.set(v)} />
          </View>
        </View>
        <Separator />
        <View class="flex flex-col gap-2.5">
          <Text class="text-sm font-medium text-foreground">外观主题</Text>
          <RadioGroup value={theme()} onChange={(v) => theme.set(v)}>
            <Radio value="light" label="浅色" />
            <Radio value="dark" label="深色" />
            <Radio value="system" label="跟随系统" />
          </RadioGroup>
        </View>
        <View class="flex flex-row gap-2">
          <Button onPress={() => toastManager.success("已保存", "设置已同步到云端")}>保存更改</Button>
          <Button variant="outline" onPress={() => {
            name.set("Casey");
            bio.set("设计负责人，关注设计系统与动效规范。");
            emailNotify.set(true);
            pushNotify.set(false);
            theme.set("system");
            toastManager.info("已取消", "未保存的更改已丢弃");
          }}>取消</Button>
        </View>
      </View>
      </SidebarInset>
    </>
  );
}

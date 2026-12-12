// [INPUT]: 依赖 ../components/ui 的表单、展示与 Sidebar 组件、../chat/ChatApp 与 nsgo 运行时
// [OUTPUT]: 导出 SettingsPage 整页演示组件与 ChatApp 再导出
// [POS]: 画廊“页面”段的组合页。设置页与 Chat 会话页均以 Sidebar 组件搭侧边栏壳（菜单切换、底部头像菜单、折叠只留图标），非单组件演示。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, setColorScheme, signal, Text, View } from "nsgo";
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
  { id: "profile", label: "个人资料", icon: "user", desc: "管理账号资料与偏好。" },
  { id: "notify", label: "通知", icon: "bell", desc: "控制邮件与设备推送。" },
  { id: "security", label: "安全", icon: "lock", desc: "密码、两步验证与登录设备。" },
  { id: "appearance", label: "外观", icon: "palette", desc: "界面主题即时生效于整个画廊。" },
];

const DEVICES = [
  { name: "MacBook Pro", meta: "上海 · 刚刚活跃", current: true },
  { name: "iPhone 15", meta: "上海 · 2 小时前活跃", current: false },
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
  const curPwd = signal("");
  const newPwd = signal("");
  const confirmPwd = signal("");
  const twoFactor = signal(true);
  const theme = signal<"light" | "dark" | "system">(colorScheme());
  const tabLabel = () => SETTINGS_NAV.find((n) => n.id === tab())?.label ?? "设置";
  const tabDesc = () => SETTINGS_NAV.find((n) => n.id === tab())?.desc ?? "";
  const savePassword = () => {
    if (!curPwd() || !newPwd()) {
      toastManager.error("更新失败", "请填写完整密码");
      return;
    }
    if (newPwd() !== confirmPwd()) {
      toastManager.error("更新失败", "两次输入的新密码不一致");
      return;
    }
    curPwd.set("");
    newPwd.set("");
    confirmPwd.set("");
    toastManager.success("密码已更新", "其他设备将需要重新登录");
  };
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
          <Text class="text-lg font-semibold text-foreground">{tabLabel()}</Text>
          <Text class="text-sm text-muted-foreground">{tabDesc()}</Text>
        </View>
        <Separator />
        {tab() === "profile" ? (
        <View class="flex flex-col gap-5">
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
        <View class="flex flex-row gap-2">
          <Button onPress={() => toastManager.success("已保存", "设置已同步到云端")}>保存更改</Button>
          <Button variant="outline" onPress={() => {
            name.set("Casey");
            bio.set("设计负责人，关注设计系统与动效规范。");
            emailNotify.set(true);
            pushNotify.set(false);
            toastManager.info("已取消", "未保存的更改已丢弃");
          }}>取消</Button>
        </View>
        </View>
        ) : tab() === "notify" ? (
        <View class="flex max-w-md flex-col gap-3">
          <View class="flex flex-row items-center justify-between">
            <View class="flex flex-col gap-0.5">
              <Label>邮件通知</Label>
              <Text class="text-xs text-muted-foreground">账单、提醒与周报发到邮箱</Text>
            </View>
            <Switch checked={emailNotify()} onChange={(v) => emailNotify.set(v)} />
          </View>
          <View class="flex flex-row items-center justify-between">
            <View class="flex flex-col gap-0.5">
              <Label>推送通知</Label>
              <Text class="text-xs text-muted-foreground">实时推送到当前设备</Text>
            </View>
            <Switch checked={pushNotify()} onChange={(v) => pushNotify.set(v)} />
          </View>
        </View>
        ) : tab() === "security" ? (
        <View class="flex max-w-md flex-col gap-4">
          <Field>
            <FieldLabel>当前密码</FieldLabel>
            <InputGroup>
              <InputGroupInput masked placeholder="输入当前密码" value={curPwd()} onChange={(t) => curPwd.set(t)} />
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel>新密码</FieldLabel>
            <InputGroup>
              <InputGroupInput masked placeholder="输入新密码" value={newPwd()} onChange={(t) => newPwd.set(t)} />
            </InputGroup>
          </Field>
          <Field>
            <FieldLabel>确认新密码</FieldLabel>
            <InputGroup invalid={confirmPwd() !== "" && newPwd() !== confirmPwd()}>
              <InputGroupInput masked placeholder="再次输入新密码" value={confirmPwd()} onChange={(t) => confirmPwd.set(t)} />
            </InputGroup>
            <FieldDescription>两次输入不一致时会标记无效。</FieldDescription>
          </Field>
          <View class="flex flex-row">
            <Button onPress={savePassword}>更新密码</Button>
          </View>
          <Separator />
          <View class="flex flex-row items-center justify-between">
            <View class="flex flex-col gap-0.5">
              <Label>两步验证</Label>
              <Text class="text-xs text-muted-foreground">登录时除密码外再验一次动态码</Text>
            </View>
            <Switch checked={twoFactor()} onChange={(v) => twoFactor.set(v)} />
          </View>
          <Separator />
          <Text class="text-sm font-medium text-foreground">登录设备</Text>
          {DEVICES.map((d) => (
            <View class="flex flex-row items-center justify-between">
              <View class="flex flex-col gap-0.5">
                <Text class="text-sm text-foreground">{d.name}</Text>
                <Text class="text-xs text-muted-foreground">{d.meta}</Text>
              </View>
              {d.current ? (
                <Text class="text-xs text-muted-foreground">当前会话</Text>
              ) : (
                <Button size="sm" variant="outline" onPress={() => toastManager.info("已退出设备", `${d.name} 已下线，演示：未接真实会话管理`)}>退出</Button>
              )}
            </View>
          ))}
        </View>
        ) : (
        <View class="flex max-w-md flex-col gap-3">
          <Text class="text-sm text-muted-foreground">主题即时生效于整个画廊，明暗令牌随全局同步切换。</Text>
          <RadioGroup value={theme()} onChange={(v) => { if (v === "light" || v === "dark" || v === "system") { theme.set(v); setColorScheme(v); } }}>
            <Radio value="light" label="浅色" />
            <Radio value="dark" label="深色" />
            <Radio value="system" label="跟随系统" />
          </RadioGroup>
        </View>
        )}
      </View>
      </SidebarInset>
    </>
  );
}

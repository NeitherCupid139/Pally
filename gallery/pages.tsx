// [INPUT]: 依赖 ../components/ui 的表单与展示组件、../chat/ChatApp 与 nsgo 运行时
// [OUTPUT]: 导出 SettingsPage 与 DashboardPage 整页演示组件
// [POS]: 画廊“页面”段的组合页。用组件库拼装完整页面形态，非单组件演示。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "../components/ui/card";
import { Field, FieldDescription, FieldLabel } from "../components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "../components/ui/input-group";
import { Label } from "../components/ui/label";
import { Progress } from "../components/ui/progress";
import { Radio, RadioGroup } from "../components/ui/radio-group";
import { Separator } from "../components/ui/separator";
import { Switch } from "../components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";

export { ChatApp } from "../chat/ChatApp";

const SETTINGS_NAV = [
  { id: "profile", label: "个人资料" },
  { id: "notify", label: "通知" },
  { id: "security", label: "安全" },
  { id: "appearance", label: "外观" },
];

export function SettingsPage() {
  const tab = signal("profile");
  const name = signal("Casey");
  const bio = signal("设计负责人，关注设计系统与动效规范。");
  const emailNotify = signal(true);
  const pushNotify = signal(false);
  const theme = signal("system");
  return (
    <View class="flex min-h-0 flex-1 flex-row">
      <View class="flex w-52 shrink-0 flex-col gap-1 border-r border-border p-3">
        {SETTINGS_NAV.map((n) => (
          <View
            role="button"
            accessibilityLabel={n.label}
            onPress={() => tab.set(n.id)}
            class="cursor-pointer rounded-lg px-3 py-2 hover:bg-accent"
            classList={{ "bg-accent": tab() === n.id }}
          >
            <Text class="text-sm" classList={{ "font-medium text-foreground": tab() === n.id, "text-muted-foreground": tab() !== n.id }}>
              {n.label}
            </Text>
          </View>
        ))}
      </View>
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
    </View>
  );
}

const STATS = [
  { label: "今日访问", value: "28.4K", delta: "+12.5%", up: true },
  { label: "新增用户", value: "1,284", delta: "+8.1%", up: true },
  { label: "本月收入", value: "¥48,210", delta: "-2.4%", up: false },
  { label: "转化率", value: "3.42%", delta: "+0.8%", up: true },
];

const BARS = [42, 58, 47, 66, 61, 78, 72, 84, 79, 92, 88, 97];

const RECENT = [
  ["Ava Chen", "专业版", "¥299"],
  ["Marco Ruiz", "团队版", "¥899"],
  ["Nina Park", "专业版", "¥299"],
  ["Leo Fischer", "免费版", "¥0"],
];

export function DashboardPage() {
  return (
    <View class="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-5">
      <View class="flex flex-row items-center gap-3">
        <View class="flex flex-col gap-0.5">
          <Text class="text-lg font-semibold text-foreground">工作台</Text>
          <Text class="text-sm text-muted-foreground">本周运营概况，本页由卡片/表格/进度条拼装。</Text>
        </View>
        <View class="ml-auto flex flex-row gap-2">
          <Button variant="outline" size="sm" onPress={() => toastManager.success("报表已导出", "演示：未生成真实文件")}>导出报表</Button>
          <Button size="sm" onPress={() => toastManager.success("报表已生成", "已发送到你的邮箱")}>生成报表</Button>
        </View>
      </View>
      <View class="flex flex-row gap-4">
        {STATS.map((s) => (
          <Card class="min-w-0 flex-1">
            <CardPanel class="flex flex-col gap-1.5 py-4">
              <Text class="text-xs text-muted-foreground">{s.label}</Text>
              <View class="flex flex-row items-center gap-2">
                <Text class="text-2xl font-semibold text-foreground">{s.value}</Text>
                <Badge variant={s.up ? "success" : "error"} size="sm">
                  {s.up ? "↑" : "↓"} {s.delta}
                </Badge>
              </View>
            </CardPanel>
          </Card>
        ))}
      </View>
      <View class="flex min-h-0 flex-1 flex-row gap-4">
        <Card class="min-w-0 flex-[3]">
          <CardHeader>
            <View class="flex flex-col gap-1">
              <CardTitle>访问趋势</CardTitle>
              <CardDescription>近 12 周访问量（千次）</CardDescription>
            </View>
          </CardHeader>
          <CardPanel class="flex flex-1 flex-row items-end gap-2 pb-2">
            {BARS.map((h, i) => (
              <View class="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                <View
                  class={cn("w-full rounded-t-md", i === BARS.length - 1 ? "bg-primary" : "bg-primary/40")}
                  style={{ height: Math.round(h * 1.1) }}
                />
                <Text class="text-[10px] text-muted-foreground">{i + 1}周</Text>
              </View>
            ))}
          </CardPanel>
        </Card>
        <View class="flex min-w-0 flex-[2] flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>目标进度</CardTitle>
            </CardHeader>
            <CardPanel class="flex flex-col gap-3 py-3">
              <View class="flex flex-col gap-1.5">
                <View class="flex flex-row justify-between">
                  <Text class="text-xs text-muted-foreground">季度营收目标</Text>
                  <Text class="text-xs tabular-nums text-foreground">72%</Text>
                </View>
                <Progress value={72} />
              </View>
              <View class="flex flex-col gap-1.5">
                <View class="flex flex-row justify-between">
                  <Text class="text-xs text-muted-foreground">新用户增长</Text>
                  <Text class="text-xs tabular-nums text-foreground">45%</Text>
                </View>
                <Progress value={45} />
              </View>
            </CardPanel>
          </Card>
          <Card class="min-h-0 flex-1">
            <CardHeader>
              <CardTitle>最近订单</CardTitle>
            </CardHeader>
            <CardPanel class="py-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>客户</TableHead>
                    <TableHead>套餐</TableHead>
                    <TableHead>金额</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {RECENT.map((r) => (
                    <TableRow>
                      <TableCell>{r[0]}</TableCell>
                      <TableCell>{r[1]}</TableCell>
                      <TableCell>{r[2]}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardPanel>
          </Card>
        </View>
      </View>
    </View>
  );
}

// 组件页：Card / Surface / Alert / Chip / Badge / Avatar / AvatarGroup /
// Separator / Kbd / Skeleton / Spinner / ScrollShadow。
//
// 依据 card.css、surface.css、alert.css、chip.css、badge.css、avatar.css、
// avatar-group.css、separator.css、kbd.css、skeleton.css、spinner.css、
// scroll-shadow.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page, Row } from "./Page"
import {
  Alert,
  Avatar,
  AvatarGroup,
  AvatarGroupItem,
  Badge,
  Badged,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Chip,
  CloseButton,
  Kbd,
  ScrollShadow,
  Separator,
  Skeleton,
  Spinner,
  Surface,
} from "../components/Display"
import { Button } from "../components/Button"
import { Icon } from "../components/Icon"
import { radius, shadow } from "../theme"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/* ── Surface ─────────────────────────────────────────────────────────────── */
export function SurfacePage() {
  return (
    <Page
      title="Surface"
      description="给子内容一层带底色与前景色的容器；它的四个变体是 Card / Alert 等组件的底座。"
    >
      <Example title="变体" note="transparent 无底；default/secondary/tertiary 三层底色由浅到深。" layout="column">
        <Each
          of={[
            { name: "transparent", note: "透明，用于自定义背景" },
            { name: "default", note: "surface：卡片、弹层的默认底色" },
            { name: "secondary", note: "surface-secondary：次级分区" },
            { name: "tertiary", note: "surface-tertiary：再深一层（骨架屏也用它）" },
          ] as const}
        >
          {(v) => (
            <View style={{ width: "100%", gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: "500", color: tc("muted") }}>
                {v().name}
              </Text>
              <Surface
                variant={v().name}
                style={{
                  padding: 16,
                  borderRadius: radius["3xl"],
                  borderWidth: v().name === "transparent" ? 1 : 0,
                  borderColor: tc("border"),
                  width: "100%",
                }}
              >
                <Text style={{ fontSize: 14, color: tc("foreground") }}>{v().note}</Text>
              </Surface>
            </View>
          )}
        </Each>
      </Example>
    </Page>
  )
}

/* ── Card ────────────────────────────────────────────────────────────────── */
export function CardPage() {
  return (
    <Page
      title="Card"
      description="把相关内容与操作收进一块圆角容器：`p-4 gap-3`，圆角取 min(32px, radius-3xl)，带 surface 阴影。"
    >
      <Example title="基础结构" note="Header / Title / Description / Content / Footer 是 HeroUI 的五个槽位。">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <Card>
            <CardHeader>
              <CardTitle>本周自动化摘要</CardTitle>
              <CardDescription>11 条序列已执行，3 件等你批准。</CardDescription>
            </CardHeader>
            <CardContent>
              <Text style={{ fontSize: 14, lineHeight: 22, color: tc("foreground") }}>
                bot 在自己的电脑上登录了你允许的应用，把重复的录入与对账做完了。所有会对外发送的动作都停在了审批这一步。
              </Text>
            </CardContent>
            <CardFooter>
              <Button variant="primary" size="sm">查看详情</Button>
              <Button variant="ghost" size="sm">稍后</Button>
            </CardFooter>
          </Card>
        </View>
      </Example>

      <Example title="四个变体" note="transparent 去底色去阴影；secondary/tertiary 在嵌套时区分层级。" layout="column">
        <Each of={["default", "secondary", "tertiary", "transparent"] as const}>
          {(v) => (
            <View style={{ width: "100%", gap: 4 }}>
              <Text style={{ fontSize: 11, color: tc("muted") }}>{v()}</Text>
              <Card variant={v()}>
                <CardTitle>{v()}</CardTitle>
                <CardDescription>surface 层级：{v()}</CardDescription>
              </Card>
            </View>
          )}
        </Each>
      </Example>

      <Example title="可点的卡片" note="整张卡是一个按钮（HeroUI 里换成 `<a>` / 可点容器）。">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <Card onPress={() => {}}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Avatar name="调研助理" size="md" />
              <View style={{ flex: 1, gap: 2 }}>
                <CardTitle>调研助理</CardTitle>
                <CardDescription>昨天替你找了 42 家候选客户</CardDescription>
              </View>
              <Icon name="chevron-right" size={16} color={tc("muted")} />
            </View>
          </Card>
        </View>
      </Example>
    </Page>
  )
}

/* ── Alert ───────────────────────────────────────────────────────────────── */
export function AlertPage() {
  return (
    <Page
      title="Alert"
      description="页面内的重要提示：图标 + 标题 + 说明，颜色分 default / accent / success / warning / danger。"
    >
      <Example title="颜色" note="只有图标与标题染色（`*-soft-foreground`），底色统一是 surface。" layout="column">
        <Alert color="default" title="这是一条中性提示" description="没有需要你处理的事。" />
        <Alert color="accent" title="有新版本可用" description="更新后模型的默认上下文窗口会更大。" />
        <Alert color="success" title="已保存" description="设置会在下一次任务开始时生效。" />
        <Alert color="warning" title="Token 即将过期" description="还有 2 天，过期后 bot 无法登录应用。" />
        <Alert color="danger" title="连接中断" description="本机 pally 没有响应，请检查进程是否在跑。" />
      </Example>

      <Example title="带操作" note="HeroUI 的 Alert 允许在内容区下方塞按钮。">
        <View style={{ width: "100%", maxWidth: 520 }}>
          <Alert
            color="warning"
            title="需要重新授权"
            description="bot 对 3 个应用的登录已失效，重新授权后会继续没做完的事。"
            actions={
              <>
                <Button variant="primary" size="sm">重新授权</Button>
                <Button variant="ghost" size="sm">稍后</Button>
              </>
            }
          />
        </View>
      </Example>
    </Page>
  )
}

/* ── Chip ────────────────────────────────────────────────────────────────── */
export function ChipPage() {
  const tags = signal(["合规", "外联", "日报"])
  return (
    <Page title="Chip" description="小号信息标签：颜色 × 变体（primary / secondary / tertiary / soft）组合出底色与前景色。">
      <Example title="颜色" note="secondary（默认）是 default 底 + soft 前景色。">
        <Chip color="default">默认</Chip>
        <Chip color="accent">强调</Chip>
        <Chip color="success">成功</Chip>
        <Chip color="warning">警告</Chip>
        <Chip color="danger">危险</Chip>
      </Example>

      <Example title="变体" note="primary 实心；soft 用 15% 底；tertiary 透明。">
        <Row label="primary">
          <Chip variant="primary" color="default">默认</Chip>
          <Chip variant="primary" color="accent">强调</Chip>
          <Chip variant="primary" color="success">成功</Chip>
          <Chip variant="primary" color="warning">警告</Chip>
          <Chip variant="primary" color="danger">危险</Chip>
        </Row>
        <Row label="soft">
          <Chip variant="soft" color="default">默认</Chip>
          <Chip variant="soft" color="accent">强调</Chip>
          <Chip variant="soft" color="success">成功</Chip>
          <Chip variant="soft" color="warning">警告</Chip>
          <Chip variant="soft" color="danger">危险</Chip>
        </Row>
        <Row label="tertiary">
          <Chip variant="tertiary" color="default">默认</Chip>
          <Chip variant="tertiary" color="accent">强调</Chip>
          <Chip variant="tertiary" color="success">成功</Chip>
        </Row>
      </Example>

      <Example title="尺寸" note="sm px-1 / md px-2 / lg px-3 且字号 14。">
        <Chip size="sm">小</Chip>
        <Chip size="md">中</Chip>
        <Chip size="lg">大</Chip>
      </Example>

      <Example title="带图标与可删除" note="HeroUI 的 Chip 支持 startContent 与 onRemove。">
        <Chip icon="check" color="success" variant="soft">已完成</Chip>
        <Chip icon="clock" color="warning" variant="soft">等待中</Chip>
        <Each of={tags()}>
          {(t) => (
            <Chip
              color="accent"
              variant="soft"
              onRemove={() => tags.update((list) => list.filter((x) => x !== t()))}
            >
              {t()}
            </Chip>
          )}
        </Each>
      </Example>
    </Page>
  )
}

/* ── Badge ───────────────────────────────────────────────────────────────── */
export function BadgePage() {
  return (
    <Page title="Badge" description="角标：小号计数或状态点，可以浮在任意元素的一个角上。">
      <Example title="颜色与变体" note="primary 实心、soft 用 15% 底；border 用背景色，浮在图上时不脏。">
        <Badge color="default">3</Badge>
        <Badge color="accent" variant="primary">12</Badge>
        <Badge color="success" variant="primary">新</Badge>
        <Badge color="warning" variant="soft">2</Badge>
        <Badge color="danger" variant="primary">99+</Badge>
      </Example>

      <Example title="尺寸" note="sm 16 / md 28 / lg 32 的最小边长。">
        <Badge size="sm" color="accent">1</Badge>
        <Badge size="md" color="accent">1</Badge>
        <Badge size="lg" color="accent">1</Badge>
      </Example>

      <Example title="挂在元素上" note="HeroUI 的 `.badge-anchor` + `--top-right` 等四个角。">
        <Badged badge={<Badge color="danger" variant="primary" size="sm">3</Badge>}>
          <Avatar name="审批" />
        </Badged>
        <Badged placement="bottom-right" badge={<Badge color="success" variant="primary" size="sm">✓</Badge>}>
          <Avatar name="已完成" />
        </Badged>
        <Badged placement="top-left" badge={<Badge color="accent" variant="primary" size="sm">·</Badge>}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: radius["2xl"],
              backgroundColor: tc("default"),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="bell" size={18} color={tc("muted")} />
          </View>
        </Badged>
      </Example>
    </Page>
  )
}

/* ── Avatar / AvatarGroup ────────────────────────────────────────────────── */
export function AvatarPage() {
  return (
    <Page title="Avatar" description="用户或 bot 的头像：图片 + 首字母 fallback，三档尺寸与五种 fallback 配色。">
      <Example title="尺寸" note="sm 32 / md 40 / lg 48；sm 用 radius-2xl，其余 radius-3xl。">
        <Avatar name="Alice" size="sm" />
        <Avatar name="Alice" size="md" />
        <Avatar name="Alice" size="lg" />
      </Example>

      <Example title="Fallback 配色" note="中文名取首字，英文取首字母大写。">
        <Avatar name="调研助理" color="default" />
        <Avatar name="Bob" color="accent" variant="soft" />
        <Avatar name="合规" color="success" variant="soft" />
        <Avatar name="日志" color="warning" variant="soft" />
        <Avatar name="删除" color="danger" variant="soft" />
      </Example>

      <Example title="自定义内容" note="children 优先于 fallback，可以放图标或图形。">
        <Avatar size="lg" color="accent">
          <Icon name="sparkles" size={20} color={tc("accent-soft-foreground")} />
        </Avatar>
        <Avatar size="lg">
          <Icon name="bot" size={20} color={tc("default-foreground")} />
        </Avatar>
      </Example>
    </Page>
  )
}

export function AvatarGroupPage() {
  return (
    <Page
      title="AvatarGroup"
      description="把多个头像叠起来（默认重叠 8pt）或排成网格；`ring` 给每个头像加背景色描边。"
    >
      <Example title="叠放" note="后面的头像左移 8pt 盖住前一个，最右侧接一个 +N 计数。">
        <AvatarGroup ring>
          <AvatarGroupItem>
            <Avatar name="调研助理" />
          </AvatarGroupItem>
          <AvatarGroupItem overlap ring>
            <Avatar name="合规" color="accent" variant="soft" />
          </AvatarGroupItem>
          <AvatarGroupItem overlap ring>
            <Avatar name="日志" color="success" variant="soft" />
          </AvatarGroupItem>
          <AvatarGroupItem overlap ring>
            <Avatar name="+3" color="default" variant="soft" />
          </AvatarGroupItem>
        </AvatarGroup>
      </Example>

      <Example title="网格" note="`--grid` 改成 flex-wrap gap-3，不重叠。">
        <AvatarGroup layout="grid">
          <Avatar name="调研助理" />
          <Avatar name="合规" color="accent" variant="soft" />
          <Avatar name="日志" color="success" variant="soft" />
          <Avatar name="外联" color="warning" variant="soft" />
          <Avatar name="对账" color="danger" variant="soft" />
        </AvatarGroup>
      </Example>
    </Page>
  )
}

/* ── Separator / Kbd ─────────────────────────────────────────────────────── */
export function SeparatorPage() {
  return (
    <Page title="Separator" description="分隔线：水平 1px 通栏，竖排 1px 拉满父高（最小 8pt）。">
      <Example title="水平" note="三档颜色：separator / separator-secondary / separator-tertiary。" layout="column">
        <View style={{ width: "100%", gap: 4 }}>
          <Text style={{ fontSize: 11, color: tc("muted") }}>default</Text>
          <Separator />
          <Text style={{ fontSize: 11, color: tc("muted") }}>secondary</Text>
          <Separator variant="secondary" />
          <Text style={{ fontSize: 11, color: tc("muted") }}>tertiary</Text>
          <Separator variant="tertiary" />
        </View>
      </Example>

      <Example title="竖排" note="在横排工具栏里分隔两组按钮。">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, height: 32 }}>
          <Text style={{ fontSize: 13, color: tc("foreground") }}>编辑</Text>
          <Separator orientation="vertical" />
          <Text style={{ fontSize: 13, color: tc("foreground") }}>预览</Text>
          <Separator orientation="vertical" variant="secondary" />
          <Text style={{ fontSize: 13, color: tc("foreground") }}>发布</Text>
        </View>
      </Example>
    </Page>
  )
}

export function KbdPage() {
  return (
    <Page title="Kbd" description="键盘按键提示：24pt 高、default 底、muted 文字。">
      <Example title="单键与组合" note="HeroUI 用 word-spacing 把组合键收紧；这里用字距近似。">
        <Kbd>⌘ K</Kbd>
        <Kbd>⌘ ⇧ P</Kbd>
        <Kbd>Esc</Kbd>
        <Kbd>↵</Kbd>
      </Example>
      <Example title="light 变体" note="`--light` 去底色，适合已有底色的容器。">
        <View
          style={{
            padding: 12,
            borderRadius: radius.xl,
            backgroundColor: tc("default"),
            flexDirection: "row",
            gap: 8,
          }}
        >
          <Kbd variant="light">⌘</Kbd>
          <Kbd variant="light">G</Kbd>
        </View>
      </Example>
    </Page>
  )
}

/* ── Skeleton / Spinner ──────────────────────────────────────────────────── */
export function SkeletonPage() {
  return (
    <Page
      title="Skeleton"
      description="加载中的占位块：surface-tertiary 底色 + 呼吸动画（HeroUI 是 shimmer 扫光，见 COMPAT C-S1）。"
    >
      <Example title="基础形状" note="圆角默认 radius-sm，可以按内容改。" layout="column">
        <Skeleton style={{ width: 220, height: 14 }} />
        <Skeleton style={{ width: 160, height: 14 }} />
        <Skeleton style={{ width: 260, height: 14 }} />
      </Example>

      <Example title="卡片骨架" note="组合多个块拼出真实布局的轮廓。">
        <View
          style={{
            width: "100%",
            maxWidth: 420,
            padding: 16,
            gap: 12,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().surface,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Skeleton rounded={999} style={{ width: 40, height: 40 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton style={{ width: "45%", height: 12 }} />
              <Skeleton style={{ width: "65%", height: 10 }} />
            </View>
          </View>
          <Skeleton style={{ width: "100%", height: 12 }} />
          <Skeleton style={{ width: "80%", height: 12 }} />
        </View>
      </Example>
    </Page>
  )
}

export function SpinnerPage() {
  return (
    <Page title="Spinner" description="转圈指示器：4 档尺寸、5 种颜色，也可以放进按钮里当加载态。">
      <Example title="尺寸" note="sm 16 / md 24 / lg 32 / xl 40。">
        <Spinner size="sm" />
        <Spinner size="md" />
        <Spinner size="lg" />
        <Spinner size="xl" />
      </Example>
      <Example title="颜色" note="current 跟随文字色，其余取 token。">
        <Row label="current / accent / success / warning / danger">
          <Spinner color="current" />
          <Spinner color="accent" />
          <Spinner color="success" />
          <Spinner color="warning" />
          <Spinner color="danger" />
        </Row>
      </Example>
      <Example title="在按钮里" note="按钮的 isPending 就是用它。">
        <Button variant="primary" isPending>保存中</Button>
        <Button variant="outline" isPending>同步中</Button>
      </Example>
    </Page>
  )
}

/* ── ScrollShadow ────────────────────────────────────────────────────────── */
export function ScrollShadowPage() {
  return (
    <Page
      title="ScrollShadow"
      description="可滚动区边缘的渐隐阴影。HeroUI 用 scroll-driven animation 按滚动位置淡出；这里常驻（COMPAT C-SS1）。"
    >
      <Example
        title="竖向"
        note="上下各一条 24pt 的渐变，颜色取自 background。"
        layout="column"
        surface="plain"
      >
        <View style={{ width: "100%", maxWidth: 420 }}>
          <ScrollShadow height={220}>
            <View style={{ gap: 10, paddingHorizontal: 4 }}>
              <Each of={Array.from({ length: 12 }, (_, i) => i + 1)} key="index">
                {(i) => (
                  <View
                    style={{
                      padding: 12,
                      borderRadius: radius.lg,
                      backgroundColor: tc("surface"),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={{ fontSize: 14, color: tc("foreground") }}>
                      第 {String(i())} 条记录
                    </Text>
                    <Icon name="chevron-right" size={14} color={tc("muted")} />
                  </View>
                )}
              </Each>
            </View>
          </ScrollShadow>
        </View>
      </Example>
    </Page>
  )
}

/* ── CloseButton ───────────────────────────────────────────────────────────
 * close-button.css：24pt 方块、图标 16pt；`--default` 给 default 底，按下 0.93。
 */
export function CloseButtonPage() {
  return (
    <Page title="CloseButton" description="关掉对话框/标签/侧栏的小叉：24pt 命中区，图标 16pt。">
      <Example title="两个变体" note="无底色的用于已有底色的容器；default 变体自带底色。">
        <CloseButton onPress={() => {}} />
        <CloseButton variant="default" onPress={() => {}} />
        <CloseButton disabled onPress={() => {}} />
      </Example>
      <Example title="放进标题行" note="对话框右上角、卡片右上角的典型用法。">
        <View
          style={{
            width: "100%",
            maxWidth: 360,
            padding: 16,
            borderRadius: radius["3xl"],
            backgroundColor: tc("surface"),
            boxShadow: shadow().surface,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: "600", color: tc("foreground") }}>推送通知</Text>
            <Text style={{ fontSize: 13, color: tc("muted") }}>只在需要你决定时打扰你。</Text>
          </View>
          <CloseButton onPress={() => {}} />
        </View>
      </Example>
    </Page>
  )
}

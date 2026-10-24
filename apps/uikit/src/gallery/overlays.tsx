// 组件页：Modal / AlertDialog / Drawer / Dropdown / Popover / Tooltip / Toast /
// Sheet。
//
// 依据 modal.css、alert-dialog.css、drawer.css、dropdown.css、menu.css、
// menu-item.css、popover.css、tooltip.css、toast.css、sheet 的部分。
//
// 宿主差异（COMPAT C-O1）：HeroUI 用 React Aria 的 Portal；NSH 的 `nsh/base`
// 给了现成的 `Dialog` / `Popover` / `Menu` / `Sheet` / `Tooltip`，它们在桌面是
// 浮层、在手机上是 sheet（与 HeroUI/React Aria 的分平台行为一致），这里直接用。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Dialog, Menu, MenuItem, MenuSeparator, Popover, Sheet, Tooltip } from "nsh/base"
import { Example, Page, Row } from "./Page"
import { Button } from "../components/Button"
import { Icon } from "../components/Icon"
import { radius, shadow } from "../theme"
import { toast, ToastPreview } from "../components/Toast"
import { isNarrowFrame } from "../viewport"

const tc = (n: string) => token(n as never)

/* ── Modal ─────────────────────────────────────────────────────────────────
 * modal.css：
 *   .modal__backdrop          全屏遮罩（bg-backdrop，可选 backdrop-blur-md）
 *   .modal__container         flex 居中 + p-4（桌面 p-10）
 *   .modal__dialog            bg-overlay + shadow-overlay + 圆角 radius-3xl
 *   .modal__header            标题 + 描述（gap-3）
 *   .modal__body              text-sm text-muted
 *   .modal__footer            flex-row justify-end gap-2，与上面隔 20pt
 *   .modal__close-trigger     右上角 end-4 top-4
 *   尺寸：xs 320 / sm 384 / md 448 / lg 512
 */
export function ModalPage() {
  const open = signal(false)
  const wide = signal(false)
  return (
    <Page title="Modal" description="覆盖全屏的对话层：遮罩 + 居中卡片，可带标题、正文与底部操作。">
      <Example title="基础" note="遮罩是 bg-backdrop（黑 50%），点遮罩或按 Esc 关闭。">
        <Button variant="primary" onPress={() => open.set(true)}>打开对话框</Button>
        <Dialog
          open={open()}
          onOpenChange={(v) => open.set(v)}
          backdropClass="bg-black/50"
          style={{
            width: 440,
            maxWidth: "92%",
            padding: 20,
            gap: 16,
            borderRadius: radius["3xl"],
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
        >
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 17, fontWeight: "600", color: tc("overlay-foreground") }}>
              删除这个 bot？
            </Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: tc("muted") }}>
              它的会话记录会保留 30 天，之后自动清理。已创建的任务不受影响。
            </Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button variant="ghost" size="sm" onPress={() => open.set(false)}>取消</Button>
            <Button variant="danger" size="sm" onPress={() => open.set(false)}>删除</Button>
          </View>
        </Dialog>
      </Example>

      <Example title="尺寸" note="xs 320 / sm 384 / md 448 / lg 512 是 HeroUI 的四档；这里用宽度表达。">
        <Button variant="outline" onPress={() => wide.set(true)}>打开宽对话框</Button>
        <Dialog
          open={wide()}
          onOpenChange={(v) => wide.set(v)}
          backdropClass="bg-black/50"
          style={{
            width: 512,
            maxWidth: "94%",
            padding: 20,
            gap: 16,
            borderRadius: radius["3xl"],
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: radius.xl,
                backgroundColor: tc("accent-soft"),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="sparkles" size={18} color={tc("accent-soft-foreground")} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ fontSize: 17, fontWeight: "600", color: tc("overlay-foreground") }}>
                导入本机的模型配置
              </Text>
              <Text style={{ fontSize: 14, lineHeight: 20, color: tc("muted") }}>
                在 pi、OpenCode 或 Codex 里已经配好的模型会直接读过来，密钥原样复用，不用重敲。
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button variant="ghost" size="sm" onPress={() => wide.set(false)}>稍后</Button>
            <Button variant="primary" size="sm" onPress={() => wide.set(false)}>导入</Button>
          </View>
        </Dialog>
      </Example>
    </Page>
  )
}

/* ── AlertDialog ───────────────────────────────────────────────────────────
 * alert-dialog.css：比 Modal 更"硬"的确认层——只有标题、一句说明、两个按钮，
 * 桌面上居中，手机上是原生 alert。NSH 里对应 `nsh/base` 的 `AlertDialog`。
 *
 * 这里演示的是**视觉复刻**（Dialog + 紧凑排版），因为真正的系统 alert 由平台
 * 渲染、无法套 HeroUI 样式（COMPAT C-O2）。
 */
export function AlertDialogPage() {
  const open = signal(false)
  return (
    <Page title="AlertDialog" description="必须做决定的确认框：内容最小、操作只有两个。">
      <Example title="破坏性确认" note="带 danger 图标的紧凑卡片；正文一行说清后果。">
        <Button variant="danger-soft" onPress={() => open.set(true)}>撤销授权</Button>
        <Dialog
          open={open()}
          onOpenChange={(v) => open.set(v)}
          backdropClass="bg-black/50"
          style={{
            width: 360,
            maxWidth: "90%",
            padding: 20,
            gap: 14,
            alignItems: "center",
            borderRadius: radius["3xl"],
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              backgroundColor: tc("danger-soft"),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="alert" size={20} color={tc("danger-soft-foreground")} />
          </View>
          <View style={{ gap: 6, alignItems: "center" }}>
            <Text style={{ fontSize: 16, fontWeight: "600", color: tc("overlay-foreground") }}>
              撤销对「邮件」的授权？
            </Text>
            <Text style={{ fontSize: 13, lineHeight: 19, color: tc("muted"), textAlign: "center" }}>
              正在运行的任务会立刻停下，需要重新授权才能继续。
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8, width: "100%" }}>
            <View style={{ flex: 1 }}>
              <Button variant="outline" fullWidth size="sm" onPress={() => open.set(false)}>取消</Button>
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="danger" fullWidth size="sm" onPress={() => open.set(false)}>撤销</Button>
            </View>
          </View>
        </Dialog>
      </Example>
    </Page>
  )
}

/* ── Drawer / Sheet ────────────────────────────────────────────────────────
 * drawer.css：从屏幕边缘滑出的面板（`rounded-t-3xl` / 侧向圆角），遮罩同 Modal。
 * NSH 的 `Sheet` 就是它：`side` 选边，手机与桌面行为一致。
 */
export function DrawerPage() {
  const open = signal(false)
  const side = signal<"bottom" | "right">("bottom")
  return (
    <Page title="Drawer" description="从边缘滑出的面板，用来放补充内容或操作；比 Modal 更适合承载一列东西。">
      <Example title="从底部 / 从右侧" note="`side` 决定从哪条边进；手机上通常用底部。">
        <Button
          variant="outline"
          onPress={() => {
            side.set("bottom")
            open.set(true)
          }}
        >
          底部抽屉
        </Button>
        <Button
          variant="outline"
          onPress={() => {
            side.set("right")
            open.set(true)
          }}
        >
          右侧抽屉
        </Button>
        <Sheet
          open={open()}
          side={side()}
          onOpenChange={(v) => open.set(v)}
          backdropClass="bg-black/40"
          popupStyle={{
            backgroundColor: tc("overlay"),
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 20,
            gap: 14,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text style={{ flex: 1, fontSize: 16, fontWeight: "600", color: tc("overlay-foreground") }}>
              这次任务的明细
            </Text>
            <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="关闭" onPress={() => open.set(false)}>
              <Icon name="x" size={16} color={tc("muted")} />
            </Button>
          </View>
          <Each of={[
            "扫描了 1,284 封邮件",
            "生成了 11 条外联草稿",
            "3 条等待你批准后发送",
            "写入 CRM 12 条记录",
          ]}>
            {(line) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="check" size={14} color={tc("success")} />
                <Text style={{ fontSize: 14, color: tc("foreground") }}>{line()}</Text>
              </View>
            )}
          </Each>
          <Button variant="primary" fullWidth onPress={() => open.set(false)}>知道了</Button>
        </Sheet>
      </Example>
    </Page>
  )
}

export function SheetPage() {
  const open = signal(false)
  return (
    <Page title="Sheet" description="Sheet 与 Drawer 在 HeroUI 里是两个组件、同一套视觉：边缘面板 + 遮罩。">
      <Example title="底部面板" note="默认从底部进，高度由内容决定；点遮罩或下拉关闭。">
        <Button variant="secondary" onPress={() => open.set(true)}>打开面板</Button>
        <Sheet
          open={open()}
          onOpenChange={(v) => open.set(v)}
          backdropClass="bg-black/40"
          popupStyle={{
            backgroundColor: tc("overlay"),
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 20,
            gap: 12,
          }}
        >
          <View style={{ alignItems: "center", gap: 12 }}>
            <View style={{ width: 36, height: 4, borderRadius: 999, backgroundColor: tc("border") }} />
            <Text style={{ fontSize: 16, fontWeight: "600", color: tc("overlay-foreground") }}>
              分享这个 bot
            </Text>
            <Text style={{ fontSize: 13, lineHeight: 19, color: tc("muted"), textAlign: "center" }}>
              对方会拿到一份只读的会话快照，不含密钥与本地路径。
            </Text>
            <View style={{ flexDirection: "row", gap: 8, width: "100%", marginTop: 4 }}>
              <View style={{ flex: 1 }}>
                <Button variant="outline" fullWidth size="sm" onPress={() => open.set(false)}>取消</Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button variant="primary" fullWidth size="sm" onPress={() => open.set(false)}>复制链接</Button>
              </View>
            </View>
          </View>
        </Sheet>
      </Example>
    </Page>
  )
}

/* ── Dropdown ──────────────────────────────────────────────────────────────
 * dropdown.css + menu-item.css：触发器 + 浮层里的动作列表；每项 32pt 高、
 * 圆角 radius-md、图标 16pt、右侧可放快捷键。桌面上是一个浮层，手机上变 sheet。
 */
export function DropdownPage() {
  const picked = signal("")
  return (
    <Page title="Dropdown" description="动作菜单：点触发器弹出，选项可带图标、分隔线与快捷键。">
      <Example title="附在按钮上" note="`Menu` 负责定位与关闭；`MenuItem` 是每一行。">
        <Menu
          popupClass="bg-overlay"
          popupStyle={{
            minWidth: 220,
            padding: 4,
            borderRadius: radius.xl,
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
          trigger={<Button variant="outline" size="sm">操作</Button>}
        >
          <MenuItem
            onSelect={() => picked.set("重命名")}
            style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="pencil" size={15} color={tc("foreground")} />
              <Text style={{ flex: 1, fontSize: 14, color: tc("foreground") }}>重命名</Text>
              <Text style={{ fontSize: 11, color: tc("muted") }}>⌘R</Text>
            </View>
          </MenuItem>
          <MenuItem
            onSelect={() => picked.set("复制链接")}
            style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="link" size={15} color={tc("foreground")} />
              <Text style={{ flex: 1, fontSize: 14, color: tc("foreground") }}>复制链接</Text>
            </View>
          </MenuItem>
          <MenuSeparator style={{ height: 1, marginVertical: 4, backgroundColor: tc("separator") }} />
          <MenuItem
            onSelect={() => picked.set("删除")}
            style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="trash" size={15} color={tc("danger")} />
              <Text style={{ flex: 1, fontSize: 14, color: tc("danger") }}>删除</Text>
            </View>
          </MenuItem>
        </Menu>
        <If when={picked() !== ""}>
          <Text style={{ fontSize: 13, color: tc("muted") }}>你选了：{picked()}</Text>
        </If>
      </Example>

      <Example title="禁用项与分组" note="`MenuItem` 的 disabled 会降不透明度并且不可选。">
        <Menu
          popupStyle={{
            minWidth: 220,
            padding: 4,
            borderRadius: radius.xl,
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
          trigger={<Button variant="ghost" size="sm" isIconOnly accessibilityLabel="更多">
            <Icon name="more-vertical" size={16} color={tc("foreground")} />
          </Button>}
        >
          <MenuItem style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md }}>
            <Text style={{ fontSize: 14, color: tc("foreground") }}>查看日志</Text>
          </MenuItem>
          <MenuItem disabled style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.md }}>
            <Text style={{ fontSize: 14, color: tc("muted") }}>导出（Pro）</Text>
          </MenuItem>
        </Menu>
      </Example>
    </Page>
  )
}

/* ── Popover ───────────────────────────────────────────────────────────────
 * popover.css：`bg-overlay text-sm`，圆角 radius-3xl，`shadow-overlay`；
 * 进来时 150ms 的 fade + zoom-90 + 1pt 位移。
 */
export function PopoverPage() {
  return (
    <Page title="Popover" description="挂在触发器旁的浮层：放说明、设置或一小段界面；点外面关闭。">
      <Example title="说明卡片" note="浮层本身没有内边距（p-0），内容自己决定排版。">
        <Popover
          popupStyle={{
            width: 280,
            padding: 14,
            gap: 8,
            borderRadius: radius["3xl"],
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
          trigger={<Button variant="outline" size="sm">这是什么？</Button>}
        >
          <Text style={{ fontSize: 14, fontWeight: "600", color: tc("overlay-foreground") }}>
            风险分级
          </Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: tc("muted") }}>
            R0–R2 自动执行并留痕；R3（付款、删除、对外发送）会停下来，用系统认证确认是你本人。
          </Text>
        </Popover>
        <Popover
          popupStyle={{
            width: 300,
            padding: 14,
            gap: 10,
            borderRadius: radius["3xl"],
            backgroundColor: tc("overlay"),
            boxShadow: shadow().overlay,
          }}
          trigger={<Button variant="ghost" size="sm" isIconOnly accessibilityLabel="设置">
            <Icon name="settings" size={16} color={tc("foreground")} />
          </Button>}
        >
          <Text style={{ fontSize: 14, fontWeight: "600", color: tc("overlay-foreground") }}>
            快速设置
          </Text>
          <Each of={["自动批准低风险", "夜间免打扰", "完成后通知"]}>
            {(line) => (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="check" size={14} color={tc("accent")} />
                <Text style={{ fontSize: 13, color: tc("foreground") }}>{line()}</Text>
              </View>
            )}
          </Each>
        </Popover>
      </Example>
    </Page>
  )
}

/* ── Tooltip ───────────────────────────────────────────────────────────────
 * tooltip.css：`max-w-xs bg-overlay p-2 text-xs`，圆角 radius-xl，
 * `shadow-overlay`；HeroUI 默认 1500ms 延迟，本 kit 用 500ms 便于试用。
 *
 * NSH 的做法（nsh/base）：`Tooltip` 作为元素的 `tooltip` prop 传进去——被悬停
 * 的元素是触发器，气泡自己由 `Tooltip` 的 children + style 决定。
 */
export function TooltipPage() {
  return (
    <Page title="Tooltip" description="悬停提示：一小块 overlay 气泡，指针在触发器上停留一会儿才出现。">
      <Example title="放在按钮上" note="桌面端悬停 500ms 出现、指针离开即消失；触屏上由应用主动 open。">
        <Row label="图标按钮">
          <View
            tooltip={
              <Tooltip
                placement="top"
                style={{
                  padding: 8,
                  borderRadius: radius.xl,
                  backgroundColor: tc("overlay"),
                  boxShadow: shadow().overlay,
                }}
              >
                <Text style={{ fontSize: 12, color: tc("overlay-foreground") }}>设置</Text>
              </Tooltip>
            }
          >
            <Button variant="ghost" size="sm" isIconOnly accessibilityLabel="设置">
              <Icon name="settings" size={16} color={tc("foreground")} />
            </Button>
          </View>
        </Row>
        <Row label="文字触发器">
          <View
            tooltip={
              <Tooltip
                placement="bottom"
                style={{
                  padding: 8,
                  borderRadius: radius.xl,
                  backgroundColor: tc("overlay"),
                  boxShadow: shadow().overlay,
                  maxWidth: 240,
                }}
              >
                <Text style={{ fontSize: 12, lineHeight: 18, color: tc("overlay-foreground") }}>
                  只在你允许的目录里读写，默认不碰系统钥匙串。
                </Text>
              </Tooltip>
            }
          >
            <Linkish label="权限范围" />
          </View>
        </Row>
      </Example>

      <Example title="四个方向" note="placement 默认 top；空间不够时自动翻到另一侧。">
        <Each of={["top", "bottom", "left", "right"] as const}>
          {(side) => (
            <View
              tooltip={
                <Tooltip
                  placement={side()}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: radius.lg,
                    backgroundColor: tc("overlay"),
                    boxShadow: shadow().overlay,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tc("overlay-foreground") }}>
                    {side() === "top" ? "上方" : side() === "bottom" ? "下方" : side() === "left" ? "左侧" : "右侧"}
                  </Text>
                </Tooltip>
              }
            >
              <Button variant="secondary" size="sm">
                {side() === "top" ? "上" : side() === "bottom" ? "下" : side() === "left" ? "左" : "右"}
              </Button>
            </View>
          )}
        </Each>
      </Example>
    </Page>
  )
}

/** 一个带虚线下划线的"术语"触发器（tooltip 的典型用法）。 */
function Linkish(props: { label: string }) {
  return (
    <View accessible accessibilityLabel={props.label}>
      <Text
        style={{
          fontSize: 14,
          fontWeight: "500",
          color: tc("link"),
          textDecorationLine: "underline",
          textDecorationStyle: "dashed",
          textDecorationColor: tc("muted"),
          textUnderlineOffset: 3,
        }}
      >
        {props.label}
      </Text>
    </View>
  )
}

/* ── Toast ─────────────────────────────────────────────────────────────────
 * toast.css：`rounded-3xl bg-overlay p-4 shadow-overlay`，左侧状态图标 +
 * 标题/描述 + 右上角关闭。
 */
export function ToastPage() {
  return (
    <Page
      title="Toast"
      description="短暂的浮层提示：4 秒后自动消失，也可以手动关掉。挂在屏幕底部中间。"
    >
      <Example title="触发" note="点击后从底部淡入上移；同一时刻最多三层。" layout="column">
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Button
            variant="primary"
            size="sm"
            onPress={() => toast({ title: "已保存", description: "设置会在下一次任务开始时生效。", color: "success" })}
          >
            成功提示
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => toast({ title: "Token 即将过期", description: "还有 2 天，过期后需要重新授权。", color: "warning" })}
          >
            警告提示
          </Button>
          <Button
            variant="danger-soft"
            size="sm"
            onPress={() => toast({ title: "连接中断", description: "本机 pally 没有响应。", color: "danger" })}
          >
            错误提示
          </Button>
        </View>
      </Example>

      <Example title="外观" note="状态图标决定颜色，边框与底色统一（overlay + shadow-overlay）。" layout="column">
        <ToastPreview title="已复制到剪贴板" />
        <ToastPreview title="草稿已删除" description="30 天内可以从回收站找回。" color="default" />
        <ToastPreview title="授权完成" description="bot 现在可以读取日历了。" color="success" />
        <ToastPreview title="Token 即将过期" description="还有 2 天。" color="warning" />
        <ToastPreview title="发送失败" description="对方邮箱不存在。" color="danger" />
      </Example>
    </Page>
  )
}

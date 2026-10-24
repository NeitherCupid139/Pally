// 组件页：Input / TextField / TextArea / InputGroup / InputOTP / SearchField /
// NumberField / Checkbox / CheckboxGroup / RadioGroup / Switch / Select /
// Label / Description / FieldError / Fieldset / Form。
//
// 依据 input.css、textfield.css、textarea.css、input-group.css、input-otp.css、
// search-field.css、number-field.css、checkbox.css、radio.css、radio-group.css、
// switch.css、select.css、label.css、description.css、field-error.css、
// fieldset.css、form.css。

import { signal, Text, View } from "nsh"
import { token } from "nsh"
import { Example, Page, Row } from "./Page"
import {
  Checkbox,
  CheckboxGroup,
  Description,
  FieldError,
  Fieldset,
  Form,
  InputField,
  InputGroup,
  InputOTP,
  Label,
  NumberField,
  Radio,
  RadioGroup,
  SearchField,
  SelectTrigger,
  Switch,
  TextArea,
  TextField,
  TextInput,
} from "../components/Forms"
import { Icon } from "../components/Icon"
import { Button } from "../components/Button"
import { radius } from "../theme"

const tc = (n: string) => token(n as never)

/* ── Input ───────────────────────────────────────────────────────────────── */
export function InputPage() {
  const text = signal("")
  return (
    <Page
      title="Input"
      description="单行文本输入的原语：圆角半径取 radius-field（12pt），聚焦时描边变成 field-border-focus。"
    >
      <Example title="基础" note="placeholder 用 field-placeholder 色（muted 同值）。" layout="column">
        <TextField label="显示名" placeholder="例如：调研助理" description="这个名字会出现在侧栏与通知里。" />
        <TextField label="邮箱" placeholder="you@example.com" keyboardType="email-address" />
      </Example>

      <Example title="两个变体" note="primary 带 field-shadow；secondary 去投影，适合放在 surface 里。" layout="column">
        <InputField placeholder="primary（默认）" />
        <InputField placeholder="secondary" variant="secondary" />
      </Example>

      <Example title="状态" note="禁用降到 50%；只读能选不能改；invalid 用 danger 描边 + 错误文案。" layout="column">
        <InputField placeholder="禁用" disabled />
        <InputField placeholder="只读" readOnly value="不能被编辑的内容" />
        <TextField label="Token" value="sk-••••••••" invalid error="密钥格式不对（应以 sk- 开头）" />
      </Example>

      <Example title="密码与受控" note="HeroUI 的 type=password 对应 NSH 的 masked。" layout="column">
        <TextField label="密码" password placeholder="至少 8 位" />
        <TextField
          label="受控输入"
          value={text()}
          onChange={(t) => text.set(t)}
          description={`已输入 ${String(text().length)} 个字符`}
        />
      </Example>
    </Page>
  )
}

export function TextFieldPage() {
  const name = signal("")
  const email = signal("not-an-email")
  const emailOk = () => email().includes("@") && email().length > 3
  return (
    <Page
      title="TextField"
      description="组合式字段：Label + 输入框 + Description/FieldError 一次排好，校验文案自动让位。"
    >
      <Example title="带校验" note="invalid 时标签变红、描边变红，错误文案取代描述。">
        <View style={{ width: "100%", maxWidth: 420, gap: 16 }}>
          <TextField
            label="bot 名字"
            placeholder="例如：调研助理"
            required
            value={name()}
            onChange={(t) => name.set(t)}
            description="2–20 个字符，之后可以改。"
            error={name().length > 0 && name().length < 2 ? "太短了" : undefined}
          />
          <TextField
            label="通知邮箱"
            keyboardType="email-address"
            value={email()}
            onChange={(t) => email.set(t)}
            description="重要的事会发到这里。"
            error={emailOk() ? undefined : "看起来不是一个邮箱地址"}
          />
        </View>
      </Example>
    </Page>
  )
}

export function TextAreaPage() {
  return (
    <Page title="TextArea" description="多行文本：最小 80pt 高，其余与 Input 同一套字段样式。">
      <Example title="基础" note="换行用 Shift+Return 或 Option+Return（桌面）；提交键可按需配置。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <TextField
            label="它要做什么？"
            placeholder="用一两句话描述这份工作"
            multiline
            description="描述越具体，bot 越少问你。"
          />
        </View>
        <View style={{ width: "100%", maxWidth: 420 }}>
          <TextArea placeholder="直接的多行输入（不带标签）" />
        </View>
      </Example>
    </Page>
  )
}

export function InputGroupPage() {
  return (
    <Page
      title="InputGroup"
      description="给输入框加前缀/后缀：单位、协议、按钮都放在贴边的格子里。"
    >
      <Example title="前后缀" note="前缀格用 surface-secondary 底色并画一条分隔线。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <InputGroup
            prefix={<Text style={{ fontSize: 13, color: tc("muted") }}>https://</Text>}
            suffix={<Text style={{ fontSize: 13, color: tc("muted") }}>.pally.app</Text>}
            input={<InputField placeholder="workspace" variant="secondary" style={{ borderWidth: 0 }} />}
          />
        </View>
        <View style={{ width: "100%", maxWidth: 420 }}>
          <InputGroup
            suffix={<Text style={{ fontSize: 13, color: tc("muted") }}>pt</Text>}
            input={<InputField placeholder="0" variant="secondary" style={{ borderWidth: 0 }} />}
          />
        </View>
      </Example>
    </Page>
  )
}

export function InputOTPPage() {
  const code = signal("")
  return (
    <Page title="InputOTP" description="一次性验证码：等宽方格，每格一位，粘贴会填满。">
      <Example title="六位验证码" note="隐藏一个真实输入框驱动显示（COMPAT C-OTP1），聚焦/退格/粘贴都正常。">
        <View style={{ width: "100%", maxWidth: 360, gap: 8 }}>
          <Label>验证码</Label>
          <InputOTP length={6} value={code()} onChange={(v) => code.set(v.slice(0, 6))} />
          <Description>输入 6 位数字，{code().length}/6</Description>
        </View>
      </Example>
    </Page>
  )
}

export function SearchFieldPage() {
  const q = signal("")
  return (
    <Page title="SearchField" description="带放大镜与清除按钮的搜索框；有内容时右侧才出现清除。">
      <Example title="基础" note="清除按钮是一个 18pt 的圆点，按下清空并保持聚焦。" layout="column">
        <View style={{ width: "100%", maxWidth: 420 }}>
          <SearchField value={q()} onChange={(t) => q.set(t)} placeholder="搜索 bot、任务或文件" />
        </View>
        <View style={{ width: "100%", maxWidth: 420 }}>
          <SearchField placeholder="空状态（没有清除按钮）" />
        </View>
      </Example>
    </Page>
  )
}

export function NumberFieldPage() {
  const n = signal(3)
  return (
    <Page title="NumberField" description="数字输入：右侧一对上下步进按钮，夹在 min/max 之间。">
      <Example title="带步进" note="每次 ±step；到边界后按钮不再改变值。">
        <View style={{ width: "100%", maxWidth: 260 }}>
          <NumberField label="并行任务数" value={n()} min={1} max={8} onChange={(v) => n.set(v)} description="1–8，默认 3。" />
        </View>
      </Example>
    </Page>
  )
}

/* ── Checkbox ────────────────────────────────────────────────────────────── */
export function CheckboxPage() {
  const a = signal(true)
  const b = signal(false)
  const all = signal(false)
  return (
    <Page
      title="Checkbox"
      description="复选框：16pt 方格、圆角 radius-md，选中时底色变 accent 并画勾。"
    >
      <Example title="基础" note="状态由调用方持有（checked + onChange），组件只负责画与无障碍。" layout="column">
        <Checkbox label="允许 bot 读取剪贴板" checked={a()} onChange={(v) => a.set(v)} />
        <Checkbox label="允许 bot 打开浏览器" checked={b()} onChange={(v) => b.set(v)} />
        <Checkbox label="禁用状态" disabled checked />
      </Example>

      <Example title="带描述" note="描述在标签下方，字号 12、muted 色。">
        <Checkbox
          label="高风险操作需要二次确认"
          description="删除文件、对外发送消息这类动作会先停下来问你，并用系统认证确认身份。"
          checked={a()}
          onChange={(v) => a.set(v)}
        />
      </Example>

      <Example title="不确定态" note="indeterminate 表示「部分选中」：无障碍上读出 mixed，按一下变全选。">
        <Checkbox
          label="全选应用"
          indeterminate={!all()}
          checked={all()}
          onChange={(v) => all.set(v)}
        />
      </Example>
    </Page>
  )
}

export function CheckboxGroupPage() {
  const picked = signal<Record<string, boolean>>({ mail: true, calendar: false, crm: false })
  const toggle = (k: string, v: boolean) => picked.update((p) => ({ ...p, [k]: v }))
  return (
    <Page title="CheckboxGroup" description="一组复选框：组负责标签与描述，每一项仍是独立 Checkbox。">
      <Example title="竖排" note="HeroUI 的 CheckboxGroup 也支持 value 数组；这里用 Record 表达更直接。" layout="column">
        <CheckboxGroup label="bot 可以用哪些应用" description="之后随时可以在设置里改。">
          <Checkbox label="邮件" checked={picked().mail} onChange={(v) => toggle("mail", v)} />
          <Checkbox label="日历" checked={picked().calendar} onChange={(v) => toggle("calendar", v)} />
          <Checkbox label="CRM" checked={picked().crm} onChange={(v) => toggle("crm", v)} />
        </CheckboxGroup>
      </Example>
    </Page>
  )
}

/* ── Radio ───────────────────────────────────────────────────────────────── */
export function RadioGroupPage() {
  const v = signal("weekly")
  return (
    <Page
      title="RadioGroup"
      description="单选组：圆形指示器，选中时外圈 accent、内点实心；组内互斥由调用方保证。"
    >
      <Example title="竖排" note="每一项是 BaseRadio，value 由 RadioGroup 的父级持有。" layout="column">
        <RadioGroup label="摘要频率" description="决定什么时候给你发总结。">
          <Radio
            label="每天"
            checked={v() === "daily"}
            onChange={() => v.set("daily")}
          />
          <Radio
            label="每周"
            description="周一早上 9 点"
            checked={v() === "weekly"}
            onChange={() => v.set("weekly")}
          />
          <Radio
            label="只在有结果时"
            checked={v() === "onDone"}
            onChange={() => v.set("onDone")}
          />
        </RadioGroup>
      </Example>

      <Example title="横排" note="orientation 设成 horizontal：标签并排，间距 16。" layout="column">
        <RadioGroup label="执行环境" orientation="horizontal">
          <Radio label="本机" checked={v() === "local"} onChange={() => v.set("local")} />
          <Radio label="云端" checked={v() === "cloud"} onChange={() => v.set("cloud")} />
        </RadioGroup>
      </Example>
    </Page>
  )
}

/* ── Switch ──────────────────────────────────────────────────────────────── */
export function SwitchPage() {
  const a = signal(true)
  const b = signal(false)
  return (
    <Page
      title="Switch"
      description="开关：轨道 + 拇指，选中时轨道变 accent、拇指移到右端。"
    >
      <Example title="基础" note="三档：sm 32×16 / md 40×20 / lg 48×24。" layout="column">
        <Switch label="自动审批低风险任务" checked={a()} onChange={(v) => a.set(v)} />
        <Switch label="夜间不打扰" checked={b()} onChange={(v) => b.set(v)} />
        <Switch label="禁用（开）" disabled checked />
      </Example>

      <Example title="尺寸" note="拇指高度约为轨道高的 4/5，切换动画 300ms out-fluid 曲线。">
        <Row label="small">
          <Switch size="sm" checked={a()} onChange={(v) => a.set(v)} />
        </Row>
        <Row label="medium">
          <Switch size="md" checked={a()} onChange={(v) => a.set(v)} />
        </Row>
        <Row label="large">
          <Switch size="lg" checked={a()} onChange={(v) => a.set(v)} />
        </Row>
      </Example>

      <Example title="带描述" note="描述在标签下方，与复选框同款排版。">
        <Switch
          label="允许 bot 在后台继续工作"
          description="关掉后，任务只在你打开应用时推进。"
          checked={a()}
          onChange={(v) => a.set(v)}
        />
      </Example>
    </Page>
  )
}

/* ── Select ──────────────────────────────────────────────────────────────── */
export function SelectPage() {
  const open = signal(false)
  const value = signal("")
  return (
    <Page
      title="Select"
      description="下拉选择：触发器与 Input 同一套字段外观，展开后是一个浮层（手机上变 sheet）。"
    >
      <Example title="触发器" note="未选时显示 placeholder（field-placeholder 色），右侧 chevrons 指示可展开。" layout="column">
        <View style={{ width: "100%", maxWidth: 320 }}>
          <Label>默认模型</Label>
          <View style={{ height: 6 }} />
          <SelectTrigger
            value={value()}
            placeholder="选一个模型"
            open={open()}
            onPress={() => open.update((v) => !v)}
          />
          <If when={open()}>
            <View
              style={{
                marginTop: 6,
                borderRadius: radius.xl,
                backgroundColor: tc("overlay"),
                padding: 4,
                gap: 2,
                borderWidth: 1,
                borderColor: tc("border"),
              }}
            >
              <Each of={["claude-sonnet", "gpt-5", "本地 llama"]}>
                {(m) => (
                  <View
                    onPress={() => {
                      value.set(m())
                      open.set(false)
                    }}
                    role="button"
                    activeStyle={{ backgroundColor: tc("default") }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: radius.md,
                    }}
                  >
                    <Text style={{ fontSize: 14, color: tc("overlay-foreground") }}>{m()}</Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </View>
      </Example>

      <Example title="禁用" note="禁用时降到 50% 且点不开。" layout="column">
        <View style={{ width: "100%", maxWidth: 320 }}>
          <SelectTrigger value="未连接本机 pally" disabled />
        </View>
      </Example>
    </Page>
  )
}

/* ── Label / Description / FieldError ────────────────────────────────────── */
export function FieldPartsPage() {
  return (
    <Page
      title="Label"
      description="表单的四个零件：Label（可选红星）、Description（灰字说明）、FieldError（红色错误）、Fieldset（分组）。"
    >
      <Example title="Label" note="required 在右边加一个 danger 色的 *；invalid 让整行变红。" layout="column">
        <Label>普通标签</Label>
        <Label required>必填标签</Label>
        <Label invalid>出错时的标签</Label>
        <Label disabled>禁用时的标签</Label>
      </Example>
      <Example title="Description 与 FieldError" note="同一个位置二选一：有错误时错误文案顶替说明。" layout="column">
        <Description>这是一段说明文字（12pt muted）。</Description>
        <FieldError>这是一段错误文案（12pt danger + 图标）。</FieldError>
      </Example>
      <Example title="Fieldset" layout="column">
        <Fieldset legend="连接方式" description="选一种 bot 连到本机 pally 的方式。">
          <RadioGroup>
            <Radio label="本地 IPC（最快）" checked onChange={() => {}} />
            <Radio label="经过中继（跨设备）" checked={false} onChange={() => {}} />
          </RadioGroup>
        </Fieldset>
      </Example>
    </Page>
  )
}

/* ── Form ────────────────────────────────────────────────────────────────── */
export function FormPage() {
  const name = signal("调研助理")
  const dryRun = signal(true)
  return (
    <Page title="Form" description="一个完整的示例表单：字段、开关、明细与提交，间距按 HeroUI 的 form.css（gap-24）。">
      <Example title="新建 bot" note="宽窗口一行两个字段，窄窗口自动一列（响应所选视口）。" layout="column">
        <View style={{ width: "100%", maxWidth: 560 }}>
          <Form>
            <View
              style={{
                flexDirection: "row",
                gap: 16,
                flexWrap: "wrap",
              }}
            >
              <View style={{ flex: 1, minWidth: 200 }}>
                <TextField
                  label="名字"
                  required
                  value={name()}
                  onChange={(t) => name.set(t)}
                  placeholder="例如：调研助理"
                />
              </View>
              <View style={{ flex: 1, minWidth: 200 }}>
                <TextField label="归属" placeholder="个人 / 团队" />
              </View>
            </View>
            <TextField
              label="它要做什么？"
              multiline
              placeholder="用一两句话描述这份工作"
              description="描述越具体，bot 越少问你。"
            />
            <Switch
              label="先在草稿里试运行"
              description="所有对外发送的动作都会生成草稿，等你确认。"
              checked={dryRun()}
              onChange={(v) => dryRun.set(v)}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button variant="primary">创建</Button>
              <Button variant="ghost">取消</Button>
            </View>
          </Form>
        </View>
      </Example>
    </Page>
  )
}

/* ── Description / FieldError / Fieldset 单独成页 ──────────────────────────
 * description.css：`text-xs text-muted`（12pt）
 * field-error.css：`text-xs text-danger`，带 12pt 的圆警图标时更易读
 * fieldset.css：`flex flex-col gap-4`，legend 是组标题
 */
export function DescriptionPage() {
  return (
    <Page title="Description" description="字段下方的补充说明：12pt、muted 色，可以多行。">
      <Example title="单行与多行" note="与 Label 同列左对齐；有错误时它会被 FieldError 顶替。" layout="column">
        <Description>这是一个单行说明。</Description>
        <View style={{ maxWidth: 380 }}>
          <Description>
            这是一段较长的说明：bot 只会读取你在设置里逐个放开的应用与目录，默认全部关闭；任何写操作都会先停下来等你确认。
          </Description>
        </View>
      </Example>
      <Example title="在字段里" note="TextField / NumberField / Switch 的 description 都走这里。">
        <View style={{ width: "100%", maxWidth: 380 }}>
          <TextField
            label="并发数"
            defaultValue="3"
            description="同时执行的任务上限；机器吃力时可以调小。"
          />
        </View>
      </Example>
    </Page>
  )
}

export function FieldErrorPage() {
  const v = signal("bad")
  return (
    <Page title="FieldError" description="校验失败的提示：12pt、danger 色，带一个小圆警图标。">
      <Example title="独立使用" note="通常紧贴在出错的字段下方，5pt 间距。" layout="column">
        <FieldError>这是一个错误文案。</FieldError>
        <FieldError>密钥格式不对：应以 sk- 开头，且长度不少于 20 位。</FieldError>
      </Example>
      <Example title="在字段里" note="有 error 时字段描边变红、Description 让位。">
        <View style={{ width: "100%", maxWidth: 380 }}>
          <TextField
            label="邮箱"
            value={v()}
            onChange={(t) => v.set(t)}
            description="重要的事会发到这里。"
            error={v().includes("@") ? undefined : "看起来不是一个邮箱地址"}
          />
        </View>
      </Example>
    </Page>
  )
}

export function FieldsetPage() {
  return (
    <Page title="Fieldset" description="把一组相关字段框在一起：组标题（legend）+ 说明 + 内容。">
      <Example title="基础" note="组本身不画边框（HeroUI 的 fieldset 只用间距分层）。" layout="column">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <Fieldset legend="通知方式" description="选一种，之后可以改。">
            <RadioGroup>
              <Radio label="只在需要你决定时" checked onChange={() => {}} />
              <Radio label="每天汇总一次" checked={false} onChange={() => {}} />
              <Radio label="关掉所有通知" checked={false} onChange={() => {}} />
            </RadioGroup>
          </Fieldset>
        </View>
      </Example>
      <Example title="带开关的组" note="同一组里混排不同控件很常见。">
        <View style={{ width: "100%", maxWidth: 460 }}>
          <Fieldset legend="后台行为" description="关掉后，任务只在你打开应用时推进。">
            <Switch label="允许后台继续工作" checked onChange={() => {}} />
            <Switch label="完成后播放声音" checked={false} onChange={() => {}} />
          </Fieldset>
        </View>
      </Example>
    </Page>
  )
}

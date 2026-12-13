// [INPUT]: 依赖 ../components/ui 表单组件与 nsgo 运行时
// [OUTPUT]: 导出表单类演示组件（勾选/开关/单选/滑杆/选择/组合/补全/数字/验证码/字段组/输入组）
// [POS]: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, Text, View } from "nsgo";
import { Autocomplete } from "../components/ui/autocomplete";
import { Checkbox, type CheckboxChecked } from "../components/ui/checkbox";
import { CheckboxGroup } from "../components/ui/checkbox-group";
import { Combobox } from "../components/ui/combobox";
import {
  Composer,
  ComposerActionGroup,
  ComposerActions,
  ComposerInput,
  ComposerItem,
  ComposerList,
  ComposerPopup,
  ComposerStatus,
  ComposerSubmit,
  useComposer,
} from "../components/ui/composer";
import { Field, FieldDescription, FieldError, FieldLabel } from "../components/ui/field";
import { Fieldset, FieldsetLegend } from "../components/ui/fieldset";
import { Form } from "../components/ui/form";
import { Icon } from "../components/ui/icon";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "../components/ui/input-group";
import { Label } from "../components/ui/label";
import { NumberField } from "../components/ui/number-field";
import { OTPField } from "../components/ui/otp-field";
import { Radio, RadioGroup } from "../components/ui/radio-group";
import { Select } from "../components/ui/select";
import { Slider, SliderValue } from "../components/ui/slider";
import { Switch } from "../components/ui/switch";
import { token } from "nsgo";

const FRUITS = ["Apple", "Banana", "Cherry", "Grape", "Lemon", "Mango", "Orange", "Peach"].map((f) => ({
  value: f.toLowerCase(),
  title: f,
}));

export function CheckboxDemo() {
  const a = signal(true);
  const b = signal(false);
  const c = signal<CheckboxChecked>("indeterminate");
  return (
    <View class="flex-col gap-2.5">
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={a()} onChange={(v) => a.set(v)} accessibilityLabel="已选" />
        <Label>已选</Label>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={b()} onChange={(v) => b.set(v)} accessibilityLabel="未选" />
        <Label>未选</Label>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={c()} onChange={() => c.set(c() === "indeterminate" ? true : "indeterminate")} accessibilityLabel="部分选" />
        <Label>部分选（点按切换）</Label>
      </View>
    </View>
  );
}

export function CheckboxGroupDemo() {
  const vals = signal<string[]>(["notifications"]);
  const toggle = (v: string, on: boolean) => {
    vals.set(on ? [...vals(), v] : vals().filter((x) => x !== v));
  };
  return (
    <CheckboxGroup>
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={vals().includes("notifications")} onChange={(on) => toggle("notifications", on)} />
        <Label>通知</Label>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={vals().includes("email")} onChange={(on) => toggle("email", on)} />
        <Label>邮件摘要</Label>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Checkbox checked={vals().includes("weekly")} onChange={(on) => toggle("weekly", on)} />
        <Label>周报</Label>
      </View>
    </CheckboxGroup>
  );
}

export function SwitchDemo() {
  const on = signal(true);
  const off = signal(false);
  return (
    <View class="flex-col gap-2.5">
      <View class="flex flex-row items-center gap-2">
        <Switch checked={on()} onChange={(v) => on.set(v)} />
        <Label>深色模式（{on() ? "开" : "关"}）</Label>
      </View>
      <View class="flex flex-row items-center gap-2">
        <Switch checked={off()} onChange={(v) => off.set(v)} />
        <Label>自动保存</Label>
      </View>
      <View class="flex flex-row items-center gap-2 opacity-64">
        <Switch checked disabled />
        <Label>禁用态</Label>
      </View>
    </View>
  );
}

export function RadioGroupDemo() {
  const v = signal("card");
  return (
    <RadioGroup value={v()} onChange={(x) => v.set(x)}>
      <Radio value="card" label="银行卡" />
      <Radio value="alipay" label="支付宝" />
      <Radio value="wechat" label="微信支付" />
    </RadioGroup>
  );
}

export function SliderDemo() {
  const v = signal(65);
  const range = signal<[number, number]>([20, 80]);
  return (
    <View class="w-60 flex-col gap-4">
      <View class="flex-col gap-1.5">
        <SliderValue value={v()} format={(x) => `${x}%`} />
        <Slider value={v()} onChange={(x) => v.set(Array.isArray(x) ? x[0] : x)} />
      </View>
      <View class="flex-col gap-1.5">
        <SliderValue value={range()} />
        <Slider
          value={range()}
          onChange={(x) => {
            if (Array.isArray(x)) range.set(x);
          }}
        />
      </View>
    </View>
  );
}

export function SelectDemo() {
  const v = signal<string | null>("banana");
  return (
    <View class="w-52">
      <Select
        items={FRUITS}
        value={v()}
        placeholder="选择水果"
        searchable
        searchPlaceholder="搜索水果…"
        onChange={(x) => v.set(x)}
      />
    </View>
  );
}

export function ComboboxDemo() {
  const v = signal<string[]>(["apple"]);
  const multi = signal<string[]>(["apple", "banana"]);
  return (
    <View class="w-56 flex-col gap-3">
      <Combobox items={FRUITS} value={v()} placeholder="单选水果" onChange={(x) => v.set(x)} />
      <Combobox items={FRUITS} value={multi()} multiple placeholder="多选水果" onChange={(x) => multi.set(x)} />
    </View>
  );
}

const MEMBERS = ["Ana", "Bo", "Chen", "Dana", "Eli"];

function MentionSuggestions() {
  const composer = useComposer();
  const renderSuggestions = () => {
    const query = composer.queryOf();
    if (!query || query.trigger !== "@") return null;
    const matched = MEMBERS.filter((m) => m.toLowerCase().includes(query.query.toLowerCase()));
    return (
      <ComposerPopup>
        <ComposerList>
          {matched.length > 0 ? (
            matched.map((m) => <ComposerItem value={m} icon="user" highlighted={m === matched[0]} />)
          ) : (
            <ComposerStatus>无匹配成员</ComposerStatus>
          )}
        </ComposerList>
      </ComposerPopup>
    );
  };
  return <View>{renderSuggestions()}</View>;
}

export function ComposerDemo() {
  const text = signal("");
  const adaptiveText = signal("");
  return (
    <View class="w-80 flex-col gap-3">
      <Composer value={text()} onValueChange={(t) => text.set(t)} onSubmit={() => text.set("")}>
        <MentionSuggestions />
        <ComposerInput placeholder="输入消息，@ 提及成员…" />
        <ComposerActions>
          <ComposerActionGroup>
            <Icon name="image" size={16} color={token("muted-foreground")} />
            <Icon name="paperclip" size={16} color={token("muted-foreground")} />
          </ComposerActionGroup>
          <ComposerActionGroup align="end">
            <ComposerSubmit />
          </ComposerActionGroup>
        </ComposerActions>
      </Composer>
      <Composer layout="adaptive" value={adaptiveText()} onValueChange={(t) => adaptiveText.set(t)}>
        <ComposerInput placeholder="自适应单行，换行后展开…" />
        <ComposerActions>
          <ComposerActionGroup>
            <Icon name="image" size={16} color={token("muted-foreground")} />
            <Icon name="paperclip" size={16} color={token("muted-foreground")} />
          </ComposerActionGroup>
          <ComposerActionGroup align="end">
            <ComposerSubmit />
          </ComposerActionGroup>
        </ComposerActions>
      </Composer>
    </View>
  );
}

export function AutocompleteDemo() {
  const q = signal("");
  const picked = signal("");
  return (
    <View class="w-56 flex-col gap-2">
      <Autocomplete
        items={FRUITS}
        placeholder="输入以补全…"
        onQueryChange={(t) => q.set(t)}
        onValueChange={(t) => picked.set(t)}
      />
      <Text class="text-xs text-muted-foreground">查询：{q() || "—"} · 已选：{picked() || "—"}</Text>
    </View>
  );
}

export function NumberFieldDemo() {
  const n = signal<number | null>(3);
  return (
    <View class="w-52 flex-col gap-2">
      <NumberField value={n()} min={0} max={10} onChange={(x) => n.set(x)} placeholder="0–10" />
      <Text class="text-xs text-muted-foreground">当前值：{n() === null ? "（空）" : n()}</Text>
    </View>
  );
}

export function OtpFieldDemo() {
  const code = signal("");
  const done = signal(false);
  return (
    <View class="flex-col items-center gap-2">
      <OTPField
        length={6}
        value={code()}
        onChange={(t) => {
          code.set(t);
          done.set(t.length === 6);
        }}
      />
      <Text class="text-xs text-muted-foreground">{done() ? "验证完成" : code() ? `已输入 ${code().length}/6` : "输入 6 位验证码"}</Text>
    </View>
  );
}

export function FieldDemo() {
  const email = signal("");
  const error = signal("");
  return (
    <Form class="w-60 flex-col gap-4">
      <Field>
        <FieldLabel>邮箱</FieldLabel>
        <View class="w-full">
          <InputGroup>
            <InputGroupAddon>
              <Icon name="mail" size={16} color={token("muted-foreground")} />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="you@example.com"
              value={email()}
              invalid={Boolean(error())}
              onChange={(t) => {
                email.set(t);
                error.set("");
              }}
            />
          </InputGroup>
        </View>
        <FieldDescription>我们不会把邮箱分享给任何人。</FieldDescription>
        {error() ? <FieldError>{error()}</FieldError> : null}
      </Field>
      <Text class="text-xs text-muted-foreground" onPress={() => error.set(email().includes("@") ? "" : "邮箱格式不正确")}>
        点此校验
      </Text>
    </Form>
  );
}

export function FieldsetDemo() {
  const plan = signal("pro");
  return (
    <Fieldset class="flex flex-col gap-3">
      <FieldsetLegend>套餐</FieldsetLegend>
      <RadioGroup value={plan()} onChange={(x) => plan.set(x)}>
        <Radio value="free" label="免费版" />
        <Radio value="pro" label="专业版" />
        <Radio value="team" label="团队版" />
      </RadioGroup>
    </Fieldset>
  );
}

export function FormDemo() {
  const name = signal("");
  const submitted = signal("");
  return (
    <Form class="w-60 flex-col gap-3">
      <Field>
        <FieldLabel>项目名称</FieldLabel>
        <View class="w-full">
          <InputGroup>
            <InputGroupInput placeholder="例如：官网改版" value={name()} onChange={(t) => name.set(t)} />
            <InputGroupAddon align="inline-end">
              <InputGroupText>{`${name().length}/20`}</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </View>
      </Field>
      <View
        role="button"
        accessibilityLabel="提交表单"
        onPress={() => submitted.set(name().trim() ? `已提交：${name()}` : "请先填写名称")}
        class="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg bg-primary px-3"
      >
        <Text class="text-sm font-medium text-primary-foreground">提交</Text>
      </View>
      {submitted() ? <Text class="text-xs text-muted-foreground">{submitted()}</Text> : null}
    </Form>
  );
}

export function InputGroupDemo() {
  const query = signal("");
  return (
    <View class="w-64 flex-col gap-3">
      <InputGroup>
        <InputGroupAddon>
          <Icon name="search" size={16} color={token("muted-foreground")} />
        </InputGroupAddon>
        <InputGroupInput placeholder="搜索…" value={query()} onChange={(t) => query.set(t)} />
        <InputGroupAddon align="inline-end">
          <InputGroupText>⌘K</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>https://</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput placeholder="example.com" />
      </InputGroup>
    </View>
  );
}

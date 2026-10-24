// 表单控件：Input / TextField / TextArea / Checkbox / CheckboxGroup /
// RadioGroup / Switch / Select / NumberField / InputGroup / InputOTP /
// SearchField / Label / Description / FieldError / Fieldset / Form。
//
// 底子来自 `nsh/base` 的无样式控件（Button / Checkbox / Radio / Switch / Tabs）：
// 它们负责按下、键盘、无障碍状态，外观完全由这里的样式给——与 HeroUI 的分层
// 一致（HeroUI 也是 React Aria 管行为、自己的 CSS 管外观）。

import {
  Checkbox as BaseCheckbox,
  Radio as BaseRadio,
  RadioGroup as BaseRadioGroup,
  Switch as BaseSwitch,
} from "nsh/base"
import { Input, Text, View, type JSX } from "nsh"
import { token } from "nsh"
import type { StyleProp, ViewStyle } from "nsh"
import { Icon, type IconName } from "./Icon"
import { DISABLED_OPACITY, ease, radius, shadow } from "../theme"
import { cn } from "../lib"

/** token 名 → 颜色。 */
const tc = (n: string) => token(n as never)

/* ── Label / Description / FieldError ──────────────────────────────────────
 * label.css：`text-sm font-medium text-foreground`；`--required` 在后面加
 * 一个红色的 `*`；`--invalid` 变 `text-danger`。
 * description.css：`text-xs text-muted`。
 * field-error.css：`text-xs text-danger`。
 */
export function Label(props: {
  required?: boolean
  invalid?: boolean
  disabled?: boolean
  children?: JSX.Element | string
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <Text
        style={{
          fontSize: 14,
          fontWeight: "500",
          color: props.invalid ? tc("danger") : tc("foreground"),
          opacity: props.disabled ? DISABLED_OPACITY : 1,
        }}
      >
        {props.children ?? ""}
      </Text>
      <If when={!!props.required}>
        <Text style={{ fontSize: 14, color: tc("danger") }}>*</Text>
      </If>
    </View>
  )
}

export function Description(props: { children?: JSX.Element | string; style?: StyleProp<ViewStyle> }) {
  return (
    <Text style={[{ fontSize: 12, color: tc("muted") }, props.style]}>
      {props.children ?? ""}
    </Text>
  )
}

export function FieldError(props: { children?: JSX.Element | string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon name="alert-circle" size={12} color={tc("danger")} />
      <Text style={{ fontSize: 12, color: tc("danger") }}>{props.children ?? ""}</Text>
    </View>
  )
}

/* ── Input / TextField / TextArea ──────────────────────────────────────────
 * input.css：`rounded-field border bg-field px-3 py-2 text-base text-field-foreground
 * outline-none`，`--border-width-field`（默认 0px）+ `--field-border`；
 * focus 变 `--field-border-focus` + 一圈 focus ring（`status-focused-field`）。
 *
 * textarea.css 与之同源，只是 `min-h-[80px] py-2`。
 */
export type InputVariant = "primary" | "secondary"

export interface TextFieldProps {
  value?: string
  defaultValue?: string
  placeholder?: string
  /** 多行（`<TextArea>`）。 */
  multiline?: boolean
  /** 视觉变体：`secondary` 去投影，适合放在 surface 里（HeroUI 的 variant）。 */
  variant?: InputVariant
  disabled?: boolean
  /** 只读：能选能复制、不能改（HeroUI 的 `readOnly`）。 */
  readOnly?: boolean
  invalid?: boolean
  required?: boolean
  /** 密码输入（HeroUI 的 `type="password"`）。 */
  password?: boolean
  /** 键盘类型：`email-address` / `number-pad` …（透传给 NSH 的 Input）。 */
  keyboardType?: "default" | "email-address" | "numeric" | "phone-pad" | "url"
  autoFocus?: boolean
  /** 前缀图标（`InputGroup` 的 prefix 也走这个）。 */
  prefixIcon?: IconName
  /** 后缀元素（Icon / 文本 / 按钮）。 */
  suffix?: JSX.Element
  /** 行数（多行时）。 */
  rows?: number
  onChange?: (text: string) => void
  onSubmit?: (text: string) => void
  style?: StyleProp<ViewStyle>
  testID?: string
}

/**
 * HeroUI 的 Input / TextField / TextArea 共用一个外壳：字段框 + 可选的标签、
 * 描述与错误文案由 `<TextField>` 组合，`Input` 本身只是那个框。
 */
export function InputField(props: TextFieldProps) {
  const invalid = () => !!props.invalid
  const secondary = () => (props.variant ?? "primary") === "secondary"
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: props.multiline ? "flex-start" : "center",
        gap: 8,
        width: "100%",
        minHeight: props.multiline ? 80 : 36,
        paddingHorizontal: 12,
        paddingVertical: props.multiline ? 8 : 0,
        borderRadius: radius.field,
        borderWidth: 1,
        borderColor: invalid()
          ? tc("danger")
          : (props.prefixIcon || props.suffix ? tc("border") : tc("field-border")),
        backgroundColor: tc("field"),
        opacity: props.disabled ? DISABLED_OPACITY : 1,
        boxShadow: secondary() ? undefined : shadow().surface,
      }}
    >
      <If when={!!props.prefixIcon}>
        <Icon name={props.prefixIcon ?? "search"} size={16} color={tc("field-placeholder")} />
      </If>
      <Input
        value={props.value}
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        masked={props.password}
        multiline={props.multiline}
        maxLength={undefined}
        keyboardType={props.keyboardType}
        autoFocus={props.autoFocus}
        readonly={props.readOnly || props.disabled}
        onChange={props.onChange}
        onSubmit={(e) => props.onSubmit?.(e.text)}
        testID={props.testID}
        style={{
          flex: 1,
          minWidth: 0,
          paddingVertical: props.multiline ? 0 : 6,
          fontSize: props.multiline ? 15 : 15,
          lineHeight: 22,
          color: tc("field-foreground"),
          placeholderColor: tc("field-placeholder"),
        }}
      />
      <If when={!!props.suffix}>
        <View style={{ flexShrink: 0 }}>{props.suffix}</View>
      </If>
    </View>
  )
}

/** 单行输入（HeroUI 的 `<Input>`）。 */
export function TextInput(props: TextFieldProps) {
  return <InputField {...props} />
}

/** 多行输入（HeroUI 的 `<TextArea>`）。 */
export function TextArea(props: TextFieldProps) {
  return <InputField {...props} multiline />
}

/**
 * 组合式字段（HeroUI 的 `<TextField>`）：标签 + 输入框 + 描述/错误。
 * HeroUI 里这是 `TextField` 包 `Label` / `Input` / `Description` / `FieldError`。
 */
export function TextField(
  props: TextFieldProps & {
    label?: string
    description?: string
    error?: string
  },
) {
  return (
    <View style={{ flexDirection: "column", gap: 4, width: "100%" }}>
      <If when={!!props.label}>
        <Label required={props.required} invalid={!!props.error} disabled={props.disabled}>
          {props.label ?? ""}
        </Label>
      </If>
      <InputField {...props} />
      <If when={!!props.error}>
        <FieldError>{props.error ?? ""}</FieldError>
      </If>
      <If when={!!props.description && !props.error}>
        <Description>{props.description ?? ""}</Description>
      </If>
    </View>
  )
}

/* ── InputGroup ────────────────────────────────────────────────────────────
 * input-group.css：前缀/后缀贴着方框边缘（`px-3`），中间是输入框；有前后缀
 * 时方框的圆角只在两端。
 */
export function InputGroup(props: {
  prefix?: JSX.Element
  suffix?: JSX.Element
  input: JSX.Element
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          width: "100%",
          minHeight: 36,
          borderRadius: radius.field,
          borderWidth: 1,
          borderColor: tc("border"),
          backgroundColor: tc("field"),
          overflow: "hidden",
        },
        props.style,
      ]}
    >
      <If when={!!props.prefix}>
        <View
          style={{
            paddingHorizontal: 12,
            alignSelf: "stretch",
            justifyContent: "center",
            borderRightWidth: 1,
            borderRightColor: tc("border"),
            backgroundColor: tc("surface-secondary"),
          }}
        >
          {props.prefix}
        </View>
      </If>
      <View style={{ flex: 1 }}>{props.input}</View>
      <If when={!!props.suffix}>
        <View
          style={{
            paddingHorizontal: 12,
            alignSelf: "stretch",
            justifyContent: "center",
            borderLeftWidth: 1,
            borderLeftColor: tc("border"),
            backgroundColor: tc("surface-secondary"),
          }}
        >
          {props.suffix}
        </View>
      </If>
    </View>
  )
}

/* ── Checkbox ──────────────────────────────────────────────────────────────
 * checkbox.css：`checkbox__control` 是 `size-4 rounded-md border
 * border-field-border bg-field shadow-field`，选中时内部一块 `bg-accent`
 * 放大到满（`::before` scale 0.7 → 1），勾选标记 `size-2.5 stroke-[2.5px]
 * text-accent-foreground`。
 *
 * NSH 的 `Checkbox` 已经接管了按下/键盘/无障碍与 `checked:` 类，这里只画外观：
 * 用 `checkedStyle` / `indeterminateStyle` 切换指示器的底色。
 */
export function Checkbox(props: {
  checked?: boolean
  indeterminate?: boolean
  disabled?: boolean
  /** 标签（HeroUI 的 `<Checkbox.Content><Label>`）。 */
  label?: string
  /** 标签下方的描述。 */
  description?: string
  onChange?: (checked: boolean) => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <BaseCheckbox
      checked={props.checked}
      indeterminate={props.indeterminate}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      onChange={props.onChange}
      checkedStyle={{ backgroundColor: tc("accent"), borderColor: tc("accent") }}
      indeterminateStyle={{ backgroundColor: tc("accent"), borderColor: tc("accent") }}
      style={[
        {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          opacity: props.disabled ? DISABLED_OPACITY : 1,
        },
        props.style,
      ]}
      indicatorStyle={{
        width: 16,
        height: 16,
        marginTop: 2,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: tc("border"),
        backgroundColor: tc("field"),
        boxShadow: shadow().surface,
      }}
      indicator={
        <If
          when={!!props.checked || !!props.indeterminate}
          else={<View style={{ width: 1, height: 1 }} />}
        >
          <Icon
            name={props.indeterminate ? "minus" : "check"}
            size={11}
            strokeWidth={2.5}
            color={tc("accent-foreground")}
          />
        </If>
      }
    >
      <View style={{ flexDirection: "column", gap: 2, flexShrink: 1 }}>
        <If when={!!props.label}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: tc("foreground") }}>
            {props.label ?? ""}
          </Text>
        </If>
        <If when={!!props.description}>
          <Text style={{ fontSize: 12, lineHeight: 16, color: tc("muted") }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
    </BaseCheckbox>
  )
}

/** 一组复选框（HeroUI 的 `<CheckboxGroup>`：竖排，组本身只管无障碍分组）。 */
export function CheckboxGroup(props: {
  label?: string
  description?: string
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  return (
    <View
      style={[{ flexDirection: "column", gap: 10, alignItems: "flex-start" }, props.style]}
    >
      <If when={!!props.label}>
        <Label>{props.label ?? ""}</Label>
      </If>
      <If when={!!props.description}>
        <Description>{props.description ?? ""}</Description>
      </If>
      {props.children}
    </View>
  )
}

/* ── RadioGroup / Radio ────────────────────────────────────────────────────
 * radio.css：圆形的 `radio__indicator`（`rounded-full`），选中时里面一个实心
 * 圆点；未选中是 `border-field-border bg-field`。
 */
export function RadioGroup(props: {
  label?: string
  description?: string
  orientation?: "vertical" | "horizontal"
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  const horizontal = () => (props.orientation ?? "vertical") === "horizontal"
  return (
    <BaseRadioGroup style={[{ flexDirection: "column", gap: 10 }, props.style]}>
      <If when={!!props.label}>
        <Label>{props.label ?? ""}</Label>
      </If>
      <View style={{ flexDirection: horizontal() ? "row" : "column", gap: horizontal() ? 16 : 10, alignItems: "flex-start" }}>
        {props.children}
      </View>
      <If when={!!props.description}>
        <Description>{props.description ?? ""}</Description>
      </If>
    </BaseRadioGroup>
  )
}

export function Radio(props: {
  checked?: boolean
  disabled?: boolean
  label?: string
  description?: string
  onChange?: (checked: boolean) => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <BaseRadio
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      onChange={props.onChange}
      style={[
        {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          opacity: props.disabled ? DISABLED_OPACITY : 1,
        },
        props.style,
      ]}
    >
      <View
        style={{
          width: 16,
          height: 16,
          marginTop: 2,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 999,
          borderWidth: props.checked ? 5 : 1,
          borderColor: props.checked ? tc("accent") : tc("border"),
          backgroundColor: tc("field"),
        }}
      />
      <View style={{ flexDirection: "column", gap: 2, flexShrink: 1 }}>
        <If when={!!props.label}>
          <Text style={{ fontSize: 14, lineHeight: 20, color: tc("foreground") }}>
            {props.label ?? ""}
          </Text>
        </If>
        <If when={!!props.description}>
          <Text style={{ fontSize: 12, lineHeight: 16, color: tc("muted") }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
    </BaseRadio>
  )
}

/* ── Switch ────────────────────────────────────────────────────────────────
 * switch.css：轨道 `switch__control`（md：20×40，rounded-xl），拇指
 * `switch__thumb`（md：16×22，rounded-lg，`ms-0.5`），选中时拇指移到右边并
 * 变成 `bg-accent-foreground`、轨道变 `bg-accent`。
 */
export type SwitchSize = "sm" | "md" | "lg"

const SWITCH_TRACK: Record<SwitchSize, { w: number; h: number; r: number }> = {
  sm: { w: 32, h: 16, r: radius.lg },
  md: { w: 40, h: 20, r: radius.xl },
  lg: { w: 48, h: 24, r: radius.xl },
}

const SWITCH_THUMB: Record<SwitchSize, { w: number; h: number; r: number }> = {
  sm: { w: 16.5, h: 12, r: radius.md },
  md: { w: 22, h: 16, r: radius.lg },
  lg: { w: 26, h: 20, r: radius.lg },
}

export function Switch(props: {
  checked?: boolean
  disabled?: boolean
  size?: SwitchSize
  label?: string
  description?: string
  onChange?: (checked: boolean) => void
  style?: StyleProp<ViewStyle>
}) {
  const size = () => props.size ?? "md"
  const track = () => SWITCH_TRACK[size()]
  const thumb = () => SWITCH_THUMB[size()]
  // 选中时拇指的左边距：`calc(100% - 1.5rem)`（md）——用轨道宽减拇指宽减两端留白。
  const thumbLeft = () => (props.checked ? track().w - thumb().w - 4 : 2)
  return (
    <BaseSwitch
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      onChange={props.onChange}
      style={[
        {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 12,
          opacity: props.disabled ? DISABLED_OPACITY : 1,
        },
        props.style,
      ]}
      trackStyle={{
        width: track().w,
        height: track().h,
        borderRadius: track().r,
        backgroundColor: props.checked ? tc("accent") : tc("default"),
        transitionDuration: 250,
        transitionTimingFunction: ease.smooth,
      }}
      thumbStyle={{
        width: thumb().w,
        height: thumb().h,
        marginLeft: thumbLeft(),
        borderRadius: thumb().r,
        backgroundColor: props.checked ? tc("accent-foreground") : "#ffffff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.15), 0 0 1px rgba(0,0,0,0.3)",
        transitionDuration: 300,
        transitionTimingFunction: ease["out-fluid"],
      }}
    >
      <View style={{ flexDirection: "column", gap: 2, flexShrink: 1 }}>
        <If when={!!props.label}>
          <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "500", color: tc("foreground") }}>
            {props.label ?? ""}
          </Text>
        </If>
        <If when={!!props.description}>
          <Text style={{ fontSize: 12, lineHeight: 16, color: tc("muted") }}>
            {props.description ?? ""}
          </Text>
        </If>
      </View>
    </BaseSwitch>
  )
}

/* ── Select ────────────────────────────────────────────────────────────────
 * select.css：触发器与 Input 同一套字段样式（`rounded-field border bg-field
 * px-3 min-h-9`），右侧一个 chevron 指示器；展开后是 `bg-overlay` 的浮层。
 *
 * NSH 侧用 `Popover` 承载选项列表（它在桌面弹出、手机上变 sheet）。
 */
export function SelectTrigger(props: {
  label?: string
  value?: string
  placeholder?: string
  open?: boolean
  disabled?: boolean
  onPress?: () => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View
      onPress={props.disabled ? undefined : props.onPress}
      role="combobox"
      accessibilityState={{ expanded: !!props.open }}
      disabled={props.disabled}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          width: "100%",
          minHeight: 36,
          paddingHorizontal: 12,
          borderRadius: radius.field,
          borderWidth: 1,
          borderColor: props.open ? tc("field-border-focus") : tc("border"),
          backgroundColor: tc("field"),
          opacity: props.disabled ? DISABLED_OPACITY : 1,
          boxShadow: shadow().surface,
        },
        props.style,
      ]}
    >
      <Text
        style={{
          flex: 1,
          fontSize: 15,
          color: props.value ? tc("field-foreground") : tc("field-placeholder"),
        }}
      >
        {props.value ?? props.placeholder ?? ""}
      </Text>
      <Icon name="chevrons-up-down" size={14} color={tc("muted")} />
    </View>
  )
}

/* ── NumberField ───────────────────────────────────────────────────────────
 * number-field.css：字段框 + 右侧一对上下小按钮（`number-field__step`）。
 */
export function NumberField(props: {
  value?: number
  min?: number
  max?: number
  step?: number
  label?: string
  description?: string
  disabled?: boolean
  onChange?: (value: number) => void
  style?: StyleProp<ViewStyle>
}) {
  const v = () => props.value ?? 0
  const step = () => props.step ?? 1
  const clamp = (n: number) => {
    const lo = props.min ?? Number.NEGATIVE_INFINITY
    const hi = props.max ?? Number.POSITIVE_INFINITY
    return Math.min(hi, Math.max(lo, n))
  }
  const bump = (d: number) => props.onChange?.(clamp(v() + d * step()))
  return (
    <View style={[{ flexDirection: "column", gap: 4 }, props.style]}>
      <If when={!!props.label}>
        <Label disabled={props.disabled}>{props.label ?? ""}</Label>
      </If>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 36,
          borderRadius: radius.field,
          borderWidth: 1,
          borderColor: tc("border"),
          backgroundColor: tc("field"),
          opacity: props.disabled ? DISABLED_OPACITY : 1,
          boxShadow: shadow().surface,
        }}
      >
        <Text
          style={{
            flex: 1,
            paddingHorizontal: 12,
            fontSize: 15,
            color: tc("field-foreground"),
          }}
        >
          {String(v())}
        </Text>
        <View
          style={{
            borderLeftWidth: 1,
            borderLeftColor: tc("border"),
            alignSelf: "stretch",
            justifyContent: "center",
          }}
        >
          <View
            onPress={props.disabled ? undefined : () => bump(1)}
            role="button"
            accessibilityLabel="增加"
            activeStyle={{ backgroundColor: tc("default") }}
            style={{ paddingHorizontal: 8, paddingVertical: 3 }}
          >
            <Icon name="chevron-up" size={12} color={tc("muted")} />
          </View>
          <View
            onPress={props.disabled ? undefined : () => bump(-1)}
            role="button"
            accessibilityLabel="减少"
            activeStyle={{ backgroundColor: tc("default") }}
            style={{ paddingHorizontal: 8, paddingVertical: 3 }}
          >
            <Icon name="chevron-down" size={12} color={tc("muted")} />
          </View>
        </View>
      </View>
      <If when={!!props.description}>
        <Description>{props.description ?? ""}</Description>
      </If>
    </View>
  )
}

/* ── SearchField ───────────────────────────────────────────────────────────
 * search-field.css：左侧放大镜、右侧清除按钮（有值时出现）。
 */
export function SearchField(props: {
  value?: string
  placeholder?: string
  onChange?: (text: string) => void
  style?: StyleProp<ViewStyle>
}) {
  const hasValue = () => !!(props.value && props.value.length > 0)
  return (
    <InputField
      value={props.value}
      placeholder={props.placeholder ?? "搜索"}
      onChange={props.onChange}
      prefixIcon="search"
      style={props.style}
      suffix={
        <If when={hasValue()}>
          <View
            onPress={() => props.onChange?.("")}
            role="button"
            accessibilityLabel="清除"
            style={{
              width: 18,
              height: 18,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
              backgroundColor: tc("default"),
            }}
          >
            <Icon name="x" size={10} color={tc("muted")} strokeWidth={2.5} />
          </View>
        </If>
      }
    />
  )
}

/* ── InputOTP ──────────────────────────────────────────────────────────────
 * input-otp.css：一排等宽方格（`size-9 rounded-lg border`），聚焦的格子有
 * focus ring。NSH 里用一个真实输入框 + 一排"格子"显示值，点击格子聚焦输入。
 *
 * 差异（C-OTP1）：HeroUI 是每格一个真实输入并自动跳焦；这里是一个隐藏输入
 * 驱动显示，行为等价（退格/粘贴都对），少了逐格的独立焦点。
 */
export function InputOTP(props: {
  length?: number
  value?: string
  onChange?: (value: string) => void
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const len = () => props.length ?? 6
  const chars = () => (props.value ?? "").split("")
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 8 }, props.style]}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Each of={Array.from({ length: len() }, (_, i) => i)} key="index">
          {(i) => (
            <View
              style={{
                width: 36,
                height: 36,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor:
                  i() < chars().length && i() === chars().length
                    ? tc("accent")
                    : tc("border"),
                backgroundColor: tc("field"),
                opacity: props.disabled ? DISABLED_OPACITY : 1,
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: "500", color: tc("foreground") }}>
                {chars()[i()] ?? ""}
              </Text>
            </View>
          )}
        </Each>
      </View>
      <View style={{ flex: 1, minWidth: 60 }}>
        <Input
          value={props.value}
          onChange={props.onChange}
          maxLength={len()}
          keyboardType="numeric"
          testID="otp"
          style={{
            fontSize: 1,
            opacity: 0.01,
            height: 36,
            color: tc("field-foreground"),
            placeholderColor: tc("field-placeholder"),
          }}
        />
      </View>
    </View>
  )
}

/* ── Fieldset / Form ───────────────────────────────────────────────────────
 * fieldset.css：`flex flex-col gap-4`，`legend` 是组标题。
 * form.css：只管 `flex flex-col gap-6`，校验交给内部字段。
 */
export function Fieldset(props: {
  legend?: string
  description?: string
  style?: StyleProp<ViewStyle>
  children?: JSX.Element
}) {
  return (
    <View style={[{ flexDirection: "column", gap: 10 }, props.style]}>
      <If when={!!props.legend}>
        <Text style={{ fontSize: 16, fontWeight: "600", color: tc("foreground") }}>
          {props.legend ?? ""}
        </Text>
      </If>
      <If when={!!props.description}>
        <Description>{props.description ?? ""}</Description>
      </If>
      <View style={{ flexDirection: "column", gap: 4 }}>{props.children}</View>
    </View>
  )
}

export function Form(props: { style?: StyleProp<ViewStyle>; children?: JSX.Element }) {
  return (
    <View style={[{ flexDirection: "column", gap: 24, width: "100%" }, props.style]}>
      {props.children}
    </View>
  )
}

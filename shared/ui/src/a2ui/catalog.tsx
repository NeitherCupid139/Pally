import { AudioPlayer, Image, Text, Video, View, effect, signal, type JSX } from "nsh"
import { Button, Checkbox, Dialog, Input, Select, Slider } from "nsh/base"
import type { A2UIRecord, BasicComponentName, BasicFunctionName, RendererToAgentEnvelope } from "./protocol"
import { A2UIProtocolError, BASIC_FUNCTIONS, isRecord, validateDynamicValue, validateRendererEvent } from "./protocol"
import { readDataPath, writeDataPath } from "./store"

export const A2UI_MODAL_ANIMATION = "none" as const
export const A2UI_SURFACE_MAX_WIDTH = 620

export interface CatalogRuntime {
  surfaceId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  dataModel: () => unknown
  onValueChange: (path: string, value: unknown) => void
  onAction: (component: A2UIRecord, context: Record<string, unknown>) => void
  onOpenExternal: (url: string) => void
  localValues: () => Record<string, unknown>
  setLocalValue: (id: string, value: unknown) => void
  tabs: () => Record<string, number>
  setTab: (id: string, value: number) => void
  dialogs: () => Record<string, boolean>
  setDialog: (id: string, value: boolean) => void
  scopePath?: string
  listIndex?: number
}

export function catalogAccessibilityOptions(component: A2UIRecord, runtime: CatalogRuntime): { hidden: boolean; live?: "polite" | "assertive" } {
  const accessibility = isRecord(component["@accessibility"]) ? component["@accessibility"] : {}
  const hidden = resolveCatalogValue(accessibility.hidden, runtime) === true
  const live = accessibility.live === "polite" || accessibility.live === "assertive" ? accessibility.live : undefined
  return { hidden, ...(live ? { live } : {}) }
}

export function catalogAccessibilityLabel(component: A2UIRecord, runtime: CatalogRuntime): string {
  const accessibility = isRecord(component["@accessibility"]) ? component["@accessibility"] : {}
  return stringValue(resolveCatalogValue(accessibility.label, runtime)) || stringValue(resolveCatalogValue(component.label, runtime)) || stringValue(resolveCatalogValue(accessibility.description, runtime)) || String(component.component ?? "A2UI")
}

export function resolveCatalogValue(value: unknown, runtime: CatalogRuntime): unknown {
  if (isRecord(value) && typeof value["@path"] === "string") {
    const path = resolvePath(value["@path"] as string, runtime.scopePath)
    return readDataPath(runtime.dataModel(), path)
  }
  if (isRecord(value) && typeof value["@call"] === "string") {
    const fn = value["@call"] as string
    if (!(BASIC_FUNCTIONS as readonly string[]).includes(fn) && fn !== "@index") throw new A2UIProtocolError(`未知 Basic Catalog 函数“${fn}”`)
    if (fn === "openUrl") throw new A2UIProtocolError("openUrl requires host-verified user activation")
    const args = isRecord(value.args) ? value.args : {}
    const resolved: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(args)) resolved[key] = resolveCatalogValue(entry, runtime)
    if (fn === "@index" && runtime.listIndex === undefined) throw new A2UIProtocolError("@index 只能在列表模板中使用")
    if (fn === "formatString") return interpolateFormatString(String(resolved.value ?? ""), runtime)
    return evaluateFunction(fn as BasicFunctionName | "@index", resolved, runtime.listIndex)
  }
  if (Array.isArray(value)) return value.map((item) => resolveCatalogValue(item, runtime))
  if (isRecord(value)) {
    const result = Object.create(null) as Record<string, unknown>
    for (const [key, entry] of Object.entries(value)) {
      if (key === "__proto__" || key === "prototype" || key === "constructor") throw new A2UIProtocolError("Unsafe dynamic object key")
      result[key] = resolveCatalogValue(entry, runtime)
    }
    return result
  }
  return value
}

function interpolateFormatString(template: string, runtime: CatalogRuntime): string {
  let output = ""
  for (let index = 0; index < template.length;) {
    if (template[index] === "\\" && template.slice(index + 1, index + 3) === "${") { output += "${"; index += 3; continue }
    if (template.slice(index, index + 2) !== "${") { output += template[index]; index++; continue }
    let cursor = index + 2, depth = 0, quote = "", escaped = false
    for (; cursor < template.length; cursor++) {
      const char = template[cursor]!
      if (escaped) { escaped = false; continue }
      if (char === "\\") { escaped = true; continue }
      if (quote) { if (char === quote) quote = ""; continue }
      if (char === "'" || char === '"') { quote = char; continue }
      if (char === "(" || char === "{") depth++
      else if ((char === ")" || char === "}") && depth > 0) depth--
      else if (char === "}" && depth === 0) break
    }
    if (cursor >= template.length) throw new A2UIProtocolError("formatString expression is not closed")
    const expression = template.slice(index + 2, cursor).trim()
    const value = evaluateTemplateExpression(expression, runtime)
    output += value === null || value === undefined ? "" : String(value)
    index = cursor + 1
  }
  return output
}
function evaluateTemplateExpression(expression: string, runtime: CatalogRuntime): unknown {
  if (!expression) throw new A2UIProtocolError("formatString expression is empty")
  if (expression === "now()") return new Date().toISOString()
  if ((expression.startsWith("'") && expression.endsWith("'")) || (expression.startsWith('"') && expression.endsWith('"'))) return expression.slice(1, -1).replace(/\\(['"\\])/g, "$1")
  if (expression === "true") return true
  if (expression === "false") return false
  if (expression === "null") return null
  if (/^-?\d+(?:\.\d+)?$/.test(expression)) return Number(expression)
  const functionMatch = /^(@?[A-Za-z][A-Za-z0-9]*)\((.*)\)$/s.exec(expression)
  if (!functionMatch) return readDataPath(runtime.dataModel(), resolvePath(expression, runtime.scopePath))
  const name = functionMatch[1]!
  if (name !== "@index" && (!(BASIC_FUNCTIONS as readonly string[]).includes(name) || name === "openUrl")) throw new A2UIProtocolError(`formatString function '${name}' is not allowlisted`)
  const args: Record<string, unknown> = Object.create(null)
  for (const entry of splitFunctionArguments(functionMatch[2]!)) {
    if (!entry.trim()) continue
    const colon = findArgumentColon(entry)
    if (colon < 1) throw new A2UIProtocolError("formatString arguments must be named")
    const key = entry.slice(0, colon).trim()
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key) || key in args) throw new A2UIProtocolError("formatString argument name is invalid or duplicated")
    const raw = entry.slice(colon + 1).trim()
    args[key] = raw.startsWith("${") && raw.endsWith("}")
      ? evaluateTemplateExpression(raw.slice(2, -1), runtime)
      : raw.startsWith("'") && raw.endsWith("'")
        ? raw.slice(1, -1).replace(/\\(['\\])/g, "$1")
        : raw.startsWith('"') && raw.endsWith('"')
          ? raw.slice(1, -1).replace(/\\(["\\])/g, "$1")
          : raw === "true" ? true : raw === "false" ? false : raw === "null" ? null : /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : evaluateTemplateExpression(raw, runtime)
  }
  const call = name === "@index" ? { "@call": name, args } : { "@call": name, catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json", args }
  validateDynamicValue(call, "/formatString")
  if (name === "@index" && runtime.listIndex === undefined) throw new A2UIProtocolError("@index is only available in a list template")
  return evaluateFunction(name as BasicFunctionName | "@index", args, runtime.listIndex)
}
function splitFunctionArguments(input: string): string[] {
  const result: string[] = []; let start = 0, depth = 0, quote = "", escaped = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!
    if (escaped) { escaped = false; continue }
    if (char === "\\") { escaped = true; continue }
    if (quote) { if (char === quote) quote = ""; continue }
    if (char === "'" || char === '"') { quote = char; continue }
    if (char === "(" || char === "{") depth++
    else if ((char === ")" || char === "}") && depth > 0) depth--
    else if (char === "," && depth === 0) { result.push(input.slice(start, i)); start = i + 1 }
  }
  if (quote || depth !== 0) throw new A2UIProtocolError("formatString arguments are unbalanced")
  result.push(input.slice(start))
  return result
}
function findArgumentColon(input: string): number {
  let quote = "", depth = 0, escaped = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!
    if (escaped) { escaped = false; continue }
    if (char === "\\") { escaped = true; continue }
    if (quote) { if (char === quote) quote = ""; continue }
    if (char === "'" || char === '"') { quote = char; continue }
    if (char === "(" || char === "{") depth++
    else if ((char === ")" || char === "}") && depth > 0) depth--
    else if (char === ":" && depth === 0) return i
  }
  return -1
}

export function resolvePath(path: string, scopePath?: string): string {
  if (!path || path === "/") return ""
  if (path.startsWith("/")) return path
  const base = scopePath ? scopePath.replace(/\/$/, "") : ""
  const relative = path.split("/").filter(Boolean).map((segment) => segment.replace(/~/g, "~0")).join("/")
  return `${base}/${relative}` || "/"
}

export function evaluateFunction(name: BasicFunctionName | "@index", args: Record<string, unknown>, listIndex = 0): unknown {
  const value = args.value
  switch (name) {
    case "@index": return listIndex + Number(args.offset ?? 0)
    case "required": return ({ valid: !(value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)), message: "此项必填" })
    case "regex": {
      const pattern = String(args.pattern ?? "")
      if (pattern.length > 256 || /\\[1-9]|\(\?<|\(\?P|\(\?\(|(?:\*|\+|\{\d+(?:,\d*)?\})\s*(?:\*|\+|\{)|\([^)]*(?:\*|\+|\{\d+(?:,\d*)?\})[^)]*\)(?:\*|\+|\{)/.test(pattern)) throw new A2UIProtocolError("正则表达式超出安全子集")
      try { return { valid: new RegExp(`^(?:${pattern})$`, "u").test(String(value ?? "")), message: "格式不正确" } }
      catch { throw new A2UIProtocolError("正则表达式无效") }
    }
    case "length": {
      const length = [...String(value ?? "")].length
      const valid = (args.min === undefined || length >= Number(args.min)) && (args.max === undefined || length <= Number(args.max))
      return { valid, message: "长度不符合要求" }
    }
    case "numeric": {
      const n = Number(value)
      return { valid: Number.isFinite(n) && (args.min === undefined || n >= Number(args.min)) && (args.max === undefined || n <= Number(args.max)), message: "数值超出范围" }
    }
    case "email": return { valid: /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(String(value ?? "")), message: "请输入有效邮箱" }
    case "formatString": {
      return String(args.value ?? "")
    }
    case "formatNumber": {
      const n = Number(value)
      if (!Number.isFinite(n)) return ""
      const decimals = args.decimals === undefined ? undefined : Math.max(0, Math.min(20, Math.trunc(Number(args.decimals))))
      return new Intl.NumberFormat(undefined, { useGrouping: args.grouping !== false, ...(decimals === undefined ? {} : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) }).format(n)
    }
    case "formatCurrency": {
      const n = Number(value)
      if (!Number.isFinite(n)) return ""
      const decimals = args.decimals === undefined ? undefined : Math.max(0, Math.min(20, Math.trunc(Number(args.decimals))))
      return new Intl.NumberFormat(undefined, { style: "currency", currency: String(args.currency ?? "USD"), useGrouping: args.grouping !== false, ...(decimals === undefined ? {} : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) }).format(n)
    }
    case "formatDate": {
      const date = new Date(String(value ?? ""))
      if (!Number.isFinite(date.getTime())) return ""
      const pattern = String(args.format ?? "yyyy-MM-dd")
      const parts = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "2-digit", day: "2-digit", weekday: "long", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date)
      const twelveHourParts = new Intl.DateTimeFormat(undefined, { hour: "2-digit", hour12: true }).formatToParts(date)
      const values: Record<string, string> = {}
      for (const part of parts) values[part.type] = part.value
      const twelve: Record<string, string> = {}
      for (const part of twelveHourParts) twelve[part.type] = part.value
      const replacements: Record<string, string> = {
        yyyy: values.year ?? "", yy: (values.year ?? "").slice(-2), MMMM: new Intl.DateTimeFormat(undefined, { month: "long" }).format(date), MMM: new Intl.DateTimeFormat(undefined, { month: "short" }).format(date),
        MM: values.month ?? "", M: String(Number(values.month ?? 0)), dd: values.day ?? "", d: String(Number(values.day ?? 0)), EEEE: values.weekday ?? "", E: new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date),
        HH: values.hour ?? "", H: String(Number(values.hour ?? 0)), hh: twelve.hour ?? "", h: String(Number(twelve.hour ?? 0)), mm: values.minute ?? "", ss: values.second ?? "", a: twelve.dayPeriod ?? "",
      }
      let formatted = "", quoted = false
      for (let i = 0; i < pattern.length;) {
        if (pattern[i] === "'") {
          if (pattern[i + 1] === "'") { formatted += "'"; i += 2; continue }
          quoted = !quoted; i++; continue
        }
        if (quoted) { formatted += pattern[i++]; continue }
        const token = ["yyyy", "MMMM", "EEEE", "MMM", "yy", "MM", "dd", "HH", "hh", "mm", "ss", "M", "d", "E", "H", "h", "a"].find((candidate) => pattern.startsWith(candidate, i))
        if (token) { formatted += replacements[token] ?? token; i += token.length }
        else formatted += pattern[i++]
      }
      return formatted
    }
    case "pluralize": {
      const value = Number(args.value)
      if (!Number.isFinite(value)) return args.other
      const category = new Intl.PluralRules().select(value)
      return args[category] ?? args.other
    }
    case "openUrl": return String(args.url ?? "")
    case "and": return Array.isArray(args.values) && args.values.every(Boolean)
    case "or": return Array.isArray(args.values) && args.values.some(Boolean)
    case "not": return !value
  }
}

export function executeRendererFunction(call: A2UIRecord, runtime: CatalogRuntime): RendererToAgentEnvelope {
  const functionCallId = String(call.functionCallId ?? "")
  const functionCall = call.callFunction
  let response: Record<string, unknown>
  try {
    const name = isRecord(functionCall) ? String(functionCall["@call"] ?? "") : ""
    if (name === "openUrl") {
      response = { version: "1.0", rendererFunctionResponse: { functionCallId, error: { code: "INVALID_FUNCTION_CALL", message: "Function 'openUrl' requires user activation context to execute." } } }
      return validateRendererEvent(response)
    }
    const value = resolveCatalogValue(functionCall, runtime)
    response = { version: "1.0", rendererFunctionResponse: { functionCallId, value } }
  } catch (error) {
    response = { version: "1.0", rendererFunctionResponse: { functionCallId, error: { code: "INVALID_FUNCTION_CALL", message: error instanceof Error ? error.message : "Function failed" } } }
  }
  return validateRendererEvent(response)
}

export function boundValue(component: A2UIRecord, runtime: CatalogRuntime): unknown {
  const localKey = String(component.id)
  if (localKey in runtime.localValues()) return runtime.localValues()[localKey]
  return resolveCatalogValue(component.value, runtime)
}

export function setBoundValue(component: A2UIRecord, runtime: CatalogRuntime, value: unknown): void {
  const binding = component.value
  if (isRecord(binding) && typeof binding["@path"] === "string") runtime.onValueChange(resolvePath(binding["@path"] as string, runtime.scopePath), value)
  else runtime.setLocalValue(String(component.id), value)
}

export function renderBasicComponent(component: A2UIRecord, runtime: CatalogRuntime, renderChild: (id: string, scopePath?: string, listIndex?: number) => JSX.Element): JSX.Element {
  const name = component.component as BasicComponentName
  const accessibilityLabel = catalogAccessibilityLabel(component, runtime)
  const sharedStyle = { minWidth: 0, maxWidth: "100%", flexShrink: 1 }
  switch (name) {
    case "Text": {
      const variant = component.variant === "caption" ? "caption" : "body"
      const size = variant === "caption" ? 13 : 15
      return <Text accessibilityLabel={accessibilityLabel} style={{ fontSize: size, lineHeight: size * 1.45, color: "rgba(0,0,0,0.88)", maxWidth: "100%" }}>{stringValue(resolveCatalogValue(component.text, runtime))}</Text>
    }
    case "Icon": {
      const nameValue = isRecord(component.name) ? stringValue(resolveCatalogValue(component.name, runtime)) : stringValue(component.name)
      const glyph = iconGlyph(nameValue)
      return <Text accessibilityLabel={accessibilityLabel} style={{ width: 24, height: 24, fontSize: 18, textAlign: "center", color: "#4B5563" }}>{glyph}</Text>
    }
    case "Image": {
      const src = stringValue(resolveCatalogValue(component.url, runtime))
      const failed = signal(false)
      return <View accessibilityLabel={stringValue(resolveCatalogValue(component.description, runtime)) || accessibilityLabel} style={{ width: "100%", minWidth: 0, maxWidth: 480, alignItems: "center", gap: 6 }}>
        <Image src={src} style={{ width: "100%", height: imageHeight(component.variant), borderRadius: 10, backgroundColor: "#F1F2F3", objectFit: component.fit === "scaleDown" ? "scale-down" : component.fit === "none" ? "none" : component.fit === "fill" ? "fill" : component.fit === "contain" ? "contain" : "cover" }} onError={() => failed.set(true)} />
        <If when={failed()}><Text style={{ color: "#A33", fontSize: 12 }}>图片加载失败</Text></If>
      </View>
    }
    case "Video": {
      const src = stringValue(resolveCatalogValue(component.url, runtime))
      const poster = component.posterUrl === undefined ? "" : stringValue(resolveCatalogValue(component.posterUrl, runtime))
      const failed = signal("")
      return <View accessibilityLabel={accessibilityLabel} style={{ width: "100%", minWidth: 0, maxWidth: 560, gap: 6 }}>
        {poster ? <Image accessibilityLabel="视频预览图" src={poster} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 10, objectFit: "cover" }} /> : null}
        <Video src={src} controls style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 10, overflow: "hidden", backgroundColor: "#111" }} onError={(e) => failed.set(e.message || "视频加载失败")} />
        <If when={!!failed()}><Text style={{ color: "#A33", fontSize: 12 }}>{failed()}</Text></If>
      </View>
    }
    case "AudioPlayer":
      return <AudioControl src={stringValue(resolveCatalogValue(component.url, runtime))} label={stringValue(resolveCatalogValue(component.description, runtime)) || accessibilityLabel} />
    case "Row": case "Column": {
      const children = component.children
      return <View style={{ width: "100%", flexDirection: name === "Row" ? "row" : "column", flexWrap: name === "Row" ? "wrap" : "nowrap", justifyContent: flexAlignment(stringValue(component.justify)), alignItems: crossAlignment(stringValue(component.align), name), gap: 10, minWidth: 0, maxWidth: "100%" }}>
        {Array.isArray(children) ? children.map((id) => renderChild(String(id), runtime.scopePath, runtime.listIndex)) : isRecord(children) ? renderTemplateChildren(children, runtime, renderChild) : null}
      </View>
    }
    case "List": {
      const children = component.children
      return <View accessibilityLabel={accessibilityLabel} style={{ width: "100%", gap: 8, flexDirection: component.direction === "horizontal" ? "row" : "column", flexWrap: "wrap", minWidth: 0, maxWidth: "100%" }}>
        {Array.isArray(children) ? children.map((id) => renderChild(String(id), runtime.scopePath, runtime.listIndex)) : isRecord(children) ? renderTemplateChildren(children, runtime, renderChild) : null}
      </View>
    }
    case "Card":
      return <View style={{ width: "100%", padding: 14, borderRadius: 14, backgroundColor: "#F6F7F8", borderWidth: 1, borderColor: "rgba(0,0,0,0.08)", gap: 10, minWidth: 0, maxWidth: "100%" }}>{renderChild(String(component.child), runtime.scopePath, runtime.listIndex)}</View>
    case "Divider":
      return <View accessible={false} style={{ width: component.axis === "vertical" ? 1 : "100%", height: component.axis === "vertical" ? "100%" : 1, minHeight: component.axis === "vertical" ? 18 : undefined, backgroundColor: "rgba(0,0,0,0.12)" }} />
    case "Button": {
      const child = renderChild(String(component.child), runtime.scopePath, runtime.listIndex)
      return <Button accessibilityLabel={accessibilityLabel} onPress={() => dispatchAction(component, runtime)} style={{ alignSelf: "flex-start", minHeight: 40, minWidth: 44, paddingHorizontal: 14, paddingVertical: 9, justifyContent: "center", borderRadius: 10, backgroundColor: component.variant === "primary" ? "#315CE8" : component.variant === "borderless" ? "transparent" : "#E9EBEF" }}>
        <View style={{ maxWidth: "100%" }}>{child}</View>
      </Button>
    }
    case "TextField": {
      const value = stringValue(boundValue(component, runtime))
      const error = validateComponentChecks(component, runtime, value)
      const variant = component.variant === "longText"
      const label = stringValue(resolveCatalogValue(component.label, runtime))
      return <View style={{ width: "100%", gap: 5, minWidth: 0 }}>
        <Text style={{ fontSize: 13, color: "#555", fontWeight: "500" }}>{label}</Text>
        <Input accessibilityLabel={accessibilityLabel} value={value} placeholder={stringValue(resolveCatalogValue(component.placeholder, runtime))} multiline={variant} masked={component.variant === "obscured"} keyboardType={component.variant === "number" ? "numeric" : "default"} style={{ width: "100%", minHeight: variant ? 92 : 42, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: error ? "#B42318" : "rgba(0,0,0,0.16)", backgroundColor: "#fff", color: "#15171A" }} onChange={(e) => setBoundValue(component, runtime, e.value)} />
        <If when={!!error}><Text android={{ accessibilityLiveRegion: "polite" }} style={{ color: "#B42318", fontSize: 12 }}>{error}</Text></If>
      </View>
    }
    case "CheckBox": {
      const checked = boundValue(component, runtime) === true
      return <Checkbox accessibilityLabel={accessibilityLabel} checked={checked} onChange={(e) => setBoundValue(component, runtime, e.checked)} style={{ minHeight: 38, flexDirection: "row", alignItems: "center", gap: 8 }} indicatorStyle={{ width: 20, height: 20, borderWidth: 1, borderColor: "rgba(0,0,0,0.3)", borderRadius: 4, backgroundColor: checked ? "#315CE8" : "#fff" }} indicator={<If when={checked}><Text style={{ color: "#fff", fontSize: 13, lineHeight: 18 }}>✓</Text></If>}>
        <Text style={{ fontSize: 14, color: "#202124" }}>{stringValue(resolveCatalogValue(component.label, runtime))}</Text>
      </Checkbox>
    }
    case "ChoicePicker": {
      const options = Array.isArray(component.options) ? component.options.filter(isRecord).map((option) => ({ value: String(option.value), title: stringValue(resolveCatalogValue(option.label, runtime)) })) : []
      const current = boundValue(component, runtime)
      const values = Array.isArray(current) ? current.map(String) : typeof current === "string" ? [current] : []
      const multi = component.variant === "multipleSelection"
      return <View style={{ width: "100%", gap: 8, minWidth: 0 }}>
        <If when={!!component.label}><Text style={{ fontSize: 13, color: "#555", fontWeight: "500" }}>{stringValue(resolveCatalogValue(component.label, runtime))}</Text></If>
        {multi ? options.map((option) => <Checkbox accessibilityLabel={option.title} checked={values.includes(option.value)} onChange={(event) => setBoundValue(component, runtime, event.checked ? [...values, option.value] : values.filter((v) => v !== option.value))} style={{ minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 }} indicatorStyle={{ width: 18, height: 18, borderWidth: 1, borderColor: "rgba(0,0,0,0.3)", borderRadius: 4, backgroundColor: values.includes(option.value) ? "#315CE8" : "#fff" }}><Text style={{ fontSize: 14 }}>{option.title}</Text></Checkbox>) : <Select accessibilityLabel={accessibilityLabel} items={options} value={values[0] ?? null} searchable={component.filterable === true} onChange={(event) => setBoundValue(component, runtime, event.value ?? "")} placeholder="请选择" style={{ width: "100%", minHeight: 42, borderRadius: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "rgba(0,0,0,0.16)" }} />}
      </View>
    }
    case "Slider": {
      const min = Number(resolveCatalogValue(component.min ?? 0, runtime))
      const max = Number(resolveCatalogValue(component.max, runtime))
      const current = Number(boundValue(component, runtime) ?? min)
      const steps = Number(component.steps ?? 0)
      const step = steps > 0 ? (max - min) / steps : 1
      return <View style={{ width: "100%", gap: 8, minWidth: 0 }}>
        <Text style={{ fontSize: 13, color: "#555" }}>{stringValue(resolveCatalogValue(component.label, runtime)) || accessibilityLabel}: {Number.isFinite(current) ? current : min}</Text>
        <Slider accessibilityLabel={accessibilityLabel} min={min} max={max} step={step} value={Number.isFinite(current) ? current : min} onChange={(e) => setBoundValue(component, runtime, e.value as number)} trackStyle={{ height: 24, justifyContent: "center" }} indicatorStyle={{ height: 5, borderRadius: 4, backgroundColor: "#E5E7EB" }} rangeStyle={{ backgroundColor: "#315CE8" }} thumbStyle={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#315CE8" }} />
      </View>
    }
    case "DateTimeInput": {
      const label = stringValue(resolveCatalogValue(component.label, runtime)) || accessibilityLabel
      const date = stringValue(boundValue(component, runtime))
      const type = component.enableTime === true && component.enableDate === true ? "datetime-local" : component.enableTime === true ? "time" : "date"
      return <View style={{ width: "100%", gap: 5, minWidth: 0 }}>
        <Text style={{ fontSize: 13, color: "#555" }}>{label}</Text>
        <Input accessibilityLabel={label} value={date} onChange={(e) => setBoundValue(component, runtime, e.value)} style={{ width: "100%", minHeight: 42, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9, borderWidth: 1, borderColor: "rgba(0,0,0,0.16)", backgroundColor: "#fff" }} placeholder={type === "time" ? "HH:MM" : type === "date" ? "YYYY-MM-DD" : "YYYY-MM-DDTHH:MM"} />
      </View>
    }
    case "Tabs": {
      const tabs = Array.isArray(component.tabs) ? component.tabs.filter(isRecord) : []
      const index = Math.min(Math.max(runtime.tabs()[String(component.id)] ?? 0, 0), Math.max(tabs.length - 1, 0))
      return <View role="tablist" style={{ width: "100%", gap: 10, minWidth: 0 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {tabs.map((tab, i) => <Button role="tab" selected={i === index} accessibilityLabel={stringValue(resolveCatalogValue(tab.title, runtime))} onPress={() => runtime.setTab(String(component.id), i)} style={{ minHeight: 38, minWidth: 48, paddingHorizontal: 12, justifyContent: "center", borderRadius: 9, backgroundColor: i === index ? "#E7EDFF" : "#F4F5F6" }}><Text style={{ fontSize: 13, color: i === index ? "#2245B7" : "#444" }}>{stringValue(resolveCatalogValue(tab.title, runtime))}</Text></Button>)}
        </View>
        {tabs[index] ? renderChild(String(tabs[index]!.child), runtime.scopePath, runtime.listIndex) : null}
      </View>
    }
    case "Modal":
      return <ModalControl id={String(component.id)} runtime={runtime} label={accessibilityLabel} trigger={renderChild(String(component.trigger), runtime.scopePath, runtime.listIndex)} content={renderChild(String(component.content), runtime.scopePath, runtime.listIndex)} />
    default:
      throw new A2UIProtocolError(`未知 Basic Catalog 组件“${String(name)}”`)
  }
}

function AudioControl(props: { src: string; label: string }) {
  const status = signal("idle")
  const error = signal("")
  let player: AudioPlayer | null = null
  const unsubs: (() => void)[] = []
  effect(() => () => {
    for (const unsubscribe of unsubs.splice(0)) unsubscribe()
    player?.dispose()
    player = null
  })
  const toggle = async () => {
    error.set("")
    try {
      if (!player) {
        player = new AudioPlayer(props.src)
        unsubs.push(player.on("load", () => status.set("playing")))
        unsubs.push(player.on("end", () => status.set("ended")))
        unsubs.push(player.on("error", (e) => error.set(e.message || "音频加载失败")))
      }
      if (player.state === "playing") { player.pause(); status.set("paused") }
      else { await player.play(); status.set("playing") }
    } catch (e) { status.set("error"); error.set(e instanceof Error ? e.message : "音频加载失败") }
  }
  return <View accessibilityLabel={props.label} style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 10, backgroundColor: "#F2F4F7" }}>
    <Button accessibilityLabel={status() === "playing" ? "暂停音频" : "播放音频"} onPress={() => void toggle()} style={{ minWidth: 44, minHeight: 40, paddingHorizontal: 12, justifyContent: "center", alignItems: "center", borderRadius: 9, backgroundColor: "#E4E9F2" }}><Text>{status() === "playing" ? "暂停" : "播放"}</Text></Button>
    <View style={{ flex: 1, minWidth: 0 }}><Text style={{ fontSize: 13, color: "#343A40", flexShrink: 1 }}>{props.label || "音频"}</Text><If when={!!error()}><Text android={{ accessibilityLiveRegion: "polite" }} style={{ color: "#A33", fontSize: 12 }}>{error()}</Text></If></View>
  </View>
}

function ModalControl(props: { id: string; runtime: CatalogRuntime; label: string; trigger: JSX.Element; content: JSX.Element }) {
  const open = () => props.runtime.dialogs()[props.id] === true
  return <View style={{ width: "100%" }}>
    <Button accessibilityLabel={props.label} onPress={() => props.runtime.setDialog(props.id, true)} style={{ minHeight: 40, minWidth: 48, alignSelf: "flex-start", paddingHorizontal: 12, justifyContent: "center", borderRadius: 9, backgroundColor: "#E9EBEF" }}>{props.trigger}</Button>
    <Dialog open={open()} accessibilityLabel={props.label} animation={A2UI_MODAL_ANIMATION} onOpenChange={(event) => props.runtime.setDialog(props.id, event.open)} style={{ width: "100%", maxWidth: 520, maxHeight: 680, padding: 18, borderRadius: 16, backgroundColor: "#fff", gap: 12 }}>
      {props.content}
      <Button accessibilityLabel="关闭对话框" onPress={() => props.runtime.setDialog(props.id, false)} style={{ minHeight: 38, minWidth: 48, alignSelf: "flex-end", paddingHorizontal: 12, justifyContent: "center", borderRadius: 9, backgroundColor: "#E9EBEF" }}><Text>关闭</Text></Button>
    </Dialog>
  </View>
}

export function dispatchAction(component: A2UIRecord, runtime: CatalogRuntime) {
  const action = component.action
  if (!isRecord(action)) return
  if (isRecord(action.event)) {
    const event = action.event
    const context: Record<string, unknown> = {}
    if (isRecord(event.context)) for (const [key, value] of Object.entries(event.context)) context[key] = resolveCatalogValue(value, runtime)
    runtime.onAction(component, context)
    return
  }
  if (isRecord(action.functionCall)) {
    const name = action.functionCall["@call"]
    if (name === "openUrl") throw new A2UIProtocolError("openUrl requires host-verified user activation")
    throw new A2UIProtocolError(`不支持在本地执行函数“${String(name)}”`)
  }
}

function validateComponentChecks(component: A2UIRecord, runtime: CatalogRuntime, current: string): string {
  if (!Array.isArray(component["@checks"])) return ""
  for (const check of component["@checks"] as unknown[]) {
    if (!isRecord(check) || !isRecord(check.condition)) continue
    const result = resolveCatalogValue(check.condition, { ...runtime, localValues: () => ({ ...runtime.localValues(), [String(component.id)]: current }) })
    const valid = typeof result === "boolean" ? result : isRecord(result) && result.valid === true
    if (!valid) return typeof check.message === "string" ? check.message : isRecord(result) && typeof result.message === "string" ? result.message : "内容不符合要求"
  }
  return ""
}
function stringValue(value: unknown): string { return value === null || value === undefined ? "" : typeof value === "string" ? value : String(value) }
function flexAlignment(value: string): "flex-start" | "center" | "flex-end" | "space-around" | "space-between" | "space-evenly" {
  if (value === "center") return "center"
  if (value === "end") return "flex-end"
  if (value === "spaceAround") return "space-around"
  if (value === "spaceBetween") return "space-between"
  if (value === "spaceEvenly") return "space-evenly"
  return "flex-start"
}
function crossAlignment(value: string, direction: string): "flex-start" | "center" | "flex-end" | "stretch" {
  if (value === "center") return "center"
  if (value === "end") return "flex-end"
  if (value === "stretch") return "stretch"
  if (value === "start") return "flex-start"
  return direction === "Column" ? "stretch" : "flex-start"
}
function imageHeight(variant: unknown): number {
  switch (variant) {
    case "icon": return 40
    case "avatar": return 64
    case "smallFeature": return 130
    case "mediumFeature": return 190
    case "largeFeature": return 260
    case "header": return 180
    default: return 180
  }
}
function iconGlyph(name: string): string {
  const map: Record<string, string> = {
    accountCircle: "●", add: "+", arrowBack: "←", arrowForward: "→", attachFile: "⌁", calendarToday: "▦", call: "☎", camera: "◉", check: "✓", close: "×", delete: "⌫", download: "↓", edit: "✎", event: "▣", error: "!", fastForward: "»", favorite: "♥", favoriteOff: "♡", folder: "▰", help: "?", home: "⌂", info: "i", locationOn: "●", lock: "▣", lockOpen: "▢", mail: "✉", menu: "☰", moreVert: "⋮", moreHoriz: "…", notificationsOff: "♧", notifications: "♧", pause: "Ⅱ", payment: "¤", person: "●", phone: "☎", photo: "▧", play: "▶", print: "▤", refresh: "↻", rewind: "«", search: "⌕", send: "➤", settings: "⚙", share: "↗", shoppingCart: "🛒", skipNext: "»", skipPrevious: "«", star: "★", starHalf: "◐", starOff: "☆", stop: "■", upload: "↑", visibility: "◉", visibilityOff: "⊘", volumeDown: "◖", volumeMute: "◖", volumeOff: "◖", volumeUp: "◖", warning: "⚠",
  }
  return map[name] ?? "•"
}
export function renderTemplateChildren(children: A2UIRecord, runtime: CatalogRuntime, renderChild: (id: string, scopePath?: string, listIndex?: number) => JSX.Element): JSX.Element | JSX.Element[] {
  const componentId = String(children.componentId ?? "")
  const path = resolvePath(String(children.path ?? ""), runtime.scopePath)
  const items = readDataPath(runtime.dataModel(), path)
  if (!Array.isArray(items)) throw new A2UIProtocolError("List template path must resolve to an array", "/children/path")
  return items.map((_item, index) => renderChild(componentId, `${path.replace(/\/$/, "")}/${index}`, index))
}

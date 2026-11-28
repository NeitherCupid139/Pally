export const A2UI_VERSION = "1.0" as const
export const A2UI_BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
export const A2UI_PALLY_CATALOG_ID = "https://pally.ai/a2ui/v1_0/catalogs/cards/catalog.json"
export const A2UI_ALLOWLISTED_CATALOG_IDS = [A2UI_BASIC_CATALOG_ID, A2UI_PALLY_CATALOG_ID] as const

export const BASIC_COMPONENTS = [
  "Text", "Image", "Icon", "Video", "AudioPlayer", "Row", "Column", "List", "Card", "Tabs", "Modal", "Divider", "Button", "TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput",
] as const
export const PALLY_CARD_COMPONENTS = [
  "SwapCard", "GaugeCard", "RingCard", "WaveCard", "ScheduleCard", "SpotlightCard",
] as const
export const ALL_CATALOG_COMPONENTS = [...BASIC_COMPONENTS, ...PALLY_CARD_COMPONENTS] as const
export type BasicComponentName = typeof BASIC_COMPONENTS[number]
export type PallyCardComponentName = typeof PALLY_CARD_COMPONENTS[number]
export type CatalogComponentName = typeof ALL_CATALOG_COMPONENTS[number]
export const BASIC_FUNCTIONS = [
  "required", "regex", "length", "numeric", "email", "formatString", "formatNumber", "formatCurrency", "formatDate", "pluralize", "openUrl", "and", "or", "not",
] as const
export type BasicFunctionName = typeof BASIC_FUNCTIONS[number]
export type A2UIRecord = Record<string, any>
export type A2UIEnvelope = { version: "1.0" } & (
  | { createSurface: A2UIRecord }
  | { updateComponents: A2UIRecord }
  | { updateDataModel: A2UIRecord }
  | { deleteSurface: A2UIRecord }
  | { callRendererFunction: A2UIRecord }
  | { agentFunctionResponse: A2UIRecord }
)
export type RendererToAgentEnvelope = { version: "1.0" } & (
  | { action: A2UIRecord }
  | { callAgentFunction: A2UIRecord }
  | { rendererFunctionResponse: A2UIRecord }
  | { error: A2UIRecord }
)

export type A2UIFrameType = "text_delta" | "a2ui" | "complete" | "error"
export interface ChatStreamReceipt {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  afterSeq: number
  /** 触发本流的 user 行 seq（feed 游标；壳回填到本地用户消息，编辑重发以此为锚）。
   *  幂等重放与 renderer follow-up 回执不带它。 */
  userMessageSeq?: number
}
export interface ChatStreamStarted { requestId: string; receipt: ChatStreamReceipt }
export interface ChatStreamStartFailed { requestId: string; safeError: { code: string; message: string; retryable?: boolean } }
export interface ChatStreamFrame {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  seq: number
  type: A2UIFrameType
  text?: string
  envelope?: unknown
  error?: { code: string; message: string; retryable?: boolean }
}

export class A2UIProtocolError extends Error {
  readonly code = "A2UI_PROTOCOL_ERROR"
  constructor(message: string, readonly path = "") { super(message); this.name = "A2UIProtocolError" }
}

export function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function fail(message: string, path = ""): never { throw new A2UIProtocolError(message, path) }
function exactKeys(value: Record<string, unknown>, allowed: string[], path: string): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`Unexpected property '${key}'`, path ? `${path}/${key}` : `/${key}`)
}
function requireRequired(value: Record<string, unknown>, fields: string[], path: string): void {
  for (const field of fields) if (!(field in value)) fail(`Missing required property '${field}'`, path ? `${path}/${field}` : `/${field}`)
}
function requireString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) fail("Expected a non-empty string", path)
  return value
}
function enumValue(value: unknown, values: readonly string[], path: string): string {
  if (typeof value !== "string" || !values.includes(value)) fail(`Expected one of ${values.join(", ")}`, path)
  return value
}
function enumOptional(value: unknown, values: readonly string[], path: string): void { if (value !== undefined) enumValue(value, values, path) }

const COMPONENT_PROPERTIES: Record<CatalogComponentName, string[]> = {
  Text: ["text", "variant", "weight"], Image: ["url", "description", "fit", "variant", "weight"], Icon: ["name", "weight"], Video: ["url", "posterUrl", "weight"], AudioPlayer: ["url", "description", "weight"],
  Row: ["children", "align", "justify", "weight"], Column: ["children", "align", "justify", "weight"], List: ["children", "align", "direction", "weight"], Card: ["child", "weight"], Tabs: ["tabs", "weight"], Modal: ["trigger", "content", "weight"], Divider: ["axis", "weight"],
  Button: ["child", "action", "variant", "weight"], TextField: ["label", "value", "variant", "placeholder", "@checks", "weight"], CheckBox: ["label", "value", "weight"], ChoicePicker: ["options", "value", "label", "variant", "filterable", "weight"], Slider: ["value", "min", "max", "steps", "label", "weight"], DateTimeInput: ["value", "enableTime", "enableDate", "min", "max", "label", "weight"],
  SwapCard: ["from", "to", "swappable", "size", "width", "weight"],
  GaugeCard: ["title", "valueText", "unit", "subtitle", "position", "segments", "activeSegment", "metrics", "note", "size", "width", "weight"],
  RingCard: ["title", "badgeText", "badgeColor", "centerValue", "centerLabel", "slices", "total", "note", "size", "width", "weight"],
  WaveCard: ["title", "badgeText", "tabs", "valueText", "unit", "subtitle", "points", "color", "refLine", "highlightIndex", "metrics", "note", "size", "width", "weight"],
  ScheduleCard: ["title", "subtitle", "groups", "defaultIndex", "note", "size", "width", "weight"],
  SpotlightCard: ["title", "subtitle", "accent", "plateTop", "plateMain", "badgeText", "stats", "progress", "note", "size", "width", "weight"],
}
const FUNCTION_ARGS: Record<BasicFunctionName, string[]> = {
  required: ["value"], regex: ["value", "pattern"], length: ["value", "min", "max"], numeric: ["value", "min", "max"], email: ["value"], formatString: ["value"], formatNumber: ["value", "decimals", "grouping"], formatCurrency: ["value", "currency", "decimals", "grouping"], formatDate: ["value", "format"], pluralize: ["value", "zero", "one", "two", "few", "many", "other"], openUrl: ["url"], and: ["values"], or: ["values"], not: ["value"],
}

function validateDynamicType(value: unknown, type: "string" | "number" | "boolean", path: string): void {
  const literal = type === "string" ? typeof value === "string" : type === "number" ? typeof value === "number" && Number.isFinite(value) : typeof value === "boolean"
  if (literal) return
  if (isRecord(value) && ("@path" in value || "@call" in value)) { validateDynamicValue(value, path); return }
  fail(`Expected a ${type} literal, data binding, or function call`, path)
}
function validFunctionCall(value: unknown, path: string): value is A2UIRecord {
  if (!isRecord(value) || !("@call" in value)) return false
  exactKeys(value, ["@call", "catalogId", "args"], path)
  const name = value["@call"]
  if (value.catalogId !== undefined && value.catalogId !== A2UI_BASIC_CATALOG_ID) fail("Catalog is not allowlisted", `${path}/catalogId`)
  if (name === "@index") {
    if (value.args !== undefined) {
      if (!isRecord(value.args)) fail("@index args must be an object", `${path}/args`)
      exactKeys(value.args, ["offset"], `${path}/args`)
      if (value.args.offset !== undefined) validateDynamicType(value.args.offset, "number", `${path}/args/offset`)
    }
    return true
  }
  if (typeof name !== "string" || !(BASIC_FUNCTIONS as readonly string[]).includes(name)) fail(`Unknown Basic Catalog function '${String(name)}'`, `${path}/@call`)
  const fn = name as BasicFunctionName
  if (!isRecord(value.args)) fail("Function args are required and must be an object", `${path}/args`)
  const args = value.args as Record<string, unknown>
  exactKeys(args, FUNCTION_ARGS[fn], `${path}/args`)
  const required: Record<BasicFunctionName, string[]> = {
    required: ["value"], regex: ["value", "pattern"], length: ["value"], numeric: ["value"], email: ["value"], formatString: ["value"], formatNumber: ["value"], formatCurrency: ["value", "currency"], formatDate: ["value", "format"], pluralize: ["value", "other"], openUrl: ["url"], and: ["values"], or: ["values"], not: ["value"],
  }
  requireRequired(args, required[fn], `${path}/args`)
  if ((fn === "length" || fn === "numeric") && args.min === undefined && args.max === undefined) fail(`${fn} requires min or max`, `${path}/args`)
  if (["regex", "email", "formatString"].includes(fn)) validateDynamicType(args.value, "string", `${path}/args/value`)
  if (fn === "regex" && typeof args.pattern !== "string") fail("regex pattern must be a string", `${path}/args/pattern`)
  if (fn === "length") {
    if (args.min !== undefined && (!Number.isInteger(args.min) || Number(args.min) < 0)) fail("length.min must be a non-negative integer", `${path}/args/min`)
    if (args.max !== undefined && (!Number.isInteger(args.max) || Number(args.max) < 0)) fail("length.max must be a non-negative integer", `${path}/args/max`)
  }
  if (["numeric", "formatNumber", "formatCurrency", "pluralize"].includes(fn)) validateDynamicType(args.value, "number", `${path}/args/value`)
  if (["numeric", "formatNumber", "formatCurrency"].includes(fn)) for (const key of ["min", "max", "decimals"]) if (key in args && (typeof args[key] !== "number" || !Number.isFinite(args[key]))) fail(`${fn}.${key} must be a finite number`, `${path}/args/${key}`)
  if ((fn === "formatNumber" || fn === "formatCurrency") && args.grouping !== undefined) validateDynamicType(args.grouping, "boolean", `${path}/args/grouping`)
  if (fn === "formatCurrency") validateDynamicType(args.currency, "string", `${path}/args/currency`)
  if (fn === "formatDate") { validateDynamicValue(args.value, `${path}/args/value`); validateDynamicType(args.format, "string", `${path}/args/format`) }
  if (fn === "pluralize") for (const key of ["zero", "one", "two", "few", "many", "other"]) if (key in args) validateDynamicType(args[key], "string", `${path}/args/${key}`)
  if (fn === "openUrl") validateDynamicType(args.url, "string", `${path}/args/url`)
  if (fn === "and" || fn === "or") {
    if (!Array.isArray(args.values) || args.values.length < 2) fail(`${fn}.values must contain at least two entries`, `${path}/args/values`)
    args.values.forEach((entry, i) => validateDynamicType(entry, "boolean", `${path}/args/values/${i}`))
  }
  if (fn === "not") validateDynamicType(args.value, "boolean", `${path}/args/value`)
  for (const [key, child] of Object.entries(args)) validateDynamicValue(child, `${path}/args/${key}`)
  return true
}

export function validateDynamicValue(value: unknown, path: string): void {
  if (typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)) || value === null) return
  if (Array.isArray(value)) { value.forEach((item, i) => validateDynamicValue(item, `${path}/${i}`)); return }
  if (!isRecord(value)) fail("Unsupported dynamic value", path)
  if ("@path" in value) { exactKeys(value, ["@path"], path); requireString(value["@path"], `${path}/@path`); return }
  if ("@call" in value) { if (!validFunctionCall(value, path)) fail("Invalid function call", path); return }
  for (const key of Object.keys(value)) {
    if (key.startsWith("@")) fail("Unknown dynamic value directive", `${path}/${key}`)
    if (["__proto__", "prototype", "constructor"].includes(key)) fail("Unsafe dynamic object key", `${path}/${key}`)
    validateDynamicValue(value[key], `${path}/${key}`)
  }
}

function validateAccessibility(value: unknown, path: string): void {
  if (!isRecord(value)) fail("Accessibility attributes must be an object", path)
  exactKeys(value, ["label", "description", "live", "hidden"], path)
  if (value.label !== undefined) validateDynamicType(value.label, "string", `${path}/label`)
  if (value.description !== undefined) validateDynamicType(value.description, "string", `${path}/description`)
  if (value.live !== undefined) enumValue(value.live, ["off", "polite", "assertive"], `${path}/live`)
  if (value.hidden !== undefined) validateDynamicType(value.hidden, "boolean", `${path}/hidden`)
}
function validateMetadata(value: unknown, path: string): void {
  if (!isRecord(value)) fail("Metadata must be an object", path)
  exactKeys(value, ["extensions"], path)
  if (value.extensions !== undefined) {
    if (!isRecord(value.extensions)) fail("Extensions must be an object", `${path}/extensions`)
    for (const key of Object.keys(value.extensions)) if (!/^[$_\p{ID_Start}][$_\u200C\u200D\p{ID_Continue}]*$/u.test(key)) fail("Invalid extension key", `${path}/extensions/${key}`)
  }
}
function validateChildList(value: unknown, path: string): void {
  if (Array.isArray(value)) { value.forEach((id, i) => requireString(id, `${path}/${i}`)); return }
  if (!isRecord(value)) fail("Children must be a component ID list or template", path)
  exactKeys(value, ["componentId", "path"], path); requireRequired(value, ["componentId", "path"], path)
  requireString(value.componentId, `${path}/componentId`); requireString(value.path, `${path}/path`)
}
function validateAction(value: unknown, path: string): void {
  if (!isRecord(value)) fail("Action must be an object", path)
  if ("event" in value) {
    exactKeys(value, ["event"], path)
    if (!isRecord(value.event)) fail("Action event must be an object", `${path}/event`)
    exactKeys(value.event, ["name", "userMessage", "context"], `${path}/event`)
    requireRequired(value.event, ["name"], `${path}/event`); requireString(value.event.name, `${path}/event/name`)
    if (value.event.userMessage !== undefined) validateDynamicType(value.event.userMessage, "string", `${path}/event/userMessage`)
    if (value.event.context !== undefined) {
      if (!isRecord(value.event.context)) fail("Action context must be an object", `${path}/event/context`)
      for (const [key, child] of Object.entries(value.event.context)) validateDynamicValue(child, `${path}/event/context/${key}`)
    }
    return
  }
  if ("functionCall" in value) { exactKeys(value, ["functionCall"], path); validFunctionCall(value.functionCall, `${path}/functionCall`); return }
  fail("Action must contain event or functionCall", path)
}
function validateComponent(raw: unknown, path: string): A2UIRecord {
  if (!isRecord(raw)) fail("Component must be an object", path)
  requireRequired(raw, ["id", "component"], path); requireString(raw.id, `${path}/id`)
  const name = raw.component
  if (typeof name !== "string" || !(ALL_CATALOG_COMPONENTS as readonly string[]).includes(name)) fail(`Unknown catalog component '${String(name)}'`, `${path}/component`)
  const componentName = name as CatalogComponentName
  const common = ["id", "component", "@catalogId", "@accessibility", "@metadata"]
  exactKeys(raw, [...common, ...COMPONENT_PROPERTIES[componentName]], path)
  if (raw["@catalogId"] !== undefined && !(A2UI_ALLOWLISTED_CATALOG_IDS as readonly string[]).includes(String(raw["@catalogId"]))) fail("Catalog is not allowlisted", `${path}/@catalogId`)
  if (raw["@accessibility"] !== undefined) validateAccessibility(raw["@accessibility"], `${path}/@accessibility`)
  if (raw["@metadata"] !== undefined) validateMetadata(raw["@metadata"], `${path}/@metadata`)
  if (raw.weight !== undefined && (typeof raw.weight !== "number" || !Number.isFinite(raw.weight) || raw.weight < 0)) fail("weight must be a finite non-negative number", `${path}/weight`)
  const required: Record<CatalogComponentName, string[]> = {
    Text: ["text"], Image: ["url"], Icon: ["name"], Video: ["url"], AudioPlayer: ["url"], Row: ["children"], Column: ["children"], List: ["children"], Card: ["child"], Tabs: ["tabs"], Modal: ["trigger", "content"], Divider: [], Button: ["child", "action"], TextField: ["label", "value"], CheckBox: ["label", "value"], ChoicePicker: ["options", "value"], Slider: ["value", "max"], DateTimeInput: ["value"],
    SwapCard: ["from", "to"],
    GaugeCard: ["title", "valueText", "position", "segments", "activeSegment"],
    RingCard: ["title", "centerValue", "slices"],
    WaveCard: ["title", "valueText", "points", "color", "metrics"],
    ScheduleCard: ["title", "groups"],
    SpotlightCard: ["title", "accent", "plateTop", "plateMain", "stats"],
  }
  requireRequired(raw, required[componentName], path)
  for (const key of ["text", "url", "posterUrl", "description", "label", "value", "placeholder", "min", "max", "steps", "title", "valueText", "unit", "subtitle", "position", "activeSegment", "badgeText", "badgeColor", "centerValue", "centerLabel", "total", "note", "color", "refLine", "highlightIndex", "defaultIndex", "accent", "plateTop", "plateMain", "from", "to", "segments", "metrics", "slices", "points", "groups", "stats", "progress", "width"]) if (key in raw) validateDynamicValue(raw[key], `${path}/${key}`)
  if ("size" in raw) enumOptional(raw.size, ["small", "medium", "s", "m"], `${path}/size`)
  if ("swappable" in raw && typeof raw.swappable !== "boolean") fail("swappable must be boolean", `${path}/swappable`)
  for (const key of ["enableTime", "enableDate", "filterable"]) if (key in raw && typeof raw[key] !== "boolean") fail(`${key} must be boolean`, `${path}/${key}`)
  for (const key of ["child", "trigger", "content"]) if (key in raw) requireString(raw[key], `${path}/${key}`)
  if (raw.component === "Button") validateAction(raw.action, `${path}/action`)
  if (raw.component === "Row" || raw.component === "Column" || raw.component === "List") validateChildList(raw.children, `${path}/children`)
  if (raw.component === "Card") requireString(raw.child, `${path}/child`)
  if (raw.component === "Tabs") {
    if (!Array.isArray(raw.tabs) || raw.tabs.length < 1) fail("Tabs requires a non-empty tabs list", `${path}/tabs`)
    raw.tabs.forEach((tab: unknown, i: number) => { if (!isRecord(tab)) fail("Tab must be an object", `${path}/tabs/${i}`); exactKeys(tab, ["title", "child"], `${path}/tabs/${i}`); requireRequired(tab, ["title", "child"], `${path}/tabs/${i}`); validateDynamicType(tab.title, "string", `${path}/tabs/${i}/title`); requireString(tab.child, `${path}/tabs/${i}/child`) })
  }
  if (raw.component === "ChoicePicker") {
    if (!Array.isArray(raw.options)) fail("ChoicePicker options must be a list", `${path}/options`)
    raw.options.forEach((option: unknown, i: number) => { if (!isRecord(option)) fail("Choice option must be an object", `${path}/options/${i}`); exactKeys(option, ["label", "value"], `${path}/options/${i}`); requireRequired(option, ["label", "value"], `${path}/options/${i}`); validateDynamicType(option.label, "string", `${path}/options/${i}/label`); validateDynamicValue(option.value, `${path}/options/${i}/value`) })
  }
  if (raw.component === "Button") enumOptional(raw.variant, ["primary", "secondary", "borderless"], `${path}/variant`)
  if (raw.component === "Text") enumOptional(raw.variant, ["body", "caption"], `${path}/variant`)
  if (raw.component === "Image") { enumOptional(raw.fit, ["contain", "cover", "fill", "none", "scaleDown"], `${path}/fit`); enumOptional(raw.variant, ["icon", "avatar", "smallFeature", "mediumFeature", "largeFeature", "header"], `${path}/variant`) }
  if (raw.component === "TextField") enumOptional(raw.variant, ["shortText", "longText", "number", "obscured"], `${path}/variant`)
  if (raw.component === "ChoicePicker") enumOptional(raw.variant, ["singleSelection", "multipleSelection"], `${path}/variant`)
  if (raw.component === "Divider") enumOptional(raw.axis, ["horizontal", "vertical"], `${path}/axis`)
  if (raw.component === "List") enumOptional(raw.direction, ["vertical", "horizontal"], `${path}/direction`)
  if (raw.component === "Slider" && raw.steps !== undefined && typeof raw.steps !== "number") fail("Slider steps must be a number", `${path}/steps`)
  if (raw.component === "TextField" && raw["@checks"] !== undefined) {
    if (!Array.isArray(raw["@checks"])) fail("@checks must be an array", `${path}/@checks`)
    raw["@checks"].forEach((check: unknown, i: number) => { const p = `${path}/@checks/${i}`; if (!isRecord(check)) fail("Check rule must be an object", p); exactKeys(check, ["condition", "message"], p); requireRequired(check, ["condition"], p); if (check.message !== undefined && typeof check.message !== "string") fail("Check message must be a string", `${p}/message`); if (isRecord(check.condition) && "@path" in check.condition) validateDynamicValue(check.condition, `${p}/condition`); else if (isRecord(check.condition) && "@call" in check.condition) validFunctionCall(check.condition, `${p}/condition`); else fail("Check condition must be a data binding or Basic Catalog function", `${p}/condition`) })
  }
  return raw
}
function validateComponents(value: unknown, path: string): A2UIRecord[] {
  if (!Array.isArray(value) || value.length < 1) fail("components must be a non-empty array", path)
  const components = value.map((item, i) => validateComponent(item, `${path}/${i}`))
  const byId = new Map<string, A2UIRecord>()
  components.forEach((component, i) => { const id = component.id as string; if (byId.has(id)) fail(`Duplicate component id '${id}'`, `${path}/${i}/id`); byId.set(id, component) })
  if (!byId.has("root")) fail("A component with id 'root' is required", path)
  const refsFor = (component: A2UIRecord): string[] => {
    if (["Card", "Button"].includes(String(component.component))) return [String(component.child)]
    if (["Row", "Column", "List"].includes(String(component.component))) return Array.isArray(component.children) ? component.children.map(String) : isRecord(component.children) ? [String(component.children.componentId)] : []
    if (component.component === "Modal") return [String(component.trigger), String(component.content)]
    if (component.component === "Tabs" && Array.isArray(component.tabs)) return component.tabs.map((tab: A2UIRecord) => String(tab.child))
    return []
  }
  for (let i = 0; i < components.length; i++) {
    const component = components[i]!
    for (const ref of refsFor(component)) if (!byId.has(ref)) fail(`Unknown child component '${ref}'`, `${path}/${i}`)
    if (component.weight !== undefined) {
      const id = String(component.id)
      const allowed = components.some((parent) => ["Row", "Column"].includes(String(parent.component)) && (Array.isArray(parent.children) ? parent.children.includes(id) : isRecord(parent.children) && parent.children.componentId === id))
      if (!allowed) fail("weight is only valid for direct Row/Column children", `${path}/${i}/weight`)
    }
  }
  const visiting = new Set<string>(), visited = new Set<string>()
  const visit = (id: string): void => { if (visiting.has(id)) fail("Component tree contains a cycle", path); if (visited.has(id)) return; visiting.add(id); const item = byId.get(id); if (item) for (const child of refsFor(item)) visit(child); visiting.delete(id); visited.add(id) }
  visit("root")
  for (let i = 0; i < components.length; i++) if (components[i]!.weight !== undefined && !visited.has(String(components[i]!.id))) fail("Weighted component is not reachable from root", `${path}/${i}`)
  return components
}

export function validateA2UIEnvelope(raw: unknown): A2UIEnvelope {
  if (!isRecord(raw) || raw.version !== A2UI_VERSION) fail("Only A2UI version 1.0 is supported", "/version")
  const variants = ["createSurface", "updateComponents", "updateDataModel", "deleteSurface", "callRendererFunction", "agentFunctionResponse"]
  const key = variants.find((candidate) => candidate in raw)
  if (!key || Object.keys(raw).length !== 2) fail("Envelope must contain exactly one A2UI v1.0 message", "")
  const body = raw[key]
  if (!isRecord(body)) fail(`${key} must be an object`, `/${key}`)
  switch (key) {
    case "createSurface":
      exactKeys(body, ["surfaceId", "catalogId", "sendDataModel", "components", "dataModel", "metadata"], "/createSurface"); requireRequired(body, ["surfaceId"], "/createSurface"); requireString(body.surfaceId, "/createSurface/surfaceId")
      if (body.catalogId !== undefined && !(A2UI_ALLOWLISTED_CATALOG_IDS as readonly string[]).includes(String(body.catalogId))) fail("Catalog is not allowlisted", "/createSurface/catalogId")
      if (body.sendDataModel !== undefined && typeof body.sendDataModel !== "boolean") fail("sendDataModel must be boolean", "/createSurface/sendDataModel")
      if (body.components !== undefined) validateComponents(body.components, "/createSurface/components")
      if (body.dataModel !== undefined && !isRecord(body.dataModel)) fail("dataModel must be an object", "/createSurface/dataModel")
      if (body.metadata !== undefined) validateMetadata(body.metadata, "/createSurface/metadata")
      break
    case "updateComponents":
      exactKeys(body, ["surfaceId", "components"], "/updateComponents"); requireRequired(body, ["surfaceId", "components"], "/updateComponents"); requireString(body.surfaceId, "/updateComponents/surfaceId"); validateComponents(body.components, "/updateComponents/components"); break
    case "updateDataModel":
      exactKeys(body, ["surfaceId", "path", "value"], "/updateDataModel"); requireRequired(body, ["surfaceId", "value"], "/updateDataModel"); requireString(body.surfaceId, "/updateDataModel/surfaceId"); if (body.path !== undefined) requireString(body.path, "/updateDataModel/path"); validateDynamicValue(body.value, "/updateDataModel/value"); break
    case "deleteSurface":
      exactKeys(body, ["surfaceId"], "/deleteSurface"); requireRequired(body, ["surfaceId"], "/deleteSurface"); requireString(body.surfaceId, "/deleteSurface/surfaceId"); break
    case "callRendererFunction":
      exactKeys(body, ["functionCallId", "surfaceId", "callFunction"], "/callRendererFunction"); requireRequired(body, ["functionCallId", "callFunction"], "/callRendererFunction"); requireString(body.functionCallId, "/callRendererFunction/functionCallId"); if (body.surfaceId !== undefined) requireString(body.surfaceId, "/callRendererFunction/surfaceId"); if (!isRecord(body.callFunction)) fail("callFunction must be an object", "/callRendererFunction/callFunction"); if (body.callFunction.catalogId !== A2UI_BASIC_CATALOG_ID) fail("Renderer function call requires allowlisted catalogId", "/callRendererFunction/callFunction/catalogId"); validFunctionCall(body.callFunction, "/callRendererFunction/callFunction"); break
    case "agentFunctionResponse": {
      exactKeys(body, ["functionCallId", "value", "error"], "/agentFunctionResponse"); requireRequired(body, ["functionCallId"], "/agentFunctionResponse"); requireString(body.functionCallId, "/agentFunctionResponse/functionCallId")
      const hasValue = "value" in body, hasError = "error" in body
      if (hasValue === hasError) fail("Function response must contain exactly one of value or error", "/agentFunctionResponse")
      if (hasError) { if (!isRecord(body.error)) fail("Function error must be an object", "/agentFunctionResponse/error"); exactKeys(body.error, ["code", "message"], "/agentFunctionResponse/error"); requireRequired(body.error, ["code", "message"], "/agentFunctionResponse/error"); requireString(body.error.code, "/agentFunctionResponse/error/code"); requireString(body.error.message, "/agentFunctionResponse/error/message") }
      else validateDynamicValue(body.value, "/agentFunctionResponse/value")
      break
    }
  }
  return raw as unknown as A2UIEnvelope
}

export function validateRendererEvent(raw: unknown): RendererToAgentEnvelope {
  if (!isRecord(raw) || raw.version !== A2UI_VERSION) fail("Renderer event must use A2UI version 1.0", "")
  const variants = ["action", "callAgentFunction", "rendererFunctionResponse", "error"]
  const key = variants.find((candidate) => candidate in raw)
  if (!key || Object.keys(raw).length !== 2) fail("Renderer event must contain exactly one message", "")
  const body = raw[key]
  if (!isRecord(body)) fail(`${key} must be an object`, `/${key}`)
  if (key === "action") {
    exactKeys(body, ["name", "userMessage", "surfaceId", "sourceComponentId", "timestamp", "context", "metadata"], "/action"); requireRequired(body, ["name", "surfaceId", "sourceComponentId", "timestamp", "context"], "/action")
    for (const field of ["name", "surfaceId", "sourceComponentId", "timestamp"]) requireString(body[field], `/action/${field}`)
    if (!Number.isFinite(Date.parse(String(body.timestamp)))) fail("timestamp must be an ISO date-time", "/action/timestamp")
    if (!isRecord(body.context)) fail("context must be an object", "/action/context"); for (const [name, value] of Object.entries(body.context)) validateDynamicValue(value, `/action/context/${name}`)
    if (body.userMessage !== undefined) validateDynamicType(body.userMessage, "string", "/action/userMessage"); if (body.metadata !== undefined) validateMetadata(body.metadata, "/action/metadata")
  } else if (key === "callAgentFunction") {
    exactKeys(body, ["surfaceId", "functionCallId", "callFunction"], "/callAgentFunction"); requireRequired(body, ["surfaceId", "functionCallId", "callFunction"], "/callAgentFunction"); requireString(body.surfaceId, "/callAgentFunction/surfaceId"); requireString(body.functionCallId, "/callAgentFunction/functionCallId"); validFunctionCall(body.callFunction, "/callAgentFunction/callFunction")
  } else if (key === "rendererFunctionResponse") {
    exactKeys(body, ["functionCallId", "value", "error"], "/rendererFunctionResponse"); requireRequired(body, ["functionCallId"], "/rendererFunctionResponse"); requireString(body.functionCallId, "/rendererFunctionResponse/functionCallId"); if (("value" in body) === ("error" in body)) fail("Function response must contain exactly one of value or error", "/rendererFunctionResponse"); if ("error" in body) { if (!isRecord(body.error)) fail("Function error must be an object", "/rendererFunctionResponse/error"); exactKeys(body.error, ["code", "message"], "/rendererFunctionResponse/error"); requireRequired(body.error, ["code", "message"], "/rendererFunctionResponse/error"); requireString(body.error.code, "/rendererFunctionResponse/error/code"); requireString(body.error.message, "/rendererFunctionResponse/error/message") } else validateDynamicValue(body.value, "/rendererFunctionResponse/value")
  } else {
    if (body.code === "VALIDATION_FAILED" || body.code === "UNALLOWED_PARENT" || body.code === "UNALLOWED_CHILD") { exactKeys(body, ["code", "surfaceId", "path", "message"], "/error"); requireRequired(body, ["code", "surfaceId", "path", "message"], "/error"); requireString(body.surfaceId, "/error/surfaceId"); requireString(body.path, "/error/path"); requireString(body.message, "/error/message") }
    else { requireRequired(body, ["code", "message"], "/error"); requireString(body.code, "/error/code"); requireString(body.message, "/error/message"); exactKeys(body, ["code", "message", "surfaceId", "path", "functionCallId"], "/error"); for (const field of ["surfaceId", "path", "functionCallId"]) if (body[field] !== undefined) requireString(body[field], `/error/${field}`) }
  }
  return raw as unknown as RendererToAgentEnvelope
}

function validateReceipt(raw: unknown): ChatStreamReceipt {
  if (!isRecord(raw)) fail("Stream receipt must be an object", "")
  exactKeys(raw, ["botId", "taskId", "sessionId", "sourceMessageId", "streamId", "afterSeq", "userMessageSeq"], "")
  for (const key of ["botId", "taskId", "sessionId", "sourceMessageId", "streamId"]) requireString(raw[key], `/${key}`)
  if (raw.taskId !== raw.sessionId) fail("taskId and sessionId must match", "/sessionId")
  if (!Number.isInteger(raw.afterSeq) || Number(raw.afterSeq) < 0) fail("afterSeq must be a non-negative integer", "/afterSeq")
  if (raw.userMessageSeq !== undefined && (!Number.isInteger(raw.userMessageSeq) || Number(raw.userMessageSeq) <= 0)) fail("userMessageSeq must be a positive integer", "/userMessageSeq")
  return raw as unknown as ChatStreamReceipt
}
export function validateChatStreamReceipt(raw: unknown): ChatStreamReceipt { return validateReceipt(raw) }
export function validateChatStreamStarted(raw: unknown): ChatStreamStarted {
  if (!isRecord(raw)) fail("chat.stream.started must be an object", "")
  exactKeys(raw, ["requestId", "receipt"], ""); requireRequired(raw, ["requestId", "receipt"], ""); requireString(raw.requestId, "/requestId")
  return { requestId: raw.requestId, receipt: validateReceipt(raw.receipt) }
}
export function validateChatStreamStartFailed(raw: unknown): ChatStreamStartFailed {
  if (!isRecord(raw)) fail("chat.stream.start_failed must be an object", "")
  exactKeys(raw, ["requestId", "safeError"], ""); requireRequired(raw, ["requestId", "safeError"], ""); requireString(raw.requestId, "/requestId")
  if (!isRecord(raw.safeError)) fail("safeError must be an object", "/safeError")
  exactKeys(raw.safeError, ["code", "message", "retryable"], "/safeError"); requireRequired(raw.safeError, ["code", "message"], "/safeError"); requireString(raw.safeError.code, "/safeError/code"); requireString(raw.safeError.message, "/safeError/message"); if (raw.safeError.retryable !== undefined && typeof raw.safeError.retryable !== "boolean") fail("retryable must be a boolean", "/safeError/retryable")
  return raw as unknown as ChatStreamStartFailed
}
export function validateChatStreamFrame(raw: unknown): ChatStreamFrame {
  if (!isRecord(raw)) fail("Chat stream frame must be an object", "")
  const required = ["botId", "taskId", "sessionId", "sourceMessageId", "streamId", "seq", "type"]
  for (const key of required) if (!(key in raw)) fail(`Missing ${key}`, `/${key}`)
  for (const key of required.filter((name) => name !== "seq" && name !== "type")) requireString(raw[key], `/${key}`)
  if (raw.taskId !== raw.sessionId) fail("taskId and sessionId must be the same server-resolved task ID", "/sessionId")
  exactKeys(raw, [...required, "text", "envelope", "error"], "")
  if (!Number.isInteger(raw.seq) || Number(raw.seq) < 1) fail("seq must be a positive integer", "/seq")
  enumValue(raw.type, ["text_delta", "a2ui", "complete", "error"], "/type")
  if (raw.type === "text_delta") { if (typeof raw.text !== "string") fail("text_delta requires text", "/text"); if ("envelope" in raw || "error" in raw) fail("text_delta contains a field for another frame type", "") }
  if (raw.type === "a2ui") { if (!("envelope" in raw)) fail("a2ui frame requires envelope", "/envelope"); if ("text" in raw || "error" in raw) fail("a2ui contains a field for another frame type", ""); validateA2UIEnvelope(raw.envelope) }
  if (raw.type === "complete" && ("text" in raw || "envelope" in raw || "error" in raw)) fail("complete frame contains an unexpected payload", "")
  if (raw.type === "error") {
    if (!isRecord(raw.error)) fail("error frame requires code and message", "/error")
    exactKeys(raw.error, ["code", "message", "retryable"], "/error"); requireRequired(raw.error, ["code", "message"], "/error"); requireString(raw.error.code, "/error/code"); requireString(raw.error.message, "/error/message")
    if (raw.error.retryable !== undefined && typeof raw.error.retryable !== "boolean") fail("retryable must be boolean", "/error/retryable")
    if ("text" in raw || "envelope" in raw) fail("error contains a field for another frame type", "")
  }
  return raw as unknown as ChatStreamFrame
}

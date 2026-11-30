// WorkspacePicker —— 助理的项目文件夹（工作目录）选择与展示。
//
// 所有校验（系统目录 / 密钥目录 / 数据目录拦截）与持久化均在 CLI 侧
// `/v1/agent/workspace`；目录弹窗走桌面原生 `NSOpenPanel`（`agent.workspace.pick`）。
// 模块内只缓存状态与转发意图。

import { Text, View, effect, signal } from "nsgo"
import { StyledButton } from "../../../components/src/kit/kit"
import { Icons } from "../../../components/src/Icons"
import { bridgeStatus, settingsCall } from "../bridge"
import { t } from "../i18n"

export interface WorkspaceInfo {
  bot: string
  work_dir: string | null
  effective_work_dir: string
  default_work_dir: string
  is_custom: boolean
}

const workspaceMap = signal<Record<string, WorkspaceInfo>>({})
const workspaceErrors = signal<Record<string, string>>({})
const workspaceBusy = signal<Record<string, boolean>>({})
const requestedBots = new Set<string>()
const workspaceCache = new Map<string, WorkspaceInfo>()

function normalizeBotId(botId: string): string {
  const trimmed = botId.trim()
  return trimmed || "default"
}

function asWorkspaceInfo(botId: string, raw: unknown): WorkspaceInfo | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const effective = typeof r.effective_work_dir === "string" ? r.effective_work_dir : ""
  const def = typeof r.default_work_dir === "string" ? r.default_work_dir : effective
  const workDir = typeof r.work_dir === "string" && r.work_dir.trim() ? r.work_dir : null
  return {
    bot: typeof r.bot === "string" && r.bot.trim() ? r.bot : botId,
    work_dir: workDir,
    effective_work_dir: effective || workDir || def,
    default_work_dir: def || effective,
    is_custom: typeof r.is_custom === "boolean" ? r.is_custom : workDir !== null,
  }
}

function saveWorkspace(botId: string, info: WorkspaceInfo) {
  workspaceCache.set(botId, info)
  workspaceMap.update((prev) => ({ ...prev, [botId]: info }))
  workspaceErrors.update((prev) => {
    if (!(botId in prev)) return prev
    const next = { ...prev }
    delete next[botId]
    return next
  })
}

function setWorkspaceError(botId: string, message: string) {
  workspaceErrors.update((prev) => ({ ...prev, [botId]: message }))
}

function setBusy(botId: string, busy: boolean) {
  workspaceBusy.update((prev) => ({ ...prev, [botId]: busy }))
}

export function workspaceOf(botId: string): WorkspaceInfo | null {
  return workspaceMap()[normalizeBotId(botId)] ?? null
}

export function workspaceErrorOf(botId: string): string {
  return workspaceErrors()[normalizeBotId(botId)] ?? ""
}

export function workspaceBusyOf(botId: string): boolean {
  return !!workspaceBusy()[normalizeBotId(botId)]
}

export function clearWorkspaceError(botId: string) {
  const id = normalizeBotId(botId)
  workspaceErrors.update((prev) => {
    if (!(id in prev)) return prev
    const next = { ...prev }
    delete next[id]
    return next
  })
}

export function workspaceFolderName(info: WorkspaceInfo | null): string {
  if (!info || !info.is_custom) return t("workspace.defaultName")
  const cleaned = info.effective_work_dir.replace(/[\\/]+$/, "")
  const parts = cleaned.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? info.effective_work_dir
}

/** 文件夹名 → 稳定色号：同一目录每次渲染都是同一种颜色，换目录则随机换一色。 */
const FOLDER_COLORS = [
  "#F97171",
  "#F5A524",
  "#34C77B",
  "#3B9EFF",
  "#8B7CF6",
  "#EC6CB9",
  "#14B8A6",
  "#E8794B",
] as const

/** 简单确定性哈希（FNV-1a 变体）：只用于挑展示色，不参与任何业务判定。 */
function folderColorSeed(name: string): number {
  let hash = 2166136261
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function workspaceFolderColor(name: string): string {
  return FOLDER_COLORS[folderColorSeed(name) % FOLDER_COLORS.length]
}

export function shortenHomePath(path: string): string {
  if (!path) return ""
  const m = /^\/(?:Users|home)\/[^/]+(\/.*)?$/.exec(path)
  if (m) return `~${m[1] ?? ""}`
  return path
}

export async function refreshWorkspace(botId: string, force = false): Promise<WorkspaceInfo | null> {
  const id = normalizeBotId(botId)
  if (!force && requestedBots.has(id)) return workspaceCache.get(id) ?? null
  requestedBots.add(id)
  const r = await settingsCall("agent.workspace.get", { bot: id })
  if (!r.ok) {
    requestedBots.delete(id)
    setWorkspaceError(id, r.error || t("workspace.loadFailed"))
    return null
  }
  const info = asWorkspaceInfo(id, r.data)
  if (info) saveWorkspace(id, info)
  return info
}

export async function setWorkspace(botId: string, workDir: string | null): Promise<WorkspaceInfo | null> {
  const id = normalizeBotId(botId)
  setBusy(id, true)
  clearWorkspaceError(id)
  const r = await settingsCall("agent.workspace.set", { bot: id, work_dir: workDir })
  setBusy(id, false)
  if (!r.ok) {
    setWorkspaceError(id, r.error || t("workspace.setFailed"))
    return null
  }
  const info = asWorkspaceInfo(id, r.data)
  if (info) {
    requestedBots.add(id)
    saveWorkspace(id, info)
  }
  return info
}

export async function pickWorkspace(botId: string): Promise<WorkspaceInfo | null> {
  const id = normalizeBotId(botId)
  setBusy(id, true)
  clearWorkspaceError(id)
  const current = workspaceOf(id)
  const r = await settingsCall("agent.workspace.pick", {
    bot: id,
    current_dir: current?.work_dir ?? current?.effective_work_dir ?? null,
  })
  setBusy(id, false)
  if (!r.ok) {
    setWorkspaceError(id, r.error || t("workspace.pickFailed"))
    return null
  }
  const raw = r.data as Record<string, unknown> | undefined
  if (raw && raw.cancelled === true) {
    return workspaceOf(id)
  }
  const info = asWorkspaceInfo(id, r.data)
  if (info) {
    requestedBots.add(id)
    saveWorkspace(id, info)
  }
  return info
}

export default function WorkspacePicker(props: {
  botId: () => string
  active?: () => boolean
}) {
  effect(() => {
    if (props.active && !props.active()) return
    const id = normalizeBotId(props.botId())
    if (bridgeStatus() === "offline") return
    void refreshWorkspace(id)
  })

  const id = () => normalizeBotId(props.botId())
  const info = () => workspaceOf(id())
  const busy = () => workspaceBusyOf(id())
  const error = () => workspaceErrorOf(id())

  const titleText = () => {
    const cur = info()
    if (!cur) return t("workspace.defaultName")
    return cur.is_custom ? workspaceFolderName(cur) : t("workspace.defaultName")
  }

  const pathText = () => {
    const cur = info()
    if (!cur) return t("workspace.defaultDesc")
    return shortenHomePath(cur.effective_work_dir)
  }

  return (
    <View style={{ gap: 6 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: "rgba(0,0,0,0.08)",
          backgroundColor: "rgba(0,0,0,0.025)",
        }}
      >
        <Icons name={info()?.is_custom ? "folder-open" : "folder"} size={14} color="rgba(0,0,0,0.55)" />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#1C1C1E" }}>
            {titleText()}
          </Text>
          <Text style={{ numberOfLines: 1, fontSize: 11, color: "rgba(0,0,0,0.48)" }}>
            {pathText()}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <StyledButton
          label={busy() ? t("workspace.picking") : t("workspace.pick")}
          icon="folder-open"
          variant={4}
          size="sm"
          disabled={busy}
          onPress={() => void pickWorkspace(id())}
        />
        <If when={!!info()?.is_custom}>
          <StyledButton
            label={t("workspace.reset")}
            variant={4}
            size="sm"
            disabled={busy}
            onPress={() => void setWorkspace(id(), null)}
          />
        </If>
      </View>
      <If when={error() !== ""}>
        <Text style={{ fontSize: 11, lineHeight: 15, color: "#B42318" }}>
          {error()}
        </Text>
      </If>
    </View>
  )
}

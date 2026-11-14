// MemoryManager —— 当前助理的长期记忆治理入口。
import { Text, View, effect, signal } from "nsh"
import { AlertDialog } from "../../../components/src/kit/kit-overlays"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Card as KitCard } from "../../../components/src/kit/kit-display"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { StyledButton } from "../../../components/src/kit/kit"
import { Icons } from "../../../components/src/Icons"
import { bridgeOnline, settingsCall } from "../bridge"
import type { Bot } from "../data"
import { msgTime } from "../lib"

interface MemoryItem {
  id: string
  agent_id: string
  content: string
  source?: string
  source_task_id?: string | null
  source_task_title?: string | null
  created_at: number
  updated_at: number
  last_accessed?: number | null
  expires_at?: number | null
}

type ExpiryChoice = "keep" | "never" | "7" | "30" | "90"
const EXPIRY_OPTIONS: { id: ExpiryChoice; label: string }[] = [
  { id: "keep", label: "保持当前" },
  { id: "never", label: "永不过期" },
  { id: "7", label: "7 天" },
  { id: "30", label: "30 天" },
  { id: "90", label: "90 天" },
]
const DAY_MS = 86_400_000

function sourceLabel(memory: MemoryItem): string {
  if (memory.agent_id === "legacy_shared") return "历史共享记忆"
  if (memory.source === "user") return "你编辑过"
  if (memory.source === "assistant") return "助理记录"
  return "来源未记录"
}

function expiryLabel(memory: MemoryItem): string {
  if (memory.expires_at == null) return "永不过期"
  if (memory.expires_at <= Date.now()) return "已过期"
  return `到期：${msgTime(memory.expires_at)}`
}

function isExpired(memory: MemoryItem): boolean {
  return memory.expires_at != null && memory.expires_at <= Date.now()
}

function lastUsedLabel(memory: MemoryItem): string {
  return memory.last_accessed == null ? "最近使用：尚未使用" : `最近使用：${msgTime(memory.last_accessed)}`
}

export default function MemoryManager(props: {
  bot?: () => Bot | undefined
  edge: string
}) {
  const bot = () => props.bot?.()
  const botId = () => bot()?.id ?? ""
  const items = signal<MemoryItem[] | null>(null)
  const loading = signal(false)
  const error = signal("")
  const editId = signal("")
  const draft = signal("")
  const expiry = signal<ExpiryChoice>("keep")
  const saveError = signal("")
  const saving = signal(false)
  const deleteTarget = signal<MemoryItem | null>(null)
  const deleting = signal(false)
  const migrationTarget = signal<MemoryItem | null>(null)
  const migrating = signal(false)
  let loadedBotId = ""
  let loadSerial = 0

  const load = (requestedBotId = botId()) => {
    if (!requestedBotId) {
      ++loadSerial
      items.set([])
      loading.set(false)
      return
    }
    const serial = ++loadSerial
    loading.set(true)
    error.set("")
    const selected = bot()
    const name = selected?.id === requestedBotId ? selected.name : ""
    void (async () => {
      const registered = await settingsCall("agent.register", {
        schema_version: 3,
        agent_id: requestedBotId,
        name,
        client: "ui",
      })
      if (serial !== loadSerial || requestedBotId !== botId()) return
      if (!registered.ok) {
        loading.set(false)
        error.set(registered.error || "登记当前助理失败")
        return
      }
      const r = await settingsCall("memory.list", { agent_id: requestedBotId })
      if (serial !== loadSerial || requestedBotId !== botId()) return
      loading.set(false)
      if (!r.ok) {
        error.set(r.error || "读取记忆失败")
        return
      }
      const rows = (r.data as { memories?: MemoryItem[] } | undefined)?.memories
      items.set(Array.isArray(rows) ? rows : [])
    })()
  }

  effect(() => {
    const selectedBotId = botId()
    if (!bridgeOnline()) {
      ++loadSerial
      loadedBotId = ""
      items.set(null)
      loading.set(false)
      editId.set("")
      migrationTarget.set(null)
      return
    }
    if (selectedBotId !== loadedBotId) {
      loadedBotId = selectedBotId
      ++loadSerial
      items.set(null)
      editId.set("")
      saveError.set("")
      error.set("")
      deleteTarget.set(null)
      migrationTarget.set(null)
      if (selectedBotId) load(selectedBotId)
      else {
        items.set([])
        loading.set(false)
      }
    }
  })

  const beginEdit = (memory: MemoryItem) => {
    editId.set(memory.id)
    draft.set(memory.content)
    expiry.set("keep")
    saveError.set("")
  }

  const save = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || saving()) return
    const keepExpired = expiry() === "keep" && memory.expires_at != null && memory.expires_at <= Date.now()
    if (keepExpired) {
      saveError.set("这条记忆已过期；请选择一个新期限或设为永不过期后再保存。")
      return
    }
    const expiresAt = expiry() === "keep"
      ? memory.expires_at ?? null
      : expiry() === "never"
        ? null
        : Date.now() + Number(expiry()) * DAY_MS
    saving.set(true)
    saveError.set("")
    const result = await settingsCall("memory.update", {
      schema_version: 3,
      id: memory.id,
      agent_id: memory.agent_id,
      content: draft().trim(),
      expires_at: expiresAt,
      idempotency_key: `memory-update:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    saving.set(false)
    if (botId() !== id) return
    if (!result.ok) {
      saveError.set(result.error || "保存失败，请重试。")
      return
    }
    editId.set("")
    load(id)
  }

  const remove = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || deleting()) return
    deleting.set(true)
    const result = await settingsCall("memory.delete", {
      schema_version: 3,
      id: memory.id,
      agent_id: memory.agent_id,
      idempotency_key: `memory-delete:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    deleting.set(false)
    if (botId() !== id) return
    deleteTarget.set(null)
    if (!result.ok) {
      error.set(result.error || "删除失败，请重试。")
      return
    }
    if (!(result.data as { deleted?: boolean } | undefined)?.deleted) {
      error.set("这条记忆已不存在，已刷新列表。")
      load(id)
      return
    }
    if (editId() === memory.id) editId.set("")
    load(id)
  }

  const migrate = async (memory: MemoryItem) => {
    const id = botId()
    if (!id || migrating() || memory.agent_id !== "legacy_shared") return
    migrating.set(true)
    const result = await settingsCall("memory.migrate", {
      schema_version: 3,
      id: memory.id,
      agent_id: id,
      idempotency_key: `memory-migrate:${memory.id}:${Date.now()}`,
      client: "ui",
    })
    migrating.set(false)
    if (botId() !== id) return
    migrationTarget.set(null)
    if (!result.ok) {
      error.set(result.error || "迁移失败，请重试。")
      return
    }
    if (!(result.data as { migrated?: boolean } | undefined)?.migrated) {
      error.set("这条共享记忆已不存在或已迁移。")
      load(id)
      return
    }
    load(id)
  }

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <If when={!bridgeOnline()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={24} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>记忆不可用</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
            连接本机 pally 后，可管理当前助理的长期记忆。
          </Text>
        </View>
      </If>
      <If when={bridgeOnline() && !bot()}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22 }}>
          <Icons name="book" size={24} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 13, fontWeight: "600" }}>先选择一个助理</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
            每个助理的记忆分别管理，不会混在一起。
          </Text>
        </View>
      </If>
      <If when={bridgeOnline() && !!bot()}>
        <ScrollShadow
          style={{ flex: 1, minHeight: 0 }}
          edge={props.edge}
          scrollbar={false}
          contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 8 }}
        >
          <KitCard style={{ width: "100%", padding: 12, borderRadius: 12, gap: 4, backgroundColor: "rgba(255,190,72,0.14)" }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#704600" }}>敏感信息不会自动保存</Text>
            <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.62)" }}>
              密码、验证码、密钥、银行卡/证件号等疑似敏感内容会被拦截并提醒；请勿把它们加入记忆。
            </Text>
          </KitCard>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 2 }}>
            <Text style={{ flex: 1, fontSize: 11.5, fontWeight: "600", color: "rgba(0,0,0,0.5)" }}>
              {`${bot()?.name ?? "当前助理"} · ${items()?.length ?? 0} 条记忆`}
            </Text>
            <StyledButton label="刷新" icon="rotate-ccw" variant={2} size="sm" onPress={() => load()} />
          </View>
          <If when={loading() && items() === null}>
            <Text style={{ paddingVertical: 18, textAlign: "center", fontSize: 12, color: "rgba(0,0,0,0.45)" }}>正在读取记忆…</Text>
          </If>
          <If when={!loading() && error() !== ""}>
            <KitCard style={{ width: "100%", padding: 12, borderRadius: 12, gap: 8 }}>
              <Text style={{ fontSize: 12, color: "#A12D24" }}>{error()}</Text>
              <StyledButton label="重试" variant={2} size="sm" onPress={() => load()} />
            </KitCard>
          </If>
          <If when={!loading() && error() === "" && items() !== null && items()!.length === 0}>
            <KitCard style={{ width: "100%", padding: 16, borderRadius: 12, gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "600" }}>还没有记忆</Text>
              <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.5)" }}>
                对助理说「记住……」，之后可以在这里检查、修改或删除。
              </Text>
            </KitCard>
          </If>
          <If when={items() !== null && items()!.length > 0}>
            <Each of={items() ?? []} key={(memory) => memory.id}>
              {(memory) => (
                <KitCard style={{ width: "100%", padding: 12, borderRadius: 12, gap: 7 }}>
                  <Text style={{ fontSize: 13, lineHeight: 19, color: "#111" }}>{memory().content}</Text>
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.48)" }}>
                      {`${sourceLabel(memory())}${memory().source_task_title ? ` · ${memory().source_task_title}` : memory().source_task_id ? " · 来源任务" : ""}`}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.48)" }}>
                      {lastUsedLabel(memory())}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: isExpired(memory()) ? "#A12D24" : "rgba(0,0,0,0.48)" }}>
                      {expiryLabel(memory())}
                    </Text>
                  </View>
                  <If when={memory().agent_id === "legacy_shared"}>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                      <StyledButton label="迁移到当前助理" variant={2} size="sm" onPress={() => migrationTarget.set(memory())} />
                    </View>
                  </If>
                  <If when={memory().agent_id !== "legacy_shared"}>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
                      <StyledButton
                        label={editId() === memory().id ? "取消" : "编辑"}
                        icon={editId() === memory().id ? "x" : "pencil"}
                        variant={2}
                        size="sm"
                        onPress={() => {
                          if (editId() === memory().id) editId.set("")
                          else beginEdit(memory())
                        }}
                      />
                      <StyledButton label="删除" icon="trash" variant={2} size="sm" onPress={() => deleteTarget.set(memory())} />
                    </View>
                    <If when={editId() === memory().id}>
                      <View style={{ gap: 7, paddingTop: 4 }}>
                      <KitInput
                        multiline
                        value={() => draft()}
                        onChange={(value) => draft.set(value)}
                        placeholder="记忆内容"
                      />
                      <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>过期设置</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                        <Each of={EXPIRY_OPTIONS} key={(option) => option.id}>
                          {(option) => (
                            <StyledButton
                              label={option().label}
                              variant={expiry() === option().id ? 0 : 2}
                              size="sm"
                              onPress={() => {
                                expiry.set(option().id)
                                saveError.set("")
                              }}
                            />
                          )}
                        </Each>
                      </View>
                      <If when={isExpired(memory())}>
                        <Text style={{ fontSize: 10.5, lineHeight: 15, color: "#A12D24" }}>
                          此记忆已过期，不会再被检索。保存时请选择新期限或「永不过期」以重新启用。
                        </Text>
                      </If>
                      <If when={saveError() !== ""}>
                        <Text style={{ fontSize: 11, lineHeight: 15, color: "#A12D24" }}>{saveError()}</Text>
                      </If>
                      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                        <StyledButton label={saving() ? "保存中…" : "保存修改"} icon="check" variant={0} size="sm" onPress={() => void save(memory())} />
                      </View>
                      </View>
                    </If>
                  </If>
                </KitCard>
              )}
            </Each>
          </If>
        </ScrollShadow>
      </If>
      <AlertDialog
        open={() => deleteTarget() !== null}
        onOpenChange={(open) => { if (!open) deleteTarget.set(null) }}
        heading="删除这条记忆？"
        body="删除会永久移除当前助理的这条记忆。历史共享记忆请先迁移到当前助理后再编辑或删除。"
        cancel="取消"
        confirm={deleting() ? "删除中…" : "删除"}
        confirmVariant={3}
        status="danger"
        onConfirm={() => {
          const target = deleteTarget()
          if (target) void remove(target)
        }}
      />
      <AlertDialog
        open={() => migrationTarget() !== null}
        onOpenChange={(open) => { if (!open) migrationTarget.set(null) }}
        heading="迁移这条共享记忆？"
        body="迁移后，这条内容将从共享区转归当前助理；其他助理将不再看到它。"
        cancel="取消"
        confirm={migrating() ? "迁移中…" : "迁移到当前助理"}
        confirmVariant={0}
        onConfirm={() => {
          const target = migrationTarget()
          if (target) void migrate(target)
        }}
      />
    </View>
  )
}

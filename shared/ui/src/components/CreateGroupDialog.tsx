// 建群弹窗：名称 + 已配置助理。群组的真源在 CLI，提交由 App 的
// `createGroup` 完成；这里只维护表单与在途/失败状态。

import { effect, signal, Text, View, windowSize } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { Icons } from "../../../components/src/Icons"
import type { CreateGroupInput } from "../groups"
import { uid } from "../lib"

export default function CreateGroupDialog(props: {
  open: () => boolean
  onClose: () => void
  assistants: () => { id: string; name: string }[]
  onCreate: (input: CreateGroupInput) => Promise<void>
}) {
  const title = signal("")
  const members = signal<string[]>([])
  const busy = signal(false)
  const error = signal("")
  let requestKey = uid()
  let wasOpen = false

  effect(() => {
    if (props.open() && !wasOpen) {
      wasOpen = true
      title.set("")
      members.set([])
      error.set("")
      busy.set(false)
      requestKey = uid()
    } else if (!props.open()) {
      wasOpen = false
    }
  })

  const toggle = (id: string) => {
    const old = members()
    members.set(old.includes(id) ? old.filter((item) => item !== id) : [...old, id])
  }
  const close = () => {
    if (!busy()) props.onClose()
  }
  const submit = async () => {
    const name = title().trim()
    if (!name || busy()) return
    busy.set(true)
    error.set("")
    try {
      await props.onCreate({ title: name, memberIds: members(), idempotencyKey: requestKey })
      props.onClose()
    } catch (e) {
      error.set(e instanceof Error ? e.message : "创建群组失败")
    } finally {
      busy.set(false)
    }
  }

  return (
    <Modal open={props.open} onClose={close} width={440} padding={0}>
      <View style={{ padding: 18, gap: 12 }}>
        <Text style={{ fontSize: 16, fontWeight: "600", color: "#111" }}>创建助理群组</Text>
        <KitInput value={() => title()} onChange={(v: string) => title.set(v)} placeholder="群组名称" />
        <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.5)" }}>群主由当前人类用户担任。选择要加入的助理；创建后仍可按权限规则管理成员。</Text>
        <ScrollShadow
          maxHeight={Math.min(240, Math.max(120, windowSize().height - 260))}
          edge="#FFFFFF"
          scrollbar={false}
          contentStyle={{ gap: 4 }}
        >
          <Each of={props.assistants()} key={(agent) => agent.id}>
            {(agent) => (
              <View
                onPress={() => toggle(agent().id)}
                role="checkbox"
                accessibilityLabel={`${members().includes(agent().id) ? "已选择" : "选择"} ${agent().name}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 8, backgroundColor: members().includes(agent().id) ? "#EEF3FF" : "transparent" }}
              >
                <Icons name={members().includes(agent().id) ? "check" : "circle"} size={14} color={members().includes(agent().id) ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                <Text style={{ fontSize: 12.5, color: "#222" }}>{agent().name}</Text>
              </View>
            )}
          </Each>
          <If when={!props.assistants().length}>
            <Text style={{ padding: 8, fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>还没有已配置的助理。先在左侧招募助理，再创建群组。</Text>
          </If>
        </ScrollShadow>
        <If when={error() !== ""}>
          <Text style={{ fontSize: 11.5, color: "#B03030" }}>{error()}</Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <StyledButton label="取消" variant={4} size="sm" disabled={() => busy()} onPress={close} />
          <StyledButton label={() => (busy() ? "创建中…" : "创建群组")} variant={0} size="sm" disabled={() => busy() || !title().trim()} onPress={submit} />
        </View>
      </View>
    </Modal>
  )
}
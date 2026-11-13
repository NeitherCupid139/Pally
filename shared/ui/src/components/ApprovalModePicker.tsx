// ApprovalModePicker —— 灵动岛展开态的「操作确认」模式（全局，CLI 持久化）。
//
// 两档：
// - ask：写文件 / 联网 / 执行命令等 R2 与 R3 逐次询问；只读与本地记忆（R1）
//   自动放行并留审计。
// - allow_all：R2 也自动执行；密钥 / 设备 / 审批本身（R3）仍强制确认。
//
// 模块只转发意图（宿主桥 → `POST /v1/policy/mode`）；模式合法性、落盘与策略
// 求值都在 CLI。读不到 / 切换失败如实显示，不假装成功（C-26 同一纪律）。

import { Text, View, effect, signal } from "nsh"
import { Select, selectFlat } from "../../../components/src/kit/kit-forms"
import { settingsCall, type ApprovalMode } from "../bridge"

interface Status {
  mode?: unknown
}

export default function ApprovalModePicker(props: {
  /** 岛展开才拉取（展开层常挂，靠这扇门省请求）。 */
  active?: () => boolean
}) {
  const mode = signal<ApprovalMode>("ask")
  const ready = signal(false)
  const busy = signal(false)
  const error = signal("")
  let requested = false

  effect(() => {
    if (props.active && !props.active()) return
    if (requested) return
    requested = true
    void settingsCall("policy.status").then((r) => {
      if (!r.ok) {
        requested = false
        error.set(r.error || "读取审批模式失败")
        return
      }
      const m = (r.data as Status | undefined)?.mode
      mode.set(m === "allow_all" ? "allow_all" : "ask")
      ready.set(true)
      error.set("")
    })
  })

  const choose = (id: string) => {
    const next: ApprovalMode = id === "allow_all" ? "allow_all" : "ask"
    if (next === mode() || busy() || !ready()) return
    busy.set(true)
    error.set("")
    void settingsCall("policy.mode", { mode: next }).then((r) => {
      busy.set(false)
      if (!r.ok) {
        error.set(r.error || "切换审批模式失败")
        return
      }
      const m = (r.data as Status | undefined)?.mode
      mode.set(m === "allow_all" ? "allow_all" : next)
      ready.set(true)
    })
  }

  const hint = () => {
    if (error() !== "") return error()
    if (!ready()) return "读取中…"
    if (busy()) return "切换中…"
    return mode() === "allow_all"
      ? "R2 自动执行；密钥 / 设备 / 审批仍确认。"
      : "R2 逐次询问；只读与本地记忆自动放行。"
  }

  return (
    <View style={{ gap: 4 }}>
      <Select
        stretch
        panelWidth={300}
        sections={selectFlat([
          { id: "ask", label: "操作前询问" },
          { id: "allow_all", label: "全部允许" },
        ])}
        selected={() => new Set([mode()])}
        onToggle={choose}
      />
      <Text
        style={{
          fontSize: 10.5,
          lineHeight: 14,
          fontWeight: "500",
          color: error() !== "" ? "#B42318" : "rgba(0,0,0,0.45)",
        }}
      >
        {hint()}
      </Text>
    </View>
  )
}

// ModelPicker —— 当前助理的模型选择（灵动岛展开态顶部）。
//
// 数据 = CLI `GET /v1/model/profiles`（宿主桥按需拉取）：全局默认 + 已导入的
// 模型 Profile，均不含密钥。导入模型仍走引导流程或 CLI `pally model scan|use`，
// 这里只做指派；指派对之后的对话生效，进行中的任务不受影响（判定在 CLI）。

import { Text, View, effect } from "nsh"
import { Select, selectFlat } from "../../../components/src/kit/kit-forms"
import { modelProfiles, requestModelProfiles } from "../bridge"
import type { Bot } from "../data"

const DEFAULT_ID = "__default__"

export default function ModelPicker(props: {
  bot: () => Bot
  onSetModel: (model: string | null) => void
  /** 岛展开才拉取（展开层常挂，靠这扇门省请求）。 */
  active?: () => boolean
}) {
  effect(() => {
    if (props.active && !props.active()) return
    requestModelProfiles()
  })
  const current = () => props.bot().model ?? null
  const profiles = () => modelProfiles()?.profiles ?? []
  const defaultSel = () => modelProfiles()?.default ?? null
  const defaultLabel = () => {
    const d = defaultSel()
    return d ? d.id : ""
  }
  const labelOf = (p: { label: string | null; provider: string; model: string }) =>
    p.label && p.label.length > 0 ? p.label : p.model
  // Select 单选按已选中项也会回调（toggle-off 语义）：保持原选择，不动作。
  const onToggle = (id: string) => {
    if (id === (current() ?? DEFAULT_ID)) return
    props.onSetModel(id === DEFAULT_ID ? null : id)
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>模型</Text>
      {/* 跟随全局默认也作为一个选项（带默认档名）；未指派时它就是选中项。 */}
      <Select
        stretch
        panelWidth={300}
        sections={selectFlat([
          {
            id: DEFAULT_ID,
            label:
              defaultLabel() !== "" ? `跟随全局默认 · ${defaultLabel()}` : "跟随全局默认",
          },
          ...profiles().map((p) => ({ id: p.id, label: labelOf(p) })),
        ])}
        selected={() => new Set([current() ?? DEFAULT_ID])}
        onToggle={onToggle}
      />
    </View>
  )
}

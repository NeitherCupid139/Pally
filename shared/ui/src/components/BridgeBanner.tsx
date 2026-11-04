// BridgeBanner —— 桥掉线全局横幅。
//
// 数据来自 `src/bridge.tsx` 的 `bridgeStatus`（三态）：
// - `"online"` / `"none"`：不渲染（无宿主环境不打扰）。
// - `"offline"`：曾经在线、快照/心跳停了（CLI 退出或宿主轮询失败）——横幅提示，
//   Chat 发送虽仍入队（本地镜像），但任务建不出去，必须让用户知道为什么没反应。
//
// 纯展示：不判断 CLI 状态、不重试，只画 + 提供手动关闭。

import { Text, View } from "nsh"
import { bridgeStatus } from "../bridge"
import { Icons } from "../../../components/src/Icons"
import { StyledButton } from "../../../components/src/kit/kit"

export default function BridgeBanner(props: {
  visible: () => boolean
  /** 用户手动关掉本次掉线提醒（恢复在线后再断会重新弹）。 */
  onDismiss: () => void
}) {
  return (
    <If when={props.visible() && bridgeStatus() === "offline"}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 8,
          backgroundColor: "#FDF2E3",
          borderBottomWidth: 1,
          borderBottomColor: "rgba(180, 83, 9, 0.25)",
        }}
      >
        <Icons name="triangle-alert" size={14} color="#B45309" />
        <Text style={{ flex: 1, fontSize: 12.5, color: "#92400E" }}>
          未连接本机 pally——消息会排队，但任务无法执行。确认 `pally serve` 在跑。
        </Text>
        <StyledButton label="知道了" variant={4} size="sm" onPress={props.onDismiss} />
      </View>
    </If>
  )
}

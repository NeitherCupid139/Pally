// BridgeBanner —— 桥状态的全局横幅。
//
// 数据来自 `src/bridge.tsx` 的 `bridgeStatus`（三态）：
// - `"online"`：不渲染。
// - `"none"`：还没有宿主 / 心跳，如实说「正在连接」，不可关闭。
// - `"offline"`：曾经在线、快照/心跳停了（CLI 退出或宿主轮询失败）——提示原因，
//   Chat 发送仍入队（本地镜像），但任务建不出去，必须让用户知道为什么没反应。
//
// 纯展示：不判断 CLI 状态、不重试，只画 + 提供手动关闭。

import { Text, View } from "nsgo"
import { bridgeStatus } from "../bridge"
import { Icons } from "../../../components/src/Icons"
import { StyledButton } from "../../../components/src/kit/kit"
import { toastEnterMotion } from "../../../components/src/kit/motion"
import { Spinner } from "./Spinner"
import { t } from "../i18n"

/** 横幅本体单独成件：只在状态出现时挂载，按 transitions.dev 22-toast 从顶部落入。 */
function BannerBody(props: { connecting: () => boolean; onDismiss: () => void }) {
  const enter = toastEnterMotion(true)
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderBottomWidth: 1,
        },
        {
          backgroundColor: props.connecting() ? "#EFF6FF" : "#FDF2E3",
          borderBottomColor: props.connecting() ? "rgba(47,107,234,0.22)" : "rgba(180,83,9,0.25)",
        },
        enter.style,
      ]}
    >
      <If when={props.connecting()} else={<Icons name="triangle-alert" size={14} color="#B45309" />}>
        <Spinner size={14} color="#2F6BEA" />
      </If>
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          fontSize: 12.5,
          lineHeight: 17,
          color: props.connecting() ? "#1D4FA3" : "#92400E",
        }}
      >
        {props.connecting()
          ? t("bridge.connecting")
          : t("bridge.offline")}
      </Text>
      <If when={!props.connecting()}>
        <StyledButton label={t("common.gotIt")} variant={4} size="sm" onPress={props.onDismiss} />
      </If>
    </View>
  )
}

export default function BridgeBanner(props: {
  visible: () => boolean
  /** 用户手动关掉本次掉线提醒（恢复在线后再断会重新弹）。 */
  onDismiss: () => void
}) {
  return (
    <If when={props.visible() && bridgeStatus() === "offline"}>
      <BannerBody connecting={() => false} onDismiss={props.onDismiss} />
    </If>
  )
}

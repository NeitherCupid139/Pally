// MailProviderDialog —— 邮箱服务商选择弹窗。
// 用户点击「邮件」连接器时打开，供选择连接 Apple 邮件、Gmail、Outlook 或其他 IMAP/Exchange 服务。

import { Modal } from "../../../../apps/gallery/src/kit-overlays"
import { CloseButton } from "../../../../apps/gallery/src/kit-buttons"
import { Text, View, windowSize, type JSX } from "nsh"
import { AppTile } from "./Avatar"
import { Icons } from "../../../components/src/Icons"
import type { AppId } from "../data"

export type MailProviderId = "apple" | "gmail" | "outlook" | "other"

export interface MailProviderOption {
  id: MailProviderId
  name: string
  sub: string
  app?: AppId
  tag?: string
}

export const MAIL_PROVIDERS: MailProviderOption[] = [
  {
    id: "apple",
    name: "Apple 邮件",
    sub: "免输密码 · 系统原生桥接与本地 iCloud 账户",
    app: "mail",
    tag: "原生直连",
  },
  {
    id: "gmail",
    name: "Google Gmail",
    sub: "个人 Gmail 与 Google Workspace 企业邮箱",
    app: "gmail",
  },
  {
    id: "outlook",
    name: "Microsoft Outlook",
    sub: "Office 365 与 Outlook.com 邮箱与日程",
    app: "outlook",
  },
  {
    id: "other",
    name: "其他邮箱服务",
    sub: "支持 IMAP / SMTP、Exchange、QQ 邮箱、网易 163 等",
  },
]

export function providerLabel(id?: MailProviderId): string {
  if (id === "gmail") return "Gmail"
  if (id === "outlook") return "Outlook"
  if (id === "other") return "自定义邮箱"
  return "Apple 邮件"
}

export function MailProviderDialog(props: {
  open: () => boolean
  onClose: () => void
  currentProvider?: () => MailProviderId
  onSelect: (provider: MailProviderId) => void
}) {
  return (
    <Modal open={props.open} onClose={props.onClose} width={440} padding={0}>
      <View
        style={{
          borderRadius: 24,
          backgroundColor: "#fff",
          overflow: "hidden",
          flexDirection: "column",
          width: 440,
          maxWidth: windowSize().width - 32,
        }}
      >
        {/* 顶部标题栏 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 20,
            paddingTop: 20,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: "rgba(0,0,0,0.06)",
          }}
        >
          <View style={{ minWidth: 0, flex: 1, paddingRight: 12 }}>
            <Text style={{ fontSize: 18, fontWeight: "600", letterSpacing: -0.2 }}>
              选择邮箱服务
            </Text>
            <Text style={{ marginTop: 2, fontSize: 13, color: "rgba(0,0,0,0.45)", lineHeight: 16 }}>
              Pally 支持连接多个邮箱，请选择要绑定的邮箱账号
            </Text>
          </View>
          <CloseButton label="关闭" onPress={props.onClose} />
        </View>

        {/* 邮箱服务商列表 */}
        <View style={{ padding: 14, gap: 8 }}>
          {MAIL_PROVIDERS.map((item) => {
            const isSelected = () => props.currentProvider?.() === item.id
            return (
              <View
                onPress={() => {
                  props.onSelect(item.id)
                  props.onClose()
                }}
                role="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 14,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: isSelected() ? "rgba(0,0,0,0.04)" : "#fff",
                  borderWidth: 1,
                  borderColor: isSelected() ? "#141414" : "rgba(0,0,0,0.07)",
                  transitionProperty: "background-color, transform",
                  transitionDuration: 120,
                  transitionTimingFunction: "ease-out",
                }}
                hoverStyle={{ backgroundColor: "rgba(0,0,0,0.03)" }}
                activeStyle={{ transform: [{ scale: 0.985 }] }}
              >
                {item.app ? (
                  <AppTile app={item.app} size={36} />
                ) : (
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      backgroundColor: "#F2F2F7",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icons name="mail" size={20} color="#1C1C1E" />
                  </View>
                )}
                <View style={{ minWidth: 0, flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ fontSize: 15, fontWeight: "500", color: "#141414" }}>
                      {item.name}
                    </Text>
                    {item.tag && (
                      <View
                        style={{
                          backgroundColor: "rgba(0,0,0,0.06)",
                          borderRadius: 6,
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
                          {item.tag}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{ marginTop: 2, fontSize: 12.5, color: "rgba(0,0,0,0.45)" }}
                  >
                    {item.sub}
                  </Text>
                </View>
                <If
                  when={isSelected()}
                  else={
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 8,
                        backgroundColor: "rgba(0,0,0,0.05)",
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "500", color: "#141414" }}>连接</Text>
                    </View>
                  }
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      backgroundColor: "#141414",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icons name="check" size={14} strokeWidth={2.5} color="#fff" />
                  </View>
                </If>
              </View>
            )
          })}
        </View>

        {/* 底部保障提示 */}
        <View
          style={{
            paddingHorizontal: 20,
            paddingVertical: 12,
            backgroundColor: "#FAFAF9",
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.06)",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icons name="shield" size={15} color="#22A355" />
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", flex: 1 }}>
            密码与 Token 本机安全存储，随时可在设置中解绑或更换服务商。
          </Text>
        </View>
      </View>
    </Modal>
  )
}

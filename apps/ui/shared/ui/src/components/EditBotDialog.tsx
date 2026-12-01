// EditBotDialog —— 点击顶部灵动岛打开的助理编辑弹窗（肖像 / 名字 / 职责 / 权限 / 项目文件夹）。
// 遮罩 / 居中 / ESC 由画廊 Modal 承载，与 NewBotDialog 保持同一套 Kit 控件与滚动视口口径。

import { Scroll, Text, View, effect, signal, windowSize } from "nsgo"
import { CloseButton } from "../../../components/src/kit/kit-buttons"
import { StyledButton, T } from "../../../components/src/kit/kit"
import { FieldLabel, Input as KitInput } from "../../../components/src/kit/kit-forms"
import { SoftIcon } from "../../../components/src/kit/kit-soft-icons"
import type { Bot, FaceId, Look } from "../data"
import { DEFAULT_LOOK, normalizeLook } from "../data"
import FacePicker from "./FacePicker"
import WorkspacePicker from "./WorkspacePicker"
import { t } from "../i18n"

export default function EditBotDialog(props: {
  bot: () => Bot
  botState: () => string
  open: () => boolean
  safeMode: () => boolean
  safeModePending: () => boolean
  onToggleSafeMode: () => void
  onClose: () => void
  onSave: (patch: { name: string; desc: string; look: Look }) => void
}) {
  const initial = normalizeLook(props.bot())
  const name = signal(props.bot().name)
  const desc = signal(props.bot().desc ?? "")
  const face = signal<FaceId>(initial.face)
  const contentH = signal(0)

  // 每次打开或切换助理时同步当前助理信息，避免残留上次未保存的草稿。
  let wasOpen = false
  let syncedBotId = ""
  effect(() => {
    const isOpen = props.open()
    const current = props.bot()
    if (isOpen && (!wasOpen || syncedBotId !== current.id)) {
      wasOpen = true
      syncedBotId = current.id
      const look = normalizeLook(current)
      name.set(current.name)
      desc.set(current.desc ?? "")
      face.set(look.face)
    } else if (!isOpen) {
      wasOpen = false
    }
  })

  const viewportH = () => {
    const cap = Math.min(640, Math.max(260, windowSize().height - 80))
    return contentH() > 0 ? Math.min(contentH(), cap) : cap
  }

  const ok = () => name().trim().length > 0
  const submit = () => {
    if (!ok()) return
    const currentLook = normalizeLook(props.bot())
    props.onSave({
      name: name().trim(),
      desc: desc().trim(),
      look: {
        face: face(),
        expression: currentLook.expression ?? DEFAULT_LOOK.expression,
      },
    })
  }

  return (
    <Scroll
      bounces={false}
      scrollable={contentH() > viewportH()}
      style={{ width: "100%", height: viewportH() }}
    >
      <View
        onLayout={({ bounds }) => contentH.set(Math.ceil(bounds.size.height))}
        style={{
          paddingTop: 20,
          paddingHorizontal: 24,
          paddingBottom: 20,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontSize: 21, fontWeight: "600", letterSpacing: -0.4 }}>
              {t("editBot.title")}
            </Text>
            <Text style={{ marginTop: 2, fontSize: 13.5, color: "rgba(0,0,0,0.5)" }}>
              {t("editBot.subtitle")}
            </Text>
          </View>
          <View style={{ marginRight: -6 }}>
            <CloseButton label={t("common.close")} onPress={props.onClose} />
          </View>
        </View>

        {/* 蜂窝气泡头像选择 */}
        <View style={{ marginTop: 18 }}>
          <FacePicker face={() => face()} onChange={(next) => face.set(next)} size={56} />
        </View>

        <View style={{ marginTop: 18, gap: 6 }}>
          <FieldLabel>{t("newBot.nameLabel")}</FieldLabel>
          <KitInput
            value={() => name()}
            onChange={(next) => name.set(next)}
            placeholder={t("newBot.namePlaceholder")}
          />
        </View>

        <View style={{ marginTop: 14, gap: 6 }}>
          <FieldLabel>{t("newBot.descLabel")}</FieldLabel>
          <KitInput
            multiline
            value={() => desc()}
            onChange={(next) => desc.set(next)}
            placeholder={t("newBot.descPlaceholder")}
          />
        </View>

        {/* 权限与安全模式 */}
        <View style={{ marginTop: 16, gap: 6 }}>
          <FieldLabel>{t("editBot.permissionsLabel")}</FieldLabel>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: T.border,
              backgroundColor: T.surfaceSecondary,
            }}
          >
            <SoftIcon
              name="lock"
              size={28}
              style={{ opacity: props.safeMode() ? 1 : 0.42 }}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: T.foreground }}>
                {t("editBot.safeModeTitle")}
              </Text>
              <Text style={{ fontSize: 12, color: T.muted, numberOfLines: 2 }}>
                {props.safeMode()
                  ? t("editBot.safeModeOnDesc")
                  : t("editBot.safeModeOffDesc")}
              </Text>
            </View>
            <StyledButton
              label={() => (props.safeMode() ? t("editBot.safeModeOn") : t("editBot.safeModeOff"))}
              variant={props.safeMode() ? 0 : 2}
              size="sm"
              disabled={props.safeModePending}
              onPress={props.onToggleSafeMode}
            />
          </View>
        </View>

        {/* 项目文件夹 */}
        <View style={{ marginTop: 16, gap: 6 }}>
          <FieldLabel>{t("editBot.workspaceLabel")}</FieldLabel>
          <WorkspacePicker botId={() => props.bot().id} active={props.open} />
        </View>

        <View
          style={{
            marginTop: 22,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 10,
          }}
        >
          <StyledButton label={t("common.cancel")} variant={4} size="lg" onPress={props.onClose} />
          <StyledButton
            label={t("editBot.save")}
            variant={0}
            size="lg"
            disabled={() => !ok()}
            onPress={submit}
          />
        </View>
      </View>
    </Scroll>
  )
}

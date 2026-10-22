// ComputerModal —— 与 apps/design/src/components/ComputerModal.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - `fixed inset-0` → App 根容器内的绝对定位层；移动端全屏、桌面居中卡片。
// - 鼠标自绘光标（onPointerMove + cursor:none）：NSH 无指针移动 API，省略；
//   控制态里看到的是系统光标。
// - `anim-fade` / `anim-sheet` / `anim-pop-up`：自定义 keyframe 未复刻（同 C-1）。
// - Escape 关闭走 `nsh/keymap`（设计稿是 window keydown）。
// - 安全区 env() 用固定 padding 近似，真实安全区归宿主壳。

import { Text, View, signal, cleanup, effect } from "nsh"
import { keymap } from "nsh/keymap"
import type { Bot } from "../data"
import { useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import ComputerScreen, { type Screen } from "./ComputerScreen"
import { Icon } from "./Icon"
import { Pill } from "./ui"

export default function ComputerModal({
  bot,
  mode,
  initialScreen,
  canTakeOver,
  onClose,
  onTakeOver,
  onHandBack,
}: {
  bot: Bot
  mode: "control" | "watch"
  initialScreen: Screen
  canTakeOver: boolean
  onClose: () => void
  onTakeOver: () => void
  onHandBack: () => void
}) {
  const screen = signal<Screen>(initialScreen)
  const desktop = useIsDesktop()
  const timer = { current: 0 }
  const control = mode === "control"
  const signedIn = () => control && screen() === "accounts"

  // 设计稿的 `useEffect(() => setScreen(initialScreen), [initialScreen, mode])`。
  effect(() => {
    screen.set(initialScreen)
  })
  effect(() => {
    cleanup(() => clearTimeout(timer.current))
  })
  keymap.bind("escape", onClose)

  const submit = () => {
    screen.set("loading")
    timer.current = setTimeout(() => screen.set("accounts"), 1100)
  }

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 50,
        alignItems: "center",
        justifyContent: desktop ? "center" : "flex-end",
        padding: desktop ? 32 : 0,
      }}
    >
      {/* 遮罩（设计稿 `.anim-fade`） */}
      <View
        onPress={onClose}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.35)",
          backdropFilter: "blur(3px)",
        }}
      />

      <View
        style={{
          flex: desktop ? 0 : 1,
          width: "100%",
          maxWidth: desktop ? 1040 : undefined,
          height: desktop ? "auto" : undefined,
          flexDirection: "column",
          overflow: "hidden",
          backgroundColor: "#fff",
          borderRadius: desktop ? 26 : 0,
          boxShadow: desktop ? "0 40px 120px -20px rgba(0,0,0,.45)" : undefined,
        }}
      >
        {/* 头部 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: desktop ? 20 : 16,
            paddingBottom: 12,
            paddingTop: desktop ? 12 : 14,
          }}
        >
          <Avatar look={bot} members={bot.members} size={28} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 15.5, fontWeight: "600", letterSpacing: -0.2 }}>
              {bot.name}'s computer
            </Text>
          </View>
          {control ? (
            signedIn() ? (
              <Pill tone="green">Signed in</Pill>
            ) : (
              <Pill tone="amber" pulse>
                You're in control
              </Pill>
            )
          ) : screen() === "accounts" ? (
            <Pill tone="blue" pulse>
              {bot.name.split(" ")[0]} is working
            </Pill>
          ) : screen() === "login" ? (
            <Pill tone="amber">Waiting for you</Pill>
          ) : (
            <Pill tone="gray">Idle</Pill>
          )}
          <View
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={{
              width: 36,
              height: 36,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 999,
            }}
          >
            <Icon name="x" size={19} color="rgba(0,0,0,0.5)" />
          </View>
        </View>

        {/* 屏幕区 */}
        <View
          style={{
            flex: desktop ? 0 : 1,
            minHeight: desktop ? 0 : 360,
            aspectRatio: desktop ? 16 / 10 : undefined,
            marginHorizontal: desktop ? 20 : 0,
            position: "relative",
            overflow: "hidden",
            backgroundColor: "#000",
            borderRadius: desktop ? 18 : 0,
          }}
        >
          <ComputerScreen
            screen={screen()}
            interactive={control && !signedIn()}
            onSubmit={submit}
            bot={bot}
          />
          {signedIn() && (
            <View
              style={{
                position: "absolute",
                left: 12,
                right: 12,
                bottom: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                borderRadius: 18,
                backgroundColor: "rgba(255,255,255,0.9)",
                padding: 10,
                paddingLeft: 14,
                backdropFilter: "blur(10px)",
                boxShadow: "0 8px 20px -6px rgba(0,0,0,.25), 0 0 0 1px rgba(0,0,0,.05)",
              }}
            >
              <View
                style={{
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  backgroundColor: "#22A355",
                }}
              >
                <Icon name="check" size={15} strokeWidth={2.8} color="#fff" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 14, fontWeight: "500" }}>You're signed in</Text>
                <Text numberOfLines={1} style={{ fontSize: 14, color: "rgba(0,0,0,0.5)" }}>
                  Hand the computer back to keep going.
                </Text>
              </View>
              <View
                onPress={onHandBack}
                accessibilityRole="button"
                style={{
                  height: 36,
                  flexShrink: 0,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  paddingHorizontal: 16,
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: "500", color: "#fff" }}>
                  Hand back
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* 底栏 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: desktop ? "row" : "column",
            alignItems: desktop ? "center" : "stretch",
            gap: 12,
            paddingHorizontal: desktop ? 20 : 16,
            paddingBottom: desktop ? 16 : 14,
            paddingTop: 14,
          }}
        >
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="lock" size={15} color="rgba(0,0,0,0.5)" />
            <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: "rgba(0,0,0,0.5)" }}>
              {control
                ? `${bot.name} can't see what you type. Your session stays on its computer.`
                : `You're watching live. ${bot.name} pauses whenever you take over.`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {control ? (
              !signedIn() && (
                <View
                  onPress={onHandBack}
                  accessibilityRole="button"
                  style={{
                    height: 40,
                    flexGrow: 1,
                    flexShrink: 0,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    backgroundColor: "#fff",
                    paddingHorizontal: 18,
                    boxShadow: "inset 0 0 0 1px rgba(0,0,0,.1)",
                  }}
                >
                  <Text style={{ fontSize: 15, fontWeight: "500" }}>I'm done</Text>
                </View>
              )
            ) : canTakeOver ? (
              <View
                onPress={onTakeOver}
                accessibilityRole="button"
                style={{
                  height: 40,
                  flexGrow: 1,
                  flexShrink: 0,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 999,
                  backgroundColor: "#141414",
                  paddingHorizontal: 18,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "500", color: "#fff" }}>
                  Take over
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  )
}

// 尚未移植的界面的占位组件（P1 范围，见 COMPAT.md）。
//
// 这些界面在应用设计稿里分别对应：
//   onboarding → components/Onboarding.tsx（686 行）
//   sidebar    → components/Sidebar.tsx（513 行）
//   home       → components/Home.tsx（1176 行）
//   settings   → components/Settings.tsx（768 行）
//   computer   → ComputerModal.tsx + ComputerScreen.tsx（542 行）
//   dialog     → NewBotDialog.tsx（174 行）
//
// 每个占位都明确标注它替换的是谁，避免「看起来能用其实缺页」。

import { Scroll, Text, View } from "nsh"
import type { Bot } from "../data"
import { cn } from "../lib"
import { Icon } from "./Icon"
import { GlassButton } from "./ui"

export default function Placeholder({
  kind,
  bots,
  onSelect,
  onReplayOnboarding,
}: {
  kind: "onboarding" | "sidebar" | "home" | "settings" | "computer" | "dialog"
  bots?: Bot[]
  onSelect?: (id: string) => void
  onReplayOnboarding?: () => void
}) {
  if (kind === "sidebar" && bots) {
    return (
      <View
        style={{
          width: 300,
          flexShrink: 0,
          borderRightWidth: 1,
          borderRightColor: "rgba(0,0,0,0.06)",
          backgroundColor: "#FAFAF9",
        }}
      >
        <View style={{ padding: 12 }}>
          <Text style={{ fontSize: 20, fontWeight: "600" }}>Pally</Text>
          <Text style={{ marginTop: 4, fontSize: 13, color: "rgba(0,0,0,0.45)" }}>
            Sidebar 待移植（Sidebar.tsx）
          </Text>
        </View>
        <Scroll style={{ flex: 1 }} contentContainerStyle={{ padding: 8, gap: 4 }}>
          <Each of={bots} key={(b) => b.id}>
            {(b) => (
              <View
                onPress={() => onSelect?.(b().id)}
                accessibilityRole="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderRadius: 12,
                  padding: 10,
                }}
              >
                <Icon name="chat" size={18} color="rgba(0,0,0,0.5)" />
                <Text numberOfLines={1} style={{ fontSize: 14.5 }}>
                  {b().name}
                </Text>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    )
  }

  const title =
    kind === "onboarding"
      ? "Onboarding 待移植"
      : kind === "settings"
        ? "Settings 待移植"
        : kind === "computer"
          ? "Computer 待移植"
          : "Dialog 待移植"

  const file =
    kind === "onboarding"
      ? "components/Onboarding.tsx"
      : kind === "settings"
        ? "components/Settings.tsx"
        : kind === "computer"
          ? "components/ComputerModal.tsx · components/ComputerScreen.tsx"
          : "components/NewBotDialog.tsx"

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#fff",
        padding: 24,
        gap: 8,
      }}
    >
      <Icon name="sparkle" size={22} color="rgba(0,0,0,0.35)" />
      <Text style={{ fontSize: 16, fontWeight: "600" }}>{title}</Text>
      <Text style={{ fontSize: 13.5, color: "rgba(0,0,0,0.45)", textAlign: "center" }}>
        {file} 已在设计稿中定稿，尚未 1:1 移植到 NSH。
      </Text>
      {kind === "settings" && onReplayOnboarding && (
        <GlassButton label="Replay onboarding" text="Replay onboarding" onClick={onReplayOnboarding}>
          <Icon name="settings" size={17} color="#141414" />
        </GlassButton>
      )}
    </View>
  )
}

export { cn }
// Sidebar —— 与 apps/design/src/components/Sidebar.tsx 一一对应。
//
// 差异（记入 COMPAT.md）：
// - 右键 / 长按菜单：NSH 有 `onLongPress`（触屏与桌面都可用），
//   右键（onContextMenu）没有对应 API；菜单改为**锚定在该行内部**（设计稿是 fixed 定位）。
// - `md:group-hover:opacity-100` 的 More 按钮：NSH 无 hover，改为常显（桌面端）。
// - 列表搜索框用 `<Input>`；默认在桌面端（`md:`）显示，移动端隐藏。

import { Input, Scroll, Text, View, signal } from "nsh"
import type { Bot, Message } from "../data"
import { MAX_PINS, USER } from "../data"
import { cn, useIsDesktop } from "../lib"
import Avatar from "./Avatar"
import { Icon } from "./Icon"
import { GlassButton } from "./ui"

/** 列表行的一行摘要（与设计稿 `preview()` 逐分支一致）。 */
export function preview(m?: Message): string {
  if (!m) return ""
  switch (m.kind) {
    case "user":
      return `You: ${m.text || m.attachment || ""}`
    case "bot":
    case "system":
      return m.text
    case "computer":
      return m.status === "control" ? "Waiting for you to sign in" : m.task
    case "progress":
      return m.title
    case "approval":
      return m.status === "pending" ? `Needs your OK: ${m.title}` : m.title
    case "permission":
      return m.status === "pending" ? "Asking for access to your apps" : "Apps connected"
    case "report":
      return m.title
    case "hotels":
      return m.status === "choosing"
        ? `Needs your pick: ${m.options.length} hotels in ${m.city}`
        : `Booked ${m.options.find((o) => o.id === m.picked)?.name ?? "your hotel"}`
    case "ride":
      return m.status === "choosing" ? "Needs your OK: airport pickup" : `Ride scheduled · ${m.when}`
    case "pr":
      return m.status === "open" ? `Needs your OK: merge PR #${m.number}` : `Merged #${m.number} ${m.title}`
    case "deploy":
      return m.live ? `${m.worker} is live on Cloudflare` : `Deploying ${m.worker}…`
  }
}

function BotMenu({
  bot,
  canPin,
  onClose,
  onPin,
  onUnread,
  onDelete,
}: {
  bot: Bot
  canPin: boolean
  onClose: () => void
  onPin: () => void
  onUnread: () => void
  onDelete: () => void
}) {
  const confirm = signal(false)
  const item = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  }
  return (
    <View
      style={{
        position: "absolute",
        right: 8,
        top: 46,
        zIndex: 50,
        width: 236,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "rgba(255,255,255,0.95)",
        padding: 6,
        boxShadow: "0 18px 50px -12px rgba(0,0,0,.3)",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          paddingTop: 6,
          paddingBottom: 8,
        }}
      >
        <Avatar look={bot} members={bot.members} size={20} />
        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
          {bot.name}
        </Text>
      </View>

      <View
        onPress={() => {
          if (!bot.pinned && !canPin) return
          onPin()
        }}
        accessibilityRole="button"
        style={{ ...item, opacity: !bot.pinned && !canPin ? 0.4 : 1 }}
      >
        <Icon name={bot.pinned ? "pinOff" : "pin"} size={18} color="rgba(0,0,0,0.55)" />
        <Text style={{ fontSize: 15 }}>
          {bot.pinned ? "Unpin" : canPin ? "Pin to top" : `Pins are full (${MAX_PINS})`}
        </Text>
      </View>

      <View onPress={onUnread} accessibilityRole="button" style={item}>
        <Icon name="dot" size={18} color="rgba(0,0,0,0.55)" />
        <Text style={{ fontSize: 15 }}>{bot.unread ? "Mark as read" : "Mark as unread"}</Text>
      </View>

      <View style={{ marginHorizontal: 12, marginVertical: 4, height: 1, backgroundColor: "rgba(0,0,0,0.06)" }} />

      <View
        onPress={() => (confirm() ? onDelete() : confirm.set(true))}
        accessibilityRole="button"
        style={{ ...item, backgroundColor: confirm() ? "rgba(229,55,43,0.1)" : undefined }}
      >
        <Icon name="trash" size={18} color="#E5372B" />
        <Text style={{ fontSize: 15, color: "#E5372B" }}>
          {confirm() ? "Tap again to delete" : "Delete bot"}
        </Text>
      </View>

      {/* 点击遮罩关闭（设计稿是 fixed 全屏层；这里用菜单外的一层） */}
      <View
        onPress={onClose}
        style={{ position: "absolute", left: -400, top: -400, right: -400, bottom: -400, zIndex: -1 }}
      />
    </View>
  )
}

/** 打字中的三点气泡（设计稿的 `anim-typing`）。 */
function Bubble({ bot, bubble }: { bot: Bot; bubble: string }) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 6,
        zIndex: 1,
        alignItems: "center",
      }}
    >
      <View
        style={{
          borderRadius: 12,
          backgroundColor: "#fff",
          paddingHorizontal: 8,
          paddingVertical: 5,
          boxShadow:
            "0 3px 10px -3px rgba(0,0,0,.2), 0 0 0 0.5px rgba(0,0,0,.08)",
        }}
      >
        {bubble === "typing" ? (
          <View style={{ height: 15, flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 4 }}>
            {[0, 1, 2].map((i) => (
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: "rgba(0,0,0,0.4)",
                  animationName: "bounce",
                  animationDuration: "1.1s",
                  animationIterationCount: "infinite",
                  animationDelay: `${i * 150}ms`,
                }}
              />
            ))}
          </View>
        ) : (
          <Text
            numberOfLines={2}
            style={{
              maxWidth: 120,
              fontSize: 11.5,
              lineHeight: 15,
              color:
                bot.status === "needs-you" && !bot.unread
                  ? "#B4520F"
                  : "rgba(0,0,0,0.7)",
            }}
          >
            {bubble}
          </Text>
        )}
      </View>
    </View>
  )
}

export default function Sidebar({
  bots,
  activeId,
  typing,
  visible,
  home,
  onHome,
  onSelect,
  onNew,
  onSettings,
  onTogglePin,
  onToggleUnread,
  onDelete,
}: {
  bots: Bot[]
  activeId: string
  typing: Record<string, boolean>
  visible: boolean
  home: boolean
  onHome: () => void
  onSelect: (id: string) => void
  onNew: () => void
  onSettings: () => void
  onTogglePin: (id: string) => void
  onToggleUnread: (id: string) => void
  onDelete: (id: string) => void
}) {
  const q = signal("")
  const menuId = signal<string | null>(null)
  const desktop = useIsDesktop()

  const searching = () => !!q().trim()
  const matches = (b: Bot) => {
    const s = q().trim().toLowerCase()
    return (
      b.name.toLowerCase().includes(s) ||
      preview(b.messages.at(-1)).toLowerCase().includes(s)
    )
  }
  const pins = () => (searching() ? [] : bots.filter((b) => b.pinned))
  const list = () =>
    searching() ? bots.filter(matches) : bots.filter((b) => !b.pinned)
  const needs = () => bots.filter((b) => b.status === "needs-you").length
  const working = () => bots.filter((b) => b.status === "working").length
  const pinCount = () => bots.filter((b) => b.pinned).length
  const menuBot = () => bots.find((b) => b.id === menuId()) ?? undefined

  const bubbleFor = (b: Bot): string | null => {
    if (typing[b.id]) return "typing"
    if (b.unread || b.status === "needs-you") return preview(b.messages.at(-1))
    return null
  }
  const anyBubble = () => pins().some((b) => bubbleFor(b))

  if (!visible) return null

  return (
    <View
      style={{
        flexShrink: 0,
        flexDirection: "column",
        backgroundColor: "#FAFAF9",
        width: desktop ? 300 : "100%",
        borderRightWidth: desktop ? 1 : 0,
        borderRightColor: "rgba(0,0,0,0.06)",
      }}
    >
      {/* 桌面标题栏（红黄绿 + Home/New） */}
      {desktop && (
        <View
          style={{
            height: 60,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: 20,
            paddingRight: 12,
          }}
        >
          <View style={{ flexDirection: "row", gap: 8 }}>
            {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
              <View
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  backgroundColor: c,
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ position: "relative" }}>
              <GlassButton label="Home" onClick={onHome} size={36} pressed={home}>
                <Icon name="home" size={18} strokeWidth={home ? 2.2 : 1.9} color="#141414" />
              </GlassButton>
              {needs() > 0 && (
                <View
                  style={{
                    position: "absolute",
                    right: -4,
                    top: -4,
                    height: 18,
                    minWidth: 18,
                    borderRadius: 999,
                    backgroundColor: "#D9640F",
                    paddingHorizontal: 4,
                    alignItems: "center",
                    justifyContent: "center",
                    borderWidth: 2,
                    borderColor: "#FAFAF9",
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: "#fff" }}>
                    {needs()}
                  </Text>
                </View>
              )}
            </View>
            <GlassButton label="New bot" onClick={onNew} size={36}>
              <Icon name="plus" size={19} strokeWidth={2} color="#141414" />
            </GlassButton>
          </View>
        </View>
      )}

      {/* 移动端大标题 */}
      {!desktop && (
        <View style={{ flexShrink: 0, paddingHorizontal: 20, paddingTop: 18 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <View>
              <Text style={{ fontSize: 34, fontWeight: "600", lineHeight: 38, letterSpacing: -0.68 }}>
                Bots
              </Text>
              <Text style={{ marginTop: 2, fontSize: 14.5, color: "rgba(0,0,0,0.45)" }}>
                {needs() ? `${needs()} need${needs() === 1 ? "s" : ""} you` : "All caught up"}
                {working() ? ` · ${working()} working` : ""}
              </Text>
            </View>
            <View style={{ marginBottom: 4 }}>
              <GlassButton label="New bot" onClick={onNew} size={42}>
                <Icon name="plus" size={21} strokeWidth={2} color="#141414" />
              </GlassButton>
            </View>
          </View>
        </View>
      )}

      {/* 搜索 */}
      <View style={{ flexShrink: 0, paddingHorizontal: 16, paddingTop: desktop ? 0 : 12, paddingBottom: 8 }}>
        <View
          style={{
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            borderRadius: 14,
            backgroundColor: "rgba(0,0,0,0.045)",
            paddingHorizontal: 14,
          }}
        >
          <Icon name="search" size={18} color="rgba(0,0,0,0.4)" />
          <Input
            value={q()}
            onChangeText={q.set}
            placeholder="Search"
            placeholderTextColor="rgba(0,0,0,0.4)"
            style={{ flex: 1, minWidth: 0, fontSize: 15.5 }}
          />
          {!!q() && (
            <View onPress={() => q.set("")} accessibilityRole="button" accessibilityLabel="Clear search">
              <Icon name="x" size={16} color="rgba(0,0,0,0.4)" />
            </View>
          )}
        </View>
      </View>

      <Scroll
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 88, gap: 2 }}
      >
        {/* 置顶区：3 列网格 */}
        {pins().length > 0 && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
            <Each of={pins()} key={(b) => b.id}>
              {(b) => (
                <View
                  style={{
                    width: "33.33%",
                    alignItems: "center",
                    position: "relative",
                    paddingBottom: 10,
                    paddingTop: anyBubble() ? 36 : 12,
                  }}
                >
                  <View
                    onPress={() => onSelect(b().id)}
                    onLongPress={() => menuId.set(b().id)}
                    accessibilityRole="button"
                    style={{
                      alignItems: "center",
                      width: "100%",
                    }}
                  >
                    {bubbleFor(b()) && <Bubble bot={b()} bubble={bubbleFor(b()) as string} />}
                    <View style={{ position: "relative" }}>
                      <Avatar look={b()} members={b().members} size={desktop ? 54 : 68} />
                      {b().unread && (
                        <View
                          style={{
                            position: "absolute",
                            right: -2,
                            top: 0,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            backgroundColor: "#FF3B30",
                            borderWidth: 3,
                            borderColor: "#FAFAF9",
                          }}
                        />
                      )}
                      {b().status === "needs-you" && !b().unread && (
                        <View
                          style={{
                            position: "absolute",
                            right: -2,
                            top: 0,
                            width: 16,
                            height: 16,
                            borderRadius: 999,
                            backgroundColor: "#D9640F",
                            borderWidth: 3,
                            borderColor: "#FAFAF9",
                          }}
                        />
                      )}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: 8,
                        width: "100%",
                        textAlign: "center",
                        fontSize: desktop ? 12 : 12.5,
                        fontWeight: b().unread ? "600" : "400",
                        color: b().unread ? "#141414" : "rgba(0,0,0,0.65)",
                      }}
                    >
                      {b().name}
                    </Text>
                  </View>
                  {menuId() === b().id && (
                    <BotMenu
                      bot={b()}
                      canPin={pinCount() < MAX_PINS}
                      onClose={() => menuId.set(null)}
                      onPin={() => {
                        onTogglePin(b().id)
                        menuId.set(null)
                      }}
                      onUnread={() => {
                        onToggleUnread(b().id)
                        menuId.set(null)
                      }}
                      onDelete={() => {
                        onDelete(b().id)
                        menuId.set(null)
                      }}
                    />
                  )}
                </View>
              )}
            </Each>
          </View>
        )}

        {pins().length > 0 && list().length > 0 && (
          <View style={{ marginHorizontal: 12, marginBottom: 4, height: 1, backgroundColor: "rgba(0,0,0,0.05)" }} />
        )}

        {/* 普通列表 */}
        <Each of={list()} key={(b) => b.id}>
          {(b) => {
            const active = b().id === activeId
            const isTyping = !!typing[b().id]
            return (
              <View style={{ position: "relative" }}>
                <View
                  onPress={() => onSelect(b().id)}
                  onLongPress={() => menuId.set(b().id)}
                  accessibilityRole="button"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 11,
                    backgroundColor: active ? "rgba(0,0,0,0.055)" : "transparent",
                  }}
                >
                  <View style={{ position: "relative" }}>
                    <Avatar look={b()} members={b().members} size={46} />
                    {b().unread && (
                      <View
                        style={{
                          position: "absolute",
                          right: -2,
                          top: -2,
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          backgroundColor: "#FF3B30",
                          borderWidth: 2.5,
                          borderColor: "#FAFAF9",
                        }}
                      />
                    )}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 16,
                          letterSpacing: -0.16,
                          fontWeight: b().unread ? "600" : "500",
                        }}
                      >
                        {b().name}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        {b().status === "needs-you" && (
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 999,
                              backgroundColor: "#D9640F",
                            }}
                          />
                        )}
                        {b().status === "working" && (
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 999,
                              backgroundColor: "#2F6BEA",
                              animationName: "pulse",
                              animationDuration: "1s",
                              animationIterationCount: "infinite",
                            }}
                          />
                        )}
                        <Text style={{ fontSize: 13, color: "rgba(0,0,0,0.4)" }}>
                          {b().time}
                        </Text>
                      </View>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        marginTop: 2,
                        fontSize: 14.5,
                        color: isTyping
                          ? "#2F6BEA"
                          : b().unread
                            ? "rgba(0,0,0,0.7)"
                            : "rgba(0,0,0,0.45)",
                      }}
                    >
                      {isTyping ? "Working…" : preview(b().messages.at(-1))}
                    </Text>
                  </View>
                </View>

                {desktop && (
                  <View
                    onPress={() => menuId.set(b().id)}
                    accessibilityRole="button"
                    accessibilityLabel={`More options for ${b().name}`}
                    style={{
                      position: "absolute",
                      right: 10,
                      top: 10,
                      width: 28,
                      height: 28,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 999,
                      backgroundColor: "#fff",
                      boxShadow:
                        "0 1px 3px rgba(0,0,0,.12), 0 0 0 0.5px rgba(0,0,0,.08)",
                    }}
                  >
                    <Icon name="more" size={16} color="rgba(0,0,0,0.55)" />
                  </View>
                )}

                {menuId() === b().id && (
                  <BotMenu
                    bot={b()}
                    canPin={pinCount() < MAX_PINS}
                    onClose={() => menuId.set(null)}
                    onPin={() => {
                      onTogglePin(b().id)
                      menuId.set(null)
                    }}
                    onUnread={() => {
                      onToggleUnread(b().id)
                      menuId.set(null)
                    }}
                    onDelete={() => {
                      onDelete(b().id)
                      menuId.set(null)
                    }}
                  />
                )}
              </View>
            )
          }}
        </Each>

        {searching() && list().length === 0 && (
          <View style={{ paddingHorizontal: 16, paddingVertical: 40 }}>
            <Text style={{ fontSize: 14, color: "rgba(0,0,0,0.4)", textAlign: "center" }}>
              No bots match "{q()}"
            </Text>
          </View>
        )}

        {!searching() && (
          <Text
            style={{
              paddingTop: 16,
              paddingBottom: 8,
              fontSize: 12.5,
              color: "rgba(0,0,0,0.3)",
              textAlign: "center",
            }}
          >
            {desktop ? "Right-click" : "Press and hold"} a bot to pin it
          </Text>
        )}
      </Scroll>

      {/* 底部用户行（桌面） */}
      {desktop && (
        <View
          onPress={onSettings}
          accessibilityRole="button"
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.05)",
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.05)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 12.5, fontWeight: "500", color: "rgba(0,0,0,0.55)" }}>
              {USER.initials}
            </Text>
          </View>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: "500" }}>{USER.name}</Text>
          <Icon name="settings" size={17} color="rgba(0,0,0,0.4)" />
        </View>
      )}
    </View>
  )
}

export { cn }
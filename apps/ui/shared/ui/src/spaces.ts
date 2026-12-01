// spaces.ts —— 类 Arc 浏览器的侧边栏「空间」模型与持久化。
//
// 每个空间拥有独立名称、图标与点缀色；助理按 `bot.spaceId` 归属到对应空间
// （未标 `spaceId` 或指向已删空间的助理默认归入第一个空间）。
// 仅属 UI 视图组织偏好，持久化在本机 `Storage`，不涉业务逻辑。

import type { IconsName } from "../../components/src/Icons"
import type { Bot } from "./data"

export interface SidebarSpace {
  id: string
  name: string
  icon: IconsName
  color: string
}

export const SPACES_KEY = "pally.spaces.v1"
export const ACTIVE_SPACE_KEY = "pally.active_space.v1"

/** 空间可选图标（均取自已打包的 `icons-used.ts` 白名单）。 */
export const SPACE_ICONS: readonly IconsName[] = [
  "house",
  "monitor",
  "coffee",
  "sparkles",
  "code",
  "book-open",
  "heart",
  "rocket",
  "plane",
  "flame",
  "star",
  "folder",
  "graduation-cap",
  "dumbbell",
  "globe",
  "palette",
]

/** 空间点缀色板（用于空间徽标与底栏选中态）。 */
export const SPACE_COLORS: readonly string[] = [
  "#2F6BEA",
  "#141414",
  "#10B981",
  "#F59E0B",
  "#EC4899",
  "#8B5CF6",
  "#0EA5E9",
  "#EF4444",
]

const ICON_SET: ReadonlySet<string> = new Set(SPACE_ICONS)

export const DEFAULT_SPACES: SidebarSpace[] = [
  { id: "life", name: "生活", icon: "house", color: "#2F6BEA" },
  { id: "work", name: "工作", icon: "monitor", color: "#141414" },
]

/** 校验并还原持久化空间列表；坏数据或空数组回退默认「生活 / 工作」。 */
export function parseSpaces(raw: string | null): SidebarSpace[] {
  if (!raw) return DEFAULT_SPACES
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return DEFAULT_SPACES
    const seen = new Set<string>()
    const out: SidebarSpace[] = []
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue
      const candidate = item as Partial<SidebarSpace>
      const id = typeof candidate.id === "string" ? candidate.id.trim() : ""
      const name = typeof candidate.name === "string" ? candidate.name.trim() : ""
      if (!id || !name || seen.has(id)) continue
      seen.add(id)
      const icon: IconsName =
        typeof candidate.icon === "string" && ICON_SET.has(candidate.icon)
          ? (candidate.icon as IconsName)
          : "folder"
      const color =
        typeof candidate.color === "string" && candidate.color.trim()
          ? candidate.color.trim()
          : SPACE_COLORS[out.length % SPACE_COLORS.length]!
      out.push({ id, name, icon, color })
    }
    return out.length > 0 ? out : DEFAULT_SPACES
  } catch {
    return DEFAULT_SPACES
  }
}

/** 规范化当前空间 id：不在空间表里就落到第一个空间。 */
export function resolveSpaceId(spaces: readonly SidebarSpace[], id: string | null | undefined): string {
  if (id && spaces.some((s) => s.id === id)) return id
  return spaces[0]?.id ?? DEFAULT_SPACES[0]!.id
}

/** 计算助理所属的有效空间 id（缺省或指向已删空间时归入第一个空间）。 */
export function botSpaceId(bot: Pick<Bot, "spaceId">, spaces: readonly SidebarSpace[]): string {
  return resolveSpaceId(spaces, bot.spaceId)
}

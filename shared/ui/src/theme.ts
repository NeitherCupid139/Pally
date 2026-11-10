// theme.ts —— 主 app 的设计令牌（字体走 `nsh.json`，样式走内联 `style`）。
// 动效契约在 `shared/components/src/kit/motion.ts`（依赖方向见 COMPAT C-65）。
import type { ViewStyle } from "nsh"
import { MOTION_FEEDBACK } from "../../components/src/kit/motion"
import { T } from "../../components/src/kit/kit"

export {
  MOTION_FEEDBACK, MOTION_COLOR, MOTION_REVEAL, FOCUS_RING,
  PRESS_SCALE, REVEAL_HIDDEN, REVEAL_SHOWN,
} from "../../components/src/kit/motion"

/** 页面底色与正文墨色。 */
export const CANVAS_BG = "#ECEBE8"
export const INK = "#141414"
/** 安静不等于发灰：次级文字仍要读得清。 */
export const INK_BODY = "rgba(0,0,0,0.72)"
export const INK_MUTED = "rgba(0,0,0,0.58)"
export const INK_FAINT = "rgba(0,0,0,0.38)"

/** 玻璃件：一块不透明表面 + 一条真描边 + 一层柔影；没有渐变与光晕。
 *  反馈由 MOTION_FEEDBACK 给，调用方补 hoverStyle / activeStyle / focusStyle（C-2）。 */
export const glass: ViewStyle = {
  backgroundColor: "#FFFFFF",
  borderWidth: 1,
  borderColor: "rgba(0,0,0,0.08)",
  boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
  ...MOTION_FEEDBACK,
}


/** 状态点（Chat 的 STATUS 表）：空闲=绿、工作中=黄、离线=红。
 *  状态源：工作中来自任务信号（typing），离线来自桥快照/心跳停转（bridgeStatus）。
 *  色值取 kit 语义色（success/warning/danger），小圆点在浅底上仍可辨。 */
export const STATUS = {
  idle: { label: "空闲", color: T.success },
  working: { label: "工作中", color: T.warning },
  offline: { label: "离线", color: T.danger },
} as const

/* ---------- 侧栏背景主题 ---------- */

/** 侧栏背景档位：四张渐变 + 一张纯色。 */
export type SidebarBgId = "petal" | "haze" | "meadow" | "dusk" | "solid"

export interface SidebarBg {
  id: SidebarBgId
  /** 设置页里显示的名字。 */
  label: string
  /** 渐变（纯色档没有此字段）。 */
  gradient?: string
  /** 底色：渐变档是「渐变没画出来时的兜底色」，纯色档就是它本身。 */
  color: string
  /** 渐变顶端色：滚动区顶部渐隐层与置顶区圆点描边用。 */
  top: string
  /** 渐变底端色：滚动区底部渐隐层用。 */
  bottom: string
  /** 代表色（渐变中部）：列表区圆点描边等「需要一块实色」的地方用。 */
  base: string
}

/**
 * 侧栏背景五档。
 *
 * 渐变档是**浅色低饱和**的斜向渐变（160deg）：侧栏是常驻区域，颜色必须
 * 让上面的正文与状态点仍然可读，因此只做淡彩，不做浓彩。
 * `top` / `bottom` / `base` 三色是给「需要一块实色」的地方用的近似值：
 * `ScrollShadow` 的渐隐层只吃单色（C-40），圆点描边要「抠」掉侧栏底色。
 */
export const SIDEBAR_BGS: Record<SidebarBgId, SidebarBg> = {
  petal: {
    id: "petal",
    label: "花瓣",
    gradient: "linear-gradient(160deg, #F8CFE4 0%, #FADCD3 48%, #FDEBC2 100%)",
    color: "#FADCD3",
    top: "#F8CFE4",
    bottom: "#FDEBC2",
    base: "#FADCD3",
  },
  haze: {
    id: "haze",
    label: "薄雾",
    gradient: "linear-gradient(160deg, #DCE6F6 0%, #E4E8F1 52%, #EAEBED 100%)",
    color: "#E4E8F1",
    top: "#DCE6F6",
    bottom: "#EAEBED",
    base: "#E4E8F1",
  },
  meadow: {
    id: "meadow",
    label: "草地",
    gradient: "linear-gradient(160deg, #D8E9D2 0%, #E3ECD9 48%, #F1EFD3 100%)",
    color: "#E3ECD9",
    top: "#D8E9D2",
    bottom: "#F1EFD3",
    base: "#E3ECD9",
  },
  dusk: {
    id: "dusk",
    label: "黄昏",
    gradient: "linear-gradient(160deg, #E1D4F1 0%, #EDD9E6 48%, #FBD6AC 100%)",
    color: "#EDD9E6",
    top: "#E1D4F1",
    bottom: "#FBD6AC",
    base: "#EDD9E6",
  },
  solid: {
    id: "solid",
    label: "纯色",
    color: "#FAFAF9",
    top: "#FAFAF9",
    bottom: "#FAFAF9",
    base: "#FAFAF9",
  },
}

/** 侧栏背景档位的有序列表（设置页按这个顺序排）。 */
export const SIDEBAR_BG_ORDER: SidebarBgId[] = ["petal", "haze", "meadow", "dusk", "solid"]

/** 按 id 取档位；未知 id（存量偏好被手改等）落纯色档。 */
export function sidebarBg(id: string | undefined): SidebarBg {
  return SIDEBAR_BGS[(id as SidebarBgId) ?? "solid"] ?? SIDEBAR_BGS.solid
}

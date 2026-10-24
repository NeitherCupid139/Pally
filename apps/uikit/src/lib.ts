// 小工具：类名拼接、样式合并、尺寸判断。没有业务逻辑。

import { windowSize } from "nsh/device"
import type { TextStyle, ViewStyle } from "nsh"

/** 拼接类名（空值跳过），对应 HeroUI 的 `cn()`。 */
export const cn = (...c: (string | false | null | undefined)[]) =>
  c.filter(Boolean).join(" ")

/** 合并若干样式对象（后者覆盖前者），`false` / `null` 跳过。 */
export const sx = (
  ...s: (ViewStyle | TextStyle | false | null | undefined)[]
): ViewStyle => Object.assign({}, ...s.filter(Boolean) as ViewStyle[])

/** 视口断点（pt）。与本 kit 预览器里"移动端/网页端/桌面端"三档一致。 */
export const BREAKPOINTS = {
  /** 手机竖屏 */
  mobile: 0,
  /** 平板 / 手机横屏 */
  tablet: 640,
  /** HeroUI 的 `md:` */
  md: 768,
  /** HeroUI 的 `lg:` */
  lg: 1024,
  /** HeroUI 的 `xl:` */
  xl: 1280,
} as const

export type Viewport = "mobile" | "tablet" | "web" | "desktop"

/** 当前窗口宽度（响应式）是否达到某断点。 */
export const atLeast = (width: number) => windowSize().width >= width

/** 当前窗口是否窄（手机竖屏），组件里做"手机换行、桌面一行"用。 */
export const isNarrow = () => windowSize().width < BREAKPOINTS.md

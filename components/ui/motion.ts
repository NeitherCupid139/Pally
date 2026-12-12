// [INPUT]: 无运行时依赖（纯常量表）
// [OUTPUT]: 导出 MOTION 动效档与时长（ms 字符串 + Tailwind 类名）、三条缓动曲线
// [POS]: components/ui 的动效令牌源，按 transitions.dev 尺度分档：quick 150ms（弹层/模态关闭、提示出现、点按回弹、勾选点、文本换色）、fast 250ms（下拉/模态打开、手风琴对称、开关位移）、panel 200ms（侧栏宽度等面板尺寸变化）、panelOpen 400ms / panelClose 350ms（侧滑/抽屉进出场）、fill 500ms（计量/进度填充宽）；开闭不对称：打开用开档、关闭在 endingClass 内以 quick/panelClose 覆盖时长。indicatorMs 280ms 为基座 Tabs 指示层原生 spring 锚点（不由本库设置）。缓动：smoothOut 为表面运动默认，bounce 仅入场弹出，easeOut 仅提示。各组件时长与缓动一律引此表，禁散落魔法数字。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const MOTION = {
  /** 关闭与微反馈：弹层/模态关闭、提示出现、点按回弹、勾选/单选点弹出、文本换色，150ms。 */
  quick: { ms: "150ms", className: "duration-150" },
  /** 打开与对称运动：下拉/模态打开、手风琴折叠（双向同值）、开关位移，250ms。 */
  fast: { ms: "250ms", className: "duration-250" },
  /** 面板尺寸变化：侧栏宽度/边距，200ms。 */
  panel: { ms: "200ms", className: "duration-200" },
  /** 面板打开：侧滑/抽屉进场，400ms。 */
  panelOpen: { ms: "400ms", className: "duration-400" },
  /** 面板关闭：侧滑/抽屉出场，350ms。 */
  panelClose: { ms: "350ms", className: "duration-350" },
  /** 填充宽过渡：计量条/进度条，500ms。 */
  fill: { ms: "500ms", className: "duration-500" },
  /** 基座 Tabs 指示层原生 spring 响应值（280ms，DampingRatio 0.85），仅作对齐锚点。 */
  indicatorMs: "280ms",
  /** 表面运动默认缓动：开闭、滑动、尺寸/位置变化。 */
  smoothOut: "cubic-bezier(0.22, 1, 0.36, 1)",
  /** 入场弹出缓动：勾选/单选点，仅进场用，关闭禁用回弹。 */
  bounce: "cubic-bezier(0.34, 1.36, 0.64, 1)",
  /** 提示浮层缓动：tooltip 开闭。 */
  easeOut: "ease-out",
} as const;

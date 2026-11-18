// 画布常量（叶子模块，谁都能引，不成环）。

/** Figma 的选中蓝（画廊工作台自己的语义色，不进 kit 令牌）。 */
export const SELECTION = "#0d99ff";

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

/** 面板宽（左 / 右）——App 转发出口，测试断言以它为准；标题栏高在 TitleBar.tsx。 */
export const LAYERS_WIDTH = 240;
export const INSPECTOR_WIDTH = 280;

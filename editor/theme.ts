// [INPUT]: 无运行时依赖，纯 VS Code 暗色令牌表
// [OUTPUT]: 导出 VS、VS_FONT、VS_MONO 与 SidebarView/PanelTab 类型
// [POS]: editor/ 的本地设计令牌层，集中维护 VS Code 暗色界面的背景、边框与文字色。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const VS = {
  bg: "#1e1e1e",
  titleBar: "#323233",
  activityBar: "#333333",
  sidebar: "#252526",
  panel: "#181818",
  tabActive: "#1e1e1e",
  tabInactive: "#2d2d2d",
  tabBar: "#252526",
  line: "#3c3c3c",
  border: "#1e1e1e",
  text: "#cccccc",
  textBright: "#ffffff",
  muted: "#8a8a8a",
  dim: "#6f6f6f",
  accent: "#007acc",
  accentBright: "#007fd4",
  selection: "#37373d",
  hover: "#2a2d2e",
  icon: "#858585",
  iconActive: "#ffffff",
  inputBg: "#3c3c3c",
  statusText: "#ffffff",
  terminalPrompt: "#23d18b",
  terminalText: "#cccccc",
  green: "#73c991",
  blue: "#75beff",
};

export const VS_FONT = "system-ui";
export const VS_MONO = "Menlo";

export type SidebarView = "explorer" | "search" | "scm" | "extensions";
export type PanelTab = "problems" | "output" | "terminal";

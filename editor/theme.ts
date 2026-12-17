// [INPUT]: 依赖 nsgo 的 colorScheme 信号
// [OUTPUT]: 导出 V() 明暗主题令牌访问器、EditorPalette、字体常量/选项与 SidebarView/PanelTab/SettingsSection 类型
// [POS]: editor/ 的本地设计令牌层。跟随全局 colorScheme 在 VS Code Dark+ / Light+ 两套配色间切换，供所有编辑器界面组件在 JSX 属性中响应式读取。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal } from "nsgo";

export interface EditorPalette {
  dark: boolean;
  bg: string;
  sidebar: string;
  panel: string;
  tabActive: string;
  tabInactive: string;
  tabBar: string;
  line: string;
  border: string;
  text: string;
  textBright: string;
  muted: string;
  dim: string;
  accent: string;
  accentBright: string;
  selection: string;
  hover: string;
  icon: string;
  iconActive: string;
  inputBg: string;
  statusText: string;
  terminalPrompt: string;
  terminalText: string;
  green: string;
  blue: string;
  yellow: string;
  red: string;
  editor: {
    gutter: string;
    lineNumber: string;
    activeLineNumber: string;
    foldMarker: string;
    content: string;
    activeLine: string;
    selection: string;
    caret: string;
    indentGuide: string;
    matchingBracket: string;
    matchingBracketBg: string;
    foldBg: string;
    placeholder: string;
    searchMatch: string;
    currentSearchMatch: string;
    completionMenu: string;
  };
}

const DARK: EditorPalette = {
  dark: true,
  bg: "#1e1e1e",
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
  yellow: "#e2c08d",
  red: "#f48771",
  editor: {
    gutter: "#858585",
    lineNumber: "#858585",
    activeLineNumber: "#c6c6c6",
    foldMarker: "#858585",
    content: "#d4d4d4",
    activeLine: "#2a2d2e",
    selection: "#264f78",
    caret: "#aeafad",
    indentGuide: "#404040",
    matchingBracket: "#888888",
    matchingBracketBg: "#3a3d41",
    foldBg: "#3a3d41",
    placeholder: "#6f6f6f",
    searchMatch: "#515c6a",
    currentSearchMatch: "#9e6a03",
    completionMenu: "#252526",
  },
};

const LIGHT: EditorPalette = {
  dark: false,
  bg: "#ffffff",
  sidebar: "#f3f3f3",
  panel: "#f8f8f8",
  tabActive: "#ffffff",
  tabInactive: "#ececec",
  tabBar: "#f3f3f3",
  line: "#e5e5e5",
  border: "#e0e0e0",
  text: "#333333",
  textBright: "#111111",
  muted: "#6f6f6f",
  dim: "#8c8c8c",
  accent: "#007acc",
  accentBright: "#0062a3",
  selection: "#e4e6f1",
  hover: "#e8e8e8",
  icon: "#616161",
  iconActive: "#111111",
  inputBg: "#ffffff",
  statusText: "#ffffff",
  terminalPrompt: "#047857",
  terminalText: "#333333",
  green: "#1a7f37",
  blue: "#0969da",
  yellow: "#b45309",
  red: "#cf222e",
  editor: {
    gutter: "#9aa0a6",
    lineNumber: "#6f6f6f",
    activeLineNumber: "#1f1f1f",
    foldMarker: "#6f6f6f",
    content: "#333333",
    activeLine: "#f5f5f5",
    selection: "#add6ff",
    caret: "#333333",
    indentGuide: "#e1e1e1",
    matchingBracket: "#555555",
    matchingBracketBg: "#e8f0fe",
    foldBg: "#e8f0fe",
    placeholder: "#9aa0a6",
    searchMatch: "#f5d98a",
    currentSearchMatch: "#f59e0b",
    completionMenu: "#ffffff",
  },
};

/** 当前明暗主题的编辑器调色板。在 JSX 属性中调用 V() 可随 colorScheme 响应式切换。 */
export function V(): EditorPalette {
  return colorScheme() === "dark" ? DARK : LIGHT;
}

/** 全局界面字体信号，由 EditorApp 跟随外观设置写入；组件用 F() 读取即可实时切换字体。 */
export const uiFontSignal = signal("system-ui");
export function F(): string {
  return uiFontSignal();
}

export function isDark(): boolean {
  return colorScheme() === "dark";
}

export const VS_FONT = "system-ui";
export const VS_MONO = "Menlo";

export const UI_FONT_OPTIONS = [
  { value: "system-ui", title: "系统默认 (system-ui)" },
  { value: "PingFang SC", title: "PingFang SC" },
  { value: "SF Pro Text", title: "SF Pro Text" },
  { value: "Helvetica Neue", title: "Helvetica Neue" },
  { value: "Arial", title: "Arial" },
  { value: "Menlo", title: "Menlo" },
];

export const MONO_FONT_OPTIONS = [
  { value: "Menlo", title: "Menlo" },
  { value: "Monaco", title: "Monaco" },
  { value: "SF Mono", title: "SF Mono" },
  { value: "JetBrains Mono", title: "JetBrains Mono" },
  { value: "Fira Code", title: "Fira Code" },
  { value: "Courier New", title: "Courier New" },
];

export type SidebarView = "explorer" | "search" | "scm" | "extensions";
export type PanelTab = "problems" | "output" | "terminal";
export type SettingsSection =
  | "appearance"
  | "editor"
  | "files"
  | "markdown"
  | "format"
  | "git"
  | "terminal"
  | "extensions"
  | "ai"
  | "modules"
  | "keybindings"
  | "about";

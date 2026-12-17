// [INPUT]: 依赖 nsgo 的 colorScheme 信号
// [OUTPUT]: 导出 V() 明暗主题令牌访问器、EditorPalette、字体常量/选项与 SidebarView/PanelTab/SettingsSection 类型
// [POS]: editor/ 的本地设计令牌层。跟随全局 colorScheme 在 VS Code Dark+ / Light+ 两套配色间切换，供所有编辑器界面组件在 JSX 属性中响应式读取。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal } from "nsgo";

export interface EditorPalette {
  dark: boolean;
  canvas: string;
  bg: string;
  sidebar: string;
  panel: string;
  tabActive: string;
  tabInactive: string;
  tabBar: string;
  line: string;
  border: string;
  islandBorder: string;
  islandHandle: string;
  statusBg: string;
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
  canvas: "#0d0e11",
  bg: "#14161a",
  sidebar: "#17191e",
  panel: "#131519",
  tabActive: "#22252d",
  tabInactive: "transparent",
  tabBar: "#17191e",
  line: "#262932",
  border: "#22252d",
  islandBorder: "#ffffff14",
  islandHandle: "#ffffff24",
  statusBg: "#17191e",
  text: "#d1d5db",
  textBright: "#f9fafb",
  muted: "#8b919d",
  dim: "#5f6571",
  accent: "#6366f1",
  accentBright: "#818cf8",
  selection: "#262b38",
  hover: "#20242d",
  icon: "#8b919d",
  iconActive: "#f9fafb",
  inputBg: "#1e2128",
  statusText: "#c7ccd6",
  terminalPrompt: "#23d18b",
  terminalText: "#d1d5db",
  green: "#73c991",
  blue: "#75beff",
  yellow: "#e2c08d",
  red: "#f48771",
  editor: {
    gutter: "#5f6571",
    lineNumber: "#5f6571",
    activeLineNumber: "#c7ccd6",
    foldMarker: "#6b7280",
    content: "#d4d7de",
    activeLine: "#1c1f26",
    selection: "#2b3d59",
    caret: "#818cf8",
    indentGuide: "#262932",
    matchingBracket: "#9ca3af",
    matchingBracketBg: "#2a2f3b",
    foldBg: "#252933",
    placeholder: "#5f6571",
    searchMatch: "#3f4b5e",
    currentSearchMatch: "#854d0e",
    completionMenu: "#1c1f26",
  },
};

const LIGHT: EditorPalette = {
  dark: false,
  canvas: "#eaecf0",
  bg: "#ffffff",
  sidebar: "#f8f9fb",
  panel: "#f9fafb",
  tabActive: "#ffffff",
  tabInactive: "transparent",
  tabBar: "#f4f5f7",
  line: "#e4e7ec",
  border: "#e4e7ec",
  islandBorder: "#00000012",
  islandHandle: "#0000001c",
  statusBg: "#f8f9fb",
  text: "#2c313a",
  textBright: "#111827",
  muted: "#6b7280",
  dim: "#9ca3af",
  accent: "#4f46e5",
  accentBright: "#4338ca",
  selection: "#e6e9f8",
  hover: "#edf0f5",
  icon: "#6b7280",
  iconActive: "#111827",
  inputBg: "#ffffff",
  statusText: "#3f444d",
  terminalPrompt: "#047857",
  terminalText: "#2c313a",
  green: "#1a7f37",
  blue: "#0969da",
  yellow: "#b45309",
  red: "#cf222e",
  editor: {
    gutter: "#9aa0a6",
    lineNumber: "#6f6f6f",
    activeLineNumber: "#1f1f1f",
    foldMarker: "#6f6f6f",
    content: "#2c313a",
    activeLine: "#f5f7fa",
    selection: "#c7d7fe",
    caret: "#4f46e5",
    indentGuide: "#e5e7eb",
    matchingBracket: "#4b5563",
    matchingBracketBg: "#e8f0fe",
    foldBg: "#e8f0fe",
    placeholder: "#9aa0a6",
    searchMatch: "#fde68a",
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

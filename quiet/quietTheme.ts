// [INPUT]: 无运行时依赖，纯颜色令牌表
// [OUTPUT]: 导出 QuietPalette 与 quietPalette(dark)，以及 Quiet 侧栏/纸面/代码/高亮块令牌
// [POS]: quiet/ 复刻页的本地设计令牌层。对齐 quiet-md 的 Feishu/Craft 纸面比例与中性色，明暗两套集中维护，组件不散落色值。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export interface QuietPalette {
  desk: string;
  sidebar: string;
  sidebarBorder: string;
  sidebarText: string;
  sidebarMuted: string;
  sidebarHover: string;
  sidebarSelected: string;
  page: string;
  ink: string;
  caption: string;
  placeholder: string;
  line: string;
  divider: string;
  hover: string;
  selected: string;
  accent: string;
  accentSoft: string;
  selection: string;
  codeBg: string;
  codeBorder: string;
  codeText: string;
  codeMuted: string;
  calloutBg: string;
  calloutBorder: string;
  quoteBar: string;
  tableHead: string;
  markBg: string;
  figureBg: string;
  figureBorder: string;
  figureInk: string;
  figureMuted: string;
  popover: string;
  shadow: string;
}

const LIGHT: QuietPalette = {
  desk: "#e8ebe4",
  sidebar: "#e7ebe2",
  sidebarBorder: "#00000012",
  sidebarText: "#333739",
  sidebarMuted: "#737a76",
  sidebarHover: "#0000000d",
  sidebarSelected: "#00000014",
  page: "#ffffff",
  ink: "#1f2329",
  caption: "#646a73",
  placeholder: "#9aa0a6",
  line: "#dee0e3",
  divider: "#eff0f1",
  hover: "#0000000d",
  selected: "#e0e9ff",
  accent: "#336df4",
  accentSoft: "#f0f4ff",
  selection: "#00000014",
  codeBg: "#fbfbfb",
  codeBorder: "#eaebeb",
  codeText: "#2b2f36",
  codeMuted: "#8f959e",
  calloutBg: "#fff5eb",
  calloutBorder: "#fed4a4",
  quoteBar: "#dee0e3",
  tableHead: "#f7f7f7",
  markBg: "#fff67acc",
  figureBg: "#f7f2e7",
  figureBorder: "#d9d0be",
  figureInk: "#4a4032",
  figureMuted: "#8a7f6d",
  popover: "#ffffff",
  shadow: "0 12px 32px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08)",
};

const DARK: QuietPalette = {
  desk: "#151614",
  sidebar: "#181a17",
  sidebarBorder: "#ffffff10",
  sidebarText: "#d9dbd6",
  sidebarMuted: "#8d938c",
  sidebarHover: "#ffffff0a",
  sidebarSelected: "#ffffff14",
  page: "#1c1c1c",
  ink: "#e8e8e6",
  caption: "#a0a0a0",
  placeholder: "#6f6f6f",
  line: "#343434",
  divider: "#2a2a2a",
  hover: "#ffffff0d",
  selected: "#1f2a43",
  accent: "#6b9bff",
  accentSoft: "#1f2a43",
  selection: "#4e83fd8c",
  codeBg: "#222222",
  codeBorder: "#333333",
  codeText: "#e8e8e8",
  codeMuted: "#8f959e",
  calloutBg: "#2a2117",
  calloutBorder: "#5c4425",
  quoteBar: "#3a3a3a",
  tableHead: "#242424",
  markBg: "#7a6a1fcc",
  figureBg: "#24211b",
  figureBorder: "#3f392d",
  figureInk: "#d8cdb8",
  figureMuted: "#938872",
  popover: "#242424",
  shadow: "0 14px 36px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.4)",
};

export function quietPalette(dark: boolean): QuietPalette {
  return dark ? DARK : LIGHT;
}

export const QUIET_FONT = "system-ui";
export const QUIET_SERIF = "Georgia";
export const QUIET_MONO = "ui-monospace";

export const QUIET_BLUE = "#336df4";
export const QUIET_INDIGO = "#5b65f5";
export const QUIET_GREEN = "#35bd4b";
export const QUIET_ORANGE = "#ff811a";
export const QUIET_YELLOW = "#ffc60a";
export const QUIET_TEAL = "#2dbeab";
export const QUIET_NEUTRAL = "#2b2f36";

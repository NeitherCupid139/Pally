// [INPUT]: 依赖 nsgo 的 colorScheme 与 token（读取根 theme.yaml 语义色板）
// [OUTPUT]: 导出 C（响应式明暗双色语义令牌）、FONT（界面字体栈）、MONO（等宽字体栈）
// [POS]: mavis/ 的主题令牌层。全部表面/文字/边框/强调色经 getter 实时代理 theme.yaml 令牌，明暗切换零撕裂，供所有界面组件共用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, token } from "nsgo";

export const C = {
  get bg() {
    return token("background");
  },
  get sidebar() {
    return token("sidebar");
  },
  get fill() {
    return token("accent");
  },
  get text() {
    return token("foreground");
  },
  get text2() {
    return token("muted-foreground");
  },
  get text3() {
    return colorScheme() === "dark" ? "#737373" : "#9ca3af";
  },
  get text4() {
    return colorScheme() === "dark" ? "#525252" : "#c7c7c7";
  },
  get border() {
    return token("border");
  },
  get borderLight() {
    return colorScheme() === "dark" ? "#ffffff0a" : "#0000000d";
  },
  get hover() {
    return token("accent");
  },
  get press() {
    return token("input");
  },
  get active() {
    return token("accent");
  },
  get accent() {
    return token("info");
  },
  get red() {
    return token("destructive");
  },
  get success() {
    return token("success");
  },
  get sendInactive() {
    return token("muted-foreground");
  },
  get codeBg() {
    return token("muted");
  },
  pdfRed: "#fe3666",
};

export const FONT = "PingFang SC";
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

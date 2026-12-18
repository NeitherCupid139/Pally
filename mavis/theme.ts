// [INPUT]: 无外部依赖，仅导出 MiniMax Code 参考页面的设计令牌
// [OUTPUT]: 导出 C（颜色令牌）、FONT（界面字体栈）、MONO（等宽字体栈）
// [POS]: mavis/ 的本地设计令牌层。取值来自参考页面的 CSS 变量（gray 阶梯、蓝色强调色与黑色透明度边框），供所有界面组件读取。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const C = {
  bg: "#ffffff",
  sidebar: "#fafafa",
  fill: "#f5f5f5",
  text: "#171717",
  text2: "#666666",
  text3: "#adadad",
  text4: "#cccccc",
  border: "#0a0a0a17",
  borderLight: "#0a0a0a0d",
  hover: "#0a0a0a0d",
  press: "#0a0a0a26",
  active: "#f5f5f5",
  accent: "#0094fc",
  red: "#ef4d3e",
  sendInactive: "#0a0a0a40",
  codeBg: "#0a0a0a0d",
  pdfRed: "#fe3666",
};

export const FONT = 'PingFang SC';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

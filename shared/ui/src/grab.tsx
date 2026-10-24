// 元素抓取（react-grab 的 nsh 版）：实现在 `shared/grab/grab.tsx`——
// 与 `apps/uikit` 共用同一份，两个 app 各自挂一次 `<GrabOverlay />`。
//
// 这里只做转发，模块内既有的 `import { GrabOverlay } from "./src/grab"`
// 不用改。用法、快捷键与能力门要求见 shared/grab/grab.tsx 的头注释与
// README「开发辅助：元素抓取」一节。

export * from "../../grab/grab"

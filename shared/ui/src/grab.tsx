// 元素抓取（react-grab 的 nsh 版）：实现在 `shared/grab/grab.tsx`——
// 每个用它的 app 用 `<GrabOverlay>{app}</GrabOverlay>` **包住整棵树**
// （hover 监听靠「视图或其子视图」语义，不能当兄弟节点挂）。
//
// 这里只做转发。用法、快捷键与能力门要求见 shared/grab/grab.tsx 的
// 头注释与画廊 README「开发辅助：元素抓取」一节。

export * from "../../grab/grab"

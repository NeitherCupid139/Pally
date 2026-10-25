// 画廊的元素抓取接线（dev-only，实现在 `shared/grab/grab.tsx`）。
//
// 与 react-grab 相同的交互：**悬停即高亮、⌘C 直接复制**——没有选取模式、
// 不用点击。复制出来的是「组件名 + 源文件位置 + 组件栈」，贴给编码 agent。
//
// **被包装的组件必须把 `ref` / `onLayout` 落到自己的根视图上**（nsh 不像
// React 那样自动转发）。为了让「每个可见块都能抓」，画廊的组件在**各自的
// 文件里**就地包装（内部组件不导出，包装写在旁边）；本文件只管三栏的三个
// 壳组件 + `GrabOverlay` 的转出（`App.tsx` 只从这里取 grab 的东西）。
//
// 生产 bundle 里 `grabbable` 原样返回组件、`GrabOverlay` 原样交回子树
// （门在 `__nsh_hot`），所以这里不需要额外的开关。

import { grabbable } from "../../../shared/grab/grab";

/** 再导出一次：`App.tsx` 只从本文件取 grab 的东西，导入路径少一处。 */
export { GrabOverlay, type GrabProps } from "../../../shared/grab/grab";
import { PagePanel } from "./PagePanel";
import { Sidebar } from "./Sidebar";
import { Toc } from "./Toc";

// 组件名用「它是什么」，不是文件名：抓到的名字要能直接读懂、能按名 grep
// 到组件定义。`defineIn` 把源文件写死进复制内容（自动栈帧未符号化时只是
// bundle.js:L:C）。
export const GrabbableSidebar = grabbable("Sidebar", Sidebar, "apps/components/src/Sidebar.tsx");
export const GrabbablePagePanel = grabbable(
	"PagePanel",
	PagePanel,
	"apps/components/src/PagePanel.tsx",
);
export const GrabbableToc = grabbable("Toc", Toc, "apps/components/src/Toc.tsx");

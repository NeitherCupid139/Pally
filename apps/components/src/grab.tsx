// 画廊的元素抓取接线（dev-only，实现在 `shared/grab/grab.tsx`）。
//
// ⌘G 进入选取 → 点元素（蓝色高亮）→ ⌘C 复制 → Esc 退出；复制出来的是
// 「组件名 + 源文件位置 + 组件栈」，贴给编码 agent 用。
//
// **被包装的组件必须把 `ref` / `onLayout` 落到自己的根视图上**（nsh 不像
// React 那样自动转发）。本仓库的约定见 `shared/grab/grab.tsx` 头注释：
// 组件把 `GrabProps` 穿透到根视图。画廊里逐层接线，包装点只在这些
// 「有意义的块」上——不是每个 View 都包，否则抓到的永远是叶子。
//
// 生产 bundle 里 `grabbable` 原样返回组件、`<GrabOverlay />` 渲 null
// （门在 `__nsh_hot`），所以这里不需要额外的开关。

import { grabbable, type GrabProps } from "../../../shared/grab/grab";

/** 再导出一次：`App.tsx` 只从本文件取 grab 的东西，导入路径少一处。 */
export { GrabOverlay } from "../../../shared/grab/grab";
import { PagePanel } from "./PagePanel";
import { Sidebar } from "./Sidebar";
import { Toc } from "./Toc";
import { Card, IconButton, UIButton } from "./ui";

/** 把 `GrabProps` 转成透传给根视图的两个 prop。 */
export const grabProps = (props: GrabProps): GrabProps => ({
	ref: props.ref,
	onLayout: props.onLayout,
});

// 组件名用「它是什么」，不是文件名：抓到的名字要能直接读懂。
export const GrabbableSidebar = grabbable("Sidebar", Sidebar, "apps/components/src/Sidebar.tsx");
export const GrabbablePagePanel = grabbable(
	"PagePanel",
	PagePanel,
	"apps/components/src/PagePanel.tsx",
);
export const GrabbableToc = grabbable("Toc", Toc, "apps/components/src/Toc.tsx");
export const GrabbableCard = grabbable("Card", Card, "apps/components/src/ui.tsx");
export const GrabbableUIButton = grabbable("UIButton", UIButton, "apps/components/src/ui.tsx");
export const GrabbableIconButton = grabbable(
	"IconButton",
	IconButton,
	"apps/components/src/ui.tsx",
);

/** 抓取点清单：换行即「这个块能单独被抓到」，注释写明它在界面上是什么。
 *  名字与 `grabbable` 注册名一致——复制出去的文本要能按名 grep 到组件。 */
export const GRAB_TARGETS = [
	"Sidebar",
	"PagePanel",
	"Toc",
	"Card",
	"UIButton",
	"IconButton",
] as const;

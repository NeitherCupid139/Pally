// Pally 组件画廊 —— 设计系统工作台（组件居中舞台 / 页面预览 / 架构总览）。
//
// 自绘标题栏（TitleBar）挂着三个标签（组件 / 页面 / 架构）与右端搜索钮
// （打开 Spotlight 命令面板式搜索，按当前标签搜各自范围，⌘K 同效）。
//   组件 —— 左栏组件分类树 + 中间 100% 居中舞台（交互调试 / 状态矩阵 / 全部示例）
//          + 右栏检查器（移动端 / 桌面端切换、实时属性与状态开关、主题色、舞台背景）
//   页面 —— shared/ui 真组件的活预览（左栏页面清单 + 中间真页面 + 右栏移动端/桌面端切换与页面名）
//   架构 —— Mermaid 流程图总览 + 子系统详情（覆盖 Agent 运行时各环节）

import { effect, keymap, mount, signal, View } from "nsh";
import { currentWindow } from "nsh/desktop";
import { color } from "../../shared/components/src/kit/tokens";
import { CATEGORY_NAV, type NavGroup, type Preview } from "./src/nav";
import { TitleBar, TITLEBAR_HEIGHT, type GalleryTab } from "./src/TitleBar";
import { LayersPanel } from "./src/LayersPanel";
import { ArchitectureView, resetArchitectureSelection, selectArchNode } from "./src/Architecture";
import { PagesView, selectPage } from "./src/screens";
import { CanvasStage } from "./src/Canvas";
import { Inspector } from "./src/Inspector";
import { SearchPanel } from "./src/SearchPanel";
import { setDeviceSize } from "./src/card-size";
import { ComponentsCapabilityView } from "../../shared/components/src/native";

export { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./src/canvas-constants";

/** 组件 id → 所属分类组（左栏默认展开用）。 */
function groupOf(id: string): string {
	for (const group of CATEGORY_NAV) {
		const has = (list: NavGroup["items"]): boolean =>
			list.some((item) => item.id === id || (item.children ? has(item.children) : false));
		if (has(group.items)) return group.title;
	}
	return CATEGORY_NAV[0]?.title ?? "";
}

function App() {
	// ---- 标签 ----
	const tab = signal<GalleryTab>("components");

	// ---- 工作台状态（组件 / 卡片各自记忆当前选中项） ----
	const firstCompId = CATEGORY_NAV.find((g) => g.section === "components")?.items[0]?.id ?? "kit-button";
	const firstCardId = CATEGORY_NAV.find((g) => g.section === "cards")?.items[0]?.id ?? "create-assistant-card";
	const activeCompId = signal(firstCompId);
	const activeCardId = signal(firstCardId);
	const compGroupTitle = signal(groupOf(firstCompId));
	const cardGroupTitle = signal(groupOf(firstCardId));
	const preview = signal<Preview>("desktop");
	const canvasBg = signal("");
	const searchOpen = signal(false);

	const activeSection = () => (tab() === "cards" ? "cards" : "components");
	const activeId = () => (tab() === "cards" ? activeCardId() : activeCompId());
	const pageTitle = () => (tab() === "cards" ? cardGroupTitle() : compGroupTitle());

	// ---- 行为 ----
	/** 切换移动端 / 桌面端：组件端档与卡片端档同步。 */
	const setPreview = (mode: Preview) => {
		preview.set(mode);
		setDeviceSize(mode === "mobile" ? "mobile" : "desktop");
	};

	/** 选中某个组件或卡片在居中舞台查看。 */
	const pickComponent = (id: string) => {
		const group = groupOf(id);
		if (tab() === "cards") {
			if (group && group !== cardGroupTitle()) cardGroupTitle.set(group);
			activeCardId.set(id);
		} else {
			if (group && group !== compGroupTitle()) compGroupTitle.set(group);
			activeCompId.set(id);
		}
	};

	/** 切标签；进架构标签时清掉上次的节点选中。 */
	const switchTab = (next: GalleryTab) => {
		tab.set(next);
		if (next === "architecture") resetArchitectureSelection();
	};

	// 隐藏系统标题栏：窗控钮由引擎画进自绘栏（能力未授予时静默保持现状）。
	effect(() => {
		try {
			currentWindow().set({ titleBar: { style: "hidden", height: TITLEBAR_HEIGHT } });
		} catch {
			// dev host 不支持 / 平台差异：保持系统标题栏，自绘栏照常渲染。
		}
	});

	// esc 关闭 Spotlight 搜索面板；⌘K 开关搜索面板。
	keymap.bind("escape", () => {
		if (searchOpen()) searchOpen.set(false);
	});
	keymap.bind("mod+k", () => searchOpen.update((open) => !open));

	return (
		<View style={{ flex: 1, backgroundColor: color.background }}>
			{/* 原生能力探针（隐形）：Icon 的宿主分流读它。 */}
			<ComponentsCapabilityView />
			<View style={{ flex: 1, minHeight: 0 }}>
				<TitleBar tab={tab} onTab={switchTab} onSearch={() => searchOpen.update((open) => !open)} />
				{/* Spotlight 命令面板式搜索：按当前标签搜各自范围 */}
				<SearchPanel
					open={searchOpen}
					tab={tab}
					onClose={() => searchOpen.set(false)}
					onPickComponent={(id) => pickComponent(id)}
					onPickPage={(id) => selectPage(id)}
					onPickArch={(id) => selectArchNode(id)}
				/>
				{/* 组件 / 卡片：共用同一套三栏居中舞台工作台，左栏按当前标签分流 */}
				<If when={tab() === "components" || tab() === "cards"}>
					<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
						<LayersPanel
							section={activeSection}
							pageTitle={pageTitle}
							selected={() => [activeId()]}
							onOpen={(id) => pickComponent(id)}
						/>
						<CanvasStage
							activeId={activeId}
							preview={preview}
							canvasBg={canvasBg}
						/>
						<Inspector
							activeId={activeId}
							preview={preview}
							onPreview={setPreview}
							canvasBg={canvasBg}
							onCanvasBg={(bg) => canvasBg.set(bg)}
						/>
					</View>
				</If>
				{/* 页面：shared/ui 真组件的活预览 */}
				<If when={tab() === "pages"}>
					<PagesView />
				</If>
				{/* 架构：Mermaid 总览 + 子系统详情 */}
				<If when={tab() === "architecture"}>
					<ArchitectureView />
				</If>
			</View>
		</View>
	);
}

mount(App);

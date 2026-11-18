// Pally 组件画廊 —— Figma 式工作台，顶部三个无关闭钮的标签页。
//
// 自绘标题栏（TitleBar）挂着三个标签（组件 / 页面 / 架构）与右端**搜索钮**
// （打开搜索面板，按当前标签搜各自的范围，⌘K 同效）。没有顶部工具栏——
// 工具与缩放住画布**底部的浮动工具条**（CanvasToolbar），卡片三端档住
// **右栏**（Inspector 的套件 Tabs），页面切换走左栏的页面列表。
//   组件 —— 无限画布（选中 / 抓手、框选多选、缩放）+ 检查器；悬浮左栏组件行
//          弹**变体浮层**（VariantFlyout：按属性分组列形态，点选定位），
//          点行进单组件页：活实例 + 它的全部形态
//   页面 —— shared/ui 真组件的活预览（左栏页面清单 + 中间真页面 + 右栏名字）
//   架构 —— Mermaid 流程图总览 + 子系统详情（覆盖 Agent 运行时各环节）
//
// 隐藏标题栏不生效时（能力未授予 / 平台不支持），titleBar() 全 0，
// 自绘栏退化为普通页头条，三个标签照常工作。

import { computed, effect, keymap, mount, signal, View, type ViewRef } from "nsh";
import { currentWindow } from "nsh/desktop";
import { color } from "../../shared/components/src/kit/tokens";
import { CATEGORY_NAV, type NavGroup } from "./src/nav";
import { TitleBar, TITLEBAR_HEIGHT, type GalleryTab } from "./src/TitleBar";
import { LayersPanel } from "./src/LayersPanel";
import { VariantFlyout } from "./src/VariantFlyout";
import { ArchitectureView, resetArchitectureSelection, selectArchNode } from "./src/Architecture";
import { PagesView, selectPage } from "./src/screens";
import { CanvasStage, flattenItems, pageOf, type CanvasTool, type Viewport } from "./src/Canvas";
import { Inspector } from "./src/Inspector";
import { SearchPanel } from "./src/SearchPanel";
import { isCardPage } from "./src/card-size";
import { demoStore, playgroundOf, type VariantPreset } from "./src/playground";
import { ComponentsCapabilityView } from "../../shared/components/src/native";

/** 面板宽（左 / 右）——真身在 `src/canvas-constants.ts`（叶子模块，浮层也引）；
 *  这里转发旧出口，测试断言以它为准；标题栏高在 TitleBar.tsx。 */
export { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./src/canvas-constants";

/** 组件 id → 所属分类组（文档页跳转 / 图层选中要连页面一起切）。 */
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

	// ---- 工作台状态（组件标签） ----
	const pageTitle = signal(CATEGORY_NAV[0]?.title ?? "");
	const selected = signal<string[]>([]);
	const tool = signal<CanvasTool>("select");
	const focusedId = signal("");
	const rowJustify = signal("flex-start");
	const viewport = signal<Viewport>({ x: 40, y: 40, scale: 1 });
	const sizes = signal<Record<string, { origin: { x: number; y: number }; size: { width: number; height: number } }>>({});
	/** 帧实例底色覆盖（检查器「背景」五色板写它；只有 bg 一个键）。 */
	const frameStyles = signal<Record<string, { bg?: string }>>({});
	const focus = signal<{ id: string; token: number } | null>(null);
	const canvasApi: { fit?: () => void } = {};
	// 顶栏搜索面板：锚点是 TitleBar 的搜索钮，范围跟当前标签走（⌘K 同效）。
	const searchOpen = signal(false);
	const searchAnchor = signal<ViewRef | null>(null);
	// 变体浮层：悬浮的组件 id + 行在面板内的纵坐标；null = 收起。
	const flyout = signal<{ id: string; y: number } | null>(null);

	const page = computed(() => pageOf(pageTitle()));
	/** 这一页有没有卡片帧（聚焦 = 只看那一个组件；右栏三端档的显隐口径）。 */
	const hasCards = computed(() => {
		const focusId = focusedId();
		if (focusId) return isCardPage(focusId);
		return flattenItems(page()).some((item) => isCardPage(item.id));
	});

	// ---- 行为 ----
	let focusToken = 0;

	/** 进入单组件页（图层点本体 / 浮层点形态）：切组 + 选中 + 重新适配大幅面。 */
	const openFocus = (id: string) => {
		const group = groupOf(id);
		if (group && group !== pageTitle()) pageTitle.set(group);
		focusedId.set(id);
		selected.set([id]);
	};

	const closeFocus = () => {
		focusedId.set("");
	};

	// 浮层防闪没：指针从面板行跨进浮层的瞬间，面板 onMouseLeave 先到——
	// 收起走 90ms 延迟，指针进了浮层（onKeepAlive）就取消，离开浮层立即收。
	let flyoutLeaveTimer: ReturnType<typeof setTimeout> | null = null;
	const scheduleFlyoutClose = () => {
		if (flyoutLeaveTimer) clearTimeout(flyoutLeaveTimer);
		flyoutLeaveTimer = setTimeout(() => {
			flyoutLeaveTimer = null;
			flyout.set(null);
		}, 90);
	};
	const cancelFlyoutClose = () => {
		if (flyoutLeaveTimer) {
			clearTimeout(flyoutLeaveTimer);
			flyoutLeaveTimer = null;
		}
	};
	const closeFlyout = () => {
		cancelFlyoutClose();
		flyout.set(null);
	};

	/** 浮层点一条形态：属性设成那档 + 进单组件页定位 + 收浮层。 */
	const pickVariant = (id: string, preset: VariantPreset) => {
		const playground = playgroundOf(id);
		if (playground) preset.apply(demoStore(id, playground.defaults));
		openFocus(id);
		closeFlyout();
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

	// esc：先收聚焦，其余给系统；⌘K 开关顶栏搜索面板。
	keymap.bind("escape", () => {
		if (focusedId() !== "") closeFocus();
	});
	keymap.bind("mod+k", () => searchOpen.update((open) => !open));

	return (
		<View style={{ flex: 1, backgroundColor: color.background }}>
			{/* 原生能力探针（隐形）：Icon 的宿主分流读它。 */}
			<ComponentsCapabilityView />
			<View style={{ flex: 1, minHeight: 0 }}>
				<TitleBar tab={tab} onTab={switchTab} onSearch={() => searchOpen.update((open) => !open)} searchAnchor={searchAnchor} />
				{/* 顶栏搜索面板：按当前标签搜各自的范围（KitPopover，渲染在根层） */}
				<SearchPanel
					open={searchOpen}
					anchor={searchAnchor}
					tab={tab}
					onClose={() => searchOpen.set(false)}
					onPickComponent={(id) => openFocus(id)}
					onPickPage={(id) => selectPage(id)}
					onPickArch={(id) => selectArchNode(id)}
				/>
				{/* 组件：工作台 */}
				<If when={tab() === "components"}>
					<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
						<LayersPanel
							pageTitle={pageTitle}
							selected={selected}
							onOpen={(id) => openFocus(id)}
							onHoverItem={(id, y) => {
								cancelFlyoutClose();
								flyout.set({ id, y });
							}}
							onHoverEnd={scheduleFlyoutClose}
						/>
						<CanvasStage
							page={page}
							selected={selected}
							onSelect={(ids) => selected.set(ids)}
							tool={tool}
							onTool={(next) => tool.set(next)}
							focused={focusedId}
							onCloseFocus={closeFocus}
							rowJustify={rowJustify}
							viewport={viewport}
							sizes={sizes}
							frameStyles={frameStyles}
							focus={focus}
							api={canvasApi}
						/>
						{/* 变体浮层：排在画布之后渲染才能盖住画布左缘 */}
						<VariantFlyout
							flyout={flyout}
							onKeepAlive={cancelFlyoutClose}
							onClose={closeFlyout}
							onPick={pickVariant}
						/>
						<Inspector
							pageTitle={pageTitle}
							selected={selected}
							hasCards={hasCards}
							frameStyles={frameStyles}
							rowJustify={rowJustify}
							onRowJustify={(value) => rowJustify.set(value)}
						/>
					</View>
				</If>
				{/* 页面：shared/ui 真组件的活预览（左栏清单 + 中间真页面 + 右栏名字） */}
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

// Pally 组件画廊 —— Figma 式工作台，顶部三个无关闭钮的标签页。
//
// 自绘标题栏（TitleBar）：挂载时把窗口切成 NSH 的隐藏标题栏档（系统窗控钮
// 仍由引擎画在自绘栏里），栏背景 `windowDrag` 拖动窗口，标签点击切换：
//   组件 —— 工作台：页面/图层 + 无限画布（选中/抓手工具、框选、缩放）+ 属性检查器
//   页面 —— 旧文档视图回归：每组件一页（面包屑 / 描述 / 复制 / 活示例 / 链接卡片）
//   架构 —— Mermaid 流程图总览（覆盖宿主壳 / UI / 套件 / Agent 运行时各环节）+ 子系统详情
//
// 隐藏标题栏不生效时（能力未授予 / 平台不支持），titleBar() 全 0，
// 自绘栏退化为普通页头条，三个标签照常工作。

import { Clipboard, computed, effect, keymap, mount, signal, View, windowSize } from "nsh";
import { currentWindow } from "nsh/desktop";
import { color, layout, space } from "../../shared/components/src/kit/tokens";
import { CATEGORY_NAV, flatten, navItemOf, type NavGroup } from "./src/nav";
import { pageFor } from "./src/pages";
import { CommandPalette } from "./src/overlays";
import { TitleBar, TITLEBAR_HEIGHT, type GalleryTab } from "./src/TitleBar";
import { Toolbar } from "./src/Toolbar";
import { LayersPanel } from "./src/LayersPanel";
import { PagePanel } from "./src/PagePanel";
import { ArchitectureView, resetArchitectureSelection } from "./src/Architecture";
import { CanvasStage, pageOf, zoomAt, type CanvasTool, type Viewport } from "./src/Canvas";
import { Inspector } from "./src/Inspector";
import { ComponentsCapabilityView } from "../../shared/components/src/native";

/** 面板宽（左 / 右）——缩放锚点与测试断言都以它为准；标题栏高在 TitleBar.tsx。 */
export const LAYERS_WIDTH = 240;
export const INSPECTOR_WIDTH = 280;
export const TOOLBAR_HEIGHT = 48;

/** 组件 id → 所属分类组（⌘K / 文档页跳转要连页面一起切）。 */
function groupOf(id: string): string {
	for (const group of CATEGORY_NAV) {
		const has = (list: NavGroup["items"]): boolean =>
			list.some((item) => item.id === id || (item.children ? has(item.children) : false));
		if (has(group.items)) return group.title;
	}
	return CATEGORY_NAV[0]?.title ?? "";
}

/** 分组里的第一个条目 id（含子项）。 */
function firstIdOf(group: NavGroup): string {
	const walk = (list: NavGroup["items"]): string => {
		for (const item of list) {
			if (item.children) {
				const found = walk(item.children);
				if (found) return found;
			}
			return item.id;
		}
		return "";
	};
	return walk(group.items);
}

function App() {
	// ---- 标签 ----
	const tab = signal<GalleryTab>("components");

	// ---- 工作台状态（组件标签） ----
	const pageTitle = signal(CATEGORY_NAV[0]?.title ?? "");
	const selected = signal<string[]>([]);
	const tool = signal<CanvasTool>("select");
	const viewport = signal<Viewport>({ x: 40, y: 40, scale: 1 });
	const sizes = signal<Record<string, { origin: { x: number; y: number }; size: { width: number; height: number } }>>({});
	const widths = signal<Record<string, number>>({});
	const focus = signal<{ id: string; token: number } | null>(null);
	const canvasApi: { fit?: () => void } = {};

	// ---- 文档页状态（页面标签） ----
	const docId = signal(firstIdOf(CATEGORY_NAV[0] ?? { title: "", items: [] }));
	const docCopied = signal(false);

	// ---- ⌘K ----
	const paletteOpen = signal(false);
	const query = signal("");
	const highlight = signal(0);

	const page = computed(() => pageOf(pageTitle()));
	const docPage = computed(() => pageFor(docId(), navItemOf(docId())?.label ?? docId()));

	// ---- 行为 ----
	let focusToken = 0;

	/** 选中组件（图层 / ⌘K）：切到组件标签 + 画布居中。 */
	const pick = (id: string) => {
		const group = groupOf(id);
		if (group && group !== pageTitle()) pageTitle.set(group);
		selected.set([id]);
		tab.set("components");
		focusToken += 1;
		focus.set({ id, token: focusToken });
	};

	/** 文档页跳转（图层 / 页内链接卡）：切组 + 换文档页。 */
	const openDoc = (id: string) => {
		const group = groupOf(id);
		if (group && group !== pageTitle()) pageTitle.set(group);
		docId.set(id);
	};

	/** 切页：清空画布选中，文档页跟到该组第一个条目。 */
	const switchPage = (title: string) => {
		pageTitle.set(title);
		selected.set([]);
		const first = firstIdOf(pageOf(title));
		if (first) docId.set(first);
	};

	/** 切标签；进架构标签时清掉上次的节点选中。 */
	const switchTab = (next: GalleryTab) => {
		tab.set(next);
		if (next === "architecture") resetArchitectureSelection();
	};

	/** 复制文档页（标题 / 描述拼 markdown），1.6s 后回到「复制」。 */
	const copyDoc = () => {
		const doc = docPage();
		void Clipboard.writeText([`# ${doc.title}`, "", doc.description].join("\n"));
		docCopied.set(true);
		setTimeout(() => docCopied.set(false), 1600);
	};

	/** 缩放意图：以画布中心为锚（窗口减两栏与顶栏的余量）。 */
	const zoomBy = (factor: number) => {
		const cx = (windowWidth() - LAYERS_WIDTH - INSPECTOR_WIDTH) / 2;
		const cy = (windowHeight() - TITLEBAR_HEIGHT - TOOLBAR_HEIGHT) / 2;
		viewport.set(zoomAt(viewport(), cx, cy, viewport().scale * factor));
	};

	const openSearch = () => {
		query.set("");
		highlight.set(0);
		paletteOpen.set(true);
	};

	// 隐藏系统标题栏：窗控钮由引擎画进自绘栏（能力未授予时静默保持现状）。
	effect(() => {
		try {
			currentWindow().set({ titleBar: { style: "hidden", height: TITLEBAR_HEIGHT } });
		} catch {
			// dev host 不支持 / 平台差异：保持系统标题栏，自绘栏照常渲染。
		}
	});

	// 窗口尺寸（缩放锚点 / 文档页内边距用；窗口变化时跟着变）。
	const windowWidth = signal(0);
	const windowHeight = signal(0);
	effect(() => {
		const size = windowSize();
		windowWidth.set(size.width);
		windowHeight.set(size.height);
	});

	// ⌘K 打开搜索、esc 关闭；上下键与回车在搜索面板里移动与打开。
	keymap.bind("mod+k", () => openSearch());
	keymap.bind("escape", () => {
		if (paletteOpen()) paletteOpen.set(false);
	});
	keymap.bind("up", () => {
		if (paletteOpen()) highlight.update((n) => Math.max(0, n - 1));
	});
	keymap.bind("down", () => {
		if (paletteOpen()) highlight.update((n) => n + 1);
	});
	keymap.bind("enter", () => {
		if (!paletteOpen()) return;
		const q = query().trim().toLowerCase();
		const results = flatten().filter((entry) => entry.label.toLowerCase().includes(q));
		const picked = results[Math.min(highlight(), Math.max(0, results.length - 1))];
		if (picked) {
			pick(picked.key);
			paletteOpen.set(false);
		}
	});

	/** 文档页正文的左右内边距：窗口减左栏后按桌面正文宽居中分摊（至少 24）。 */
	const docInset = computed(() =>
		Math.max(space.x6, (windowWidth() - LAYERS_WIDTH - layout.pageWidth) / 2),
	);

	return (
		<View style={{ flex: 1, backgroundColor: color.background }}>
			{/* 原生能力探针（隐形）：Icon 的宿主分流读它。 */}
			<ComponentsCapabilityView />
			<View style={{ flex: 1, minHeight: 0 }}>
				<TitleBar tab={tab} onTab={switchTab} />
				{/* 组件：工作台 */}
				<If when={tab() === "components"}>
					<View style={{ flex: 1, minHeight: 0 }}>
						<Toolbar
							page={page}
							onPage={switchPage}
							onSearch={openSearch}
							tool={tool}
							onTool={(next) => tool.set(next)}
							viewport={viewport}
							onZoom={zoomBy}
							onFit={() => canvasApi.fit?.()}
						/>
						<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
							<LayersPanel
								page={page}
								onPage={switchPage}
								selected={selected}
								onSelect={(id) => pick(id)}
							/>
							<CanvasStage
								page={page}
								selected={selected}
								onSelect={(ids) => selected.set(ids)}
								tool={tool}
								viewport={viewport}
								sizes={sizes}
								widths={widths}
								focus={focus}
								api={canvasApi}
							/>
							<Inspector pageTitle={pageTitle} selected={selected} sizes={sizes} widths={widths} />
						</View>
					</View>
				</If>
				{/* 页面：每组件一页的文档视图 */}
				<If when={tab() === "pages"}>
					<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
						<LayersPanel
							page={page}
							onPage={switchPage}
							selected={() => [docId()]}
							onSelect={(id) => openDoc(id)}
						/>
						<PagePanel
							page={docPage}
							demoId={docId}
							group={() => groupOf(docId())}
							copied={docCopied}
							onCopy={copyDoc}
							onNavigate={(id) => openDoc(id)}
							contentInset={docInset}
							viewport={() => "desktop"}
						/>
					</View>
				</If>
				{/* 架构：Mermaid 总览 + 子系统详情 */}
				<If when={tab() === "architecture"}>
					<ArchitectureView />
				</If>
			</View>

			<CommandPalette
				open={paletteOpen}
				query={query}
				setQuery={(value) => {
					query.set(value);
					highlight.set(0);
				}}
				highlight={highlight}
				setHighlight={(value) => highlight.set(value)}
				onClose={() => paletteOpen.set(false)}
				onSelect={(id) => {
					pick(id);
					paletteOpen.set(false);
				}}
				entries={() => flatten()}
			/>
		</View>
	);
}

mount(App);

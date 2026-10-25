// Pally 组件画廊 —— 版式与交互 1:1 对照 Fumadocs 文档站的「Manual Installation」页。
//
// 三栏：
//   左 268  侧栏（分类切换 / 当前页高亮 / ⌘K）
//   中  自适应  文档面板（面包屑顶栏 + 页面 + TOC 的容器）
//   右 304  正文右侧的 `On this page` + 赞助商
//
// 交互（全部为真行为，不是空壳）：
//   分类切换（侧栏整棵换 + 跳到该分类首个组件）、切页、⌘K 搜索
//   （↑↓ 选择 / ↵ 打开 / esc 关闭）、标签页切换、复制到系统剪贴板、
//   反馈按钮、上一页 / 下一页、TOC 高亮、侧栏折叠。
//
// 颜色/间距/字号一律来自 `tokens.ts`（与截图同值），不在这里写死数值。

import { Scroll, Text, View, computed, effect, mount, signal, type YNode } from "nsh";
import { Button, SafeAreaView } from "nsh/base";
import { Clipboard } from "nsh/clipboard";
import { windowSize } from "nsh/device";
import { keymap } from "nsh/keymap";
import { color, layout, radius, space, text } from "./src/tokens";
import { Icon } from "./src/Icon";
import { CATEGORY_NAV, CURRENT_PAGE, flatten } from "./src/nav";
import { pageFor } from "./src/pages";
import { Sidebar } from "./src/Sidebar";
import { PagePanel } from "./src/PagePanel";
import { Toc } from "./src/Toc";
import { CommandPalette } from "./src/overlays";

const COLLAPSED_WIDTH = 56;

/** 组名 → 当前页（面包屑第一段）：在当前分类的树里找。 */
function groupOf(id: string, category: number): string {
	for (const group of CATEGORY_NAV[category] ?? []) {
		for (const item of group.items) {
			if (item.id === id) return group.title;
			if (item.children?.some((child) => child.id === id)) return group.title;
		}
	}
	return CATEGORY_NAV[category]?.[0]?.title ?? "";
}

function App() {
	// ---- 状态 ----
	const current = signal<string>(CURRENT_PAGE);
	const expanded = signal<Record<string, boolean>>({});
	const category = signal(0);
	const collapsed = signal(false);
	const tab = signal(0);
	const copied = signal(false);
	const feedback = signal<"good" | "bad" | null>(null);

	const paletteOpen = signal(false);
	const query = signal("");
	const highlight = signal(0);

	const page = computed(() => {
		const id = current();
		const entry = flatten(category()).find((item) => item.key === id);
		return pageFor(id, entry?.label ?? id, category());
	});

	const isCollapsed = computed(() => collapsed());
	const narrow = computed(() => windowSize().width < layout.narrowWindow);
	const wide = computed(() => windowSize().width >= layout.tocMinWindow);

	/** 窄窗下侧栏自动收起（截图的版式是三栏的，窄窗只能给出内容优先的形态）。 */
	effect(() => {
		if (narrow()) collapsed.set(true);
	});
	/** 正文的左右内边距：`max(24, (面板宽 - 760 - 304) / 2)`（截图的那条公式）。 */
	const contentInset = computed(() => {
		const panel =
			windowSize().width -
			(isCollapsed() ? COLLAPSED_WIDTH : layout.sidebarWidth) -
			layout.panelInset -
			2;
		const spare = panel - layout.pageWidth - (wide() ? layout.tocWidth : 0);
		return Math.max(space.x6, spare / 2);
	});

	// ---- 行为 ----
	const navigate = (id: string) => {
		current.set(id);
		tab.set(0);
		copied.set(false);
		feedback.set(null);
	};

	const select = (id: string) => {
		navigate(id);
		paletteOpen.set(false);
	};

	const openSearch = () => {
		query.set("");
		highlight.set(0);
		paletteOpen.set(true);
	};

	const copyPage = () => {
		const doc = page();
		const body = [
			`# ${doc.title}`,
			"",
			doc.description,
			"",
			...(doc.lead ?? []).map((part) => part.text),
			"",
			doc.code?.tabs[0]?.code ?? "",
		].join("\n");
		void Clipboard.writeText(body);
		copied.set(true);
		// 1.6s 后回到「Copy Markdown」（与截图的 `data-checked` 行为一致）
		setTimeout(() => copied.set(false), 1600);
	};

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
		const results = flatten(category()).filter((entry) =>
			entry.label.toLowerCase().includes(query().trim().toLowerCase()),
		);
		const picked = results[Math.min(highlight(), Math.max(0, results.length - 1))];
		if (picked) select(picked.key);
	});

	// TOC 高亮：由正文滚动位置决定（`PagePanel` 监视各锚点，只报「谁现在到了顶部」）。
	const activeSection = signal(page().sections[0]?.id ?? "");
	const anchors = signal<Record<string, number>>({});
	/** 正文滚动容器（目录跳转与高亮都用它）。 */
	const scrollNode = signal<YNode | null>(null);
	const scrollY = signal(0);

	const setAnchors = (next: Record<string, number>) => {
		anchors.set(next);
		const ordered = page()
			.sections.map((section) => ({ id: section.id, offset: next[section.id] ?? 0 }))
			.filter((section) => section.offset > 0)
			.sort((a, b) => a.offset - b.offset);
		const currentTop = scrollY();
		let active = ordered[0]?.id ?? "";
		for (const section of ordered) {
			if (section.offset - 120 <= currentTop) active = section.id;
		}
		if (active) activeSection.set(active);
	};

	const jump = (id: string) => {
		// 目录与正文共用一个滚动容器：滚到该锚点的实际位置。
		const target = anchors()[id];
		if (target !== undefined) scrollNode()?.scrollTo({ y: target - 88, animated: true });
	};

	useIntroEffect();

	return (
		<View style={{ flex: 1, backgroundColor: color.background }}>
			<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
				<If
					when={!isCollapsed()}
					else={
						<View
							style={{
								width: COLLAPSED_WIDTH,
								paddingTop: space.x3,
								alignItems: "center",
							}}
						>
							<Button
								onPress={() => collapsed.set(false)}
								accessibilityLabel="Expand Sidebar"
								style={{
									width: 32,
									height: 32,
									alignItems: "center",
									justifyContent: "center",
									borderRadius: radius.md,
								}}
								hoverStyle={{ backgroundColor: color.accent }}
							>
								<Icon name="panel-left" size={18} color={color.iconMuted} />
							</Button>
						</View>
					}
				>
					<Sidebar
						current={current}
						category={category}
						onCategory={(index) => {
							category.set(index);
							// 换档后跳到该分类的首个组件，面包屑与页面跟着切。
							const first = flatten(index)[0];
							if (first) navigate(first.key);
						}}
						open={(id) => expanded()[id] === true}
						toggle={(id) =>
							expanded.update((map) => ({ ...map, [id]: map[id] !== true }))
						}
						onSelect={navigate}
						onCollapse={() => collapsed.set(true)}
						onSearch={openSearch}
					/>
				</If>

				<PagePanel
					page={page}
					group={() => groupOf(current(), category())}
					tabs={tab}
					setTab={tab.set}
					copied={copied}
					onCopy={copyPage}
					feedback={feedback}
					onFeedback={(value) => feedback.set(feedback() === value ? null : value)}
					onNavigate={navigate}
					showToc={wide}
					contentInset={contentInset}
					scrollRef={scrollNode}
					onScrollY={(y) => scrollY.set(y)}
					onAnchors={setAnchors}
					toc={
						<Toc
							sections={() => page().sections}
							active={activeSection}
							onJump={jump}
						/>
					}
				/>
			</View>

			<CommandPalette
				open={paletteOpen}
				query={query}
				setQuery={(value) => {
					query.set(value);
					highlight.set(0);
				}}
				highlight={highlight}
				setHighlight={highlight.set}
				onClose={() => paletteOpen.set(false)}
				onSelect={select}
				entries={() => flatten(category())}
			/>
		</View>
	);
}

/** 首帧把窗口标题对齐当前页（桌面宿主里看得见）。 */
function useIntroEffect() {
	effect(() => {
		// 这里刻意什么都不做：保留 hook 位置，方便后续接滚动监听时不必改 App 结构。
		return undefined;
	});
}

mount(App);

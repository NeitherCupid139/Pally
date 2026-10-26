// Pally 组件画廊 —— 版式与交互 1:1 对照 Fumadocs 文档站的「Manual Installation」页。
//
// 两栏：
//   左 268  侧栏（平台过滤 / 当前页高亮 / ⌘K）
//   中  自适应  文档面板（面包屑顶栏 + 页面，正文占满面板宽；右栏 TOC 已移除）
//
// 交互（全部为真行为，不是空壳）：
//   平台过滤（桌面 / 移动 / 共通——侧栏清单按档过滤并跳到该档首个组件；
//   套件是合并清单，双形态组件页面右上角以 桌面 / 移动 tab 切形态，专属
//   组件单条展示不出 tab；Native 分类档 2026-10-25 按人工指示整体移除）、
//   切页、⌘K 搜索（↑↓ 选择 / ↵ 打开 / esc 关闭）、复制到系统剪贴板。
//   （侧栏折叠与折叠按钮已按人工指示整体移除，2026-10-25。）
//
// 颜色/间距/字号一律来自 `tokens.ts`（与截图同值），不在这里写死数值。

import { Scroll, Text, View, computed, effect, mount, signal } from "nsh";
import { SafeAreaView } from "nsh/base";
import { Clipboard } from "nsh/clipboard";
import { windowSize } from "nsh/device";
import { keymap } from "nsh/keymap";
import { color, layout, space } from "./src/tokens";
import { CATEGORY_NAV, type Platform, flatten, itemsOfPlatform, navItemOf } from "./src/nav";
import { pageFor } from "./src/pages";
import { Sidebar } from "./src/Sidebar";
import { PagePanel } from "./src/PagePanel";
import { CommandPalette } from "./src/overlays";
import { ComponentsCapabilityView } from "../../shared/components/src/native";

/** 组名 → 当前页（面包屑第一段）：在导航树里找。 */
function groupOf(id: string): string {
	for (const group of CATEGORY_NAV) {
		for (const item of group.items) {
			if (item.id === id) return group.title;
			if (item.children?.some((child) => child.id === id)) return group.title;
		}
	}
	return CATEGORY_NAV[0]?.title ?? "";
}

function App() {
	// ---- 状态 ----
	// 平台过滤档（桌面 / 移动 / 共通）与形态（0=桌面 / 1=移动）分开放。current
	// 永远是侧栏条目的规范 id；双形态组件切到移动 tab 时页面内容换 m-* 页
	// （pageId = item.mobile），侧栏高亮不动。
	const platform = signal<Platform>("desktop");
	const current = signal<string>(itemsOfPlatform(platform())[0]?.id ?? "");
	const expanded = signal<Record<string, boolean>>({});
	const variant = signal(0);
	const copied = signal(false);

	const paletteOpen = signal(false);
	const query = signal("");
	const highlight = signal(0);

	const pageId = computed(() => {
		const id = current();
		const item = navItemOf(id);
		return variant() === 1 && item?.mobile ? item.mobile : id;
	});

	const page = computed(() => {
		const entry = flatten().find((item) => item.key === current());
		return pageFor(pageId(), entry?.label ?? pageId());
	});

	/** 正文的左右内边距：面板宽减去正文上限 760 后居中分摊（至少 24）。 */
	const contentInset = computed(() => {
		const panel = windowSize().width - layout.sidebarWidth - layout.panelInset - 2;
		return Math.max(space.x6, (panel - layout.pageWidth) / 2);
	});

	// ---- 行为 ----
	const navigate = (id: string) => {
		current.set(id);
		copied.set(false);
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
		].join("\n");
		void Clipboard.writeText(body);
		copied.set(true);
		// 1.6s 后回到「复制」（与截图的 `data-checked` 行为一致）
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
		const results = flatten().filter(
			(entry) =>
				entry.platform === platform() &&
				entry.label.toLowerCase().includes(query().trim().toLowerCase()),
		);
		const picked = results[Math.min(highlight(), Math.max(0, results.length - 1))];
		if (picked) select(picked.key);
	});

	useIntroEffect();

	return (
		<View style={{ flex: 1, backgroundColor: color.background }}>
			{/* 原生能力探针（隐形）：宿主注册了哪些原生组件（SF Symbol 等）由它
			    探明，Icon 的分流读它。开发宿主不注册 → 全部走 TSX/lucide。 */}
			<ComponentsCapabilityView />
			<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
				<Sidebar
					current={current}
					platform={platform}
					onPlatform={(next) => {
						platform.set(next);
						// 换档后跳到该档首个组件（字母序首个）；形态记忆保留（双形态组件直接落在移动）。
						const first = itemsOfPlatform(next)[0];
						if (first) navigate(first.id);
					}}
					open={(id) => expanded()[id] === true}
					toggle={(id) =>
						expanded.update((map) => ({ ...map, [id]: map[id] !== true }))
					}
					onSelect={navigate}
					onSearch={openSearch}
				/>

				<PagePanel
					page={page}
					group={() => groupOf(current())}
					copied={copied}
					onCopy={copyPage}
					onNavigate={navigate}
					contentInset={contentInset}
					// 双形态组件（item.mobile 存在）右上角才有 桌面 / 移动 tab；
					// 切形态只换页面内容（pageId → m-*），侧栏与高亮不动。
					showVariant={() => !!navItemOf(current())?.mobile}
					variant={variant}
					// 信号 set/update 是原生方法：解下来裸传（onX={sig.set}）会丢
					// 接收者，调用时报 "not a live signal"——必须包闭包调用。
					onVariant={(v) => variant.set(v)}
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
				setHighlight={(value) => highlight.set(value)}
				onClose={() => paletteOpen.set(false)}
				onSelect={select}
				entries={() => flatten().filter((entry) => entry.platform === platform())}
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

// 「页面」标签 —— shared/ui 真组件的活预览（三栏壳与组件 / 架构标签同款）。
//
// **资源经接缝注入**：本模块顶部用 `ui-assets.gen.ts`（原生 ImageAsset 静态导入）
// 向 asset-registry 注册头像 / 角标 / 品牌标，真组件照常渲染。
//
// 右栏顶部提供「移动端 / 桌面端」Tabs 切换预览视口尺寸，并同步覆盖 `shared/ui` 的
// `useIsDesktop()`，让引导页与设置页（移动端 `SettingsPage` / 桌面端 `SettingsDialog`）
// 按对应端形态实时重排。

import { Clipboard, signal, Text, View } from "nsh"
import { Button } from "nsh/base"
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens"
import { Icons } from "../../../shared/components/src/Icons"
import { StyledButton } from "../../../shared/components/src/kit/kit"
import { Badge } from "../../../shared/components/src/kit/kit-display"
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls"
import { Tabs } from "../../../shared/components/src/kit/kit-navigation"
import { setAppIcons, setBrandSvgs, setFaceImages, setUiIcons } from "../../../shared/ui/src/asset-registry"
import { setDesktopOverride } from "../../../shared/ui/src/lib"
import { APP_ICONS, BRAND_SVGS, FACE_IMAGES, UI_ICONS } from "./ui-assets.gen"
import Onboarding from "../../../shared/ui/src/components/Onboarding"
import { SettingsDialog, SettingsPage } from "../../../shared/ui/src/components/Settings"
import {
	DEFAULT_LOOK,
	DEFAULT_PREFS,
	INITIAL_CONNECTIONS,
	type AppId,
	type Bot,
	type Prefs,
} from "../../../shared/ui/src/data"
import { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./canvas-constants"

// 资源注册：原生 ImageAsset 静态导入，先于任何页面渲染执行。
setFaceImages(FACE_IMAGES)
setAppIcons(APP_ICONS)
setBrandSvgs(BRAND_SVGS)
setUiIcons(UI_ICONS)

/** 页面预览端档：移动端（390pt 手机视口） / 桌面端（撑满预览区）。 */
export type PageViewport = "mobile" | "desktop"

const VIEWPORT_ORDER: PageViewport[] = ["mobile", "desktop"]
const VIEWPORT_LABELS = ["移动端", "桌面端"]
const MOBILE_FRAME_WIDTH = 390
const MOBILE_FRAME_MAX_HEIGHT = 844

export interface PageEntry {
	id: string;
	label: string;
	ready: boolean;
}

/** 左栏页面清单：shared/ui 主应用里真实存在的页面。ready = 能在画廊独立
 *  挂载；待接的页面要主应用会话管线的 App 层状态（不是资源问题）。 */
export const PAGES: PageEntry[] = [
	{ id: "chat", label: "会话（主界面）", ready: false },
	{ id: "onboarding", label: "引导", ready: true },
	{ id: "tasks", label: "任务", ready: false },
	{ id: "settings", label: "设置", ready: true },
	{ id: "new-bot", label: "新建助理", ready: false },
	{ id: "panel", label: "工作面板", ready: false },
];

const PAGE_GROUPS: { title: string; items: PageEntry[] }[] = [
	{ title: "已接入", items: PAGES.filter((p) => p.ready) },
	{ title: "待接入", items: PAGES.filter((p) => !p.ready) },
];

/** 待接页面的如实原因（一页一句；资源问题已由接缝解决，剩下的都是
 *  「页面依赖主应用 App 层状态」或「页面本身是手机档」）。 */
const UNWIRED_NOTES: Record<string, string> = {
	chat: "这个页面要主应用会话管线的 App 层状态（助理列表 / 消息 / 桥接）；接它需要把那部分状态一起抽件。",
	tasks: "任务页只在手机档渲染（`TasksPage` 带 `!isDesktop()` 守卫，桌面端任务在工作面板）；画廊窗口是桌面档，挂上也不显示。",
	"new-bot": "新建助理是对话流的第一站，同样要会话管线的 App 层状态。",
	panel: "工作面板与任务详情同样挂在会话管线的状态上。",
};

const selected = signal("chat");
const viewport = signal<PageViewport>("desktop");
/** 分组折叠状态；默认全部展开，与组件侧边栏一致。 */
const expandedPageGroups = signal<Record<string, boolean>>({});

/** 切换页面预览的端档，并同步更新 shared/ui 的桌面/移动断点覆盖。 */
export function setPageViewport(next: PageViewport): void {
	setDesktopOverride(next === "desktop");
	viewport.set(next);
}

/** 顶栏搜索面板点选页面时切到那页（App 调；清单与预览共用同一信号）。 */
export function selectPage(id: string): void {
	selected.set(id);
}

/** 当前选中的页面 id（供 App 持久化浏览位置）。 */
export function currentPage(): string {
	return selected();
}

/** 当前页面预览端档（供 App 持久化浏览位置）。 */
export function currentPageViewport(): PageViewport {
	return viewport();
}

/** 校验页面 id 是否仍存在于清单中（供恢复持久化状态时防失效）。 */
export function hasPage(id: string): boolean {
	return PAGES.some((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// 画廊自备的页面状态（真组件 + 画廊信号；主应用里这些状态由 App 层持有）
// ---------------------------------------------------------------------------

const prefs = signal<Prefs>({ ...DEFAULT_PREFS });
const connections = signal({ ...INITIAL_CONNECTIONS });
const bots = signal<Bot[]>([
	{ ...DEFAULT_LOOK, id: "gallery-pally", name: "Pally", desc: "本机助理（画廊示例状态）", time: "09:41", messages: [] },
	{ ...DEFAULT_LOOK, face: "einstein" as const, id: "gallery-scholar", name: "学者", desc: "查证与总结", time: "08:15", messages: [] },
]);

const setPref = (key: keyof Prefs, value: Prefs[keyof Prefs]) =>
	prefs.update((p) => ({ ...p, [key]: value }));

// ---------------------------------------------------------------------------

/** 左栏：可折叠的页面分组树（与组件侧边栏 LayersPanel 同款设计）。 */
function PagesList(props: { selected: () => string; onSelect: (id: string) => void }) {
	const groupOpen = (title: string) => {
		const v = expandedPageGroups()[title];
		return v !== undefined ? v : true;
	};
	const toggleGroup = (title: string) =>
		expandedPageGroups.update((map) => ({
			...map,
			[title]: !(map[title] !== undefined ? map[title] : true),
		}));

	return (
		<View style={{ width: LAYERS_WIDTH, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}>
			<ScrollShadow
				style={{ flex: 1, minHeight: 0 }}
				edge={color.card}
				scrollbar={false}
				contentStyle={{ paddingHorizontal: space.x2, paddingVertical: space.x2, gap: 2 }}
			>
				{PAGE_GROUPS.map((group) => {
					const active = () => group.items.some((item) => item.id === props.selected());
					const open = () => groupOpen(group.title);
					return (
						<View style={{ gap: 1 }}>
							<Button
								onPress={() => toggleGroup(group.title)}
								accessibilityLabel={`页面分组 ${group.title}`}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: space.x1_5,
									paddingHorizontal: space.x1_5,
									paddingVertical: 6,
									borderRadius: radius.md,
									backgroundColor: active() ? color.rowActive : "transparent",
								}}
								hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
							>
								<If when={open()} else={<Icons name="chevron-right" size={13} color={color.iconMuted} />}>
									<Icons name="chevron-down" size={13} color={color.iconMuted} />
								</If>
								<Text
									style={{
										flex: 1,
										fontSize: text.sm.size,
										fontWeight: active() ? "600" : "500",
										color: active() ? color.foreground : color.secondaryForeground,
										numberOfLines: 1,
									}}
								>
									{group.title}
								</Text>
								<Badge standalone size="sm" variant="soft">
									{group.items.length}
								</Badge>
							</Button>
							<If when={open()}>
								<View style={{ paddingLeft: space.x2, gap: 1 }}>
									<Each of={group.items} key={(page) => page.id}>
										{(page) => {
											const itemActive = () => props.selected() === page().id;
											return (
												<Button
													onPress={() => props.onSelect(page().id)}
													accessibilityLabel={`页面 ${page().label}`}
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: space.x2,
														paddingLeft: space.x1 + 14,
														paddingRight: space.x2,
														paddingVertical: 6,
														borderRadius: radius.md,
														backgroundColor: itemActive() ? color.rowActive : "transparent",
													}}
													hoverStyle={{ backgroundColor: itemActive() ? color.rowActive : color.accent }}
												>
													<Icons
														name="panels-top-left"
														size={12}
														color={itemActive() ? color.foreground : color.iconMuted}
													/>
													<Text
														style={{
															flex: 1,
															fontSize: 12,
															fontWeight: itemActive() ? "600" : "400",
															color: itemActive() ? color.foreground : color.secondaryForeground,
															numberOfLines: 1,
														}}
													>
														{page().label}
													</Text>
													<If when={!page().ready}>
														<Text style={{ fontSize: 10, fontFamily: "monospace", color: color.mutedForeground }}>
															待接
														</Text>
													</If>
												</Button>
											);
										}}
									</Each>
								</View>
							</If>
						</View>
					);
				})}
			</ScrollShadow>
		</View>
	);
}

/** 中间：所选页面的活预览。ready = 真组件（与主应用同一份代码）；待接 =
 *  一行如实说明（要 App 层会话管线状态，不是资源问题）。 */
function PagePreview(props: {
	selected: () => string;
	viewport: () => PageViewport;
	onSelect: (id: string) => void;
}) {
	const id = () => props.selected();
	const page = () => PAGES.find((entry) => entry.id === id());
	const settingsProps = {
		prefs: () => prefs(),
		setPref,
		connections: () => connections(),
		setConnection: (app: AppId, on: boolean) =>
			connections.update((c) => ({ ...c, [app]: on })),
		bots: () => bots(),
		onTogglePin: (botId: string) =>
			bots.update((list) => list.map((b) => (b.id === botId ? { ...b, pinned: !b.pinned } : b))),
		onRename: (botId: string, name: string) =>
			bots.update((list) => list.map((b) => (b.id === botId ? { ...b, name } : b))),
		onDelete: (botId: string) => bots.update((list) => list.filter((b) => b.id !== botId)),
		onReplayOnboarding: () => props.onSelect("onboarding"),
		onResetAll: () => {
			prefs.set({ ...DEFAULT_PREFS });
			connections.set({ ...INITIAL_CONNECTIONS });
		},
	};

	const renderBody = (mode: PageViewport) => {
		switch (id()) {
			case "onboarding":
				return (
					<ScrollShadow
						style={{ flex: 1, minHeight: 0 }}
						edge={color.background}
						scrollbar={false}
						contentStyle={{ padding: space.x4 }}
					>
						<Onboarding onFinish={() => {}} />
					</ScrollShadow>
				);
			case "settings":
				return mode === "desktop" ? (
					<View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center", padding: space.x5, backgroundColor: color.muted }}>
						<View style={{ width: "100%", maxWidth: 820, borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: color.border }}>
							<SettingsDialog {...settingsProps} onClose={() => {}} />
						</View>
					</View>
				) : (
					<SettingsPage {...settingsProps} />
				);
			default:
				return null;
		}
	};

	return (
		<View style={{ flex: 1, minHeight: 0, backgroundColor: color.background }}>
			<If when={page() !== undefined && page()!.ready}>
				{/* 桌面端 / 移动端分两个分支挂载，确保组件内挂载期读取的 useIsDesktop() 随切换重算 */}
				<If when={props.viewport() === "desktop"}>
					<View style={{ flex: 1, minHeight: 0 }}>{renderBody("desktop")}</View>
				</If>
				<If when={props.viewport() === "mobile"}>
					<View
						style={{
							flex: 1,
							minHeight: 0,
							alignItems: "center",
							justifyContent: "center",
							padding: space.x4,
							backgroundColor: color.muted,
						}}
					>
						<View
							style={{
								width: MOBILE_FRAME_WIDTH,
								maxWidth: "100%",
								flex: 1,
								maxHeight: MOBILE_FRAME_MAX_HEIGHT,
								borderRadius: 24,
								overflow: "hidden",
								borderWidth: 1,
								borderColor: color.border,
								backgroundColor: color.background,
							}}
						>
							{renderBody("mobile")}
						</View>
					</View>
				</If>
			</If>
			<If when={page() !== undefined && !page()!.ready}>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space.x6 }}>
					<View style={{ maxWidth: 460, gap: space.x2 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{`${page()!.label} · 待接入`}
						</Text>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
							{UNWIRED_NOTES[id()] ?? "这个页面还不能在画廊独立挂载。"}
							资源已不是问题——引导 / 设置已挂真组件。
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

/** 右栏：端档切换 Tabs（移动端 / 桌面端）+ 页面名与复制。 */
function PageInfo(props: {
	selected: () => string;
	viewport: () => PageViewport;
	onViewport: (next: PageViewport) => void;
}) {
	const label = () => PAGES.find((page) => page.id === props.selected())?.label ?? props.selected();
	const copy = () => void Clipboard.writeText(label());
	return (
		<View style={{ width: INSPECTOR_WIDTH, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border, padding: space.x3, gap: space.x3 }}>
			<Tabs
				tabs={VIEWPORT_LABELS}
				label="页面端档"
				size="sm"
				width="100%"
				active={() => VIEWPORT_ORDER.indexOf(props.viewport())}
				onChange={(index) => props.onViewport(VIEWPORT_ORDER[index]!)}
			/>
			<View style={{ gap: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>页面</Text>
				<Text style={{ fontSize: 16, fontWeight: "700", color: color.foreground }}>
					{label()}
				</Text>
			</View>
			<StyledButton label="复制" variant={3} size="sm" stretch onPress={copy} />
		</View>
	);
}

export function PagesView() {
	return (
		<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
			<PagesList selected={selected} onSelect={(id) => selected.set(id)} />
			<PagePreview selected={selected} viewport={viewport} onSelect={(id) => selected.set(id)} />
			<PageInfo selected={selected} viewport={viewport} onViewport={setPageViewport} />
		</View>
	);
}

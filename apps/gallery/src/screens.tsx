// 「页面」标签 —— shared/ui 真组件的活预览（三栏壳与组件 / 架构标签同款）。
//
// **资源经接缝注入**：本模块顶部用生成物（`ui-assets.gen.ts`，data: URL）
// 向 asset-registry 注册头像 / 角标 / 品牌标，真组件照常渲染。跨 app 的
// 二进制资源进不了画廊 bundle（nsh：the files an app imports ship with it，
// 软链也被拒），但引擎支持 data: URL 图片（2026-11-18 真宿主实测）——接缝
// 与生成脚本见 `shared/ui/src/asset-registry.ts` 头注与本目录
// `scripts/gen-ui-assets.mjs`。
//
// 能独立挂载的页面已接真组件（**卡片一览 / 引导 / 设置 / 任务**），状态由
// 画廊自备（真组件 + 画廊信号，同一份代码）；要主应用**会话管线**状态的
// （**会话 / 新建助理 / 工作面板**）待接——那要 App 层状态一起抽件，不是
// 资源问题。

import { Clipboard, signal, Text, View } from "nsh"
import { Button } from "nsh/base"
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens"
import { StyledButton } from "../../../shared/components/src/kit/kit"
import { setAppIcons, setBrandSvgs, setFaceImages } from "../../../shared/ui/src/asset-registry"
import { APP_ICONS, BRAND_SVGS, FACE_IMAGES } from "./ui-assets.gen"
import CardsGallery from "../../../shared/ui/src/components/CardsGallery"
import Onboarding from "../../../shared/ui/src/components/Onboarding"
import { SettingsPage } from "../../../shared/ui/src/components/Settings"
import {
	DEFAULT_LOOK,
	DEFAULT_PREFS,
	INITIAL_CONNECTIONS,
	type Bot,
	type Prefs,
} from "../../../shared/ui/src/data"
import { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./canvas-constants"

// 资源注册：data: URL 形态（生成物），先于任何页面渲染执行。
setFaceImages(FACE_IMAGES)
setAppIcons(APP_ICONS)
setBrandSvgs(BRAND_SVGS)

/** 左栏页面清单：shared/ui 主应用里真实存在的页面。ready = 能在画廊独立
 *  挂载；待接的页面要主应用会话管线的 App 层状态（不是资源问题）。 */
export const PAGES: { id: string; label: string; ready: boolean }[] = [
	{ id: "chat", label: "会话（主界面）", ready: false },
	{ id: "onboarding", label: "引导", ready: true },
	{ id: "tasks", label: "任务", ready: false },
	{ id: "settings", label: "设置", ready: true },
	{ id: "new-bot", label: "新建助理", ready: false },
	{ id: "cards", label: "卡片一览", ready: true },
	{ id: "panel", label: "工作面板", ready: false },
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

/** 顶栏搜索面板点选页面时切到那页（App 调；清单与预览共用同一信号）。 */
export function selectPage(id: string): void {
	selected.set(id);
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

function PagesList(props: { selected: () => string; onSelect: (id: string) => void }) {
	return (
		<View style={{ width: LAYERS_WIDTH, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}>
			<View style={{ paddingHorizontal: space.x2, paddingTop: space.x3, paddingBottom: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>页面</Text>
			</View>
			<View style={{ paddingHorizontal: space.x2, paddingBottom: space.x3, gap: 1 }}>
				{PAGES.map((page) => {
					const active = () => props.selected() === page.id;
					return (
						<Button
							onPress={() => props.onSelect(page.id)}
							accessibilityLabel={`页面 ${page.label}`}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x2,
								paddingHorizontal: space.x2,
								paddingVertical: 6,
								borderRadius: radius.md,
								backgroundColor: active() ? color.rowActive : "transparent",
							}}
							hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
						>
							<Text
								style={{
									flex: 1,
									fontSize: 12,
									fontWeight: active() ? "600" : "400",
									color: active() ? color.foreground : color.mutedForeground,
									numberOfLines: 1,
								}}
							>
								{page.label}
							</Text>
							<If when={!page.ready}>
								<Text style={{ fontSize: 10, fontFamily: "monospace", color: color.mutedForeground }}>待接</Text>
							</If>
						</Button>
					);
				})}
			</View>
		</View>
	);
}

/** 中间：所选页面的活预览。ready = 真组件（与主应用同一份代码）；待接 =
 *  一行如实说明（要 App 层会话管线状态，不是资源问题）。 */
function PagePreview(props: { selected: () => string; onSelect: (id: string) => void }) {
	const id = () => props.selected();
	const page = () => PAGES.find((entry) => entry.id === id());
	const body = () => {
		switch (id()) {
			case "onboarding":
				return <Onboarding onFinish={() => {}} />;
			case "settings":
				return (
					<SettingsPage
						prefs={() => prefs()}
						setPref={setPref}
						connections={() => connections()}
						setConnection={(app, on) => connections.update((c) => ({ ...c, [app]: on }))}
						bots={() => bots()}
						onTogglePin={(id) =>
							bots.update((list) => list.map((b) => (b.id === id ? { ...b, pinned: !b.pinned } : b)))
						}
						onRename={(id, name) =>
							bots.update((list) => list.map((b) => (b.id === id ? { ...b, name } : b)))
						}
						onDelete={(id) => bots.update((list) => list.filter((b) => b.id !== id))}
						onReplayOnboarding={() => props.onSelect("onboarding")}
						onResetAll={() => {
							prefs.set({ ...DEFAULT_PREFS });
							connections.set({ ...INITIAL_CONNECTIONS });
						}}
					/>
				);
			case "cards":
				return <CardsGallery />;
			default:
				return null;
		}
	};
	return (
		<View style={{ flex: 1, minHeight: 0, backgroundColor: color.background }}>
			<If when={page() !== undefined && page()!.ready}>{body()}</If>
			<If when={page() !== undefined && !page()!.ready}>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space.x6 }}>
					<View style={{ maxWidth: 460, gap: space.x2 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{`${page()!.label} · 待接入`}
						</Text>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
						{UNWIRED_NOTES[id()] ?? "这个页面还不能在画廊独立挂载。"}
						资源已不是问题——真组件经 asset-registry 接缝注入 data: URL 资源，
						卡片一览 / 引导 / 设置已挂真组件。
					</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

/** 右栏：与检查器同款收敛口径——只给页面名与复制。 */
function PageInfo(props: { selected: () => string }) {
	const label = () => PAGES.find((page) => page.id === props.selected())?.label ?? props.selected();
	const copy = () => void Clipboard.writeText(label());
	return (
		<View style={{ width: INSPECTOR_WIDTH, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border, padding: space.x3, gap: space.x3 }}>
			<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>页面</Text>
			<Text style={{ fontSize: 16, fontWeight: "700", color: color.foreground }}>
				{label()}
			</Text>
			<StyledButton label="复制" variant={3} size="sm" stretch onPress={copy} />
		</View>
	);
}

export function PagesView() {
	return (
		<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
			<PagesList selected={selected} onSelect={(id) => selected.set(id)} />
			<PagePreview selected={selected} onSelect={(id) => selected.set(id)} />
			<PageInfo selected={selected} />
		</View>
	);
}

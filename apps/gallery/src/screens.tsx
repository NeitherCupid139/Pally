// 「页面」标签 —— 真实项目页面的活预览（2026-11-18 人工指示：不要自己搭版式）。
//
// **现状：中间预览被引擎边界整体挡住，暂无一个真页面能进画廊。**
// 想挂 shared/ui 的全部真组件（与主应用同一份代码，手搭的假版式已按人工指示
// 删除、不再回去），但两个硬事实叠在一起走不通：
//   ① nsh 打包器拒绝 app 目录外的二进制资源——「the files an app imports ship
//      with it」。真页面全部经 `Avatar.tsx` / `face-assets.ts` 引 26 个
//      png / svg / webp（组件本体是 TS，跨目录共享没问题，资源不行）；
//   ② 引擎不支持 data: URL 图片（实测 onLoad / onError 都不触发，探针钉死），
//      「资源转 TS 数据」这条仓库先例（gen-icons 的做法）走不通。
// 解锁三选一：nsh 加外部资源根（最干净）｜shared/ui 资源管道改造｜等引擎升级。
// 在那之前本页不给假版式占位——空着比错着强。
//
// 三栏壳与组件 / 架构标签同款：左栏页面清单（LAYERS_WIDTH）、中间活预览、
// 右栏（INSPECTOR_WIDTH）只给所选页面的名字与复制。

import { Clipboard, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./canvas-constants";

/** 左栏页面清单：shared/ui 主应用里真实存在的页面（引导 / 会话 / 任务 / 设置 /
 *  新建助理 / 卡片一览 / 工作面板）。全部待资源边界解除后逐页挂真组件
 *  （接线口径照 shared/ui/App.tsx）。 */
const PAGES: { id: string; label: string; ready: boolean }[] = [
	{ id: "chat", label: "会话（主界面）", ready: false },
	{ id: "onboarding", label: "引导", ready: false },
	{ id: "tasks", label: "任务", ready: false },
	{ id: "settings", label: "设置", ready: false },
	{ id: "new-bot", label: "新建助理", ready: false },
	{ id: "cards", label: "卡片一览", ready: false },
	{ id: "panel", label: "工作面板", ready: false },
];

const selected = signal("chat");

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
			<Button
				onPress={copy}
				accessibilityLabel="复制页面"
				style={{
					alignItems: "center",
					paddingVertical: space.x1_5,
					paddingHorizontal: space.x2,
					borderRadius: radius.md,
					backgroundColor: color.secondary,
					borderWidth: 1,
					borderColor: color.border,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Text style={{ fontSize: 12, color: color.secondaryForeground }}>复制</Text>
			</Button>
		</View>
	);
}

/** 中间：所选页面的活预览。全部页面都过不了资源边界，这里只给受阻说明，
 *  不放任何手搭版式（人工指示：不要自己生成）。 */
function PagePreview(props: { selected: () => string }) {
	const id = () => props.selected();
	const page = () => PAGES.find((entry) => entry.id === id());
	return (
		<View style={{ flex: 1, minHeight: 0, backgroundColor: color.background }}>
			<If when={page() !== undefined && !page()!.ready}>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space.x6 }}>
					<View style={{ maxWidth: 460, gap: space.x2 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{`${page()!.label} · 待接入`}
						</Text>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
							这个页面的真组件（shared/ui，与主应用同一份代码）经 Avatar / face-assets 引了
							二进制资源，而 nsh 打包器不允许 app 目录外的资源、引擎又不支持 data: URL 图片
							（两个限制都已实测钉死）。解锁前这里不放手搭版式。
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

export function PagesView() {
	return (
		<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
			<PagesList selected={selected} onSelect={(id) => selected.set(id)} />
			<PagePreview selected={selected} />
			<PageInfo selected={selected} />
		</View>
	);
}

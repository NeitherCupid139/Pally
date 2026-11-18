// 画布 —— Figma 式的无限平移 / 缩放舞台，带选中 / 抓手两种工具。
//
// 结构（自底向上）：
//   点阵背景 `<Canvas>`（固定视口、读 viewport 信号重绘）
//   → 空白底板（选中档：拖出**框选**虚线框，松手选中相交帧、原地点空清空选中）
//   → surface（transform = 平移 + 缩放，`box-none` 让帧间空隙落到底板）
//      └ 组件帧（标签 + 活示例；选中 = 蓝框；卡片帧宽随三端档）
//   → 框选矩形（视口坐标，pointerEvents none）
//   → 抓手覆盖层（抓手档才挂载：整块抓取拖拽平移，帧不响应点击）
//
// 交互：滚轮平移、ctrl/⌘+滚轮以光标为锚缩放、选中档空白拖拽=框选、抓手档
// 任意拖拽=平移、点帧选中。定位（居中某帧 / 适配页面）用 `ViewRef.measure()`
// ——它返回未应用 transform 的 surface 坐标，正好喂给 viewport 反算。

import { Canvas, PanResponder, Text, View, computed, effect, signal, type CanvasRenderingContext2D, type Signal, type ViewRef } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { CATEGORY_NAV, navItemOf, type NavGroup, type NavItem } from "./nav";
import { DEMOS } from "./demos";
import { demoStore, playgroundOf } from "./playground";
import { cardSlotWidth, galleryDeviceSize, isCardPage } from "./card-size";
import { CanvasToolbar } from "./CanvasToolbar";
import { zoomAt, type CanvasTool, type Viewport } from "./canvas-base";
import { SELECTION, MIN_SCALE, MAX_SCALE } from "./canvas-constants";

// 共享件住在叶子模块（canvas-base / canvas-constants），这里转发旧入口，
// App / 测试从 Canvas 拿的习惯不变。
export { zoomAt, zoomPercent } from "./canvas-base";
export { SELECTION, MIN_SCALE, MAX_SCALE } from "./canvas-constants";
export type { CanvasTool, Viewport } from "./canvas-base";

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

// ---------------------------------------------------------------------------
// 帧宽规则
// ---------------------------------------------------------------------------

/** 宽件默认走 680（表格 / 日历 / 图表 / 全文排版这类横向内容）。 */
const WIDE_IDS: ReadonlySet<string> = new Set([
	"kit-table", "kit-calendar", "kit-range-calendar", "kit-chart", "markdown", "icons",
	"kit-color-picker", "kit-map", "kit-form", "kit-list-box", "kit-combo-box",
	"kit-autocomplete", "kit-typography", "kit-pagination", "kit-scroll-shadow",
	"kit-accordion", "kit-thinking", "kit-taskrows", "kit-input-otp", "kit-input-group",
	"action-node",
]);

const MOBILE_WIDTH = 402;

/** 帧的默认宽：卡片帧随三端档（移动端 / 平板 / 电脑），移动形态固定手机宽，
 *  宽件 680，其余 420。 */
export function frameWidth(id: string): number {
	if (isCardPage(id)) return cardSlotWidth(galleryDeviceSize());
	if (id.startsWith("m-")) return MOBILE_WIDTH;
	if (WIDE_IDS.has(id)) return 680;
	return 420;
}

/** 画布布局常量：surface 内边距与标题块高度（帧的 surface 坐标换算用）。 */
const SURFACE_PADDING_X = 72;
const SURFACE_PADDING_TOP = 56;
const SURFACE_TITLE_HEIGHT = 28;
const SURFACE_TITLE_GAP = 28;
const FRAME_GAP = 36;

// ---------------------------------------------------------------------------
// 画布
// ---------------------------------------------------------------------------

export interface CanvasProps {
	/** 当前页（分类组）。 */
	page: () => NavGroup;
	/** 选中帧的 id 集合（空 = 无选中；框选可多选）。 */
	selected: () => string[];
	onSelect: (ids: string[]) => void;
	/** 当前工具：select = 点选 / 框选，hand = 抓手平移。 */
	tool: () => CanvasTool;
	onTool: (tool: CanvasTool) => void;
	/** 聚焦的组件 id（"" = 正常铺开画布）；聚焦时只渲染这一个组件的
	 *  「活实例 + 全部形态」单页。 */
	focused: () => string;
	onCloseFocus: () => void;
	/** 帧在画布行内的水平对齐（检查器「布局」三钮写它；垂直恒顶对齐）。 */
	rowJustify: () => string;
	/** 视口（App 持有，底部工具条的缩放钮同写它）。 */
	viewport: Signal<Viewport>;
	/** 每帧实测尺寸（框选 / 居中 / 适配用）。 */
	sizes: Signal<Record<string, { origin: { x: number; y: number }; size: { width: number; height: number } }>>;
	/** 帧实例底色覆盖（检查器「背景」写：只有 bg 一个键）。 */
	frameStyles: Signal<Record<string, { bg?: string }>>;
	/** 定位请求：图层选中组件时让它带 token 自增，画布居中该帧。 */
	focus: Signal<{ id: string; token: number } | null>;
	/** 画布给宿主的动作（适配页面等）。 */
	api: { fit?: () => void };
}

/** 拍平页面条目（含子项）。 */
function flattenItems(group: NavGroup): NavItem[] {
	const out: NavItem[] = [];
	const walk = (list: NavItem[]) => {
		for (const item of list) {
			out.push(item);
			if (item.children) walk(item.children);
		}
	};
	walk(group.items);
	return out;
}

export function CanvasStage(props: CanvasProps) {
	// ---- 状态 ----
	const canvasSize = signal({ width: 0, height: 0 });
	const frameRefs = new Map<string, ViewRef>();
	const surfaceRef = signal<ViewRef | null>(null);
	const rowOrigin = signal({ x: SURFACE_PADDING_X, y: SURFACE_PADDING_TOP + SURFACE_TITLE_HEIGHT + SURFACE_TITLE_GAP });
	const marquee = signal<{ x: number; y: number; w: number; h: number } | null>(null);
	const panning = signal(false);
	const panStart = { x: 0, y: 0 };
	const marqueeStart = { x: 0, y: 0 };
	const handStart = { x: 0, y: 0 };
	const focusToken = { last: 0 };

	/** 当前页条目：聚焦时只有那一个组件。（要放最前——下面的 computed 创建即求值） */
	const items = () => {
		const focusId = props.focused();
		if (focusId) {
			const item = navItemOf(focusId);
			return item ? [item] : [];
		}
		return flattenItems(props.page());
	};

	// 帧宽与 surface 行宽（按页面最宽帧自适应列数）。
	const widths = () => {
		const map: Record<string, number> = {};
		for (const item of items()) {
			map[item.id] = frameWidth(item.id);
		}
		return map;
	};
	const columns = computed(() => {
		const list = Object.values(widths());
		const widest = Math.max(280, ...list);
		return Math.max(1, Math.floor(1600 / (widest + FRAME_GAP)));
	});
	const surfaceWidth = computed(() => {
		const list = Object.values(widths());
		const widest = Math.max(280, ...list);
		return columns() * widest + (columns() - 1) * FRAME_GAP;
	});

	const hasCards = () => items().some((item) => isCardPage(item.id));

	/** 缩放意图：以画布中心为锚（底部工具条调它）。 */
	const zoomBy = (factor: number) => {
		const c = canvasSize();
		props.viewport.set(zoomAt(props.viewport(), c.width / 2, c.height / 2, props.viewport().scale * factor));
	};

	// ---- 行为 ----
	const select = (ids: string[]) => props.onSelect(ids);

	/** 画布区域尺寸变化 → 首次自动适配，让打开就是「整页尽收」。
	 *  适配允许比滚轮缩放下限更小（Figma 的 fit 会把长页完整塞进来）。 */
	let autoFitted = false;
	const fit = () => {
		const ref = surfaceRef();
		const c = canvasSize();
		if (!ref || c.width === 0) return;
		void ref.measure().then((m) => {
			if (!m) return;
			const pad = 72;
			const scale = Math.max(
				0.05,
				Math.min((c.width - pad * 2) / m.bounds.size.width, (c.height - pad * 2) / m.bounds.size.height, 1),
			);
			props.viewport.set({
				x: (c.width - m.bounds.size.width * scale) / 2,
				y: Math.max(40, (c.height - m.bounds.size.height * scale) / 2),
				scale,
			});
		});
	};
	props.api.fit = fit;

	/** 图层 / ⌘K 选中组件 → 画布居中该帧（token 防重放）。 */
	effect(() => {
		const req = props.focus();
		if (!req || req.token === focusToken.last) return;
		focusToken.last = req.token;
		const ref = frameRefs.get(req.id);
		const c = canvasSize();
		if (!ref || c.width === 0) return;
		void ref.measure().then((m) => {
			if (!m) return;
			const v = props.viewport();
			props.viewport.set({
				x: c.width / 2 - v.scale * (m.pagePosition.x + m.bounds.size.width / 2),
				y: c.height / 2 - v.scale * (m.pagePosition.y + m.bounds.size.height / 2),
				scale: v.scale,
			});
		});
	});

	// 首帧与窗口变化：还没适配过（或尺寸从 0 就绪）时适配一次。
	effect(() => {
		const size = canvasSize();
		if (!autoFitted && size.width > 0) {
			autoFitted = true;
			fit();
		}
	});

	// 进出聚焦 → 重新适配（聚焦页只有单个组件的大幅面）。
	let lastFocused = "";
	effect(() => {
		const focusId = props.focused();
		if (focusId !== lastFocused) {
			lastFocused = focusId;
			setTimeout(fit, 60);
		}
	});

	// ---- 空白底板（选中档 = 框选） ----
	const marqueePan = PanResponder.create({
		onStartShouldSetPanResponder: () => props.tool() === "select",
		onMoveShouldSetPanResponder: () => props.tool() === "select",
		onPanResponderGrant: (e) => {
			marqueeStart.x = e.locationX;
			marqueeStart.y = e.locationY;
			marquee.set({ x: e.locationX, y: e.locationY, w: 0, h: 0 });
		},
		onPanResponderMove: (e) => {
			const x0 = marqueeStart.x;
			const y0 = marqueeStart.y;
			marquee.set({
				x: Math.min(x0, e.locationX),
				y: Math.min(y0, e.locationY),
				w: Math.abs(e.locationX - x0),
				h: Math.abs(e.locationY - y0),
			});
		},
		onPanResponderRelease: (_e, g) => {
			const rect = marquee();
			marquee.set(null);
			// 原地点空 = 清空选中；拖出框 = 选中相交帧（视口坐标 → 表面坐标）
			if (!rect || (Math.abs(g.dx) < 4 && Math.abs(g.dy) < 4)) {
				select([]);
				return;
			}
			const v = props.viewport();
			const sx0 = (rect.x - v.x) / v.scale;
			const sy0 = (rect.y - v.y) / v.scale;
			const sx1 = (rect.x + rect.w - v.x) / v.scale;
			const sy1 = (rect.y + rect.h - v.y) / v.scale;
			const ro = rowOrigin();
			const ids: string[] = [];
			for (const [id, b] of Object.entries(props.sizes())) {
				const bx = ro.x + b.origin.x;
				const by = ro.y + b.origin.y;
				if (bx < sx1 && bx + b.size.width > sx0 && by < sy1 && by + b.size.height > sy0) ids.push(id);
			}
			select(ids);
		},
		onPanResponderTerminate: () => marquee.set(null),
	});

	// ---- 抓手覆盖层（抓手档挂载，抓取一切拖拽做平移） ----
	const handPan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: () => {
			const v = props.viewport();
			handStart.x = v.x;
			handStart.y = v.y;
			panning.set(true);
		},
		onPanResponderMove: (_e, g) => {
			props.viewport.set({
				x: handStart.x + g.dx,
				y: handStart.y + g.dy,
				scale: props.viewport().scale,
			});
		},
		onPanResponderRelease: () => panning.set(false),
		onPanResponderTerminate: () => panning.set(false),
	});

	// 滚轮：ctrl / ⌘ 缩放（以光标为锚），否则平移。
	const onWheel = (e: { delta: { x: number; y: number }; deltaMode: "points" | "lines"; modifiers: { control: boolean; platform: boolean }; position: { x: number; y: number } }) => {
		const k = e.deltaMode === "lines" ? 16 : 1;
		const dx = e.delta.x * k;
		const dy = e.delta.y * k;
		const v = props.viewport();
		if (e.modifiers.control || e.modifiers.platform) {
			const factor = dy > 0 ? 0.9 : dy < 0 ? 1.1 : 1;
			props.viewport.set(zoomAt(v, e.position.x, e.position.y, v.scale * factor));
		} else {
			props.viewport.set({ x: v.x - dx, y: v.y - dy, scale: v.scale });
		}
	};

	// ---- 点阵背景 ----
	const drawGrid = (cx: CanvasRenderingContext2D, size: { width: number; height: number }) => {
		const v = props.viewport();
		cx.fillStyle = "rgba(23,23,23,0.08)";
		const spacing = v.scale < 0.5 ? 32 : 24;
		const ox = ((v.x % spacing) + spacing) % spacing;
		const oy = ((v.y % spacing) + spacing) % spacing;
		for (let x = ox; x < size.width; x += spacing) {
			for (let y = oy; y < size.height; y += spacing) {
				cx.beginPath();
				cx.arc(x, y, 1, 0, Math.PI * 2);
				cx.fill();
			}
		}
	};

	// ---- 帧 ----
	const Frame = (item: NavItem) => {
		const id = item.id;
		const focused = () => props.focused() === id;
		const w = () => (focused() ? 680 : widths()[id] ?? 420);
	const isSelected = () => props.selected().includes(id);
	const override = () => props.frameStyles()[id];
	const playground = playgroundOf(id);
		const content = () => {
			// 聚焦页：活实例（可调属性）在上，全部形态（各变体展示）在下
			if (props.focused()) {
				const demo = DEMOS[id];
				return (
					<View style={{ gap: space.x4 }}>
						<If when={!!playground}>{playground ? playground.render(demoStore(id, playground.defaults)) : null}</If>
						<If when={!!demo}>
							<View style={{ gap: space.x2 }}>
								<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: color.mutedForeground }}>
									全部形态
								</Text>
								{demo ? demo() : null}
							</View>
						</If>
					</View>
				);
			}
			if (playground) return playground.render(demoStore(id, playground.defaults));
			const demo = DEMOS[id];
			return demo ? demo() : (
				<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>暂无示例</Text>
			);
		};
		return (
			<View
				ref={(ref) => {
					if (ref) frameRefs.set(id, ref);
					else frameRefs.delete(id);
				}}
				onLayout={({ bounds }) =>
					props.sizes.update((map) => ({ ...map, [id]: { origin: bounds.origin, size: bounds.size } }))
				}
				onTouchStart={() => select([id])}
				style={{ width: w(), gap: 6 }}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
					<Text
						style={{
							fontSize: 11,
							fontWeight: "600",
							color: isSelected() ? SELECTION : color.foreground,
						}}
					>
						{item.label}
					</Text>
					<Text
						style={{
							fontSize: 10,
							fontFamily: "monospace",
							color: isSelected() ? SELECTION : color.mutedForeground,
						}}
					>
						{id}
					</Text>
				</View>
				<View
					style={{
						position: "relative",
						borderWidth: 1,
						borderColor: isSelected() ? SELECTION : color.border,
						borderRadius: 12,
						backgroundColor: override()?.bg ?? color.popover,
						padding: space.x4,
					}}
					hoverStyle={{ borderColor: isSelected() ? SELECTION : "rgba(13,153,255,0.4)" }}
				>
					{content()}
				</View>
			</View>
		);
	};

	const marqueeRect = () => marquee();

	return (
		<View
			onLayout={({ bounds }) => canvasSize.set({ width: bounds.size.width, height: bounds.size.height })}
			onWheel={onWheel}
			style={{
				flex: 1,
				backgroundColor: color.background,
				overflow: "hidden",
				cursor: props.tool() === "hand" ? (panning() ? "grabbing" : "grab") : "default",
			}}
		>
			{/* 点阵背景：固定视口，随平移缩放只挪相位 */}
			<Canvas
				style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}
				draw={drawGrid}
			/>
			{/* 空白底板：选中档拖出框选 */}
			<View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} {...marqueePan.panHandlers} />
			{/* surface：平移 + 缩放 */}
			<View
				ref={(ref) => surfaceRef.set(ref ?? null)}
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					transform: [
						{ translateX: props.viewport().x },
						{ translateY: props.viewport().y },
						{ scale: props.viewport().scale },
					],
					transformOrigin: "0 0",
					pointerEvents: "box-none",
				}}
			>
				<View
					onLayout={({ bounds }) => rowOrigin.set({ x: bounds.origin.x, y: bounds.origin.y })}
					style={{
						width: surfaceWidth(),
						paddingTop: SURFACE_PADDING_TOP,
						paddingBottom: 96,
						paddingLeft: SURFACE_PADDING_X,
						paddingRight: SURFACE_PADDING_X,
						gap: SURFACE_TITLE_GAP,
						pointerEvents: "box-none",
					}}
				>
				<View style={{ height: SURFACE_TITLE_HEIGHT, pointerEvents: "box-none" }}>
					<Text style={{ fontSize: text.lg.size, fontWeight: "700", color: color.foreground }}>
						<If
							when={props.focused() !== ""}
							else={`${props.page().title} · ${items().length}`}
						>
							{`${navItemOf(props.focused())?.label ?? props.focused()} · 单组件页`}
						</If>
					</Text>
				</View>
						<View
							style={{
								flexDirection: "row",
								flexWrap: "wrap",
								gap: FRAME_GAP,
								alignItems: "flex-start",
								justifyContent: props.rowJustify() as "flex-start" | "center" | "flex-end",
								pointerEvents: "box-none",
							}}
						>
						{items().map((item) => (
							Frame(item)
						))}
					</View>
				</View>
			</View>
			{/* 框选矩形（视口坐标） */}
			<If when={marqueeRect() !== null}>
				<View
					style={{
						position: "absolute",
						left: marqueeRect()!.x,
						top: marqueeRect()!.y,
						width: marqueeRect()!.w,
						height: marqueeRect()!.h,
						borderWidth: 1,
						borderStyle: "dashed",
						borderColor: SELECTION,
						backgroundColor: "rgba(13,153,255,0.08)",
						pointerEvents: "none",
					}}
				/>
			</If>
			{/* 抓手覆盖层：抓取一切拖拽做平移 */}
			<If when={props.tool() === "hand"}>
				<View
					style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, cursor: panning() ? "grabbing" : "grab" }}
					{...handPan.panHandlers}
				/>
			</If>
			{/* 底部浮动工具条（渲染在抓手覆盖层之后，抓手档下仍可点） */}
			<CanvasToolbar
				tool={props.tool}
				onTool={props.onTool}
				viewport={props.viewport}
				onZoom={zoomBy}
				onFit={fit}
				hasCards={hasCards}
				focused={props.focused}
				focusedLabel={() => navItemOf(props.focused())?.label ?? props.focused()}
				onCloseFocus={() => props.onCloseFocus()}
			/>
		</View>
	);
}

/** 页面标题（工具栏 / 面板共用）。 */
export function pageOf(title: string): NavGroup {
	return CATEGORY_NAV.find((group) => group.title === title) ?? CATEGORY_NAV[0]!;
}

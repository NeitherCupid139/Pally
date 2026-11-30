// CategoryPicker —— 弹出式多行胶囊分类选择器（默认普通按钮，点击展开彩色图标分类云）。
//
// 视觉与交互规格（对照参考图与人工指示）：
// - 默认态：一颗普通按钮（展示当前所选分类图标与名称）；不提供「新建分类」功能；
// - 点击按钮后：展开多行居中排布的纯白圆角分类胶囊（#FFFFFF、borderRadius 999、柔和浮影），
//   每颗胶囊左侧为高辨识度彩色矢量图标（Design 画笔环 / Marketing 橙色扩音器 / Bug 红色甲虫 /
//   Tag 灰蓝吊牌等）+ 分类名称，**不带右侧关闭 `×` 图标**；
// - 展开时各胶囊按序号错峰弹性浮出；点选任一分类后更新选中项并收起回普通按钮。

import {
	Canvas,
	Overlay,
	Path2D,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type ViewRef,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, StyledButton, T } from "./kit";
import {
	FOCUS_RING,
	MOTION_FEEDBACK,
	TDuration,
	TEase,
	createExitPresence,
} from "./motion";
import { space, text } from "./tokens";

export type CategoryGlyphKind =
	| "design"
	| "marketing"
	| "bug"
	| "tag"
	| "all"
	| "system"
	| "cn_life"
	| "docs"
	| "dev"
	| "biz";

export interface CategoryOption<T extends string = string> {
	id: T;
	label: string;
	/** 内置彩色矢量图标类型（精确复刻参考图 Design / Marketing / Bug / Tag 等）。 */
	glyph?: CategoryGlyphKind;
	/** 图标主色（用于 tag 等可换色图标）。 */
	color?: string;
	/** 可选的 lucide 图标兜底。 */
	icon?: IconsName;
}

export interface CategoryPickerProps<T extends string = string> {
	options: readonly CategoryOption<T>[];
	value: () => T;
	onChange: (next: T) => void;
	/** 触发按钮前缀文案（如 "分类"，不传则直接显示当前分类名）。 */
	buttonPrefix?: string;
	/** 初始是否展开（默认 false，即默认是一个普通按钮）。 */
	defaultOpen?: boolean;
	/** 选完一项后是否自动收起回普通按钮（默认 true）。 */
	closeOnSelect?: boolean;
	/** 对齐方式（默认 "start" 左对齐按钮、分类云居中展开；画廊演示可传 "center"）。 */
	align?: "start" | "center";
}

/** 绘制 18×18 彩色分类图标（严格复刻参考图的 Design / Marketing / Bug / Tag 及应用分类标）。 */
function drawCategoryGlyph(
	kind: CategoryGlyphKind,
	customColor: string | undefined,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 18, h / 18);

	switch (kind) {
		case "design":
		case "docs": {
			// 参考图 Design：紫蓝圆环 + 斜向钢笔尖与底部弧轨
			const col = customColor ?? "#6366F1";
			cx.strokeStyle = col;
			cx.lineWidth = 1.45;
			cx.lineCap = "round";
			cx.lineJoin = "round";

			cx.beginPath();
			cx.arc(9, 9, 6.4, 0.35, Math.PI * 1.78);
			cx.stroke();

			// 斜向笔身
			const nib = new Path2D();
			nib.moveTo(13.2, 3.4);
			nib.lineTo(14.8, 5.0);
			nib.lineTo(8.8, 11.0);
			nib.lineTo(6.6, 11.4);
			nib.lineTo(7.0, 9.2);
			nib.closePath();
			cx.stroke(nib);

			// 底部双轨余韵弧线
			cx.lineWidth = 1.1;
			cx.beginPath();
			cx.arc(9, 9.4, 4.6, Math.PI * 0.22, Math.PI * 0.78);
			cx.stroke();
			break;
		}

		case "marketing":
		case "cn_life": {
			// 参考图 Marketing：亮橙实心扩音喇叭
			const col = customColor ?? "#F97316";
			cx.fillStyle = col;

			// 后部圆尾
			cx.beginPath();
			cx.arc(3.4, 9.0, 1.8, Math.PI * 0.5, Math.PI * 1.5);
			cx.lineTo(5.2, 7.2);
			cx.lineTo(5.2, 10.8);
			cx.closePath();
			cx.fill();

			// 锥形主喇叭筒
			const cone = new Path2D();
			cone.moveTo(6.2, 7.0);
			cone.lineTo(13.4, 3.6);
			cone.quadraticCurveTo(14.6, 3.1, 14.6, 4.4);
			cone.lineTo(14.6, 13.6);
			cone.quadraticCurveTo(14.6, 14.9, 13.4, 14.4);
			cone.lineTo(6.2, 11.0);
			cone.closePath();
			cx.fill(cone);

			// 下方握把
			const grip = new Path2D();
			grip.moveTo(6.4, 11.4);
			grip.lineTo(8.5, 12.2);
			grip.lineTo(7.8, 15.0);
			grip.quadraticCurveTo(7.5, 15.8, 6.6, 15.5);
			grip.quadraticCurveTo(5.8, 15.2, 6.0, 14.3);
			grip.closePath();
			cx.fill(grip);
			break;
		}

		case "bug":
		case "dev": {
			// 参考图 Bug：亮红实心甲虫（圆头 + 触角 + 六足 + 背缝）
			const col = customColor ?? "#EF4444";
			cx.fillStyle = col;
			cx.strokeStyle = col;
			cx.lineCap = "round";

			// 触角
			cx.lineWidth = 1.3;
			cx.beginPath();
			cx.moveTo(7.5, 4.4);
			cx.lineTo(5.8, 2.5);
			cx.moveTo(10.5, 4.4);
			cx.lineTo(12.2, 2.5);
			cx.stroke();

			// 头部半圆
			cx.beginPath();
			cx.arc(9, 5.4, 2.2, Math.PI, 0);
			cx.fill();

			// 虫身椭圆
			cx.beginPath();
			cx.arc(9, 10.2, 3.9, 0, Math.PI * 2);
			cx.fill();

			// 左右各三足
			cx.lineWidth = 1.45;
			for (const y of [7.6, 10.2, 12.6]) {
				cx.beginPath();
				cx.moveTo(5.4, y);
				cx.lineTo(2.8, y === 7.6 ? y - 0.8 : y === 12.6 ? y + 0.8 : y);
				cx.moveTo(12.6, y);
				cx.lineTo(15.2, y === 7.6 ? y - 0.8 : y === 12.6 ? y + 0.8 : y);
				cx.stroke();
			}

			// 背部白细中缝
			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 1.0;
			cx.beginPath();
			cx.moveTo(9, 6.4);
			cx.lineTo(9, 14.2);
			cx.stroke();
			break;
		}

		case "system": {
			// 蓝青色圆润信封标
			const col = customColor ?? "#0284C7";
			cx.fillStyle = col;
			const env = new Path2D();
			env.moveTo(3.5, 4.5);
			env.lineTo(14.5, 4.5);
			env.quadraticCurveTo(16, 4.5, 16, 6.0);
			env.lineTo(16, 12.5);
			env.quadraticCurveTo(16, 14, 14.5, 14);
			env.lineTo(3.5, 14);
			env.quadraticCurveTo(2, 14, 2, 12.5);
			env.lineTo(2, 6.0);
			env.quadraticCurveTo(2, 4.5, 3.5, 4.5);
			env.closePath();
			cx.fill(env);

			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 1.4;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(3.8, 6.3);
			cx.lineTo(9, 10.1);
			cx.lineTo(14.2, 6.3);
			cx.stroke();
			break;
		}

		case "all": {
			// 亮蓝四角星芒标
			const col = customColor ?? "#2563EB";
			cx.fillStyle = col;
			const star = new Path2D();
			star.moveTo(9, 1.8);
			star.quadraticCurveTo(10.2, 7.6, 16.2, 9.0);
			star.quadraticCurveTo(10.2, 10.4, 9, 16.2);
			star.quadraticCurveTo(7.8, 10.4, 1.8, 9.0);
			star.quadraticCurveTo(7.8, 7.6, 9, 1.8);
			star.closePath();
			cx.fill(star);
			break;
		}

		case "biz":
		case "tag":
		default: {
			// 参考图 v4 / v3 / v2：灰蓝实心斜吊牌 + 白色圆孔
			const col = customColor ?? "#647490";
			cx.fillStyle = col;
			const tag = new Path2D();
			tag.moveTo(8.8, 2.4);
			tag.lineTo(14.2, 2.4);
			tag.quadraticCurveTo(15.6, 2.4, 15.6, 3.8);
			tag.lineTo(15.6, 9.2);
			tag.quadraticCurveTo(15.6, 10.1, 14.9, 10.8);
			tag.lineTo(9.8, 15.9);
			tag.quadraticCurveTo(8.5, 17.2, 7.2, 15.9);
			tag.lineTo(2.1, 10.8);
			tag.quadraticCurveTo(0.8, 9.5, 2.1, 8.2);
			tag.lineTo(7.2, 3.1);
			tag.quadraticCurveTo(7.9, 2.4, 8.8, 2.4);
			tag.closePath();
			cx.fill(tag);

			// 吊牌右上白孔
			cx.fillStyle = "#FFFFFF";
			cx.beginPath();
			cx.arc(12.2, 5.8, 1.35, 0, Math.PI * 2);
			cx.fill();
			break;
		}
	}

	cx.restore();
}

function CategoryGlyph(props: { option: () => CategoryOption }) {
	return (
		<View style={{ width: 18, height: 18, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
			{props.option().glyph || !props.option().icon ? (
				<Canvas
					style={{ width: 18, height: 18 }}
					draw={(cx, size) =>
						drawCategoryGlyph(
							props.option().glyph ?? "tag",
							props.option().color,
							cx,
							size,
						)
					}
				/>
			) : (
				<Icons
					name={props.option().icon!}
					size={16}
					color={props.option().color ?? "#647490"}
				/>
			)}
		</View>
	);
}

/** 错峰弹性浮出的多行胶囊分类云（供 CategoryVeil 与 CategoryPicker 浮层共用）。 */
function CategoryCloud<T extends string = string>(props: {
	options: readonly CategoryOption<T>[];
	value: () => T;
	onSelect: (next: T) => void;
	/** 触发一次入场错峰动画（默认 true）。 */
	animateOnMount?: boolean;
}) {
	/** 键盘：方向键漫游，可打印字符按分类名前缀跳转，Enter 选中。 */
	const activeId = signal<string | null>(props.value());
	let typeBuffer = "";
	let lastTypeAt = 0;
	const moveFocus = (delta: number) => {
		const n = props.options.length;
		if (n === 0) return;
		const pos = props.options.findIndex((opt) => opt.id === activeId());
		const next = pos < 0 ? (delta > 0 ? 0 : n - 1) : ((pos + delta) % n + n) % n;
		activeId.set(props.options[next]!.id);
	};
	const typePrefix = (key: string) => {
		if (Array.from(key).length !== 1) return;
		const now = Date.now();
		if (now - lastTypeAt > 500) typeBuffer = "";
		lastTypeAt = now;
		const q = `${typeBuffer}${key}`.trim().toLowerCase();
		if (!q) return;
		const hit = props.options.find((opt) => opt.label.trim().toLowerCase().startsWith(q));
		if (hit) {
			typeBuffer = q;
			activeId.set(hit.id);
			return;
		}
		const single = key.trim().toLowerCase();
		typeBuffer = single;
		const retry = props.options.find((opt) => opt.label.trim().toLowerCase().startsWith(single));
		if (retry) activeId.set(retry.id);
	};
	const still = reduceMotion();
	const scales = props.options.map(() =>
		createAnimatedValue(still || props.animateOnMount === false ? 1 : 0.84),
	);
	const offsets = props.options.map(() =>
		createAnimatedValue(still || props.animateOnMount === false ? 0 : 8),
	);
	const alphas = props.options.map(() =>
		createAnimatedValue(still || props.animateOnMount === false ? 1 : 0),
	);
	const timers = new Set<ReturnType<typeof setTimeout>>();

	const clearTimers = () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
	};

	effect(() => {
		if (!still && props.animateOnMount !== false) {
			props.options.forEach((_, i) => {
				const delay = i * 24;
				const run = () => {
					scales[i]!.set(0.84);
					offsets[i]!.set(8);
					alphas[i]!.set(0);
					void scales[i]!.spring(1, { stiffness: 320, damping: 22 });
					void offsets[i]!.spring(0, { stiffness: 320, damping: 24 });
					void alphas[i]!.timing(1, { duration: 160, easing: TEase.smoothOut });
				};
				if (delay <= 0) {
					run();
				} else {
					const id = setTimeout(() => {
						timers.delete(id);
						run();
					}, delay);
					timers.add(id);
				}
			});
		}
		return () => {
			clearTimers();
			for (const s of scales) void s.stop();
			for (const o of offsets) void o.stop();
			for (const a of alphas) void a.stop();
		};
	});

	return (
		<View
			focusable
			onKeyDown={(event: any) => {
				if (event.key === "Enter" || event.key === " ") {
					const id = activeId();
					if (id) props.onSelect(id as T);
					return;
				}
				if (event.key === "ArrowRight" || event.key === "Right") {
					moveFocus(1);
					return;
				}
				if (event.key === "ArrowLeft" || event.key === "Left") {
					moveFocus(-1);
					return;
				}
				if (event.key === "Home" && props.options.length > 0) {
					activeId.set(props.options[0]!.id);
					return;
				}
				if (event.key === "End" && props.options.length > 0) {
					activeId.set(props.options[props.options.length - 1]!.id);
					return;
				}
				typePrefix(event.key);
			}}
			style={{
				width: "100%",
				flexDirection: "row",
				flexWrap: "wrap",
				alignItems: "center",
				justifyContent: "center",
				gap: 8,
				rowGap: 8,
				paddingVertical: 4,
				paddingHorizontal: 2,
			}}
		>
			{props.options.map((opt, idx) => {
				const active = () => props.value() === opt.id;
				return (
					<View
						style={{
							opacity: alphas[idx]!,
							transform: [
								{ translateY: offsets[idx]! },
								{ scale: scales[idx]! },
							],
						}}
					>
						<Button
							accessibilityLabel={opt.label}
							onPress={() => {
								activeId.set(opt.id);
								props.onSelect(opt.id);
							}}
							style={{
								height: 36,
								paddingHorizontal: 14,
								borderRadius: 999,
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "center",
								gap: 7,
								backgroundColor: "#FFFFFF",
								borderWidth: 1,
								borderColor: active()
									? "rgba(4, 133, 247, 0.42)"
									: "rgba(0, 0, 0, 0.05)",
								boxShadow: active()
									? "0 4px 12px -2px rgba(4, 133, 247, 0.16), 0 0 0 1px rgba(4, 133, 247, 0.20)"
									: "0 2px 10px -2px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.03)",
								...MOTION_FEEDBACK,
							}}
							hoverStyle={{
								backgroundColor: "#FAFAFC",
								borderColor: active()
									? "rgba(4, 133, 247, 0.52)"
									: "rgba(0, 0, 0, 0.12)",
							}}
							activeStyle={{
								transform: [{ scale: 0.96 }],
							}}
							focusStyle={{ boxShadow: FOCUS_RING }}
						>
							<CategoryGlyph option={() => opt} />
							<Text
								style={{
									fontSize: 13,
									lineHeight: 17,
									fontWeight: active() ? "700" : "600",
									color: active() ? "#0485F7" : "#18181B",
								}}
							>
								{opt.label}
							</Text>
						</Button>
					</View>
				);
			})}
		</View>
	);
}

/** 分类按钮触发器（仅展示当前所选分类图标与名称，配合 CategoryVeil 使用）。 */
export function CategoryTriggerButton<T extends string = string>(props: {
	options: readonly CategoryOption<T>[];
	value: () => T;
	open?: () => boolean;
	buttonPrefix?: string;
	onPress: () => void;
}) {
	const currentOption = (): CategoryOption<T> =>
		props.options.find((o) => o.id === props.value()) ?? props.options[0]!;
	const label = () =>
		props.buttonPrefix
			? `${props.buttonPrefix} · ${currentOption().label}`
			: currentOption().label;
	return (
		<StyledButton
			label={label}
			variant={props.open?.() ? 1 : 2}
			size="sm"
			lead={<CategoryGlyph option={currentOption} />}
			onPress={props.onPress}
		/>
	);
}

/** 薄雾遮罩面板本体（供 CategoryVeil 与 CategoryPicker 共用，保证边缘渐隐与动效一致）。 */
function CategoryVeilSurface<T extends string = string>(props: {
	options: readonly CategoryOption<T>[];
	value: () => T;
	onSelect: (next: T) => void;
	exiting?: () => boolean;
	style?: ViewStyle;
}) {
	const panelMotion = createMotion({
		enter: {
			keyframes: { opacity: [0, 1], translateY: [-8, 0] },
			duration: TDuration.slow,
			easing: TEase.smoothOut,
		},
	});
	let wasExiting = false;
	effect(() => {
		const exiting = props.exiting?.() ?? false;
		if (exiting) {
			wasExiting = true;
			void panelMotion.play({
				keyframes: { opacity: [1, 0], translateY: [0, -6] },
				duration: TDuration.quick,
				easing: TEase.smoothOut,
			});
		} else if (wasExiting) {
			wasExiting = false;
			void panelMotion.play({
				keyframes: { opacity: [0, 1], translateY: [-8, 0] },
				duration: TDuration.slow,
				easing: TEase.smoothOut,
			});
		}
	});

	return (
		<View
			style={[
				{
					paddingHorizontal: 16,
					maskImage:
						"linear-gradient(to right, transparent 0%, rgba(0,0,0,1) 10%, rgba(0,0,0,1) 90%, transparent 100%)",
				},
				props.style ?? {},
				panelMotion.style,
			]}
		>
			<View
				style={{
					width: "100%",
					borderBottomLeftRadius: 18,
					borderBottomRightRadius: 18,
					overflow: "hidden",
				}}
			>
				{/* 上下渐变只铺在空白带里，分类胶囊本身保持清晰不被遮掉。 */}
				<View
					style={{
						height: 16,
						backgroundImage:
							"linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(255,255,255,0.97) 100%)",
					}}
				/>
				<View
					style={{
						backgroundImage:
							"linear-gradient(to bottom, rgba(255,255,255,0.97) 0%, rgba(255,255,255,0.92) 72%, rgba(255,255,255,0.84) 100%)",
					}}
				>
					<CategoryCloud
						options={props.options}
						value={props.value}
						onSelect={props.onSelect}
					/>
				</View>
				<View
					style={{
						height: 24,
						backgroundImage:
							"linear-gradient(to bottom, rgba(255,255,255,0.84) 0%, rgba(255,255,255,0) 100%)",
					}}
				/>
			</View>
		</View>
	);
}

/** 像历史记录按钮一样的薄雾遮罩分类浮层：遮罩只覆盖到分类选项高度，点击外部即收起。 */
export function CategoryVeil<T extends string = string>(props: {
	options: readonly CategoryOption<T>[];
	value: () => T;
	onChange: (next: T) => void;
	onClose: () => void;
	exiting?: () => boolean;
	/** 顶部留白（避开顶栏搜索/分类行，默认 44）。 */
	topOffset?: number;
}) {
	return (
		<View
			style={{
				position: "absolute",
				top: 0,
				right: 0,
				bottom: 0,
				left: 0,
				zIndex: 15,
				overflow: "hidden",
			}}
		>
			<View
				role="button"
				accessibilityLabel="收起分类"
				onPress={props.onClose}
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					backgroundColor: "transparent",
				}}
			/>
			<CategoryVeilSurface
				options={props.options}
				value={props.value}
				exiting={props.exiting}
				style={{
					position: "absolute",
					top: props.topOffset ?? 44,
					right: 0,
					left: 0,
				}}
				onSelect={(id) => {
					props.onChange(id);
					props.onClose();
				}}
			/>
		</View>
	);
}

export function CategoryPicker<T extends string = string>(props: CategoryPickerProps<T>) {
	const open = signal(props.defaultOpen ?? false);
	const triggerRef = signal<ViewRef | null>(null);
	let lastAnchor: ViewRef | null = null;
	const anchor = () => {
		const node = triggerRef();
		if (node) lastAnchor = node;
		return node ?? lastAnchor;
	};
	const presence = createExitPresence(() => open() && !!triggerRef(), { duration: TDuration.quick });
	const close = () => open.set(false);
	const alignCenter = () => props.align === "center";

	return (
		<View
			style={{
				alignSelf: alignCenter() ? "center" : "flex-start",
			}}
		>
			<View
				ref={(node) => triggerRef.set(node)}
				style={{ alignSelf: "flex-start" }}
			>
				<CategoryTriggerButton
					options={props.options}
					value={props.value}
					open={open}
					buttonPrefix={props.buttonPrefix}
					onPress={() => open.update((v) => !v)}
				/>
			</View>
			<If when={presence.mounted()}>
				<Overlay
					anchor={anchor() as any}
					placement="bottom"
					align={alignCenter() ? "center" : "start"}
					offset={0}
					margin={8}
					onPressOutside={close}
					onCancel={close}
					style={{ width: 360, maxWidth: "92%"  as any}}
				>
					<CategoryVeilSurface
						options={props.options}
						value={props.value}
						exiting={presence.exiting}
						onSelect={(id) => {
							props.onChange(id);
							if (props.closeOnSelect !== false) {
								close();
							}
						}}
					/>
				</Overlay>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 画廊演示（CategoryPickerDemo）
// ---------------------------------------------------------------------------

const GALLERY_TAG_OPTIONS: readonly CategoryOption[] = [
	{ id: "design", label: "Design", glyph: "design", color: "#6366F1" },
	{ id: "marketing", label: "Marketing", glyph: "marketing", color: "#F97316" },
	{ id: "bug", label: "Bug", glyph: "bug", color: "#EF4444" },
	{ id: "v4", label: "v4", glyph: "tag", color: "#647490" },
	{ id: "v3", label: "v3", glyph: "tag", color: "#647490" },
	{ id: "v2", label: "v2", glyph: "tag", color: "#647490" },
];

const GALLERY_APP_CATEGORIES: readonly CategoryOption[] = [
	{ id: "all", label: "全部", glyph: "all", color: "#2563EB" },
	{ id: "system", label: "本机与邮件", glyph: "system", color: "#0284C7" },
	{ id: "cn_life", label: "国内生活", glyph: "cn_life", color: "#F97316" },
	{ id: "docs", label: "文档协作", glyph: "docs", color: "#6366F1" },
	{ id: "dev", label: "研发工具", glyph: "dev", color: "#EF4444" },
	{ id: "biz", label: "商业与全球", glyph: "biz", color: "#647490" },
];

export function CategoryPickerDemo() {
	const pickedTag = signal("v4");
	const pickedAppCat = signal("all");

	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="默认态（普通按钮，点击展开分类胶囊云）">
				<View style={{ width: "100%", maxWidth: 380, alignItems: "center", gap: space.x3 }}>
					<CategoryPicker
						options={GALLERY_TAG_OPTIONS}
						value={() => pickedTag()}
						onChange={(id) => pickedTag.set(id)}
						align="center"
					/>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						{`当前分类：${GALLERY_TAG_OPTIONS.find((o) => o.id === pickedTag())?.label ?? pickedTag()}`}
					</Text>
				</View>
			</DemoBlock>

			<DemoBlock title="右侧栏「应用」分类选择器">
				<View style={{ width: "100%", maxWidth: 360, gap: space.x3 }}>
					<CategoryPicker
						options={GALLERY_APP_CATEGORIES}
						value={() => pickedAppCat()}
						onChange={(id) => pickedAppCat.set(id)}
					/>
				</View>
			</DemoBlock>
		</View>
	);
}

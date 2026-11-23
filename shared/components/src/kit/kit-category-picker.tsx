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
	Path2D,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type ViewRef,
} from "nsh";
import { Button } from "nsh/base";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, StyledButton, T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK, SPRING_SNAPPY, TEase } from "./motion";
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

export function CategoryPicker<T extends string = string>(props: CategoryPickerProps<T>) {
	const open = signal(props.defaultOpen ?? false);
	const still = reduceMotion();
	let cloudRef: ViewRef | null = null;

	const scales = props.options.map(() => createAnimatedValue(props.defaultOpen ? 1 : 0.86));
	const offsets = props.options.map(() => createAnimatedValue(props.defaultOpen ? 0 : 8));
	const alphas = props.options.map(() => createAnimatedValue(props.defaultOpen ? 1 : 0));
	const timers = new Set<ReturnType<typeof setTimeout>>();

	const clearTimers = () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
	};

	effect(() => () => {
		clearTimers();
		for (const s of scales) void s.stop();
		for (const o of offsets) void o.stop();
		for (const a of alphas) void a.stop();
	});

	const playExpand = (nextOpen: boolean) => {
		clearTimers();
		if (!still) {
			cloudRef?.animateLayout({ type: "spring", ...SPRING_SNAPPY });
		}
		open.set(nextOpen);

		if (still) {
			props.options.forEach((_, i) => {
				scales[i]!.set(nextOpen ? 1 : 0.86);
				offsets[i]!.set(nextOpen ? 0 : 8);
				alphas[i]!.set(nextOpen ? 1 : 0);
			});
			return;
		}

		props.options.forEach((_, i) => {
			const delay = nextOpen ? i * 26 : 0;
			const run = () => {
				if (nextOpen) {
					scales[i]!.set(0.84);
					offsets[i]!.set(8);
					alphas[i]!.set(0);
					void scales[i]!.spring(1, { stiffness: 320, damping: 22 });
					void offsets[i]!.spring(0, { stiffness: 320, damping: 24 });
					void alphas[i]!.timing(1, { duration: 160, easing: TEase.smoothOut });
				} else {
					void scales[i]!.timing(0.88, { duration: 120, easing: TEase.smoothOut });
					void offsets[i]!.timing(6, { duration: 120, easing: TEase.smoothOut });
					void alphas[i]!.timing(0, { duration: 110, easing: TEase.smoothOut });
				}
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
	};

	const currentOption = (): CategoryOption<T> =>
		props.options.find((o) => o.id === props.value()) ?? props.options[0]!;

	const triggerLabel = () =>
		props.buttonPrefix
			? `${props.buttonPrefix} · ${currentOption().label}`
			: currentOption().label;

	const alignCenter = () => props.align === "center";

	return (
		<View
			ref={(node) => {
				cloudRef = node;
			}}
			style={{
				width: "100%",
				alignItems: alignCenter() ? "center" : "flex-start",
				gap: open() ? 10 : 0,
			}}
		>
			{/* 展开态：多行居中胶囊分类云（无 × 关闭按钮、无新建分类） */}
			<If when={open()}>
				<View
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
										props.onChange(opt.id);
										if (props.closeOnSelect !== false && open()) {
											playExpand(false);
										}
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
			</If>

			{/* 默认普通按钮：点击展开 / 收起分类云（不创建新分类） */}
			<StyledButton
				label={triggerLabel}
				variant={open() ? 1 : 2}
				size="sm"
				lead={<CategoryGlyph option={currentOption} />}
				onPress={() => playExpand(!open())}
			/>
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
						buttonPrefix="分类"
					/>
				</View>
			</DemoBlock>
		</View>
	);
}

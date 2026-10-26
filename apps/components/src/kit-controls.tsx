// 套件 · 其余控件 —— Slider / Autocomplete / ComboBox / ScrollShadow /
// PressableFeedback。
//
// 视觉规格：Slider（对照 HeroUI v3 slider.css）——轨 h 20 圆角 10 default 底、
// 填充 accent（左缘原点 scaleX）、拇指=28px 触摸盒内 24×16 白胶囊（accent 环
// + field 影，拖动缩 0.9）、两端各留 12px 让拇指悬出、填充触及哪端哪端的
// 12px 条染 accent（= 其 border-s/e-accent）；label/output 14 medium（output
// 右对齐、disabled 随轨变暗）。**PanResponder 真拖拽**（locationX/Y → 步进
// 取整 → onChange），视觉由动画值驱动 transform（style 派生值会冻结，动画值
// 是 NSH 的连续驱动通道）；**填充/帽/拇指必须 pointerEvents "none"**——
// locationX/Y 是「手指落下的视图」内坐标，否则按在拇指上 target=拇指盒，
// 换算恒 ≈0 拖不动（2026-10-26 人工报）。
// Autocomplete / ComboBox = 字段框 + 下拉建议浮层（自绘）。ScrollShadow =
// 渐隐滚动区：四向渐隐随滚动显隐（onLayout+onScroll → effect → 动画值绑
// 渐变层 opacity），visibility 可强制、onVisibilityChange 汇报。PressableFeedback = 按下缩放反馈的卡片。

import { Input, Scroll, Text, View, effect, signal, type JSX, type YNode } from "nsh";
import { createAnimatedValue, type AnimatedValue } from "nsh/animated";
import { PanResponder } from "nsh/gesture";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { Chip } from "./kit-display";
import { FieldDescription, FieldLabel, SearchField } from "./kit-forms";

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Slider（对照 HeroUI v3 slider.css）：轨 h 20 圆角 10 default 底、填充
 *  accent、拇指=28px 盒内 24×16 白胶囊（accent 环 + field 影、拖动 scale
 *  0.9）。几何同 HeroUI 的 border 方案：内容区两端各内缩 12（拇指悬出行），
 *  填充在内容区内、**触及哪端哪端的 12px 条染 accent**（= 其 border-s/e-accent：
 *  单值 > min 即染起点，区间起点=min 且有长度才染，到 max 染终点）。
 *  交互 = PanResponder 真拖拽（点轨道/拇指即拖），值经 onChange 上抛；
 *  视觉由动画值驱动（填充=左缘/底缘原点 scale，区间另加位移；拇指=位移），
 *  外部值与轨道尺寸变化经 effect 重同步。填充/帽/拇指全部 `pointerEvents
 *  "none"`——locationX/Y 是「手指落下的视图」内坐标，按在拇指上时 target
 *  会是拇指盒（0..28），换算恒 ≈0 → 拖不动（2026-10-26 人工报），遮住后
 *  target 恒为轨道，按下与拖动同口径。 */
function Slider(props: {
	value: () => number | number[];
	onChange?: (next: number | number[]) => void;
	minValue?: number;
	maxValue?: number;
	step?: number;
	disabled?: boolean;
	vertical?: boolean;
	label?: string;
	/** Output 值格式化（默认 `${v}`；区间以 " – " 连接）。 */
	format?: (value: number) => string;
	/** 横向宽 / 纵向高（默认横 320 / 纵 256）。 */
	extent?: number;
}) {
	const min = props.minValue ?? 0;
	const max = props.maxValue ?? 100;
	const step = props.step && props.step > 0 ? props.step : 1;
	const vertical = props.vertical === true;
	const fmt = props.format ?? ((v: number) => `${v}`);
	/** 轨道内容区长（横向 W-24 / 纵向 H-24），onLayout 测得。 */
	const span = signal(0);
	const thumbA = createAnimatedValue(0);
	const thumbB = createAnimatedValue(0);
	const fillShift = createAnimatedValue(0);
	const fillScale = createAnimatedValue(0);
	const dragging = signal(-1);
	const active = signal(0);

	const values = () => {
		const v = props.value();
		return Array.isArray(v) ? v : [v];
	};
	const fracs = (vs: number[]) => vs.map((v) => clamp01((v - min) / (max - min)));
	const setAnims = (fr: number[]) => {
		const s = span();
		thumbA.set(12 + fr[0] * s - 14);
		if (fr.length > 1) thumbB.set(12 + fr[1] * s - 14);
		// 纵向填充自底向上长，位移取负（原点在底缘）。
		fillShift.set((vertical ? -1 : 1) * (fr.length > 1 ? fr[0] * s : 0));
		fillScale.set(fr.length > 1 ? fr[1] - fr[0] : fr[0]);
	};
	// 外部值 / 轨道尺寸变化 → 重同步动画值（两个都读，谁变都重跑）。
	effect(() => {
		if (span() > 0) setAnims(fracs(values()));
	});

	const apply = (index: number, fraction: number) => {
		const snapped = Math.min(
			max,
			Math.max(min, Math.round((min + fraction * (max - min)) / step) * step),
		);
		const vs = values();
		if (vs.length > 1) {
			const other = vs[1 - index];
			const lo = index === 0 ? Math.min(snapped, other) : other;
			const hi = index === 0 ? other : Math.max(snapped, other);
			props.onChange?.([lo, hi]);
			setAnims(fracs([lo, hi]));
		} else {
			props.onChange?.(snapped);
			setAnims(fracs([snapped]));
		}
	};

	const panResponder = PanResponder.create({
		onStartShouldSetPanResponder: () => !props.disabled,
		onMoveShouldSetPanResponder: () => !props.disabled,
		onPanResponderGrant: (e) => {
			const s = span();
			if (props.disabled || s <= 0) return;
			const pos = vertical ? e.locationY : e.locationX;
			const vs = values();
			let index = 0;
			if (vs.length > 1) {
				const at = pos - 12;
				const fr = fracs(vs);
				index = Math.abs(at - fr[1] * s) < Math.abs(at - fr[0] * s) ? 1 : 0;
			}
			active.set(index);
			dragging.set(index);
			apply(index, clamp01((pos - 12) / s));
		},
		onPanResponderMove: (e) => {
			const s = span();
			if (props.disabled || dragging() < 0 || s <= 0) return;
			const pos = vertical ? e.locationY : e.locationX;
			apply(active(), clamp01((pos - 12) / s));
		},
		onPanResponderRelease: () => dragging.set(-1),
		onPanResponderTerminate: () => dragging.set(-1),
	});

	const outputText = () => values().map(fmt).join(" – ");
	// 帽=填充触到的端条（对照 data-fill-start / data-fill-end）：单值 > min
	// 即染起点；区间起点=min 且有长度才染；任一形态到 max 染终点。
	const fillAtStart = () => {
		const vs = values();
		return vs.length > 1 ? vs[0] === min && vs[1] > vs[0] : vs[0] > min;
	};
	const fillAtEnd = () => values()[values().length - 1] >= max;
	const dim = props.disabled ? 0.5 : 1;
	const thumb = (anim: AnimatedValue, index: number) => (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				...(vertical
					? { left: 0, right: 0, top: 0, height: 28 }
					: { left: 0, top: 0, bottom: 0, width: 28 }),
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 10,
				backgroundColor: T.accent,
				transform: [vertical ? { translateY: anim } : { translateX: anim }],
			}}
		>
			<If
				when={dragging() === index}
				else={
					<View
						style={{
							width: vertical ? 16 : 24,
							height: vertical ? 24 : 16,
							borderRadius: 8,
							backgroundColor: T.accentFg,
							boxShadow: TShadow.field,
						}}
					/>
				}
			>
				<View
					style={{
						width: vertical ? 16 : 24,
						height: vertical ? 24 : 16,
						borderRadius: 8,
						backgroundColor: T.accentFg,
						boxShadow: TShadow.field,
						transform: [{ scale: 0.9 }],
					}}
				/>
			</If>
		</View>
	);
	const capStart = vertical ? (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				bottom: 0,
				height: 12,
				backgroundColor: T.accent,
				borderBottomLeftRadius: 10,
				borderBottomRightRadius: 10,
			}}
		/>
	) : (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				bottom: 0,
				width: 12,
				backgroundColor: T.accent,
				borderTopLeftRadius: 10,
				borderBottomLeftRadius: 10,
			}}
		/>
	);
	const capEnd = vertical ? (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				top: 0,
				height: 12,
				backgroundColor: T.accent,
				borderTopLeftRadius: 10,
				borderTopRightRadius: 10,
			}}
		/>
	) : (
		<View
			pointerEvents="none"
			style={{
				position: "absolute",
				right: 0,
				top: 0,
				bottom: 0,
				width: 12,
				backgroundColor: T.accent,
				borderTopRightRadius: 10,
				borderBottomRightRadius: 10,
			}}
		/>
	);
	const track = (
		<View
			{...panResponder.panHandlers}
			onLayout={(bounds) => span.set((vertical ? bounds.size.height : bounds.size.width) - 24)}
			style={{
				position: "relative",
				...(vertical ? { width: 20, flex: 1 } : { width: "100%", height: 20 }),
				borderRadius: 10,
				backgroundColor: T.defaultBg,
				opacity: dim,
			}}
		>
			<View
				pointerEvents="none"
				style={{
					position: "absolute",
					...(vertical
						? { left: 0, right: 0, top: 12, bottom: 12 }
						: { left: 12, right: 12, top: 0, bottom: 0 }),
					backgroundColor: T.accent,
					transformOrigin: vertical ? "center bottom" : "left center",
					transform: vertical
						? [{ translateY: fillShift }, { scaleY: fillScale }]
						: [{ translateX: fillShift }, { scaleX: fillScale }],
				}}
			/>
			<If when={fillAtStart()}>{capStart}</If>
			<If when={fillAtEnd()}>{capEnd}</If>
			{thumb(thumbA, 0)}
			<If when={values().length > 1}>{thumb(thumbB, 1)}</If>
		</View>
	);
	if (vertical) {
		return (
			<View style={{ height: props.extent ?? 256, gap: space.x2, alignItems: "center" }}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground, opacity: dim }}>
					{outputText()}
				</Text>
				{track}
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.label}
				</Text>
			</View>
		);
	}
	return (
		<View style={{ gap: space.x1, width: props.extent ?? 320, alignSelf: "flex-start" }}>
			<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.label}
				</Text>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground, opacity: dim }}>
					{outputText()}
				</Text>
			</View>
			{track}
		</View>
	);
}

function SliderDemo() {
	// onChange 的联合类型适配到各自的信号（单选 / 区间在演示里是已知档）。
	const asSingle = (set: (v: number) => void) => (next: number | number[]) =>
		set(Array.isArray(next) ? next[0] : next);
	const asRange = (set: (v: number[]) => void) => (next: number | number[]) =>
		set(Array.isArray(next) ? next : [next]);
	const volume = signal(30);
	const muted = signal(30);
	const verticalVolume = signal(30);
	const price = signal([100, 500]);
	const controlled = signal(25);
	const usd = signal(60);
	const range = signal([25, 75]);
	const usdFormat = (v: number) => `$${v}`;
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Usage">
				<Slider value={() => volume()} onChange={asSingle(volume.set)} label="Volume" />
			</DemoBlock>
			<DemoBlock title="Disabled">
				<Slider disabled value={() => muted()} onChange={asSingle(muted.set)} label="Volume" />
			</DemoBlock>
			<DemoBlock title="Vertical">
				<View style={{ alignItems: "center" }}>
					<Slider
						vertical
						value={() => verticalVolume()}
						onChange={asSingle(verticalVolume.set)}
						label="Volume"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Range">
				<Slider
					value={() => price()}
					onChange={asRange(price.set)}
					label="Price Range"
					minValue={0}
					maxValue={1000}
					step={50}
					format={usdFormat}
				/>
			</DemoBlock>
			<DemoBlock title="Controlled Value">
				<View style={{ gap: space.x4 }}>
					<Slider value={() => controlled()} onChange={asSingle(controlled.set)} label="Volume" />
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Current value: ${controlled()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Value Formatting">
				<Slider value={() => usd()} onChange={asSingle(usd.set)} label="Price" format={usdFormat} />
			</DemoBlock>
			<DemoBlock title="Custom Output">
				<Slider value={() => range()} onChange={asRange(range.set)} label="Range" />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Autocomplete / ComboBox
// ---------------------------------------------------------------------------

const FRUITS = ["Apple", "Banana", "Cherry", "Mango", "Pineapple", "Watermelon"];

/** 建议浮层：白卡 + 条目 hover 灰 + 选中 accent-soft。 */
function SuggestPopover(props: {
	items: string[];
	picked: () => string;
	onPick: (item: string) => void;
	width?: number;
}) {
	return (
		<View
			style={{
				width: props.width ?? 288,
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
				padding: space.x1,
			}}
		>
			{props.items.map((item) => (
				<Button
					onPress={() => props.onPick(item)}
					accessibilityLabel={item}
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x2,
						minHeight: 32,
						paddingHorizontal: space.x3,
						borderRadius: 8,
						backgroundColor: props.picked() === item ? T.accentSoft : "transparent",
					}}
					hoverStyle={{ backgroundColor: props.picked() === item ? T.accentSoft : T.defaultBg }}
				>
					<Text
						style={{
							flex: 1,
							fontSize: text.sm.size,
							color: props.picked() === item ? T.accentSoftFg : T.foreground,
						}}
					>
						{item}
					</Text>
					<If when={props.picked() === item}>
						<Icon name="check" size={16} color={T.accent} />
					</If>
				</Button>
			))}
		</View>
	);
}

/** Autocomplete 弹层内容的一节（同 Select：节内条目无间距、平铺由外层 4px
 *  gap 分隔；分隔线 94% 居中）。 */
type AutocompleteItem = { id: string; label: string; disabled?: boolean };
type AutocompleteSection =
	| { kind: "section"; header?: string; items: AutocompleteItem[] }
	| { kind: "separator" };

/** 平铺条目 → 无标题单节。 */
const acFlat = (items: AutocompleteItem[]): AutocompleteSection[] => [{ kind: "section", items }];

const AC_FOCUS_RING = `inset 0 0 0 2px ${T.accent}`;

/** Autocomplete（对照 HeroUI v3 autocomplete.css）：触发器=字段规格（同
 *  Select——min-h 36、圆角 12、右缘留 28、primary 白底 field 影 / secondary
 *  default 底；单选=文本、多选=可移除 Tag（Chip sm））；清空钮 20×20（无值
 *  占位，清全部选中）；弹层=白底圆角 24 + overlay 影、**p 0 顶 8**，内嵌
 *  SearchField（secondary 灰底，px 12 py 4）+ listbox（p 6、max-h 320 滚动、
 *  条目同 Select、分隔线 94%）；过滤=不区分大小写 contains，滤空节自动收，
 *  全空时空态居中（前景 60%）；单选选中即收起、多选保持展开。浮层由
 *  `KitPopover`（层 1 Overlay）承载：不跨块压盖、点外部 / ESC / 再按触发器
 *  收起；面板宽随触发器（stretch 按所在容器传 panelWidth 定值）。 */
function Autocomplete(props: {
	sections: AutocompleteSection[];
	selected: () => Set<string>;
	onToggle?: (id: string) => void;
	placeholder?: string;
	multiple?: boolean;
	secondary?: boolean;
	stretch?: boolean;
	width?: number;
	/** 面板宽（锚定 Overlay 不继承触发器宽；stretch 时按所在容器给定值）。 */
	panelWidth?: number;
	disabled?: boolean;
	searchPlaceholder?: string;
	/** 自定义指示图标（lucide 名）；默认 chevron-down 16。 */
	indicator?: string;
	indicatorSize?: number;
	/** 受控开合（Controlled Open State）；不传自持。 */
	open?: () => boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const ownOpen = signal(false);
	const anchorNode = signal<YNode | null>(null);
	const isOpen = () => (props.open ? props.open() : ownOpen());
	const setOpen = (next: boolean) => {
		ownOpen.set(next);
		props.onOpenChange?.(next);
	};
	const query = signal("");
	const items = () => {
		const out: AutocompleteItem[] = [];
		for (const section of props.sections) {
			if (section.kind === "section") out.push(...section.items);
		}
		return out;
	};
	const matches = (label: string) => label.toLowerCase().includes(query().trim().toLowerCase());
	const labels = () =>
		items()
			.filter((item) => props.selected().has(item.id))
			.map((item) => item.label);
	const hasValue = () => labels().length > 0;
	const clear = () => {
		for (const item of items()) {
			if (props.selected().has(item.id)) props.onToggle?.(item.id);
		}
	};
	const visible = () => {
		const sections = props.sections
			.map((section) =>
				section.kind === "separator"
					? section
					: {
							kind: "section" as const,
							header: section.header,
							items: section.items.filter((item) => matches(item.label)),
						},
			)
			.filter((section) => section.kind === "separator" || section.items.length > 0);
		// 滤空的节会留下首尾 / 连续分隔线，清一遍。
		return sections.filter((section, index) => {
			if (section.kind !== "separator") return true;
			const prev = sections[index - 1];
			const next = sections[index + 1];
			return prev !== undefined && next !== undefined && prev.kind === "section" && next.kind === "section";
		});
	};
	const itemCount = () =>
		visible().reduce((count, section) => count + (section.kind === "section" ? section.items.length : 0), 0);
	const indicatorName = props.indicator ?? "chevron-down";
	const indicatorSize = props.indicatorSize ?? 16;
	const itemRow = (item: AutocompleteItem) => (
		<Button
			onPress={
				item.disabled
					? () => {}
					: () => {
							props.onToggle?.(item.id);
							if (!props.multiple) setOpen(false);
						}
			}
			disabled={item.disabled}
			disabledStyle={{ opacity: 0.5 }}
			accessibilityLabel={item.label}
			style={{
				flexDirection: "row",
				alignItems: "center",
				minHeight: 36,
				paddingLeft: space.x2_5,
				paddingRight: 28,
				paddingVertical: space.x1_5,
				borderRadius: 16,
			}}
			hoverStyle={item.disabled ? {} : { backgroundColor: T.defaultBg }}
			activeStyle={item.disabled ? undefined : { transform: [{ scale: 0.98 }] }}
		>
			<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{item.label}</Text>
			<If when={props.selected().has(item.id)}>
				<View
					style={{
						position: "absolute",
						right: 8,
						top: 0,
						bottom: 0,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Icon name="check" size={10} color={T.foreground} weight={3} />
				</View>
			</If>
		</Button>
	);
	return (
		// 包壳 View 兼作 Overlay 的锚点（ref 存信号）——面板随它定位与滚动移动。
		<View
			ref={(node) => anchorNode.set(node)}
			style={{ alignSelf: props.stretch ? "stretch" : "flex-start" }}
		>
			<Button
				onPress={props.disabled ? () => {} : () => setOpen(!isOpen())}
				disabled={props.disabled}
				disabledStyle={{ opacity: 0.5 }}
				accessibilityLabel="Autocomplete"
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					minHeight: 36,
					width: props.stretch ? "100%" : (props.width ?? 256),
					paddingLeft: space.x3,
					paddingRight: 28,
					borderRadius: 12,
					backgroundColor: props.secondary ? T.defaultBg : T.surface,
					boxShadow: props.secondary ? undefined : TShadow.field,
				}}
				hoverStyle={
					props.disabled
						? {}
						: { backgroundColor: props.secondary ? T.defaultHover : "#fafafa" }
				}
				focusStyle={{ boxShadow: AC_FOCUS_RING }}
			>
				<If
					when={props.multiple === true}
					else={
						<If
							when={hasValue()}
							else={
								<Text style={{ flex: 1, fontSize: text.sm.size, color: T.muted }}>
									{props.placeholder ?? "Select an item"}
								</Text>
							}
						>
							<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>
								{labels().join(", ")}
							</Text>
						</If>
					}
				>
					<If
						when={hasValue()}
						else={
							<Text style={{ flex: 1, fontSize: text.sm.size, color: T.muted }}>
								{props.placeholder ?? "Select items"}
							</Text>
						}
					>
						<View style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", gap: space.x1 }}>
							{items()
								.filter((item) => props.selected().has(item.id))
								.map((item) => (
									<Chip size="sm" closable onClose={() => props.onToggle?.(item.id)}>
										{item.label}
									</Chip>
								))}
						</View>
					</If>
				</If>
				<If when={hasValue()} else={<View style={{ width: 20, height: 20 }} />}>
					<Button
						onPress={clear}
						accessibilityLabel="Clear selection"
						style={{
							width: 20,
							height: 20,
							alignItems: "center",
							justifyContent: "center",
							borderRadius: 12,
						}}
						hoverStyle={{ backgroundColor: T.defaultHover }}
						activeStyle={{ transform: [{ scale: 0.93 }] }}
					>
						<Icon name="x" size={14} color={T.muted} />
					</Button>
				</If>
				<View
					style={{
						position: "absolute",
						right: 8,
						top: 0,
						bottom: 0,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<If
						when={isOpen()}
						else={<Icon name={indicatorName} size={indicatorSize} color={T.muted} />}
					>
						<Icon
							name={indicatorName}
							size={indicatorSize}
							color={T.muted}
							style={{ transform: [{ rotate: "180deg" }] }}
						/>
					</If>
				</View>
			</Button>
			<KitPopover
				open={isOpen}
				anchor={anchorNode}
				width={props.panelWidth ?? props.width ?? 256}
				onClose={() => setOpen(false)}
				style={{
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: TShadow.overlay,
					paddingTop: space.x2,
					overflow: "hidden",
				}}
			>
				<View style={{ paddingHorizontal: space.x3, paddingVertical: space.x1 }}>
					<SearchField
						value={query}
						onChange={query.set}
						placeholder={props.searchPlaceholder ?? "Search..."}
						secondary
					/>
				</View>
				<If
					when={itemCount() > 0}
					else={
						<Text
							style={{
								textAlign: "center",
								fontSize: text.sm.size,
								color: "rgba(24,24,27,0.6)",
								padding: space.x3,
							}}
						>
							No results found
						</Text>
					}
				>
					<Scroll style={{ maxHeight: 320 }}>
						<View style={{ padding: space.x1_5, gap: space.x1 }}>
							{visible().map((section) =>
								section.kind === "separator" ? (
									<View
										style={{
											width: "94%",
											alignSelf: "center",
											height: 1,
											backgroundColor: T.separator,
										}}
									/>
								) : section.header === undefined ? (
									section.items.map(itemRow)
								) : (
									<View style={{ alignItems: "stretch" }}>
										<Text
											style={{
												fontSize: text.xs.size,
												fontWeight: "500",
												color: T.muted,
												paddingLeft: space.x2,
												paddingTop: space.x1_5,
												paddingBottom: space.x1,
											}}
										>
											{section.header}
										</Text>
										{section.items.map(itemRow)}
									</View>
								),
							)}
						</View>
					</Scroll>
				</If>
			</KitPopover>
		</View>
	);
}

const AC_STATES: AutocompleteItem[] = [
	{ id: "florida", label: "Florida" },
	{ id: "delaware", label: "Delaware" },
	{ id: "california", label: "California" },
	{ id: "texas", label: "Texas" },
	{ id: "new-york", label: "New York" },
	{ id: "washington", label: "Washington" },
];

const AC_OPTIONS: AutocompleteItem[] = [
	{ id: "option1", label: "Option 1" },
	{ id: "option2", label: "Option 2" },
	{ id: "option3", label: "Option 3" },
	{ id: "option4", label: "Option 4" },
];

const AC_ANIMALS: AutocompleteItem[] = [
	{ id: "dog", label: "Dog" },
	{ id: "cat", label: "Cat", disabled: true },
	{ id: "bird", label: "Bird" },
	{ id: "kangaroo", label: "Kangaroo", disabled: true },
	{ id: "elephant", label: "Elephant" },
	{ id: "tiger", label: "Tiger" },
];

const AC_CONTROLLED: AutocompleteItem[] = [
	{ id: "california", label: "California" },
	{ id: "texas", label: "Texas" },
	{ id: "florida", label: "Florida" },
	{ id: "new-york", label: "New York" },
	{ id: "illinois", label: "Illinois" },
	{ id: "pennsylvania", label: "Pennsylvania" },
];

const AC_DISABLED_COUNTRIES: AutocompleteItem[] = [
	{ id: "argentina", label: "Argentina" },
	{ id: "venezuela", label: "Venezuela" },
	{ id: "japan", label: "Japan" },
	{ id: "france", label: "France" },
	{ id: "italy", label: "Italy" },
	{ id: "spain", label: "Spain" },
];

const AC_COUNTRY_SECTIONS: AutocompleteSection[] = [
	{
		kind: "section",
		header: "North America",
		items: [
			{ id: "usa", label: "United States" },
			{ id: "canada", label: "Canada" },
			{ id: "mexico", label: "Mexico" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "Europe",
		items: [
			{ id: "uk", label: "United Kingdom" },
			{ id: "france", label: "France" },
			{ id: "germany", label: "Germany" },
			{ id: "spain", label: "Spain" },
			{ id: "italy", label: "Italy" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "Asia",
		items: [
			{ id: "japan", label: "Japan" },
			{ id: "china", label: "China" },
			{ id: "india", label: "India" },
			{ id: "south-korea", label: "South Korea" },
		],
	},
];

/** 白卡 Surface 框（Full Width / In Surface 档）。 */
function AcSurface(props: { width: number; children: JSX.Element | JSX.Element[] }) {
	return (
		<View
			style={{
				width: props.width,
				borderRadius: 24,
				padding: space.x6,
				gap: space.x4,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
			}}
		>
			{props.children}
		</View>
	);
}

function AutocompleteDemo() {
	const mk = (initial: string[] = [], multiple = false) => {
		const set = signal<Set<string>>(new Set(initial));
		return {
			selected: () => set(),
			toggle: (id: string) =>
				set.update((prev) => {
					if (!multiple) return new Set([id]);
					const next = new Set(prev);
					if (next.has(id)) next.delete(id);
					else next.add(id);
					return next;
				}),
		};
	};
	const usage = mk([], true);
	const singlePrimary = mk();
	const singleSecondary = mk();
	const multiPrimary = mk([], true);
	const multiSecondary = mk([], true);
	const fullWidth = mk();
	const description = mk();
	const disabledSingle = mk(["california"]);
	const disabledMulti = mk(["argentina", "japan", "france"], true);
	const animal = mk();
	const empty = mk();
	const country = mk();
	const multi = mk([], true);
	const controlled = mk(["california"]);
	const openState = signal(false);
	const customIndicator = mk();
	const surface = mk();
	const variantTitle = { fontSize: text.base.size, fontWeight: "600", color: T.foreground } as const;
	return (
		<View style={{ gap: space.x5 }}>
			{/* 各块的浮层都由 KitPopover（Overlay）承载：根 surface 顶层、互不压盖，
			    点外部 / ESC 收起——不再需要 raised 递减 zIndex（2026-10-25）。 */}
			<DemoBlock title="Usage">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>States to Visit</FieldLabel>
					<Autocomplete
						multiple
						sections={acFlat(AC_STATES)}
						selected={usage.selected}
						onToggle={usage.toggle}
						placeholder="Select states"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x8 }}>
					<View style={{ gap: space.x4 }}>
						<Text style={variantTitle}>Single Select Variants</Text>
						<View style={{ gap: space.x4 }}>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>Primary variant</FieldLabel>
								<Autocomplete
									sections={acFlat(AC_OPTIONS)}
									selected={singlePrimary.selected}
									onToggle={singlePrimary.toggle}
									placeholder="Select one"
								/>
							</View>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>Secondary variant</FieldLabel>
								<Autocomplete
									secondary
									sections={acFlat(AC_OPTIONS)}
									selected={singleSecondary.selected}
									onToggle={singleSecondary.toggle}
									placeholder="Select one"
								/>
							</View>
						</View>
					</View>
					<View style={{ gap: space.x4 }}>
						<Text style={variantTitle}>Multiple Select Variants</Text>
						<View style={{ gap: space.x4 }}>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>Primary variant</FieldLabel>
								<Autocomplete
									multiple
									sections={acFlat(AC_OPTIONS)}
									selected={multiPrimary.selected}
									onToggle={multiPrimary.toggle}
									placeholder="Select multiple"
								/>
							</View>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>Secondary variant</FieldLabel>
								<Autocomplete
									multiple
									secondary
									sections={acFlat(AC_OPTIONS)}
									selected={multiSecondary.selected}
									onToggle={multiSecondary.toggle}
									placeholder="Select multiple"
								/>
							</View>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<AcSurface width={380}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Autocomplete
							secondary
							stretch
							panelWidth={332}
							sections={acFlat(AC_STATES)}
							selected={fullWidth.selected}
							onToggle={fullWidth.toggle}
							placeholder="Select one"
							searchPlaceholder="Search states..."
						/>
					</View>
				</AcSurface>
			</DemoBlock>
			<DemoBlock title="With Description">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_STATES)}
						selected={description.selected}
						onToggle={description.toggle}
						placeholder="Select one"
						searchPlaceholder="Search states..."
					/>
					<FieldDescription>Select your state of residence</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Autocomplete
							disabled
							sections={acFlat(AC_STATES)}
							selected={disabledSingle.selected}
							onToggle={disabledSingle.toggle}
							placeholder="Select one"
							searchPlaceholder="Search states..."
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>Countries to Visit</FieldLabel>
						<Autocomplete
							disabled
							multiple
							sections={acFlat(AC_DISABLED_COUNTRIES)}
							selected={disabledMulti.selected}
							onToggle={disabledMulti.toggle}
							placeholder="Select countries"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Disabled Options">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Animal</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_ANIMALS)}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="Select an animal"
						searchPlaceholder="Search animals..."
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Allows Empty Collection">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Autocomplete sections={acFlat([])} selected={empty.selected} onToggle={empty.toggle} placeholder="Select one" />
				</View>
			</DemoBlock>
			<DemoBlock title="With Sections">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>Country</FieldLabel>
					<Autocomplete
						sections={AC_COUNTRY_SECTIONS}
						selected={country.selected}
						onToggle={country.toggle}
						placeholder="Select a country"
						searchPlaceholder="Search countries..."
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Multiple Select">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>States</FieldLabel>
					<Autocomplete
						multiple
						sections={acFlat(AC_CONTROLLED)}
						selected={multi.selected}
						onToggle={multi.toggle}
						placeholder="Select states"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State (controlled)</FieldLabel>
						<Autocomplete
							sections={acFlat(AC_CONTROLLED)}
							selected={controlled.selected}
							onToggle={controlled.toggle}
							placeholder="Select a state"
							searchPlaceholder="Search states..."
						/>
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Selected: ${AC_CONTROLLED.find((item) => controlled.selected().has(item.id))?.label ?? "None"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled Open State">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Autocomplete
							sections={acFlat(AC_STATES)}
							selected={usage.selected}
							onToggle={usage.toggle}
							placeholder="Select one"
							open={() => openState()}
							onOpenChange={(next) => openState.set(next)}
						/>
					</View>
					<StyledButton
						label={openState() ? "Close Autocomplete" : "Open Autocomplete"}
						onPress={() => openState.update((v) => !v)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Autocomplete is ${openState() ? "open" : "closed"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Indicator">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>State</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_STATES)}
						selected={customIndicator.selected}
						onToggle={customIndicator.toggle}
						placeholder="Select one"
						indicator="chevrons-up-down"
						indicatorSize={12}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="In Surface">
				<AcSurface width={320}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>State</FieldLabel>
						<Autocomplete
							secondary
							stretch
							panelWidth={272}
							sections={acFlat(AC_STATES)}
							selected={surface.selected}
							onToggle={surface.toggle}
							placeholder="Select one"
							searchPlaceholder="Search states..."
						/>
					</View>
				</AcSurface>
			</DemoBlock>
		</View>
	);
}

function ComboBoxDemo() {
	const picked = signal("Apple");
	const open = signal(false);
	const anchorNode = signal<YNode | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；浮层由 KitPopover
				    承载——点外部 / ESC / 再按触发器都收起（2026-10-25）。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<Button
						onPress={() => open.update((v) => !v)}
						accessibilityLabel="Combo box"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							width: 288,
							paddingHorizontal: space.x3,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
						hoverStyle={{ backgroundColor: "#fafafa" }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icon
							name="chevron-down"
							size={16}
							color={T.muted}
							style={open() ? { transform: [{ rotate: "180deg" }] } : undefined}
						/>
					</Button>
				</View>
				<KitPopover open={open} anchor={anchorNode} width={288} onClose={() => open.set(false)}>
					<SuggestPopover
						items={FRUITS}
						picked={() => picked()}
						onPick={(item) => {
							picked.set(item);
							open.set(false);
						}}
					/>
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="With Label">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Fruit</Text>
					<Button
						onPress={() => {}}
						accessibilityLabel="Combo box"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							width: 288,
							paddingHorizontal: space.x3,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
						hoverStyle={{ backgroundColor: "#fafafa" }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icon name="chevron-down" size={16} color={T.muted} />
					</Button>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ScrollShadow / PressableFeedback
// ---------------------------------------------------------------------------

const LOREM =
	"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Nullam pulvinar risus non risus hendrerit venenatis. Pellentesque sit amet hendrerit risus, sed porttitor quam. Morbi accumsan cursus enim, sed ultricies sapien.";

/** 渐隐滚动区（对照 HeroUI scroll-shadow.css / ScrollShadow）：四向渐隐**随
 *  滚动显隐**——起始端渐入于滚离起点的头 `size` px（默认 40），末端渐隐于
 *  逼近结尾的头 `size` px，无溢出时两端全灭（onLayout 量内容/视口，
 *  onScroll 供偏移，effect 汇总成动画值绑渐变层 opacity——style 派生冻结，
 *  动画值是连续通道）；visibility 可强制某端恒亮/恒灭，onVisibilityChange
 *  汇报当前态。渐变层 pointerEvents none 不吃触摸（target 陷阱教训）。
 *  模糊 NSH 表达不了，HeroUI 的 mask 渐隐以 surface 色渐变近似。 */
function ScrollShadow(props: {
	height: number;
	/** 渐隐长度（px），默认 40（scroll-shadow 的 --scroll-shadow-size）。 */
	size?: number;
	orientation?: "vertical" | "horizontal";
	visibility?: "auto" | "both" | "top" | "bottom" | "left" | "right" | "none";
	/** 藏原生滚动条（Hide Scroll Bar 档）。 */
	scrollbar?: boolean;
	onVisibilityChange?: (visibility: string) => void;
	children: JSX.Element | JSX.Element[];
}) {
	const vertical = props.orientation !== "horizontal";
	const fade = props.size ?? 40;
	const offset = signal(0);
	const viewLen = signal(0);
	const contentLen = signal(0);
	const startFade = createAnimatedValue(0);
	const endFade = createAnimatedValue(0);
	let lastVisibility = "";
	effect(() => {
		const pos = offset();
		const max = Math.max(0, contentLen() - viewLen());
		const vis = props.visibility ?? "auto";
		const startName = vertical ? "top" : "left";
		const endName = vertical ? "bottom" : "right";
		startFade.set(vis === "none" ? 0 : vis === "both" || vis === startName ? 1 : clamp01(pos / fade));
		endFade.set(vis === "none" ? 0 : vis === "both" || vis === endName ? 1 : clamp01((max - pos) / fade));
		const label =
			vis !== "auto"
				? vis
				: [pos > 0 ? startName : "", max - pos > 0 ? endName : ""].filter(Boolean).join(" ") || "none";
		if (label !== lastVisibility) {
			lastVisibility = label;
			props.onVisibilityChange?.(label);
		}
	});
	const edge = T.surface;
	return (
		<View style={{ position: "relative", height: props.height }}>
			<Scroll
				horizontal={!vertical}
				scrollbar={props.scrollbar}
				onScroll={(e) => offset.set(vertical ? e.offset.y : e.offset.x)}
				onLayout={(b) => viewLen.set(vertical ? b.size.height : b.size.width)}
				style={{ flex: 1 }}
			>
				<View
					onLayout={(b) => contentLen.set(vertical ? b.size.height : b.size.width)}
					style={{ padding: space.x4 }}
				>
					{props.children}
				</View>
			</Scroll>
			{vertical ? (
				<>
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							top: 0,
							left: 0,
							right: 0,
							height: fade,
							backgroundImage: `linear-gradient(to bottom, ${edge}, ${edge}00)`,
							opacity: startFade,
						}}
					/>
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							bottom: 0,
							left: 0,
							right: 0,
							height: fade,
							backgroundImage: `linear-gradient(to top, ${edge}, ${edge}00)`,
							opacity: endFade,
						}}
					/>
				</>
			) : (
				<>
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							top: 0,
							bottom: 0,
							left: 0,
							width: fade,
							backgroundImage: `linear-gradient(to right, ${edge}, ${edge}00)`,
							opacity: startFade,
						}}
					/>
					<View
						pointerEvents="none"
						style={{
							position: "absolute",
							top: 0,
							bottom: 0,
							right: 0,
							width: fade,
							backgroundImage: `linear-gradient(to left, ${edge}, ${edge}00)`,
							opacity: endFade,
						}}
					/>
				</>
			)}
		</View>
	);
}

function ScrollShadowDemo() {
	const shown = signal("bottom");
	// 每次调用产一棵新子树（同树复用节点会有单父假设问题）。
	const loremList = () => (
		<View style={{ gap: 16 }}>
			{Array.from({ length: 10 }).map((_, idx) => (
				<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.foreground }}>{LOREM}</Text>
			))}
		</View>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Default">
				<ScrollShadow height={240}>{loremList()}</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="Orientation">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							Vertical
						</Text>
						<View
							style={{
								borderRadius: 24,
								backgroundColor: T.surface,
								boxShadow: TShadow.surface,
								overflow: "hidden",
							}}
						>
							<ScrollShadow height={240}>
								{loremList()}
							</ScrollShadow>
						</View>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							Horizontal
						</Text>
						<View
							style={{
								borderRadius: 24,
								backgroundColor: T.surface,
								boxShadow: TShadow.surface,
								overflow: "hidden",
							}}
						>
							<ScrollShadow height={136} orientation="horizontal">
								<View style={{ flexDirection: "row", gap: 16 }}>
									{Array.from({ length: 10 }).map((_, idx) => (
										<View
											style={{
												width: 140,
												height: 96,
												borderRadius: 12,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: T.defaultBg,
											}}
										>
											<Text style={{ fontSize: text.sm.size, color: T.muted }}>{`Item ${idx + 1}`}</Text>
										</View>
									))}
								</View>
							</ScrollShadow>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Shadow Size">
				<ScrollShadow height={240} size={80}>
					{loremList()}
				</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="With Card">
				<View
					style={{
						width: 400,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						overflow: "hidden",
					}}
				>
					<View style={{ padding: 16, gap: 2 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
							Terms and Conditions
						</Text>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							Please review before proceeding
						</Text>
					</View>
					<ScrollShadow height={300} size={80}>
						{loremList()}
					</ScrollShadow>
					<View style={{ flexDirection: "row", gap: 8, padding: 16 }}>
						<StyledButton label="Cancel" variant={1} stretch />
						<StyledButton label="Accept" stretch />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Hide Scroll Bar">
				<ScrollShadow height={240} scrollbar={false}>
					{loremList()}
				</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="Visibility Change">
				<View style={{ gap: space.x2 }}>
					<View
						style={{
							alignSelf: "flex-start",
							paddingHorizontal: 12,
							paddingVertical: 8,
							borderRadius: 10,
							backgroundColor: T.defaultBg,
						}}
					>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							{`Vertical Shadow State: ${shown()}`}
						</Text>
					</View>
					<ScrollShadow height={240} onVisibilityChange={(v) => shown.set(v)}>
						{loremList()}
					</ScrollShadow>
				</View>
			</DemoBlock>
		</View>
	);
}

function PressableFeedbackDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Button
					onPress={() => {}}
					accessibilityLabel="Pressable card"
					style={{
						width: 288,
						padding: space.x4,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						alignItems: "flex-start",
						gap: space.x1,
						transitionProperty: "transform",
						transitionDuration: 150,
						transitionTimingFunction: "ease",
					}}
					hoverStyle={{ backgroundColor: "#fafafa" }}
					activeStyle={{ transform: [{ scale: 0.97 }] }}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						Pressable card
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						按住试试——按下时整卡缩到 97%。
					</Text>
				</Button>
			</DemoBlock>
		</View>
	);
}

export {
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadowDemo,
	SliderDemo,
};

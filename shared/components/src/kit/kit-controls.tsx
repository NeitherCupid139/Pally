// 套件 · 其余控件 —— Slider / Autocomplete / ComboBox / ScrollShadow /
// PressableFeedback。
//
// 视觉规格：Slider——轨 h 20 圆角 10 default 底、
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

import { Input } from "nsh/base";
import { Scroll, Text, View, effect, signal, type JSX, type Signal, type ViewRef } from "nsh";
import { createAnimatedValue, type AnimatedValue } from "nsh";
import { PanResponder } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { Chip } from "./kit-display";
import { FieldDescription, FieldLabel, SearchField } from "./kit-forms";

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Slider：轨 h 20 圆角 10 default 底、填充
 * accent、拇指=28px 盒内 24×16 白胶囊（accent 环 + field 影、拖动 scale
 * 0.9）。几何同原规格的 border 方案：内容区两端各内缩 12（拇指悬出行），
 * 填充在内容区内、**触及哪端哪端的 12px 条染 accent**（= 其 border-s/e-accent：
 * 单值 > min 即染起点，区间起点=min 且有长度才染，到 max 染终点）。
 * 交互 = PanResponder 真拖拽（点轨道/拇指即拖），值经 onChange 上抛；
 * 视觉由动画值驱动（填充=左缘/底缘原点 scale，区间另加位移；拇指=位移），
 * 外部值与轨道尺寸变化经 effect 重同步。填充/帽/拇指全部 `pointerEvents
 * "none"`——locationX/Y 是「手指落下的视图」内坐标，按在拇指上时 target
 * 会是拇指盒（0..28），换算恒 ≈0 → 拖不动（2026-10-26 人工报），遮住后
 * target 恒为轨道，按下与拖动同口径。 */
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
		// 拇指中心 = 距 min 端 12 + fr·s；纵向的 min 在底，而 locationY 自顶
		// 量，所以纵向换 (1-fr)·s（填充/端帽的 min 端一直在底，别处勿再翻）。
		const thumbAt = (f: number) => 12 + (vertical ? 1 - f : f) * s - 14;
		thumbA.set(thumbAt(fr[0]));
		if (fr.length > 1) thumbB.set(thumbAt(fr[1]));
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
			// 统一换算成「距 min 端」的长：纵向 min 在底、locationY 自顶量，
			// 先翻一次，之后选拇指与取值同口径（勿在取值处再翻）。
			const at = vertical ? s - (pos - 12) : pos - 12;
			const vs = values();
			let index = 0;
			if (vs.length > 1) {
				const fr = fracs(vs);
				index = Math.abs(at - fr[1] * s) < Math.abs(at - fr[0] * s) ? 1 : 0;
			}
			active.set(index);
			dragging.set(index);
			apply(index, clamp01(at / s));
		},
		onPanResponderMove: (e) => {
			const s = span();
			if (props.disabled || dragging() < 0 || s <= 0) return;
			const pos = vertical ? e.locationY : e.locationX;
			const at = vertical ? s - (pos - 12) : pos - 12;
			apply(active(), clamp01(at / s));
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
			style={{
				position: "absolute",
				pointerEvents: "none",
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
			style={{
				position: "absolute",
				pointerEvents: "none",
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
			style={{
				position: "absolute",
				pointerEvents: "none",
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
			style={{
				position: "absolute",
				pointerEvents: "none",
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
			style={{
				position: "absolute",
				pointerEvents: "none",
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
			onLayout={({ bounds }) => span.set((vertical ? bounds.size.height : bounds.size.width) - 24)}
			style={{
				position: "relative",
				...(vertical ? { width: 20, flex: 1 } : { width: "100%", height: 20 }),
				borderRadius: 10,
				backgroundColor: T.defaultBg,
				opacity: dim,
			}}
		>
			<View
				style={{
					position: "absolute",
					pointerEvents: "none",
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
	// 收信号对象而非解下来的 .set——set 是原生方法，裸传丢 this 会报
	// 「not a live signal」。
	const asSingle = (sig: Signal<number>) => (next: number | number[]) =>
		sig.set(Array.isArray(next) ? next[0] : next);
	const asRange = (sig: Signal<number[]>) => (next: number | number[]) =>
		sig.set(Array.isArray(next) ? next : [next]);
	const volume = signal(30);
	const muted = signal(30);
	const verticalVolume = signal(30);
	const price = signal([100, 500]);
	const controlled = signal(25);
	const usd = signal(60);
	const range = signal([25, 75]);
	const usdFormat = (v: number) => `¥${v}`;
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<Slider value={() => volume()} onChange={asSingle(volume)} label="音量" />
			</DemoBlock>
			<DemoBlock title="禁用态">
				<Slider disabled value={() => muted()} onChange={asSingle(muted)} label="音量" />
			</DemoBlock>
			<DemoBlock title="纵向">
				<View style={{ alignItems: "center" }}>
					<Slider
						vertical
						value={() => verticalVolume()}
						onChange={asSingle(verticalVolume)}
						label="音量"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="区间">
				<Slider
					value={() => price()}
					onChange={asRange(price)}
					label="价格区间"
					minValue={0}
					maxValue={1000}
					step={50}
					format={usdFormat}
				/>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x4 }}>
					<Slider value={() => controlled()} onChange={asSingle(controlled)} label="音量" />
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`当前值：${controlled()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义取值格式">
				<Slider value={() => usd()} onChange={asSingle(usd)} label="价格" format={usdFormat} />
			</DemoBlock>
			<DemoBlock title="自定义输出">
				<Slider value={() => range()} onChange={asRange(range)} label="区间" />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Autocomplete / ComboBox
// ---------------------------------------------------------------------------

const FRUITS = ["苹果", "香蕉", "樱桃", "芒果", "菠萝", "西瓜"];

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
						<Icons name="check" size={16} color={T.accent} />
					</If>
				</Button>
			))}
		</View>
	);
}

/** Autocomplete 弹层内容的一节（同 Select：节内条目无间距、平铺由外层 4px
 * gap 分隔；分隔线 94% 居中）。 */
type AutocompleteItem = { id: string; label: string; disabled?: boolean };
type AutocompleteSection =
	| { kind: "section"; header?: string; items: AutocompleteItem[] }
	| { kind: "separator" };

/** 平铺条目 → 无标题单节。 */
const acFlat = (items: AutocompleteItem[]): AutocompleteSection[] => [{ kind: "section", items }];

const acFocusRing = () => `inset 0 0 0 2px ${T.accent}`;

/** Autocomplete：触发器=字段规格（同
 * Select——min-h 36、圆角 12、右缘留 28、primary 白底 field 影 / secondary
 * default 底；单选=文本、多选=可移除 Tag（Chip sm））；清空钮 20×20（无值
 * 占位，清全部选中）；弹层=白底圆角 24 + overlay 影、**p 0 顶 8**，内嵌
 * SearchField（secondary 灰底，px 12 py 4）+ listbox（p 6、max-h 320 滚动、
 * 条目同 Select、分隔线 94%）；过滤=不区分大小写 contains，滤空节自动收，
 * 全空时空态居中（前景 60%）；单选选中即收起、多选保持展开。浮层由
 * `KitPopover`（层 1 Overlay）承载：不跨块压盖、点外部 / ESC / 再按触发器
 * 收起；面板宽随触发器（stretch 按所在容器传 panelWidth 定值）。 */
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
	indicator?: IconsName;
	indicatorSize?: number;
	/** 受控开合（Controlled Open State）；不传自持。 */
	open?: () => boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const ownOpen = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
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
	const indicatorName: IconsName = props.indicator ?? "chevron-down";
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
					<Icons name="check" size={10} color={T.foreground} weight={3} />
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
				accessibilityLabel="自动补全"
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
						: { backgroundColor: props.secondary ? T.defaultHover : T.surfaceSecondary }
				}
				focusStyle={{ boxShadow: acFocusRing() }}
			>
				<If
					when={props.multiple === true}
					else={
						<If
							when={hasValue()}
							else={
								<Text style={{ flex: 1, fontSize: text.sm.size, color: T.muted }}>
									{props.placeholder ?? "选择一项"}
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
								{props.placeholder ?? "选择多项"}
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
						accessibilityLabel="清除选择"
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
						<Icons name="x" size={14} color={T.muted} />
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
						else={<Icons name={indicatorName} size={indicatorSize} color={T.muted} />}
					>
						<Icons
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
						onChange={(v) => query.set(v)}
						placeholder={props.searchPlaceholder ?? "搜索..."}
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
								color: T.muted,
								padding: space.x3,
							}}
						>
							未找到结果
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
	{ id: "florida", label: "佛罗里达" },
	{ id: "delaware", label: "特拉华" },
	{ id: "california", label: "加利福尼亚" },
	{ id: "texas", label: "得克萨斯" },
	{ id: "new-york", label: "纽约" },
	{ id: "washington", label: "华盛顿" },
];

const AC_OPTIONS: AutocompleteItem[] = [
	{ id: "option1", label: "选项 1" },
	{ id: "option2", label: "选项 2" },
	{ id: "option3", label: "选项 3" },
	{ id: "option4", label: "选项 4" },
];

const AC_ANIMALS: AutocompleteItem[] = [
	{ id: "dog", label: "狗" },
	{ id: "cat", label: "猫", disabled: true },
	{ id: "bird", label: "鸟" },
	{ id: "kangaroo", label: "袋鼠", disabled: true },
	{ id: "elephant", label: "大象" },
	{ id: "tiger", label: "老虎" },
];

const AC_CONTROLLED: AutocompleteItem[] = [
	{ id: "california", label: "加利福尼亚" },
	{ id: "texas", label: "得克萨斯" },
	{ id: "florida", label: "佛罗里达" },
	{ id: "new-york", label: "纽约" },
	{ id: "illinois", label: "伊利诺伊" },
	{ id: "pennsylvania", label: "宾夕法尼亚" },
];

const AC_DISABLED_COUNTRIES: AutocompleteItem[] = [
	{ id: "argentina", label: "阿根廷" },
	{ id: "venezuela", label: "委内瑞拉" },
	{ id: "japan", label: "日本" },
	{ id: "france", label: "法国" },
	{ id: "italy", label: "意大利" },
	{ id: "spain", label: "西班牙" },
];

const AC_COUNTRY_SECTIONS: AutocompleteSection[] = [
	{
		kind: "section",
		header: "北美洲",
		items: [
			{ id: "usa", label: "美国" },
			{ id: "canada", label: "加拿大" },
			{ id: "mexico", label: "墨西哥" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "欧洲",
		items: [
			{ id: "uk", label: "英国" },
			{ id: "france", label: "法国" },
			{ id: "germany", label: "德国" },
			{ id: "spain", label: "西班牙" },
			{ id: "italy", label: "意大利" },
		],
	},
	{ kind: "separator" },
	{
		kind: "section",
		header: "亚洲",
		items: [
			{ id: "japan", label: "日本" },
			{ id: "china", label: "中国" },
			{ id: "india", label: "印度" },
			{ id: "south-korea", label: "韩国" },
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

	return (
		<View style={{ gap: space.x5 }}>
			{/* 各块的浮层都由 KitPopover（Overlay）承载：根 surface 顶层、互不压盖，
			  点外部 / ESC 收起——不再需要 raised 递减 zIndex（2026-10-25）。 */}
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>想去的州</FieldLabel>
					<Autocomplete
						multiple
						sections={acFlat(AC_STATES)}
						selected={usage.selected}
						onToggle={usage.toggle}
						placeholder="选择州"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="变体">
				<View style={{ gap: space.x8 }}>
					<View style={{ gap: space.x4 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "600", color: T.foreground }}>单选变体</Text>
						<View style={{ gap: space.x4 }}>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>主要变体</FieldLabel>
								<Autocomplete
									sections={acFlat(AC_OPTIONS)}
									selected={singlePrimary.selected}
									onToggle={singlePrimary.toggle}
									placeholder="选择一项"
								/>
							</View>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>次要变体</FieldLabel>
								<Autocomplete
									secondary
									sections={acFlat(AC_OPTIONS)}
									selected={singleSecondary.selected}
									onToggle={singleSecondary.toggle}
									placeholder="选择一项"
								/>
							</View>
						</View>
					</View>
					<View style={{ gap: space.x4 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "600", color: T.foreground }}>多选变体</Text>
						<View style={{ gap: space.x4 }}>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>主要变体</FieldLabel>
								<Autocomplete
									multiple
									sections={acFlat(AC_OPTIONS)}
									selected={multiPrimary.selected}
									onToggle={multiPrimary.toggle}
									placeholder="选择多项"
								/>
							</View>
							<View style={{ gap: space.x1 }}>
								<FieldLabel>次要变体</FieldLabel>
								<Autocomplete
									multiple
									secondary
									sections={acFlat(AC_OPTIONS)}
									selected={multiSecondary.selected}
									onToggle={multiSecondary.toggle}
									placeholder="选择多项"
								/>
							</View>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<AcSurface width={380}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Autocomplete
							secondary
							stretch
							panelWidth={332}
							sections={acFlat(AC_STATES)}
							selected={fullWidth.selected}
							onToggle={fullWidth.toggle}
							placeholder="选择一项"
							searchPlaceholder="搜索州..."
						/>
					</View>
				</AcSurface>
			</DemoBlock>
			<DemoBlock title="带描述">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_STATES)}
						selected={description.selected}
						onToggle={description.toggle}
						placeholder="选择一项"
						searchPlaceholder="搜索州..."
					/>
					<FieldDescription>选择你居住的州</FieldDescription>
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Autocomplete
							disabled
							sections={acFlat(AC_STATES)}
							selected={disabledSingle.selected}
							onToggle={disabledSingle.toggle}
							placeholder="选择一项"
							searchPlaceholder="搜索州..."
						/>
					</View>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>想去的国家</FieldLabel>
						<Autocomplete
							disabled
							multiple
							sections={acFlat(AC_DISABLED_COUNTRIES)}
							selected={disabledMulti.selected}
							onToggle={disabledMulti.toggle}
							placeholder="选择国家"
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="含禁用选项">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>动物</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_ANIMALS)}
						selected={animal.selected}
						onToggle={animal.toggle}
						placeholder="选择一种动物"
						searchPlaceholder="搜索动物..."
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="允许空集合">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Autocomplete sections={acFlat([])} selected={empty.selected} onToggle={empty.toggle} placeholder="选择一项" />
				</View>
			</DemoBlock>
			<DemoBlock title="带分组">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>国家</FieldLabel>
					<Autocomplete
						sections={AC_COUNTRY_SECTIONS}
						selected={country.selected}
						onToggle={country.toggle}
						placeholder="选择一个国家"
						searchPlaceholder="搜索国家..."
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="多选">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Autocomplete
						multiple
						sections={acFlat(AC_CONTROLLED)}
						selected={multi.selected}
						onToggle={multi.toggle}
						placeholder="选择州"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<View style={{ gap: space.x2 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州（受控）</FieldLabel>
						<Autocomplete
							sections={acFlat(AC_CONTROLLED)}
							selected={controlled.selected}
							onToggle={controlled.toggle}
							placeholder="选择一个州"
							searchPlaceholder="搜索州..."
						/>
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`已选：${AC_CONTROLLED.find((item) => controlled.selected().has(item.id))?.label ?? "无"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="受控展开状态">
				<View style={{ gap: space.x4 }}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Autocomplete
							sections={acFlat(AC_STATES)}
							selected={usage.selected}
							onToggle={usage.toggle}
							placeholder="选择一项"
							open={() => openState()}
							onOpenChange={(next) => openState.set(next)}
						/>
					</View>
					<StyledButton
						label={openState() ? "收起自动补全" : "展开自动补全"}
						onPress={() => openState.update((v) => !v)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`自动补全${openState() ? "已展开" : "已收起"}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示图标">
				<View style={{ gap: space.x1 }}>
					<FieldLabel>州</FieldLabel>
					<Autocomplete
						sections={acFlat(AC_STATES)}
						selected={customIndicator.selected}
						onToggle={customIndicator.toggle}
						placeholder="选择一项"
						indicator="chevrons-up-down"
						indicatorSize={12}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片内">
				<AcSurface width={320}>
					<View style={{ gap: space.x1 }}>
						<FieldLabel>州</FieldLabel>
						<Autocomplete
							secondary
							stretch
							panelWidth={272}
							sections={acFlat(AC_STATES)}
							selected={surface.selected}
							onToggle={surface.toggle}
							placeholder="选择一项"
							searchPlaceholder="搜索州..."
						/>
					</View>
				</AcSurface>
			</DemoBlock>
		</View>
	);
}

function ComboBoxDemo() {
	const picked = signal("苹果");
	const open = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；浮层由 KitPopover
				  承载——点外部 / ESC / 再按触发器都收起（2026-10-25）。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<Button
						onPress={() => open.update((v) => !v)}
						accessibilityLabel="组合框"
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
						hoverStyle={{ backgroundColor: T.surfaceSecondary }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icons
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
			<DemoBlock title="带标签">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>水果</Text>
					<Button
						onPress={() => {}}
						accessibilityLabel="组合框"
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
						hoverStyle={{ backgroundColor: T.surfaceSecondary }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icons name="chevron-down" size={16} color={T.muted} />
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
	"这是一段示例正文，用于演示滚动区的渐隐效果。重复填充以产生足够的可滚动内容，滚动时两端会随位置渐入或渐隐。";

/** 离底多近算「在底部」：滚动惯性停在半路时不弹「回到底部」，留一段缓冲。 */
const NEAR_BOTTOM_PX = 120;

/** 渐隐滚动区：四向渐隐**随
 * 滚动显隐**——起始端渐入于滚离起点的头 `size` px（默认 40），末端渐隐于
 * 逼近结尾的头 `size` px，无溢出时两端全灭（onLayout 量内容/视口，
 * onScroll 供偏移，effect 汇总成动画值绑渐变层 opacity——style 派生冻结，
 * 动画值是连续通道）；visibility 可强制某端恒亮/恒灭，onVisibilityChange
 * 汇报当前态。渐变层 pointerEvents none 不吃触摸（target 陷阱教训）。
 * 模糊 NSH 表达不了，原规格的 mask 渐隐以纯色渐变近似；宿主底色不是
 * surface 时传 `edge` 指定渐隐层颜色（如看板列的浅色调底）。 */
function ScrollShadow(props: {
	height?: import("nsh").DimensionValue;
	style?: import("nsh").ViewStyle;
	contentStyle?: import("nsh").ViewStyle;
	scrollerRef?: (node: unknown) => void;
	/** 渐隐长度（px），默认 40（scroll-shadow 的 --scroll-shadow-size）。 */
	size?: number;
	orientation?: "vertical" | "horizontal";
	visibility?: "auto" | "both" | "top" | "bottom" | "left" | "right" | "none";
	/** 藏原生滚动条（Hide Scroll Bar 档）。 */
	scrollbar?: boolean;
	/** 渐隐层颜色，默认 T.surface。 */
	edge?: string;
	/** 渐隐层上端颜色（宿主底色是渐变时用；缺省 = `edge`）。 */
	edgeTop?: string;
	/** 渐隐层下端颜色（宿主底色是渐变时用；缺省 = `edge`）。 */
	edgeBottom?: string;
	onVisibilityChange?: (visibility: string) => void;
	/** 是否已滚到离底部 NEAR_BOTTOM_PX 内（含未滚动 / 内容不足一屏）。变化时
	 *  汇报一次，供「回到底部」这类浮层显隐（消息流先例）。 */
	onNearBottomChange?: (near: boolean) => void;
	/** 滚动偏移（随 onScroll 汇报，只在变化 ≥ 1px 时给）：供「跳到某条消息」
	 *  这类定位计算当前基准（引用跳回先例）。 */
	onOffsetChange?: (offset: number) => void;
	children: JSX.Element | JSX.Element[];
}) {
	const vertical = props.orientation !== "horizontal";
	const fade = props.size ?? 40;
	const edge = () => props.edge ?? T.surface;
	const edgeTop = () => props.edgeTop ?? edge();
	const edgeBottom = () => props.edgeBottom ?? edge();
	const offset = signal(0);
	const viewLen = signal(0);
	const contentLen = signal(0);
	const startFade = createAnimatedValue(0);
	const endFade = createAnimatedValue(0);
	let lastVisibility = "";
	let lastStartVal = -1;
	let lastEndVal = -1;
	// 初始视为「在底部」（首帧未滚动），只在离底时首次汇报 false。
	let lastNearBottom = true;
	effect(() => {
		const pos = offset();
		const max = Math.max(0, contentLen() - viewLen());
		const vis = props.visibility ?? "auto";
		const startName = vertical ? "top" : "left";
		const endName = vertical ? "bottom" : "right";
		const targetStart = vis === "none" ? 0 : vis === "both" || vis === startName ? 1 : clamp01(pos / fade);
		const targetEnd = vis === "none" ? 0 : vis === "both" || vis === endName ? 1 : clamp01((max - pos) / fade);
		// 阻尼/去重：渐隐值未显著变化（例如滚动过程中已满 1.0）时不重复向原生宿主提交动画更新
		if (Math.abs(targetStart - lastStartVal) > 0.005) {
			lastStartVal = targetStart;
			startFade.set(targetStart);
		}
		if (Math.abs(targetEnd - lastEndVal) > 0.005) {
			lastEndVal = targetEnd;
			endFade.set(targetEnd);
		}
		const label =
			vis !== "auto"
				? vis
				: [pos > 0 ? startName : "", max - pos > 0 ? endName : ""].filter(Boolean).join(" ") || "none";
		if (label !== lastVisibility) {
			lastVisibility = label;
			props.onVisibilityChange?.(label);
		}
		const near = max - pos <= NEAR_BOTTOM_PX;
		if (near !== lastNearBottom) {
			lastNearBottom = near;
			props.onNearBottomChange?.(near);
		}
	});
	return (
		<View
			style={[
				{
					position: "relative",
					height: props.height,
					flex: props.height === undefined ? 1 : undefined,
					minHeight: 0,
					minWidth: 0,
				},
				props.style,
			]}
		>
			<Scroll
				ref={props.scrollerRef}
				horizontal={!vertical}
				scrollbar={props.scrollbar}
				onScroll={(e) => {
					const next = vertical ? e.offset.y : e.offset.x;
					if (Math.abs(next - offset()) >= 1) {
						offset.set(next);
						props.onOffsetChange?.(next);
					}
				}}
				onLayout={({ bounds }) => viewLen.set(vertical ? bounds.size.height : bounds.size.width)}
				style={{ flex: 1 }}
			>
				<View
					onLayout={({ bounds }) => contentLen.set(vertical ? bounds.size.height : bounds.size.width)}
					style={{
						padding: props.contentStyle ? undefined : space.x4,
						...props.contentStyle,
					}}
				>
					{props.children}
				</View>
			</Scroll>
			{vertical ? (
				<>
					<View
						style={{
							position: "absolute",
							pointerEvents: "none",
							top: 0,
							left: 0,
							right: 0,
							height: fade,
							backgroundImage: `linear-gradient(to bottom, ${edgeTop()}, ${edgeTop()}00)`,
							opacity: startFade,
						}}
					/>
					<View
						style={{
							position: "absolute",
							pointerEvents: "none",
							bottom: 0,
							left: 0,
							right: 0,
							height: fade,
							backgroundImage: `linear-gradient(to top, ${edgeBottom()}, ${edgeBottom()}00)`,
							opacity: endFade,
						}}
					/>
				</>
			) : (
				<>
					<View
						style={{
							position: "absolute",
							pointerEvents: "none",
							top: 0,
							bottom: 0,
							left: 0,
							width: fade,
							backgroundImage: `linear-gradient(to right, ${edge()}, ${edge()}00)`,
							opacity: startFade,
						}}
					/>
					<View
						style={{
							position: "absolute",
							pointerEvents: "none",
							top: 0,
							bottom: 0,
							right: 0,
							width: fade,
							backgroundImage: `linear-gradient(to left, ${edge()}, ${edge()}00)`,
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
			<DemoBlock title="默认">
				<ScrollShadow height={240}>{loremList()}</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
							纵向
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
							横向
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
											<Text style={{ fontSize: text.sm.size, color: T.muted }}>{`条目 ${idx + 1}`}</Text>
										</View>
									))}
								</View>
							</ScrollShadow>
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="阴影尺寸">
				<ScrollShadow height={240} size={80}>
					{loremList()}
				</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="卡片示例">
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
							服务条款
						</Text>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							请先阅读后再继续
						</Text>
					</View>
					<ScrollShadow height={300} size={80}>
						{loremList()}
					</ScrollShadow>
					<View style={{ flexDirection: "row", gap: 8, padding: 16 }}>
						<StyledButton label="取消" variant={1} stretch />
						<StyledButton label="接受" stretch />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="隐藏滚动条">
				<ScrollShadow height={240} scrollbar={false}>
					{loremList()}
				</ScrollShadow>
			</DemoBlock>
			<DemoBlock title="显隐变化">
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
							{`纵向阴影状态：${shown()}`}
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
			<DemoBlock title="基础">
				<Button
					onPress={() => {}}
					accessibilityLabel="可按压卡片"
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
					hoverStyle={{ backgroundColor: T.surfaceSecondary }}
					activeStyle={{ transform: [{ scale: 0.97 }] }}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						可按压卡片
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
	Autocomplete,
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadow,
	ScrollShadowDemo,
	Slider,
	SliderDemo,
};
export type { AutocompleteItem, AutocompleteSection };

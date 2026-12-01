// 套件 · 导航族 —— Breadcrumbs / Link / LinkButton / Pagination / Tabs /
// Menu / Dropdown / Disclosure(-Group)。
//
// 视觉规格（桌面档）：Breadcrumbs 行距 6、条目 14/20 medium muted、hover
// 下划线（双实例）、分隔 12 muted（可换 caret-right 实心档）、末项
// text-link（主题 --link = 前景色）、CSS 无 disabled 视觉降级；Pagination 页码钮 32 胶囊、hover default-hover、
// active default 底、nav 钮 px 10；Tabs 是分段控件形态——default 底轨道
// p 4 圆角 20、**等宽段** h 32 px 16、指示器白胶囊（segment + surface 影）
// 在段间 translate 滑动 250ms、文字色 150ms；Menu / Dropdown 为自绘浮层（白卡 p 4、条目 min-h 36 圆角
// 16、hover default、danger 红、勾在起端），由 KitPopover（层 1 Overlay）
// 承载——根 surface 顶层不跨块压盖，点外部 / ESC / 再按触发器都收起。
//
// 2026-11-14：`Tabs` 增加 `icons` / `badges`。给了 `icons`
// 就是纯图标档：`tabs` 只作无障碍名，选中段仍是白色滑动胶囊，图标选中
// 用 accent 色；`badges` 支持访问器，用于任务红点。
// 2026-11-22：`Tabs` 增加 `imageIcons`（位图 tab 图标，优先于 `icons`），
// 贴纸风格的任务入口用真图，不用图标字体。
//
// `MenuBody` / `MenuEntry` 已导出（2026-10-27）：app 的菜单不再自绘——`shared/ui`
// 的侧边栏 bot 菜单与 Composer「添加」菜单都直接复用它。

import { Image, LayoutAnimation, Text, View, effect, reduceMotion, signal, type DimensionValue, type ImageAsset, type JSX, type ViewStyle, type ViewRef } from "nsgo";
import { createAnimatedValue, type Easing } from "nsgo";
import { Button } from "nsgo/base";
import { radius, space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { MOTION_FEEDBACK, TCssEase, TDuration, TEase, badgePopMotion, enterMotion } from "./motion";

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------

/** 面包屑链接（.breadcrumbs__link）：14/20 medium muted、hover 下划线
 * （CSS data-hovered，无色变）；hover 换字色/加下划线 = 外层 View 收
 * onMouseEnter/Out + 信号 + 双 Text 实例（hoverFg 供定制档把 hover 色换成
 * accent）。isDisabled 在 CSS 无视觉降级，只去掉 hover 与按压。 */
function BreadcrumbLink(props: { label: string; disabled?: boolean; hoverFg?: string }) {
	const hover = signal(false);
	return (
		<View
			style={{ flexShrink: 0 }}
			onMouseEnter={props.disabled ? undefined : () => hover.set(true)}
			onMouseLeave={props.disabled ? undefined : () => hover.set(false)}
		>
			<Button onPress={() => {}} accessibilityLabel={props.label} style={{}} hoverStyle={{}}>
				<If
					when={hover()}
					else={
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: T.muted }}>
							{props.label}
						</Text>
					}
				>
					<Text
						style={{
							fontSize: text.sm.size,
							lineHeight: 20,
							fontWeight: "500",
							color: props.hoverFg ?? T.muted,
							textDecorationLine: "underline",
						}}
					>
						{props.label}
					</Text>
				</If>
			</Button>
		</View>
	);
}

/** Breadcrumbs：行距 6 的行内条；链接 hover 下划线；末项
 * （无 href 的当前页）= text-link——主题里 `--link: var(--foreground)`，
 * 即前景色；分隔符 size-3（12）muted，默认 chevron-right，可换图标档。 */
function Breadcrumbs(props: {
	items: string[];
	/** 自定义分隔符（lucide/填充图标名，默认 chevron-right）。 */
	separator?: IconsName;
	disabled?: boolean;
}) {
	const separator = props.separator ?? "chevron-right";
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5, flexWrap: "wrap" }}>
			{props.items.map((item, index) => (
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5, flexShrink: 0 }}>
					<If
						when={index === props.items.length - 1}
						else={<BreadcrumbLink label={item} disabled={props.disabled} />}
					>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: T.foreground }}>
							{item}
						</Text>
					</If>
					<If when={index < props.items.length - 1}>
						<Icons name={separator} size={12} color={T.muted} />
					</If>
				</View>
			))}
		</View>
	);
}

function BreadcrumbsDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<Breadcrumbs items={["首页", "产品", "电子产品", "笔记本电脑"]} />
			</DemoBlock>
			<DemoBlock title="导航层级">
				<View style={{ gap: space.x3 }}>
					<Breadcrumbs items={["首页", "当前页"]} />
					<Breadcrumbs items={["首页", "分类", "当前页"]} />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
				{/* CSS 无 disabled 视觉降级——isDisabled 只去掉链接的 hover 与按压。 */}
				<Breadcrumbs items={["首页", "产品", "电子产品", "笔记本电脑"]} disabled />
			</DemoBlock>
			<DemoBlock title="自定义分隔符">
				{/* 文档的 separator 是实心 caret SVG（viewBox 0 0 256 512）——
				  FILLED 补了 caret-right（路径换算到 24 视框），Icon 按填充画。 */}
				<Breadcrumbs items={["首页", "产品", "电子产品", "笔记本电脑"]} separator="caret-right" />
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* Tailwind 定制档：rounded-lg（8）bg-default-soft px-3 py-2 容器；
				  条目 hover 换 accent + 下划线；末项 font-medium foreground
				  （覆盖默认 text-link——Tailwind 工具类在组件类之后生效）。 */}
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x1_5,
						flexWrap: "wrap",
						borderRadius: radius.lg,
						backgroundColor: T.defaultSoft,
						paddingHorizontal: space.x3,
						paddingVertical: space.x2,
						alignSelf: "flex-start",
					}}
				>
					<BreadcrumbLink label="首页" hoverFg={T.accent} />
					<Icons name="chevron-right" size={12} color={T.muted} />
					<BreadcrumbLink label="产品" hoverFg={T.accent} />
					<Icons name="chevron-right" size={12} color={T.muted} />
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: T.foreground }}>
						笔记本电脑
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Link / LinkButton
// ---------------------------------------------------------------------------

function Link(props: {
	children: string;
	icon?: IconsName;
	iconStart?: IconsName;
	underline?: boolean;
	onPress?: () => void;
}) {
	return (
		<Button
			onPress={() => props.onPress?.()}
			accessibilityLabel={props.children}
			style={{
				flexDirection: "row",
				alignItems: "center",
				alignSelf: "flex-start",
				paddingVertical: 2,
				gap: 4,
			}}
			hoverStyle={{}}
		>
			<If when={!!props.iconStart}>
				<Icons name={props.iconStart ?? "external-link"} size={11} color={T.foreground} />
			</If>
			<Text
				style={{
					fontSize: text.sm.size,
					fontWeight: "500",
					color: T.foreground,
					textDecorationLine: props.underline ? "underline" : "none",
				}}
			>
				{props.children}
			</Text>
			<If when={!!props.icon}>
				<Icons name={props.icon ?? "external-link"} size={11} color={T.foreground} />
			</If>
		</Button>
	);
}

function LinkDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<Link icon="external-link">行动号召</Link>
			</DemoBlock>
			<DemoBlock title="自定义图标">
				<View style={{ gap: space.x3 }}>
					<Link icon="external-link">外部链接</Link>
					<Link icon="link">前往页面</Link>
				</View>
			</DemoBlock>
			<DemoBlock title="图标位置">
				<View style={{ gap: space.x3 }}>
					<Link icon="external-link">图标在后（默认）</Link>
					<Link iconStart="external-link">图标在前</Link>
				</View>
			</DemoBlock>
			<DemoBlock title="下划线与偏移">
				<View style={{ gap: space.x4 }}>
					<Link icon="external-link">悬停查看下划线</Link>
					<Link icon="external-link" underline>下划线常显</Link>
					<Link>无下划线链接</Link>
				</View>
			</DemoBlock>
		</View>
	);
}

/** LinkButton：按钮形态的链接（移动端）。 */
function LinkButtonDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="主要链接" icon="arrow-right" />
					<StyledButton label="次要链接" variant={1} icon="link" />
					<StyledButton label="幽灵按钮" variant={4} icon="external-link" />
				</View>
			</DemoBlock>
			<DemoBlock title="前置图标">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="文档" icon="book" />
					<StyledButton label="GitHub" variant={1} icon="github" />
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

function Pagination(props: { total: number; size?: "sm" | "md" | "lg" }) {
	const page = signal(3);
	const dims =
		props.size === "sm"
			? { box: 28, font: text.xs.size, px: space.x2 }
			: props.size === "lg"
				? { box: 36, font: text.base.size, px: space.x3 }
				: { box: 32, font: text.sm.size, px: space.x2_5 };
	const link = (label: string, target: number, active: boolean) => (
		<Button
			onPress={() => page.set(target)}
			accessibilityLabel={label}
			style={{
				width: dims.box,
				height: dims.box,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 999,
				backgroundColor: active ? T.defaultBg : "transparent",
			}}
			hoverStyle={{ backgroundColor: T.defaultHover }}
		>
			<Text style={{ fontSize: dims.font, fontWeight: "500", color: T.foreground }}>{label}</Text>
		</Button>
	);
	const navLink = (icon: IconsName, label: string, target: number, disabled: boolean) => (
		<Button
			onPress={disabled ? () => {} : () => page.set(target)}
			accessibilityLabel={label}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x1_5,
				height: dims.box,
				paddingHorizontal: dims.px,
				borderRadius: 999,
				opacity: disabled ? 0.5 : 1,
			}}
			hoverStyle={disabled ? {} : { backgroundColor: T.defaultHover }}
		>
			<Icons name={icon} size={16} color={T.foreground} />
		</Button>
	);
	return (
		<View style={{ gap: space.x3, width: 448 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
				{navLink("chevron-left", "上一页", page() - 1, page() <= 1)}
				{[1, 2, 3, 4, 5].map((n) => link(String(n), n, page() === n))}
				<View style={{ width: dims.box, height: dims.box, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: dims.font, color: T.muted }}>…</Text>
				</View>
				{link(String(props.total), props.total, page() === props.total)}
				{navLink("chevron-right", "下一页", page() + 1, page() >= props.total)}
			</View>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>
				{`第 ${page()} / ${props.total} 页`}
			</Text>
		</View>
	);
}

function PaginationDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<Pagination total={20} />
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ gap: space.x4 }}>
					<Pagination total={10} size="sm" />
					<Pagination total={10} size="md" />
					<Pagination total={10} size="lg" />
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

/** 过渡参数（对齐 transitions.dev 16-tabs-sliding）：指示器 translate 250ms smooth-out；
 * tab 文字色 / 透明度 150ms ease-in-out。 */
const INDICATOR_MOTION: { duration: number; easing: Easing } = {
	duration: TDuration.fast,
	easing: TEase.smoothOut,
};
const TAB_MOTION: { duration: number; easing: Easing } = { duration: TDuration.quick, easing: TEase.inOut };

/** 03-notification-badge：红点弹出（scale 0 → 1，500ms bounce）。 */
function TabBadgeDot(props: { borderColor: string }) {
	const pop = badgePopMotion();
	return (
		<View
			style={[
				{
					position: "absolute",
					top: -2,
					right: -4,
					width: 7,
					height: 7,
					borderRadius: 999,
					backgroundColor: "#FF3B30",
					borderWidth: 1,
					borderColor: props.borderColor,
				},
				pop.style,
			]}
		/>
	);
}

/** Tabs：根 w-full max-w-md（448）gap 8；
 * list-container default 底、圆角 radius×2.5 = 20；list p 4；tab `w-full`
 * 在 inline-flex 里等分 → **等宽段** h 32 px 16、14 medium muted、选中
 * segment-foreground（= foreground）、非选中 hover opacity .7；指示器 =
 * 选中段 size-full 的白胶囊（segment 底 + surface 影，圆角 24 落夹后 16），
 * translate 过渡 250ms ease-out-fluid，文字色 150ms ease。面板 mt 16 + p 8（demo 另加 pt 16）。
 *
 * 实现：每段 flex 1 等分；指示器是**首段内 absolute inset 0 的持久 View**
 * （宽高跟段走，不碰 width），`translateX` 动画值 = 目标段 x − 首段 x
 * （各段 onLayout 实测，不按段宽乘序号——Yoga 像素取整会让段宽差 0.5）；
 * 文字色（muted→foreground 插值）与 hover 透明度各绑动画值——style 里的
 * 派生值会冻结，动画值是唯一连续通道。 */
function Tabs(props: {
	tabs: string[];
	/** 与 `tabs` 同序的图标；给了就只画图标，`tabs` 只作无障碍名。 */
	icons?: (IconsName | null | undefined)[];
	/** 与 `tabs` 同序的位图图标（贴纸风格 tab）；优先于 `icons`。 */
	imageIcons?: (ImageAsset | string | null | undefined)[];
	/** 与 `tabs` 同序的红点（true 或返回 true 的访问器 = 显示）。 */
	badges?: (boolean | (() => boolean))[];
	panels?: string[];
	size?: "sm" | "md";
	width?: DimensionValue;
	active?: number | (() => number);
	onChange?: (index: number) => void;
	/** 深色底上用的配色（暗卡内部等）；默认浅色档。 */
	tone?: "light" | "dark";
	/** 浅色档覆盖：轨道底色（面板底部入口用白轨道）。 */
	barColor?: string;
	/** 浅色档覆盖：选中胶囊底色（面板底部入口用灰胶囊，2026-11-22 人工指示）。 */
	pillColor?: string;
	/** tablist 的无障碍名。 */
	label?: string;
	style?: ViewStyle;
}) {
	const isSm = props.size === "sm";
	const iconOnly = !!props.icons?.some(Boolean) || !!props.imageIcons?.some(Boolean);
	const palette = () => props.tone === "dark"
		? {
				bar: props.barColor ?? "rgba(252,252,252,0.07)",
				pill: props.pillColor ?? "rgba(252,252,252,0.12)",
				pillShadow: "inset 0 1px 0 0 rgba(252,252,252,0.16), 0 2px 8px 0 rgba(0,0,0,0.14)",
				muted: "rgba(252,252,252,0.74)",
				fg: "#fcfcfc",
			}
		: {
				bar: props.barColor ?? T.defaultBg,
				pill: props.pillColor ?? T.surface,
				pillShadow: TShadow.surface,
				muted: T.muted,
				fg: T.foreground,
			};
	const isControlled = props.active !== undefined;
	const initialIdx = (() => {
		const raw = typeof props.active === "function" ? props.active() : typeof props.active === "number" ? props.active : 0;
		return raw >= 0 && raw < props.tabs.length ? raw : 0;
	})();
	const internalActive = signal(initialIdx);
	const getActive = () => {
		if (typeof props.active === "function") return props.active();
		if (typeof props.active === "number") return props.active;
		return internalActive();
	};
	const setActiveTab = (index: number) => {
		if (index < 0 || index >= props.tabs.length || index === getActive()) return;
		if (!isControlled) internalActive.set(index);
		props.onChange?.(index);
	};
	const moveTab = (delta: number) => {
		const n = props.tabs.length;
		if (n === 0) return;
		setActiveTab(((getActive() + delta) % n + n) % n);
	};

	let initial = getActive();
	if (initial < 0 || initial >= props.tabs.length) initial = 0;
	let current = initial;
	let mounted = false;

	/** 各段在 list 内的 x；null 表示该段尚未完成首次 onLayout。 */
	const origins = props.tabs.map(() => signal<number | null>(null));
	let lastXs: (number | null)[] = props.tabs.map(() => null);
	const shift = createAnimatedValue(0);
	/** 文字色 / 图标缩放进度：0 = 未选中、1 = 选中。 */
	const tone = props.tabs.map((_, index) => createAnimatedValue(index === initial ? 1 : 0));
	/** hover 透明度（非选中段 hover → .7）。 */
	const dim = props.tabs.map(() => createAnimatedValue(1));

	// 段位就位 / 选中项变化 / 容器宽度变化 → 统一在这里驱动指示器与段内动效，
	// 避免 select() 与 effect() 双写把正在播的 shift.timing 拍断。
	effect(() => {
		const xs = origins.map((origin) => origin());
		const target = getActive();
		const allMeasured = xs.every((x) => x !== null);
		if (!allMeasured || target < 0 || target >= props.tabs.length) return;
		const layoutChanged = xs.some((x, i) => x !== lastXs[i]);
		lastXs = xs;
		if (!mounted) {
			// 初始选中项可能不是第一段。等每段都完成 onLayout，再用真实坐标定位；
			// 把尚未测量的 0 当真值会让胶囊留在左段，直到用户点击才校正。
			shift.set(xs[target]! - xs[0]!);
			for (let i = 0; i < tone.length; i++) {
				tone[i].set(i === target ? 1 : 0);
			}
			current = target;
			mounted = true;
			return;
		}
		if (target !== current) {
			const previous = current;
			current = target;
			if (reduceMotion()) {
				shift.set(xs[target]! - xs[0]!);
				tone[previous]?.set(0);
				tone[target]?.set(1);
				dim[target]?.set(1);
			} else {
				void shift.timing(xs[target]! - xs[0]!, INDICATOR_MOTION);
				void tone[previous]?.timing(0, TAB_MOTION);
				void tone[target]?.timing(1, TAB_MOTION);
				void dim[target]?.timing(1, TAB_MOTION);
			}
		} else if (layoutChanged) {
			// 容器宽度变化（如拖宽左侧栏 / 右侧边栏）导致各段 x 重排时，立即同步指示器偏移避免错位。
			shift.set(xs[target]! - xs[0]!);
		}
	});

	const select = (index: number) => {
		if (index === current) return;
		setActiveTab(index);
	};

	const indicator = (
		<View
			style={{
				pointerEvents: "none",
				position: "absolute",
				left: 0,
				right: 0,
				top: 0,
				bottom: 0,
				borderRadius: isSm ? 12 : 16,
				backgroundColor: palette().pill,
				boxShadow: palette().pillShadow,
				transform: [{ translateX: shift }],
			}}
		/>
	);
	const tab = (label: string, index: number) => (
		<View
			style={{ flex: 1, position: "relative" }}
			onLayout={({ bounds }) => {
				// 同值不重设，免得每轮布局都把动画值拍回去。
				if (origins[index]() !== bounds.origin.x) origins[index].set(bounds.origin.x);
			}}
			onMouseEnter={() => {
				if (current === index) return;
				if (reduceMotion()) dim[index].set(0.7);
				else void dim[index].timing(0.7, TAB_MOTION);
			}}
			onMouseLeave={() => {
				if (reduceMotion()) dim[index].set(1);
				else void dim[index].timing(1, TAB_MOTION);
			}}
		>
			{index === 0 && indicator}
			<Button
				onPress={() => select(index)}
				accessibilityLabel={label}
				role="tab"
				selected={getActive() === index}
				style={{
					height: isSm ? 28 : 32,
					paddingHorizontal: iconOnly ? 0 : (isSm ? space.x1_5 : space.x4),
					alignItems: "center",
					justifyContent: "center",
					borderRadius: isSm ? 12 : 16,
					transitionProperty: "transform",
					transitionDuration: TDuration.quick,
					transitionTimingFunction: TCssEase.smoothOut,
				}}
				hoverStyle={{}}
				activeStyle={{ transform: [{ scale: 0.96 }] }}
			>
				{props.imageIcons?.[index] ? (
					<View
						style={{
							position: "relative",
							alignItems: "center",
							justifyContent: "center",
							opacity: dim[index],
							transform: [
								{
									scale: tone[index].interpolate({
										inputRange: [0, 1],
										outputRange: [0.92, 1.05],
									}),
								},
							],
						}}
					>
						<Image
							src={props.imageIcons[index]!}
							style={{ width: isSm ? 18 : 20, height: isSm ? 18 : 20, objectFit: "contain" }}
						/>
						<If when={typeof props.badges?.[index] === "function" ? (props.badges[index] as () => boolean)() : !!props.badges?.[index]}>
							<TabBadgeDot borderColor={palette().pill} />
						</If>
					</View>
				) : props.icons?.[index] ? (
					<View
						style={{
							position: "relative",
							alignItems: "center",
							justifyContent: "center",
							opacity: dim[index],
							transform: [
								{
									scale: tone[index].interpolate({
										inputRange: [0, 1],
										outputRange: [0.94, 1.05],
									}),
								},
							],
						}}
					>
						<Icons
							name={props.icons[index]!}
							size={isSm ? 16 : 18}
							color={getActive() === index ? T.accent : palette().muted}
						/>
						<If when={typeof props.badges?.[index] === "function" ? (props.badges[index] as () => boolean)() : !!props.badges?.[index]}>
							<TabBadgeDot borderColor={palette().pill} />
						</If>
					</View>
				) : (
					<Text
						style={{
							fontSize: isSm ? text.xs.size : text.sm.size,
							fontWeight: "500",
							numberOfLines: 1,
							color: tone[index].interpolate({ inputRange: [0, 1], outputRange: [palette().muted, palette().fg] }),
							opacity: dim[index],
						}}
					>
						{label}
					</Text>
				)}
			</Button>
		</View>
	);

	/** 标签的可见宽（字宽单位）：CJK / 全角算 2，其余算 1。
	 * 原判据是 `t.length > 4`——中文 4 字（「新联系人」）按 4 个码元算，被归进窄档，
	 * 每段 70 装不下 4×12pt 的字，标签换行、胶囊被撑破（2026-10-28 人工报）。 */
	const wideLabel = (s: string) => {
		let w = 0;
		for (const ch of s) w += ch.charCodeAt(0) > 0x2e7f ? 2 : 1;
		return w > 4;
	};
	const anyWide = props.tabs.some(wideLabel);
	const defaultWidth = iconOnly
		? props.tabs.length * (isSm ? 40 : 48)
		: props.panels
			? 448
			: (isSm
				? props.tabs.length * (anyWide ? 84 : 70)
				: props.tabs.length * (anyWide ? 96 : 84));
	const resolvedWidth = props.width ?? props.style?.width ?? defaultWidth;

	return (
		<View
			style={[{ width: resolvedWidth, gap: space.x2 }, props.style]}
		>
			<View
				style={{ borderRadius: isSm ? 16 : 20, backgroundColor: palette().bar }}
			>
				<View
					role="tablist"
					accessibilityLabel={props.label}
					focusable
					onKeyDown={(e: any) => {
						if (e.key === "ArrowRight" || e.key === "Right") moveTab(1);
						else if (e.key === "ArrowLeft" || e.key === "Left") moveTab(-1);
						else if (e.key === "Home" && props.tabs.length > 0) setActiveTab(0);
						else if (e.key === "End" && props.tabs.length > 0) setActiveTab(props.tabs.length - 1);
					}}
					style={{ flexDirection: "row", padding: isSm ? 2 : space.x1 }}
				>
					{props.tabs.map(tab)}
				</View>
			</View>
			{props.panels && (
				<Text
					style={{
						marginTop: space.x4,
						paddingHorizontal: space.x2,
						paddingTop: space.x4,
						paddingBottom: space.x2,
						fontSize: text.sm.size,
						lineHeight: 20,
						color: T.muted,
					}}
				>
					{props.panels[getActive()] ?? ""}
				</Text>
			)}
		</View>
	);
}

function TabsKitDemo() {
	const panels = [
		"查看你的项目概览与最近动态。",
		"跟踪你的指标并分析性能数据。",
		"生成并下载详细报告。",
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<Tabs tabs={["概览", "分析", "报告"]} panels={panels} />
			</DemoBlock>
			<DemoBlock title="紧凑分段 (sm)">
				<Tabs size="sm" width={220} tabs={["概览", "分析", "报告"]} />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Menu / Dropdown
// ---------------------------------------------------------------------------

/** 一条菜单项。`pick` 用 label（浮层体按 label 回调）。 */
export interface MenuEntry {
	label: string;
	icon?: IconsName;
	danger?: boolean;
	separator?: boolean;
	description?: string;
	/** 置灰不响应（0.4 透明度、无 hover 底）。 */
	disabled?: boolean;
	/** 起端勾选态；不传时按 `picked()` 与 label 相等判定（原规格的单项选择档）。
	 * 动作类菜单（置顶 / 标未读）传默认值即可，让图标自己说话。 */
	checked?: boolean;
}

/** 菜单浮层体：白卡 p 4、条目 min-h 36 圆角 16、hover default、勾起端。
 *
 * app 可直接复用（`shared/ui` 的侧边栏 bot 菜单就是它）：配 `KitPopover`
 * 当浮层体、`AlertDialog` 收尾危险动作。 */
export function MenuBody(props: {
	items: MenuEntry[];
	picked: () => string;
	onPick: (label: string) => void;
	/** 卡宽；支持响应式访问器（例如随侧栏宽度变化）。 */
	width?: number | (() => number);
	/** 卡顶只读槽位（账户信息、用量汇总等）：渲染在条目之上、同一张卡里。 */
	header?: JSX.Element;
}) {
	/** 菜单项的键盘漫游与首字母前缀查找。 */
	const enabledItems = () => props.items.filter((item) => !item.separator && !item.disabled);
	const activeLabel = signal<string | null>(null);
	const moveMenuFocus = (delta: number) => {
		const list = enabledItems();
		if (list.length === 0) return;
		const pos = list.findIndex((item) => item.label === activeLabel());
		const next = pos < 0 ? (delta > 0 ? 0 : list.length - 1) : ((pos + delta) % list.length + list.length) % list.length;
		activeLabel.set(list[next]!.label);
	};
	let typeBuffer = "";
	let lastTypeAt = 0;
	const typeMenuPrefix = (key: string) => {
		if (Array.from(key).length !== 1) return;
		const now = Date.now();
		if (now - lastTypeAt > 500) typeBuffer = "";
		lastTypeAt = now;
		const list = enabledItems();
		const q = `${typeBuffer}${key}`.trim().toLowerCase();
		if (!q) return;
		const hit = list.find((item) => item.label.trim().toLowerCase().startsWith(q));
		if (hit) {
			typeBuffer = q;
			activeLabel.set(hit.label);
			return;
		}
		const single = key.trim().toLowerCase();
		typeBuffer = single;
		const retry = list.find((item) => item.label.trim().toLowerCase().startsWith(single));
		if (retry) activeLabel.set(retry.label);
	};

	return (
		<View
			role="menu"
			focusable
			onKeyDown={(e: any) => {
				if (e.key === "ArrowDown" || e.key === "Down") {
					moveMenuFocus(1);
					return;
				}
				if (e.key === "ArrowUp" || e.key === "Up") {
					moveMenuFocus(-1);
					return;
				}
				if (e.key === "Home") {
					const first = enabledItems()[0];
					if (first) activeLabel.set(first.label);
					return;
				}
				if (e.key === "End") {
					const list = enabledItems();
					if (list.length > 0) activeLabel.set(list[list.length - 1]!.label);
					return;
				}
				if (e.key === "Enter" || e.key === " ") {
					const active = enabledItems().find((item) => item.label === activeLabel());
					if (active) props.onPick(active.label);
					return;
				}
				typeMenuPrefix(e.key);
			}}
			style={{
				width: typeof props.width === "function" ? props.width() : (props.width ?? 224),
				borderRadius: 20,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
				padding: space.x1,
			}}
		>
			<If when={!!props.header}>{props.header}</If>
			{props.items.map((item) => (
				<View>
					<If when={item.separator ?? false}>
						<View style={{ height: 1, marginHorizontal: "3%", width: "94%", backgroundColor: T.separator, marginVertical: space.x1 }} />
					</If>
					<If when={!item.separator}>
						<Button
							onPress={() => {
								if (!item.disabled) {
									activeLabel.set(item.label);
									props.onPick(item.label);
								}
							}}
							accessibilityLabel={item.label}
							role="menuitem"
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x3,
								minHeight: 36,
								paddingHorizontal: space.x2,
								paddingVertical: space.x1_5,
								borderRadius: 16,
								backgroundColor: !item.disabled && activeLabel() === item.label ? T.defaultBg : "transparent",
								opacity: item.disabled ? 0.4 : 1,
								...MOTION_FEEDBACK,
							}}
							hoverStyle={item.disabled ? {} : { backgroundColor: T.defaultBg }}
							activeStyle={item.disabled ? {} : { backgroundColor: T.defaultHover, transform: [{ scale: 0.985 }] }}
						>
							<View style={{ width: 16, alignItems: "center" }}>
								<If when={!!item.icon}>
									<Icons name={item.icon ?? "check"} size={16} color={item.danger ? T.danger : T.muted} />
								</If>
								<If when={!item.icon && (item.checked ?? props.picked() === item.label)}>
									<Icons name="check" size={14} color={T.muted} />
								</If>
							</View>
							<Text style={{ flex: 1, fontSize: text.sm.size, color: item.danger ? T.danger : T.foreground }}>
								{item.label}
							</Text>
						</Button>
					</If>
				</View>
			))}
		</View>
	);
}

function MenuDemo() {
	const open = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
	const picked = signal("账户设置");
	const items: MenuEntry[] = [
		{ label: "个人资料", icon: "user" },
		{ label: "账单", icon: "credit-card" },
		{ label: "设置", icon: "settings" },
		{ label: "键盘快捷键", icon: "square-terminal" },
		{ label: "退出登录", icon: "power" },
		{ label: "", separator: true },
		{ label: "删除", icon: "trash", danger: true },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；点外部 / ESC / 再按
				  触发器都收起。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="打开菜单" icon="chevron-down" onPress={() => open.update((v) => !v)} />
				</View>
				<KitPopover open={open} anchor={anchorNode} onClose={() => open.set(false)}>
					<MenuBody
						items={items}
						picked={() => picked()}
						onPick={(label) => {
							picked.set(label);
							open.set(false);
						}}
					/>
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="静态菜单">
				<MenuBody
					items={items.slice(0, 4)}
					picked={() => picked()}
					onPick={(label) => picked.set(label)}
				/>
			</DemoBlock>
		</View>
	);
}

function DropdownDemo() {
	const open = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
	const picked = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="打开下拉菜单" icon="chevron-down" onPress={() => open.update((v) => !v)} />
				</View>
				<KitPopover open={open} anchor={anchorNode} onClose={() => open.set(false)}>
					<MenuBody
						width={256}
						items={[
							{ label: "创建合并提交" },
							{ label: "压缩合并" },
							{ label: "变基合并" },
						]}
						picked={() => picked()}
						onPick={(label) => {
							picked.set(label);
							open.set(false);
						}}
					/>
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="带标签与描述">
				<View style={{ gap: space.x2, width: 288 }}>
					{[
						{ title: "创建合并提交", desc: "该分支上的所有提交都将并入基础分支" },
						{ title: "压缩合并", desc: "这 14 个提交将被合并为一个提交" },
						{ title: "变基合并", desc: "这些提交将被变基后加入" },
					].map((item) => (
						<Button
							onPress={() => picked.set(item.title)}
							accessibilityLabel={item.title}
							style={{
								flexDirection: "column",
								alignItems: "flex-start",
								gap: space.x1,
								paddingHorizontal: space.x3,
								paddingVertical: space.x2_5,
								borderRadius: 16,
							}}
							hoverStyle={{ backgroundColor: T.defaultBg }}
						>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
								{item.title}
							</Text>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>{item.desc}</Text>
						</Button>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Disclosure / DisclosureGroup
// ---------------------------------------------------------------------------

/** 单条 Disclosure（对齐 transitions.dev 21-accordion：chevron scaleY 250ms smooth-out 翻转 + 内容淡入）。 */
function DisclosureBody(props: { body: string }) {
	const enter = enterMotion(4, TDuration.fast);
	return (
		<View style={enter.style}>
			<Text style={{ padding: space.x2, fontSize: text.sm.size, color: T.muted }}>{props.body}</Text>
		</View>
	);
}

function Disclosure(props: { title: string; body: string; open: () => boolean; onToggle: () => void }) {
	return (
		<View>
			<Button
				onPress={() => {
					if (!reduceMotion()) LayoutAnimation.easeInEaseOut();
					props.onToggle();
				}}
				accessibilityLabel={props.title}
				selected={props.open()}
				style={{ flexDirection: "row", alignItems: "center", paddingVertical: space.x3, gap: space.x3 }}
				hoverStyle={{}}
			>
				<Text style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.title}
				</Text>
				<View
					style={{
						transform: [{ scaleY: props.open() ? -1 : 1 }],
						transitionProperty: "transform",
						transitionDuration: TDuration.fast,
						transitionTimingFunction: TCssEase.smoothOut,
					}}
				>
					<Icons name="chevron-down" size={16} color={T.muted} />
				</View>
			</Button>
			<If when={props.open()}>
				<DisclosureBody body={props.body} />
			</If>
		</View>
	);
}

function DisclosureDemo() {
	const open = signal(true);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<Disclosure
					title="什么是折叠项？"
					body="折叠项是一个可切换展开与收起的区块，用于显示或隐藏内容。"
					open={() => open()}
					onToggle={() => open.update((v) => !v)}
				/>
			</DemoBlock>
			<DemoBlock title="受控用法">
				<Disclosure
					title="自然语言处理"
					body="NLP 是人工智能的一个领域，让机器能够阅读、理解人类语言并从中获得含义。"
					open={() => open()}
					onToggle={() => open.update((v) => !v)}
				/>
			</DemoBlock>
		</View>
	);
}

function DisclosureGroupDemo() {
	const [a, b, c] = [signal(true), signal(false), signal(false)];
	const entries = [
		{ title: "个人信息", body: "更新你的个人资料与联系方式。", s: a },
		{ title: "安全", body: "管理你的密码、两步验证与登录会话。", s: b },
		{ title: "通知", body: "选择你希望接收哪些通知以及接收方式。", s: c },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ width: 448, gap: space.x2 }}>
					{entries.map((entry) => (
						<Disclosure
							title={entry.title}
							body={entry.body}
							open={() => entry.s()}
							onToggle={() => entry.s.update((v) => !v)}
						/>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

export {
	Breadcrumbs,
	BreadcrumbsDemo,
	Disclosure,
	DisclosureDemo,
	DisclosureGroupDemo,
	DropdownDemo,
	Link,
	LinkDemo,
	LinkButtonDemo,
	MenuDemo,
	Pagination,
	PaginationDemo,
	Tabs,
	TabsKitDemo,
};

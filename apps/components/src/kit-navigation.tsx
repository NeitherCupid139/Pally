// 套件 · 导航族 —— Breadcrumbs / Link / LinkButton / Pagination / Tabs /
// Menu / Dropdown / Disclosure(-Group)。
//
// 视觉规格（桌面档）：Breadcrumbs 行距 6、条目 14/20 medium muted、hover
// 下划线（双实例）、分隔 12 muted（可换 caret-right 实心档）、末项
// text-link（主题 --link = 前景色）、CSS 无 disabled 视觉降级；Pagination 页码钮 32 胶囊、hover default-hover、
// active default 底、nav 钮 px 10；Tabs 是分段控件形态——default 底轨道
// p 4 圆角 20、**等宽段** h 32 px 16、指示器白胶囊（segment + surface 影）
// 在段间 translate 滑动 250ms、文字色 150ms；secondary 档为 border-b + 段底
// 2px accent 条；Menu / Dropdown 为自绘浮层（白卡 p 4、条目 min-h 36 圆角
// 16、hover default、danger 红、勾在起端），由 KitPopover（层 1 Overlay）
// 承载——根 surface 顶层不跨块压盖，点外部 / ESC / 再按触发器都收起。

import { Text, View, effect, signal, type JSX, type YNode } from "nsh";
import { createAnimatedValue, type Easing } from "nsh/animated";
import { Button } from "nsh/base";
import { radius, space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// Breadcrumbs（对照 HeroUI v3 breadcrumbs.css）
// ---------------------------------------------------------------------------

/** 面包屑链接（.breadcrumbs__link）：14/20 medium muted、hover 下划线
 *  （CSS data-hovered，无色变）；hover 换字色/加下划线 = 外层 View 收
 *  onHoverIn/Out + 信号 + 双 Text 实例（hoverFg 供定制档把 hover 色换成
 *  accent）。isDisabled 在 CSS 无视觉降级，只去掉 hover 与按压。 */
function BreadcrumbLink(props: { label: string; disabled?: boolean; hoverFg?: string }) {
	const hover = signal(false);
	return (
		<View
			style={{ flexShrink: 0 }}
			onHoverIn={props.disabled ? undefined : () => hover.set(true)}
			onHoverOut={props.disabled ? undefined : () => hover.set(false)}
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

/** Breadcrumbs（对照 HeroUI v3）：行距 6 的行内条；链接 hover 下划线；末项
 *  （无 href 的当前页）= text-link——主题里 `--link: var(--foreground)`，
 *  即前景色；分隔符 size-3（12）muted，默认 chevron-right，可换图标档。 */
function Breadcrumbs(props: {
	items: string[];
	/** 自定义分隔符（lucide/填充图标名，默认 chevron-right）。 */
	separator?: string;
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
						<Icon name={separator} size={12} color={T.muted} />
					</If>
				</View>
			))}
		</View>
	);
}

function BreadcrumbsDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Usage">
				<Breadcrumbs items={["Home", "Products", "Electronics", "Laptop"]} />
			</DemoBlock>
			<DemoBlock title="Navigation Levels">
				<View style={{ gap: space.x3 }}>
					<Breadcrumbs items={["Home", "Current Page"]} />
					<Breadcrumbs items={["Home", "Category", "Current Page"]} />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				{/* CSS 无 disabled 视觉降级——isDisabled 只去掉链接的 hover 与按压。 */}
				<Breadcrumbs items={["Home", "Products", "Electronics", "Laptop"]} disabled />
			</DemoBlock>
			<DemoBlock title="Custom Separator">
				{/* 文档的 separator 是实心 caret SVG（viewBox 0 0 256 512）——
				    FILLED 补了 caret-right（路径换算到 24 视框），Icon 按填充画。 */}
				<Breadcrumbs items={["Home", "Products", "Electronics", "Laptop"]} separator="caret-right" />
			</DemoBlock>
			<DemoBlock title="Custom Styles">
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
					<BreadcrumbLink label="Home" hoverFg={T.accent} />
					<Icon name="chevron-right" size={12} color={T.muted} />
					<BreadcrumbLink label="Products" hoverFg={T.accent} />
					<Icon name="chevron-right" size={12} color={T.muted} />
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: T.foreground }}>
						Laptop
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
	icon?: string;
	iconStart?: string;
	underline?: boolean;
	onPress?: () => void;
}) {
	return (
		<Button onPress={() => props.onPress?.()} accessibilityLabel={props.children} style={{ paddingVertical: 2, gap: 4 }} hoverStyle={{}}>
			<If when={!!props.iconStart}>
				<Icon name={props.iconStart ?? "external-link"} size={11} color={T.foreground} />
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
				<Icon name={props.icon ?? "external-link"} size={11} color={T.foreground} />
			</If>
		</Button>
	);
}

function LinkDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Link icon="external-link">Call to action</Link>
			</DemoBlock>
			<DemoBlock title="Custom Icon">
				<View style={{ gap: space.x3 }}>
					<Link icon="external-link">External link</Link>
					<Link icon="link">Go to page</Link>
				</View>
			</DemoBlock>
			<DemoBlock title="Icon Placement">
				<View style={{ gap: space.x3 }}>
					<Link icon="external-link">Icon at end (default)</Link>
					<Link iconStart="external-link">Icon at start</Link>
				</View>
			</DemoBlock>
			<DemoBlock title="Underline and Offset">
				<View style={{ gap: space.x4 }}>
					<Link icon="external-link">Hover to see the underline</Link>
					<Link icon="external-link" underline>Underline always visible</Link>
					<Link>Link without any underline</Link>
				</View>
			</DemoBlock>
		</View>
	);
}

/** LinkButton：按钮形态的链接（移动端）。 */
function LinkButtonDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="Primary link" icon="arrow-right" />
					<StyledButton label="Secondary" variant={1} icon="link" />
					<StyledButton label="Ghost" variant={4} icon="external-link" />
				</View>
			</DemoBlock>
			<DemoBlock title="With Icon Start">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="Docs" icon="book" />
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
	const navLink = (icon: string, label: string, target: number, disabled: boolean) => (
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
			<Icon name={icon} size={16} color={T.foreground} />
		</Button>
	);
	return (
		<View style={{ gap: space.x3, width: 448 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
				{navLink("chevron-left", "Previous page", page() - 1, page() <= 1)}
				{[1, 2, 3, 4, 5].map((n) => link(String(n), n, page() === n))}
				<View style={{ width: dims.box, height: dims.box, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: dims.font, color: T.muted }}>…</Text>
				</View>
				{link(String(props.total), props.total, page() === props.total)}
				{navLink("chevron-right", "Next page", page() + 1, page() >= props.total)}
			</View>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>
				{`Page ${page()} of ${props.total}`}
			</Text>
		</View>
	);
}

function PaginationDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Pagination total={20} />
			</DemoBlock>
			<DemoBlock title="Sizes">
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
// Tabs（对照 HeroUI v3 tabs.css）
// ---------------------------------------------------------------------------

/** 过渡参数（tabs.css）：指示器 translate 250ms `--ease-out-fluid`；tab 的
 *  color / opacity 150ms `--ease-smooth`（= ease）。 */
const INDICATOR_MOTION: { duration: number; easing: Easing } = {
	duration: 250,
	easing: [0.32, 0.72, 0, 1],
};
const TAB_MOTION: { duration: number; easing: Easing } = { duration: 150, easing: "ease" };

/** Tabs（对照 HeroUI v3 tabs.css）：根 w-full max-w-md（448）gap 8；
 *  list-container default 底、圆角 radius×2.5 = 20；list p 4；tab `w-full`
 *  在 inline-flex 里等分 → **等宽段** h 32 px 16、14 medium muted、选中
 *  segment-foreground（= foreground）、非选中 hover opacity .7；指示器 =
 *  选中段 size-full 的白胶囊（segment 底 + surface 影，圆角 24 落夹后 16），
 *  translate 过渡 250ms ease-out-fluid，文字色 150ms ease。secondary 档：
 *  容器去底去圆角、border-b border，list p 0，tab 方角，指示器 = 段底 2px
 *  accent 条，选中字 foreground。面板 mt 16 + p 8（demo 另加 pt 16）。
 *
 *  实现：每段 flex 1 等分；指示器是**首段内 absolute inset 0 的持久 View**
 *  （宽高跟段走，不碰 width），`translateX` 动画值 = 目标段 x − 首段 x
 *  （各段 onLayout 实测，不按段宽乘序号——Yoga 像素取整会让段宽差 0.5）；
 *  文字色（muted→foreground 插值）与 hover 透明度各绑动画值——style 里的
 *  派生值会冻结，动画值是唯一连续通道。 */
function Tabs(props: { tabs: string[]; panels: string[]; secondary?: boolean }) {
	const secondary = props.secondary === true;
	const active = signal(0);
	/** 各段在 list 内的 x（onLayout 实测）。 */
	const origins = props.tabs.map(() => signal(0));
	const shift = createAnimatedValue(0);
	/** 文字色进度：0 = muted、1 = 选中色。 */
	const tone = props.tabs.map((_, index) => createAnimatedValue(index === 0 ? 1 : 0));
	/** hover 透明度（非选中段 hover → .7）。 */
	const dim = props.tabs.map(() => createAnimatedValue(1));
	let current = 0;

	// 段位就位 / 变化 → 指示器直接对齐当前段（读全部 x，谁变都重跑）。
	effect(() => {
		const xs = origins.map((origin) => origin());
		shift.set(xs[current] - xs[0]);
	});
	const select = (index: number) => {
		if (index === current) return;
		const previous = current;
		current = index;
		active.set(index);
		shift.timing(origins[index]() - origins[0](), INDICATOR_MOTION);
		tone[previous].timing(0, TAB_MOTION);
		tone[index].timing(1, TAB_MOTION);
		dim[index].timing(1, TAB_MOTION);
	};

	const indicator = (
		<View
			pointerEvents="none"
			style={
				secondary
					? {
							position: "absolute",
							left: 0,
							right: 0,
							bottom: 0,
							height: 2,
							backgroundColor: T.accent,
							transform: [{ translateX: shift }],
						}
					: {
							position: "absolute",
							left: 0,
							right: 0,
							top: 0,
							bottom: 0,
							borderRadius: 16,
							backgroundColor: T.surface,
							boxShadow: TShadow.surface,
							transform: [{ translateX: shift }],
						}
			}
		/>
	);
	const tab = (label: string, index: number) => (
		<View
			style={{ flex: 1, position: "relative" }}
			onLayout={(bounds) => {
				// 同值不重设，免得每轮布局都把动画值拍回去。
				if (origins[index]() !== bounds.origin.x) origins[index].set(bounds.origin.x);
			}}
			onHoverIn={() => {
				if (current !== index) dim[index].timing(0.7, TAB_MOTION);
			}}
			onHoverOut={() => dim[index].timing(1, TAB_MOTION)}
		>
			{index === 0 && indicator}
			<Button
				onPress={() => select(index)}
				accessibilityLabel={label}
				role="tab"
				selected={active() === index}
				style={{
					height: 32,
					paddingHorizontal: space.x4,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: secondary ? 0 : 16,
				}}
				hoverStyle={{}}
			>
				<Text
					style={{
						fontSize: text.sm.size,
						fontWeight: "500",
						color: tone[index].interpolate({ inputRange: [0, 1], outputRange: [T.muted, T.foreground] }),
						opacity: dim[index],
					}}
				>
					{label}
				</Text>
			</Button>
		</View>
	);

	return (
		<View style={{ width: 448, gap: space.x2 }}>
			<View
				style={
					secondary
						? { borderBottomWidth: 1, borderColor: T.border }
						: { borderRadius: 20, backgroundColor: T.defaultBg }
				}
			>
				<View role="tablist" style={{ flexDirection: "row", padding: secondary ? 0 : space.x1 }}>
					{props.tabs.map(tab)}
				</View>
			</View>
			{/* .tabs__panel：mt 16 + p 8，demo 的 pt-4 盖掉顶部的 8。 */}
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
				{props.panels[active()] ?? ""}
			</Text>
		</View>
	);
}

function TabsKitDemo() {
	const panels = [
		"View your project overview and recent activity.",
		"Track your metrics and analyze performance data.",
		"Generate and download detailed reports.",
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Usage">
				<Tabs tabs={["Overview", "Analytics", "Reports"]} panels={panels} />
			</DemoBlock>
			<DemoBlock title="Secondary Variant">
				<Tabs secondary tabs={["Overview", "Analytics", "Reports"]} panels={panels} />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Menu / Dropdown
// ---------------------------------------------------------------------------

interface MenuEntry {
	label: string;
	icon?: string;
	danger?: boolean;
	separator?: boolean;
	description?: string;
}

/** 菜单浮层体：白卡 p 4、条目 min-h 36 圆角 16、hover default、勾起端。 */
function MenuBody(props: { items: MenuEntry[]; picked: () => string; onPick: (label: string) => void; width?: number }) {
	return (
		<View
			style={{
				width: props.width ?? 224,
				borderRadius: 20,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
				padding: space.x1,
			}}
		>
			{props.items.map((item) => (
				<View>
					<If when={item.separator ?? false}>
						<View style={{ height: 1, marginHorizontal: "3%", width: "94%", backgroundColor: T.separator, marginVertical: space.x1 }} />
					</If>
					<If when={!item.separator}>
						<Button
							onPress={() => props.onPick(item.label)}
							accessibilityLabel={item.label}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x3,
								minHeight: 36,
								paddingHorizontal: space.x2,
								paddingVertical: space.x1_5,
								borderRadius: 16,
							}}
							hoverStyle={{ backgroundColor: T.defaultBg }}
						>
							<View style={{ width: 16, alignItems: "center" }}>
								<If when={!!item.icon}>
									<Icon name={item.icon ?? "check"} size={16} color={item.danger ? T.danger : T.muted} />
								</If>
								<If when={!item.icon && props.picked() === item.label}>
									<Icon name="check" size={14} color={T.muted} />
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
	const anchorNode = signal<YNode | null>(null);
	const picked = signal("Account Settings");
	const items: MenuEntry[] = [
		{ label: "Profile", icon: "user" },
		{ label: "Billing", icon: "credit-card" },
		{ label: "Settings", icon: "settings" },
		{ label: "Keyboard shortcuts", icon: "square-terminal" },
		{ label: "Log out", icon: "power" },
		{ label: "", separator: true },
		{ label: "Delete", icon: "trash-2", danger: true },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；点外部 / ESC / 再按
				    触发器都收起。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="Open menu" icon="chevron-down" onPress={() => open.update((v) => !v)} />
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
			<DemoBlock title="Static Menu">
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
	const anchorNode = signal<YNode | null>(null);
	const picked = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="Open dropdown" icon="chevron-down" onPress={() => open.update((v) => !v)} />
				</View>
				<KitPopover open={open} anchor={anchorNode} onClose={() => open.set(false)}>
					<MenuBody
						width={256}
						items={[
							{ label: "Create a merge commit" },
							{ label: "Squash and merge" },
							{ label: "Rebase and merge" },
						]}
						picked={() => picked()}
						onPick={(label) => {
							picked.set(label);
							open.set(false);
						}}
					/>
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="With Labels and Descriptions">
				<View style={{ gap: space.x2, width: 288 }}>
					{[
						{ title: "Create a merge commit", desc: "All commits from this branch will be added to the base branch" },
						{ title: "Squash and merge", desc: "The 14 commits will be combined into one commit" },
						{ title: "Rebase and merge", desc: "The commits will be rebased and added" },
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

/** 单条 Disclosure：触发行 + p 8 正文。 */
function Disclosure(props: { title: string; body: string; open: () => boolean; onToggle: () => void }) {
	const tree = (expanded: boolean) => (
		<View>
			<Button
				onPress={props.onToggle}
				accessibilityLabel={props.title}
				style={{ flexDirection: "row", alignItems: "center", paddingVertical: space.x3, gap: space.x3 }}
				hoverStyle={{}}
			>
				<Text style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
					{props.title}
				</Text>
				<If when={expanded} else={<Icon name="chevron-down" size={16} color={T.muted} />}>
					<View style={{ transform: [{ rotate: "180deg" }] }}>
						<Icon name="chevron-down" size={16} color={T.muted} />
					</View>
				</If>
			</Button>
			<If when={expanded}>
				<Text style={{ padding: space.x2, fontSize: text.sm.size, color: T.muted }}>{props.body}</Text>
			</If>
		</View>
	);
	return (
		<If when={props.open()} else={tree(false)}>
			{tree(true)}
		</If>
	);
}

function DisclosureDemo() {
	const open = signal(true);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Disclosure
					title="What is a disclosure?"
					body="A disclosure is a toggleable section that shows or hides content."
					open={() => open()}
					onToggle={() => open.update((v) => !v)}
				/>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<Disclosure
					title="Natural language processing"
					body="NLP is a field of AI that gives machines the ability to read, understand and derive meaning from human languages."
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
		{ title: "Personal Information", body: "Update your personal details and contact information.", s: a },
		{ title: "Security", body: "Manage your password, two-factor authentication, and sessions.", s: b },
		{ title: "Notifications", body: "Choose what you want to be notified about and how.", s: c },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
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
	BreadcrumbsDemo,
	DisclosureDemo,
	DisclosureGroupDemo,
	DropdownDemo,
	Link,
	LinkDemo,
	LinkButtonDemo,
	MenuDemo,
	PaginationDemo,
	TabsKitDemo,
};

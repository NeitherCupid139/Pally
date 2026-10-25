// 套件 · 导航族 —— Breadcrumbs / Link / LinkButton / Pagination / Tabs /
// Menu / Dropdown / Disclosure(-Group)。
//
// 视觉规格（桌面档）：Breadcrumbs 行距 6、条目 14 medium muted、分隔
// chevron 12、末项前景色；Pagination 页码钮 32 胶囊、hover default-hover、
// active default 底、nav 钮 px 10；Tabs 是分段控件形态——default 底轨道
// p 4 胶囊、触发钮 h 32 px 16、选中项白胶囊（segment + surface 影）；
// Menu / Dropdown 为自绘浮层（白卡 p 4、条目 min-h 36 圆角 16、hover
// default、danger 红、勾在起端）。

import { Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------

function Breadcrumbs(props: { items: string[] }) {
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5, flexWrap: "wrap" }}>
			{props.items.map((item, index) => (
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
					<If when={index < props.items.length - 1}>
						<Button onPress={() => {}} accessibilityLabel={item} style={{ paddingVertical: 2 }} hoverStyle={{}}>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
								{item}
							</Text>
						</Button>
						<Icon name="chevron-right" size={12} color={T.muted} />
					</If>
					<If when={index === props.items.length - 1}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							{item}
						</Text>
					</If>
				</View>
			))}
		</View>
	);
}

function BreadcrumbsDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Breadcrumbs items={["Docs", "Components", "Breadcrumbs"]} />
			</DemoBlock>
			<DemoBlock title="Separator">
				<View style={{ gap: space.x3 }}>
					<Breadcrumbs items={["Home", "Library", "Data"]} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>Home</Text>
						<View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: T.muted }} />
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>Library</Text>
						<View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: T.muted }} />
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Data</Text>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Collapsed">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
					<Button onPress={() => {}} accessibilityLabel="Home" style={{ paddingVertical: 2 }} hoverStyle={{}}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>Home</Text>
					</Button>
					<Icon name="chevron-right" size={12} color={T.muted} />
					<StyledButton label="More" variant={1} size="sm" icon="ellipsis" iconOnly />
					<Icon name="chevron-right" size={12} color={T.muted} />
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Components</Text>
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
// Tabs（分段控件形态）
// ---------------------------------------------------------------------------

function Tabs(props: { tabs: string[]; panels: string[]; underlined?: boolean }) {
	const active = signal(0);
	return (
		<View style={{ gap: space.x3, width: 448 }}>
			<If
				when={props.underlined}
				else={
					<View
						style={{
							flexDirection: "row",
							gap: space.x0_5,
							padding: space.x1,
							backgroundColor: T.defaultBg,
							borderRadius: 999,
							alignSelf: "flex-start",
						}}
					>
						{props.tabs.map((label, index) => (
							<If
								when={active() === index}
								else={
									<Button
										onPress={() => active.set(index)}
										accessibilityLabel={label}
										style={{
											height: 32,
											paddingHorizontal: space.x4,
											alignItems: "center",
											justifyContent: "center",
											borderRadius: 999,
										}}
										hoverStyle={{}}
									>
										<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
											{label}
										</Text>
									</Button>
								}
							>
								<View
									style={{
										height: 32,
										paddingHorizontal: space.x4,
										alignItems: "center",
										justifyContent: "center",
										borderRadius: 999,
										backgroundColor: T.surface,
										boxShadow: TShadow.surface,
									}}
								>
									<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
										{label}
									</Text>
								</View>
							</If>
						))}
					</View>
				}
			>
				<View style={{ borderBottomWidth: 1, borderColor: T.separator, alignSelf: "stretch" }}>
					<View style={{ flexDirection: "row", gap: space.x4, paddingHorizontal: space.x2 }}>
						{props.tabs.map((label, index) => (
							<If
								when={active() === index}
								else={
									<Button
										onPress={() => active.set(index)}
										accessibilityLabel={label}
										style={{ paddingVertical: space.x2 }}
										hoverStyle={{}}
									>
										<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
											{label}
										</Text>
									</Button>
								}
							>
								<View style={{ paddingVertical: space.x2, borderBottomWidth: 2, borderColor: T.accent }}>
									<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
										{label}
									</Text>
								</View>
							</If>
						))}
					</View>
				</View>
			</If>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>{props.panels[active()] ?? ""}</Text>
		</View>
	);
}

function TabsKitDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Tabs
					tabs={["Account", "Password", "Settings"]}
					panels={[
						"Make changes to your account here. Click save when you're done.",
						"Change your password here. After saving, you'll be logged out.",
						"Configure your preferences and notifications.",
					]}
				/>
			</DemoBlock>
			<DemoBlock title="Underlined Variant">
				<Tabs
					underlined
					tabs={["Overview", "Analytics", "Reports"]}
					panels={[
						"Overview of your project activity.",
						"Traffic and engagement analytics.",
						"Generated reports and exports.",
					]}
				/>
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
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<StyledButton label="Open menu" icon="chevron-down" onPress={() => open.update((v) => !v)} />
					<If when={open()}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
							<MenuBody
								items={items}
								picked={() => picked()}
								onPick={(label) => {
									picked.set(label);
									open.set(false);
								}}
							/>
						</View>
					</If>
				</View>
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
	const picked = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<StyledButton label="Open dropdown" icon="chevron-down" onPress={() => open.update((v) => !v)} />
					<If when={open()}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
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
						</View>
					</If>
				</View>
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
	LinkDemo,
	LinkButtonDemo,
	MenuDemo,
	PaginationDemo,
	TabsKitDemo,
};

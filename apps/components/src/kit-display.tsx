// 套件 · 展示族 —— Badge / Chip / TagGroup / Avatar(-Group) / Card / Separator /
// Surface / Toolbar / Kbd / Typography / Text / Table / ListBox / ListGroup。
//
// 视觉规格（桌面档）：Badge min 28 胶囊 text-xs；Chip 圆角 16、px 8 py 2、
// 12 medium（soft 档 = soft 底 + soft-foreground，solid = 实底）；Avatar
// sm 32 / md 40 / lg 48、fallback 缩写 bg-default、soft 档 soft 底；Card
// p 16 gap 12 白底 + surface 影；ListBox 白卡 p 8、条目 min-h 36 圆角 16、
// hover default、选中 accent-soft；Table primary = surface-secondary 底白行。

import { Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// Chip / TagGroup / Badge
// ---------------------------------------------------------------------------

type ChipColor = "accent" | "success" | "warning" | "danger" | "default";

const CHIP_PALETTE: Record<ChipColor, { solid: [string, string]; softBg: string; fg: string }> = {
	accent: { solid: [T.accent, T.accentFg], softBg: T.accentSoft, fg: T.accentSoftFg },
	success: { solid: [T.success, T.foreground], softBg: T.successSoft, fg: T.successSoftFg },
	warning: { solid: [T.warning, T.foreground], softBg: T.warningSoft, fg: T.warningSoftFg },
	danger: { solid: [T.danger, T.dangerFg], softBg: T.dangerSoft, fg: T.dangerSoftFg },
	default: { solid: [T.defaultBg, T.foreground], softBg: T.defaultSoft, fg: T.foreground },
};

/** chip：圆角 16、px 8 py 2、12 medium；soft 档 soft 底 + soft-foreground。 */
function Chip(props: {
	children: string;
	color?: ChipColor;
	solid?: boolean;
	soft?: boolean;
	size?: "sm" | "md" | "lg";
	closable?: boolean;
	onClose?: () => void;
}) {
	const entry = CHIP_PALETTE[props.color ?? "default"];
	const [bg, fg] = props.solid ? entry.solid : [props.soft ? entry.softBg : T.defaultBg, entry.fg];
	const px = props.size === "sm" ? 4 : props.size === "lg" ? 12 : 8;
	const font = props.size === "lg" ? text.sm.size : text.xs.size;
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 2,
				borderRadius: 16,
				paddingHorizontal: px,
				paddingVertical: props.size === "lg" ? 4 : 2,
				backgroundColor: bg,
				alignSelf: "flex-start",
			}}
		>
			<Text style={{ fontSize: font, fontWeight: "500", lineHeight: 20, color: fg }}>
				{props.children}
			</Text>
			<If when={props.closable}>
				<Button
					onPress={() => props.onClose?.()}
					accessibilityLabel={`Remove ${props.children}`}
					style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
					hoverStyle={{}}
				>
					<Icon name="x" size={12} color={fg} />
				</Button>
			</If>
		</View>
	);
}

function ChipDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Chip>Default</Chip>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
					<Chip color="accent" soft>Accent</Chip>
					<Chip color="success" soft>Success</Chip>
					<Chip color="warning" soft>Warning</Chip>
					<Chip color="danger" soft>Danger</Chip>
					<Chip color="default" soft>Default</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="Solid Variant">
				<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
					<Chip color="accent" solid>Solid</Chip>
					<Chip color="success" solid>Solid</Chip>
					<Chip color="warning" solid>Solid</Chip>
					<Chip color="danger" solid>Solid</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x2, alignItems: "center" }}>
					<Chip size="sm" color="accent" soft>Small</Chip>
					<Chip size="md" color="accent" soft>Medium</Chip>
					<Chip size="lg" color="accent" soft>Large</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="With Close Button">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<Chip color="accent" soft closable>Removable</Chip>
					<Chip color="danger" soft closable>Deprecated</Chip>
				</View>
			</DemoBlock>
		</View>
	);
}

function TagGroupDemo() {
	const tags = signal(["Work", "Personal", "Urgent", "Ideas", "Later"]);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Tags</Text>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x1_5 }}>
						{["Travel", "Food", "Music"].map((tag) => (
							<Chip color="accent" soft>{tag}</Chip>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Removable">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Tags</Text>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x1_5 }}>
						{tags().map((tag) => (
							<Chip
								color="accent"
								soft
								closable
								onClose={() => tags.update((prev) => prev.filter((t) => t !== tag))}
							>
								{tag}
							</Chip>
						))}
					</View>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						{tags().length === 0 ? "All tags removed" : `${tags().length} tags remaining`}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

/** Badge：min 28 胶囊、12 medium、边框 1 background；sm 16 / lg 32。 */
function Badge(props: {
	children?: string;
	dot?: boolean;
	color?: ChipColor;
	size?: "sm" | "md" | "lg";
}) {
	const color = props.color ?? "default";
	const fg = CHIP_PALETTE[color].fg;
	const dims =
		props.size === "sm"
			? { min: 16, font: 10, radius: 8 }
			: props.size === "lg"
				? { min: 32, font: text.sm.size, radius: 16 }
				: { min: 28, font: text.xs.size, radius: 999 };
	return (
		<View
			style={{
				minWidth: props.dot ? dims.min - 12 : dims.min,
				height: props.dot ? undefined : dims.min,
				borderRadius: props.dot ? 999 : dims.radius,
				borderWidth: 1,
				borderColor: T.background,
				backgroundColor: T.defaultBg,
				alignItems: "center",
				justifyContent: "center",
				paddingHorizontal: props.dot ? 0 : 6,
				alignSelf: "flex-start",
			}}
		>
			<If when={props.dot ?? false}>
				<View style={{ width: 6, height: 6, borderRadius: 3, marginVertical: 7, backgroundColor: fg }} />
			</If>
			<If when={!props.dot}>
				<Text style={{ fontSize: dims.font, fontWeight: "500", color: fg }}>{props.children ?? ""}</Text>
			</If>
		</View>
	);
}

function BadgeDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Badge>12</Badge>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<Badge color="accent">12</Badge>
					<Badge color="success">New</Badge>
					<Badge color="warning">14</Badge>
					<Badge color="danger">99+</Badge>
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x2, alignItems: "center" }}>
					<Badge size="sm" color="accent">5</Badge>
					<Badge size="md" color="accent">12</Badge>
					<Badge size="lg" color="accent">150</Badge>
				</View>
			</DemoBlock>
			<DemoBlock title="Dot">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<Badge dot color="accent" />
					<Badge dot color="success" />
					<Badge dot color="danger" />
				</View>
			</DemoBlock>
			<DemoBlock title="With Avatar">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x2 }}>
					<Avatar name="JG" size="md" color="accent" soft />
					<View style={{ marginTop: -6, marginLeft: -10 }}>
						<Badge size="sm" color="danger">3</Badge>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Avatar / AvatarGroup
// ---------------------------------------------------------------------------

/** Avatar：sm 32 / md 40 / lg 48、圆形、缩写 fallback；soft 档 soft 底。 */
function Avatar(props: {
	name: string;
	size?: "sm" | "md" | "lg";
	color?: ChipColor;
	soft?: boolean;
	bordered?: boolean;
	ring?: boolean;
}) {
	const size = props.size === "sm" ? 32 : props.size === "lg" ? 48 : 40;
	const font = props.size === "sm" ? text.xs.size : props.size === "lg" ? text.base.size : text.sm.size;
	const entry = CHIP_PALETTE[props.color ?? "default"];
	return (
		<View
			style={{
				width: size,
				height: size,
				borderRadius: size / 2,
				backgroundColor: props.soft ? entry.softBg : T.defaultBg,
				alignItems: "center",
				justifyContent: "center",
				boxShadow: props.bordered || props.ring ? `0 0 0 2px ${T.background}` : undefined,
			}}
		>
			<Text style={{ fontSize: font, fontWeight: "500", color: entry.fg }}>{props.name}</Text>
		</View>
	);
}

function AvatarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Avatar name="JG" />
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x3, alignItems: "center" }}>
					<Avatar name="SM" size="sm" />
					<Avatar name="MD" size="md" />
					<Avatar name="LG" size="lg" />
				</View>
			</DemoBlock>
			<DemoBlock title="Colors (soft)">
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					<Avatar name="AC" color="accent" soft />
					<Avatar name="SU" color="success" soft />
					<Avatar name="WA" color="warning" soft />
					<Avatar name="DA" color="danger" soft />
				</View>
			</DemoBlock>
			<DemoBlock title="Bordered">
				<Avatar name="JG" color="accent" soft bordered />
			</DemoBlock>
		</View>
	);
}

function AvatarGroupDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row" }}>
					<Avatar name="JG" color="accent" soft ring />
					<View style={{ marginLeft: -8 }}>
						<Avatar name="VL" color="success" soft ring />
					</View>
					<View style={{ marginLeft: -8 }}>
						<Avatar name="MK" color="warning" soft ring />
					</View>
					<View style={{ marginLeft: -8 }}>
						<Avatar name="AN" color="danger" soft ring />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Count">
				<View style={{ flexDirection: "row" }}>
					<Avatar name="JG" color="accent" soft ring />
					<View style={{ marginLeft: -8 }}>
						<Avatar name="VL" color="success" soft ring />
					</View>
					<View style={{ marginLeft: -8 }}>
						<Avatar name="+5" color="default" soft ring />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Grid">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x3 }}>
					{["JG", "VL", "MK", "AN", "RS", "TP"].map((name, index) => (
						<Avatar
							name={name}
							color={["accent", "success", "warning", "danger", "default", "accent"][index] as ChipColor}
							soft
						/>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Card / Separator / Surface / Toolbar / Kbd
// ---------------------------------------------------------------------------

/** Card：白底、p 16、gap 12、title 14 medium / description 14 muted。 */
function Card(props: {
	title?: string;
	description?: string;
	secondary?: boolean;
	footer?: JSX.Element;
	children?: JSX.Element;
	width?: number;
}) {
	return (
		<View
			style={{
				gap: space.x3,
				padding: space.x4,
				width: props.width ?? 360,
				borderRadius: 24,
				backgroundColor: props.secondary ? T.surfaceSecondary : T.surface,
				boxShadow: TShadow.surface,
			}}
		>
			<If when={!!props.title}>
				<View style={{ gap: space.x0_5 }}>
					<Text style={{ fontSize: text.sm.size, lineHeight: 24, fontWeight: "500", color: T.foreground }}>
						{props.title}
					</Text>
					<If when={!!props.description}>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
							{props.description}
						</Text>
					</If>
				</View>
			</If>
			<View style={{ gap: space.x1 }}>{props.children}</View>
			<If when={!!props.footer}>{props.footer}</If>
		</View>
	);
}

function CardDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Card title="Create project" description="Deploy your new project in one-click.">
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						You can always change this later.
					</Text>
				</Card>
			</DemoBlock>
			<DemoBlock title="With Footer">
				<Card
					title="Create project"
					description="Deploy your new project in one-click."
					footer={
						<View style={{ flexDirection: "row", gap: space.x2, justifyContent: "flex-end" }}>
							<Button
								onPress={() => {}}
								accessibilityLabel="Cancel"
								style={{ height: 32, paddingHorizontal: 12, alignItems: "center", borderRadius: 999, backgroundColor: T.defaultBg }}
								hoverStyle={{ backgroundColor: T.defaultHover }}
							>
								<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Cancel</Text>
							</Button>
							<Button
								onPress={() => {}}
								accessibilityLabel="Deploy"
								style={{ height: 32, paddingHorizontal: 12, alignItems: "center", borderRadius: 999, backgroundColor: T.accent }}
								hoverStyle={{ backgroundColor: T.accentHover }}
							>
								<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.accentFg }}>Deploy</Text>
							</Button>
						</View>
					}
				>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						Your project will be deployed to the selected environment.
					</Text>
				</Card>
			</DemoBlock>
			<DemoBlock title="Secondary">
				<Card secondary title="Secondary surface" description="The secondary surface variant.">
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>Card content.</Text>
				</Card>
			</DemoBlock>
		</View>
	);
}

function SeparatorDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x3, width: 320 }}>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Content above</Text>
					<View style={{ height: 1, backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Content below</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Vertical">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center", height: 40 }}>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Left</Text>
					<View style={{ width: 1, alignSelf: "stretch", backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Center</Text>
					<View style={{ width: 1, alignSelf: "stretch", backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Right</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function SurfaceDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Default">
				<View
					style={{
						padding: space.x4,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						width: 360,
					}}
				>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Default surface (white)</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Secondary and Tertiary">
				<View style={{ gap: space.x3 }}>
					<View style={{ padding: space.x4, borderRadius: 24, backgroundColor: T.surfaceSecondary, width: 360 }}>
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Secondary surface</Text>
					</View>
					<View style={{ padding: space.x4, borderRadius: 24, backgroundColor: T.surfaceTertiary, width: 360 }}>
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Tertiary surface</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

function ToolbarDemo() {
	const iconRow = (
		<>
			{[
				{ icon: "bold", label: "Bold" },
				{ icon: "italic", label: "Italic" },
				{ icon: "underline", label: "Underline" },
				{ icon: "strikethrough", label: "Strikethrough" },
			].map((item, index) => (
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Button
						onPress={() => {}}
						accessibilityLabel={item.label}
						style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 12 }}
						hoverStyle={{ backgroundColor: T.defaultBg }}
					>
						<Icon name={item.icon} size={16} color={T.foreground} />
					</Button>
					<If when={index < 3}>
						<View style={{ width: 1, height: 16, backgroundColor: "rgba(24,24,27,0.15)" }} />
					</If>
				</View>
			))}
		</>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row" }}>{iconRow}</View>
			</DemoBlock>
			<DemoBlock title="Attached">
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
						padding: space.x1,
						alignSelf: "flex-start",
					}}
				>
					{iconRow}
				</View>
			</DemoBlock>
			<DemoBlock title="Vertical">
				<View
					style={{
						flexDirection: "column",
						alignItems: "center",
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
						padding: space.x1,
						alignSelf: "flex-start",
					}}
				>
					{[
						{ icon: "bold", label: "Bold" },
						{ icon: "italic", label: "Italic" },
						{ icon: "underline", label: "Underline" },
					].map((item, index) => (
						<View style={{ flexDirection: "column", alignItems: "center" }}>
							<Button
								onPress={() => {}}
								accessibilityLabel={item.label}
								style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 12 }}
								hoverStyle={{ backgroundColor: T.defaultBg }}
							>
								<Icon name={item.icon} size={16} color={T.foreground} />
							</Button>
							<If when={index < 2}>
								<View style={{ width: 16, height: 1, backgroundColor: "rgba(24,24,27,0.15)" }} />
							</If>
						</View>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

/** Kbd：h 24、圆角 8、bg default、px 8、14 medium muted。 */
function Kbd(props: { children: string; light?: boolean }) {
	return (
		<View
			style={{
				height: 24,
				borderRadius: 8,
				paddingHorizontal: space.x2,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: props.light ? "transparent" : T.defaultBg,
				alignSelf: "flex-start",
			}}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
				{props.children}
			</Text>
		</View>
	);
}

function KbdDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
					<Kbd>⌘</Kbd>
					<Kbd>K</Kbd>
				</View>
			</DemoBlock>
			<DemoBlock title="Combinations">
				<View style={{ gap: space.x3 }}>
					<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
						<Kbd>⌘</Kbd>
						<Kbd>⇧</Kbd>
						<Kbd>P</Kbd>
					</View>
					<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
						<Kbd>Ctrl</Kbd>
						<Kbd>Alt</Kbd>
						<Kbd>Delete</Kbd>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Light">
				<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
					<Kbd light>Esc</Kbd>
					<Kbd light>Tab</Kbd>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Typography / Text
// ---------------------------------------------------------------------------

function TypographyDemo() {
	const samples: Array<{ label: string; style: { fontSize: number; fontWeight: "400" | "500" | "700" } }> = [
		{ label: "Heading 1", style: { fontSize: 40, fontWeight: "700" } },
		{ label: "Heading 2", style: { fontSize: 32, fontWeight: "700" } },
		{ label: "Heading 3", style: { fontSize: 26, fontWeight: "700" } },
		{ label: "Heading 4", style: { fontSize: 21, fontWeight: "700" } },
		{ label: "Title", style: { fontSize: 17, fontWeight: "500" } },
		{ label: "Body", style: { fontSize: text.sm.size, fontWeight: "400" } },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					{samples.map((sample) => (
						<Text style={{ ...sample.style, color: T.foreground }}>{sample.label}</Text>
					))}
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						Muted body text for secondary information.
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function TextKitDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Text style={{ fontSize: text.sm.size, color: T.foreground }}>The quick brown fox jumps over the lazy dog</Text>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: 24, fontWeight: "700", color: T.foreground }}>Large text</Text>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>Medium text</Text>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>Small text</Text>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>Tiny muted text</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Muted">
				<Text style={{ fontSize: text.sm.size, color: T.muted }}>
					Secondary information that provides additional context.
				</Text>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

const TABLE_ROWS = [
	{ status: "Paid", email: "ken99@yahoo.com", amount: "$316.00", method: "Credit Card" },
	{ status: "Pending", email: "abe45@gmail.com", amount: "$242.00", method: "PayPal" },
	{ status: "Paid", email: "monserrat44@gmail.com", amount: "$843.00", method: "Apple Pay" },
	{ status: "Failed", email: "sydney76@gmail.com", amount: "$874.00", method: "Credit Card" },
];

function Table(props: { secondary?: boolean }) {
	const picked = signal("");
	const columns = ["Status", "Email", "Amount", "Method"];
	return (
		<View
			style={{
				backgroundColor: props.secondary ? "transparent" : T.surfaceSecondary,
				borderRadius: props.secondary ? 0 : 20,
				padding: props.secondary ? 0 : 4,
				alignSelf: "stretch",
			}}
		>
			<View style={{ gap: props.secondary ? 0 : space.x0_5 }}>
				<View
					style={{
						flexDirection: "row",
						backgroundColor: props.secondary ? "transparent" : T.surface,
						borderTopLeftRadius: props.secondary ? 0 : 16,
						borderTopRightRadius: props.secondary ? 0 : 16,
						paddingHorizontal: space.x3,
						paddingVertical: space.x2_5,
					}}
				>
					{columns.map((column, index) => (
						<Text
							style={{
								flex: index === 1 ? 2 : 1,
								fontSize: text.sm.size,
								fontWeight: "500",
								color: T.muted,
							}}
						>
							{column}
						</Text>
					))}
				</View>
				{TABLE_ROWS.map((row) => (
					<Button
						onPress={() => picked.set(row.email)}
						accessibilityLabel={row.email}
						style={{
							flexDirection: "row",
							backgroundColor: props.secondary ? "transparent" : T.surface,
							borderBottomWidth: props.secondary ? 1 : 0,
							borderColor: "rgba(24,24,27,0.1)",
							borderRadius: props.secondary ? 0 : 16,
							paddingHorizontal: space.x3,
							paddingVertical: space.x2_5,
						}}
						hoverStyle={{ backgroundColor: props.secondary ? "rgba(235,235,236,0.5)" : T.surface }}
					>
						<Text
							style={{
								flex: 1,
								fontSize: text.sm.size,
								fontWeight: "500",
								color:
									row.status === "Paid"
										? T.successSoftFg
										: row.status === "Pending"
											? T.warningSoftFg
											: T.dangerSoftFg,
							}}
						>
							{row.status}
						</Text>
						<Text style={{ flex: 2, fontSize: text.sm.size, color: T.foreground }}>{row.email}</Text>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{row.amount}</Text>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.muted }}>{row.method}</Text>
					</Button>
				))}
			</View>
			<If when={!!picked()}>
				<View style={{ padding: space.x2 }}>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>{`Selected: ${picked()}`}</Text>
				</View>
			</If>
		</View>
	);
}

function TableDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Table />
			</DemoBlock>
			<DemoBlock title="Secondary Variant">
				<Table secondary />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ListBox / ListGroup
// ---------------------------------------------------------------------------

const LIST_ITEMS = [
	{ id: "home", label: "Home", icon: "house" },
	{ id: "search", label: "Search", icon: "search" },
	{ id: "notifications", label: "Notifications", icon: "bell" },
	{ id: "settings", label: "Settings", icon: "settings" },
];

/** ListBox：白卡 p 8、条目 min-h 36 圆角 16、hover default、选中 accent-soft。 */
function ListBox(props: { multiple?: boolean; width?: number }) {
	const selected = signal<Set<string>>(new Set(["search"]));
	const toggle = (id: string) => () =>
		selected.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else {
				if (!props.multiple) return new Set([id]);
				next.add(id);
			}
			return next;
		});
	return (
		<View
			style={{
				width: props.width ?? 288,
				borderRadius: 20,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				padding: space.x1,
			}}
		>
			{LIST_ITEMS.map((item) => (
				<Button
					onPress={toggle(item.id)}
					accessibilityLabel={item.label}
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x3,
						minHeight: 36,
						paddingHorizontal: space.x2,
						paddingVertical: space.x1_5,
						borderRadius: 16,
						backgroundColor: selected().has(item.id) ? T.accentSoft : "transparent",
					}}
					hoverStyle={{ backgroundColor: selected().has(item.id) ? T.accentSoft : T.defaultBg }}
				>
					<Icon
						name={item.icon}
						size={16}
						color={selected().has(item.id) ? T.accentSoftFg : T.muted}
					/>
					<Text
						style={{
							flex: 1,
							fontSize: text.sm.size,
							color: selected().has(item.id) ? T.accentSoftFg : T.foreground,
						}}
					>
						{item.label}
					</Text>
					<If when={selected().has(item.id)}>
						<Icon name="check" size={16} color={T.accent} />
					</If>
				</Button>
			))}
		</View>
	);
}

function ListBoxDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<ListBox />
			</DemoBlock>
			<DemoBlock title="Multiple Selection">
				<ListBox multiple />
			</DemoBlock>
		</View>
	);
}

/** ListGroup：分节标题 + 条目（移动端列表形态）。 */
function ListGroupDemo() {
	const row = (item: (typeof LIST_ITEMS)[number]) => (
		<Button
			onPress={() => {}}
			accessibilityLabel={item.label}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				minHeight: 36,
				paddingHorizontal: space.x2,
				borderRadius: 12,
			}}
			hoverStyle={{ backgroundColor: T.defaultBg }}
		>
			<Icon name={item.icon} size={16} color={T.muted} />
			<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{item.label}</Text>
		</Button>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1, width: 320 }}>
					<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted }}>SECTION 1</Text>
					{LIST_ITEMS.slice(0, 2).map(row)}
					<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted, marginTop: space.x2 }}>SECTION 2</Text>
					{LIST_ITEMS.slice(2).map(row)}
				</View>
			</DemoBlock>
		</View>
	);
}

export {
	AvatarDemo,
	AvatarGroupDemo,
	BadgeDemo,
	CardDemo,
	ChipDemo,
	KbdDemo,
	ListBoxDemo,
	ListGroupDemo,
	SeparatorDemo,
	SurfaceDemo,
	TableDemo,
	TagGroupDemo,
	TextKitDemo,
	ToolbarDemo,
	TypographyDemo,
};

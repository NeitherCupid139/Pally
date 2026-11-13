// 套件 · 展示族 —— Badge / Chip / TagGroup / Avatar(-Group) / Card / Separator /
// Surface / Toolbar / Kbd / Typography / Text / Table / ListBox / ListGroup。
//
// 视觉规格（桌面档）：Badge = Anchor 锚定 + 四角
// placement 外抛 min/4、primary/secondary/soft × 五色、sm 16 / md 28 / lg 32
// 胶囊或圆点 + 1px background 描边；Chip 圆角 16、px 8 py 2、
// 12 medium（soft 档 = soft 底 + soft-foreground，solid = 实底）；Avatar
// 对照 原规格 avatar.css：sm 32 / md 40 / lg 48 圆形（CSS rounded-2xl/3xl
// 落在方形上被夹成半边）、fallback 满幅 bg-default + color 的 soft-foreground
// 文字色、soft 档透明容器 + soft 底、图片 absolute 满幅 cover 盖 fallback；
// AvatarGroup 对照 avatar-group.css：-8 负边距重叠、clip 新月缝 = radial mask
// 的底色垫片圆近似（seamColor 须配底）、ring = 0 0 0 2px background 缝环、
// grid gap 12 无重叠、max 自动 +N / count 显式计数；Card 对照 card.css：
// flex col gap 12 p 16 圆角 24 + surface 影（transparent 无底无影），四档
// 语义底 default=surface 白 / secondary=surface-secondary /
// tertiary=surface-tertiary，header 无内距、title 14/24 medium、
// description 14/20 muted、content gap 4、footer row；ListBox 白卡 p 8、
// 条目 min-h 36 圆角 16、
// hover default、选中 accent-soft；Table 对照 原规格 table.css：primary
// 灰底容器（圆角 20、overflow hidden = root 的 overflow-clip）+ 白卡表体（圆角
// 16、行 hover surface/40、选中 surface/10）、secondary 透明行 + 圆角灰表头卡，
// th 12 medium muted 带列间 1×16 竖线、单元格 px 16 py 12、格内文字 flexShrink
// 换行；表体可给 minWidth 装进横向 Scroll（= Table.ScrollContainer + min-w-*），
// Custom Cells 六列定宽 824 走横向滚动（2026-10-26 人工报溢出后改）；纵向滚动的
// 表体走 TableScrollBody 裁切盒——圆角属于视口不属于首末行，滚到哪里上下四角都在。

import { PanResponder, Scroll, Text, View, reduceMotion, signal, type JSX, type ScrollEvent, type TextStyle, type ViewStyle } from "nsh";
import { Image } from "nsh";
import { Button, type TextViewStyles } from "nsh/base";
import { shadow, space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, Spinner, StyledButton, T, TShadow } from "./kit";
import { MOTION_FEEDBACK } from "./motion";
import { CloseButton } from "./kit-buttons";
import { Alert } from "./kit-feedback";
import { Checkbox, FieldLabel, Input } from "./kit-forms";
import { Link } from "./kit-navigation";

// ---------------------------------------------------------------------------
// Chip / TagGroup / Badge
// ---------------------------------------------------------------------------

type ChipColor = "accent" | "success" | "warning" | "danger" | "default";

const chipPalette = (name: ChipColor): { solid: [string, string]; softBg: string; fg: string } => {
	const palette: Record<ChipColor, { solid: [string, string]; softBg: string; fg: string }> = {
		accent: { solid: [T.accent, T.accentFg], softBg: T.accentSoft, fg: T.accentSoftFg },
		success: { solid: [T.success, T.foreground], softBg: T.successSoft, fg: T.successSoftFg },
		warning: { solid: [T.warning, T.foreground], softBg: T.warningSoft, fg: T.warningSoftFg },
		danger: { solid: [T.danger, T.dangerFg], softBg: T.dangerSoft, fg: T.dangerSoftFg },
		default: { solid: [T.defaultBg, T.foreground], softBg: T.defaultSoft, fg: T.foreground },
	};
	return palette[name];
};

/** chip：圆角 16、px 8 py 2、12 medium；soft 档 soft 底 + soft-foreground。 */
function Chip(props: {
	children: string;
	color?: ChipColor;
	solid?: boolean;
	soft?: boolean;
	size?: "sm" | "md" | "lg";
	/** lucide 图标，排在文案前、12px 同前景色（文档里 Chip 内的 CircleCheckFill 等）。 */
	icon?: IconsName;
	closable?: boolean;
	onClose?: () => void;
}) {
	const entry = () => chipPalette(props.color ?? "default");
	const bg = () => {
		const palette = entry();
		return props.solid ? palette.solid[0] : props.soft ? palette.softBg : T.defaultBg;
	};
	const fg = () => (props.solid ? entry().solid[1] : entry().fg);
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
				backgroundColor: bg(),
				alignSelf: "flex-start",
			}}
		>
			<If when={!!props.icon}>
				<Icons name={props.icon ?? "check"} size={12} color={fg()} />
			</If>
			<Text style={{ fontSize: font, fontWeight: "500", lineHeight: 20, color: fg() }}>
				{props.children}
			</Text>
			<If when={props.closable}>
				<Button
					onPress={() => props.onClose?.()}
					accessibilityLabel={`移除 ${props.children}`}
					style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center", borderRadius: 8 }}
					hoverStyle={{}}
				>
					<Icons name="x" size={12} color={fg()} />
				</Button>
			</If>
		</View>
	);
}

function ChipDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<Chip>默认</Chip>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
					<Chip color="accent" soft>强调</Chip>
					<Chip color="success" soft>成功</Chip>
					<Chip color="warning" soft>警告</Chip>
					<Chip color="danger" soft>危险</Chip>
					<Chip color="default" soft>默认</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="实底形态">
				<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
					<Chip color="accent" solid>实底</Chip>
					<Chip color="success" solid>实底</Chip>
					<Chip color="warning" solid>实底</Chip>
					<Chip color="danger" solid>实底</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", gap: space.x2, alignItems: "center" }}>
					<Chip size="sm" color="accent" soft>小</Chip>
					<Chip size="md" color="accent" soft>中</Chip>
					<Chip size="lg" color="accent" soft>大</Chip>
				</View>
			</DemoBlock>
			<DemoBlock title="带关闭按钮">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<Chip color="accent" soft closable>可移除</Chip>
					<Chip color="danger" soft closable>已弃用</Chip>
				</View>
			</DemoBlock>
		</View>
	);
}

function TagGroupDemo() {
	const tags = signal(["工作", "个人", "紧急", "想法", "稍后"]);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>标签</Text>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x1_5 }}>
						{["旅行", "美食", "音乐"].map((tag) => (
							<Chip color="accent" soft>{tag}</Chip>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="可移除">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>标签</Text>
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
						{tags().length === 0 ? "所有标签已移除" : `剩余 ${tags().length} 个标签`}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

type BadgeColor = "default" | "accent" | "success" | "warning" | "danger";
type BadgeVariant = "primary" | "secondary" | "soft";
type BadgeSize = "sm" | "md" | "lg";
type BadgePlacement = "top-right" | "top-left" | "bottom-right" | "bottom-left";

/** color × variant → [bg, fg]，逐条对照 badge.css 的 compound variants。 */
const badgePair = (color: BadgeColor, variant: BadgeVariant): [string, string] => {
	const palette: Record<BadgeColor, Record<BadgeVariant, [string, string]>> = {
		accent: {
			primary: [T.accent, T.accentFg],
			secondary: [T.defaultBg, T.accentSoftFg],
			soft: [T.accentSoft, T.accentSoftFg],
		},
		default: {
			primary: [T.defaultBg, T.foreground],
			secondary: [T.defaultBg, T.foreground],
			soft: [T.defaultSoft, T.foreground],
		},
		success: {
			primary: [T.success, T.successFg],
			secondary: [T.defaultBg, T.successSoftFg],
			soft: [T.successSoft, T.successSoftFg],
		},
		warning: {
			primary: [T.warning, T.warningFg],
			secondary: [T.defaultBg, T.warningSoftFg],
			soft: [T.warningSoft, T.warningSoftFg],
		},
		danger: {
			primary: [T.danger, T.dangerFg],
			secondary: [T.defaultBg, T.dangerSoftFg],
			soft: [T.dangerSoft, T.dangerSoftFg],
		},
	};
	return palette[color][variant];
};

/** min 高与圆角：CSS 原值（sm 12 / md 24 / lg 16）都 ≥ min 高的一半，渲染时
 * 被夹成胶囊或圆，这里直接落夹后的值。 */
const BADGE_SIZES: Record<BadgeSize, { min: number; font: number; line: number; radius: number }> = {
	sm: { min: 16, font: 10, line: 13, radius: 8 },
	md: { min: 28, font: 12, line: 16, radius: 14 },
	lg: { min: 32, font: 14, line: 20, radius: 16 },
};

/** BadgeAnchor：relative 包裹层，锚定元素与 Badge 并排（inline-flex 语义）。 */
function BadgeAnchor(props: { children: JSX.Element | JSX.Element[] }) {
	return (
		<View style={{ position: "relative", flexDirection: "row", alignSelf: "flex-start" }}>
			{props.children}
		</View>
	);
}

/** Badge：min 高胶囊/圆 + 1px background 描边；无内容 = 圆点。
 * placement 默认 top-right（原规格的 placement class 恒为 absolute，须配
 * BadgeAnchor 用）——CSS 的 translate(±25%) 按自身宽高算，NSH transform 只收
 * 数字，这里按 min 高的四分之一外抛：高度恰为 min（精确），宽文字档横向差
 * ≤2px。 */
function Badge(props: {
	children?: string | number;
	/** lucide 图标档（With Content 的 Bell）。 */
	icon?: IconsName;
	color?: BadgeColor;
	variant?: BadgeVariant;
	size?: BadgeSize;
	placement?: BadgePlacement;
	standalone?: boolean;
	style?: ViewStyle;
}) {
	const dims = BADGE_SIZES[props.size ?? "md"];
	const bg = () => badgePair(props.color ?? "default", props.variant ?? "primary")[0];
	const fg = () => badgePair(props.color ?? "default", props.variant ?? "primary")[1];
	const dot = props.children === undefined && !props.icon;
	const placement = props.placement ?? "top-right";
	const quarter = dims.min / 4;
	const style = (): ViewStyle => {
		const next: ViewStyle = {
			position: props.standalone ? "relative" : "absolute",
			zIndex: 1,
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: 2,
			borderRadius: dot ? dims.min / 2 : dims.radius,
			borderWidth: 1,
			borderColor: T.background,
			backgroundColor: bg(),
			...props.style,
		};
		if (!props.standalone && !props.style?.position) {
			if (placement.startsWith("top")) next.top = -quarter;
			else next.bottom = -quarter;
			if (placement.endsWith("right")) next.right = -quarter;
			else next.left = -quarter;
		}
		if (dot) {
			next.width = dims.min;
			next.height = dims.min;
		} else {
			next.minWidth = dims.min;
			next.minHeight = dims.min;
			next.paddingHorizontal = 2;
		}
		return next;
	};
	return (
		<View style={style()}>
			<If when={!dot}>
				<If
					when={!!props.icon}
					else={
						<Text style={{ fontSize: dims.font, fontWeight: "500", lineHeight: dims.line, color: fg() }}>
							{props.children ?? ""}
						</Text>
					}
				>
					<Icons name={props.icon ?? "bell"} size={dims.font} color={fg()} />
				</If>
			</If>
		</View>
	);
}

function BadgeDemo() {
	const colors: BadgeColor[] = ["default", "accent", "success", "warning", "danger"];
	const variants: Array<{ label: string; key: BadgeVariant }> = [
		{ label: "主要", key: "primary" },
		{ label: "次要", key: "secondary" },
		{ label: "柔和", key: "soft" },
	];
	const anchored = (badge: JSX.Element) => (
		<BadgeAnchor>
			<Avatar>张</Avatar>
			{badge}
		</BadgeAnchor>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					<BadgeAnchor>
						<Avatar>张</Avatar>
						<Badge color="danger" size="sm">5</Badge>
					</BadgeAnchor>
					<BadgeAnchor>
						<Avatar>AB</Avatar>
						<Badge color="accent" size="sm">新</Badge>
					</BadgeAnchor>
					<BadgeAnchor>
						<Avatar>CD</Avatar>
						<Badge color="success" size="sm" placement="bottom-right" />
					</BadgeAnchor>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x8 }}>
					{variants.map((variant) => (
						<View style={{ gap: space.x4 }}>
							<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.muted }}>
								{variant.label}
							</Text>
							<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
								{colors.map((color) =>
									anchored(<Badge color={color} variant={variant.key} size="sm">5</Badge>)
								)}
							</View>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{(["sm", "md", "lg"] as const).map((size) => (
						<BadgeAnchor>
							<Avatar size={size}>张</Avatar>
							<Badge color="danger" size={size}>5</Badge>
						</BadgeAnchor>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{colors.map((color) => anchored(<Badge color={color} size="sm" />))}
				</View>
			</DemoBlock>
			<DemoBlock title="位置">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x8 }}>
					{(["top-right", "top-left", "bottom-right", "bottom-left"] as const).map((placement) => (
						<View style={{ flexDirection: "column", alignItems: "center", gap: space.x2 }}>
						<BadgeAnchor>
							<Avatar>张</Avatar>
							<Badge color="accent" size="sm" placement={placement} />
						</BadgeAnchor>
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>
								{placement === "top-right" ? "右上" : placement === "top-left" ? "左上" : placement === "bottom-right" ? "右下" : "左下"}
							</Text>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="圆点">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{(["accent", "success", "warning", "danger"] as const).map((color) =>
						anchored(<Badge color={color} size="sm" placement="bottom-right" />)
					)}
				</View>
			</DemoBlock>
			<DemoBlock title="带内容">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{["5", "新", "99+"].map((label) => anchored(<Badge color="danger" size="sm">{label}</Badge>))}
					{anchored(<Badge color="accent" size="sm" icon="bell" />)}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Avatar / AvatarGroup
// ---------------------------------------------------------------------------

type AvatarColor = "default" | "accent" | "success" | "warning" | "danger";

/** color → fallback 文字色（`--{color}-soft-foreground`；default = eclipse 前景）。 */
const AVATAR_FG: Record<AvatarColor, string> = new Proxy(
	{} as Record<AvatarColor, string>,
	{
		get: (_target, key) =>
			({
				default: T.foreground,
				accent: T.accentSoftFg,
				success: T.successSoftFg,
				warning: T.warningSoftFg,
				danger: T.dangerSoftFg,
			})[key as AvatarColor],
	},
);

/** soft 档 fallback 底色（`--{color}-soft`）。 */
const AVATAR_SOFT_BG: Record<AvatarColor, string> = new Proxy(
	{} as Record<AvatarColor, string>,
	{
		get: (_target, key) =>
			({
				default: T.defaultSoft,
				accent: T.accentSoft,
				success: T.successSoft,
				warning: T.warningSoft,
				danger: T.dangerSoft,
			})[key as AvatarColor],
	},
);

/** 三档尺寸（size-8/10/12）与 fallback 字号（text-xs/sm/base）。 */
const AVATAR_SIZE = { sm: 32, md: 40, lg: 48 } as const;
const AVATAR_FONT = {
	sm: text.xs.size,
	md: text.sm.size,
	lg: text.base.size,
} as const;

/** 文档示例头像不再挂外链图源：src 缺省走首字母 fallback（中性占位）。 */
const AVATAR_IMG = {
	john: undefined,
	blue: undefined,
	green: undefined,
	purple: undefined,
	orange: undefined,
	red: undefined,
	/** Variants 的 img 行。 */
	row: [undefined, undefined, undefined, undefined, undefined],
	/** Fallback with delay：故意无效的地址。 */
	broken: "https://invalid-url-to-show-fallback.com/image.jpg",
} as const;

/** 文档示例的 fallback 文本都由全名取各词首字母。 */
const avatarInitials = (name: string) =>
	name
		.split(" ")
		.map((part) => part[0])
		.join("");

/** Avatar：容器 overflow hidden 圆形——CSS 的 rounded-2xl/3xl
 * （16/24）落在方形上被夹成半边（16 = 32/2、24 → 20 = 40/2、24 = 48/2），
 * 三档都是圆；fallback 满幅居中，default 档底 bg-default、文字取 color 的
 * soft-foreground，soft 档容器透明、fallback 用 soft 底。
 *
 * 有 src 时叠 Image（absolute 满幅 cover，加载成功盖住 fallback，失败留
 * fallback；CSS 的 250ms 透明度渐变 NSH 表达不了，直接切换）；delayMs 拖迟
 * fallback 出现（快速加载防闪——时限内没 loaded 才放行）。
 *
 * radius 对应 原规格的 className 定制（NSH 无 class 机制落成 prop）；ring
 * 只给 AvatarGroup 用——组在 CSS 里给每个成员补 2px background 缝环，NSH
 * 无法从外部给子视图加样式，落成成员自己的 prop。 */
function Avatar(props: {
	/** 文字 fallback（Avatar.Fallback 的文本）。 */
	children?: string;
	/** 图片地址（Avatar.Image 的 src）。 */
	src?: string;
	/** 图片无障碍描述（alt）。 */
	alt?: string;
	/** fallback 延迟出现的毫秒数。 */
	delayMs?: number;
	/** 图标 fallback（继承各档文字色）。 */
	icon?: IconsName;
	size?: "sm" | "md" | "lg";
	color?: AvatarColor;
	/** "soft" = 透明容器 + soft 底 fallback；缺省 default 档。 */
	variant?: "default" | "soft";
	/** 自定义圆角（默认 size/2 圆）。 */
	radius?: number;
	/** AvatarGroup 缝环（0 0 0 2px background）。 */
	ring?: boolean;
	/** 自定义像素尺寸（原规格走 className；NSH 落成 prop，卡内 16/20/56 用）。 */
	sizePx?: number;
	/** 配合 sizePx 的字号（缺省 ≤20 取 12、其余 14）。 */
	fontPx?: number;
}) {
	const size = props.sizePx ?? AVATAR_SIZE[props.size ?? "md"];
	const font =
		props.fontPx ??
		(props.sizePx !== undefined
			? props.sizePx <= 20
				? text.xs.size
				: text.sm.size
			: AVATAR_FONT[props.size ?? "md"]);
	const fg = () => AVATAR_FG[props.color ?? "default"];
	const soft = props.variant === "soft";
	// 图片加载态只服务 delayMs 的放行判断（无延迟时 fallback 恒在、被图盖住）。
	const loaded = signal(false);
	if (props.src && props.delayMs) {
		setTimeout(() => {
			if (!loaded()) showFallback.set(true);
		}, props.delayMs);
	}
	const showFallback = signal(!props.delayMs);
	return (
		<View
			style={{
				width: size,
				height: size,
				borderRadius: props.radius ?? size / 2,
				overflow: "hidden",
				flexShrink: 0,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: soft ? "transparent" : T.defaultBg,
				boxShadow: props.ring ? `0 0 0 2px ${T.background}` : undefined,
			}}
		>
			<If when={showFallback()}>
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: size,
						height: size,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: props.radius ?? size / 2,
						backgroundColor: soft ? AVATAR_SOFT_BG[props.color ?? "default"] : T.defaultBg,
					}}
				>
					<If
						when={props.icon !== undefined}
						else={
							<If when={props.children !== undefined}>
								<Text
									style={{
										fontSize: AVATAR_FONT[props.size ?? "md"],
										fontWeight: "500",
										color: fg(),
									}}
								>
									{props.children ?? ""}
								</Text>
							</If>
						}
					>
						<Icons name={props.icon ?? "user"} size={16} color={fg()} />
					</If>
				</View>
			</If>
			<If when={props.src !== undefined}>
				<Image
					src={props.src}
					accessibilityLabel={props.alt}
					onLoad={() => loaded.set(true)}
					style={{
						objectFit: "cover",
						position: "absolute",
						left: 0,
						top: 0,
						width: size,
						height: size,
					}}
				/>
			</If>
		</View>
	);
}

/** Variants 矩阵的一行（或表头）：标签列 96 + 五个 80 居中格，gap 12。 */
function AvatarMatrixRow(props: {
	label?: string;
	/** 每列渲染一个头像。 */
	cell: (color: AvatarColor) => JSX.Element;
}) {
	const colors: AvatarColor[] = ["accent", "default", "success", "warning", "danger"];
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
			<View style={{ width: 96 }}>
				<If when={props.label !== undefined}>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>{props.label ?? ""}</Text>
				</If>
			</View>
			{colors.map((color) => (
				<View style={{ width: 80, alignItems: "center" }}>{props.cell(color)}</View>
			))}
		</View>
	);
}

function AvatarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<Avatar src={AVATAR_IMG.john} alt="John Doe">张</Avatar>
					<Avatar src={AVATAR_IMG.blue} alt="蓝色">B</Avatar>
					<Avatar>JR</Avatar>
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<Avatar size="sm" src={AVATAR_IMG.blue} alt="小头像">SM</Avatar>
					<Avatar size="md" src={AVATAR_IMG.purple} alt="中头像">MD</Avatar>
					<Avatar size="lg" src={AVATAR_IMG.red} alt="大头像">LG</Avatar>
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<Avatar color="default">DF</Avatar>
					<Avatar color="accent">AC</Avatar>
					<Avatar color="success">SC</Avatar>
					<Avatar color="warning">WR</Avatar>
					<Avatar color="danger">DG</Avatar>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ width: 556, gap: space.x3 }}>
					<AvatarMatrixRow
						cell={(color) => (
							<Text style={{ fontSize: text.xs.size, color: T.muted, textTransform: "capitalize" }}>
								{color === "accent" ? "强调" : color === "default" ? "默认" : color === "success" ? "成功" : color === "warning" ? "警告" : "危险"}
							</Text>
						)}
					/>
					<View style={{ height: 1, alignSelf: "stretch", backgroundColor: T.separator }} />
					<AvatarMatrixRow label="字母" cell={(color) => <Avatar color={color}>AG</Avatar>} />
					<AvatarMatrixRow
						label="字母 柔和"
						cell={(color) => (
							<Avatar color={color} variant="soft">AG</Avatar>
						)}
					/>
					<AvatarMatrixRow label="图标" cell={(color) => <Avatar color={color} icon="user" />} />
					<AvatarMatrixRow
						label="图标 柔和"
						cell={(color) => <Avatar color={color} variant="soft" icon="user" />}
					/>
					<AvatarMatrixRow
						label="图片"
						cell={(color) => (
							<Avatar
								color={color}
								src={AVATAR_IMG.row[["accent", "default", "success", "warning", "danger"].indexOf(color)]}
							>
								{color.charAt(0).toUpperCase()}
							</Avatar>
						)}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="回退内容">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<Avatar>张</Avatar>
					<Avatar icon="user" />
					<Avatar src={AVATAR_IMG.broken} alt="延迟头像" delayMs={600}>NA</Avatar>
					{/* Custom styled fallback：渐变（pink→purple）NSH 表达不了，
					  取尾色 purple-500 实底近似。 */}
					<View
						style={{
							width: 40,
							height: 40,
							borderRadius: 20,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: "#a855f7",
						}}
					>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: "#ffffff" }}>GB</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

/** AvatarGroup 文档示例的成员（名字 + 图像，fallback 取首字母）。 */
const AVATAR_GROUP_USERS = [
	{ id: 1, name: "张伟", image: AVATAR_IMG.blue },
	{ id: 2, name: "李娜", image: AVATAR_IMG.green },
	{ id: 3, name: "陈雨", image: AVATAR_IMG.purple },
	{ id: 4, name: "王强", image: AVATAR_IMG.orange },
	{ id: 5, name: "林芳", image: AVATAR_IMG.red },
] as const;

/** AvatarGroup：行内条状堆叠，兄弟间
 * -overlapGap（默认 8 = 0.5rem）负边距重叠；overlap="clip"（默认）= 新月缝
 * —— CSS 用 radial mask 把非末位子级在「下一颗圆心、半径 size/2+2px」内
 * 裁掉，NSH 无 mask，改为在该处垫一枚底色圆（后一颗头像盖住圆心部分，露出
 * 2px 弧缝；垫片颜色须与组身后实际底色一致，见 seamColor）；overlap="ring"
 * = 每颗 0 0 0 2px background 缝环（Avatar.ring）；grid = flex-wrap gap 12、
 * 无重叠无缝。max 截断成员并自动补 +N 计数；count 显式计数不被 max 截、
 * 出现即压制自动计数。size/color/variant 是成员与计数的缺省档（对应
 * React Context 只下传直接子级）。 */
function AvatarGroup(props: {
	/** 成员（直接 Avatar 子级的扁平化）：src 图片 / fallback 文字 / icon 图标，
	 * 未给档位的成员吃组的缺省档。 */
	items: Array<{
		alt?: string;
		color?: AvatarColor;
		fallback?: string;
		icon?: IconsName;
		size?: "sm" | "md" | "lg";
		src?: string;
		variant?: "default" | "soft";
	}>;
	/** 显式溢出计数（AvatarGroup.Count）。 */
	count?: string;
	/** 最多渲染几颗成员头像，超出自动补 +N。 */
	max?: number;
	/** 组缺省档。 */
	size?: "sm" | "md" | "lg";
	color?: AvatarColor;
	variant?: "default" | "soft";
	/** 网格档：flex-wrap gap 12，无重叠无缝。 */
	grid?: boolean;
	/** 重叠形态：clip 新月缝（默认）/ ring 缝环；grid 下无效。 */
	overlap?: "clip" | "ring";
	/** 重叠距离 px（--avatar-group-overlap，默认 8）。 */
	overlapGap?: number;
	/** clip 缝垫片颜色：默认 --background（页底）；组坐在有色底上演示时传该底色。 */
	seamColor?: string;
}) {
	const size = AVATAR_SIZE[props.size ?? "md"];
	const gap = props.overlapGap ?? 8;
	const shown = props.max !== undefined ? props.items.slice(0, props.max) : props.items;
	const autoCount =
		props.max !== undefined && props.items.length > props.max
			? `+${props.items.length - props.max}`
			: undefined;
	const countText = props.count ?? autoCount;
	const total = shown.length + (countText !== undefined ? 1 : 0);
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				flexWrap: props.grid ? "wrap" : "nowrap",
				gap: props.grid ? space.x3 : 0,
			}}
		>
			{Array.from({ length: total }, (_, index) => {
				const isCount = index >= shown.length;
				const item = isCount ? undefined : shown[index];
				return (
					<View
						style={{
							position: "relative",
							marginLeft: !props.grid && index > 0 ? -gap : undefined,
						}}
					>
						<Avatar
							src={item?.src}
							alt={item?.alt}
							icon={item?.icon}
							size={isCount ? props.size : (item?.size ?? props.size)}
							color={item?.color ?? props.color}
							variant={item?.variant ?? props.variant}
							ring={!props.grid && props.overlap === "ring"}
						>
							{isCount ? (countText ?? "") : item?.fallback}
						</Avatar>
						<If when={!props.grid && props.overlap !== "ring" && index < total - 1}>
							{/* 新月缝垫片：圆心=下一颗圆心（本格坐标 size-gap+size/2）、
							  半径 size/2+2（比头像大出缝宽 2px）。 */}
							<View
								style={{
									position: "absolute",
									left: size - gap - 2,
									top: -2,
									width: size + 4,
									height: size + 4,
									borderRadius: (size + 4) / 2,
									backgroundColor: props.seamColor ?? T.background,
								}}
							/>
						</If>
					</View>
				);
			})}
		</View>
	);
}

function AvatarGroupDemo() {
	const member = (user: (typeof AVATAR_GROUP_USERS)[number]) => ({
		alt: user.name,
		src: user.image,
		fallback: avatarInitials(user.name),
	});
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<AvatarGroup items={AVATAR_GROUP_USERS.slice(0, 4).map(member)} />
			</DemoBlock>
			<DemoBlock title="最大数量">
				<AvatarGroup items={AVATAR_GROUP_USERS.map(member)} max={3} />
			</DemoBlock>
			<DemoBlock title="带计数">
				<AvatarGroup size="sm" items={AVATAR_GROUP_USERS.slice(0, 3).map(member)} count="+9" />
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ gap: space.x6, alignItems: "center" }}>
					{(["sm", "md", "lg"] as const).map((size) => (
						<View style={{ gap: space.x2, alignItems: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								{size === "sm" ? "小" : size === "lg" ? "大" : "中（默认）"}
							</Text>
							<AvatarGroup size={size} items={AVATAR_GROUP_USERS.slice(0, 4).map(member)} />
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="网格">
				<AvatarGroup grid max={5} items={AVATAR_GROUP_USERS.map(member)} />
			</DemoBlock>
			<DemoBlock title="重叠">
				<View style={{ gap: space.x6, alignItems: "flex-start" }}>
					{(["clip", "ring"] as const).map((overlap) => (
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								{overlap === "clip" ? "新月缝" : "缝环"}
							</Text>
							{/* 条纹底（repeating-linear-gradient）NSH 表达不了，取
							  color-mix(danger 6%, surface) 的实底近似 #fff3f3。 */}
							<View style={{ borderRadius: 12, padding: space.x6, backgroundColor: "#fff3f3" }}>
								<AvatarGroup
									size="lg"
									overlap={overlap}
									seamColor="#fff3f3"
										items={[
											{ alt: "John", src: AVATAR_IMG.blue, fallback: "张" },
											{ fallback: "AB" },
											{ alt: "Emily", src: AVATAR_IMG.purple, fallback: "陈" },
											{ fallback: "SM" },
										]}
									count="+2"
								/>
							</View>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* Assignees 胶囊：rounded-full、1px border/70、surface/95 底、
				  shadow-sm + ring-1 black/4；重叠距离 0.7rem = 11px。 */}
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x2_5,
						alignSelf: "flex-start",
						borderRadius: 999,
						borderWidth: 1,
						borderColor: "rgba(222,222,224,0.7)",
						backgroundColor: "rgba(255,255,255,0.95)",
						paddingVertical: space.x1,
						paddingLeft: space.x1,
						paddingRight: space.x3,
						boxShadow: `${shadow.sm}, 0 0 0 1px rgba(0,0,0,0.04)`,
					}}
				>
					<AvatarGroup
						size="sm"
						overlapGap={11}
						seamColor="#ffffff"
						items={[...AVATAR_GROUP_USERS.slice(0, 3).map(member), { icon: "user" }]}
						count="+3"
					/>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						负责人
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Card / Separator / Surface / Toolbar / Kbd
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

const CARD_IMG = {
	cherries: undefined,
	demo1: undefined,
	demo2: undefined,
	neo1: undefined,
	neo2: undefined,
	robot: undefined,
	avocado: undefined,
	oranges: undefined,
} as const;

/** 四档语义底色（card.css 为准：default = surface 白——文档散文的
 * 「default=surface-secondary」是笔误）。 */
const CARD_BG = new Proxy(
	{} as Record<"transparent" | "default" | "secondary" | "tertiary", string>,
	{
		get: (_target, key) =>
			({
				transparent: "transparent",
				default: T.surface,
				secondary: T.surfaceSecondary,
				tertiary: T.surfaceTertiary,
			})[key as "transparent" | "default" | "secondary" | "tertiary"],
	},
);

/** Card：flex col gap 12 p 16、圆角 min(32, radius-3xl)=24、
 * surface 影（transparent 档无底无影）；row = 横向布局（md:flex-row）；图片
 * 卡需要裁切时由演示传 style.overflow。 */
function Card(props: {
	children?: JSX.Element | JSX.Element[];
	variant?: "transparent" | "default" | "secondary" | "tertiary";
	width?: number;
	/** 覆盖默认 gap 12（With Avatar 的 gap-2）。 */
	gap?: number;
	/** 覆盖默认 p 16（透明小卡的 p-1）。 */
	padding?: number;
	/** 横向布局。 */
	row?: boolean;
	/** 其他覆盖（overflow hidden / minHeight / flex 等）。 */
	style?: ViewStyle;
}) {
	const variant = props.variant ?? "default";
	return (
		<View
			style={{
				position: "relative",
				flexDirection: props.row ? "row" : "column",
				alignItems: props.row ? "stretch" : undefined,
				gap: props.gap ?? space.x3,
				padding: props.padding ?? space.x4,
				width: props.width,
				borderRadius: 24,
				backgroundColor: CARD_BG[variant],
				borderWidth: variant === "transparent" ? undefined : 1,
				borderColor: variant === "transparent" ? undefined : T.surfaceSeparator,
				boxShadow: variant === "transparent" ? undefined : TShadow.surface,
				alignSelf: "flex-start",
				...props.style,
			}}
		>
			{props.children}
		</View>
	);
}

/** Header：flex col、无内部间距（card.css 如此——标题与描述贴着）。 */
function CardHeader(props: { children?: JSX.Element | JSX.Element[]; style?: ViewStyle }) {
	return <View style={props.style}>{props.children}</View>;
}

/** Title：14/24 medium foreground（h3）。 */
function CardTitle(props: { children: string; style?: TextStyle }) {
	return (
		<Text
			style={{
				fontSize: text.sm.size,
				lineHeight: 24,
				fontWeight: "500",
				color: T.foreground,
				...props.style,
			}}
		>
			{props.children}
		</Text>
	);
}

/** Description：14/20 muted（p）。 */
function CardDescription(props: { children: string; style?: TextStyle }) {
	return (
		<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted, ...props.style }}>
			{props.children}
		</Text>
	);
}

/** Content：flex-1 col gap 4。 */
function CardContent(props: { children?: JSX.Element | JSX.Element[]; style?: ViewStyle }) {
	return (
		<View style={{ flex: 1, gap: space.x1, ...props.style }}>{props.children}</View>
	);
}

/** Footer：row items-center。 */
function CardFooter(props: { children?: JSX.Element | JSX.Element[]; style?: ViewStyle }) {
	return (
		<View style={{ flexDirection: "row", alignItems: "center", ...props.style }}>
			{props.children}
		</View>
	);
}

const PRO_FEATURES = [
	"项目与协作者数量不限",
	"优先支持，24 小时内响应",
	"高级数据分析与导出",
] as const;

function CardDemo() {
	const email = signal("");
	const password = signal("");
	/** 横幅卡（Horizontal Layout，With Images 的 Row 1 同款）。 */
	const banner = (width: number) => (
		<Card row width={width}>
			<View style={{ width: 120, height: 120, borderRadius: 16, overflow: "hidden", flexShrink: 0 }}>
				<View
					accessibilityLabel="樱桃"
					style={{ width: 120, height: 120, backgroundImage: "linear-gradient(135deg, #e879a6, #f97316)" }}
				/>
			</View>
			<View style={{ flex: 1, gap: space.x3, justifyContent: "space-between" }}>
				<CardHeader>
					<CardTitle style={{ paddingRight: 32 }}>成为 ACME 创作者！</CardTitle>
					<CardDescription>
						这是一段示例描述文案，用于展示卡片描述文字的排版与换行效果，
						多行内容依然保持整齐。
					</CardDescription>
					<View style={{ position: "absolute", right: 12, top: 12 }}>
						<CloseButton label="关闭横幅" />
					</View>
				</CardHeader>
				<CardFooter style={{ justifyContent: "space-between", alignSelf: "stretch" }}>
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							仅剩 10 席
						</Text>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>10 月 10 日截止</Text>
					</View>
					<StyledButton label="立即申请" />
				</CardFooter>
			</View>
		</Card>
	);
	/** 白底黑字钮（图片卡上的 tertiary 变体，文档 className bg-white text-black）。 */
	const whiteButton = (label: string) => (
		<Button
			onPress={() => {}}
			accessibilityLabel={label}
			style={{
				height: 32,
				paddingHorizontal: space.x4,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 999,
				backgroundColor: T.surface,
			}}
			hoverStyle={{ backgroundColor: "#f0f0f0" }}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: "#000000" }}>{label}</Text>
		</Button>
	);
	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="基本用法">
				<Card width={400}>
					{/* 文档用 text-primary——v3 主题已无 --primary，按 accent 色系落。 */}
					<Icons name="circle-dollar-sign" size={24} color={T.accent} />
					<CardHeader>
						<CardTitle>成为 Acme 创作者！</CardTitle>
						<CardDescription>
							访问 Acme 创作者中心立即注册，开始从粉丝与关注者那里赚取积分。
						</CardDescription>
					</CardHeader>
					<CardFooter>
						<Link icon="external-link">创作者中心</Link>
					</CardFooter>
				</Card>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					{([
						{
							variant: "transparent",
							title: "透明",
							description: "透明底色，视觉最弱",
							content: "适用于次要内容或嵌套卡片",
						},
						{
							variant: "default",
							title: "默认",
							description: "标准卡片外观（bg-surface）",
							content: "适用于大多数场景的默认形态",
						},
						{
							variant: "secondary",
							title: "次级",
							description: "中等突出（bg-surface-secondary）",
							content: "用于适度吸引注意",
						},
						{
							variant: "tertiary",
							title: "三级",
							description: "更突出（bg-surface-tertiary）",
							content: "用于主要或精选内容",
						},
					] as const).map((item) => (
						<Card variant={item.variant} width={320}>
							<CardHeader>
								<CardTitle>{item.title}</CardTitle>
								<CardDescription>{item.description}</CardDescription>
							</CardHeader>
							<CardContent>
								<Text style={{ fontSize: text.base.size, lineHeight: 24, color: T.foreground }}>
									{item.content}
								</Text>
							</CardContent>
						</Card>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="横向布局">
				{banner(640)}
			</DemoBlock>
			<DemoBlock title="带头像">
				<View style={{ flexDirection: "row", gap: space.x4 }}>
					{[
						{
							img: CARD_IMG.demo1,
							alt: "Indie Hackers 社区",
							name: "Indie Hackers",
							members: "148 名成员",
							avatar: AVATAR_IMG.red,
							fallback: "IH",
							by: "由 玛莎 创建",
						},
						{
							img: CARD_IMG.demo2,
							alt: "AI Builders 社区",
							name: "AI Builders",
							members: "362 名成员",
							avatar: AVATAR_IMG.blue,
							fallback: "B",
							by: "由 张伟 创建",
						},
					].map((item) => (
						<Card width={200} gap={space.x2}>
							<View
								accessibilityLabel={item.alt}
								style={{
									width: 56,
									height: 56,
									borderRadius: 16,
									backgroundImage: "linear-gradient(135deg, #60a5fa, #a855f7)",
								}}
							/>
							<CardHeader>
								<CardTitle>{item.name}</CardTitle>
								<CardDescription>{item.members}</CardDescription>
							</CardHeader>
							<CardFooter style={{ gap: space.x2 }}>
								<Avatar sizePx={20} src={item.avatar} alt={item.by}>{item.fallback}</Avatar>
								<Text style={{ fontSize: text.xs.size, color: T.foreground }}>{item.by}</Text>
							</CardFooter>
						</Card>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="带图片">
				<View style={{ width: 672, gap: space.x4 }}>
					{banner(672)}
					<View style={{ flexDirection: "row", gap: space.x4, alignSelf: "stretch" }}>
						<View style={{ flex: 1, gap: space.x4 }}>
							<Card>
								<View style={{ position: "absolute", right: 12, top: 12 }}>
									<CloseButton label="关闭通知" />
								</View>
								<CardHeader style={{ flexDirection: "row", alignItems: "center", gap: space.x3, paddingRight: 32 }}>
									<Icons name="circle-dollar-sign" size={32} color={T.accent} />
									<View style={{ gap: space.x1 }}>
										<Text
											style={{
												fontSize: text.xs.size,
												fontWeight: "500",
												color: T.muted,
												textTransform: "uppercase",
											}}
										>
											付款
										</Text>
										<CardTitle style={{ fontSize: text.base.size }}>
											现在可以提取加密货币了
										</CardTitle>
										<CardDescription>在设置中添加钱包后即可提取</CardDescription>
									</View>
								</CardHeader>
								<CardFooter>
									<Link>前往设置</Link>
								</CardFooter>
							</Card>
							<View style={{ flexDirection: "row", gap: space.x4, alignSelf: "stretch" }}>
									{[
										{
											img: CARD_IMG.demo1,
											name: "Indie Hackers",
											members: "148 名成员",
											avatar: AVATAR_IMG.red,
											fallback: "JK",
											by: "由 张伟 创建",
										},
										{
											img: CARD_IMG.demo2,
											name: "AI Builders",
											members: "362 名成员",
											avatar: AVATAR_IMG.blue,
											fallback: "M",
											by: "由 玛莎 创建",
										},
									].map((item) => (
									<Card gap={space.x2} style={{ flex: 1 }}>
										<CardHeader>
											<Avatar sizePx={56} radius={12} src={item.img} alt={item.name}>
												{item.fallback}
											</Avatar>
										</CardHeader>
										<CardContent style={{ marginTop: space.x1 }}>
											<Text
												style={{ fontSize: text.sm.size, lineHeight: 16, fontWeight: "500", color: T.foreground }}
											>
												{item.name}
											</Text>
											<Text style={{ fontSize: text.xs.size, color: T.muted }}>{item.members}</Text>
										</CardContent>
										<CardFooter style={{ gap: space.x2 }}>
											<Avatar sizePx={16} src={item.avatar} alt={item.by}>{item.fallback}</Avatar>
											<Text style={{ fontSize: text.xs.size, color: T.muted }}>{item.by}</Text>
										</CardFooter>
									</Card>
								))}
							</View>
						</View>
						<Card style={{ flex: 1, minHeight: 200, overflow: "hidden", alignSelf: "stretch" }}>
							<View
								accessibilityLabel="NEO 家用机器人"
								style={{
									position: "absolute",
									left: 0,
									top: 0,
									width: "100%",
									height: "100%",
									backgroundImage: "linear-gradient(160deg, #c7d2fe, #e0e7ff 55%, #fde68a)",
								}}
							/>
							<View style={{ flex: 1, justifyContent: "space-between" }}>
								<CardHeader>
									<CardTitle
										style={{ fontSize: text.xs.size, fontWeight: "600", letterSpacing: 0.3, color: "rgba(0,0,0,0.7)" }}
									>
										NEO
									</CardTitle>
									<CardDescription style={{ fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
										家用机器人
									</CardDescription>
								</CardHeader>
								<CardFooter style={{ justifyContent: "space-between", alignSelf: "stretch" }}>
										<View style={{ gap: 2 }}>
											<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: "#000000" }}>
												即将发售
											</Text>
											<Text style={{ fontSize: text.xs.size, color: "rgba(0,0,0,0.6)" }}>获取上架通知</Text>
										</View>
										{whiteButton("上架提醒我")}
								</CardFooter>
							</View>
						</Card>
					</View>
					<View style={{ flexDirection: "row", gap: space.x4, alignSelf: "stretch" }}>
						<Card style={{ width: 437, height: 350, overflow: "hidden" }}>
							<View
								accessibilityLabel="NEO 家用机器人"
								style={{
									position: "absolute",
									left: 0,
									top: 0,
									width: "100%",
									height: "100%",
									backgroundImage: "linear-gradient(200deg, #bae6fd, #e0f2fe 55%, #ddd6fe)",
								}}
							/>
							<View style={{ flex: 1, justifyContent: "flex-end" }}>
								<CardFooter style={{ justifyContent: "space-between", alignSelf: "stretch", alignItems: "flex-end" }}>
									<View style={{ gap: 2 }}>
										<Text style={{ fontSize: 18, fontWeight: "500", color: "#000000" }}>NEO</Text>
										<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: "rgba(0,0,0,0.5)" }}>
											$499/月
										</Text>
									</View>
									{whiteButton("立即购买")}
								</CardFooter>
							</View>
						</Card>
						<View style={{ width: 219, justifyContent: "space-between", paddingVertical: space.x2 }}>
								{[
									{ img: CARD_IMG.robot, title: "连接未来", when: "今天 18:30" },
									{ img: CARD_IMG.avocado, title: "牛油果黑客松", when: "周三 16:30" },
									{ img: CARD_IMG.oranges, title: "声波电子 | 超越艺术", when: "周五 20:00" },
								].map((item) => (
								<Card variant="transparent" row gap={space.x3} padding={space.x1} style={{ alignSelf: "stretch" }}>
									<Image
									src={item.img}
									accessibilityLabel={item.title}
									style={{ objectFit: "cover", width: 80, height: 80, borderRadius: 12, flexShrink: 0 }}
									/>
									<View style={{ flex: 1, justifyContent: "center", gap: space.x1 }}>
										<CardTitle>{item.title}</CardTitle>
										<CardDescription style={{ fontSize: text.xs.size }}>{item.when}</CardDescription>
									</View>
								</Card>
							))}
						</View>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="带表单">
				<Card width={448}>
					<CardHeader>
						<CardTitle>登录</CardTitle>
						<CardDescription>输入凭据以访问你的账户</CardDescription>
					</CardHeader>
					<CardContent style={{ gap: space.x4 }}>
						<View style={{ gap: space.x1 }}>
							<FieldLabel>邮箱</FieldLabel>
							<Input
								placeholder="email@example.com"
								secondary
								value={() => email()}
								onChange={(next) => email.set(next)}
							/>
						</View>
						<View style={{ gap: space.x1 }}>
							<FieldLabel>密码</FieldLabel>
							<Input
								placeholder="••••••••"
								secondary
								value={() => password()}
								onChange={(next) => password.set(next)}
							/>
						</View>
					</CardContent>
					<CardFooter style={{ flexDirection: "column", alignSelf: "stretch", gap: space.x2 }}>
						<StyledButton label="登录" stretch onPress={() => {}} />
						<View style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "center" }}>
							<Link>忘记密码？</Link>
						</View>
					</CardFooter>
				</Card>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* 渐变（accent/12 → surface → surface-secondary）与两枚模糊光斑
				  NSH 表达不了——取浅 accent 实底近似，光斑省略。 */}
				<Card
					width={448}
					style={{
						overflow: "hidden",
						borderWidth: 1,
						borderColor: "rgba(4,133,247,0.2)",
						backgroundColor: "#f0f7ff",
						boxShadow:
							"0 10px 15px -3px rgba(4,133,247,0.1), 0 4px 6px -4px rgba(4,133,247,0.1)",
					}}
				>
					<View
						style={{
							alignSelf: "flex-start",
							borderRadius: 999,
							paddingHorizontal: space.x2_5,
							paddingVertical: 2,
							backgroundColor: "rgba(4,133,247,0.15)",
						}}
					>
						<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.accent }}>
							推荐
						</Text>
					</View>
					<CardHeader style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x3 }}>
						<View
							style={{
								width: 40,
								height: 40,
								borderRadius: 12,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: "rgba(4,133,247,0.15)",
								flexShrink: 0,
							}}
						>
							<Icons name="star" size={20} color={T.accent} />
						</View>
						<View style={{ gap: space.x1 }}>
							<CardTitle>升级至 Pro</CardTitle>
							<CardDescription>
								解锁为成长型产品打造的团队协作与数据洞察。
							</CardDescription>
						</View>
					</CardHeader>
					<CardContent style={{ gap: space.x2 }}>
						{PRO_FEATURES.map((feature) => (
							<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
								<Icons name="check" size={16} color={T.accent} />
								<Text style={{ fontSize: text.sm.size, color: T.muted }}>{feature}</Text>
							</View>
						))}
					</CardContent>
						<CardFooter style={{ gap: space.x2, alignSelf: "stretch" }}>
							<StyledButton label="立即升级" stretch />
							<StyledButton label="对比方案" variant={1} stretch />
					</CardFooter>
				</Card>
			</DemoBlock>
		</View>
	);
}

function SeparatorDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x3, width: 320 }}>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>上方内容</Text>
					<View style={{ height: 1, backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>下方内容</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="垂直">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center", height: 40 }}>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>左</Text>
					<View style={{ width: 1, alignSelf: "stretch", backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>中</Text>
					<View style={{ width: 1, alignSelf: "stretch", backgroundColor: T.separator }} />
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>右</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function SurfaceDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="默认">
				<View
					style={{
						padding: space.x4,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						width: 360,
					}}
				>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>默认表面（白色）</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="次级与三级">
				<View style={{ gap: space.x3 }}>
					<View style={{ padding: space.x4, borderRadius: 24, backgroundColor: T.surfaceSecondary, width: 360 }}>
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>次级表面</Text>
					</View>
					<View style={{ padding: space.x4, borderRadius: 24, backgroundColor: T.surfaceTertiary, width: 360 }}>
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>三级表面</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

function ToolbarDemo() {
	const iconRow = (
		<>
			{([
				{ icon: "bold", label: "粗体" },
				{ icon: "italic", label: "斜体" },
				{ icon: "underline", label: "下划线" },
				{ icon: "strikethrough", label: "删除线" },
			] as const).map((item, index) => (
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Button
						onPress={() => {}}
						accessibilityLabel={item.label}
						style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 12 }}
						hoverStyle={{ backgroundColor: T.defaultBg }}
					>
						<Icons name={item.icon} size={16} color={T.foreground} />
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
			<DemoBlock title="基本用法">
				<View style={{ flexDirection: "row" }}>{iconRow}</View>
			</DemoBlock>
			<DemoBlock title="贴附">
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
			<DemoBlock title="纵向">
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
					{([
						{ icon: "bold", label: "粗体" },
						{ icon: "italic", label: "斜体" },
						{ icon: "underline", label: "下划线" },
					] as const).map((item, index) => (
						<View style={{ flexDirection: "column", alignItems: "center" }}>
							<Button
								onPress={() => {}}
								accessibilityLabel={item.label}
								style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 12 }}
								hoverStyle={{ backgroundColor: T.defaultBg }}
							>
								<Icons name={item.icon} size={16} color={T.foreground} />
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
			<DemoBlock title="基本用法">
				<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
					<Kbd>⌘</Kbd>
					<Kbd>K</Kbd>
				</View>
			</DemoBlock>
			<DemoBlock title="组合键">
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
			<DemoBlock title="浅色">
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
		{ label: "标题 1", style: { fontSize: 40, fontWeight: "700" } },
		{ label: "标题 2", style: { fontSize: 32, fontWeight: "700" } },
		{ label: "标题 3", style: { fontSize: 26, fontWeight: "700" } },
		{ label: "标题 4", style: { fontSize: 21, fontWeight: "700" } },
		{ label: "题目", style: { fontSize: 17, fontWeight: "500" } },
		{ label: "正文", style: { fontSize: text.sm.size, fontWeight: "400" } },
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x2 }}>
					{samples.map((sample) => (
						<Text style={{ ...sample.style, color: T.foreground }}>{sample.label}</Text>
					))}
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						用于次要信息的弱化正文文字。
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function TextKitDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<Text style={{ fontSize: text.sm.size, color: T.foreground }}>敏捷的棕色狐狸跳过了懒惰的狗</Text>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: 24, fontWeight: "700", color: T.foreground }}>大号文字</Text>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>中号文字</Text>
					<Text style={{ fontSize: text.sm.size, color: T.foreground }}>小号文字</Text>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>极小弱化文字</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="弱化">
				<Text style={{ fontSize: text.sm.size, color: T.muted }}>
					提供补充背景信息的次要内容。
				</Text>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

type TableVariant = "primary" | "secondary";
type TableSortDirection = "ascending" | "descending";
type TableSort = { column: string; direction: TableSortDirection };

/** 列规格：flex 分配（默认 1）或定宽；sortable 带排序箭头；align 文本对齐；
 * header 自定义表头内容（全选 Checkbox 列）；paddingEnd 收窄表头右内边。 */
type TableColumnSpec = {
	id: string;
	label?: string;
	flex?: number;
	width?: number;
	sortable?: boolean;
	align?: "start" | "end";
	header?: JSX.Element;
	paddingEnd?: number;
};

/** 行分隔线 = --separator-tertiary；行 hover / 选中 = 半透明前景——深浅两档
 * 都由令牌给，白卡与深卡上分别呈「变灰 / 变亮」。 */
/** 圆角：根 = min(32px, --radius(8px)×2.5)；白卡与次级表头 = min(32px, --radius-2xl)。 */
const TABLE_ROOT_RADIUS = 20;
const TABLE_CARD_RADIUS = 16;

/** 表头格：12 medium muted、px 16 py 10、右缘 1×16 竖线（末列无）；
 * 可排序 = hover 时前景 muted→foreground（onMouseEnter/Out 切双实例）；
 * secondary 变体 = 独立灰卡（首末格 16 圆角），primary 融入根底。 */
function TableHeaderCell(props: {
	column: TableColumnSpec;
	variant?: TableVariant;
	sort?: TableSort;
	onSortPress?: (column: string) => void;
	first?: boolean;
	last?: boolean;
}) {
	const hover = signal(false);
	const column = props.column;
	const secondary = props.variant === "secondary";
	// 文字 flexShrink 1：格子被压窄时换行而不是压到邻格上（Yoga 子项默认不缩、
	// 也没有 min-width:auto，HTML 表格的自动换行要靠这个补回来）。
	const label = (fg: string) => (
		<Text style={{ flexShrink: 1, fontSize: text.xs.size, fontWeight: "500", color: fg }}>
			{column.label}
		</Text>
	);
	return (
		<View
			onMouseEnter={() => hover.set(true)}
			onMouseLeave={() => hover.set(false)}
			style={{
				flexDirection: "row",
				alignItems: "stretch",
				flex: column.width === undefined ? (column.flex ?? 1) : undefined,
				width: column.width,
				backgroundColor: secondary ? T.surfaceSecondary : "transparent",
				borderTopLeftRadius: secondary && props.first ? TABLE_CARD_RADIUS : 0,
				borderBottomLeftRadius: secondary && props.first ? TABLE_CARD_RADIUS : 0,
				borderTopRightRadius: secondary && props.last ? TABLE_CARD_RADIUS : 0,
				borderBottomRightRadius: secondary && props.last ? TABLE_CARD_RADIUS : 0,
			}}
		>
			<If
				when={column.sortable === true}
				else={
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							flexGrow: 1,
							justifyContent: column.align === "end" ? "flex-end" : "flex-start",
							paddingLeft: space.x4,
							paddingRight: column.paddingEnd ?? space.x4,
							paddingVertical: space.x2_5,
						}}
					>
						<If when={column.header !== undefined} else={label(T.muted)}>
							{column.header}
						</If>
					</View>
				}
			>
				<Button
					onPress={() => props.onSortPress?.(column.id)}
					accessibilityLabel={`按 ${column.label ?? column.id} 排序`}
					style={{ flexDirection: "row", alignItems: "stretch", flexGrow: 1 }}
					hoverStyle={{}}
				>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							flexGrow: 1,
							justifyContent: "space-between",
							gap: space.x2,
							paddingHorizontal: space.x4,
							paddingVertical: space.x2_5,
						}}
					>
						<If when={hover()} else={label(T.muted)}>{label(T.foreground)}</If>
						<If
							when={props.sort !== undefined && props.sort.column === column.id && props.sort.direction === "descending"}
						>
							<Icons name="chevron-down" size={12} color={T.muted} />
						</If>
						<If
							when={props.sort !== undefined && props.sort.column === column.id && props.sort.direction === "ascending"}
						>
							<Icons name="chevron-up" size={12} color={T.muted} />
						</If>
					</View>
				</Button>
			</If>
			<If when={!props.last}>
				<View
					style={{
						position: "absolute",
						right: 0,
						top: 10,
						width: 1,
						height: 16,
						borderRadius: 2,
						backgroundColor: T.separator,
					}}
				/>
			</If>
		</View>
	);
}

/** 表头行。 */
function TableHeader(props: {
	columns: TableColumnSpec[];
	variant?: TableVariant;
	sort?: TableSort;
	onSortPress?: (column: string) => void;
}) {
	return (
		<View style={{ flexDirection: "row" }}>
			{props.columns.map((column, index) => (
				<TableHeaderCell
					column={column}
					variant={props.variant}
					sort={props.sort}
					onSortPress={props.onSortPress}
					first={index === 0}
					last={index === props.columns.length - 1}
				/>
			))}
		</View>
	);
}

/** 单元格：px 16 py 12、文本 14 前景（label 快捷入参）、内容垂直居中。 */
function TableCell(props: {
	flex?: number;
	width?: number;
	align?: "start" | "end";
	paddingStart?: number;
	paddingEnd?: number;
	label?: string;
	children?: JSX.Element;
}) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				flex: props.width === undefined ? (props.flex ?? 1) : undefined,
				width: props.width,
				justifyContent: props.align === "end" ? "flex-end" : "flex-start",
				paddingLeft: props.paddingStart ?? space.x4,
				paddingRight: props.paddingEnd ?? space.x4,
				paddingVertical: space.x3,
				gap: space.x2,
			}}
		>
			<If when={props.label !== undefined} else={props.children}>
				<Text style={{ flexShrink: 1, fontSize: text.sm.size, color: T.foreground }}>
					{props.label ?? ""}
				</Text>
			</If>
		</View>
	);
}

/** 表体行：primary 白底 + hover surface/40；选中走宿主 selectedStyle
 * surface/10（无派生冻结）；末行无下边线并带白卡底部圆角；secondary 行
 * 透明、hover default/50。 */
function TableRow(props: {
	variant?: TableVariant;
	selected?: () => boolean;
	onPress?: () => void;
	first?: boolean;
	last?: boolean;
	label?: string;
	children?: JSX.Element | JSX.Element[];
}) {
	const secondary = props.variant === "secondary";
	return (
		<Button
			onPress={props.onPress}
			selected={props.selected?.() ?? false}
			accessibilityLabel={props.label ?? "表格行"}
			style={{
				flexDirection: "row",
				alignItems: "stretch",
				backgroundColor: secondary ? "transparent" : T.surface,
				borderBottomWidth: props.last ? 0 : 1,
				borderBottomColor: T.separatorTertiary,
				borderTopLeftRadius: !secondary && props.first ? TABLE_CARD_RADIUS : 0,
				borderTopRightRadius: !secondary && props.first ? TABLE_CARD_RADIUS : 0,
				borderBottomLeftRadius: !secondary && props.last ? TABLE_CARD_RADIUS : 0,
				borderBottomRightRadius: !secondary && props.last ? TABLE_CARD_RADIUS : 0,
			}}
			hoverStyle={{ backgroundColor: secondary ? T.defaultSoft : T.hoverTint }}
			selectedStyle={{ backgroundColor: T.defaultSoft }}
		>
			{props.children}
		</Button>
	);
}

/** 表根：primary = 灰底容器（水平 / 底部内边 4、圆角 20），secondary 无底；
 * footer 渲染在内容之后。根 `overflow: hidden` 对照 `.table-root { overflow-clip }`
 * ——任何残余溢出都在圆角边界内裁掉，不会压到页面上。
 *
 * minWidth 对照 原规格的 `Table.ScrollContainer` + `Table.Content min-w-*`：
 * 给了就把表头与表体装进横向 Scroll，内层 View 至少这么宽（contentStyle
 * flexGrow 1 让它在视口更宽时撑满），容器比它窄时**横向滚动**而不是溢出；
 * footer 留在 Scroll 外满宽（原规格：wrapper and footer remain at full
 * width）。文档每个表格示例都带 min-w（600 / 520 / 700 / 800）；这里只给
 * 超过页面内容列（最宽 760）的表用，600 档的在桌面画廊里本就放得下。 */
function TableRoot(props: {
	variant?: TableVariant;
	footer?: JSX.Element;
	minWidth?: number;
	children: JSX.Element | JSX.Element[];
}) {
	const secondary = props.variant === "secondary";
	return (
		<View
			style={{
				alignSelf: "stretch",
				overflow: "hidden",
				backgroundColor: secondary ? "transparent" : T.surfaceSecondary,
				borderRadius: secondary ? 0 : TABLE_ROOT_RADIUS,
				paddingHorizontal: secondary ? 0 : 4,
				paddingBottom: secondary ? 0 : 4,
			}}
		>
			<If when={props.minWidth !== undefined} else={props.children}>
				<Scroll horizontal contentStyle={{ flexGrow: 1 }}>
					<View style={{ flexGrow: 1, minWidth: props.minWidth }}>{props.children}</View>
				</Scroll>
			</If>
			<If when={props.footer !== undefined}>{props.footer}</If>
		</View>
	);
}

/** 可滚动表体：固定高度的纵向 Scroll 装进 16 圆角 + overflow hidden 的裁切盒
 * （nsh 的 overflow hidden 按圆角形状裁掉子树）。圆角属于**视口**而不是首末行：
 * 滚到哪一行，白卡的上下四角都保持圆角，行自身不再带 first 圆角，末行只在
 * 全部加载完后去掉底线。原规格 这里是表头 sticky 在滚动容器内、表体顶边被
 * 表头直切——2026-10-26 人工指示滚动时上下圆角都要保留，故改为视口裁切。 */
function TableScrollBody(props: {
	height: number;
	onScroll?: (e: ScrollEvent) => void;
	children: JSX.Element | JSX.Element[];
}) {
	return (
		<View style={{ borderRadius: TABLE_CARD_RADIUS, overflow: "hidden" }}>
			<Scroll style={{ height: props.height }} onScroll={props.onScroll}>
				{props.children}
			</Scroll>
		</View>
	);
}

/** 表尾：px 16 py 10，坐在灰底上（primary）。 */
function TableFooter(props: { children: JSX.Element | JSX.Element[] }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "space-between",
				paddingHorizontal: space.x4,
				paddingVertical: space.x2_5,
			}}
		>
			{props.children}
		</View>
	);
}

/** `TextView markdown` 的表格样式覆盖：把 GFM 表格画成套件 Table（primary）的样子。
 *
 * NSH 的 Markdown 表格是原生渲染，塞不进自定义组件；`TextViewStyles` 的表格键
 * 恰好与 Table 的结构一一对应，所以这里只做样式映射，表格仍可选中、链接仍可点：
 * - `table` = `TableRoot`（灰底圆角 20 + 4pt 内边 + 裁切）
 * - `tableScroll` = 白卡表体（圆角 16 + 裁切，宽表在卡内横向滚动）
 * - `tableHead` / `tableRow` = 表头行（灰）/ 数据行（白 + 1px 分隔线）
 * - `tableCell` / `tableHeaderCell` = px16 py12 正文 / 12 medium muted 表头
 *
 * 与 Table 组件的两处刻意差异（样式选择器给不了首末行列）：表头列间的 1×16
 * 竖线不画、白卡圆角归 `tableScroll` 视口而不是首末行；单元格字号不写死，
 * 继承各处 `root`（会话 15 / 任务结果 12.5 / 画廊 14）。单元格式样把四个方向的
 * 边框都归零——NSH 原生表格自带类样式格线，不清会与行分隔线叠成网格；
 * 清干净与否仍由人工做视觉确认。
 *
 * 返回函数而不是常量：`T` 是响应式色板，深浅外观切换时每次求值取当前档。
 */
export function markdownTableStyles(): TextViewStyles {
	return {
		table: {
			maxWidth: "100%",
			minWidth: 0,
			backgroundColor: T.surfaceSecondary,
			borderRadius: TABLE_ROOT_RADIUS,
			paddingHorizontal: space.x1,
			paddingBottom: space.x1,
			overflow: "hidden",
		},
		tableScroll: {
			maxWidth: "100%",
			minWidth: 0,
			backgroundColor: T.surface,
			borderRadius: TABLE_CARD_RADIUS,
			overflow: "hidden",
		},
		tableHead: { backgroundColor: T.surfaceSecondary },
		tableRow: {
			backgroundColor: T.surface,
			borderBottomWidth: 1,
			borderBottomColor: T.separatorTertiary,
		},
		tableCell: {
			borderWidth: 0,
			borderTopWidth: 0,
			borderRightWidth: 0,
			borderBottomWidth: 0,
			borderLeftWidth: 0,
			paddingHorizontal: space.x4,
			paddingVertical: space.x3,
			color: T.foreground,
		},
		tableHeaderCell: {
			borderWidth: 0,
			borderTopWidth: 0,
			borderRightWidth: 0,
			borderBottomWidth: 0,
			borderLeftWidth: 0,
			fontSize: text.xs.size,
			fontWeight: "500",
			color: T.muted,
			paddingVertical: space.x2_5,
		},
	};
}

const TABLE_USERS = [
	{ email: "kate@acme.com", id: 1, name: "李静", role: "首席执行官", status: "在职" },
	{ email: "john@acme.com", id: 2, name: "张伟", role: "首席技术官", status: "在职" },
	{ email: "sara@acme.com", id: 3, name: "王芳", role: "首席营销官", status: "休假" },
	{ email: "michael@acme.com", id: 4, name: "王强", role: "首席财务官", status: "在职" },
];

const TABLE_COLUMNS: TableColumnSpec[] = [
	{ id: "name", label: "姓名" },
	{ id: "role", label: "职位" },
	{ id: "status", label: "状态" },
	{ id: "email", label: "邮箱" },
];

const TABLE_STATUS_COLOR = {
	在职: "success",
	停用: "danger",
	休假: "warning",
} as const;

/** 用户行：Name / Role / Status / Email 四格纯文本。 */
const userRow = (
	user: (typeof TABLE_USERS)[number],
	variant?: TableVariant,
	first?: boolean,
	last?: boolean,
) => (
	<TableRow variant={variant} first={first} last={last}>
		<TableCell label={user.name} />
		<TableCell label={user.role} />
		<TableCell label={user.status} />
		<TableCell label={user.email} />
	</TableRow>
);

/** 各演示的数据集 —— 与 原规格 文档示例逐条相同。 */
const TABLE_ALL_USERS = [
	{ email: "kate@acme.com", id: 1, name: "李静", role: "首席执行官", status: "在职" },
	{ email: "john@acme.com", id: 2, name: "张伟", role: "首席技术官", status: "在职" },
	{ email: "sara@acme.com", id: 3, name: "王芳", role: "首席营销官", status: "休假" },
	{ email: "michael@acme.com", id: 4, name: "王强", role: "首席财务官", status: "在职" },
	{ email: "emily@acme.com", id: 5, name: "陈雨", role: "产品经理", status: "停用" },
	{ email: "davis@acme.com", id: 6, name: "吴磊", role: "设计负责人", status: "在职" },
	{ email: "olivia@acme.com", id: 7, name: "林芳", role: "前端工程师", status: "在职" },
	{ email: "james@acme.com", id: 8, name: "赵鹏", role: "后端工程师", status: "在职" },
	{ email: "sophia@acme.com", id: 9, name: "孙悦", role: "测试工程师", status: "休假" },
	{ email: "liam@acme.com", id: 10, name: "郑凯", role: "运维工程师", status: "在职" },
	{ email: "lucas@acme.com", id: 11, name: "何俊", role: "产品经理", status: "在职" },
	{ email: "emma@acme.com", id: 12, name: "高倩", role: "前端工程师", status: "在职" },
	{ email: "noah@acme.com", id: 13, name: "冯宇", role: "后端工程师", status: "在职" },
	{ email: "ava@acme.com", id: 14, name: "蒋琳", role: "设计负责人", status: "在职" },
	{ email: "oliver@acme.com", id: 15, name: "韩磊", role: "前端工程师", status: "在职" },
	{ email: "isabella@acme.com", id: 16, name: "沈悦", role: "后端工程师", status: "在职" },
	{ email: "mia@acme.com", id: 17, name: "罗雪", role: "设计负责人", status: "在职" },
	{ email: "william@acme.com", id: 18, name: "宋杰", role: "前端工程师", status: "在职" },
];

const TABLE_SORT_USERS = [
	{ email: "kate@acme.com", id: 1, name: "李静", role: "首席执行官", status: "在职" },
	{ email: "john@acme.com", id: 2, name: "张伟", role: "首席技术官", status: "在职" },
	{ email: "sara@acme.com", id: 3, name: "王芳", role: "首席营销官", status: "休假" },
	{ email: "michael@acme.com", id: 4, name: "王强", role: "首席财务官", status: "在职" },
	{ email: "emily@acme.com", id: 5, name: "陈雨", role: "产品经理", status: "停用" },
];

type TableTreeNode = {
	children: TableTreeNode[];
	date: string;
	id: string;
	title: string;
	type: string;
};

const TABLE_TREE: TableTreeNode[] = [
	{
		children: [
			{
				children: [
					{ children: [], date: "7/10/2025", id: "3", title: "周报", type: "文件" },
					{ children: [], date: "8/20/2025", id: "4", title: "预算", type: "文件" },
				],
				date: "8/2/2025",
				id: "2",
				title: "项目",
				type: "文件夹",
			},
		],
		date: "10/20/2025",
		id: "1",
		title: "文档",
		type: "文件夹",
	},
	{
		children: [
			{ children: [], date: "1/23/2026", id: "6", title: "图片 1", type: "文件" },
			{ children: [], date: "2/3/2026", id: "7", title: "图片 2", type: "文件" },
		],
		date: "2/3/2026",
		id: "5",
		title: "照片",
		type: "文件夹",
	},
];

const TABLE_PAGING_USERS = [
	{ email: "kate@acme.com", id: 1, name: "李静", role: "首席执行官", status: "在职" },
	{ email: "john@acme.com", id: 2, name: "张伟", role: "首席技术官", status: "在职" },
	{ email: "sara@acme.com", id: 3, name: "王芳", role: "首席营销官", status: "休假" },
	{ email: "michael@acme.com", id: 4, name: "王强", role: "首席财务官", status: "在职" },
	{ email: "emily@acme.com", id: 5, name: "陈雨", role: "产品经理", status: "停用" },
	{ email: "davis@acme.com", id: 6, name: "吴磊", role: "设计负责人", status: "在职" },
	{ email: "olivia@acme.com", id: 7, name: "林芳", role: "前端工程师", status: "在职" },
	{ email: "james@acme.com", id: 8, name: "赵鹏", role: "后端工程师", status: "在职" },
];

const TABLE_RESIZE_USERS = [
	{ email: "kate@acme.com", id: 1, name: "李静", role: "首席执行官", status: "在职" },
	{ email: "john@acme.com", id: 2, name: "张伟", role: "首席技术官", status: "在职" },
	{ email: "sara@acme.com", id: 3, name: "王芳", role: "首席营销官", status: "休假" },
	{ email: "michael@acme.com", id: 4, name: "王强", role: "首席财务官", status: "在职" },
	{ email: "emily@acme.com", id: 5, name: "陈雨", role: "产品经理", status: "停用" },
];

const TABLE_WORKERS = [
	{
		email: "kate@acme.com",
		id: 4586932,
		name: "李静",
		role: "首席执行官",
		status: "在职",
	},
	{
		email: "john@acme.com",
		id: 5273849,
		name: "张伟",
		role: "首席技术官",
		status: "在职",
	},
	{
		email: "sara@acme.com",
		id: 7492836,
		name: "王芳",
		role: "首席营销官",
		status: "休假",
	},
	{
		email: "michael@acme.com",
		id: 8293746,
		name: "王强",
		role: "首席财务官",
		status: "在职",
	},
	{
		email: "emily@acme.com",
		id: 1234567,
		name: "陈雨",
		role: "产品经理",
		status: "停用",
	},
];

/** Custom Cells 的列宽。原规格 该示例给 Table.Content `min-w-[800px]`、Role
 * `min-w-52`（208）、Status `min-w-25`（100），其余列由内容撑开（HTML 表格
 * 自动布局）；Yoga 没有按内容分配列宽这一说，所以全部落成定宽：select 32、
 * Worker ID = 「#4586932」+ 复制钮 32 + 间距 + 内边 ≈ 148、Member = 头像 32 +
 * 间距 12 + 两行文字 + 内边 ≈ 200、Actions = 三颗 32 的钮 + 两个 4 间距 +
 * 内边 32 = 136。表体总宽 = 各列之和（824），比页面内容列（最宽 760）宽，
 * 必然横向滚动——文档预览里这张表同样是滚动的。 */
const WORKER_COL = { select: 32, id: 148, name: 200, role: 208, status: 100, actions: 136 } as const;
const WORKER_TABLE_WIDTH =
	WORKER_COL.select + WORKER_COL.id + WORKER_COL.name + WORKER_COL.role + WORKER_COL.status + WORKER_COL.actions;

/** 列宽调整：表头每条列边挂 14pt 可拖手柄，PanResponder 的 gestureState.dx
 *  换算成相邻两列 flex 权重的转移（总量守恒、始终铺满），宽度由本组件持有，
 *  表头格与表体格读同一份 weights() 对齐；hover 转 accent、按下再放大一圈。 */
function ColumnResizeTable() {
	const weights = signal<number[]>([1, 1, 1, 1]);
	const tableW = signal(0);
	const hovered = signal<number | null>(null);
	const dragging = signal<number | null>(null);
	const still = reduceMotion();
	const MIN_COL_PX = 72;
	const HANDLE_W = 14;
	const lastCol = TABLE_COLUMNS.length - 1;

	// 每条分隔线一个 PanResponder：grant 记下两列起始权重，move 按累计位移转移。
	const handles = TABLE_COLUMNS.slice(0, -1).map((_, i) => {
		let startWi = 1;
		let startWj = 1;
		return PanResponder.create({
			onStartShouldSetPanResponder: () => true,
			onMoveShouldSetPanResponder: () => true,
			onPanResponderGrant: () => {
				const w = weights();
				startWi = w[i];
				startWj = w[i + 1];
				dragging.set(i);
			},
			onPanResponderMove: (_e, g) => {
				if (dragging() !== i) return;
				const cw = tableW();
				if (cw <= 0) return;
				const w = weights();
				const total = w.reduce((a, b) => a + b, 0);
				const minW = (MIN_COL_PX * total) / cw;
				const pair = startWi + startWj;
				const lo = Math.min(minW, pair / 2);
				// dx 是表面点、weights 是比例，按「每权重占多少点」换回 1:1 手感。
				const dW = (g.dx * total) / cw;
				const wi = Math.min(pair - lo, Math.max(lo, startWi + dW));
				weights.update((prev) => {
					const next = prev.slice();
					next[i] = wi;
					next[i + 1] = pair - wi;
					return next;
				});
			},
			onPanResponderRelease: () => dragging.set(null),
			onPanResponderTerminate: () => dragging.set(null),
		});
	});

	// 宽度访问器写成函数：组件体只跑一次，flex 要在 JSX 里现读 weights() 才随拖曳重算。
	const headCell = (i: number): ViewStyle => ({
		flexDirection: "row",
		alignItems: "stretch",
		flex: weights()[i],
		minWidth: 0,
	});
	const bodyCell = (i: number): ViewStyle => ({
		flexDirection: "row",
		alignItems: "center",
		flex: weights()[i],
		minWidth: 0,
		paddingHorizontal: space.x4,
		paddingVertical: space.x3,
		gap: space.x2,
	});
	const headText = (): TextStyle => ({
		flexShrink: 1,
		fontSize: text.xs.size,
		fontWeight: "500",
		color: T.muted,
	});
	const bodyText = (): TextStyle => ({
		flexShrink: 1,
		fontSize: text.sm.size,
		color: T.foreground,
	});

	const handle = (i: number) => {
		const active = () => hovered() === i || dragging() === i;
		const pressed = () => dragging() === i;
		return (
			<View
				onMouseEnter={() => hovered.set(i)}
				onMouseLeave={() => hovered.set(null)}
				{...handles[i].panHandlers}
				style={{
					position: "absolute",
					right: 0,
					top: 0,
					bottom: 0,
					width: HANDLE_W,
					// 分隔线贴列边（= 格子右缘），可拖热区向列内铺 14pt。
					alignItems: "flex-end",
					justifyContent: "center",
					cursor: "col-resize",
					zIndex: 1,
				}}
			>
				{/* 静止 = 表头那根 1×16 分隔线；hover 转 accent 变粗长高，按下到最亮。 */}
				<View
					style={{
						width: 2,
						height: 16,
						borderRadius: 2,
						backgroundColor: active() ? T.accent : T.separator,
						transform: [
							{ scaleX: pressed() ? 1.5 : active() ? 1 : 0.5 },
							{ scaleY: pressed() ? 1.9 : active() ? 1.5 : 1 },
						],
						...(still ? {} : MOTION_FEEDBACK),
					}}
				/>
			</View>
		);
	};

	return (
		<TableRoot>
			<View
				style={{ flexDirection: "row" }}
				onLayout={({ bounds }) => {
					if (bounds.size.width !== tableW()) tableW.set(bounds.size.width);
				}}
			>
				{TABLE_COLUMNS.map((column, i) => (
					<View style={headCell(i)}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								flexGrow: 1,
								paddingHorizontal: space.x4,
								paddingVertical: space.x2_5,
							}}
						>
							<Text style={headText()}>{column.label}</Text>
						</View>
						{i < lastCol ? handle(i) : null}
					</View>
				))}
			</View>
			{TABLE_RESIZE_USERS.map((user, index) => (
				<TableRow first={index === 0} last={index === TABLE_RESIZE_USERS.length - 1}>
					<View style={bodyCell(0)}>
						<Text style={bodyText()}>{user.name}</Text>
					</View>
					<View style={bodyCell(1)}>
						<Text style={bodyText()}>{user.role}</Text>
					</View>
					<View style={bodyCell(2)}>
						<Chip color={TABLE_STATUS_COLOR[user.status as keyof typeof TABLE_STATUS_COLOR]} size="sm" soft>
							{user.status}
						</Chip>
					</View>
					<View style={bodyCell(3)}>
						<Text style={bodyText()}>{user.email}</Text>
					</View>
				</TableRow>
			))}
		</TableRoot>
	);
}

function TableDemo() {
	// Async Loading：滚动近底部再取 6 条，1500ms 模拟延迟。
	const asyncItems = signal(TABLE_ALL_USERS.slice(0, 6));
	const asyncLoading = signal(false);
	const loadMore = () => {
		if (asyncLoading() || asyncItems().length >= TABLE_ALL_USERS.length) return;
		asyncLoading.set(true);
		setTimeout(() => {
			asyncItems.update((prev) => TABLE_ALL_USERS.slice(0, prev.length + 6));
			asyncLoading.set(false);
		}, 1500);
	};

	// Sorting：同列点按翻转方向，换列回到升序。
	const sort = signal<TableSort>({ column: "name", direction: "ascending" });
	const toggleSort = (column: string) =>
		sort.update((prev) =>
			prev.column === column
				? { column, direction: prev.direction === "ascending" ? "descending" : "ascending" }
				: { column, direction: "ascending" },
		);
	const sortedUsers = () => {
		const current = sort();
		const key = current.column as keyof (typeof TABLE_SORT_USERS)[number];
		return [...TABLE_SORT_USERS].sort((a, b) => {
			const first = String(a[key]);
			const second = String(b[key]);
			const cmp = first < second ? -1 : first > second ? 1 : 0;
			return current.direction === "descending" ? -cmp : cmp;
		});
	};

	// Selection：整组勾选 / 单行勾选；底部展示键清单。
	const selected = signal<Set<number>>(new Set());
	const toggleRow = (id: number) => () =>
		selected.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	const allSelected = () => selected().size === TABLE_USERS.length;
	const someSelected = () => selected().size > 0 && !allSelected();
	const toggleAll = () =>
		selected.update((prev) =>
			prev.size === TABLE_USERS.length ? new Set<number>() : new Set(TABLE_USERS.map((u) => u.id)),
		);

	// Expandable Rows：chevron 开合，子行按层级缩进 16/级。
	const expanded = signal<Set<string>>(new Set(["1"]));
	const toggleExpand = (id: string) => () =>
		expanded.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	const treeRows = () => {
		const rows: Array<{ level: number; node: TableTreeNode }> = [];
		const walk = (nodes: TableTreeNode[], level: number) => {
			for (const node of nodes) {
				rows.push({ level, node });
				if (node.children.length > 0 && expanded().has(node.id)) walk(node.children, level + 1);
			}
		};
		walk(TABLE_TREE, 1);
		return rows;
	};

	// Pagination：8 行 4 条一页。
	const page = signal(1);
	const pageCount = Math.ceil(TABLE_PAGING_USERS.length / 4);
	const pagedUsers = () => TABLE_PAGING_USERS.slice((page() - 1) * 4, page() * 4);
	const goToPage = (target: number) => () => page.set(Math.min(Math.max(target, 1), pageCount));

	// Custom Cells：选择 + 排序叠加。
	const workerSort = signal<TableSort>({ column: "name", direction: "ascending" });
	const toggleWorkerSort = (column: string) =>
		workerSort.update((prev) =>
			prev.column === column
				? { column, direction: prev.direction === "ascending" ? "descending" : "ascending" }
				: { column, direction: "ascending" },
		);
	const workerSelected = signal<Set<number>>(new Set());
	const toggleWorker = (id: number) => () =>
		workerSelected.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	const toggleAllWorkers = () =>
		workerSelected.update((prev) =>
			prev.size === TABLE_WORKERS.length
				? new Set<number>()
				: new Set(TABLE_WORKERS.map((u) => u.id)),
		);
	const sortedWorkers = () => {
		const current = workerSort();
		const key = current.column as keyof (typeof TABLE_WORKERS)[number];
		return [...TABLE_WORKERS].sort((a, b) => {
			const first = String(a[key]);
			const second = String(b[key]);
			const cmp = first < second ? -1 : first > second ? 1 : 0;
			return current.direction === "descending" ? -cmp : cmp;
		});
	};

	const sortColumns: TableColumnSpec[] = TABLE_COLUMNS.map((column) => ({ ...column, sortable: true }));
	const initials = (name: string) =>
		name
			.split(" ")
			.map((part) => part[0])
			.join("");

	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<TableRoot>
					<TableHeader columns={TABLE_COLUMNS} />
					{TABLE_USERS.map((user, index) => (
						<TableRow first={index === 0} last={index === TABLE_USERS.length - 1}>
							<TableCell label={user.name} />
							<TableCell label={user.role} />
							<TableCell label={user.status} />
							<TableCell label={user.email} />
						</TableRow>
					))}
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="次级形态">
				<TableRoot variant="secondary">
					<TableHeader columns={TABLE_COLUMNS} variant="secondary" />
					{TABLE_USERS.map((user, index) =>
						userRow(user, "secondary", index === 0, index === TABLE_USERS.length - 1)
					)}
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="异步加载">
				<TableRoot>
					<TableHeader columns={TABLE_COLUMNS} />
					<TableScrollBody
						height={280}
						onScroll={(e) => {
							if (e.offset.y + e.size.height >= e.contentSize.height - 60) loadMore();
						}}
					>
						{asyncItems().map((user, index, all) => (
							<TableRow last={index === all.length - 1 && all.length >= TABLE_ALL_USERS.length}>
								<TableCell label={user.name} />
								<TableCell label={user.role} />
								<TableCell>
									<Chip color={TABLE_STATUS_COLOR[user.status as keyof typeof TABLE_STATUS_COLOR]} size="sm" soft>
										{user.status}
									</Chip>
								</TableCell>
								<TableCell label={user.email} />
							</TableRow>
						))}
						{/* 哨兵行：要有真实高度才滚得到；底角由裁切盒负责，自己不带圆角。 */}
						<If when={asyncItems().length < TABLE_ALL_USERS.length}>
							<If
								when={asyncLoading()}
								else={<View style={{ paddingVertical: space.x3, backgroundColor: T.surface }} />}
							>
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: "center",
										paddingVertical: space.x3,
										backgroundColor: T.surface,
									}}
								>
									<Spinner size={16} />
								</View>
							</If>
						</If>
					</TableScrollBody>
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="排序">
				<TableRoot>
					<TableHeader columns={sortColumns} sort={sort()} onSortPress={toggleSort} />
					{sortedUsers().map((user, index, all) => (
						<TableRow first={index === 0} last={index === all.length - 1}>
							<TableCell label={user.name} />
							<TableCell label={user.role} />
							<TableCell label={user.status} />
							<TableCell label={user.email} />
						</TableRow>
					))}
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="选择">
				<View style={{ gap: space.x3 }}>
					<TableRoot>
						<TableHeader
							columns={[
								{
									id: "select",
									width: 32,
									paddingEnd: 0,
									header: (
										<Checkbox
											selected={allSelected}
											indeterminate={someSelected()}
											onToggle={toggleAll}
										/>
									),
								},
								...TABLE_COLUMNS,
							]}
						/>
						{TABLE_USERS.map((user, index, all) => (
							<TableRow
								selected={() => selected().has(user.id)}
								onPress={toggleRow(user.id)}
								first={index === 0}
								last={index === all.length - 1}
							>
								<TableCell width={32} paddingEnd={0}>
									<Checkbox selected={() => selected().has(user.id)} onToggle={toggleRow(user.id)} />
								</TableCell>
								<TableCell label={user.name} />
								<TableCell label={user.role} />
								<TableCell label={user.status} />
								<TableCell label={user.email} />
							</TableRow>
						))}
					</TableRoot>
						<View style={{ flexDirection: "row" }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>已选：</Text>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
								{selected().size > 0 ? Array.from(selected()).join(", ") : "无"}
							</Text>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="可展开行">
				<TableRoot>
					<TableHeader
						columns={[
								{ id: "name", label: "姓名", flex: 1.4 },
								{ id: "type", label: "类型", flex: 0.8 },
								{ id: "date", label: "修改日期", flex: 1 },
						]}
					/>
					{treeRows().map((row, index, all) => (
						<TableRow first={index === 0} last={index === all.length - 1}>
							<TableCell flex={1.4} paddingStart={space.x4 * row.level}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1, flexShrink: 1 }}>
									<If when={row.node.children.length > 0}>
										<If
											when={expanded().has(row.node.id)}
											else={
												<StyledButton
													variant={4}
													size="sm"
													iconOnly
													icon="chevron-right"
													fg={T.muted}
													label="切换行"
													onPress={toggleExpand(row.node.id)}
												/>
											}
										>
											<StyledButton
												variant={4}
												size="sm"
												iconOnly
												icon="chevron-down"
												fg={T.muted}
												label="切换行"
												onPress={toggleExpand(row.node.id)}
											/>
										</If>
									</If>
									<Text style={{ flexShrink: 1, fontSize: text.sm.size, color: T.foreground }}>
										{row.node.title}
									</Text>
								</View>
							</TableCell>
							<TableCell flex={0.8} label={row.node.type} />
							<TableCell flex={1} label={row.node.date} />
						</TableRow>
					))}
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="分页">
				<TableRoot
					footer={
						<TableFooter>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								{`第 ${(page() - 1) * 4 + 1} – ${Math.min(page() * 4, TABLE_PAGING_USERS.length)} 条，共 ${TABLE_PAGING_USERS.length} 条`}
							</Text>
							<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
								<Button
									disabled={page() <= 1}
									disabledStyle={{ opacity: 0.5 }}
									onPress={() => page.set(Math.max(page() - 1, 1))}
									accessibilityLabel="上一页"
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: space.x1_5,
										height: 28,
										paddingHorizontal: space.x2,
										borderRadius: 999,
									}}
									hoverStyle={{ backgroundColor: T.defaultHover }}
								>
									<Icons name="chevron-left" size={14} color={T.foreground} />
									<Text style={{ fontSize: text.xs.size, color: T.foreground }}>上一页</Text>
								</Button>
								{Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
									<Button
										onPress={goToPage(n)}
										accessibilityLabel={`第 ${n} 页`}
										selected={page() === n}
										selectedStyle={{ backgroundColor: T.defaultBg }}
										style={{
											width: 28,
											height: 28,
											alignItems: "center",
											justifyContent: "center",
											borderRadius: 999,
										}}
										hoverStyle={{ backgroundColor: T.defaultHover }}
									>
										<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.foreground }}>
											{String(n)}
										</Text>
									</Button>
								))}
								<Button
									disabled={page() >= pageCount}
									disabledStyle={{ opacity: 0.5 }}
									onPress={() => page.set(Math.min(page() + 1, pageCount))}
									accessibilityLabel="下一页"
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: space.x1_5,
										height: 28,
										paddingHorizontal: space.x2,
										borderRadius: 999,
									}}
									hoverStyle={{ backgroundColor: T.defaultHover }}
								>
									<Text style={{ fontSize: text.xs.size, color: T.foreground }}>下一页</Text>
									<Icons name="chevron-right" size={14} color={T.foreground} />
								</Button>
							</View>
						</TableFooter>
					}
				>
					<TableHeader columns={TABLE_COLUMNS} />
					{pagedUsers().map((user, index, all) => (
						<TableRow first={index === 0} last={index === all.length - 1}>
							<TableCell label={user.name} />
							<TableCell label={user.role} />
							<TableCell label={user.status} />
							<TableCell label={user.email} />
						</TableRow>
					))}
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="列宽调整">
				<View style={{ gap: space.x2 }}>
					<ColumnResizeTable />
					{/* 说明文案只讲现状，不讲实现（2026-10-26 人工指示界面文案不写实现细节）。 */}
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						拖动表头列边界的分隔线即可调整列宽。
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="空状态">
				<TableRoot>
					<TableHeader columns={TABLE_COLUMNS} />
					<View
						style={{
							minHeight: 164,
							alignItems: "center",
							justifyContent: "center",
							gap: space.x4,
						}}
					>
						<Icons name="inbox" size={24} color={T.muted} />
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>未找到结果</Text>
					</View>
				</TableRoot>
			</DemoBlock>
			<DemoBlock title="自定义单元格">
				{/* 六列定宽（WORKER_COL）+ 表体 minWidth = 列宽之和，装进 TableRoot 的横向
				  Scroll：2026-10-26 人工报「有些地方溢出」——此前六列 flex 硬塞 760 的内容
				  列，Worker ID（编号 + 复制钮）、Role 长职称、Actions 三颗钮都装不下，
				  往右溢出白卡。 */}
				<TableRoot minWidth={WORKER_TABLE_WIDTH}>
					<TableHeader
						columns={[
							{
								id: "select",
								width: WORKER_COL.select,
								paddingEnd: 0,
								header: (
									<Checkbox
										selected={() => workerSelected().size === TABLE_WORKERS.length}
										indeterminate={
											workerSelected().size > 0 && workerSelected().size < TABLE_WORKERS.length
										}
										onToggle={toggleAllWorkers}
									/>
								),
							},
							{ id: "id", label: "工号", sortable: true, width: WORKER_COL.id },
							{ id: "name", label: "成员", sortable: true, width: WORKER_COL.name },
							{ id: "role", label: "职位", sortable: true, width: WORKER_COL.role },
							{ id: "status", label: "状态", sortable: true, width: WORKER_COL.status },
							{ id: "actions", label: "操作", align: "end", width: WORKER_COL.actions },
						]}
						sort={workerSort()}
						onSortPress={toggleWorkerSort}
					/>
					{sortedWorkers().map((user, index, all) => (
						<TableRow
							selected={() => workerSelected().has(user.id)}
							onPress={toggleWorker(user.id)}
							first={index === 0}
							last={index === all.length - 1}
						>
							<TableCell width={WORKER_COL.select} paddingEnd={0}>
								<Checkbox
									selected={() => workerSelected().has(user.id)}
									onToggle={toggleWorker(user.id)}
								/>
							</TableCell>
							<TableCell width={WORKER_COL.id}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
									<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
										{`#${String(user.id)}`}
									</Text>
									<StyledButton
										variant={4}
										size="sm"
										iconOnly
										icon="copy"
										fg={T.muted}
										label={`复制工号 #${String(user.id)}`}
									/>
								</View>
							</TableCell>
							<TableCell width={WORKER_COL.name}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3, flexShrink: 1 }}>
									<Avatar size="sm">{initials(user.name)}</Avatar>
									<View style={{ gap: 0, flexShrink: 1 }}>
										<Text style={{ fontSize: text.xs.size, color: T.foreground }}>{user.name}</Text>
										<Text style={{ fontSize: text.xs.size, color: T.muted }}>{user.email}</Text>
									</View>
								</View>
							</TableCell>
							<TableCell width={WORKER_COL.role} label={user.role} />
							<TableCell width={WORKER_COL.status}>
								<Chip color={TABLE_STATUS_COLOR[user.status as keyof typeof TABLE_STATUS_COLOR]} size="sm" soft>
									{user.status}
								</Chip>
							</TableCell>
							<TableCell width={WORKER_COL.actions} align="end" paddingEnd={space.x4}>
								<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
									<StyledButton variant={2} size="sm" iconOnly icon="eye" label={`查看 ${user.name}`} />
									<StyledButton variant={2} size="sm" iconOnly icon="pencil" label={`编辑 ${user.name}`} />
									<StyledButton
										variant={6}
										size="sm"
										iconOnly
										icon="trash"
										label={`删除 ${user.name}`}
									/>
								</View>
							</TableCell>
						</TableRow>
					))}
				</TableRoot>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ListBox / ListGroup
// ---------------------------------------------------------------------------

const LIST_ITEMS: { id: string; label: string; icon: IconsName }[] = [
	{ id: "home", label: "首页", icon: "house" },
	{ id: "search", label: "搜索", icon: "search" },
	{ id: "notifications", label: "通知", icon: "bell" },
	{ id: "settings", label: "设置", icon: "settings" },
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
					<Icons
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
						<Icons name="check" size={16} color={T.accent} />
					</If>
				</Button>
			))}
		</View>
	);
}

function ListBoxDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<ListBox />
			</DemoBlock>
			<DemoBlock title="多选">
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
			<Icons name={item.icon} size={16} color={T.muted} />
			<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{item.label}</Text>
		</Button>
	);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x1, width: 320 }}>
					<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted }}>分组 1</Text>
					{LIST_ITEMS.slice(0, 2).map(row)}
					<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.muted, marginTop: space.x2 }}>分组 2</Text>
					{LIST_ITEMS.slice(2).map(row)}
				</View>
			</DemoBlock>
		</View>
	);
}

export {
	Avatar,
	AvatarDemo,
	AvatarGroup,
	AvatarGroupDemo,
	Badge,
	BadgeDemo,
	Card,
	CardDemo,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
	Chip,
	ChipDemo,
	Kbd,
	KbdDemo,
	ListBoxDemo,
	ListGroupDemo,
	SeparatorDemo,
	SurfaceDemo,
	TableDemo,
	TableFooter,
	TableHeader,
	TableHeaderCell,
	TableRoot,
	TableRow,
	TableScrollBody,
	TableCell,
	TagGroupDemo,
	TextKitDemo,
	ToolbarDemo,
	TypographyDemo,
};
export type {
	AvatarColor,
	BadgeColor,
	BadgePlacement,
	BadgeSize,
	BadgeVariant,
	TableColumnSpec,
	TableSort,
	TableSortDirection,
	TableVariant,
};

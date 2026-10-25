// 套件 · 按钮族 —— ButtonGroup / CloseButton / ToggleButton /
// ToggleButtonGroup（Button 本体在 demos.tsx 的 ButtonDemo）。
//
// 视觉规格对照（桌面档）：组内按钮无圆角除首末端（端部胶囊）、按下不缩放；
// 分隔线 = currentColor 15% 的 1px 竖线（高 50%）。ToggleButton 未选 default
// 底、选中 accent-soft 底 + accent-soft-foreground 字色。CloseButton 24×24、
// 圆角 12、bg-default、字色 muted、按下 scale 0.93。

import { Text, View, signal, type ViewStyle } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { BUTTON_SIZES, BUTTON_VARIANTS, DemoBlock, StyledButton, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// ButtonGroup
// ---------------------------------------------------------------------------

interface GroupSpec {
	label?: string;
	icon?: string;
	iconOnly?: boolean;
	/** 按钮里的小 chip（"Fork 24" 的 24）。 */
	chip?: string;
	disabled?: boolean;
	onPress?: () => void;
}

/** 组内按钮：端部才有圆角、按下不缩放。 */
function GroupButton(props: GroupSpec & {
	variant?: number;
	size?: "sm" | "md" | "lg";
	first?: boolean;
	last?: boolean;
	vertical?: boolean;
	stretch?: boolean;
}) {
	const variant = BUTTON_VARIANTS[props.variant ?? 0];
	const dims = BUTTON_SIZES[props.size ?? "md"];
	const cap = 999;
	const style: ViewStyle = {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.x2,
		height: dims.height,
		width: props.iconOnly ? dims.height : undefined,
		paddingHorizontal: props.iconOnly ? 0 : dims.px,
		backgroundColor: variant.bg,
		opacity: props.disabled ? 0.5 : 1,
		flex: props.stretch ? 1 : undefined,
	};
	if (props.vertical) {
		style.borderTopLeftRadius = props.first ? cap : 0;
		style.borderTopRightRadius = props.first ? cap : 0;
		style.borderBottomLeftRadius = props.last ? cap : 0;
		style.borderBottomRightRadius = props.last ? cap : 0;
	} else {
		style.borderTopLeftRadius = props.first ? cap : 0;
		style.borderBottomLeftRadius = props.first ? cap : 0;
		style.borderTopRightRadius = props.last ? cap : 0;
		style.borderBottomRightRadius = props.last ? cap : 0;
	}
	if (variant.border) {
		style.borderWidth = 1;
		style.borderColor = T.border;
	}
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onPress}
			accessibilityLabel={props.label ?? props.icon ?? "button"}
			style={style}
			hoverStyle={props.disabled ? {} : { backgroundColor: variant.hover }}
			activeStyle={{ backgroundColor: variant.pressed }}
		>
			<If when={!!props.icon}>
				<Icon name={props.icon ?? "check"} size={16} color={variant.fg} />
			</If>
			<If when={!props.iconOnly}>
				<Text style={{ fontSize: dims.fontSize, fontWeight: "500", color: variant.fg }}>
					{props.label}
				</Text>
			</If>
			<If when={!!props.chip}>
				<View
					style={{
						backgroundColor: T.accentSoft,
						borderRadius: 999,
						paddingHorizontal: space.x1_5,
						paddingVertical: 1,
					}}
				>
					<Text style={{ fontSize: 12, fontWeight: "500", color: T.accentSoftFg }}>
						{props.chip}
					</Text>
				</View>
			</If>
		</Button>
	);
}

/** 一组：按钮间 1px currentColor 15% 分隔线（可关），attached 或 detached。 */
function ButtonGroup(props: {
	items: GroupSpec[];
	variant?: number;
	size?: "sm" | "md" | "lg";
	vertical?: boolean;
	separators?: boolean;
	stretch?: boolean;
	detached?: boolean;
}) {
	const sep = props.separators !== false && !props.detached;
	return (
		<View
			style={{
				flexDirection: props.vertical ? "column" : "row",
				alignItems: props.vertical ? "stretch" : "center",
				gap: props.detached ? space.x1 : 0,
				alignSelf: props.stretch ? "stretch" : "flex-start",
			}}
		>
			{props.items.map((item, index) => (
				<View
					style={{
						flexDirection: props.vertical ? "column" : "row",
						alignItems: "center",
						flex: props.stretch ? 1 : undefined,
					}}
				>
					<GroupButton
						{...item}
						variant={props.variant}
						size={props.size}
						first={index === 0}
						last={index === props.items.length - 1}
						vertical={props.vertical}
						stretch={props.stretch}
					/>
					<If when={sep && index < props.items.length - 1}>
						<View
							style={{
								width: props.vertical ? "50%" : 1,
								height: props.vertical ? 1 : "50%",
								backgroundColor: "rgba(24,24,27,0.15)",
								alignSelf: "center",
							}}
						/>
					</If>
				</View>
			))}
		</View>
	);
}

function ButtonGroupDemo() {
	const menuOpen = signal(false);
	const picked = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x5 }}>
					{/* 单钮 + 下拉（浮层为自绘——nsh/base 的 trigger 型浮层实测点不开） */}
					<View style={{ position: "relative", alignSelf: "flex-start" }}>
						<ButtonGroup
							items={[
								{ label: "Merge pull request" },
								{
									icon: "chevron-down",
									iconOnly: true,
									onPress: () => menuOpen.update((v) => !v),
								},
							]}
						/>
						<If when={menuOpen()}>
							<View
								style={{
									position: "absolute",
									top: 44,
									left: 0,
									width: 290,
									borderRadius: 12,
									backgroundColor: T.surface,
									boxShadow: TShadow.overlay,
									padding: space.x1,
									zIndex: 10,
								}}
							>
								{[
									{
										title: "Create a merge commit",
										desc: "All commits from this branch will be added to the base branch",
									},
									{
										title: "Squash and merge",
										desc: "The 14 commits from this branch will be combined into one commit in the base branch",
									},
									{
										title: "Rebase and merge",
										desc: "The 14 commits from this branch will be rebased and added to the base branch",
									},
								].map((item) => (
									<Button
										onPress={() => {
											picked.set(item.title);
											menuOpen.set(false);
										}}
										accessibilityLabel={item.title}
										style={{
											flexDirection: "column",
											alignItems: "flex-start",
											gap: space.x1,
											paddingHorizontal: space.x3,
											paddingVertical: space.x2_5,
											borderRadius: 8,
										}}
										hoverStyle={{ backgroundColor: T.defaultBg }}
									>
										<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
											{item.title}
										</Text>
										<Text style={{ fontSize: text.sm.size, color: T.muted }}>
											{item.desc}
										</Text>
									</Button>
								))}
							</View>
						</If>
					</View>
					{/* Individual buttons */}
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2, rowGap: space.x4 }}>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "git-fork", label: "Fork", chip: "24" },
								{ icon: "chevron-down", iconOnly: true },
							]}
						/>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "qr-code", iconOnly: true },
								{ label: "Scan to pay" },
							]}
						/>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "thumbs-up", label: "2.4K" },
								{ icon: "thumbs-down", iconOnly: true },
							]}
						/>
					</View>
					<If when={!!picked()}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							{`Picked: ${picked()}`}
						</Text>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ gap: space.x4 }}>
					{BUTTON_VARIANTS.map((variant, index) => (
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>{variant.name}</Text>
							<ButtonGroup
								variant={index}
								items={[{ label: "First" }, { label: "Second" }, { label: "Third" }]}
							/>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ gap: space.x4 }}>
					{(["sm", "md", "lg"] as const).map((size, index) => (
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								{["Small", "Medium (default)", "Large"][index]}
							</Text>
							<ButtonGroup
								variant={1}
								size={size}
								items={[{ label: "First" }, { label: "Second" }, { label: "Third" }]}
							/>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Orientation">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Horizontal</Text>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "align-left", iconOnly: true },
								{ icon: "align-center", iconOnly: true },
								{ icon: "align-right", iconOnly: true },
								{ icon: "align-justify", iconOnly: true },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Vertical</Text>
						<ButtonGroup
							vertical
							variant={2}
							items={[
								{ icon: "align-left", iconOnly: true },
								{ icon: "align-center", iconOnly: true },
								{ icon: "align-right", iconOnly: true },
								{ icon: "align-justify", iconOnly: true },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x3 }}>
					<ButtonGroup
						stretch
						items={[{ label: "First" }, { label: "Second" }, { label: "Third" }]}
					/>
					<ButtonGroup
						stretch
						items={[
							{ icon: "align-left", iconOnly: true },
							{ icon: "align-center", iconOnly: true },
							{ icon: "align-right", iconOnly: true },
						]}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Without Separator">
				<ButtonGroup
					separators={false}
					items={[{ label: "First" }, { label: "Second" }, { label: "Third" }]}
				/>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>All buttons disabled</Text>
						<ButtonGroup
							items={[
								{ label: "First", disabled: true },
								{ label: "Second", disabled: true },
								{ label: "Third", disabled: true },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							Group disabled, but one button overrides
						</Text>
						<ButtonGroup
							items={[
								{ label: "First", disabled: true },
								{ label: "Second", disabled: true },
								{ label: "Third (enabled)" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// CloseButton
// ---------------------------------------------------------------------------

/** CloseButton：24×24、圆角 12、bg-default、muted 图标、按下 scale 0.93。 */
function CloseButton(props: {
	icon?: string;
	onPress?: () => void;
	disabled?: boolean;
	label?: string;
}) {
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onPress}
			accessibilityLabel={props.label ?? "Close"}
			style={{
				width: 24,
				height: 24,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 12,
				padding: 4,
				backgroundColor: T.defaultBg,
				opacity: props.disabled ? 0.5 : 1,
				transitionProperty: "transform",
				transitionDuration: 250,
				transitionTimingFunction: "ease",
			}}
			hoverStyle={props.disabled ? {} : { backgroundColor: T.defaultHover }}
			activeStyle={{ backgroundColor: T.defaultHover, transform: [{ scale: 0.93 }] }}
		>
			<Icon name={props.icon ?? "x"} size={16} color={T.muted} />
		</Button>
	);
}

function CloseButtonDemo() {
	const count = signal(0);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Default">
				<CloseButton onPress={() => count.update((n) => n + 1)} />
			</DemoBlock>
			<DemoBlock title="Interactive">
				<View style={{ gap: space.x4, alignItems: "center" }}>
					<CloseButton
						label={`Close (clicked ${count()} times)`}
						onPress={() => count.update((n) => n + 1)}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`Clicked: ${count()} times`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="With Custom Icon">
				<View style={{ flexDirection: "row", gap: space.x4 }}>
					<View style={{ gap: space.x2, alignItems: "center" }}>
						<CloseButton icon="circle-x" label="Custom Icon" />
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>Custom Icon</Text>
					</View>
					<View style={{ gap: space.x2, alignItems: "center" }}>
						<CloseButton icon="x" label="Alternative Icon" />
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>Alternative Icon</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ToggleButton / ToggleButtonGroup
// ---------------------------------------------------------------------------

/** ToggleButton：未选 default 底 / 选中 accent-soft 底——静态双实例 + If 切换。 */
function ToggleButton(props: {
	id?: string;
	label?: string;
	icon?: string;
	iconOnly?: boolean;
	size?: "sm" | "md" | "lg";
	ghost?: boolean;
	disabled?: boolean;
	selected?: () => boolean;
	onToggle?: () => void;
	first?: boolean;
	last?: boolean;
	vertical?: boolean;
	inGroup?: boolean;
}) {
	const dims = BUTTON_SIZES[props.size ?? "md"];
	const scale = props.inGroup ? 1 : dims.scale;
	const button = (on: boolean) => {
		const bg = on
			? T.accentSoft
			: props.ghost
				? "transparent"
				: T.defaultBg;
		const hover = on ? T.accentSoftHover : props.ghost ? T.defaultBg : T.defaultHover;
		const fg = on ? T.accentSoftFg : T.foreground;
		const style: ViewStyle = {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: space.x2,
			height: dims.height,
			width: props.iconOnly ? dims.height : undefined,
			paddingHorizontal: props.iconOnly ? 0 : dims.px,
			backgroundColor: bg,
			opacity: props.disabled ? 0.5 : 1,
		};
		if (props.inGroup) {
			const cap = 999;
			if (props.vertical) {
				style.borderTopLeftRadius = props.first ? cap : 0;
				style.borderTopRightRadius = props.first ? cap : 0;
				style.borderBottomLeftRadius = props.last ? cap : 0;
				style.borderBottomRightRadius = props.last ? cap : 0;
			} else {
				style.borderTopLeftRadius = props.first ? cap : 0;
				style.borderBottomLeftRadius = props.first ? cap : 0;
				style.borderTopRightRadius = props.last ? cap : 0;
				style.borderBottomRightRadius = props.last ? cap : 0;
			}
		} else {
			style.borderRadius = 999;
		}
		return (
			<Button
				onPress={props.disabled ? () => {} : props.onToggle}
				accessibilityLabel={props.label ?? props.icon ?? "toggle"}
				style={style}
				hoverStyle={props.disabled ? {} : { backgroundColor: hover }}
				activeStyle={{ backgroundColor: hover, transform: scale === 1 ? undefined : [{ scale }] }}
			>
				<If when={!!props.icon}>
					<Icon name={props.icon ?? "check"} size={16} color={fg} />
				</If>
				<If when={!props.iconOnly}>
					<Text style={{ fontSize: dims.fontSize, fontWeight: "500", color: fg }}>
						{props.label}
					</Text>
				</If>
			</Button>
		);
	};
	return (
		<If when={props.selected?.() ?? false} else={button(false)}>
			{button(true)}
		</If>
	);
}

function ToggleButtonDemo() {
	const liked = signal(false);
	const sizes: Array<"sm" | "md" | "lg"> = ["sm", "md", "lg"];
	const sizeLabels = ["Small", "Medium", "Large"];
	const likedBySize = [signal(false), signal(false), signal(false)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<ToggleButton
					icon="heart"
					label="Like"
					selected={() => liked()}
					onToggle={() => liked.update((v) => !v)}
				/>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ gap: space.x5 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
						{sizes.map((size, index) => (
							<ToggleButton
								icon="heart"
								label={sizeLabels[index]}
								size={size}
								selected={() => likedBySize[index]()}
								onToggle={() => likedBySize[index].update((v) => !v)}
							/>
						))}
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
						{sizes.map((size, index) => (
							<ToggleButton
								icon="heart"
								iconOnly
								label="Like"
								size={size}
								selected={() => likedBySize[index]()}
								onToggle={() => likedBySize[index].update((v) => !v)}
							/>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" label="Default" />
					<ToggleButton icon="heart" label="Ghost" ghost />
				</View>
			</DemoBlock>
			<DemoBlock title="Icon Only">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" iconOnly label="Like" />
					<ToggleButton icon="bookmark" iconOnly label="Bookmark" ghost />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" label="Like" disabled />
					<ToggleButton icon="heart" label="Like" disabled selected={() => true} />
				</View>
			</DemoBlock>
		</View>
	);
}

interface ToggleSpec {
	id: string;
	label?: string;
	icon?: string;
	iconOnly?: boolean;
}

/** ToggleButtonGroup：attached（默认，端部圆角 + 分隔线）或 detached（gap-1 + 胶囊）。 */
function ToggleButtonGroup(props: {
	items: ToggleSpec[];
	single?: boolean;
	vertical?: boolean;
	detached?: boolean;
	stretch?: boolean;
	size?: "sm" | "md" | "lg";
	/** 默认选中的 id。 */
	defaultSelected?: string[];
}) {
	const selected = signal<Set<string>>(new Set(props.defaultSelected ?? []));
	const toggle = (id: string) => () =>
		selected.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else {
				if (props.single) return new Set([id]);
				next.add(id);
			}
			return next;
		});
	return (
		<View
			style={{
				flexDirection: props.vertical ? "column" : "row",
				alignItems: props.vertical ? "stretch" : "center",
				gap: props.detached ? space.x1 : 0,
				alignSelf: props.stretch ? "stretch" : "flex-start",
			}}
		>
			{props.items.map((item, index) => (
				<View
					style={{
						flexDirection: props.vertical ? "column" : "row",
						alignItems: "center",
						flex: props.stretch ? 1 : undefined,
					}}
				>
					<ToggleButton
						{...item}
						size={props.size}
						inGroup={!props.detached}
						first={index === 0}
						last={index === props.items.length - 1}
						vertical={props.vertical}
						selected={() => selected().has(item.id)}
						onToggle={toggle(item.id)}
					/>
					<If when={!props.detached && index < props.items.length - 1}>
						<View
							style={{
								width: props.vertical ? "50%" : 1,
								height: props.vertical ? 1 : "50%",
								backgroundColor: "rgba(24,24,27,0.15)",
								alignSelf: "center",
							}}
						/>
					</If>
				</View>
			))}
		</View>
	);
}

function ToggleButtonGroupDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<ToggleButtonGroup
					items={[
						{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
						{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
						{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
						{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "Strikethrough" },
					]}
				/>
			</DemoBlock>
			<DemoBlock title="Selection Mode">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Single selection</Text>
						<ToggleButtonGroup
							single
							defaultSelected={["center"]}
							items={[
								{ id: "left", icon: "align-left", label: "Left" },
								{ id: "center", icon: "align-center", label: "Center" },
								{ id: "right", icon: "align-right", label: "Right" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Multiple selection</Text>
						<ToggleButtonGroup
							defaultSelected={["bold", "underline"]}
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "Strikethrough" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Attached and Detached">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Attached (default)</Text>
						<ToggleButtonGroup
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "Strikethrough" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Detached</Text>
						<ToggleButtonGroup
							detached
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "Strikethrough" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Orientation">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Horizontal</Text>
						<ToggleButtonGroup
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>Vertical</Text>
						<ToggleButtonGroup
							vertical
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 448, gap: space.x3 }}>
					<ToggleButtonGroup
						stretch
						items={[
							{ id: "bold", icon: "bold", iconOnly: true, label: "Bold" },
							{ id: "italic", icon: "italic", iconOnly: true, label: "Italic" },
							{ id: "underline", icon: "underline", iconOnly: true, label: "Underline" },
							{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "Strikethrough" },
						]}
					/>
					<ToggleButtonGroup
						single
						stretch
						items={[
							{ id: "left", icon: "align-left", label: "Left" },
							{ id: "center", icon: "align-center", label: "Center" },
							{ id: "right", icon: "align-right", label: "Right" },
						]}
					/>
				</View>
			</DemoBlock>
		</View>
	);
}

export { ButtonGroupDemo, CloseButtonDemo, ToggleButtonDemo, ToggleButtonGroupDemo };

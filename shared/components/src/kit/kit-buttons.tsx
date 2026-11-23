// 套件 · 按钮族 —— ButtonGroup / CloseButton / ToggleButton /
// ToggleButtonGroup（Button 本体在 demos.tsx 的 ButtonDemo）。
//
// 视觉规格对照（桌面档）：组内按钮无圆角除首末端（端部胶囊）、按下不缩放；
// 分隔线 = currentColor 15% 的 1px 竖线（高 50%）。ToggleButton 未选 default
// 底、选中 accent-soft 底 + accent-soft-foreground 字色。CloseButton 24×24、
// 圆角 12、bg-default、字色 muted、按下 scale 0.93。

import { Text, View, signal, type ViewStyle, type ViewRef } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { BUTTON_SIZES, BUTTON_VARIANTS, DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";

// ---------------------------------------------------------------------------
// ButtonGroup
// ---------------------------------------------------------------------------

interface GroupSpec {
	label?: string;
	icon?: IconsName;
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
	const cap = variant.radius ?? 999;
	const style: ViewStyle = {
		position: "relative",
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
		...MOTION_FEEDBACK,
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
	if (variant.bgImage) style.backgroundImage = variant.bgImage;
	if (variant.border) {
		style.borderWidth = 1;
		style.borderColor = T.border;
	}
	if (variant.shadow) style.boxShadow = variant.shadow;
	return (
		<Button
			onPress={props.disabled ? () => {} : props.onPress}
			accessibilityLabel={props.label ?? props.icon ?? "button"}
			style={style}
			hoverStyle={props.disabled ? {} : {
				backgroundColor: variant.hover,
				...(variant.hoverBgImage ?? variant.bgImage ? { backgroundImage: variant.hoverBgImage ?? variant.bgImage } : {}),
				...(variant.hoverShadow ?? variant.shadow ? { boxShadow: variant.hoverShadow ?? variant.shadow } : {}),
			}}
			activeStyle={{
				backgroundColor: variant.pressed,
				...(variant.pressedBgImage ?? variant.bgImage ? { backgroundImage: variant.pressedBgImage ?? variant.bgImage } : {}),
				...(variant.pressedShadow ?? variant.shadow ? { boxShadow: variant.pressedShadow ?? variant.shadow } : {}),
			}}
			focusStyle={props.disabled ? {} : {
				boxShadow: variant.shadow ? `${variant.shadow}, ${FOCUS_RING}` : FOCUS_RING,
			}}
		>
			<If when={!!variant.topSheen}>
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						borderTopLeftRadius: style.borderTopLeftRadius,
						borderTopRightRadius: style.borderTopRightRadius,
						borderBottomLeftRadius: style.borderBottomLeftRadius,
						borderBottomRightRadius: style.borderBottomRightRadius,
						backgroundImage: variant.topSheen,
						mixBlendMode: variant.innerGlowBlend ?? "plus-lighter",
						pointerEvents: "none",
					}}
				/>
			</If>
			<If when={!!variant.innerGlow}>
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						borderTopLeftRadius: style.borderTopLeftRadius,
						borderTopRightRadius: style.borderTopRightRadius,
						borderBottomLeftRadius: style.borderBottomLeftRadius,
						borderBottomRightRadius: style.borderBottomRightRadius,
						boxShadow: variant.innerGlow,
						mixBlendMode: variant.innerGlowBlend ?? "plus-lighter",
						pointerEvents: "none",
					}}
				/>
			</If>
			<If when={!!props.icon}>
				<Icons name={props.icon ?? "check"} size={16} color={variant.fg} />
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
	const anchorNode = signal<ViewRef | null>(null);
	const picked = signal("");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				{/* 下拉浮层由 KitPopover（层 1 Overlay）承载：根 surface 顶层不跨块
				    压盖，点外部 / ESC / 再按触发钮都收起（2026-10-25；包壳 View 的
				    ref 兼作锚点）。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<ButtonGroup
						items={[
							{ label: "合并拉取请求" },
							{
								icon: "chevron-down",
								iconOnly: true,
								onPress: () => menuOpen.update((v) => !v),
							},
						]}
					/>
				</View>
				<KitPopover
					open={menuOpen}
					anchor={anchorNode}
					width={290}
					onClose={() => menuOpen.set(false)}
					style={{
						borderRadius: 12,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
						padding: space.x1,
					}}
				>
					{[
						{
							title: "创建合并提交",
							desc: "此分支的所有提交都会被添加到基础分支",
						},
						{
							title: "压缩合并",
							desc: "此分支的 14 个提交会被压缩为基础分支上的一个提交",
						},
						{
							title: "变基合并",
							desc: "此分支的 14 个提交会被变基并添加到基础分支",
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
				</KitPopover>
				{/* Individual buttons */}
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2, rowGap: space.x4 }}>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "git-fork", label: "复刻", chip: "24" },
								{ icon: "chevron-down", iconOnly: true },
							]}
						/>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "qr-code", iconOnly: true },
								{ label: "扫码支付" },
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
						{`已选：${picked()}`}
					</Text>
				</If>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ gap: space.x4 }}>
					{BUTTON_VARIANTS.map((variant, index) => (
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>{variant.name}</Text>
							<ButtonGroup
								variant={index}
								items={[{ label: "第一项" }, { label: "第二项" }, { label: "第三项" }]}
							/>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ gap: space.x4 }}>
					{(["sm", "md", "lg"] as const).map((size, index) => (
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								{["小", "中（默认）", "大"][index]}
							</Text>
							<ButtonGroup
								variant={1}
								size={size}
								items={[{ label: "第一项" }, { label: "第二项" }, { label: "第三项" }]}
							/>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>横向</Text>
						<ButtonGroup
							variant={2}
							items={[
								{ icon: "text-align-start", iconOnly: true },
								{ icon: "text-align-center", iconOnly: true },
								{ icon: "text-align-end", iconOnly: true },
								{ icon: "text-align-justify", iconOnly: true },
							]}
						/>
					</View>
						<View style={{ gap: space.x2 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>纵向</Text>
						<ButtonGroup
							vertical
							variant={2}
							items={[
								{ icon: "text-align-start", iconOnly: true },
								{ icon: "text-align-center", iconOnly: true },
								{ icon: "text-align-end", iconOnly: true },
								{ icon: "text-align-justify", iconOnly: true },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x3 }}>
					<ButtonGroup
						stretch
						items={[{ label: "第一项" }, { label: "第二项" }, { label: "第三项" }]}
					/>
					<ButtonGroup
						stretch
						items={[
							{ icon: "text-align-start", iconOnly: true },
							{ icon: "text-align-center", iconOnly: true },
							{ icon: "text-align-end", iconOnly: true },
						]}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="无分隔线">
				<ButtonGroup
					separators={false}
					items={[{ label: "第一项" }, { label: "第二项" }, { label: "第三项" }]}
				/>
			</DemoBlock>
			<DemoBlock title="禁用">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>全部按钮已禁用</Text>
						<ButtonGroup
							items={[
								{ label: "第一项", disabled: true },
								{ label: "第二项", disabled: true },
								{ label: "第三项", disabled: true },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>
							组已禁用，但其中一个按钮自行启用
						</Text>
						<ButtonGroup
							items={[
								{ label: "第一项", disabled: true },
								{ label: "第二项", disabled: true },
								{ label: "第三项（可用）" },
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

/** CloseButton：24×24、圆角 12、bg-default、muted 图标、按下 scale 0.93。
 *  `disabled` 同 `StyledButton` 收布尔或访问器（禁用态不在挂载时定死）。 */
function CloseButton(props: {
	icon?: IconsName;
	onPress?: () => void;
	disabled?: boolean | (() => boolean);
	label?: string;
}) {
	const off = () => (typeof props.disabled === "function" ? props.disabled() : !!props.disabled);
	return (
		<Button
			onPress={() => {
				if (!off()) props.onPress?.();
			}}
			accessibilityLabel={props.label ?? "关闭"}
			style={{
				width: 24,
				height: 24,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 12,
				padding: 4,
				backgroundColor: T.defaultBg,
				opacity: off() ? 0.5 : 1,
				...MOTION_FEEDBACK,
			}}
			hoverStyle={off() ? {} : { backgroundColor: T.defaultHover }}
			activeStyle={off() ? {} : { backgroundColor: T.defaultHover, transform: [{ scale: 0.93 }] }}
			focusStyle={off() ? {} : { boxShadow: FOCUS_RING }}
		>
			<Icons name={props.icon ?? "x"} size={16} color={T.muted} />
		</Button>
	);
}

function CloseButtonDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="默认">
				<CloseButton />
			</DemoBlock>
			<DemoBlock title="自定义图标">
				<View style={{ flexDirection: "row", gap: space.x4 }}>
					<View style={{ gap: space.x2, alignItems: "center" }}>
						<CloseButton icon="circle-x" label="自定义图标" />
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>自定义图标</Text>
					</View>
					<View style={{ gap: space.x2, alignItems: "center" }}>
						<CloseButton icon="x" label="替代图标" />
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>替代图标</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ToggleButton / ToggleButtonGroup
// ---------------------------------------------------------------------------

/** ToggleButton：选中态在同一颗按钮上换底色与前景，不再换整节点。
 *  状态色、按压缩放和焦点环共走 MOTION_FEEDBACK（C-2 三层）。 */
function ToggleButton(props: {
	id?: string;
	label?: string;
	icon?: IconsName;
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
	const on = () => props.selected?.() ?? false;
	const bg = () => (on() ? T.accentSoft : props.ghost ? "transparent" : T.defaultBg);
	const hover = () => (on() ? T.accentSoftHover : props.ghost ? T.defaultBg : T.defaultHover);
	const fg = () => (on() ? T.accentSoftFg : T.foreground);
	const style: ViewStyle = {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.x2,
		height: dims.height,
		width: props.iconOnly ? dims.height : undefined,
		paddingHorizontal: props.iconOnly ? 0 : dims.px,
		...MOTION_FEEDBACK,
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
			accessibilityLabel={props.label ?? props.icon ?? "切换"}
			style={[style, { backgroundColor: bg(), opacity: props.disabled ? 0.5 : 1 }]}
			hoverStyle={props.disabled ? {} : { backgroundColor: hover() }}
			activeStyle={props.disabled ? {} : { backgroundColor: hover(), transform: scale === 1 ? undefined : [{ scale }] }}
			focusStyle={props.disabled ? {} : { boxShadow: FOCUS_RING }}
		>
			<If when={!!props.icon}>
				<Icons name={props.icon ?? "check"} size={16} color={fg()} />
			</If>
			<If when={!props.iconOnly}>
				<Text style={{ fontSize: dims.fontSize, fontWeight: "500", color: fg() }}>
					{props.label}
				</Text>
			</If>
		</Button>
	);
}

function ToggleButtonDemo() {
	const liked = signal(false);
	const sizes: Array<"sm" | "md" | "lg"> = ["sm", "md", "lg"];
	const sizeLabels = ["小", "中", "大"];
	const likedBySize = [signal(false), signal(false), signal(false)];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<ToggleButton
					icon="heart"
					label="喜欢"
					selected={() => liked()}
					onToggle={() => liked.update((v) => !v)}
				/>
			</DemoBlock>
			<DemoBlock title="尺寸">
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
								label="喜欢"
								size={size}
								selected={() => likedBySize[index]()}
								onToggle={() => likedBySize[index].update((v) => !v)}
							/>
						))}
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" label="默认" />
					<ToggleButton icon="heart" label="幽灵" ghost />
				</View>
			</DemoBlock>
			<DemoBlock title="仅图标">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" iconOnly label="喜欢" />
					<ToggleButton icon="bookmark" iconOnly label="收藏" ghost />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<ToggleButton icon="heart" label="喜欢" disabled />
					<ToggleButton icon="heart" label="喜欢" disabled selected={() => true} />
				</View>
			</DemoBlock>
		</View>
	);
}

interface ToggleSpec {
	id: string;
	label?: string;
	icon?: IconsName;
	iconOnly?: boolean;
}

/** ToggleButtonGroup：attached（默认，端部圆角 + 分隔线）或 detached（gap-1 + 胶囊）。 */
function ToggleButtonGroup(props: {
	items: ToggleSpec[];
	single?: boolean;
	vertical?: boolean;
	detached?: boolean;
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
				alignSelf: "flex-start",
			}}
		>
			{props.items.map((item, index) => (
				<View
					style={{
						flexDirection: props.vertical ? "column" : "row",
						alignItems: "center",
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
			<DemoBlock title="基本用法">
				<ToggleButtonGroup
					items={[
						{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
						{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
						{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
						{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "删除线" },
					]}
				/>
			</DemoBlock>
			<DemoBlock title="选择模式">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>单选</Text>
						<ToggleButtonGroup
							single
							defaultSelected={["center"]}
							items={[
								{ id: "left", icon: "text-align-start", label: "左对齐" },
								{ id: "center", icon: "text-align-center", label: "居中" },
								{ id: "right", icon: "text-align-end", label: "右对齐" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>多选</Text>
						<ToggleButtonGroup
							defaultSelected={["bold", "underline"]}
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "删除线" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="连体与分离">
				<View style={{ gap: space.x5 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>连体（默认）</Text>
						<ToggleButtonGroup
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "删除线" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>分离</Text>
						<ToggleButtonGroup
							detached
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
								{ id: "strikethrough", icon: "strikethrough", iconOnly: true, label: "删除线" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x8 }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>横向</Text>
						<ToggleButtonGroup
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
							]}
						/>
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>纵向</Text>
						<ToggleButtonGroup
							vertical
							items={[
								{ id: "bold", icon: "bold", iconOnly: true, label: "加粗" },
								{ id: "italic", icon: "italic", iconOnly: true, label: "斜体" },
								{ id: "underline", icon: "underline", iconOnly: true, label: "下划线" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

export { ButtonGroup, ButtonGroupDemo, CloseButton, CloseButtonDemo, ToggleButton, ToggleButtonDemo, ToggleButtonGroup, ToggleButtonGroupDemo };
export type { GroupSpec, ToggleSpec };

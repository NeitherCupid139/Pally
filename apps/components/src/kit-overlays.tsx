// 套件 · 浮层族 —— Modal / Drawer / AlertDialog / Dialog / Popover / Tooltip /
// Toast / BottomSheet。
//
// 视觉规格：浮层卡 = 白底（--overlay）+ overlay 影 + 圆角 24 + p 24；背景幕
// = --backdrop（rgba(0,0,0,0.5)）。Modal / Dialog / Toast 用 nsh/base 的
// `Dialog`（⌘K 面板已验证的模态路径）；**AlertDialog 用层 1 的 `Overlay`
// 原语**（根 surface 的 fixed 盒，背景幕满幅 + 内容列居中——nsh/base Dialog
// + alignSelf center 只水平居中、垂直贴顶，2026-10-25 人工报「弹窗跑到上
// 面」后改）；Drawer / BottomSheet 在带背景幕的预览框里**静态呈现各停靠
// 形态**（避免赌 Dialog 的停靠行为）；Popover / Tooltip 为自绘锚定卡，由
// KitPopover（层 1 Overlay）承载——根 surface 顶层不跨块压盖，点外部 / ESC /
// 再按触发器都收起（nsh/base 的 trigger 型浮层实测点不开）。

import { Overlay, Text, View, signal, type JSX, type YNode } from "nsh";
import { windowSize } from "nsh/device";
import { Button, Dialog } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, KitPopover, StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";

/** 浮层卡通用框。 */
function OverlayCard(props: {
	children: JSX.Element | JSX.Element[];
	width?: number;
	padding?: number;
}) {
	return (
		<View
			style={{
				gap: space.x2,
				width: props.width,
				padding: props.padding ?? space.x6,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
			}}
		>
			{props.children}
		</View>
	);
}

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------

function ModalDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<StyledButton label="Open Modal" onPress={() => open.set(true)} />
			</DemoBlock>
			<Dialog
				open={open()}
				animation="fade"
				onOpenChange={(next) => {
					if (!next) open.set(false);
				}}
				backdropStyle={{ backgroundColor: T.backdrop }}
				style={{ alignSelf: "center" }}
			>
				<OverlayCard width={360}>
					<Text style={{ fontSize: text.lg.size, fontWeight: "500", color: T.foreground }}>
						Create project
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						Deploy your new project in one-click.
					</Text>
					<View style={{ flexDirection: "row", gap: space.x2, justifyContent: "flex-end", marginTop: space.x2 }}>
						<StyledButton label="Cancel" variant={1} onPress={() => open.set(false)} />
						<StyledButton label="Deploy" onPress={() => open.set(false)} />
					</View>
				</OverlayCard>
			</Dialog>
		</View>
	);
}

// ---------------------------------------------------------------------------
// AlertDialog（Overlay 原语承载——旧实现用 nsh/base Dialog + alignSelf
// center，只做了水平居中、垂直贴顶；Overlay 是根 surface 的 fixed 盒，
// 背景幕满幅 + 内容列居中即 1:1 对位）
// ---------------------------------------------------------------------------

type AlertDialogStatus = "default" | "accent" | "success" | "warning" | "danger";
type AlertDialogSize = "xs" | "sm" | "md" | "lg" | "cover";

/** 各状态的图标徽章（对照 alert-dialog.css 的 icon--* 档）。 */
const ALERT_DIALOG_ICON: Record<AlertDialogStatus, { icon: string; bg: string; fg: string }> = {
	default: { icon: "info", bg: T.defaultBg, fg: T.foreground },
	accent: { icon: "info", bg: T.accentSoft, fg: T.accentSoftFg },
	success: { icon: "circle-check", bg: T.successSoft, fg: T.successSoftFg },
	warning: { icon: "triangle-alert", bg: T.warningSoft, fg: T.warningSoftFg },
	danger: { icon: "circle-x", bg: T.dangerSoft, fg: T.dangerSoftFg },
};

/** 尺寸档 → 对话框宽（cover = 满幅减容器 padding）。 */
const ALERT_DIALOG_WIDTH: Record<AlertDialogSize, number | null> = {
	xs: 320,
	sm: 384,
	md: 448,
	lg: 512,
	cover: null,
};

/** AlertDialog（对照 HeroUI v3 alert-dialog.css）：背景幕满幅（opaque/blur =
 *  --backdrop；blur 的模糊 NSH 表达不了，实底近似；transparent 全透明）+
 *  内容列 alignItems center、p 40（桌面档），placement auto/center 垂直居中、
 *  top 顶、bottom 底；对话框白底圆角 24 p 24 + overlay 影，宽 xs 320 / sm
 *  384 / md 448 / lg 512 / cover 满幅；header = 40 图标徽章（圆角 20 软底
 *  soft 前景、默认图标按状态）+ 16 medium 标题（gap 12）；body 14/20 muted
 *  （header→body 8）；footer 行尾 gap 8（header/body→footer 20）；右上角
 *  CloseButton 绝对定位 (16,16)。需显式动作关闭（HeroUI isDismissable 默认
 *  false：点背景幕 / ESC 不关）。 */
function AlertDialog(props: {
	open: () => boolean;
	onOpenChange: (open: boolean) => void;
	heading: string;
	body: string;
	cancel?: string;
	confirm?: string;
	/** 确认钮档位（StyledButton variant 下标；默认 primary）。 */
	confirmVariant?: number;
	status?: AlertDialogStatus;
	placement?: "auto" | "center" | "top" | "bottom";
	size?: AlertDialogSize;
	backdrop?: "opaque" | "blur" | "transparent";
	/** 自定义指示图标（lucide 名）；默认按状态映射。 */
	icon?: string;
	onConfirm?: () => void;
}) {
	const status = props.status ?? "danger";
	const size = props.size ?? "md";
	const placement = props.placement ?? "auto";
	const palette = ALERT_DIALOG_ICON[status];
	const width = ALERT_DIALOG_WIDTH[size];
	const dimmed = props.backdrop !== "transparent";
	return (
		<If when={props.open()}>
			<Overlay>
				<View
					style={{
						width: windowSize().width,
						height: windowSize().height,
						flexDirection: "column",
						alignItems: "center",
						justifyContent:
							placement === "top" ? "flex-start" : placement === "bottom" ? "flex-end" : "center",
						padding: space.x10,
						backgroundColor: dimmed ? T.backdrop : "transparent",
					}}
				>
					<View
						style={{
							width: size === "cover" ? "100%" : (width ?? undefined),
							height: size === "cover" ? "100%" : undefined,
							padding: space.x6,
							borderRadius: 24,
							backgroundColor: T.surface,
							boxShadow: TShadow.overlay,
						}}
					>
						<View style={{ position: "absolute", right: 16, top: 16 }}>
							<CloseButton onPress={() => props.onOpenChange(false)} />
						</View>
						<View style={{ gap: space.x3, alignItems: "flex-start" }}>
							<View
								style={{
									width: 40,
									height: 40,
									borderRadius: 20,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: palette.bg,
								}}
							>
								<Icon name={props.icon ?? palette.icon} size={20} color={palette.fg} />
							</View>
							<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
								{props.heading}
							</Text>
						</View>
						<Text style={{ marginTop: space.x2, fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
							{props.body}
						</Text>
						<View
							style={{
								marginTop: space.x5,
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "flex-end",
								gap: space.x2,
							}}
						>
							<If when={props.cancel !== undefined}>
								<StyledButton
									variant={2}
									label={props.cancel ?? ""}
									onPress={() => props.onOpenChange(false)}
								/>
							</If>
							<If when={props.confirm !== undefined}>
								<StyledButton
									variant={props.confirmVariant ?? 0}
									label={props.confirm ?? ""}
									onPress={() => {
										props.onConfirm?.();
										props.onOpenChange(false);
									}}
								/>
							</If>
						</View>
					</View>
				</View>
			</Overlay>
		</If>
	);
}

/** 状态软底触发钮（Statuses 档：bg-accent-soft 一族，css 无对应 Button 档）。 */
function SoftTrigger(props: {
	label: string;
	bg: string;
	hover: string;
	fg: string;
	onPress: () => void;
}) {
	return (
		<Button
			onPress={props.onPress}
			accessibilityLabel={props.label}
			style={{
				height: 36,
				paddingHorizontal: space.x4,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 999,
				backgroundColor: props.bg,
			}}
			hoverStyle={{ backgroundColor: props.hover }}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: props.fg }}>{props.label}</Text>
		</Button>
	);
}

function AlertDialogDemo() {
	const mk = () => {
		const open = signal(false);
		return {
			open: () => open(),
			setOpen: (value: boolean) => open.set(value),
		};
	};
	const basic = mk();
	const auto = mk();
	const accent = mk();
	const success = mk();
	const warning = mk();
	const danger = mk();
	const top = mk();
	const center = mk();
	const bottom = mk();
	const sizeXs = mk();
	const sizeSm = mk();
	const sizeMd = mk();
	const sizeLg = mk();
	const sizeCover = mk();
	const customIcon = mk();
	const opaque = mk();
	const blur = mk();
	const transparent = mk();
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Usage">
				<StyledButton label="Delete Project" variant={5} onPress={() => basic.setOpen(true)} />
			</DemoBlock>
			<DemoBlock title="Statuses">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<SoftTrigger
						label="Sign Out"
						bg={T.accentSoft}
						hover={T.accentSoftHover}
						fg={T.accentSoftFg}
						onPress={() => accent.setOpen(true)}
					/>
					<SoftTrigger
						label="Complete Task"
						bg={T.successSoft}
						hover={T.successSoftHover}
						fg={T.successSoftFg}
						onPress={() => success.setOpen(true)}
					/>
					<SoftTrigger
						label="Discard Changes"
						bg={T.warningSoft}
						hover={T.warningSoftHover}
						fg={T.warningSoftFg}
						onPress={() => warning.setOpen(true)}
					/>
					<SoftTrigger
						label="Delete Account"
						bg={T.dangerSoft}
						hover={T.dangerSoftHover}
						fg={T.dangerSoftFg}
						onPress={() => danger.setOpen(true)}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Placements">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="Auto" variant={1} onPress={() => auto.setOpen(true)} />
					<StyledButton label="Top" variant={1} onPress={() => top.setOpen(true)} />
					<StyledButton label="Center" variant={1} onPress={() => center.setOpen(true)} />
					<StyledButton label="Bottom" variant={1} onPress={() => bottom.setOpen(true)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="Xs" variant={1} onPress={() => sizeXs.setOpen(true)} />
					<StyledButton label="Sm" variant={1} onPress={() => sizeSm.setOpen(true)} />
					<StyledButton label="Md" variant={1} onPress={() => sizeMd.setOpen(true)} />
					<StyledButton label="Lg" variant={1} onPress={() => sizeLg.setOpen(true)} />
					<StyledButton label="Cover" variant={1} onPress={() => sizeCover.setOpen(true)} />
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Icon">
				<StyledButton label="Reset Password" variant={1} onPress={() => customIcon.setOpen(true)} />
			</DemoBlock>
			<DemoBlock title="Backdrop Variants">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="Opaque" variant={1} onPress={() => opaque.setOpen(true)} />
					<StyledButton label="Blur" variant={1} onPress={() => blur.setOpen(true)} />
					<StyledButton label="Transparent" variant={1} onPress={() => transparent.setOpen(true)} />
				</View>
			</DemoBlock>

			<AlertDialog
				open={basic.open}
				onOpenChange={basic.setOpen}
				status="danger"
				heading="Delete project permanently?"
				body="This will permanently delete My Awesome Project and all of its data. This action cannot be undone."
				cancel="Cancel"
				confirm="Delete Project"
				confirmVariant={5}
			/>
			<AlertDialog
				open={accent.open}
				onOpenChange={accent.setOpen}
				status="accent"
				heading="Sign out of your account?"
				body="You'll need to sign in again to access your account. Any unsaved changes will be lost."
				cancel="Stay Signed In"
				confirm="Sign Out"
			/>
			<AlertDialog
				open={success.open}
				onOpenChange={success.setOpen}
				status="success"
				heading="Complete this task?"
				body="This will mark the task as complete and notify all team members. The task will be moved to your completed list."
				cancel="Not Yet"
				confirm="Mark Complete"
			/>
			<AlertDialog
				open={warning.open}
				onOpenChange={warning.setOpen}
				status="warning"
				heading="Discard unsaved changes?"
				body="You have unsaved changes that will be permanently lost. Are you sure you want to discard them?"
				cancel="Keep Editing"
				confirm="Discard"
			/>
			<AlertDialog
				open={danger.open}
				onOpenChange={danger.setOpen}
				status="danger"
				heading="Delete your account?"
				body="This will permanently delete your account and remove all your data from our servers. This action is irreversible."
				cancel="Cancel"
				confirm="Delete Account"
				confirmVariant={5}
			/>
			<AlertDialog
				open={auto.open}
				onOpenChange={auto.setOpen}
				status="accent"
				placement="auto"
				heading="Auto Placement"
				body="Automatically positions at the bottom on mobile and center on desktop for optimal user experience."
				cancel="Cancel"
				confirm="Confirm"
			/>
			<AlertDialog
				open={top.open}
				onOpenChange={top.setOpen}
				status="accent"
				placement="top"
				heading="Top Position"
				body="This dialog is positioned at the top of the viewport. Critical confirmations are typically centered for maximum attention."
				cancel="Cancel"
				confirm="Confirm"
			/>
			<AlertDialog
				open={center.open}
				onOpenChange={center.setOpen}
				status="accent"
				placement="center"
				heading="Center Position"
				body="This dialog is positioned at the center of the viewport. Critical confirmations are typically centered for maximum attention."
				cancel="Cancel"
				confirm="Confirm"
			/>
			<AlertDialog
				open={bottom.open}
				onOpenChange={bottom.setOpen}
				status="accent"
				placement="bottom"
				heading="Bottom Position"
				body="This dialog is positioned at the bottom of the viewport. Critical confirmations are typically centered for maximum attention."
				cancel="Cancel"
				confirm="Confirm"
			/>
			{(
				[
					["xs", sizeXs],
					["sm", sizeSm],
					["md", sizeMd],
					["lg", sizeLg],
					["cover", sizeCover],
				] as Array<[AlertDialogSize, { open: () => boolean; setOpen: (value: boolean) => void }]>
			).map(([size, dialog]) => (
				<AlertDialog
					open={dialog.open}
					onOpenChange={dialog.setOpen}
					size={size}
					status="default"
					icon="rocket"
					heading={`Size: ${size.charAt(0).toUpperCase()}${size.slice(1)}`}
					body={
						size === "cover"
							? "This alert dialog uses the cover size variant. It spans the full screen with margins: 16px on mobile and 40px on desktop. Maintains rounded corners and standard padding. Perfect for critical confirmations that need maximum width while preserving alert dialog aesthetics."
							: `This alert dialog uses the ${size} size variant. On mobile devices, all sizes adapt to near full-width for optimal viewing. On desktop, each size provides a different maximum width to suit various content needs.`
					}
					cancel="Cancel"
					confirm="Confirm"
				/>
			))}
			<AlertDialog
				open={customIcon.open}
				onOpenChange={customIcon.setOpen}
				status="warning"
				icon="lock-open"
				heading="Reset your password?"
				body="We'll send a password reset link to your email address. You'll need to create a new password to regain access to your account."
				cancel="Cancel"
				confirm="Send Reset Link"
			/>
			<AlertDialog
				open={opaque.open}
				onOpenChange={opaque.setOpen}
				status="accent"
				backdrop="opaque"
				heading="Backdrop: Opaque"
				body="An opaque dark backdrop that completely obscures the background, providing maximum focus on the dialog."
				cancel="Cancel"
				confirm="Confirm"
			/>
			<AlertDialog
				open={blur.open}
				onOpenChange={blur.setOpen}
				status="accent"
				backdrop="blur"
				heading="Backdrop: Blur"
				body="A blurred backdrop that softly obscures the background while maintaining visual context.（模糊 NSH 表达不了，以实底近似）"
				cancel="Cancel"
				confirm="Confirm"
			/>
			<AlertDialog
				open={transparent.open}
				onOpenChange={transparent.setOpen}
				status="accent"
				backdrop="transparent"
				heading="Backdrop: Transparent"
				body="A transparent backdrop that keeps the background fully visible, useful for less critical confirmations."
				cancel="Cancel"
				confirm="Confirm"
			/>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Dialog（移动端）
// ---------------------------------------------------------------------------

function DialogDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<StyledButton label="Open Dialog" onPress={() => open.set(true)} />
			</DemoBlock>
			<Dialog
				open={open()}
				animation="fade"
				onOpenChange={(next) => {
					if (!next) open.set(false);
				}}
				backdropStyle={{ backgroundColor: T.backdrop }}
				style={{ alignSelf: "center" }}
			>
				<OverlayCard width={320}>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
						Dialog title
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						Dialog description goes here. You can add any content.
					</Text>
					<StyledButton label="Got it" stretch onPress={() => open.set(false)} />
				</OverlayCard>
			</Dialog>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Drawer / BottomSheet（静态预览框）
// ---------------------------------------------------------------------------

function DrawerPreview(props: { side: "left" | "right" | "top" | "bottom"; label: string }) {
	const panel = (
		<View
			style={{
				width: props.side === "left" || props.side === "right" ? 320 : "100%",
				height: props.side === "left" || props.side === "right" ? "100%" : 200,
				padding: space.x6,
				gap: space.x2,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
			}}
		>
			<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
				Drawer title
			</Text>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>
				Drawer content goes here ({props.side} side).
			</Text>
		</View>
	);
	return (
		<View style={{ gap: space.x1_5, alignItems: "center" }}>
			<View
				style={{
					width: 448,
					height: 240,
					borderRadius: 20,
					overflow: "hidden",
					backgroundColor: T.backdrop,
					justifyContent:
						props.side === "top" ? "flex-start" : props.side === "bottom" ? "flex-end" : undefined,
					alignItems: props.side === "left" ? "flex-start" : props.side === "right" ? "flex-end" : undefined,
					flexDirection: props.side === "left" || props.side === "right" ? "row" : "column",
				}}
			>
				{panel}
			</View>
			<Text style={{ fontSize: text.xs.size, color: T.muted }}>{props.label}</Text>
		</View>
	);
}

function DrawerDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic (right)">
				<DrawerPreview side="right" label="placement: right" />
			</DemoBlock>
			<DemoBlock title="Placements">
				<View style={{ gap: space.x4 }}>
					<DrawerPreview side="left" label="placement: left" />
					<DrawerPreview side="top" label="placement: top" />
					<DrawerPreview side="bottom" label="placement: bottom" />
				</View>
			</DemoBlock>
		</View>
	);
}

function BottomSheetDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1_5, alignItems: "center" }}>
					<View
						style={{
							width: 360,
							height: 300,
							borderRadius: 20,
							overflow: "hidden",
							backgroundColor: T.backdrop,
							justifyContent: "flex-end",
						}}
					>
						<View
							style={{
								backgroundColor: T.surface,
								borderTopLeftRadius: 24,
								borderTopRightRadius: 24,
								padding: space.x6,
								gap: space.x3,
								boxShadow: TShadow.overlay,
							}}
						>
							<View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: T.defaultBg }} />
							<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
								Edit profile
							</Text>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								Make changes to your profile here.
							</Text>
							<StyledButton label="Save changes" stretch />
						</View>
					</View>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>bottom sheet（静态形态）</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Popover / Tooltip
// ---------------------------------------------------------------------------

function PopoverDemo() {
	const open = signal(false);
	const anchorNode = signal<YNode | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="Open popover" onPress={() => open.update((v) => !v)} />
				</View>
				<KitPopover
					open={open}
					anchor={anchorNode}
					width={260}
					onClose={() => open.set(false)}
					style={{
						padding: space.x4,
						borderRadius: 20,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
					}}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						Popover title
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						This is a popover. You can put any content here.
					</Text>
				</KitPopover>
			</DemoBlock>
		</View>
	);
}

function TooltipDemo() {
	const shown = signal(false);
	const anchorNode = signal<YNode | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				{/* 交互态：触发器上方居中（Overlay placement top + align center），
				    点外部 / ESC / 再按触发器都收起。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="Hover me" variant={4} onPress={() => shown.update((v) => !v)} />
				</View>
				<KitPopover
					open={shown}
					anchor={anchorNode}
					placement="top"
					align="center"
					offset={8}
					onClose={() => shown.set(false)}
					style={{
						paddingHorizontal: space.x2_5,
						paddingVertical: space.x1_5,
						borderRadius: 8,
						backgroundColor: T.foreground,
					}}
				>
					<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.surface }}>
						Add to library
					</Text>
				</KitPopover>
			</DemoBlock>
			<DemoBlock title="Placements (static)">
				<View style={{ gap: space.x4 }}>
					{[
						{ placement: "top", style: { marginBottom: -6 } },
						{ placement: "bottom", style: { marginTop: -6 } },
					].map((entry) => (
						<View style={{ alignItems: "center", gap: 2 }}>
							<If when={entry.placement === "bottom"} else={<View style={entry.style}>
								<View
									style={{
										paddingHorizontal: space.x2_5,
										paddingVertical: space.x1_5,
										borderRadius: 8,
										backgroundColor: T.foreground,
									}}
								>
									<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.surface }}>
										Tooltip on {entry.placement}
									</Text>
								</View>
							</View>}>
								<View />
							</If>
							<StyledButton label="Trigger" variant={1} onPress={() => {}} />
							<If when={entry.placement === "bottom"}>
								<View style={entry.style}>
									<View
										style={{
											paddingHorizontal: space.x2_5,
											paddingVertical: space.x1_5,
											borderRadius: 8,
											backgroundColor: T.foreground,
										}}
									>
										<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.surface }}>
											Tooltip on {entry.placement}
										</Text>
									</View>
								</View>
							</If>
						</View>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

function ToastDemo() {
	const visible = signal(false);
	const count = signal(0);
	const show = () => {
		count.update((n) => n + 1);
		visible.set(true);
		setTimeout(() => visible.set(false), 3000);
	};
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic" raised>
				<View style={{ position: "relative", alignSelf: "flex-start", zIndex: 10 }}>
					<StyledButton label="Show toast" onPress={show} />
					<If when={visible()}>
						<View
							style={{
								position: "absolute",
								top: 48,
								left: 0,
								flexDirection: "row",
								alignItems: "center",
								gap: space.x3,
								paddingHorizontal: space.x4,
								paddingVertical: space.x3,
								borderRadius: 20,
								backgroundColor: T.surface,
								boxShadow: TShadow.overlay,
								zIndex: 10,
							}}
						>
							<Icon name="check" size={16} color={T.successSoftFg} />
							<Text style={{ fontSize: text.sm.size, color: T.foreground }}>
								{`Event has been created (${count()} times)`}
							</Text>
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="With Action">
				<StyledButton label="Show toast with action" onPress={show} />
			</DemoBlock>
		</View>
	);
}

export {
	AlertDialogDemo,
	BottomSheetDemo,
	DialogDemo,
	DrawerDemo,
	ModalDemo,
	PopoverDemo,
	ToastDemo,
	TooltipDemo,
};

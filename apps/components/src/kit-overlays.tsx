// 套件 · 浮层族 —— Modal / Drawer / AlertDialog / Dialog / Popover / Tooltip /
// Toast / BottomSheet。
//
// 视觉规格：浮层卡 = 白底（--overlay）+ overlay 影 + 圆角 24 + p 24；背景幕
// = --backdrop（rgba(0,0,0,0.5)）。**Modal / AlertDialog / Toast 用层 1 的
// `Overlay` 原语**（根 surface 的 fixed 盒——Modal/AlertDialog 背景幕满幅 +
// 内容列居中，nsh/base Dialog + alignSelf center 只水平居中、垂直贴顶，
// 2026-10-25 人工报「弹窗跑到上面」后 AlertDialog 先改，2026-10-26 Modal 同
// 报同修；Toast 是 fixed 停靠区域 + box-none 容器透触摸，2026-10-26 人工报
// 「被遮挡 + 位置不对」后从 absolute+zIndex 迁来）；Dialog 用 nsh/base 的
// `Dialog`（移动端原生模态路径）；Drawer 在带背景幕的预览框里**静态呈现各
// 停靠形态**；BottomSheet 也是 Overlay（真交互：PanResponder 拖拽调高 +
// 弹簧吸附 + CloseButton，2026-10-26 人工报「不能拖动、不能调高、没有关闭
// 钮」后从静态预览迁来）；Popover 为自绘锚定卡，由 KitPopover（层 1 Overlay）
// 承载——根 surface 顶层不跨块压盖，点外部 / ESC / 再按触发器都收起（nsh/base
// 的 trigger 型浮层实测点不开）；**Tooltip 走 KitTooltip = nsh/base `Tooltip`
// 经触发器的 `tooltip` 属性挂载**——悬浮即现、离开即收、永不抢指针（2026-10-26
// 人工报「onPress 切换不是悬浮触发」后改；此前是 KitPopover 点按开合 + 静态贴图）。

import { Overlay, Text, View, signal, type JSX, type YNode } from "nsh";
import { createAnimatedValue } from "nsh/animated";
import { PanResponder } from "nsh/gesture";
import { windowSize } from "nsh/device";
import { Button, Dialog } from "nsh/base";
import { shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, KitPopover, KitTooltip, StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";
import { Avatar, Chip } from "./kit-display";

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
// Modal（Overlay 原语承载——旧实现用 nsh/base Dialog + alignSelf center，
// 只水平居中、垂直贴顶；配方同 AlertDialog：背景幕满幅列居中。HeroUI Modal
// 默认点背景幕 / ESC 可关：ESC 走 Overlay 的 onCancel；背景幕按压关闭暂不
// 做——背景幕 View 挂 onPress 后卡内空白区的按压是否会连带触发未验证，
// 宁缺勿误关，有 Cancel 钮 + ESC 兜底）
// ---------------------------------------------------------------------------

function ModalDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<StyledButton label="Open Modal" onPress={() => open.set(true)} />
			</DemoBlock>
			<If when={open()}>
				<Overlay onCancel={() => open.set(false)}>
					<View
						style={{
							width: windowSize().width,
							height: windowSize().height,
							flexDirection: "column",
							alignItems: "center",
							justifyContent: "center",
							padding: space.x10,
							backgroundColor: T.backdrop,
						}}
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
					</View>
				</Overlay>
			</If>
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

// ---------------------------------------------------------------------------
// BottomSheet（Overlay 原语承载——旧实现是静态把手卡预览（2026-10-26 人工
// 报「不能拖动、不能调高、没有关闭钮」）。对照 HeroUI Native bottom-sheet：
// Trigger + Portal(背景幕 + 手势内容卡)，手势拖拽 / snap points / 关闭钮 /
// 背景幕点击关 / 下滑超阈关闭都是标配）
// ---------------------------------------------------------------------------

/** 真交互的底部面板：无锚 Overlay + 满幅 box-none 容器，兄弟两层——背景幕
 *  View（onPress 关，姊妹不嵌套所以点卡片体不会误触它）+ 停靠卡片（absolute
 *  底部、高 = 最高档，`translateY` 动画值驱动「上下调高」）。把手/标题区挂
 *  PanResponder（onMoveShouldSet 才接管——按钮的点按不受影响；用
 *  gestureState.dy 位移增量，不碰 locationX 的 target 陷阱）：松手弹到最近
 *  档（AnimatedValue.spring 原生弹簧）、越过最低档 +60 关闭。把手卡圆角
 *  24、把手 36×4、标题 16 medium、描述 14 muted、右上角 CloseButton。
 *  ESC / Android 返回走 Overlay onCancel。 */
function BottomSheet(props: {
	open: () => boolean;
	onOpenChange: (open: boolean) => void;
	/** 停靠档：自底边起的可见高（px），升序；首档=打开落点，末档=最高。 */
	snapPoints: number[];
	title: string;
	description?: string;
	children?: JSX.Element | JSX.Element[];
}) {
	const heights = props.snapPoints;
	const maxH = Math.max(...heights);
	const offsets = heights.map((h) => maxH - h);
	const dismissFloor = offsets[offsets.length - 1] + 60;
	const y = createAnimatedValue(maxH);
	// JS 侧镜像当前 translateY（move 里自己 set，松手读 stop() 对齐弹簧中途）。
	let grabOffset = maxH;
	y.spring(offsets[0], { damping: 30, stiffness: 320 }).then(() => {
		grabOffset = offsets[0];
	});
	const pan = PanResponder.create({
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: () => {
			y.stop().then((v) => {
				grabOffset = v;
			});
		},
		onPanResponderMove: (_e, gs) => {
			y.set(Math.min(dismissFloor + 60, Math.max(0, grabOffset + gs.dy)));
		},
		onPanResponderRelease: (_e, gs) => {
			y.stop().then((v) => {
				if (v > dismissFloor || (gs.vy > 0.5 && v > offsets[offsets.length - 1] - 20)) {
					props.onOpenChange(false);
					return;
				}
				const snapped = [...offsets].sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
				grabOffset = snapped;
				y.spring(snapped, { damping: 30, stiffness: 320 });
			});
		},
		onPanResponderTerminate: () => {
			y.stop().then((v) => {
				grabOffset = v;
			});
		},
	});
	return (
		<If when={props.open()}>
			<Overlay onCancel={() => props.onOpenChange(false)}>
				<View
					pointerEvents="box-none"
					style={{ position: "relative", width: windowSize().width, height: windowSize().height }}
				>
					<View
						onPress={() => props.onOpenChange(false)}
						style={{
							position: "absolute",
							left: 0,
							right: 0,
							top: 0,
							bottom: 0,
							backgroundColor: T.backdrop,
						}}
					/>
					<View
						style={{
							position: "absolute",
							left: 0,
							right: 0,
							bottom: 0,
							height: maxH,
							borderTopLeftRadius: 24,
							borderTopRightRadius: 24,
							backgroundColor: T.surface,
							boxShadow: TShadow.overlay,
							transform: [{ translateY: y }],
						}}
					>
						<View style={{ position: "absolute", right: 16, top: 16 }}>
							<CloseButton onPress={() => props.onOpenChange(false)} />
						</View>
						<View
							{...pan.panHandlers}
							style={{ alignItems: "center", paddingHorizontal: 24, paddingTop: 12 }}
						>
							<View
								style={{
									width: 36,
									height: 4,
									borderRadius: 2,
									backgroundColor: T.defaultBg,
									marginBottom: 16,
								}}
							/>
							<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
								{props.title}
							</Text>
							<If when={props.description !== undefined}>
								<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
									{props.description ?? ""}
								</Text>
							</If>
						</View>
						<View style={{ padding: 24, paddingTop: 16 }}>{props.children}</View>
					</View>
				</View>
			</Overlay>
		</If>
	);
}

function BottomSheetDemo() {
	const basicOpen = signal(false);
	const snapOpen = signal(false);
	const windowHeight = windowSize().height;
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<StyledButton
					label="Open Bottom Sheet"
					variant={1}
					onPress={() => basicOpen.set(true)}
				/>
			</DemoBlock>
			<DemoBlock title="Scrollable with Snap Points">
				<StyledButton label="Open Bottom Sheet" variant={1} onPress={() => snapOpen.set(true)} />
			</DemoBlock>

			<BottomSheet
				open={basicOpen}
				onOpenChange={(next) => basicOpen.set(next)}
				snapPoints={[440]}
				title="Keep yourself safe"
				description="Update your software to the latest version for better security and performance."
			>
				<View style={{ gap: 12 }}>
					<View style={{ alignItems: "center", marginBottom: 8 }}>
						<View
							style={{
								width: 80,
								height: 80,
								borderRadius: 40,
								alignItems: "center",
								justifyContent: "center",
								backgroundColor: T.successSoft,
							}}
						>
							<Icon name="circle-check" size={40} color={T.success} />
						</View>
					</View>
					<StyledButton label="Update Now" stretch onPress={() => basicOpen.set(false)} />
					<StyledButton label="Later" variant={2} stretch onPress={() => basicOpen.set(false)} />
				</View>
			</BottomSheet>
			<BottomSheet
				open={snapOpen}
				onOpenChange={(next) => snapOpen.set(next)}
				snapPoints={[Math.round(windowHeight * 0.4), Math.round(windowHeight * 0.8)]}
				title="All sections"
				description="Drag the handle or the title area to resize. Drag fully down to dismiss."
			>
				<View style={{ gap: 4 }}>
					{["Notifications", "Appearance", "Privacy", "Storage", "Sync", "Shortcuts", "Advanced", "About"].map(
						(label) => (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									justifyContent: "space-between",
									height: 44,
									borderRadius: 12,
									paddingHorizontal: 12,
									backgroundColor: T.defaultBg,
								}}
							>
								<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{label}</Text>
								<Icon name="chevron-right" size={16} color={T.muted} />
							</View>
						),
					)}
				</View>
			</BottomSheet>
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

/** Tooltip（对照 HeroUI v3 tooltip.mdx 的 Examples）：Basic / Placement / With
 *  Arrow / Custom Triggers + Customization 的 Custom Styles；Render Function 是
 *  DOM render 按既定口径跳过。全部**悬浮触发**——KitTooltip 把 nsh/base
 *  `Tooltip` 挂在触发器包壳的 `tooltip` 属性上，桌面端指针停上即现、离开或按下
 *  即收，demo 一律 `delay={0}`（文档示例同）。气泡 = 白底 overlay 影圆角 12 p 8
 *  12px 字（不是深底浅字——那是 v2 / shadcn 的样子，v3 的 `.tooltip` 是
 *  `bg-overlay`）。 */
function TooltipDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<KitTooltip content="This is a tooltip">
						<StyledButton label="Hover me" variant={1} />
					</KitTooltip>
					<KitTooltip content="More information">
						<StyledButton label="More information" icon="info" iconOnly variant={2} />
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="Placement">
				{/* 文档是 grid-cols-3 gap-4：上中 Top、中行 Left / 「Hover buttons」/
				    Right、下中 Bottom，按钮 w-full tertiary、全部带箭头。格子用
				    flex: 1 等分，空格子占位。 */}
				<View style={{ gap: space.x4 }}>
					<View style={{ flexDirection: "row", gap: space.x4 }}>
						<View style={{ flex: 1 }} />
						<KitTooltip content="Top placement" placement="top" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="Top" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1 }} />
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
						<KitTooltip content="Left placement" placement="left" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="Left" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>Hover buttons</Text>
						</View>
						<KitTooltip content="Right placement" placement="right" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="Right" variant={2} stretch />
						</KitTooltip>
					</View>
					<View style={{ flexDirection: "row", gap: space.x4 }}>
						<View style={{ flex: 1 }} />
						<KitTooltip content="Bottom placement" placement="bottom" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="Bottom" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1 }} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="With Arrow">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<KitTooltip content="Tooltip with arrow indicator" arrow>
						<StyledButton label="With Arrow" variant={1} />
					</KitTooltip>
					<KitTooltip content="Custom offset from trigger" arrow offset={12}>
						<StyledButton label="Custom Offset" />
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Triggers">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{/* Avatar：姓名 semibold + 邮箱 xs muted（flex-col gap-0 py-1）。 */}
					<KitTooltip
						arrow
						content={
							<View style={{ paddingVertical: space.x1 }}>
								<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, fontWeight: "600", color: T.foreground }}>
									Jane Doe
								</Text>
								<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: T.muted }}>
									jane@example.com
								</Text>
							</View>
						}
					>
						<Avatar size="sm" src="https://img.heroui.chat/image/avatar?w=400&h=400&u=4" alt="Jane Doe">
							JD
						</Avatar>
					</KitTooltip>
					{/* Chip：在线状态——8px success 圆点带 ping 呼吸（animate-ping）+ 文案，gap-1.5。 */}
					<KitTooltip
						content={
							<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
								<View style={{ width: 8, height: 8, alignItems: "center", justifyContent: "center" }}>
									<View
										style={{
											position: "absolute",
											width: 8,
											height: 8,
											borderRadius: 4,
											backgroundColor: T.success,
											opacity: 0.75,
											animationName: "ping",
											animationDuration: "1s",
											animationTimingFunction: "cubic-bezier(0, 0, 0.2, 1)",
											animationIterationCount: "infinite",
										}}
									/>
									<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.success }} />
								</View>
								<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: T.foreground }}>
									Jane is currently online
								</Text>
							</View>
						}
					>
						<Chip color="success" icon="circle-check">
							Active
						</Chip>
					</KitTooltip>
					{/* 问号图标：accent-soft 圆底 p-2 + 16px accent-soft-foreground 图标；气泡
					    max-w-xs px-1 py-1.5，标题 semibold mb-1 + 14/20 muted 说明。 */}
					<KitTooltip
						arrow
						content={
							<View style={{ maxWidth: 320, paddingHorizontal: space.x1, paddingVertical: space.x1_5 }}>
								<Text
									style={{
										fontSize: text.xs.size,
										lineHeight: text.xs.line,
										fontWeight: "600",
										color: T.foreground,
										marginBottom: space.x1,
									}}
								>
									Help Information
								</Text>
								<Text style={{ fontSize: text.sm.size, lineHeight: text.sm.line, color: T.muted }}>
									This is a helpful tooltip with more detailed information about this feature.
								</Text>
							</View>
						}
					>
						<View style={{ borderRadius: 999, padding: space.x2, backgroundColor: T.accentSoft }}>
							<Icon name="circle-help" size={16} color={T.accentSoftFg} />
						</View>
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Styles">
				{/* className：rounded-lg border border-border/80 bg-surface px-2.5 py-1
				    text-xs text-foreground shadow-sm。 */}
				<KitTooltip
					content="Copied to clipboard"
					style={{
						borderRadius: 8,
						borderWidth: 1,
						borderColor: "rgba(222,222,224,0.8)",
						backgroundColor: T.surface,
						paddingHorizontal: space.x2_5,
						paddingVertical: space.x1,
						boxShadow: shadow.sm,
					}}
				>
					<StyledButton label="Share link" variant={1} />
				</KitTooltip>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Toast（Overlay 原语承载——旧实现「absolute + zIndex + raised」就近浮签，
// 2026-10-26 人工报「被遮挡 + 位置不对」：zIndex 只在兄弟节点间比较会被
// 后续示例块盖住；且 HeroUI 的 toast 不在按钮旁边，是 fixed 停靠区域、
// 默认底部居中。Overlay 渲染在根 surface 顶层，遮挡类问题整体消失）
// ---------------------------------------------------------------------------

type ToastVariant = "default" | "accent" | "success" | "warning" | "danger";
type ToastPlacement =
	| "top start"
	| "top"
	| "top end"
	| "bottom start"
	| "bottom"
	| "bottom end";

/** 各 variant 的指示图标与配色（toast.css：标题/指示默认 overlay-foreground，
 *  success/warning/danger 连指示一起换 soft-foreground，accent 只换标题色）。 */
const TOAST_STYLE: Record<ToastVariant, { icon: string; title: string; indicator: string }> = {
	default: { icon: "info", title: T.foreground, indicator: T.foreground },
	accent: { icon: "info", title: T.accentSoftFg, indicator: T.foreground },
	success: { icon: "circle-check", title: T.successSoftFg, indicator: T.successSoftFg },
	warning: { icon: "triangle-alert", title: T.warningSoftFg, indicator: T.warningSoftFg },
	danger: { icon: "circle-x", title: T.dangerSoftFg, indicator: T.dangerSoftFg },
};

type ToastItem = {
	id: number;
	title: string;
	description?: string;
	variant?: ToastVariant;
	/** 自定义指示图标（lucide 名）；缺省按 variant 映射。 */
	indicator?: string;
	/** 动作钮（tertiary 档）。HeroUI 语义：按动作不自动关，要关就在 onPress
	 *  里拿 id 自行调 close。 */
	action?: { label: string; onPress?: (id: number) => void };
};

/** 演示用 toast 队列：入队即计时（HeroUI 默认 timeout 4000ms），最多同显
 *  3 条（maxVisibleToasts 默认 3，超出丢最旧）。 */
function mkToastQueue() {
	let nextId = 0;
	const items = signal<ToastItem[]>([]);
	return {
		items: () => items(),
		push: (item: Omit<ToastItem, "id">) => {
			const id = ++nextId;
			items.update((list) => [...list.slice(-2), { ...item, id }]);
			setTimeout(() => items.update((list) => list.filter((t) => t.id !== id)), 4000);
		},
		close: (id: number) => items.update((list) => list.filter((t) => t.id !== id)),
	};
}

/** 单条卡片（.toast）：行 [指示图标 p4 + 内容列(grow) + 动作钮（tertiary、
 *  顶对齐）] gap 6、px 16 py 12、圆角 24、bg-surface + overlay 影；标题
 *  14/20 medium（variant 色）、描述 14/20 muted；右上角 CloseButton 出角
 *  (−4,−4)、悬停卡片才显（onHoverIn/Out + 信号 + If）。 */
function ToastCard(props: { item: ToastItem; width: number; onDismiss: (id: number) => void }) {
	const hovered = signal(false);
	const style = TOAST_STYLE[props.item.variant ?? "default"];
	return (
		<View
			onHoverIn={() => hovered.set(true)}
			onHoverOut={() => hovered.set(false)}
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: 6,
				width: props.width,
				paddingHorizontal: 16,
				paddingVertical: 12,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
			}}
		>
			<View style={{ padding: 4 }}>
				<Icon name={props.item.indicator ?? style.icon} size={16} color={style.indicator} />
			</View>
			<View style={{ flexGrow: 1 }}>
				<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: style.title }}>
					{props.item.title}
				</Text>
				<If when={props.item.description !== undefined}>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
						{props.item.description ?? ""}
					</Text>
				</If>
			</View>
			<If when={props.item.action !== undefined}>
				<StyledButton
					variant={2}
					label={props.item.action?.label ?? ""}
					onPress={() => props.item.action?.onPress?.(props.item.id)}
				/>
			</If>
			<If when={hovered()}>
				<View style={{ position: "absolute", right: -4, top: -4 }}>
					<CloseButton onPress={() => props.onDismiss(props.item.id)} />
				</View>
			</If>
		</View>
	);
}

/** 停靠区域（.toast-region）：无锚 Overlay = 根 surface 的 fixed 盒；满幅
 *  容器 `pointerEvents: "box-none"` 自己不吃触摸（无背景幕、页面照常可点），
 *  只有卡片可按。placement 默认 bottom，边距 16（bottom-4）、条间 12、
 *  宽 min(460, 视口−32)（Provider width 默认 460）；新条贴边——bottom 停靠
 *  最新在最下、top 最新在最上。 */
function ToastRegion(props: {
	placement?: ToastPlacement;
	items: () => ToastItem[];
	onDismiss: (id: number) => void;
}) {
	const placement = props.placement ?? "bottom";
	const atTop = placement.startsWith("top");
	const align =
		placement.endsWith("start") ? "flex-start" : placement.endsWith("end") ? "flex-end" : "center";
	return (
		<If when={props.items().length > 0}>
			<Overlay>
				<View
					pointerEvents="box-none"
					style={{
						width: windowSize().width,
						height: windowSize().height,
						flexDirection: "column",
						justifyContent: atTop ? "flex-start" : "flex-end",
						alignItems: align,
						padding: 16,
						gap: 12,
					}}
				>
					<Each of={atTop ? [...props.items()].reverse() : props.items()} key={(item) => item.id}>
						{(item) => (
							<ToastCard
								item={item()}
								width={Math.min(460, windowSize().width - 32)}
								onDismiss={props.onDismiss}
							/>
						)}
					</Each>
				</View>
			</Overlay>
		</If>
	);
}

function ToastDemo() {
	const queue = mkToastQueue();
	// Placements 节照文档：六个停靠位各自一个队列（Provider 每位一个）。
	const placementQueues: Array<[ToastPlacement, ReturnType<typeof mkToastQueue>]> = [
		["top start", mkToastQueue()],
		["top", mkToastQueue()],
		["top end", mkToastQueue()],
		["bottom start", mkToastQueue()],
		["bottom", mkToastQueue()],
		["bottom end", mkToastQueue()],
	];
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Usage">
				<StyledButton
					label="Show toast"
					variant={1}
					onPress={() =>
						queue.push({
							title: "You have been invited to join a team",
							description: "Bob sent you an invitation to join HeroUI team",
							indicator: "users",
							action: { label: "Dismiss", onPress: (id) => queue.close(id) },
						})
					}
				/>
			</DemoBlock>
			<DemoBlock title="Variants">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton
						label="Default toast"
						variant={1}
						onPress={() =>
							queue.push({
								title: "You have been invited to join a team",
								description: "Bob sent you an invitation to join HeroUI team",
								indicator: "users",
								action: { label: "Dismiss", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="Accent toast"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "accent",
								title: "You have 2 credits left",
								description: "Get a paid plan for more credits",
								action: { label: "Upgrade", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="Success toast"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "success",
								title: "You have upgraded your plan",
								description: "You can continue using HeroUI Chat",
								action: { label: "Billing", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="Warning toast"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "warning",
								title: "You have no credits left",
								description: "Upgrade to a paid plan to continue",
								action: { label: "Upgrade", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="Danger toast"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "danger",
								title: "Storage is full",
								description:
									"Remove files to release space. Adding more text to demonstrate longer content display",
								indicator: "hard-drive",
								action: { label: "Remove", onPress: (id) => queue.close(id) },
							})
						}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Placements">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{placementQueues.map(([placement, q]) => (
						<StyledButton
							label={placement}
							variant={1}
							onPress={() => q.push({ title: "Event created", description: "Event has been created" })}
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Simple Toasts">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton
						label="Default"
						variant={1}
						onPress={() => queue.push({ title: "Simple message" })}
					/>
					<StyledButton
						label="Success"
						variant={1}
						onPress={() => queue.push({ variant: "success", title: "Operation completed" })}
					/>
					<StyledButton
						label="Info"
						variant={1}
						onPress={() => queue.push({ variant: "accent", title: "New update available" })}
					/>
					<StyledButton
						label="Warning"
						variant={1}
						onPress={() => queue.push({ variant: "warning", title: "Please check your settings" })}
					/>
					<StyledButton
						label="Error"
						variant={1}
						onPress={() => queue.push({ variant: "danger", title: "Something went wrong" })}
					/>
				</View>
			</DemoBlock>

			<ToastRegion items={queue.items} onDismiss={queue.close} />
			{placementQueues.map(([placement, q]) => (
				<ToastRegion placement={placement} items={q.items} onDismiss={q.close} />
			))}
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

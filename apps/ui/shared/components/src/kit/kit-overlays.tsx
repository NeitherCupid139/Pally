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

import { Overlay, Text, View, effect, signal, type JSX, type ViewRef } from "nsgo";
import { createAnimatedValue } from "nsgo";
import { PanResponder, reduceMotion } from "nsgo";
import { windowSize } from "nsgo";
import { Button, Dialog } from "nsgo/base";
import { shadow, space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, KitPopover, KitTooltip, StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";
import { Avatar, Chip } from "./kit-display";
import {
	backdropEnterMotion,
	backdropExitSpec,
	createExitPresence,
	modalEnterMotion,
	modalEnterSpec,
	overlayExitSpec,
	toastEnterMotion,
	TEase,
	TDuration,
} from "./motion";

/** 浮层卡通用框（06-modal：每次挂载从 scale 0.96 → 1，250ms smooth-out 入场；
 *  `exiting` 时先播 150ms 离场（1 → 0.97 + 透明归 0），播完父级才卸载）。 */
function OverlayCard(props: {
	children: JSX.Element | JSX.Element[];
	width?: number;
	padding?: number;
	/** 满幅：占满背景幕内容区（背景幕边距保留），同 AlertDialog 的 cover 档。 */
	cover?: boolean;
	/** 离场中（presence.exiting）：播 exitMotion，播完由父级卸载。 */
	exiting?: () => boolean;
}) {
	const enter = modalEnterMotion();
	let wasExiting = false;
	effect(() => {
		const exiting = props.exiting?.() ?? false;
		if (exiting) {
			wasExiting = true;
			void enter.play(overlayExitSpec());
		} else if (wasExiting) {
			// 离场途中又被打开：从当前值补播入场，不留在半透明状态。
			wasExiting = false;
			void enter.play(modalEnterSpec());
		}
	});
	const cardWidth = () =>
		props.cover
			? "100%"
			: props.width !== undefined
				? Math.min(props.width, Math.max(280, windowSize().width - 32))
				: undefined;
	return (
		<View
			style={[
				{
					width: cardWidth(),
					maxWidth: "100%",
					maxHeight: "100%",
					minHeight: 0,
					height: props.cover ? "100%" : undefined,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: TShadow.overlay,
				},
				enter.style,
			]}
		>
			<View
				style={{
					flex: props.cover ? 1 : undefined,
					flexShrink: 1,
					minHeight: 0,
					gap: space.x2,
					padding: props.padding ?? space.x6,
					borderRadius: 24,
					overflow: "hidden",
				}}
			>
				{props.children}
			</View>
		</View>
	);
}

/** 模态框背景幕：150ms smooth-out 淡入；`exiting` 时同样 150ms 淡出。 */
function ModalBackdrop(props: {
	justifyContent?: "flex-start" | "flex-end" | "center";
	dimmed?: boolean;
	/** 离场中（presence.exiting）：背景幕随卡片一起淡出。 */
	exiting?: () => boolean;
	children: JSX.Element | JSX.Element[];
}) {
	const fade = backdropEnterMotion();
	let wasExiting = false;
	effect(() => {
		const exiting = props.exiting?.() ?? false;
		if (exiting) {
			wasExiting = true;
			void fade.play(backdropExitSpec());
		} else if (wasExiting) {
			wasExiting = false;
			void fade.play({ keyframes: { opacity: [0, 1] }, duration: TDuration.quick, easing: TEase.smoothOut });
		}
	});
	const compact = () => windowSize().width < 640 || windowSize().height < 640;
	return (
		<View
			style={[
				{
					width: windowSize().width,
					height: windowSize().height,
					flexDirection: "column",
					alignItems: "center",
					justifyContent: props.justifyContent ?? "center",
					padding: compact() ? space.x4 : space.x6,
					backgroundColor: props.dimmed === false ? "transparent" : T.backdrop,
				},
				{ opacity: fade.opacity },
			]}
		>
			{props.children}
		</View>
	);
}

// ---------------------------------------------------------------------------
// Modal（Overlay 原语承载——旧实现用 nsh/base Dialog + alignSelf center，
// 只水平居中、垂直贴顶；配方同 AlertDialog：背景幕满幅列居中。原规格 Modal
// 默认点背景幕 / ESC 可关：ESC 走 Overlay 的 onCancel；背景幕按压关闭暂不
// 做——背景幕 View 挂 onPress 后卡内空白区的按压是否会连带触发未验证，
// 宁缺勿误关，有 Cancel 钮 + ESC 兜底）
// ---------------------------------------------------------------------------

/** 可复用 Modal（自 ModalDemo 提炼，2026-10-27）：背景幕满幅列居中 +
 * OverlayCard，关闭走 ESC / 卡内关闭钮。关闭时**先播 150ms 离场动画、播完才
 * 卸载**子树（表单态不保留）。 */
function Modal(props: {
	open: () => boolean;
	onClose: () => void;
	/** 卡片宽；不传按内容收缩。 */
	width?: number;
	/** 卡片内边距，默认 space.x6；自管布局的满贴卡（表单 / 设置）传 0。 */
	padding?: number;
	/** 满幅卡（忽略 width）。 */
	cover?: boolean;
	children: JSX.Element | JSX.Element[];
}) {
	const presence = createExitPresence(() => props.open());
	return (
		<If when={presence.mounted()}>
			<Overlay onCancel={props.onClose}>
				<ModalBackdrop exiting={presence.exiting}>
					<OverlayCard width={props.width} padding={props.padding} cover={props.cover} exiting={presence.exiting}>
						{props.children}
					</OverlayCard>
				</ModalBackdrop>
			</Overlay>
		</If>
	);
}

function ModalDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<StyledButton label="打开模态框" onPress={() => open.set(true)} />
			</DemoBlock>
			<Modal open={() => open()} onClose={() => open.set(false)} width={360}>
				<Text style={{ fontSize: text.lg.size, fontWeight: "500", color: T.foreground }}>
					创建项目
				</Text>
				<Text style={{ fontSize: text.sm.size, color: T.muted }}>
					一键部署你的新项目。
				</Text>
				<View style={{ flexDirection: "row", gap: space.x2, justifyContent: "flex-end", marginTop: space.x2 }}>
					<StyledButton label="取消" variant={1} onPress={() => open.set(false)} />
					<StyledButton label="部署" onPress={() => open.set(false)} />
				</View>
			</Modal>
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
const ALERT_DIALOG_ICON: Record<AlertDialogStatus, { icon: IconsName; bg: string; fg: string }> = new Proxy(
	{} as Record<AlertDialogStatus, { icon: IconsName; bg: string; fg: string }>,
	{
		get: (_target, key) =>
			({
				default: { icon: "info", bg: T.defaultBg, fg: T.foreground },
				accent: { icon: "info", bg: T.accentSoft, fg: T.accentSoftFg },
				success: { icon: "circle-check", bg: T.successSoft, fg: T.successSoftFg },
				warning: { icon: "triangle-alert", bg: T.warningSoft, fg: T.warningSoftFg },
				danger: { icon: "circle-x", bg: T.dangerSoft, fg: T.dangerSoftFg },
			})[key as AlertDialogStatus],
	},
);

/** 尺寸档 → 对话框宽（cover = 满幅减容器 padding）。 */
const ALERT_DIALOG_WIDTH: Record<AlertDialogSize, number | null> = {
	xs: 320,
	sm: 384,
	md: 448,
	lg: 512,
	cover: null,
};

const ALERT_DIALOG_SIZE_LABEL: Record<AlertDialogSize, string> = {
	xs: "超小",
	sm: "小",
	md: "中",
	lg: "大",
	cover: "满幅",
};

/** AlertDialog：背景幕满幅（opaque/blur =
 * --backdrop；blur 的模糊 NSH 表达不了，实底近似；transparent 全透明）+
 * 内容列 alignItems center、p 40（桌面档），placement auto/center 垂直居中、
 * top 顶、bottom 底；对话框白底圆角 24 p 24 + overlay 影，宽 xs 320 / sm
 * 384 / md 448 / lg 512 / cover 满幅；header = 40 图标徽章（圆角 20 软底
 * soft 前景、默认图标按状态）+ 16 medium 标题（gap 12）；body 14/20 muted
 * （header→body 8）；footer 行尾 gap 8（header/body→footer 20）；右上角
 * CloseButton 绝对定位 (16,16)。需显式动作关闭（原规格 isDismissable 默认
 * false：点背景幕 / ESC 不关）。 */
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
	icon?: IconsName;
	/** 自定义正文：渲染在 body 文本之后（如审批弹窗里的二次认证输入）。 */
	children?: JSX.Element | JSX.Element[];
	/** 自定义动作行：给出时替代默认的取消 / 确认两钮（三动作 / 带输入的场景）。 */
	actions?: JSX.Element;
	onConfirm?: () => void;
}) {
	const status = props.status ?? "danger";
	const size = props.size ?? "md";
	const placement = props.placement ?? "auto";
	const palette = () => ALERT_DIALOG_ICON[status];
	const width = ALERT_DIALOG_WIDTH[size];
	const dimmed = props.backdrop !== "transparent";
	const presence = createExitPresence(() => props.open());
	return (
		<If when={presence.mounted()}>
			<Overlay>
				<ModalBackdrop
					justifyContent={placement === "top" ? "flex-start" : placement === "bottom" ? "flex-end" : "center"}
					dimmed={dimmed}
					exiting={presence.exiting}
				>
					<OverlayCard width={width ?? undefined} cover={size === "cover"} exiting={presence.exiting}>
						{/* 关闭钮浮在卡内容之上：容器是卡的**第一个**子节点，同 zIndex 下
						    后写的兄弟节点绘制在它上面——正文/标题一旦盖到右上角就
						    把钮压住（2026-11-22 排查）。抬 zIndex 让它置顶。 */}
						<View style={{ position: "absolute", right: 16, top: 16, zIndex: 10 }}>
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
									backgroundColor: palette().bg,
								}}
							>
								<Icons name={props.icon ?? palette().icon} size={20} color={palette().fg} />
							</View>
							<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
								{props.heading}
							</Text>
						</View>
						<Text style={{ marginTop: space.x2, fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
							{props.body}
						</Text>
						{props.children}
						<If when={!!props.actions}>
							<View style={{ marginTop: space.x5 }}>{props.actions}</View>
						</If>
						<If when={!props.actions}>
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
						</If>
					</OverlayCard>
				</ModalBackdrop>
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
			<DemoBlock title="基本用法">
				<StyledButton label="删除项目" variant={5} onPress={() => basic.setOpen(true)} />
			</DemoBlock>
			<DemoBlock title="状态">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<SoftTrigger
						label="退出登录"
						bg={T.accentSoft}
						hover={T.accentSoftHover}
						fg={T.accentSoftFg}
						onPress={() => accent.setOpen(true)}
					/>
					<SoftTrigger
						label="完成任务"
						bg={T.successSoft}
						hover={T.successSoftHover}
						fg={T.successSoftFg}
						onPress={() => success.setOpen(true)}
					/>
					<SoftTrigger
						label="放弃更改"
						bg={T.warningSoft}
						hover={T.warningSoftHover}
						fg={T.warningSoftFg}
						onPress={() => warning.setOpen(true)}
					/>
					<SoftTrigger
						label="注销账户"
						bg={T.dangerSoft}
						hover={T.dangerSoftHover}
						fg={T.dangerSoftFg}
						onPress={() => danger.setOpen(true)}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="自动" variant={1} onPress={() => auto.setOpen(true)} />
					<StyledButton label="顶部" variant={1} onPress={() => top.setOpen(true)} />
					<StyledButton label="居中" variant={1} onPress={() => center.setOpen(true)} />
					<StyledButton label="底部" variant={1} onPress={() => bottom.setOpen(true)} />
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="超小" variant={1} onPress={() => sizeXs.setOpen(true)} />
					<StyledButton label="小" variant={1} onPress={() => sizeSm.setOpen(true)} />
					<StyledButton label="中" variant={1} onPress={() => sizeMd.setOpen(true)} />
					<StyledButton label="大" variant={1} onPress={() => sizeLg.setOpen(true)} />
					<StyledButton label="满幅" variant={1} onPress={() => sizeCover.setOpen(true)} />
				</View>
			</DemoBlock>
			<DemoBlock title="自定义图标">
				<StyledButton label="重置密码" variant={1} onPress={() => customIcon.setOpen(true)} />
			</DemoBlock>
			<DemoBlock title="背景幕形态">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton label="不透明" variant={1} onPress={() => opaque.setOpen(true)} />
					<StyledButton label="模糊" variant={1} onPress={() => blur.setOpen(true)} />
					<StyledButton label="透明" variant={1} onPress={() => transparent.setOpen(true)} />
				</View>
			</DemoBlock>

			<AlertDialog
				open={basic.open}
				onOpenChange={basic.setOpen}
				status="danger"
				heading="确定永久删除项目？"
				body="此操作将永久删除「我的项目」及其全部数据，且无法撤销。"
				cancel="取消"
				confirm="删除项目"
				confirmVariant={5}
			/>
			<AlertDialog
				open={accent.open}
				onOpenChange={accent.setOpen}
				status="accent"
				heading="确定退出当前账户？"
				body="退出后需要重新登录才能访问账户，未保存的更改将会丢失。"
				cancel="保持登录"
				confirm="退出登录"
			/>
			<AlertDialog
				open={success.open}
				onOpenChange={success.setOpen}
				status="success"
				heading="确定完成此任务？"
				body="任务将标记为已完成并通知所有团队成员，随后移入你的已完成列表。"
				cancel="暂不"
				confirm="标记完成"
			/>
			<AlertDialog
				open={warning.open}
				onOpenChange={warning.setOpen}
				status="warning"
				heading="放弃未保存的更改？"
				body="你有未保存的更改，一旦放弃将永久丢失，确定要放弃吗？"
				cancel="继续编辑"
				confirm="放弃"
			/>
			<AlertDialog
				open={danger.open}
				onOpenChange={danger.setOpen}
				status="danger"
				heading="确定注销你的账户？"
				body="此操作将永久注销你的账户，并从服务器删除你的全部数据，无法恢复。"
				cancel="取消"
				confirm="注销账户"
				confirmVariant={5}
			/>
			<AlertDialog
				open={auto.open}
				onOpenChange={auto.setOpen}
				status="accent"
				placement="auto"
				heading="自动方向"
				body="移动端自动停靠底部、桌面端自动居中，以获得最佳体验。"
				cancel="取消"
				confirm="确认"
			/>
			<AlertDialog
				open={top.open}
				onOpenChange={top.setOpen}
				status="accent"
				placement="top"
				heading="顶部位置"
				body="对话框位于视口顶部。关键确认通常居中显示以获得最大关注。"
				cancel="取消"
				confirm="确认"
			/>
			<AlertDialog
				open={center.open}
				onOpenChange={center.setOpen}
				status="accent"
				placement="center"
				heading="居中位置"
				body="对话框位于视口中央。关键确认通常居中显示以获得最大关注。"
				cancel="取消"
				confirm="确认"
			/>
			<AlertDialog
				open={bottom.open}
				onOpenChange={bottom.setOpen}
				status="accent"
				placement="bottom"
				heading="底部位置"
				body="对话框位于视口底部。关键确认通常居中显示以获得最大关注。"
				cancel="取消"
				confirm="确认"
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
					heading={`尺寸：${ALERT_DIALOG_SIZE_LABEL[size]}`}
					body={
						size === "cover"
							? "此对话框使用「满幅」尺寸档，占满全屏并保留边距：移动端 16px、桌面端 40px，圆角与标准内边距不变，适合需要最大宽度的关键确认场景。"
							: `此对话框使用「${ALERT_DIALOG_SIZE_LABEL[size]}」尺寸档。移动端各尺寸自适应为接近全宽以优化阅读；桌面端各档提供不同最大宽度，以适配不同内容需求。`
					}
					cancel="取消"
					confirm="确认"
				/>
			))}
			<AlertDialog
				open={customIcon.open}
				onOpenChange={customIcon.setOpen}
				status="warning"
				icon="lock-open"
				heading="重置你的密码？"
				body="我们将向你的邮箱发送密码重置链接，你需要设置新密码才能重新访问账户。"
				cancel="取消"
				confirm="发送重置链接"
			/>
			<AlertDialog
				open={opaque.open}
				onOpenChange={opaque.setOpen}
				status="accent"
				backdrop="opaque"
				heading="背景幕：不透明"
				body="不透明的深色背景幕完全遮盖背景，让注意力最大程度集中在对话框上。"
				cancel="取消"
				confirm="确认"
			/>
			<AlertDialog
				open={blur.open}
				onOpenChange={blur.setOpen}
				status="accent"
				backdrop="blur"
				heading="背景幕：模糊"
				body="模糊背景幕柔和地遮盖背景、同时保留视觉上下文。（模糊 NSH 表达不了，以实底近似）"
				cancel="取消"
				confirm="确认"
			/>
			<AlertDialog
				open={transparent.open}
				onOpenChange={transparent.setOpen}
				status="accent"
				backdrop="transparent"
				heading="背景幕：透明"
				body="透明背景幕完全保留背景可见，适合不太关键的确认场景。"
				cancel="取消"
				confirm="确认"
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
			<DemoBlock title="基础">
				<StyledButton label="打开对话框" onPress={() => open.set(true)} />
			</DemoBlock>
			<Dialog
				open={open()}
				animation="fade"
				onOpenChange={(next) => {
					if (!next) open.set(false);
				}}
				backdropStyle={{ backgroundColor: T.backdrop }}
				// nsh/base 的 Dialog 弹层从顶部排内容，只靠 alignSelf 会贴在视口顶端、
				// 上缘被切掉。把弹层铺满整屏、自己居中，卡片再嵌一层（box-none 让
				// 背景幕仍能接到点击）。
				style={{
					width: "100%",
					height: "100%",
					alignItems: "center",
					justifyContent: "center",
					pointerEvents: "box-none",
				}}
			>
				<OverlayCard width={320}>
					<Text style={{ fontSize: text.base.size, fontWeight: "500", color: T.foreground }}>
						对话框标题
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						对话框描述放这里，可以放任意内容。
					</Text>
					<StyledButton label="知道了" stretch onPress={() => open.set(false)} />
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
				抽屉标题
			</Text>
			<Text style={{ fontSize: text.sm.size, color: T.muted }}>
				抽屉内容放这里（{props.side === "left" ? "左" : props.side === "right" ? "右" : props.side === "top" ? "上" : "下"} 侧）。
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
			<DemoBlock title="基础（右侧）">
				<DrawerPreview side="right" label="方向：右侧" />
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ gap: space.x4 }}>
					<DrawerPreview side="left" label="方向：左侧" />
					<DrawerPreview side="top" label="方向：顶部" />
					<DrawerPreview side="bottom" label="方向：底部" />
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// BottomSheet（Overlay 原语承载——旧实现是静态把手卡预览（2026-10-26 人工
// 报「不能拖动、不能调高、没有关闭钮」）。对照 原规格 Native bottom-sheet：
// Trigger + Portal(背景幕 + 手势内容卡)，手势拖拽 / snap points / 关闭钮 /
// 背景幕点击关 / 下滑超阈关闭都是标配）
// ---------------------------------------------------------------------------

/** 真交互的底部面板：无锚 Overlay + 满幅 box-none 容器，兄弟两层——背景幕
 * View（onPress 关，姊妹不嵌套所以点卡片体不会误触它）+ 停靠卡片（absolute
 * 底部、高 = 最高档，`translateY` 动画值驱动「上下调高」）。把手/标题区挂
 * PanResponder（onMoveShouldSet 才接管——按钮的点按不受影响；用
 * gestureState.dy 位移增量，不碰 locationX 的 target 陷阱）：松手弹到最近
 * 档（AnimatedValue.spring 原生弹簧）、越过最低档 +60 关闭。把手卡圆角
 * 24、把手 36×4、标题 16 medium、描述 14 muted、右上角 CloseButton。
 * ESC / Android 返回走 Overlay onCancel。 */
function BottomSheet(props: {
	open: () => boolean;
	onOpenChange: (open: boolean) => void;
	/** 停靠档：自底边起的可见高（px），升序；首档=打开落点，末档=最高。 */
	snapPoints: number[];
	title: string;
	description?: string;
	children?: JSX.Element | JSX.Element[];
}) {
	/** 临界阻尼弹簧：无过冲，避免面板停靠顶档时底边短暂脱底。 */
	const SHEET_SPRING = { damping: 38, stiffness: 360 } as const;
	/** 底部防脱底裙边：即使高初速上甩轻微过冲，底边也始终锚在视口之下。 */
	const OVERSCROLL = 48;
	const heights = props.snapPoints;
	const maxH = Math.max(...heights);
	const offsets = heights.map((h) => maxH - h);
	/** 最低可见档对应的最大 translateY（offsets 随 heights 升序呈降序，不能取末项）。 */
	const lowestOffset = Math.max(...offsets);
	const dismissFloor = Math.min(maxH, lowestOffset + 60);
	/** 彻底藏于视口底边之下（多留 24px 藏住顶边投影）。 */
	const hiddenY = maxH + 24;
	const y = createAnimatedValue(hiddenY);
	/** 背景幕明暗：随打开 / 离场一起淡入淡出（此前是静态实底，开关时硬切）。 */
	const dim = createAnimatedValue(0);
	/** 离场存在性：关掉后先播 150ms 下滑 + 背景幕淡出，播完才卸载。 */
	const presence = createExitPresence(() => props.open(), { duration: TDuration.quick });
	let currentY = hiddenY;
	let grabOffset = offsets[0];
	let dragging = false;
	let dragDy = 0;
	let wasExiting = false;

	effect(() => {
		const isOpen = props.open();
		const isExiting = presence.exiting();
		if (isOpen) {
			const resuming = wasExiting;
			wasExiting = false;
			dragging = false;
			grabOffset = offsets[0];
			currentY = offsets[0];
			if (reduceMotion()) {
				y.set(offsets[0]);
				dim.set(1);
				return;
			}
			// 仅在彻底关闭后重新打开时归位屏底；离场途中重开则从当前位置顺滑回弹。
			if (!resuming) {
				y.set(hiddenY);
				dim.set(0);
			}
			void y.spring(offsets[0], SHEET_SPRING);
			void dim.timing(1, { duration: TDuration.quick, easing: TEase.smoothOut });
			return;
		}
		if (isExiting) {
			wasExiting = true;
			dragging = false;
			if (reduceMotion()) {
				y.set(hiddenY);
				dim.set(0);
				return;
			}
			// 无论按钮关闭还是拖拽关闭，都从当前位置平滑滑出屏底。
			void y.timing(hiddenY, { duration: TDuration.quick, easing: TEase.smoothOut });
			void dim.timing(0, { duration: TDuration.quick, easing: TEase.smoothOut });
			return;
		}
		wasExiting = false;
		currentY = hiddenY;
	});

	const snapTo = (target: number, velocity = 0) => {
		grabOffset = target;
		currentY = target;
		if (reduceMotion()) {
			y.set(target);
			return;
		}
		void y.spring(target, velocity !== 0 ? { ...SHEET_SPRING, velocity } : SHEET_SPRING);
	};

	const pan = PanResponder.create({
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: () => {
			dragging = true;
			dragDy = 0;
			grabOffset = currentY;
			void (y.stop() as unknown as Promise<{ value: number }>).then(({ value: v }) => {
				if (!dragging) return;
				grabOffset = v - dragDy;
				currentY = Math.min(maxH, Math.max(0, grabOffset + dragDy));
			});
		},
		onPanResponderMove: (_e, gs) => {
			dragDy = gs.dy;
			const next = Math.min(maxH, Math.max(0, grabOffset + gs.dy));
			currentY = next;
			y.set(next);
		},
		onPanResponderRelease: (_e, gs) => {
			dragging = false;
			if (currentY > dismissFloor || (gs.vy > 0.5 && currentY > lowestOffset - 20)) {
				props.onOpenChange(false);
				return;
			}
			// 结合松手速度预测落点，轻甩即可自然切换停靠档。
			const projected = currentY + gs.vy * 140;
			const snapped = [...offsets].sort((a, b) => Math.abs(a - projected) - Math.abs(b - projected))[0];
			snapTo(snapped, gs.vy * 1000);
		},
		onPanResponderTerminate: () => {
			dragging = false;
			if (!props.open()) return;
			const snapped = [...offsets].sort((a, b) => Math.abs(a - currentY) - Math.abs(b - currentY))[0];
			snapTo(snapped);
		},
	});
	return (
		<If when={presence.mounted()}>
			<Overlay onCancel={() => props.onOpenChange(false)}>
				<View
					style={{ position: "relative", width: windowSize().width, height: windowSize().height, pointerEvents: "box-none" }}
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
							opacity: dim,
						}}
					/>
					<View
						style={{
							position: "absolute",
							left: 0,
							right: 0,
							bottom: -OVERSCROLL,
							height: maxH + OVERSCROLL,
							paddingBottom: OVERSCROLL,
							borderTopLeftRadius: 24,
							borderTopRightRadius: 24,
							backgroundColor: T.surface,
							boxShadow: TShadow.overlay,
							transform: [{ translateY: y }],
						}}
					>
						{/* 关闭钮浮在拖拽把手区之上：容器是面板的**第一个**子节点，
						    同 zIndex 下后写的兄弟节点（标题/把手）绘制在它上面，
						    盖住右上角（2026-11-22 排查）。抬 zIndex 让它置顶。 */}
						<View style={{ position: "absolute", right: 16, top: 16, zIndex: 10 }}>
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
			<DemoBlock title="基础">
				<StyledButton
					label="打开底部面板"
					variant={1}
					onPress={() => basicOpen.set(true)}
				/>
			</DemoBlock>
			<DemoBlock title="可滚动停靠档">
				<StyledButton label="打开底部面板" variant={1} onPress={() => snapOpen.set(true)} />
			</DemoBlock>

			<BottomSheet
				open={basicOpen}
				onOpenChange={(next) => basicOpen.set(next)}
				snapPoints={[440]}
				title="保障你的安全"
				description="将软件更新至最新版本，获得更好的安全性与性能。"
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
							<Icons name="circle-check" size={40} color={T.success} />
						</View>
					</View>
					<StyledButton label="立即更新" stretch onPress={() => basicOpen.set(false)} />
					<StyledButton label="稍后" variant={2} stretch onPress={() => basicOpen.set(false)} />
				</View>
			</BottomSheet>
			<BottomSheet
				open={snapOpen}
				onOpenChange={(next) => snapOpen.set(next)}
				snapPoints={[Math.round(windowHeight * 0.4), Math.round(windowHeight * 0.8)]}
				title="所有板块"
			>
				<View style={{ gap: 4 }}>
					{["通知", "外观", "隐私", "存储", "同步", "快捷键", "高级", "关于"].map(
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
								<Icons name="chevron-right" size={16} color={T.muted} />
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
	const anchorNode = signal<ViewRef | null>(null);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<StyledButton label="打开气泡卡" onPress={() => open.update((v) => !v)} />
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
						气泡标题
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						这是一个气泡卡，可以放任意内容。
					</Text>
				</KitPopover>
			</DemoBlock>
		</View>
	);
}

/** Tooltip：Basic / Placement / With
 * Arrow / Custom Triggers + Customization 的 Custom Styles；Render Function 是
 * DOM render 按既定口径跳过。全部**悬浮触发**——KitTooltip 把 nsh/base
 * `Tooltip` 挂在触发器包壳的 `tooltip` 属性上，桌面端指针停上即现、离开或按下
 * 即收，demo 一律 `delay={0}`（文档示例同）。气泡 = 白底 overlay 影圆角 12 p 8
 * 12px 字（不是深底浅字——那是 v2 / shadcn 的样子，v3 的 `.tooltip` 是
 * `bg-overlay`）。 */
function TooltipDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<KitTooltip content="这是一个提示">
						<StyledButton label="悬停查看" variant={1} />
					</KitTooltip>
					<KitTooltip content="更多信息">
						<StyledButton label="更多信息" icon="info" iconOnly variant={2} />
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="方向">
				{/* 文档是 grid-cols-3 gap-4：上中 Top、中行 Left / 「Hover buttons」/
				  Right、下中 Bottom，按钮 w-full tertiary、全部带箭头。格子用
				  flex: 1 等分，空格子占位。 */}
				<View style={{ gap: space.x4 }}>
					<View style={{ flexDirection: "row", gap: space.x4 }}>
						<View style={{ flex: 1 }} />
						<KitTooltip content="顶部方向" placement="top" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="上" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1 }} />
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
						<KitTooltip content="左侧方向" placement="left" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="左" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>悬停按钮</Text>
						</View>
						<KitTooltip content="右侧方向" placement="right" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="右" variant={2} stretch />
						</KitTooltip>
					</View>
					<View style={{ flexDirection: "row", gap: space.x4 }}>
						<View style={{ flex: 1 }} />
						<KitTooltip content="底部方向" placement="bottom" arrow triggerStyle={{ flex: 1 }}>
							<StyledButton label="下" variant={2} stretch />
						</KitTooltip>
						<View style={{ flex: 1 }} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="带箭头">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<KitTooltip content="带箭头的提示" arrow>
						<StyledButton label="带箭头" variant={1} />
					</KitTooltip>
					<KitTooltip content="距触发器的自定义偏移" arrow offset={12}>
						<StyledButton label="自定义偏移" />
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义触发器">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x6 }}>
					{/* Avatar：姓名 semibold + 邮箱 xs muted（flex-col gap-0 py-1）。 */}
					<KitTooltip
						arrow
						content={
							<View style={{ paddingVertical: space.x1 }}>
									<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, fontWeight: "600", color: T.foreground }}>
										王芳
									</Text>
								<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: T.muted }}>
									jane@example.com
								</Text>
							</View>
						}
					>
						<Avatar size="sm" alt="Jane Doe">
							王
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
									王芳当前在线
								</Text>
							</View>
						}
					>
						<Chip color="success" icon="circle-check">
							在线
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
									帮助信息
								</Text>
								<Text style={{ fontSize: text.sm.size, lineHeight: text.sm.line, color: T.muted }}>
									这是一段关于此功能的更详细的提示说明。
								</Text>
							</View>
						}
					>
						<View style={{ borderRadius: 999, padding: space.x2, backgroundColor: T.accentSoft }}>
							<Icons name="circle-question-mark" size={16} color={T.accentSoftFg} />
						</View>
					</KitTooltip>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义样式">
				{/* className：rounded-lg border border-border/80 bg-surface px-2.5 py-1
				  text-xs text-foreground shadow-sm。 */}
				<KitTooltip
					content="已复制到剪贴板"
					style={{
						borderRadius: 8,
						borderWidth: 1,
						borderColor: T.border,
						backgroundColor: T.surface,
						paddingHorizontal: space.x2_5,
						paddingVertical: space.x1,
						boxShadow: shadow.sm,
					}}
				>
					<StyledButton label="分享链接" variant={1} />
				</KitTooltip>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Toast（Overlay 原语承载——旧实现「absolute + zIndex + raised」就近浮签，
// 2026-10-26 人工报「被遮挡 + 位置不对」：zIndex 只在兄弟节点间比较会被
// 后续示例块盖住；且 原规格的 toast 不在按钮旁边，是 fixed 停靠区域、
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

const PLACEMENT_LABEL: Record<ToastPlacement, string> = {
	"top start": "左上",
	top: "上",
	"top end": "右上",
	"bottom start": "左下",
	bottom: "下",
	"bottom end": "右下",
};

/** 各 variant 的指示图标与配色（toast.css：标题/指示默认 overlay-foreground，
 * success/warning/danger 连指示一起换 soft-foreground，accent 只换标题色）。 */
const TOAST_STYLE: Record<ToastVariant, { icon: IconsName; title: string; indicator: string }> = new Proxy(
	{} as Record<ToastVariant, { icon: IconsName; title: string; indicator: string }>,
	{
		get: (_target, key) =>
			({
				default: { icon: "info", title: T.foreground, indicator: T.foreground },
				accent: { icon: "info", title: T.accentSoftFg, indicator: T.foreground },
				success: { icon: "circle-check", title: T.successSoftFg, indicator: T.successSoftFg },
				warning: { icon: "triangle-alert", title: T.warningSoftFg, indicator: T.warningSoftFg },
				danger: { icon: "circle-x", title: T.dangerSoftFg, indicator: T.dangerSoftFg },
			})[key as ToastVariant],
	},
);

type ToastItem = {
	id: number;
	title: string;
	description?: string;
	variant?: ToastVariant;
	/** 自定义指示图标（lucide 名）；缺省按 variant 映射。 */
	indicator?: IconsName;
	/** 动作钮（tertiary 档）。原规格语义：按动作不自动关，要关就在 onPress
	 * 里拿 id 自行调 close。 */
	action?: { label: string; onPress?: (id: number) => void };
};

/** 演示用 toast 队列：入队即计时（原规格默认 timeout 4000ms），最多同显
 * 3 条（maxVisibleToasts 默认 3，超出丢最旧）。 */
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
 * 顶对齐）] gap 6、px 16 py 12、圆角 24、bg-surface + overlay 影；标题
 * 14/20 medium（variant 色）、描述 14/20 muted；右上角 CloseButton 出角
 * (−4,−4)、悬停卡片才显（onMouseEnter/Out + 信号 + If）。 */
function ToastCard(props: { item: ToastItem; width: number; fromTop?: boolean; onDismiss: (id: number) => void }) {
	const hovered = signal(false);
	const enter = toastEnterMotion(props.fromTop);
	const style = () => TOAST_STYLE[props.item.variant ?? "default"];
	return (
		<View
			onMouseEnter={() => hovered.set(true)}
			onMouseLeave={() => hovered.set(false)}
			style={[
				{
					flexDirection: "row",
					alignItems: "flex-start",
					gap: 6,
					width: props.width,
					paddingHorizontal: 16,
					paddingVertical: 12,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: TShadow.overlay,
				},
				enter.style,
			]}
		>
			<View style={{ padding: 4 }}>
				<Icons name={props.item.indicator ?? style().icon} size={16} color={style().indicator} />
			</View>
			<View style={{ flexGrow: 1 }}>
				<Text style={{ fontSize: text.sm.size, lineHeight: 20, fontWeight: "500", color: style().title }}>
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
 * 容器 `pointerEvents: "box-none"` 自己不吃触摸（无背景幕、页面照常可点），
 * 只有卡片可按。placement 默认 bottom，边距 16（bottom-4）、条间 12、
 * 宽 min(460, 视口−32)（Provider width 默认 460）；新条贴边——bottom 停靠
 * 最新在最下、top 最新在最上。 */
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
					style={{
						position: "relative",
						pointerEvents: "box-none",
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
								fromTop={atTop}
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
			<DemoBlock title="基本用法">
				<StyledButton
					label="显示提示"
					variant={1}
					onPress={() =>
						queue.push({
							title: "你已收到加入团队的邀请",
							description: "李雷邀请你加入 原规格 团队",
							indicator: "users",
							action: { label: "忽略", onPress: (id) => queue.close(id) },
						})
					}
				/>
			</DemoBlock>
			<DemoBlock title="形态">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton
						label="默认提示"
						variant={1}
						onPress={() =>
							queue.push({
								title: "你已收到加入团队的邀请",
								description: "李雷邀请你加入 原规格 团队",
								indicator: "users",
								action: { label: "忽略", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="强调提示"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "accent",
								title: "你还有 2 个额度",
								description: "升级付费计划获取更多额度",
								action: { label: "升级", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="成功提示"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "success",
								title: "你已升级套餐",
								description: "你可以继续使用 原规格 Chat",
								action: { label: "账单", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="警告提示"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "warning",
								title: "你的额度已用完",
								description: "升级付费计划以继续使用",
								action: { label: "升级", onPress: (id) => queue.close(id) },
							})
						}
					/>
					<StyledButton
						label="危险提示"
						variant={1}
						onPress={() =>
							queue.push({
								variant: "danger",
								title: "存储空间已满",
								description:
									"请删除文件以释放空间。多加这段文字用于演示较长内容的显示效果",
								indicator: "hard-drive",
								action: { label: "移除", onPress: (id) => queue.close(id) },
							})
						}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="方向">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{placementQueues.map(([placement, q]) => (
						<StyledButton
							label={PLACEMENT_LABEL[placement]}
							variant={1}
							onPress={() => q.push({ title: "日程已创建", description: "日程创建成功" })}
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="简单提示">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x4 }}>
					<StyledButton
						label="默认"
						variant={1}
						onPress={() => queue.push({ title: "一条简单消息" })}
					/>
					<StyledButton
						label="成功"
						variant={1}
						onPress={() => queue.push({ variant: "success", title: "操作已完成" })}
					/>
					<StyledButton
						label="信息"
						variant={1}
						onPress={() => queue.push({ variant: "accent", title: "有新版本可用" })}
					/>
					<StyledButton
						label="警告"
						variant={1}
						onPress={() => queue.push({ variant: "warning", title: "请检查你的设置" })}
					/>
					<StyledButton
						label="错误"
						variant={1}
						onPress={() => queue.push({ variant: "danger", title: "出现了一些问题" })}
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
	AlertDialog,
	AlertDialogDemo,
	BottomSheet,
	BottomSheetDemo,
	DialogDemo,
	DrawerDemo,
	Modal,
	ModalDemo,
	PopoverDemo,
	ToastDemo,
	ToastRegion,
	TooltipDemo,
	mkToastQueue,
};
export type {
	AlertDialogSize,
	AlertDialogStatus,
	ToastItem,
	ToastPlacement,
	ToastVariant,
};

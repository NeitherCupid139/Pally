// 套件 · 浮层族 —— Modal / Drawer / AlertDialog / Dialog / Popover / Tooltip /
// Toast / BottomSheet。
//
// 视觉规格：浮层卡 = 白底（--overlay）+ overlay 影 + 圆角 24 + p 24；背景幕
// = --backdrop（rgba(0,0,0,0.5)）。Modal / AlertDialog / Dialog / Toast 用
// nsh/base 的 `Dialog`（⌘K 面板已验证的模态路径）；Drawer / BottomSheet 在
// 带背景幕的预览框里**静态呈现各停靠形态**（避免赌 Dialog 的停靠行为）；
// Popover / Tooltip 为自绘锚定卡（nsh/base 的 trigger 型浮层实测点不开）。

import { Text, View, signal, type JSX } from "nsh";
import { Button, Dialog } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";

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
// AlertDialog
// ---------------------------------------------------------------------------

function AlertDialogDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<StyledButton label="Delete file" variant={5} onPress={() => open.set(true)} />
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
						Are you absolutely sure?
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						This action cannot be undone. This will permanently delete your account and remove your data from our servers.
					</Text>
					<View style={{ flexDirection: "row", gap: space.x2, justifyContent: "flex-end", marginTop: space.x2 }}>
						<StyledButton label="Cancel" variant={1} onPress={() => open.set(false)} />
						<StyledButton label="Delete" variant={5} onPress={() => open.set(false)} />
					</View>
				</OverlayCard>
			</Dialog>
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
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<StyledButton label="Open popover" onPress={() => open.update((v) => !v)} />
					<If when={open()}>
						<View
							style={{
								position: "absolute",
								top: 44,
								left: 0,
								width: 260,
								padding: space.x4,
								borderRadius: 20,
								backgroundColor: T.surface,
								boxShadow: TShadow.overlay,
								zIndex: 10,
							}}
						>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
								Popover title
							</Text>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>
								This is a popover. You can put any content here.
							</Text>
						</View>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

function TooltipDemo() {
	const shown = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<StyledButton label="Hover me" variant={4} onPress={() => shown.update((v) => !v)} />
					<If when={shown()}>
						<View
							style={{
								position: "absolute",
								bottom: 44,
								alignSelf: "center",
								paddingHorizontal: space.x2_5,
								paddingVertical: space.x1_5,
								borderRadius: 8,
								backgroundColor: T.foreground,
							}}
						>
							<Text style={{ fontSize: text.xs.size, fontWeight: "500", color: T.surface }}>
								Add to library
							</Text>
						</View>
					</If>
				</View>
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
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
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

// MessageBubbleDemo —— 真实会话消息气泡展示：直接复用生产环境组件
// （BubbleTail / voiceBubbleBg / ActionFan / ActionFanButton / MessageSticker /
// StickerAddButton / TypingBubble / DustDissolve），完整还原聊天气泡样式、
// 悬停操作扇、贴纸落角、引用条与 Dust Delete 尘埃消散删除及撤销效果。

import {
	Clipboard,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
} from "nsh";
import { Button } from "nsh/base";
import { space } from "../../../shared/components/src/kit/tokens";
import { StyledButton, T } from "../../../shared/components/src/kit/kit";
import {
	ActionFan,
	ActionFanButton,
	type ActionFanAct,
} from "../../../shared/components/src/kit/kit-action-node";
import {
	DUST_DELETE_DURATION_MS,
	DUST_UNDO_DURATION_MS,
	DustDissolve,
} from "../../../shared/components/src/kit/kit-dust-delete";
import { BubbleTail, voiceBubbleBg } from "../../../shared/components/src/kit/kit-voice";
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../shared/components/src/kit/motion";
import type { Sticker } from "../../../shared/ui/src/data";
import {
	MessageSticker,
	StickerAddButton,
	type StickerPick,
} from "../../../shared/ui/src/components/MessageSticker";
import { TypingBubble } from "../../../shared/ui/src/components/Messages";

type BubbleState = "idle" | "dust" | "gone" | "back";

interface BubbleController {
	id: string;
	state: ReturnType<typeof signal<BubbleState>>;
	progress: ReturnType<typeof createAnimatedValue>;
	snapProgress: ReturnType<typeof signal<number>>;
	dustStartAt: number;
	settleTimer: ReturnType<typeof setTimeout> | null;
}

function createBubbleController(id: string): BubbleController {
	return {
		id,
		state: signal<BubbleState>("idle"),
		progress: createAnimatedValue(0),
		snapProgress: signal(0.72),
		dustStartAt: 0,
		settleTimer: null,
	};
}

export function MessageBubbleDemo() {
	const botCtrl = createBubbleController("bot");
	const userCtrl = createBubbleController("user");
	const ctrls = [botCtrl, userCtrl];

	const botSticker = signal<Sticker | undefined>({ e: "✨", by: "me" });
	const botPickFlight = signal<StickerPick | null>(null);
	const botFanOpen = signal(false);
	const botPickerOpen = signal(false);
	const userFanOpen = signal(false);
	const lastDeletedId = signal<string | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | null = null;

	const clearCtrlTimer = (c: BubbleController) => {
		if (c.settleTimer !== null) {
			clearTimeout(c.settleTimer);
			c.settleTimer = null;
		}
	};

	const clearAllTimers = () => {
		for (const c of ctrls) clearCtrlTimer(c);
		if (toastTimer !== null) {
			clearTimeout(toastTimer);
			toastTimer = null;
		}
	};

	effect(() => () => clearAllTimers());

	const triggerDelete = (c: BubbleController) => {
		if (c.state() !== "idle") return;
		clearCtrlTimer(c);
		if (c.id === "bot") {
			botFanOpen.set(false);
			botPickerOpen.set(false);
		} else {
			userFanOpen.set(false);
		}
		const dur = reduceMotion() ? 220 : DUST_DELETE_DURATION_MS;
		c.dustStartAt = Date.now();
		c.state.set("dust");
		c.progress.set(0);
		void c.progress.timing(1, { duration: dur, easing: "linear" });
		lastDeletedId.set(c.id);
		if (toastTimer !== null) clearTimeout(toastTimer);
		toastTimer = setTimeout(() => {
			toastTimer = null;
			if (lastDeletedId() === c.id) lastDeletedId.set(null);
		}, 4800);
		c.settleTimer = setTimeout(() => {
			c.settleTimer = null;
			if (c.state() === "dust") c.state.set("gone");
		}, dur);
	};

	const triggerUndo = (id: string) => {
		const c = ctrls.find((x) => x.id === id);
		if (!c) return;
		const cur = c.state();
		if (cur !== "dust" && cur !== "gone") return;
		clearCtrlTimer(c);
		if (toastTimer !== null) {
			clearTimeout(toastTimer);
			toastTimer = null;
		}
		lastDeletedId.set(null);
		const elapsed =
			cur === "gone"
				? 1
				: Math.min(1, Math.max(0.18, (Date.now() - c.dustStartAt) / DUST_DELETE_DURATION_MS));
		c.snapProgress.set(elapsed);
		const dur = reduceMotion() ? 220 : DUST_UNDO_DURATION_MS;
		c.state.set("back");
		c.progress.set(0);
		void c.progress.timing(1, { duration: dur, easing: "linear" });
		c.settleTimer = setTimeout(() => {
			c.settleTimer = null;
			if (c.state() === "back") {
				c.state.set("idle");
				c.progress.set(0);
			}
		}, dur);
	};

	const resetAll = () => {
		clearAllTimers();
		lastDeletedId.set(null);
		for (const c of ctrls) {
			c.state.set("idle");
			c.progress.set(0);
		}
	};

	const botText = "今天下午三点的评审材料已经整理好了，需要我先发一份摘要到群里吗？";
	const userText = "好的，先发一份简短要点，顺便把周五的日程也同步一下。";

	const botActs: ActionFanAct[] = [
		{
			id: "stick",
			label: "贴贴纸",
			pinned: () => botPickerOpen(),
			node: (close, setPinned) => (
				<StickerAddButton
					tone="fan"
					align="start"
					onOpenChange={(isOpen) => {
						botPickerOpen.set(isOpen);
						setPinned?.(isOpen);
					}}
					onStick={(emoji, origin) => {
						botPickerOpen.set(false);
						setPinned?.(false);
						close();
						if (botSticker()?.e === emoji) {
							botSticker.set(undefined);
							return;
						}
						botPickFlight.set(origin ?? null);
						botSticker.set({ e: emoji, by: "me" });
					}}
				/>
			),
		},
		{
			id: "copy",
			label: "复制",
			node: (close) => (
				<ActionFanButton
					label="复制"
					icon="copy"
					onPress={() => {
						void Clipboard.writeText(botText);
						setTimeout(close, 200);
					}}
				/>
			),
		},
		{
			id: "delete",
			label: "删除",
			node: (close) => (
				<ActionFanButton
					label="删除"
					icon="trash"
					color={() => "#D14343"}
					onPress={() => {
						close();
						triggerDelete(botCtrl);
					}}
				/>
			),
		},
	];

	const userActs: ActionFanAct[] = [
		{
			id: "copy",
			label: "复制",
			node: (close) => (
				<ActionFanButton
					label="复制"
					icon="copy"
					onPress={() => {
						void Clipboard.writeText(userText);
						setTimeout(close, 200);
					}}
				/>
			),
		},
		{
			id: "delete",
			label: "删除",
			node: (close) => (
				<ActionFanButton
					label="删除"
					icon="trash"
					color={() => "#D14343"}
					onPress={() => {
						close();
						triggerDelete(userCtrl);
					}}
				/>
			),
		},
	];

	const anyGone = () => botCtrl.state() === "gone" || userCtrl.state() === "gone";

	return (
		<View style={{ width: 540, maxWidth: "100%", gap: space.x4, paddingTop: 24, paddingBottom: 12 }}>
			{/* 助理气泡（左灰底 + 弧尾 + ActionFan + 贴纸 + DustDissolve） */}
			<If when={botCtrl.state() !== "gone"}>
				<DustDissolve
					active={() => botCtrl.state() !== "idle"}
					progress={botCtrl.progress}
					mode={() => (botCtrl.state() === "back" ? "undo" : "delete")}
					snapProgress={() => botCtrl.snapProgress()}
					maxSampleOffset={120}
					style={{
						width: "100%",
						pointerEvents: botCtrl.state() === "idle" ? "auto" : "none",
						zIndex: botFanOpen() || !!botSticker() ? 20 : undefined,
					}}
				>
					<View style={{ width: "100%", alignItems: "flex-start", gap: 4 }}>
						<View style={{ maxWidth: "82%", minWidth: 0, flexShrink: 1, paddingLeft: 8 }}>
							<View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
								<ActionFan
									corner="tr"
									layout="fan"
									acts={botActs}
									onOpenChange={(open) => botFanOpen.set(open)}
								>
									<View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
										<BubbleTail side="left" color={voiceBubbleBg} />
										<View
											style={{
												maxWidth: "100%",
												minWidth: 0,
												flexShrink: 1,
												overflow: "hidden",
												borderRadius: 18,
												backgroundColor: voiceBubbleBg(),
												paddingHorizontal: 14,
												paddingVertical: 9,
											}}
										>
											<Text style={{ fontSize: 15, lineHeight: 22, color: T.foreground }}>
												{botText}
											</Text>
										</View>
										<MessageSticker
											sticker={() => botSticker()}
											onRemove={() => botSticker.set(undefined)}
											pick={botPickFlight}
										/>
									</View>
								</ActionFan>
							</View>
						</View>
						<Text
							style={{
								paddingLeft: 12,
								fontSize: 11,
								color: "rgba(0,0,0,0.32)",
								fontVariant: ["tabular-nums"],
							}}
						>
							14:32 · 悬停气泡可贴贴纸、复制或触发尘埃删除
						</Text>
					</View>
				</DustDissolve>
			</If>

			{/* 用户气泡（右蓝底 + 弧尾 + 引用条 + ActionFan + DustDissolve） */}
			<If when={userCtrl.state() !== "gone"}>
				<DustDissolve
					active={() => userCtrl.state() !== "idle"}
					progress={userCtrl.progress}
					mode={() => (userCtrl.state() === "back" ? "undo" : "delete")}
					snapProgress={() => userCtrl.snapProgress()}
					maxSampleOffset={120}
					style={{
						width: "100%",
						pointerEvents: userCtrl.state() === "idle" ? "auto" : "none",
						zIndex: userFanOpen() ? 20 : undefined,
					}}
				>
					<View style={{ width: "100%", alignItems: "flex-end", gap: 4 }}>
						<View style={{ maxWidth: "82%", minWidth: 0, flexShrink: 1, paddingRight: 8 }}>
							<View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
								<ActionFan
									corner="tl"
									layout="fan"
									acts={userActs}
									onOpenChange={(open) => userFanOpen.set(open)}
								>
									<View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
										<BubbleTail side="right" color={() => T.accent} />
										<View
											style={{
												maxWidth: "100%",
												minWidth: 0,
												flexShrink: 1,
												overflow: "hidden",
												borderRadius: 18,
												backgroundColor: T.accent,
												paddingHorizontal: 14,
												paddingVertical: 9,
											}}
										>
											<View
												style={{
													alignSelf: "stretch",
													borderRadius: 12,
													paddingHorizontal: 10,
													paddingVertical: 6,
													marginBottom: 7,
													backgroundColor: "rgba(255,255,255,0.22)",
												}}
											>
												<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", color: "rgba(255,255,255,0.92)" }}>
													引用 助理
												</Text>
												<Text style={{ fontSize: 12, lineHeight: 16, numberOfLines: 1, color: "rgba(255,255,255,0.75)" }}>
													今天下午三点的评审材料已经整理好了…
												</Text>
											</View>
											<Text style={{ fontSize: 15, lineHeight: 22, color: T.accentFg }}>
												{userText}
											</Text>
										</View>
									</View>
								</ActionFan>
							</View>
						</View>
						<Text
							style={{
								paddingRight: 12,
								fontSize: 11,
								color: "rgba(0,0,0,0.32)",
								fontVariant: ["tabular-nums"],
							}}
						>
							14:33
						</Text>
					</View>
				</DustDissolve>
			</If>

			{/* 输入中状态气泡（真实 TypingBubble） */}
			<TypingBubble label={() => "思考中…"} />

			{/* 删除反馈条（支持 Undo 聚拢还原）与恢复按钮 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40, paddingTop: 4 }}>
				<If when={!!lastDeletedId()}>
					<View
						style={{
							height: 40,
							paddingLeft: 14,
							paddingRight: 5,
							borderRadius: 999,
							backgroundColor: "#1F1F1F",
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
						}}
					>
						<Text style={{ fontSize: 13, fontWeight: "500", color: "#FFFFFF" }}>
							已删除消息
						</Text>
						<Button
							accessibilityLabel="撤销删除"
							onPress={() => {
								const id = lastDeletedId();
								if (id) triggerUndo(id);
							}}
							style={{
								height: 30,
								paddingHorizontal: 12,
								borderRadius: 999,
								backgroundColor: "#FFFFFF",
								alignItems: "center",
								justifyContent: "center",
								...MOTION_FEEDBACK,
							}}
							hoverStyle={{ backgroundColor: "#E8E8E8" }}
							activeStyle={{ transform: [{ scale: 0.94 }] }}
							focusStyle={{ boxShadow: FOCUS_RING }}
						>
							<Text style={{ fontSize: 12.5, fontWeight: "600", color: "#000000" }}>
								撤销
							</Text>
						</Button>
					</View>
				</If>
				<If when={anyGone()}>
					<StyledButton label="恢复全部气泡" icon="rotate-ccw" size="sm" variant={1} onPress={resetAll} />
				</If>
			</View>
		</View>
	);
}

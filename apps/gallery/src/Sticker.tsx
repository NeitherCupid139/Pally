// Sticker —— 模切贴纸演示：直接复用主应用真实组件（MessageSticker / StickerAddButton
// + ActionFan + BubbleTail），与聊天页 Messages.tsx 的视觉、落角与交互完全一致：
// - 助理消息（左灰气泡 + 弧尾）：悬停展开右上角 ActionFan，点「贴贴纸」打开
//   KitPopover + StickerPicker（真实 12 颗 STICKER_CHAT_SET），选中后贴在右下角
//   （by:"me"），再点同一颗移除；
// - 用户消息（右蓝气泡 + 弧尾）：助理回贴（by:"bot"）自动落在左下角；
// - 贴纸本体走 shared/components/src/kit/sticker.tsx 的 WGSL 模切白边 + 入场压平
//   + 悬停抬升、轮廓阴影偏移与覆膜扫光。

import { Text, View, signal } from "nsh";
import { space } from "../../../shared/components/src/kit/tokens";
import { StyledButton, T } from "../../../shared/components/src/kit/kit";
import { ActionFan, type ActionFanAct } from "../../../shared/components/src/kit/kit-action-node";
import { BubbleTail, voiceBubbleBg } from "../../../shared/components/src/kit/kit-voice";
import type { Sticker } from "../../../shared/ui/src/data";
import {
	MessageSticker,
	StickerAddButton,
	type StickerPick,
} from "../../../shared/ui/src/components/MessageSticker";

const BOT_PICKS = ["👍", "❤️", "🎉", "✅", "✨", "🤔"] as const;

/** 方向一：助理的回复（左气泡），悬停右上角 ActionFan 点「贴贴纸」选一颗贴在右下角。 */
function BotMessage() {
	const sticker = signal<Sticker | undefined>({ e: "👍", by: "me" });
	const pickFlight = signal<StickerPick | null>(null);
	const fanOpen = signal(false);
	const pickerOpen = signal(false);

	const acts: ActionFanAct[] = [
		{
			id: "stick",
			label: "贴贴纸",
			pinned: () => pickerOpen(),
			node: (close, setPinned) => (
				<StickerAddButton
					tone="fan"
					align="start"
					onOpenChange={(isOpen) => {
						pickerOpen.set(isOpen);
						setPinned?.(isOpen);
					}}
					onStick={(emoji, origin) => {
						pickerOpen.set(false);
						setPinned?.(false);
						close();
						if (sticker()?.e === emoji) {
							sticker.set(undefined);
							return;
						}
						pickFlight.set(origin ?? null);
						sticker.set({ e: emoji, by: "me" });
					}}
				/>
			),
		},
	];

	return (
		<View
			style={{
				width: "100%",
				alignItems: "flex-start",
				gap: 4,
				zIndex: fanOpen() || !!sticker() ? 20 : undefined,
			}}
		>
			<View style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1, paddingLeft: 8 }}>
				<View style={{ position: "relative", maxWidth: "100%", minWidth: 0, flexShrink: 1 }}>
					<ActionFan
						corner="tr"
						layout="fan"
						acts={acts}
						onOpenChange={(open) => fanOpen.set(open)}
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
									新的引导流程已经上线了，随时可以试试。
								</Text>
							</View>
							<MessageSticker
								sticker={() => sticker()}
								onRemove={() => sticker.set(undefined)}
								pick={pickFlight}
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
				10:24 · 悬停气泡打开右上角贴纸选择器
			</Text>
		</View>
	);
}

/** 方向二：你的消息（右气泡），助理回贴一张（by:"bot"，按真实口径落在左下角）。 */
function UserMessage() {
	const sticker = signal<Sticker | undefined>({ e: "✨", by: "bot" });

	const botStick = () => {
		const cur = sticker()?.e;
		const pool = BOT_PICKS.filter((e) => e !== cur);
		const e = pool[Math.floor(Math.random() * pool.length)]!;
		sticker.set({ e, by: "bot" });
	};

	return (
		<View
			style={{
				width: "100%",
				alignItems: "flex-end",
				gap: 6,
				zIndex: !!sticker() ? 20 : undefined,
			}}
		>
			<View style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1, paddingRight: 8 }}>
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
						<Text style={{ fontSize: 15, lineHeight: 22, color: T.accentFg }}>
							帮我把这周的发布整理成一条摘要。
						</Text>
					</View>
					<MessageSticker
						sticker={() => sticker()}
						onRemove={() => sticker.set(undefined)}
					/>
				</View>
			</View>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 8 }}>
				<Text
					style={{
						paddingHorizontal: 4,
						fontSize: 11,
						color: "rgba(0,0,0,0.32)",
						fontVariant: ["tabular-nums"],
					}}
				>
					10:25
				</Text>
				<StyledButton label="助理贴一个" icon="sticker" size="sm" variant={1} onPress={botStick} />
				<If when={!!sticker()}>
					<StyledButton label="移除" size="sm" variant={2} onPress={() => sticker.set(undefined)} />
				</If>
			</View>
		</View>
	);
}

export function StickerDemo() {
	return (
		<View style={{ gap: space.x5, width: 520, maxWidth: "100%", paddingTop: 28, paddingBottom: 12 }}>
			<BotMessage />
			<UserMessage />
		</View>
	);
}

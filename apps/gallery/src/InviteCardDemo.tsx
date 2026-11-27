// 画廊里的 InviteCard（邀请）活示例：支持复制链接、点击分享渠道与关闭重开演示。

import { Text, View, signal } from "nsh";
import { StyledButton, T } from "../../../shared/components/src/kit/kit";
import {
	InviteCard,
	type InviteShareChannelId,
} from "../../../shared/components/src/kit/kit-invite-card";

const CHANNEL_NAMES: Record<InviteShareChannelId, string> = {
	email: "Email",
	imessage: "iMessage",
	linkedin: "LinkedIn",
	x: "X",
	whatsapp: "WhatsApp",
};

export function InviteCardDemo() {
	const open = signal(true);
	const status = signal<string | null>(null);

	return (
		<View style={{ gap: 14, alignItems: "flex-start" }}>
			<If
				when={open()}
				else={
					<StyledButton
						label="重新打开邀请卡"
						variant={0}
						size="md"
						icon="link"
						onPress={() => {
							open.set(true);
							status.set(null);
						}}
					/>
				}
			>
				<InviteCard
					testID="invite-card"
					onClose={() => {
						open.set(false);
						status.set(null);
					}}
					onCopy={(url) => status.set(`已复制邀请链接：${url}`)}
					onShare={(ch) => status.set(`已触发 ${CHANNEL_NAMES[ch]} 分享`)}
				/>
			</If>

			<If when={status() !== null}>
				<Text style={{ fontSize: 12.5, color: T.muted }}>
					{status() ?? ""}
				</Text>
			</If>
		</View>
	);
}

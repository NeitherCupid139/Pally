// 画廊里的 VoiceRecorderPanel（语音输入面板）与 VoiceMicButton 活示例。

import { Text, View, signal } from "nsh";
import { DemoBlock, StyledButton, T } from "../../../shared/components/src/kit/kit";
import { space, text } from "../../../shared/components/src/kit/tokens";
import {
	VoiceMicButton,
	VoiceRecorderPanel,
} from "../../../shared/components/src/kit/kit-voice";

export function VoiceRecorderDemo() {
	const open = signal(true);
	const result = signal<string | null>(null);
	const micLive = signal(false);
	const micLoading = signal(false);

	return (
		<View style={{ width: "100%", maxWidth: 460, gap: space.x5 }}>
			<DemoBlock title="语音输入面板（演示转写）">
				<View style={{ width: "100%", gap: space.x3 }}>
					<If
						when={open()}
						else={
							<View style={{ alignItems: "flex-start" }}>
								<StyledButton
									label="重新打开语音面板"
									variant={0}
									size="md"
									icon="mic"
									onPress={() => {
										result.set(null);
										open.set(true);
									}}
								/>
							</View>
						}
					>
						<VoiceRecorderPanel
							botName={() => "Pally"}
							autoStart={false}
							demoText={() => "帮我把明天下午三点的项目评审改到四点，并通知参会成员"}
							onComplete={(spoken) => {
								result.set(spoken);
								open.set(false);
							}}
							onClose={() => open.set(false)}
						/>
					</If>
					<If when={result() !== null}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{`转写结果：${result() ?? ""}`}
						</Text>
					</If>
				</View>
			</DemoBlock>

			<DemoBlock title="声波按钮状态">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					<VoiceMicButton
						live={micLive}
						loading={micLoading}
						label={() => (micLoading() ? "正在识别" : micLive() ? "停止录音" : "开始说话")}
						onPress={() => {
							if (micLive()) {
								micLive.set(false);
								micLoading.set(true);
								setTimeout(() => micLoading.set(false), 1200);
							} else {
								micLive.set(true);
							}
						}}
					/>
					<Text style={{ fontSize: text.xs.size, color: T.muted }}>
						{micLoading() ? "识别中…" : micLive() ? "正在聆听，再次点击结束" : "点击切换聆听 / 识别态"}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

// 画廊里的聊天输入框（Composer）活示例：复用主会话页真实 Composer 组件，
// 展示单行/多行胶囊、+ 能力菜单、@ 提及、Tab 幽灵补全、编辑/引用提示条、停止态与语音体验。

import { Text, View, signal } from "nsh";
import { DemoBlock, StyledButton, T } from "../../../shared/components/src/kit/kit";
import { space, text } from "../../../shared/components/src/kit/tokens";
import { Composer } from "../../../shared/ui/src/components/Chat";
import { DEFAULT_LOOK, type Bot } from "../../../shared/ui/src/data";

const DEMO_BOT: Bot = {
	...DEFAULT_LOOK,
	id: "gallery-composer-bot",
	name: "Pally",
	desc: "画廊演示助理",
	time: "09:41",
	messages: [],
};

export function ChatComposerDemo() {
	const lastSent = signal<string | null>(null);
	const editing = signal(false);
	const showQuote = signal(false);
	const running = signal(false);
	const showGhost = signal(true);
	const voiceDemo = signal(false);

	return (
		<View style={{ width: "100%", maxWidth: 680, gap: space.x5 }}>
			<DemoBlock title="基础与状态切换">
				<View style={{ gap: space.x3, width: "100%" }}>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
						<StyledButton
							label={() => (showGhost() ? "关闭幽灵补全" : "开启幽灵补全")}
							variant={showGhost() ? 1 : 2}
							size="sm"
							onPress={() => showGhost.update((v) => !v)}
						/>
						<StyledButton
							label={() => (editing() ? "退出编辑态" : "编辑消息态")}
							variant={editing() ? 1 : 2}
							size="sm"
							onPress={() => editing.update((v) => !v)}
						/>
						<StyledButton
							label={() => (showQuote() ? "取消引用态" : "引用消息态")}
							variant={showQuote() ? 1 : 2}
							size="sm"
							onPress={() => showQuote.update((v) => !v)}
						/>
						<StyledButton
							label={() => (running() ? "恢复空闲" : "任务运行中")}
							variant={running() ? 1 : 2}
							size="sm"
							onPress={() => running.update((v) => !v)}
						/>
						<StyledButton
							label={() => (voiceDemo() ? "关闭语音演示" : "语音演示态")}
							variant={voiceDemo() ? 1 : 2}
							size="sm"
							onPress={() => voiceDemo.update((v) => !v)}
						/>
					</View>

					<Composer
						bot={() => DEMO_BOT}
						enterToSend={() => true}
						onSend={(msg) => {
							lastSent.set(msg);
							editing.set(false);
							showQuote.set(false);
						}}
						editing={editing}
						onCancelEdit={() => editing.set(false)}
						quote={() =>
							showQuote()
								? { who: "Pally", text: "今天下午 3 点有产品评审，需要我提前整理议程吗？" }
								: null
						}
						onCancelQuote={() => showQuote.set(false)}
						runningTask={() =>
							running()
								? { taskId: "demo-task", text: "正在整理本周邮件摘要", state: "running" }
								: null
						}
						onStopTask={() => {
							running.set(false);
							lastSent.set("已停止运行中的任务");
						}}
						ghostSuggestion={() => (showGhost() ? "帮我总结今天的重要邮件并列出待办" : null)}
						voiceDemoPrompt={() => (voiceDemo() ? "帮我查一下明天上海的天气和穿衣建议" : null)}
					/>

					<If when={lastSent() !== null}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{`最近操作：${lastSent() ?? ""}`}
						</Text>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

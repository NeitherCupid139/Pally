// 画廊里的 ChoiceCard（推荐 / 审批 / 提问卡）活示例。

import { Text, View, signal } from "nsh";
import { DemoBlock, T } from "../../../shared/components/src/kit/kit";
import { space, text } from "../../../shared/components/src/kit/tokens";
import { ChoiceCard } from "../../../shared/components/src/kit/kit-choice-card";

export function ChoiceCardDemo() {
	const recResult = signal<string | null>(null);
	const askResult = signal<string | null>(null);

	return (
		<View style={{ width: "100%", maxWidth: 420, gap: space.x5 }}>
			<DemoBlock title="推荐方案（含备选抽屉）">
				<View style={{ gap: space.x2, width: "100%" }}>
					<ChoiceCard
						title="建议的发布时间"
						options={[
							{
								key: "thu",
								body: "周四上午 10:00 发布 v2.4：避开周五下班前，团队全员在线方便观察监控。",
								short: "周四上午 10:00（推荐）",
								cta: "采用此方案",
							},
							{
								key: "fri",
								body: "周五下午 14:00 发布：给 QA 多留一天回归窗口，但需安排周末值班。",
								short: "周五下午 14:00",
								cta: "改用周五",
							},
							{
								key: "mon",
								body: "下周一上午 09:30 发布：周期更充裕，适合一并合入次要修复。",
								short: "下周一上午 09:30",
								cta: "推迟到下周",
							},
						]}
						onAccept={(opt) => recResult.set(`已采纳：${opt.short}`)}
					/>
					<If when={recResult() !== null}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{recResult() ?? ""}
						</Text>
					</If>
				</View>
			</DemoBlock>

			<DemoBlock title="多题提问（单选 + 多选 + 自定义输入）">
				<View style={{ gap: space.x2, width: "100%" }}>
					<ChoiceCard
						questions={[
							{
								q: "这次出行更偏向哪种节奏？",
								type: "radio",
								options: ["轻松慢逛", "经典打卡", "美食探店"],
							},
							{
								q: "需要帮你提前准备哪些内容？",
								type: "check",
								options: ["交通换乘方案", "每日穿衣建议", "高分餐厅清单"],
							},
						]}
						onSubmitted={(answers, custom) => {
							const count = Object.keys(answers).length + Object.keys(custom).length;
							askResult.set(`已收到 ${count} 项回答`);
						}}
					/>
					<If when={askResult() !== null}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{askResult() ?? ""}
						</Text>
					</If>
				</View>
			</DemoBlock>
		</View>
	);
}

// 画廊里的 CreateAssistantCard 活示例（small 300×300 与 medium 600×300 同屏展示）。

import { CreateAssistantCard } from "../../../shared/components/src/kit/kit-create-assistant";
import { PORTRAITS } from "./AgentFacePortraits";
import { CardSizes } from "./card-size";

export function CreateAssistantCardDemo() {
	return (
		<CardSizes
			render={(size) => (
				<CreateAssistantCard
					size={size}
					portraits={PORTRAITS}
					testID={size === "small" ? "create-assistant-card" : "create-assistant-card-medium"}
				/>
			)}
		/>
	);
}

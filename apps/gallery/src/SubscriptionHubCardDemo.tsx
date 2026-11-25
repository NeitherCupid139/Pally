// 画廊里的 SubscriptionHubCard 活示例（small 300×300 与 medium 600×300 同屏展示）。

import { SubscriptionHubCard } from "../../../shared/components/src/kit/kit-subscription-hub";
import { CardSizes } from "./card-size";

export function SubscriptionHubCardDemo() {
	return (
		<CardSizes
			render={(size) => (
				<SubscriptionHubCard
					size={size}
					testID={
						size === "small"
							? "subscription-hub-card"
							: "subscription-hub-card-medium"
					}
				/>
			)}
		/>
	);
}

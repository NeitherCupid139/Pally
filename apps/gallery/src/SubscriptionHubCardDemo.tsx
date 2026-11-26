// 画廊里的 ConnectAppsCard 活示例（small 300×300 与 medium 600×300 同屏展示）。

import { ConnectAppsCard } from "../../../shared/components/src/kit/kit-subscription-hub";
import { CardSizes } from "./card-size";

export function SubscriptionHubCardDemo() {
	return (
		<CardSizes
			render={(size) => (
				<ConnectAppsCard
					size={size}
					testID={
						size === "small"
							? "connect-apps-card"
							: "connect-apps-card-medium"
					}
				/>
			)}
		/>
	);
}

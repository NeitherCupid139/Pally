// 画廊里的 Boarding Pass 活示例。

import { BoardingPass } from "../../../shared/components/src/kit/kit-boarding";
import { CardSizes } from "./card-size";

export function BoardingPassDemo() {
	return (
		<CardSizes
			render={(size) => (
				<BoardingPass
					size={size}
					testID={size === "small" ? "boarding-pass" : "boarding-pass-medium"}
				/>
			)}
		/>
	);
}

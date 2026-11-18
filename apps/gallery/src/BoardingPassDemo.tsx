// 画廊里的 Boarding Pass 活示例。
//
// 组件本体在 `shared/components/src/kit/kit-boarding.tsx`；这里只放演示状态
// （切换过几次状态、完成过几次值机），不承载任何业务逻辑。

import { Text, View, signal } from "nsh";
import { BoardingPass } from "../../../shared/components/src/kit/kit-boarding";
import { color } from "../../../shared/components/src/kit/tokens";

export function BoardingPassDemo() {
	const checks = signal(0);
	const status = signal("准点");
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<BoardingPass
				testID="boarding-pass"
				onCheckIn={() => checks.set(checks() + 1)}
				onToggleStatus={(late) => status.set(late ? "延误" : "准点")}
			/>
		</View>
	);
}

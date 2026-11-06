// 画廊里的 Boarding Pass 活示例。
//
// 组件本体在 `shared/components/src/kit/kit-boarding.tsx`；这里只放演示状态
// （切换过几次状态、完成过几次值机），不承载任何业务逻辑。

import { Text, View, signal } from "nsh";
import { BoardingPass } from "../../../shared/components/src/kit/kit-boarding";
import { color } from "../../../shared/components/src/kit/tokens";

export function BoardingPassDemo() {
	const checks = signal(0);
	const status = signal("On time");
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<BoardingPass
				testID="boarding-pass"
				onCheckIn={() => checks.set(checks() + 1)}
				onToggleStatus={(late) => status.set(late ? "Delayed" : "On time")}
			/>
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`点右上角徽标切换 On time / Delayed，三个时间只重排变化的数字；Check in 先进入 Checking in 的旋转图标，1.6 秒后变成 Checked in。当前：${status()}，已值机 ${checks()} 次。`}
			</Text>
		</View>
	);
}

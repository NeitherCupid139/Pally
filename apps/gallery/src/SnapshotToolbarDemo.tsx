// 画廊里的 Snapshot Toolbar 活示例。
//
// 组件本体在 `shared/components/src/kit/kit-snapshot.tsx`；这里只放演示状态
// （按了几次 Snap），不承载任何业务逻辑。

import { Text, View, signal } from "nsh";
import { SnapshotToolbar } from "../../../shared/components/src/kit/kit-snapshot";
import { color } from "../../../shared/components/src/kit/tokens";

export function SnapshotToolbarDemo() {
	const snaps = signal(0);
	const mode = signal("Entire Screen");
	return (
		<View style={{ gap: 12, alignSelf: "flex-start", width: "100%" }}>
			<SnapshotToolbar
				onSnap={() => snaps.set(snaps() + 1)}
				onModeChange={(i) => mode.set(["Entire Screen", "Selected Window", "Selected Portion"][i])}
				testID="snapshot-toolbar"
			/>
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`悬停模式看提示；Options 里可开关 Timer / Cursor / Thumbnail；Snap 会变形为 Snapped! 并在 1.6 秒后复原。当前：${mode()}，已按 ${snaps()} 次。`}
			</Text>
		</View>
	);
}

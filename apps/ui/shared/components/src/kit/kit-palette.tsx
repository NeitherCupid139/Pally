// PaletteCard —— 历史围栏兼容薄层（画廊与 A2UI 已移除独立调色盘卡片）：
// 聊天历史若遇到旧版 ```palette 围栏，统一降级渲染为纯白 VaultCard（带色点键值列表，点按复制 hex）。

import { VaultCard } from "./kit-vault";
import { type WidgetSizeInput } from "./kit-widget";

export interface PaletteColor {
	hex: string;
	name?: string;
	usage?: string;
}

export interface PaletteCardProps {
	name: string;
	theme?: string;
	colors: PaletteColor[];
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export function PaletteCard(props: PaletteCardProps) {
	return (
		<VaultCard
			variant="kv"
			title={props.name}
			badge={props.theme ?? `${props.colors.length} 色`}
			entries={props.colors.map((c) => ({
				key: c.name ?? c.usage ?? c.hex,
				value: c.hex,
				dot: c.hex,
			}))}
			note="点击色值行即可复制 Hex"
			size={props.size}
			width={props.width}
			testID={props.testID ?? "palette-card"}
		/>
	);
}

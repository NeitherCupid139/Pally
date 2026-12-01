// ConvertCard —— 单位换算卡：由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```convert 围栏，见 `shared/ui/src/card-directive.ts`）：
// 换算值是生成型内容，组件支持点击下卡单位胶囊动态切换多个目标单位，
// 点击中央圆钮可翻转上下对照。

import { signal } from "nsgo";
import { SwapCard, swapBadgeColor } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

export interface ConvertCardProps {
	/** 原值（180）。 */
	value: number;
	/** 原单位（「磅」）。 */
	unit: string;
	/** 换算目标 1–8 个（解析层保证）。 */
	items: { unit: string; value: number }[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 数值显示：整数原样、小数去掉尾零（81.60 → 81.6）。 */
function num(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (Number.isInteger(n)) return `${n}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	const [int, dec] = `${Number(n.toFixed(2))}`.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

function unitSymbol(unit: string): string {
	const u = unit.trim();
	return u.slice(0, 1) || "U";
}

export function ConvertCard(props: ConvertCardProps) {
	const targetIdx = signal(0);
	const items = props.items.length > 0 ? props.items : [{ unit: "—", value: 0 }];
	const active = () => items[targetIdx() % items.length]!;
	const nextTarget = () => targetIdx.update((i) => (i + 1) % items.length);

	return (
		<SwapCard
			testID={props.testID ?? "convert-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`单位换算 ${num(props.value)} ${props.unit}，换算 ${items.length} 个单位`}
			from={() => ({
				label: "原值",
				value: num(props.value),
				subtitle: props.note ?? `共 ${items.length} 个目标单位`,
				badge: {
					code: props.unit,
					symbol: unitSymbol(props.unit),
					bg: "#2563EB",
				},
			})}
			to={() => {
				const cur = active();
				const ratio = props.value !== 0 ? cur.value / props.value : 0;
				return {
					label: items.length > 1 ? `换算结果 (${(targetIdx() % items.length) + 1}/${items.length})` : "换算结果",
					value: num(cur.value),
					subtitle:
						ratio > 0
							? `1 ${props.unit} ≈ ${Number(ratio.toFixed(4))} ${cur.unit}`
							: cur.unit,
					badge: {
						code: cur.unit,
						symbol: unitSymbol(cur.unit),
						bg: swapBadgeColor(cur.unit),
					},
					onBadgePress: items.length > 1 ? nextTarget : undefined,
					badgeCount: items.length,
				};
			}}
		/>
	);
}

// UnitPriceCard —— 单价比价卡：几件商品的总价与规格，按各自规格折算单位价。
//
// 数据由调用方给（任务结果里的 ```unitprice 围栏，见 `shared/ui/src/card-directive.ts`）：
// 商品名 / 总价 / 规格（数量 + 单位）只来自用户原话或工具结果；**单位价、排序与
// 「最划算」不进围栏**——本组件在渲染时按 price / qty 折算，模型不写「每克多少钱」。
//
// 比价只在**同一单位**内成立（500 g 与 1 瓶没有可比性），所以最划算标记按单位分组
// 计算，跨单位的行不参与排名。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface UnitPriceItem {
	/** 商品名（「有机牛奶」）。 */
	name: string;
	/** 总价（> 0；货币符号随 props.currency）。 */
	price: number;
	/** 规格数量（> 0；500 表示 500 g / 500 ml / 500 支）。 */
	qty: number;
	/** 规格单位（「g」「ml」「支」）；缺省按「件」。 */
	unit?: string;
}

export interface UnitPriceCardProps {
	/** 比价主题（「超市这几样哪个划算」）。 */
	title?: string;
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string;
	/** 商品 2–8 件（解析层保证）。 */
	items: UnitPriceItem[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 一行比价结果（纯函数，复制文本与测试共用）。 */
export interface UnitPriceRow {
	/** 商品名。 */
	name: string;
	/** 总价。 */
	price: number;
	/** 规格数量。 */
	qty: number;
	/** 规格单位（缺省「件」）。 */
	unit: string;
	/** 单位价 = 总价 / 规格数量。 */
	per: number;
	/** 是否是**同一单位内**最便宜的一行。 */
	best: boolean;
}

/** 金额显示：整数去尾巴、小数留 2 位（同复制文本 money 的口径）。 */
function amount(n: number): string {
	if (Number.isInteger(n)) return String(n);
	return String(Math.round(n * 100) / 100);
}

/** 单位价折算与分组排名（纯函数）：按单位分组，组内最低价标最划算。 */
export function unitPriceRows(items: UnitPriceItem[]): UnitPriceRow[] {
	const rows: UnitPriceRow[] = items.map((item) => ({
		name: item.name,
		price: item.price,
		qty: item.qty,
		unit: item.unit ?? "件",
		per: item.price / item.qty,
		best: false,
	}));
	// 组内最低价：同单位才可比，跨单位不参与排名。
	const minByUnit = new Map<string, number>();
	for (const row of rows) {
		const seen = minByUnit.get(row.unit);
		if (seen === undefined || row.per < seen) minByUnit.set(row.unit, row.per);
	}
	for (const row of rows) {
		row.best = Math.abs(row.per - (minByUnit.get(row.unit) ?? row.per)) < 1e-9;
	}
	return rows;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function UnitPriceCard(props: UnitPriceCardProps) {
	const cur = props.currency ? `${props.currency} ` : "";
	// 展示顺序：单位按首次出现排，组内按单位价升序——最划算的排最上面，
	// 与「最划算」标记互证（纯函数 unitPriceRows 保持输入顺序，复制文本口径不变）。
	const sortedRows = (() => {
		const rows = unitPriceRows(props.items);
		const groupOrder = Array.from(new Set(rows.map((r) => r.unit)));
		return [...rows].sort(
			(a, b) => groupOrder.indexOf(a.unit) - groupOrder.indexOf(b.unit) || a.per - b.per,
		);
	})();
	const units = Array.from(new Set(sortedRows.map((r) => r.unit)));
	return (
		<View
			testID={props.testID ?? "unitprice-card"}
			role="group"
			accessibilityLabel={`比价 ${props.title ?? ""}，共 ${sortedRows.length} 件商品，单位价由界面按规格折算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 件数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="scale" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "比价"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${sortedRows.length} 件商品 · 单位价由界面按规格折算`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`${units.length} 种规格`}
					</Text>
				</View>
			</View>

			{/* 商品行：按单位价从低到高排（跨单位不混排，组内排序） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				{sortedRows.map((row) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 10,
							borderRadius: 14,
							paddingHorizontal: 12,
							paddingVertical: 9,
							backgroundColor: row.best ? T.accentSoft : T.surfaceSecondary,
						}}
					>
						<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
								<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1 }}>
									{row.name}
								</Text>
								{row.best ? (
									<View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: T.accent, flexShrink: 0 }}>
										<Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "600", color: T.accentFg }}>
											最划算
										</Text>
									</View>
								) : null}
							</View>
							<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
								{`${cur}${amount(row.price)} / ${amount(row.qty)}${row.unit}`}
							</Text>
						</View>
						<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
							<Text style={{ ...NUM, fontSize: 15, lineHeight: 19, fontWeight: "700", color: row.best ? T.accentSoftFg : T.foreground }}>
								{`${cur}${amount(Math.round(row.per * 10000) / 10000)}`}
							</Text>
							<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
								{`每 ${row.unit}`}
							</Text>
						</View>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="scale" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

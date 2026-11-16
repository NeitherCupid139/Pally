// FxCard —— 汇率换算卡：货币对 + 金额换算 + 参考汇率。
//
// 数据由调用方给（任务结果里的 ```fx 围栏，见 `shared/ui/src/card-directive.ts`）：
// 模型只写请求形状（货币对 + 金额），汇率数值由 CLI 取 ECB 参考汇率补全
// （`apps/cli/src/fx.rs`），组件只排版，不做二次换算、不补汇率。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface FxCardProps {
	/** 源货币 ISO 代码（USD）。 */
	from: string;
	/** 目标货币 ISO 代码（CNY）。 */
	to: string;
	/** 换算金额。 */
	amount: number;
	/** 换算结果。 */
	converted: number;
	/** 1 源货币兑目标货币的汇率。 */
	rate: number;
	/** 汇率日期（ECB 发布日；缺省不显示）。 */
	date?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const CODE: TextStyle = {
	fontSize: 13,
	lineHeight: 18,
	fontWeight: "700",
	letterSpacing: 0.6,
};

const BIG: TextStyle = {
	fontSize: 32,
	lineHeight: 40,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -0.5,
	numberOfLines: 1,
};

const META: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontVariant: ["tabular-nums"],
};

/** 金额显示：整数去掉小数尾巴，小数留 2 位；超大数加千分位。 */
function money(n: number): string {
	const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 汇率显示：恒留 4 位有效小数（ECB 参考汇率就是 4 位）。 */
function rateText(n: number): string {
	return n.toFixed(4);
}

export function FxCard(props: FxCardProps) {
	return (
		<View
			testID={props.testID ?? "fx-card"}
			role="group"
			accessibilityLabel={`汇率 ${props.from} 兑 ${props.to}，${money(props.amount)} 兑换 ${money(props.converted)}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：货币对 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="circle-dollar-sign" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
					<Text style={{ ...CODE, color: T.foreground }}>{props.from}</Text>
					<Icons name="arrow-right" size={13} color={T.muted} />
					<Text style={{ ...CODE, color: T.accentSoftFg }}>{props.to}</Text>
				</View>
				<If when={!!props.date}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.surfaceSecondary, flexShrink: 0 }}>
						<Text style={{ ...META, color: T.muted }}>{props.date}</Text>
					</View>
				</If>
			</View>

			{/* 换算结果：大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
				<Text style={{ ...BIG, color: T.foreground }} adjustsFontSizeToFit>
					{money(props.converted)}
				</Text>
				<Text style={{ fontSize: 12.5, lineHeight: 18, fontVariant: ["tabular-nums"], color: T.muted, paddingTop: 2 }}>
					{`${money(props.amount)} ${props.from} · 按参考汇率折算`}
				</Text>
			</View>

			{/* 脚：单位汇率 + 来源 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Icons name="globe" size={12} color={T.muted} />
					<Text style={{ ...META, color: T.muted, flex: 1, minWidth: 0 , numberOfLines: 1}}>
						{`1 ${props.from} = ${rateText(props.rate)} ${props.to} · 欧洲央行参考汇率`}
					</Text>
				</View>
			</View>
		</View>
	);
}

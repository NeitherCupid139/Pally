// FxCard —— 汇率换算卡：货币对 + 金额换算 + 参考汇率。
//
// 数据由调用方给（任务结果里的 ```fx 围栏，见 `shared/ui/src/card-directive.ts`）：
// 模型只写请求形状（货币对 + 金额），汇率数值由 CLI 取 ECB 参考汇率补全
// （`apps/cli/src/fx.rs`），组件只排版，不做二次换算、不补汇率。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色汇率牌：固定深色卡，换算结果做唯一读数，货币对缩成小字；
//   2 兑换票：白色票面，源 / 目标两行夹一个圆形箭头，虚线接汇率；
//   3 双栏：白色卡，结果占左栏、汇率与参考日占右栏，一条细竖线分隔。

import { Text, View, type TextStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type FxVariant = 1 | 2 | 3;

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
	/** 设计档：1 深色汇率牌（默认）/ 2 兑换票 / 3 双栏。 */
	variant?: FxVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";

const CODE: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "700",
	letterSpacing: 1.2,
};

const NUM: TextStyle = {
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
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `汇率 ${props.from} 兑 ${props.to}，${money(props.amount)} 兑换 ${money(props.converted)}`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "fx-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						EXCHANGE
					</Text>
					<View style={{ flex: 1 }} />
					<If when={!!props.date}>
						<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{props.date}</Text>
					</If>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingTop: 12 }}>
					<Text style={{ ...CODE, color: T.muted }}>{props.from}</Text>
					<Text style={{ ...NUM, fontSize: 22, lineHeight: 28, fontWeight: "600", color: T.muted }}>{money(props.amount)}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
					<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
					<View
						style={{
							width: 26,
							height: 26,
							borderRadius: 13,
							backgroundColor: T.accentSoft,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<View style={{ transform: [{ rotate: "90deg" }] }}>
							<Icons name="arrow-right" size={13} color={T.accentSoftFg} />
						</View>
					</View>
					<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
					<Text style={{ ...CODE, color: T.accentSoftFg }}>{props.to}</Text>
					<Text
						style={{
							...NUM,
							fontSize: 30,
							lineHeight: 36,
							fontWeight: "700",
							letterSpacing: -0.8,
							color: T.foreground,
						}}
					>
						{money(props.converted)}
					</Text>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 16, marginBottom: 10 }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontFamily: MONO, fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{`1 ${props.from} = ${rateText(props.rate)} ${props.to}`}
					</Text>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted }}>欧洲央行参考汇率</Text>
				</View>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "fx-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Text style={{ ...CODE, fontSize: 10, color: T.muted }}>{props.from}</Text>
					<Icons name="arrow-right" size={11} color={T.muted} />
					<Text style={{ ...CODE, fontSize: 10, color: T.foreground }}>{props.to}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 16, paddingTop: 10 }}>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text
							style={{
								...NUM,
								fontSize: 42,
								lineHeight: 46,
								fontWeight: "600",
								letterSpacing: -2,
								color: T.foreground,
							}}
							adjustsFontSizeToFit
						>
							{money(props.converted)}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>
							{`${money(props.amount)} ${props.from} · 按参考汇率折算`}
						</Text>
					</View>

					<View
						style={{
							alignItems: "flex-end",
							gap: 6,
							paddingLeft: 14,
							borderLeftWidth: 1,
							borderLeftColor: T.surfaceSeparator,
							flexShrink: 0,
						}}
					>
						<View style={{ alignItems: "flex-end" }}>
							<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>1 {props.from}</Text>
							<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{rateText(props.rate)}
							</Text>
						</View>
						<If when={!!props.date}>
							<View style={{ alignItems: "flex-end" }}>
								<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>参考日</Text>
								<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 14, color: T.foreground }}>{props.date}</Text>
							</View>
						</If>
					</View>
				</View>

				<View style={{ height: 1, marginTop: 16, marginBottom: 9, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Icons name="globe" size={11} color={T.muted} />
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						欧洲央行参考汇率 · 数据仅做参考
					</Text>
				</View>
			</View>
		);
	}

	// 1 · 深色汇率牌
	return (
		<View
			testID={props.testID ?? "fx-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				padding: 24,
				borderRadius: 24,
				backgroundColor: INK,
				boxShadow: DARK_SHADOW,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<Text style={{ ...CODE, color: INK_MUTED }}>{props.from}</Text>
				<Icons name="arrow-right" size={11} color={INK_FAINT} />
				<Text style={{ ...CODE, color: INK_FG }}>{props.to}</Text>
				<View style={{ flex: 1 }} />
				<If when={!!props.date}>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT }}>{props.date}</Text>
				</If>
			</View>

			<Text
				style={{
					...NUM,
					fontSize: 44,
					lineHeight: 50,
					fontWeight: "600",
					letterSpacing: -2,
					color: INK_FG,
					paddingTop: 12,
				}}
				adjustsFontSizeToFit
			>
				{money(props.converted)}
			</Text>
			<Text style={{ fontFamily: MONO, fontSize: 10.5, lineHeight: 15, color: INK_MUTED }}>
				{`${money(props.amount)} ${props.from} → ${props.to}`}
			</Text>

			<View style={{ height: 1, marginTop: 20, marginBottom: 10, backgroundColor: INK_LINE }} />
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: INK_MUTED, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{`1 ${props.from} = ${rateText(props.rate)} ${props.to}`}
				</Text>
				<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT, numberOfLines: 1 }}>ECB</Text>
			</View>
		</View>
	);
}

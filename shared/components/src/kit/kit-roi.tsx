// RoiCard —— 回本与回报卡：这笔投入按每月净赚多少，多久回本。
//
// 数据由调用方给（任务结果里的 ```roi 围栏，见 `shared/ui/src/card-directive.ts`）：
// 投入与每月净收益来自用户原话；**回本月份与各年回报率不进围栏**——本组件
// 在渲染时算，模型不写「三年回本」。
//
// 口径：回本 = 投入 ÷ 每月净收益（线性、不计复利与增长）；n 年回报率 =
// (月净收益 × 12n − 投入) ÷ 投入。净收益为负或为零时算不出回本，整卡拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface RoiCardProps {
	/** 标题（「开个小店」）。 */
	title?: string;
	/** 一次性投入（元，1–1e9）。 */
	invest: number;
	/** 每月净收益（元，> 0）。 */
	monthlyProfit: number;
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数去尾巴、小数留两位、千分位（QuickJS 没有 Intl）。 */
function moneyText(n: number): string {
	const r = round2(n);
	const fixed = Number.isInteger(r) ? `${r}` : r.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

export interface RoiMilestone {
	/** 年数（1 / 2 / 3）。 */
	years: number;
	/** 累计净收益（元）。 */
	profit: number;
	/** 相对投入的回报率（%，保留一位小数）。 */
	roiPct: number;
}

export interface RoiReport {
	/** 回本月数（保留一位小数；超过 120 个月时仍返回原值）。 */
	paybackMonths: number;
	/** 回本展示文案。 */
	paybackText: string;
	/** 1 / 2 / 3 年的回报。 */
	milestones: RoiMilestone[];
}

/** 回本推算（纯函数，复制文本与测试共用）。 */
export function roiReport(invest: number, monthlyProfit: number): RoiReport | null {
	if (typeof invest !== "number" || !(invest >= 1) || invest > 1_000_000_000) return null;
	if (typeof monthlyProfit !== "number" || !(monthlyProfit > 0) || monthlyProfit > 1_000_000_000) return null;
	const months = invest / monthlyProfit;
	const paybackText =
		months < 1 ? "不到 1 个月" : months >= 120 ? "10 年以上" : `${round1(months)} 个月`;
	const milestones: RoiMilestone[] = [1, 2, 3].map((years) => {
		const profit = monthlyProfit * 12 * years;
		return { years, profit, roiPct: round1(((profit - invest) / invest) * 100) };
	});
	return { paybackMonths: round1(months), paybackText, milestones };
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

export function RoiCard(props: RoiCardProps) {
	const currency = props.currency ?? "¥";
	const r = roiReport(props.invest, props.monthlyProfit);
	return (
		<View
			testID={props.testID ?? "roi-card"}
			role="group"
			accessibilityLabel={
				r
					? `投入 ${moneyText(props.invest)} 元，每月净赚 ${moneyText(props.monthlyProfit)} 元，约 ${r.paybackText}回本`
					: "投入或月净收益不符合范围"
			}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 输入 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="trending-up" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "回本估算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`投入 ${currency}${moneyText(props.invest)} · 月净赚 ${currency}${moneyText(props.monthlyProfit)}`}
					</Text>
				</View>
			</View>

			{/* 主行：回本时间 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>回本时间</Text>
					<Text style={{ ...NUM, fontSize: 30, lineHeight: 36, fontWeight: "700", color: T.accentSoftFg }}>
						{r ? r.paybackText : "—"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r ? `按每月净赚 ${currency}${moneyText(props.monthlyProfit)} 线性推算` : "投入或月净收益不符合范围"}
					</Text>
				</View>
			</View>

			{/* 明细：1 / 2 / 3 年 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 2 }}>
				<View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4 }}>
					<Text style={{ flex: 1, fontSize: 11, lineHeight: 15, color: T.muted }}>累计</Text>
					<Text style={{ ...NUM, width: 92, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>净收益</Text>
					<Text style={{ ...NUM, width: 64, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>回报率</Text>
				</View>
				<Each of={r?.milestones ?? []} key={(m) => m.years}>
					{(m) => (
						<View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 6 }}>
							<Text style={{ flex: 1, fontSize: 12.5, lineHeight: 17, color: T.foreground }}>{`${m().years} 年`}</Text>
							<Text style={{ ...NUM, width: 92, textAlign: "right", fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{`${currency}${moneyText(m().profit)}`}
							</Text>
							<View style={{ width: 64, alignItems: "flex-end" }}>
								<View
									style={{
										borderRadius: 6,
										paddingHorizontal: 6,
										paddingVertical: 2,
										backgroundColor: m().roiPct >= 0 ? T.successSoft : T.dangerSoft,
									}}
								>
									<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: m().roiPct >= 0 ? T.successSoftFg : T.dangerSoftFg }}>
										{`${m().roiPct >= 0 ? "+" : ""}${m().roiPct}%`}
									</Text>
								</View>
							</View>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="trending-up" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 3 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
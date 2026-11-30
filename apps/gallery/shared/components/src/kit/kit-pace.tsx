// PaceCard —— 跑步配速卡：距离与用时 → 配速、速度、完赛时间预测。
//
// 数据由调用方给（任务结果里的 ```pace 围栏，见 `shared/ui/src/card-directive.ts`）：
// 距离（km）与用时（秒）来自用户原话；**配速 / 速度 / 预测完赛时间不进围栏**——
// 本组件在渲染时算，模型不写「配速 5 分 30 秒」。
//
// 完赛预测用 Riegel 公式 T2 = T1 × (D2/D1)^1.06（公认的经验指数），预测的三个
// 距离（5K / 10K / 半马）是**与用户所跑距离不同的固定目标距离**——界面明示是预测。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface PaceCardProps {
	/** 标题（「今天的 10 公里」）。 */
	title?: string;
	/** 距离（km，> 0）。 */
	distanceKm: number;
	/** 用时（秒，> 0）。 */
	durationSec: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 配速与预测（纯函数，复制文本与测试共用）。 */
export interface PaceReport {
	/** 每公里用时（秒）。 */
	paceSecPerKm: number;
	/** 配速文本（「5'30"」）。 */
	paceText: string;
	/** 平均速度（km/h）。 */
	speedKmh: number;
	/** 总用时文本（「42'10"」或「1:02:10"」）。 */
	durationText: string;
	/** 完赛预测：Riegel 公式按目标距离外推。 */
	predictions: { label: string; distanceKm: number; text: string }[];
}

const pad2 = (n: number) => `${n < 10 ? "0" : ""}${n}`;

/** 秒 → 「5'30"」（超过一小时走「1:02:10」）。 */
export function paceText(sec: number): string {
	const total = Math.round(sec);
	if (total < 3600) return `${Math.floor(total / 60)}'${pad2(total % 60)}"`;
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	return `${h}:${pad2(m)}:${pad2(total % 60)}`;
}

/** 配速与完赛预测（纯函数）。 */
export function paceReport(distanceKm: number, durationSec: number): PaceReport {
	const paceSecPerKm = durationSec / distanceKm;
	const speedKmh = distanceKm / (durationSec / 3600);
	const targets = [
		{ label: "5 公里", distanceKm: 5 },
		{ label: "10 公里", distanceKm: 10 },
		{ label: "半程马拉松", distanceKm: 21.0975 },
	];
	return {
		paceSecPerKm,
		paceText: paceText(paceSecPerKm),
		speedKmh,
		durationText: paceText(durationSec),
		predictions: targets
			.filter((t) => Math.abs(t.distanceKm - distanceKm) > 0.5)
			.map((t) => ({
				label: t.label,
				distanceKm: t.distanceKm,
				// Riegel：T2 = T1 × (D2/D1)^1.06
				text: paceText(durationSec * Math.pow(t.distanceKm / distanceKm, 1.06)),
			})),
	};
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

export function PaceCard(props: PaceCardProps) {
	const r = paceReport(props.distanceKm, props.durationSec);
	return (
		<View
			testID={props.testID ?? "pace-card"}
			role="group"
			accessibilityLabel={`配速 ${props.distanceKm} 公里用时 ${r.durationText}，配速每公里 ${r.paceText}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 距离 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="activity" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "配速"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.distanceKm} 公里 · 用时 ${r.durationText}`}
					</Text>
				</View>
			</View>

			{/* 主行：配速 + 速度 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每公里配速</Text>
						<Text style={{ ...NUM, fontSize: 30, lineHeight: 36, fontWeight: "700", color: T.accentSoftFg }}>
							{r.paceText}
						</Text>
					</View>
					<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>平均速度</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "600", color: T.accentSoftFg }}>
							{`${Math.round(r.speedKmh * 10) / 10} km/h`}
						</Text>
					</View>
				</View>
			</View>

			{/* 完赛预测 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				{r.predictions.map((p) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 10,
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 7,
							backgroundColor: T.surfaceSecondary,
						}}
					>
						<Text style={{ fontSize: 12.5, lineHeight: 17, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{`预测 ${p.label}`}
						</Text>
						<Text style={{ ...NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
							{p.text}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="activity" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

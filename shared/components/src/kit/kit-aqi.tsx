// AqiCard —— 空气质量卡：地点 / AQI 数值 / 污染物浓度进围栏（用户原话或工具
// 结果，天气卡先例的补充——天气卡不含空气质量），**分级 / 颜色 / 建议不进
// 围栏**——UI 按 HJ 633 六档口径映射，模型不写。
//
// 数据由调用方给（任务结果里的 ```aqi 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（aqiBand，导出给 card-text 的确定性转写共用）：
//   AQI 六档：0–50 优 / 51–100 良 / 101–150 轻度 / 151–200 中度 / 201–300 重度 /
//   301–500 严重；颜色与建议按标准分级文案，浓度只展示用户 / 工具给的数值。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface AqiCardProps {
	/** 地点名（「上海」）。 */
	place: string;
	/** AQI 数值（0–500）。 */
	aqi: number;
	/** 各污染物浓度（μg/m³；CO 是 mg/m³）。只展示给了的。 */
	pm25?: number;
	pm10?: number;
	o3?: number;
	no2?: number;
	so2?: number;
	co?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface AqiBand {
	/** 档名（「良」）。 */
	level: string;
	/** 分级色（HJ 633 绿 / 黄 / 橙 / 红 / 紫 / 褐红）。 */
	color: string;
	/** 人群建议一句话。 */
	advice: string;
	/** 档位序号 0..5（色带上的位置）。 */
	index: number;
}

const BANDS: { max: number; level: string; color: string; advice: string }[] = [
	{ max: 50, level: "优", color: "#00B25C", advice: "空气令人满意，各类人群可正常活动" },
	{ max: 100, level: "良", color: "#E7C832", advice: "空气质量可接受，极少数敏感人群应减少户外活动" },
	{ max: 150, level: "轻度污染", color: "#FF7E00", advice: "儿童、老人及心脏病患者应减少长时间户外锻炼" },
	{ max: 200, level: "中度污染", color: "#F2222E", advice: "儿童、老人及心脏病患者避免长时间高强度户外锻炼" },
	{ max: 300, level: "重度污染", color: "#8F3F97", advice: "心脏病和肺病患者症状显著加剧，应减少户外活动" },
	{ max: 500, level: "严重污染", color: "#7E1E23", advice: "健康人群运动耐受力降低，应避免户外活动" },
];

/** 分级映射：导出给转写层共用，界面与复制文本同一口径。 */
export function aqiBand(aqi: number): AqiBand {
	const band = BANDS.find((b) => aqi <= b.max) ?? BANDS[BANDS.length - 1];
	return {
		level: band.level,
		color: band.color,
		advice: band.advice,
		index: BANDS.indexOf(band),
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

const POLLUTANTS: { key: keyof AqiCardProps; label: string }[] = [
	{ key: "pm25", label: "PM2.5" },
	{ key: "pm10", label: "PM10" },
	{ key: "o3", label: "臭氧 O₃" },
	{ key: "no2", label: "二氧化氮" },
	{ key: "so2", label: "二氧化硫" },
	{ key: "co", label: "一氧化碳" },
];

export function AqiCard(props: AqiCardProps) {
	const band = aqiBand(props.aqi);
	const rows = POLLUTANTS.filter((p) => typeof props[p.key] === "number");
	return (
		<View
			testID={props.testID ?? "aqi-card"}
			role="group"
			accessibilityLabel={`空气质量 ${props.place} AQI ${props.aqi}，分级与建议由界面按六档口径映射`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：地点 + 档名 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="haze" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.place}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						空气质量指数 · AQI
					</Text>
				</View>
			</View>

			{/* 主行：大数值 + 档名徽章 */}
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
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{props.aqi}
					</Text>
					<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
						<View style={{ flexDirection: "row" }}>
							<View style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: band.color }}>
								<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: "#fff" }}>
									{band.level}
								</Text>
							</View>
						</View>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.accentSoftFg, numberOfLines: 2 }}>
							{band.advice}
						</Text>
					</View>
				</View>
			</View>

			{/* 六档色带 + 当档刻度 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ flexDirection: "row", gap: 2 }}>
					{BANDS.map((b) => (
						<View
							style={{
								flex: 1,
								height: 6,
								borderRadius: 3,
								backgroundColor: b.color,
								opacity: BANDS.indexOf(b) === band.index ? 1 : 0.28,
							}}
						/>
					))}
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 5 }}>
					<Text style={{ fontSize: 10, lineHeight: 13, color: T.muted }}>0</Text>
					<Text style={{ fontSize: 10, lineHeight: 13, color: T.muted }}>500</Text>
				</View>
			</View>

			{/* 污染物浓度（只展示给了的） */}
			<If when={rows.length > 0}>
				<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
					{rows.map((p) => (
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
							<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{p.label}
							</Text>
							<Text style={{ ...NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
								{`${props[p.key] as number} ${p.key === "co" ? "mg/m³" : "μg/m³"}`}
							</Text>
						</View>
					))}
				</View>
			</If>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="haze" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

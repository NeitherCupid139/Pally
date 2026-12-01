// AqiCard —— 空气质量卡：由 GaugeCard 精密弧形仪表盘原型派生。
//
// 数据由调用方给（任务结果里的 ```aqi 围栏，见 `shared/ui/src/card-directive.ts`）：
// AQI 与污染物浓度进围栏，HJ 633 六档分级、颜色与建议由本组件确定性映射。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import { GaugeCard, type GaugeSegment } from "./kit-gauge";
import { widgetAlpha, type WidgetSizeInput } from "./kit-widget";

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

const BANDS: { max: number; level: string; color: string; advice: string; range: string }[] = [
	{ max: 50, level: "优", color: "#00B25C", advice: "空气令人满意，各类人群可正常活动", range: "0–50" },
	{ max: 100, level: "良", color: "#E7C832", advice: "空气质量可接受，极少数敏感人群应减少户外活动", range: "51–100" },
	{ max: 150, level: "轻度污染", color: "#FF7E00", advice: "儿童、老人及心脏病患者应减少长时间户外锻炼", range: "101–150" },
	{ max: 200, level: "中度污染", color: "#F2222E", advice: "儿童、老人及心脏病患者避免长时间高强度户外锻炼", range: "151–200" },
	{ max: 300, level: "重度污染", color: "#8F3F97", advice: "心脏病和肺病患者症状显著加剧，应减少户外活动", range: "201–300" },
	{ max: 500, level: "严重污染", color: "#7E1E23", advice: "健康人群运动耐受力降低，应避免户外活动", range: "301–500" },
];

/** 分级映射：导出给转写层共用，界面与复制文本同一口径。 */
export function aqiBand(aqi: number): AqiBand {
	const band = BANDS.find((b) => aqi <= b.max) ?? BANDS[BANDS.length - 1]!;
	return {
		level: band.level,
		color: band.color,
		advice: band.advice,
		index: BANDS.indexOf(band),
	};
}

const POLLUTANTS: { key: keyof AqiCardProps; label: string; unit: string }[] = [
	{ key: "pm25", label: "PM2.5", unit: "μg" },
	{ key: "pm10", label: "PM10", unit: "μg" },
	{ key: "o3", label: "O₃", unit: "μg" },
	{ key: "no2", label: "NO₂", unit: "μg" },
	{ key: "so2", label: "SO₂", unit: "μg" },
	{ key: "co", label: "CO", unit: "mg" },
];

const AQI_SEGMENTS: GaugeSegment[] = BANDS.map((b) => ({
	weight: 1,
	color: b.color,
	label: b.level,
	range: b.range,
}));

export function AqiCard(props: AqiCardProps) {
	const band = aqiBand(props.aqi);
	const rows = POLLUTANTS.filter((p) => typeof props[p.key] === "number");
	// 6 等分弧线映射到 0..500 的档位内插位置
	const prevMax = band.index === 0 ? 0 : BANDS[band.index - 1]!.max;
	const curMax = BANDS[band.index]!.max;
	const inBand = Math.min(1, Math.max(0, (props.aqi - prevMax) / Math.max(1, curMax - prevMax)));
	const pos = (band.index + inBand) / BANDS.length;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.08);

	const metrics =
		rows.length > 0
			? rows.slice(0, 3).map((p) => ({
					label: p.label,
					value: `${props[p.key] as number}`,
					unit: p.unit,
				}))
			: [
					{ label: "等级", value: band.level },
					{ label: "口径", value: "HJ 633" },
					{ label: "上限", value: "500" },
				];

	return (
		<GaugeCard
			testID={props.testID ?? "aqi-card"}
			size={props.size}
			width={props.width}
			title={props.place}
			valueText={`${props.aqi}`}
			unit="AQI"
			subtitle="空气质量指数"
			position={pos}
			segments={AQI_SEGMENTS}
			activeIndex={band.index}
			minLabel="0"
			maxLabel="500"
			note={props.note ?? "按中国环境空气质量指数 HJ 633 分级"}
			accessibilityLabel={`空气质量 ${props.place} AQI ${props.aqi}，分级与建议由界面按六档口径映射`}
			metrics={metrics}
			aside={() => (
				<View style={{ gap: 10 }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 12,
							paddingVertical: 12,
							paddingLeft: 10,
							paddingRight: 14,
							borderRadius: 12,
							backgroundColor: widgetAlpha(band.color, tintAlpha()),
						}}
					>
						<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: band.color }} />
						<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
							<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{`出行建议 · ${band.level}`}
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, numberOfLines: 3 }}>
								{band.advice}
							</Text>
						</View>
					</View>
				</View>
			)}
		/>
	);
}

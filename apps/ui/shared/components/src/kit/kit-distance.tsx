// DistanceCard —— 两地直线距离卡：经纬度 → 大圆距离。
//
// 数据由调用方给（任务结果里的 ```distance 围栏，见 `shared/ui/src/card-directive.ts`）：
// 两个地名与经纬度是常识参数（同 sun 卡 / worldclock 卡的 offset 口径，或来自
// 地图工具结果）；**距离不进围栏**——本组件在渲染时按 haversine 球面公式推算，
// 模型不写「约 1200 公里」。
//
// 口径：地球半径取 6371 km（IAU 平均半径）；距离展示 km（< 10 km 给 m）；
// 只算直线（大圆）距离，不估公路里程——脚注明示。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** haversine 大圆距离（km；纯函数，复制文本与测试共用）。 */
export function haversineKm(
	from: { lat: number; lng: number },
	to: { lat: number; lng: number },
): number {
	const R = 6371;
	const rad = Math.PI / 180;
	const dLat = (to.lat - from.lat) * rad;
	const dLng = (to.lng - from.lng) * rad;
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface DistanceReport {
	/** 直线距离（km，保留语义精度：< 10 km 三位小数内，其余 1 位小数内）。 */
	km: number;
	/** 距离展示文本（「1,204.3 公里」/「820 米」）。 */
	distanceText: string;
	/** 方位（「东北」，两点半球粗判；同点给「同一点」）。 */
	bearingText: string;
}

/** 千分位分组（同 card-text 的 money 口径；QuickJS 没有 Intl）。 */
function group(intPart: string): string {
	return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 距离展示：km < 1 → 米，< 10 → 2 位小数，其余 1 位小数 + 千分位。 */
function distanceTextOf(km: number): string {
	if (km < 1) return `${Math.round(km * 1000)} 米`;
	if (km < 10) {
		const r = Math.round(km * 100) / 100;
		return `${group(String(Math.floor(r)))}${r % 1 === 0 ? "" : String(r % 1).slice(1).replace(/0$/, "")} 公里`;
	}
	const r = Math.round(km * 10) / 10;
	const int = Math.floor(r);
	const dec = r % 1 === 0 ? "" : String(Math.round((r - int) * 10)).slice(0, 1);
	return `${group(String(int))}${dec ? `.${dec}` : ""} 公里`;
}

/** 距离与方位推算（纯函数）。 */
export function distanceReport(
	from: { lat: number; lng: number; name?: string },
	to: { lat: number; lng: number; name?: string },
): DistanceReport | null {
	for (const p of [from, to]) {
		if (!p || typeof p.lat !== "number" || typeof p.lng !== "number") return null;
		if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return null;
		if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) return null;
	}
	const km = haversineKm(from, to);
	const distanceText = distanceTextOf(km);
	// 方位：八向粗判（N/E/S/W 的中间向）。同点（< 1 m）不判方位。
	const dx = to.lng - from.lng;
	const dy = to.lat - from.lat;
	const bearingText =
		Math.abs(dx) < 1e-7 && Math.abs(dy) < 1e-7
			? "同一点"
			: [
					dy > 0 ? "北" : "南",
					Math.abs(dx) > Math.abs(dy) * 0.5 ? (dx > 0 ? "东" : "西") : "",
				].join("");
	return { km, distanceText, bearingText };
}

function PlaceRow(props: { name: string; lat: number; lng: number; accent?: boolean }) {
	return (
		<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
			<View style={{ width: 16, alignItems: "center" }}>
				<Icons name="map-pin" size={10} color={props.accent ? T.accent : T.muted} />
			</View>
			<View style={{ flex: 1, minWidth: 0 }}>
				<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: props.accent ? "600" : "400", color: T.foreground, numberOfLines: 1 }}>
					{props.name}
				</Text>
			</View>
			<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, flexShrink: 0 }}>
				{`${props.lat.toFixed(4)}, ${props.lng.toFixed(4)}`}
			</Text>
		</View>
	);
}

export function DistanceCard(props: {
	/** 标题（「北京 → 上海」）。 */
	title?: string;
	/** 起点（地名 + 经纬度）。 */
	from: { name?: string; lat: number; lng: number };
	/** 终点（地名 + 经纬度）。 */
	to: { name?: string; lat: number; lng: number };
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const r = distanceReport(props.from, props.to);
	const fromName = props.from.name ?? "起点";
	const toName = props.to.name ?? "终点";
	return (
		<View
			testID={props.testID ?? "distance-card"}
			role="group"
			accessibilityLabel={`${fromName} 到 ${toName} 直线 ${r?.distanceText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="route" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "直线距离"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${fromName} → ${toName}`}
					</Text>
				</View>
			</View>

			{/* 主行：距离大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{`直线距离${r && r.bearingText !== "同一点" ? `（往${r.bearingText}）` : ""}`}</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.distanceText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：两行地点 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<PlaceRow name={fromName} lat={props.from.lat} lng={props.from.lng} />
				<PlaceRow name={toName} lat={props.to.lat} lng={props.to.lng} accent />
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="route" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

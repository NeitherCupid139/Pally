// 套件 · 地图与路线 —— MapView / MapMarker。
//
// 底图是 OpenStreetMap 的真实瓦片（`tile.openstreetmap.org` 的 Web Mercator XYZ）：
// 经纬度投影成世界像素，按视口裁出瓦片网格，钉子与路线叠在同一套像素坐标上。
// 遵循 OSM 瓦片使用政策：只取视口内的少量瓦片、交给宿主缓存，右下角常驻
// © OpenStreetMap contributors 署名。底图只是展示数据，不进 CLI 业务层。
//
// 宿主必须在 `capabilities.network.hosts` 里放行 `tile.openstreetmap.org`，
// 否则 `<Image>` 以 ERR_ACCESS_DENIED 失败，卡片回落到纸色底（钉子仍可读）。
//
// 可拖动：PanResponder 的 dx/dy 驱动世界层 transform（动画值，拖动帧零重排，
// 同 Slider）；累计位移过半瓦片就并入锚点信号重锚（瓦片网格按 ±1 瓦片外扩
// 兜住余量），瓦片 / 钉子 / 路线坐标只在重锚帧重排一次。
//
// 2026-11-08 人工否掉纯 TSX 拖拽（效果不佳），平移 / 缩放 / 惯性改由宿主
// WKWebView（ADR-0026，`PallyMap` 组件）承担：探针 `PallyComponentsCapability`
// 报了 `PallyMap` 就分流过去，否则保持下面的 TSX 兜底（dev host / 老系统）。

import {
	Canvas,
	Image,
	PanResponder,
	Path2D,
	Text,
	View,
	createAnimatedValue,
	nativeComponent,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsh";
import { hasNative } from "../native";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";

/** 宿主 WebView 地图（ADR-0026）：整份状态走单一 `state` prop，点钉子回 `select`。 */
const PallyMapHost = nativeComponent<
	{ state: string },
	{ select: string }
>("PallyMap", { props: ["state"], events: ["select"] });

export interface MapMarkerData {
	id: string;
	title: string;
	category?: string;
	/** 纬度（WGS84）。 */
	lat: number;
	/** 经度（WGS84）。 */
	lon: number;
	color?: string;
	note?: string;
	rating?: string;
	image?: string;
}

export interface MapViewProps {
	markers: MapMarkerData[];
	/** 地图中心；缺省取所有钉子经纬度的均值。 */
	center?: { lat: number; lon: number };
	/** Web Mercator 缩放级别，缺省 12（城区街道）。 */
	zoom?: number;
	showRoute?: boolean;
	activeId?: string;
	onSelect?: (marker: MapMarkerData) => void;
	height?: number;
	width?: number;
	title?: string;
	provider?: "amap" | "osm";
	mapStyle?: "standard" | "satellite";
	coordSystem?: "wgs84" | "gcj02";
	routeColor?: string;
	amapKey?: string;
	amapSecurityCode?: string;
}

const TILE = 256;
const OSM_TILES = "https://tile.openstreetmap.org";
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;

// WGS84 -> GCJ-02 火星坐标系纠偏（仅中国大陆境内生效，境外原样透传）
const PI = Math.PI;
const AXIS = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChina(lat: number, lon: number): boolean {
	return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function deltaLat(x: number, y: number): number {
	let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
	ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
	ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0;
	ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320.0 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0;
	return ret;
}

function deltaLon(x: number, y: number): number {
	let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
	ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0;
	ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0;
	ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0;
	return ret;
}

export function wgs84ToGcj02(lat: number, lon: number): { lat: number; lon: number } {
	if (outOfChina(lat, lon)) return { lat, lon };
	let dLat = deltaLat(lon - 105.0, lat - 35.0);
	let dLon = deltaLon(lon - 105.0, lat - 35.0);
	const radLat = (lat / 180.0) * PI;
	let magic = Math.sin(radLat);
	magic = 1 - EE * magic * magic;
	const sqrtMagic = Math.sqrt(magic);
	dLat = (dLat * 180.0) / (((AXIS * (1 - EE)) / (magic * sqrtMagic)) * PI);
	dLon = (dLon * 180.0) / ((AXIS / sqrtMagic) * Math.cos(radLat) * PI);
	return { lat: lat + dLat, lon: lon + dLon };
}

/** WGS84 / GCJ-02 → Web Mercator 世界像素（1 瓦片 = 256 px）。 */
function project(lat: number, lon: number, zoom: number): { x: number; y: number } {
	const size = TILE * 2 ** zoom;
	const x = ((lon + 180) / 360) * size;
	const s = Math.sin((lat * Math.PI) / 180);
	const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size;
	return { x, y };
}

/** 视口覆盖的瓦片；默认高德高分栅格瓦片，卫星模式自动叠加路网注记。 */
function tilesFor(
	zoom: number,
	left: number,
	top: number,
	width: number,
	height: number,
	provider: "amap" | "osm",
	style: "standard" | "satellite",
): { key: string; src: string; left: number; top: number }[] {
	const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
	const count = 2 ** z;
	const x0 = Math.floor(left / TILE);
	const x1 = Math.floor((left + width - 1) / TILE);
	const y0 = Math.max(0, Math.floor(top / TILE));
	const y1 = Math.min(count - 1, Math.floor((top + height - 1) / TILE));
	const tiles: { key: string; src: string; left: number; top: number }[] = [];
	for (let ty = y0; ty <= y1; ty++) {
		for (let tx = x0; tx <= x1; tx++) {
			const wx = ((tx % count) + count) % count;
			const sub = ((wx + ty) & 3) + 1;
			const px = Math.round(tx * TILE - left);
			const py = Math.round(ty * TILE - top);
			if (provider === "osm") {
				tiles.push({
					key: `osm/${z}/${tx}/${ty}`,
					src: `${OSM_TILES}/${z}/${wx}/${ty}.png`,
					left: px,
					top: py,
				});
			} else if (style === "satellite") {
				tiles.push({
					key: `sat/${z}/${tx}/${ty}`,
					src: `https://webst0${sub}.is.autonavi.com/appmaptile?style=6&x=${wx}&y=${ty}&z=${z}`,
					left: px,
					top: py,
				});
				tiles.push({
					key: `lbl/${z}/${tx}/${ty}`,
					src: `https://webst0${sub}.is.autonavi.com/appmaptile?style=8&x=${wx}&y=${ty}&z=${z}`,
					left: px,
					top: py,
				});
			} else {
				tiles.push({
					key: `std/${z}/${tx}/${ty}`,
					src: `https://webrd0${sub}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=2&style=7&x=${wx}&y=${ty}&z=${z}`,
					left: px,
					top: py,
				});
			}
		}
	}
	return tiles;
}

// 钉子（36 × 46）：圆头直径 26，尖脚落在 (18, 45)；白描边与柔和投影由 Canvas 画。
const PIN_W = 36;
const PIN_H = 46;
const PIN_CX = PIN_W / 2;
const PIN_CY = 17;
const PIN_TIP = 45;
const PIN_R = 13;

/** `#rrggbb` → `rgba(r, g, b, a)`，选中光晕从钉子颜色派生。 */
function pinAlpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** 标准地图水滴钉：圆头收成尖脚，白边压在彩色填充外。 */
function drawPin(color: string) {
	return (ctx: CanvasRenderingContext2D) => {
		const pin = new Path2D();
		pin.moveTo(PIN_CX, PIN_TIP);
		pin.bezierCurveTo(PIN_CX - 2.5, PIN_TIP - 9, PIN_CX - PIN_R, PIN_CY + 12, PIN_CX - PIN_R, PIN_CY);
		pin.arc(PIN_CX, PIN_CY, PIN_R, Math.PI, 0);
		pin.bezierCurveTo(PIN_CX + PIN_R, PIN_CY + 12, PIN_CX + 2.5, PIN_TIP - 9, PIN_CX, PIN_TIP);
		pin.closePath();

		ctx.save();
		ctx.shadowColor = "rgba(0,0,0,0.34)";
		ctx.shadowBlur = 8;
		ctx.shadowOffsetY = 3;
		ctx.fillStyle = color;
		ctx.fill(pin);
		ctx.restore();

		ctx.lineJoin = "round";
		ctx.lineWidth = 2.5;
		ctx.strokeStyle = "#FFFFFF";
		ctx.stroke(pin);
	};
}

export function MapView(props: MapViewProps) {
	const height = () => props.height ?? 240;
	const width = () => props.width ?? 360;
	const provider = (): "amap" | "osm" => props.provider ?? "amap";
	const coordSystem = (): "wgs84" | "gcj02" => props.coordSystem ?? "wgs84";
	const routeColor = () => props.routeColor ?? "#0285FF";
	const initialZoom = () => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(props.zoom ?? 13)));
	const center = () => {
		if (props.center) return props.center;
		const list = props.markers;
		if (list.length === 0) return { lat: 31.2304, lon: 121.4737 };
		let lat = 0;
		let lon = 0;
		for (const m of list) {
			lat += m.lat;
			lon += m.lon;
		}
		return { lat: lat / list.length, lon: lon / list.length };
	};
	const mapCoord = (lat: number, lon: number) => {
		if (provider() === "osm" || coordSystem() === "gcj02") return { lat, lon };
		return wgs84ToGcj02(lat, lon);
	};

	const currentZoom = signal<number>(initialZoom());
	const layerMode = signal<"standard" | "satellite">(props.mapStyle ?? "standard");

	/** 视口锚点：世界像素里视口左上角的当前位置。拖动把累计位移并进来重锚，
	 *  瓦片 / 钉子 / 路线坐标都挂在它上，只在重锚帧重排。 */
	const c0Coord = mapCoord(center().lat, center().lon);
	const c0 = project(c0Coord.lat, c0Coord.lon, currentZoom());
	const base = signal({ x: c0.x - width() / 2, y: c0.y - height() / 2 });
	/** 经纬度 → 世界层内像素（拖动位移由世界层 transform 统一承担）。 */
	const toScreen = (lat: number, lon: number) => {
		const pt = mapCoord(lat, lon);
		const p = project(pt.lat, pt.lon, currentZoom());
		const b = base();
		return { x: p.x - b.x, y: p.y - b.y };
	};

	// 拖动平移：PanResponder 的 dx/dy 写进世界层的 transform 动画值（连续值驱动
	// 样式的正解）；装饰层 pointerEvents none，瓦片 / 路线上起手也能拖。
	const offX = createAnimatedValue(0);
	const offY = createAnimatedValue(0);
	const pan = { x: 0, y: 0 };
	const dragStart = { x: 0, y: 0 };
	const clearPan = () => {
		pan.x = 0;
		pan.y = 0;
		dragStart.x = 0;
		dragStart.y = 0;
		offX.set(0);
		offY.set(0);
	};
	const rebase = () => {
		base.set({ x: base().x - pan.x, y: base().y - pan.y });
		dragStart.x -= pan.x;
		dragStart.y -= pan.y;
		pan.x = 0;
		pan.y = 0;
		offX.set(0);
		offY.set(0);
	};
	const panResponder = PanResponder.create({
		// 只在移动后认领（不抢起始触摸）：点钉子仍是 onPress，动起来才平移。
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: () => {
			dragStart.x = pan.x;
			dragStart.y = pan.y;
		},
		onPanResponderMove: (_e, g) => {
			pan.x = dragStart.x + g.dx;
			pan.y = dragStart.y + g.dy;
			if (Math.abs(pan.x) >= TILE / 2 || Math.abs(pan.y) >= TILE / 2) {
				rebase();
			} else {
				offX.set(pan.x);
				offY.set(pan.y);
			}
		},
	});

	const centerOn = (lat: number, lon: number, targetZoom = currentZoom()) => {
		const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(targetZoom)));
		const pt = mapCoord(lat, lon);
		const p = project(pt.lat, pt.lon, z);
		clearPan();
		currentZoom.set(z);
		base.set({ x: p.x - width() / 2, y: p.y - height() / 2 });
	};

	const stepZoom = (delta: number) => {
		const prev = currentZoom();
		const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + delta));
		if (next === prev) return;
		const factor = 2 ** (next - prev);
		const b = base();
		const cx = (b.x - pan.x + width() / 2) * factor;
		const cy = (b.y - pan.y + height() / 2) * factor;
		clearPan();
		currentZoom.set(next);
		base.set({ x: cx - width() / 2, y: cy - height() / 2 });
	};

	const resetView = () => {
		const c = center();
		centerOn(c.lat, c.lon, initialZoom());
	};

	const active = signal<string>(props.activeId ?? (props.markers[0]?.id ?? ""));
	const activeMarker = () => props.markers.find((m) => m.id === active()) ?? props.markers[0];

	const select = (m: MapMarkerData) => {
		active.set(m.id);
		props.onSelect?.(m);
	};

	/** 宿主态载荷（ADR-0026）：activeId / 图层 / 高德配置实时同步给 WKWebView。 */
	const hostState = () =>
		JSON.stringify({
			markers: props.markers,
			center: center(),
			zoom: initialZoom(),
			route: props.showRoute !== false,
			routeColor: routeColor(),
			activeId: active(),
			provider: provider(),
			mapStyle: layerMode(),
			coordSystem: coordSystem(),
			amapKey: props.amapKey ?? "",
			amapSecurityCode: props.amapSecurityCode ?? "",
		});

	const drawRoute = (ctx: CanvasRenderingContext2D, size: CanvasSize) => {
		if (props.showRoute === false || props.markers.length < 2) return;
		const scale = size.width / width();
		if (!(scale > 0)) return;
		const points = props.markers.map((m) => toScreen(m.lat, m.lon));

		ctx.save();
		ctx.scale(scale, scale);
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		for (let i = 0; i < points.length; i++) {
			const p = points[i];
			if (i === 0) ctx.moveTo(p.x, p.y);
			else ctx.lineTo(p.x, p.y);
		}
		// 高德风格路线：半透明外晕 + 高饱和主线
		ctx.strokeStyle = pinAlpha(routeColor(), 0.24);
		ctx.lineWidth = 9;
		ctx.stroke();
		ctx.strokeStyle = routeColor();
		ctx.lineWidth = 4;
		ctx.stroke();
		ctx.restore();
	};

	return (
		<View
			style={{
				width: width(),
				borderRadius: 18,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: "#F2EFE9",
				boxShadow: TShadow.surface,
				overflow: "hidden",
				gap: 0,
			}}
		>
			{/* 宿主有 WebView 地图（ADR-0026）就走它，否则 TSX 瓦片兜底 */}
			<If
				when={hasNative("PallyMap")}
				else={
					<View
						style={{
							width: "100%",
							height: height(),
							position: "relative",
							backgroundColor: "#F2EFE9",
							overflow: "hidden",
						}}
						{...panResponder.panHandlers}
					>
					{/* 世界层：瓦片 + 路线 + 钉子同一坐标系，整体吃拖动位移 */}
					<View
						style={{
							position: "absolute",
							left: 0,
							top: 0,
							width: "100%",
							height: "100%",
							transform: [{ translateX: offX }, { translateY: offY }],
						}}
					>
						<Each
							of={tilesFor(
								currentZoom(),
								base().x - TILE,
								base().y - TILE,
								width() + TILE * 2,
								height() + TILE * 2,
								provider(),
								layerMode(),
							)}
							key={(t) => t.key}
						>
							{(t) => (
								<Image
									src={t().src}
									style={{
										position: "absolute",
										left: t().left,
										top: t().top,
										width: TILE,
										height: TILE,
										pointerEvents: "none",
									}}
								/>
							)}
						</Each>
	
						{/* 路线覆盖层（Canvas 背景透明，只画折线） */}
						<Canvas
							style={{
								position: "absolute",
								left: 0,
								top: 0,
								width: "100%",
								height: "100%",
								pointerEvents: "none",
							}}
							draw={drawRoute}
						/>
	
						{/* 交互钉子层 */}
						<Each of={props.markers} key={(m) => m.id}>
							{(item, idx) => {
								const m = item();
								const p = () => toScreen(m.lat, m.lon);
								const isSel = () => active() === m.id;
								const pinColor = m.color ?? T.accent;
								return (
									<View
										role="button"
										accessibilityLabel={m.title}
										tooltip={m.title}
										onPress={() => select(m)}
										hoverStyle={{ transform: [{ scale: 1.06 }] }}
										activeStyle={{ transform: [{ scale: 0.96 }] }}
										focusStyle={{ transform: [{ scale: 1.06 }] }}
										style={{
											position: "absolute",
											left: p().x,
											top: p().y,
											marginLeft: -PIN_CX,
											marginTop: -PIN_TIP,
											width: PIN_W,
											height: PIN_H,
											alignItems: "center",
											zIndex: isSel() ? 10 : 2,
										}}
									>
										{/* 选中光晕 */}
										<View
											style={{
												position: "absolute",
												left: PIN_CX - 23,
												top: PIN_CY - 23,
												width: 46,
												height: 46,
												borderRadius: 23,
												backgroundColor: pinAlpha(pinColor, 0.22),
												opacity: isSel() ? 1 : 0,
												transitionProperty: "opacity",
												transitionDuration: 160,
												transitionTimingFunction: "ease-out",
												pointerEvents: "none",
											}}
										/>
										{/* 水滴钉（白描边 + 投影） */}
										<Canvas
											style={{
												position: "absolute",
												left: 0,
												top: 0,
												width: PIN_W,
												height: PIN_H,
											}}
											draw={drawPin(pinColor)}
										/>
										{/* 圆头里的序号 */}
										<View
											style={{
												position: "absolute",
												left: 0,
												right: 0,
												top: PIN_CY - 8,
												height: 16,
												alignItems: "center",
												justifyContent: "center",
												pointerEvents: "none",
											}}
										>
											<Text
												style={{
													fontSize: 11,
													lineHeight: 16,
													fontWeight: "700",
													color: "#FFFFFF",
													fontVariant: ["tabular-nums"],
												}}
											>
												{String(idx() + 1)}
											</Text>
										</View>
									</View>
								);
							}}
						</Each>
					</View>

					{/* 高德风格悬浮控件：标准/卫星切换 + 缩放胶囊 + 重置视野 */}
					<View
						style={{
							position: "absolute",
							right: 10,
							top: 10,
							alignItems: "flex-end",
							gap: 8,
							zIndex: 20,
						}}
					>
						<If when={provider() === "amap"}>
							<View
								style={{
									flexDirection: "row",
									backgroundColor: "rgba(255,255,255,0.94)",
									borderRadius: 10,
									borderWidth: 0.5,
									borderColor: "rgba(0,0,0,0.08)",
									overflow: "hidden",
									boxShadow: TShadow.surface,
								}}
							>
								<View
									role="button"
									accessibilityLabel="标准地图"
									onPress={() => layerMode.set("standard")}
									style={{
										height: 26,
										paddingHorizontal: 9,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: layerMode() === "standard" ? "#18181B" : "transparent",
									}}
								>
									<Text
										style={{
											fontSize: 11,
											fontWeight: "600",
											color: layerMode() === "standard" ? "#FFFFFF" : "rgba(0,0,0,0.58)",
										}}
									>
										标准
									</Text>
								</View>
								<View
									role="button"
									accessibilityLabel="卫星地图"
									onPress={() => layerMode.set("satellite")}
									style={{
										height: 26,
										paddingHorizontal: 9,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: layerMode() === "satellite" ? "#18181B" : "transparent",
									}}
								>
									<Text
										style={{
											fontSize: 11,
											fontWeight: "600",
											color: layerMode() === "satellite" ? "#FFFFFF" : "rgba(0,0,0,0.58)",
										}}
									>
										卫星
									</Text>
								</View>
							</View>
						</If>

						<View
							style={{
								backgroundColor: "rgba(255,255,255,0.94)",
								borderRadius: 10,
								borderWidth: 0.5,
								borderColor: "rgba(0,0,0,0.08)",
								overflow: "hidden",
								alignItems: "center",
								boxShadow: TShadow.surface,
							}}
						>
							<View
								role="button"
								accessibilityLabel="放大"
								onPress={() => stepZoom(1)}
								hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)" }}
								style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
							>
								<Text style={{ fontSize: 15, fontWeight: "500", color: "#262626" }}>+</Text>
							</View>
							<View style={{ width: 18, height: 1, backgroundColor: "rgba(0,0,0,0.08)" }} />
							<View
								role="button"
								accessibilityLabel="缩小"
								onPress={() => stepZoom(-1)}
								hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)" }}
								style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
							>
								<Text style={{ fontSize: 15, fontWeight: "500", color: "#262626" }}>−</Text>
							</View>
						</View>

						<View
							role="button"
							accessibilityLabel="重置视野"
							onPress={resetView}
							hoverStyle={{ backgroundColor: "rgba(245,245,245,0.96)" }}
							style={{
								width: 30,
								height: 30,
								borderRadius: 10,
								backgroundColor: "rgba(255,255,255,0.94)",
								borderWidth: 0.5,
								borderColor: "rgba(0,0,0,0.08)",
								alignItems: "center",
								justifyContent: "center",
								boxShadow: TShadow.surface,
							}}
						>
							<Text style={{ fontSize: 14, fontWeight: "500", color: "#262626" }}>◎</Text>
						</View>
					</View>
	
					{/* 底部署名，不随地图拖动 */}
					<View
						style={{
							position: "absolute",
							right: 6,
							bottom: 6,
							paddingHorizontal: 6,
							paddingVertical: 2,
							borderRadius: 4,
							backgroundColor: "rgba(255,255,255,0.88)",
							pointerEvents: "none",
						}}
					>
						<Text style={{ fontSize: 9, color: "rgba(0,0,0,0.6)" }}>
							{provider() === "osm" ? "© OpenStreetMap contributors" : "© 高德地图"}
						</Text>
					</View>
					</View>
				}
			>
				<PallyMapHost
					state={hostState()}
					onSelect={(data: string) => {
						try {
							const m = JSON.parse(data) as MapMarkerData;
							active.set(m.id);
							props.onSelect?.(m);
						} catch {
							// 非法负载忽略（页面是我们自己的，不该发生）
						}
					}}
					style={{ width: "100%", height: height() }}
				/>
			</If>

			{/* 底部当前选中地点卡 */}
			<If when={Boolean(activeMarker())}>
				<View
					style={{
						padding: space.x3,
						backgroundColor: T.surface,
						borderTopWidth: 1,
						borderTopColor: T.border,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "space-between",
						gap: space.x2,
					}}
				>
					<View style={{ gap: 2, flex: 1 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
								{activeMarker().title}
							</Text>
							<If when={Boolean(activeMarker().category)}>
								<View
									style={{
										paddingHorizontal: 6,
										paddingVertical: 1,
										borderRadius: 4,
										backgroundColor: T.defaultBg,
									}}
								>
									<Text style={{ fontSize: 10, color: T.muted, fontWeight: "500" }}>
										{activeMarker().category ?? ""}
									</Text>
								</View>
							</If>
						</View>
						<If when={Boolean(activeMarker().note)}>
							<Text style={{ fontSize: text.xs.size, color: T.muted }}>
								{activeMarker().note ?? ""}
							</Text>
						</If>
					</View>

					<StyledButton
						label="定位"
						size="sm"
						variant={1}
						icon="map-pin"
						onPress={() => {
							const m = activeMarker();
							if (m) {
								centerOn(m.lat, m.lon);
								props.onSelect?.(m);
							}
						}}
					/>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 演示组件
// ---------------------------------------------------------------------------

export function MapDemo() {
	const shanghaiStops: MapMarkerData[] = [
		{
			id: "sh1",
			title: "外滩万国建筑博览群",
			category: "地标",
			lat: 31.2400,
			lon: 121.4906,
			color: "#0285FF",
			note: "黄浦江畔漫步，远眺陆家嘴天际线。",
		},
		{
			id: "sh2",
			title: "豫园与城隍庙",
			category: "古建与小吃",
			lat: 31.2272,
			lon: 121.4921,
			color: "#17A34A",
			note: "明代江南园林、九曲桥与南翔小笼。",
		},
		{
			id: "sh3",
			title: "陆家嘴滨江大道",
			category: "江景",
			lat: 31.2367,
			lon: 121.4998,
			color: "#F59E0B",
			note: "近距离打卡东方明珠与上海中心大厦。",
		},
		{
			id: "sh4",
			title: "武康大楼",
			category: "历史街区",
			lat: 31.2063,
			lon: 121.4375,
			color: "#EC4899",
			note: "梧桐树影下的历史地标与沿街咖啡馆。",
		},
	];

	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<DemoBlock title="高德地图 · 城市路线与图层交互（免 Key 开箱即用）">
				<MapView
					markers={shanghaiStops}
					center={{ lat: 31.228, lon: 121.478 }}
					zoom={12}
					showRoute={true}
					provider="amap"
					height={260}
				/>
			</DemoBlock>
		</View>
	);
}

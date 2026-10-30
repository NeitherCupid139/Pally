// 套件 · 地图与路线 —— MapView / MapMarker。
//
// 对应 open-intelligent-ui 的 Map / MapMarker 原语：
// - 支持城市街区、公园绿地、水系与路线的 Canvas 高性能矢量绘制；
// - 支持交互式钉子（Pin）、分类标记、选中高亮与地点信息卡；
// - 路线连线与途经点序列展示，适用于一日游行程规划、周边导览与出行路线。

import { Canvas, Path2D, Text, View, signal, type CanvasRenderingContext2D, type DimensionValue, type JSX } from "nsh";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";

export interface MapMarkerData {
	id: string;
	title: string;
	category?: string;
	x: number; // 0 - 400 相对坐标
	y: number; // 0 - 200 相对坐标
	color?: string;
	note?: string;
	rating?: string;
	image?: string;
}

export interface MapViewProps {
	markers: MapMarkerData[];
	showRoute?: boolean;
	activeId?: string;
	onSelect?: (marker: MapMarkerData) => void;
	height?: number;
	width?: number | DimensionValue;
	title?: string;
}

export function MapView(props: MapViewProps) {
	const height = () => props.height ?? 240;
	const active = signal<string>(props.activeId ?? (props.markers[0]?.id ?? ""));
	const activeMarker = () => props.markers.find((m) => m.id === active()) ?? props.markers[0];

	const select = (m: MapMarkerData) => {
		active.set(m.id);
		props.onSelect?.(m);
	};

	return (
		<View
			style={{
				width: props.width ?? "100%",
				borderRadius: 18,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: "#F2EFE9",
				boxShadow: TShadow.surface,
				overflow: "hidden",
				gap: 0,
			}}
		>
			{/* 地图 Canvas 与钉子覆盖层 */}
			<View
				style={{
					width: "100%",
					height: height(),
					position: "relative",
				}}
			>
				{/* 底图 Canvas */}
				<Canvas
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: "100%",
						height: height(),
					}}
					draw={(ctx) => {
						const w = ctx.canvas.width;
						const h = ctx.canvas.height;
						if (w <= 0 || h <= 0) return;

						ctx.save();
						// 将 400×200 标准坐标缩放至实际画布
						ctx.scale(w / 400, h / 200);

						// 陆地底色
						ctx.fillStyle = "#F3EFE6";
						ctx.fillRect(0, 0, 400, 200);

						// 街区街块
						ctx.fillStyle = "#E8E4DA";
						const blocks = [
							[16, 20, 46, 44],
							[72, 20, 52, 44],
							[134, 20, 40, 44],
							[16, 76, 46, 52],
							[72, 76, 52, 52],
							[134, 76, 40, 52],
							[186, 20, 36, 44],
							[232, 20, 44, 44],
							[186, 76, 36, 52],
							[232, 76, 44, 52],
							[16, 140, 60, 44],
							[88, 140, 70, 44],
							[170, 140, 50, 44],
						];
						for (const [bx, by, bw, bh] of blocks) {
							const p = new Path2D();
							p.roundRect(bx, by, bw, bh, 4);
							ctx.fill(p);
						}

						// 公园绿地
						ctx.fillStyle = "#DDEACD";
						const p1 = new Path2D();
						p1.roundRect(288, 20, 96, 60, 12);
						ctx.fill(p1);

						const p2 = new Path2D();
						p2.roundRect(296, 110, 88, 70, 10);
						ctx.fill(p2);

						// 水体河流
						ctx.fillStyle = "#BAE6FD";
						const river = new Path2D();
						river.moveTo(278, -10);
						river.bezierCurveTo(270, 50, 290, 100, 280, 150);
						river.bezierCurveTo(274, 180, 285, 205, 280, 220);
						river.lineTo(300, 220);
						river.bezierCurveTo(305, 205, 294, 180, 300, 150);
						river.bezierCurveTo(310, 100, 290, 50, 298, -10);
						river.closePath();
						ctx.fill(river);

						// 主干道（底色 + 浅色面层）
						const mainRoads = "M-10 70H410M-10 134H410M68 -10V210M180 -10V210M284 -10V210";
						ctx.strokeStyle = "#DDD8CD";
						ctx.lineWidth = 8;
						ctx.stroke(new Path2D(mainRoads));

						ctx.strokeStyle = "#FFFFFF";
						ctx.lineWidth = 5.5;
						ctx.stroke(new Path2D(mainRoads));

						// 次干道
						ctx.strokeStyle = "#FFFFFF";
						ctx.lineWidth = 2.5;
						ctx.stroke(new Path2D("M-10 20H280M-10 180H410M130 -10V210M228 -10V210"));

						// 路线轨迹连线
						if (props.showRoute !== false && props.markers.length > 1) {
							ctx.strokeStyle = "#0285FF";
							ctx.lineWidth = 3.5;
							ctx.lineCap = "round";
							ctx.lineJoin = "round";
							ctx.beginPath();
							for (let i = 0; i < props.markers.length; i++) {
								const m = props.markers[i];
								if (i === 0) ctx.moveTo(m.x, m.y);
								else ctx.lineTo(m.x, m.y);
							}
							ctx.stroke();

							// 路线半透明外晕
							ctx.strokeStyle = "rgba(2,133,255,0.2)";
							ctx.lineWidth = 8;
							ctx.stroke();
						}

						ctx.restore();
					}}
				/>

				{/* 交互钉子层 */}
				<Each of={props.markers} key={(m) => m.id}>
					{(item, idx) => {
						const m = item();
						const isSel = () => active() === m.id;
						const pinColor = m.color ?? T.accent;
						return (
							<View
								role="button"
								onPress={() => select(m)}
								style={{
									position: "absolute",
									left: `${(m.x / 400) * 100}%`,
									top: `${(m.y / 200) * 100}%`,
									marginLeft: -14,
									marginTop: -28,
									alignItems: "center",
									zIndex: isSel() ? 10 : 2,
								}}
							>
								{/* 钉子外形 */}
								<View
									style={{
										width: isSel() ? 30 : 24,
										height: isSel() ? 30 : 24,
										borderRadius: 15,
										backgroundColor: isSel() ? "#18181B" : pinColor,
										borderWidth: 2,
										borderColor: "#FFFFFF",
										boxShadow: "0 2px 6px rgba(0,0,0,0.25)",
										alignItems: "center",
										justifyContent: "center",
									}}
								>
									<Text
										style={{
											fontSize: isSel() ? 12 : 10,
											fontWeight: "700",
											color: "#FFFFFF",
										}}
									>
										{String(idx() + 1)}
									</Text>
								</View>
								{/* 下方小三角倒钩 */}
								<View
									style={{
										width: 0,
										height: 0,
										borderLeftWidth: 4,
										borderRightWidth: 4,
										borderTopWidth: 5,
										borderLeftColor: "transparent",
										borderRightColor: "transparent",
										borderTopColor: isSel() ? "#18181B" : pinColor,
										marginTop: -1,
									}}
								/>
							</View>
						);
					}}
				</Each>
			</View>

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
						label="查看地点"
						size="sm"
						variant={1}
						icon="arrow-right"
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
	const sfStops: MapMarkerData[] = [
		{
			id: "s1",
			title: "渡轮大厦市场 (Ferry Building)",
			category: "美食与集市",
			x: 90,
			y: 60,
			color: "#0285FF",
			note: "品尝旧金山本土精品咖啡与烘焙手作点心。",
		},
		{
			id: "s2",
			title: "渔人码头与 39 号码头",
			category: "地标",
			x: 150,
			y: 40,
			color: "#17A34A",
			note: "看海狮晒太阳、品尝酸面包海鲜浓汤。",
		},
		{
			id: "s3",
			title: "九曲花街 (Lombard St)",
			category: "特色街区",
			x: 180,
			y: 80,
			color: "#F59E0B",
			note: "世界上最弯曲的街道，两侧绣球花锦簇。",
		},
		{
			id: "s4",
			title: "金门大桥观景台",
			category: "壮丽全景",
			x: 290,
			y: 110,
			color: "#EC4899",
			note: "眺望海湾与橘红色钢梁斜拉锁的绝佳角度。",
		},
	];

	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<DemoBlock title="一日路线与地图交互">
				<MapView
					markers={sfStops}
					showRoute={true}
					height={240}
				/>
			</DemoBlock>
		</View>
	);
}

// WorldClockCard —— 世界时钟卡（双层圆角壳 + 昼夜自适应城市子卡）。
//
// 数据由调用方给（任务结果里的 ```worldclock 围栏，见 `shared/ui/src/card-directive.ts`）：
// 城市与 UTC 偏移是常识性生成内容；**当前时刻不进围栏**——由本组件在渲染时
// 按渲染时刻确定性推算，模型不写「现在几点」。
//
// 视觉规格：
// - 外壳为柔和浅灰圆角容器（#ECECEC，圆角 40，内边距 16），内嵌圆角城市子卡（圆角 26）；
// - 夜间（< 6:00 或 >= 18:00）子卡为深炭黑底（#181817）+ 浅白等宽时刻 + 蓝月白云图标；
// - 日间（6:00–17:59）子卡为纯白底（#FFFFFF）+ 深灰等宽时刻 + 晨曦日出 / 日间太阳图标；
// - 城市名统一采用亮橙色（#F26513），时间使用 12 小时制（带前导零）+ 柔和 AM/PM；
// - small（300×300）纵向排 2 张城市子卡；medium（600×300）以 2×2 网格排最多 4 张。

import { Canvas, Text, View } from "nsgo";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type WorldClockVariant = 1 | 2 | 3;

export interface WorldClockCity {
	/** 城市名（「Seattle」「旧金山」）。 */
	city: string;
	/** UTC 偏移，小时（东京 9、旧金山 -8；15 分钟步进，尼泊尔 5.75）。 */
	offset: number;
}

export interface WorldClockCardProps {
	/** 卡片主题（「跨国排会」）。 */
	title?: string;
	/** 参照地称呼（「上海」；缺省「本机」）。 */
	me?: string;
	/** 城市清单 1–8 个（解析层保证）。 */
	items: WorldClockCity[];
	/** 脚注备注。 */
	note?: string;
	/** 兼容保留的变体参数（当前统一呈现昼夜堆叠世界时钟风格）。 */
	variant?: WorldClockVariant;
	/** 可选渲染基准时刻（画廊预览用；缺省取当前系统时间）。 */
	now?: Date;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const SHELL_BG = "#ECECEC";
const SHELL_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.03), 0 10px 28px -8px rgba(0,0,0,0.08), 0 1px 3px 0 rgba(0,0,0,0.04)";
const NIGHT_CARD_BG = "#181817";
const DAY_CARD_BG = "#FFFFFF";
const CITY_ORANGE = "#F26513";
const NIGHT_TIME = "#F4F4F2";
const NIGHT_MERIDIEM = "#7C7C7A";
const DAY_TIME = "#333332";
const DAY_MERIDIEM = "#8A8A88";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

const pad2 = (n: number) => `${n < 10 ? "0" : ""}${n}`;

/** 偏移的显示形态：15 分钟步进 → 「9」「5.5」「5.75」。 */
function offsetLabel(offset: number): string {
	return `${Number(offset.toFixed(2))}`;
}

/** 相对时差的一句话：0 / ±整数 / ±半小时步进。 */
export function worldclockDiffLabel(diffHours: number): string {
	if (diffHours === 0) return "与你同时";
	const magnitude = Math.abs(diffHours);
	const shown = Number.isInteger(magnitude) ? `${magnitude}` : offsetLabel(magnitude);
	return diffHours > 0 ? `快 ${shown} 小时` : `慢 ${shown} 小时`;
}

/** 一座城市的行数据（纯函数，复制文本与测试共用）。 */
export function worldclockRow(
	item: WorldClockCity,
	now: Date,
	localOffsetHours: number,
): {
	time: string;
	dayShift: number;
	isWork: boolean;
	isDay: boolean;
	diffHours: number;
} {
	// 城市墙钟走纯 UTC 算术：固定偏移直接加在 UTC 毫秒上用 getUTC* 读回，
	// 不借道设备本地 getter——避免跨夏令时切换差 ±1 小时。
	const cityWall = new Date(now.getTime() + item.offset * 3_600_000);
	const cityDayUtc = Date.UTC(cityWall.getUTCFullYear(), cityWall.getUTCMonth(), cityWall.getUTCDate());
	const localDayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const dayShift = Math.floor((cityDayUtc - localDayUtc) / 86_400_000);
	const hour = cityWall.getUTCHours();
	return {
		time: `${pad2(hour)}:${pad2(cityWall.getUTCMinutes())}`,
		dayShift,
		isWork: hour >= 9 && hour < 18,
		isDay: hour >= 6 && hour < 18,
		diffHours: item.offset - localOffsetHours,
	};
}

/** 全部城市行（保持围栏里的顺序；纯函数）。 */
export function worldclockRows(
	items: WorldClockCity[],
	now: Date,
	localOffsetHours: number,
): { city: string; offset: number; time: string; dayShift: number; isWork: boolean; isDay: boolean; diffHours: number }[] {
	return items.map((item) => ({ ...item, ...worldclockRow(item, now, localOffsetHours) }));
}

/** 本机 UTC 偏移（小时）。 */
export function localOffsetHours(now: Date = new Date()): number {
	return -now.getTimezoneOffset() / 60;
}

/** 24 小时制 → 12 小时制（带前导零，如 04:41 / AM、07:41 / AM）。 */
function format12Hour(hour: number, minute: number): { clock: string; meridiem: "AM" | "PM" } {
	const meridiem: "AM" | "PM" = hour >= 12 ? "PM" : "AM";
	const h12 = hour % 12 === 0 ? 12 : hour % 12;
	return { clock: `${pad2(h12)}:${pad2(minute)}`, meridiem };
}

/** 城市右上角昼夜天气图标（Canvas 精绘）：
 *  - 夜间：蓝月 + 叠层白云 + 双雾线；
 *  - 晨昏（6–9 点 / 16–17 点）：金色半日升起 + 5 道短芒 + 双地平线；
 *  - 午间（10–15 点）：金色全日 + 8 道短芒。 */
function SkyIcon(props: { hour: number; isDay: boolean }) {
	const w = 36;
	const h = 30;
	const isHorizonSun = props.isDay && (props.hour < 10 || props.hour >= 16);

	return (
		<Canvas
			style={{ width: w, height: h, flexShrink: 0 }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, w, h);

				if (!props.isDay) {
					// 1) 柔和浅蓝弯月（位于云朵左上方）
					ctx.save();
					ctx.fillStyle = "#6FC8F5";
					ctx.beginPath();
					ctx.arc(11.5, 9.5, 5.4, 0, Math.PI * 2);
					ctx.fill();
					// 用深底色挖出新月内弧
					ctx.fillStyle = NIGHT_CARD_BG;
					ctx.beginPath();
					ctx.arc(14.3, 8.2, 4.6, 0, Math.PI * 2);
					ctx.fill();
					ctx.restore();

					// 2) 右侧副云（淡灰层次）
					ctx.fillStyle = "#B8BCC2";
					ctx.beginPath();
					ctx.arc(25.2, 13.8, 4.3, 0, Math.PI * 2);
					ctx.arc(21.4, 14.4, 3.8, 0, Math.PI * 2);
					ctx.fill();

					// 3) 主白云（饱满圆润）
					ctx.fillStyle = "#F4F6F9";
					ctx.beginPath();
					ctx.arc(12.2, 15.6, 4.4, 0, Math.PI * 2);
					ctx.arc(17.8, 12.6, 5.6, 0, Math.PI * 2);
					ctx.arc(23.0, 15.6, 4.2, 0, Math.PI * 2);
					ctx.fillRect(12.2, 14.0, 10.8, 6.0);
					ctx.fill();

					// 4) 云底双条薄雾横线
					ctx.strokeStyle = "#A4A8AE";
					ctx.lineWidth = 1.8;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(10.5, 23.2);
					ctx.lineTo(25.5, 23.2);
					ctx.moveTo(12.5, 26.8);
					ctx.lineTo(23.5, 26.8);
					ctx.stroke();
					return;
				}

				if (isHorizonSun) {
					// 晨曦 / 日出图标：半轮暖金太阳 + 5 道短芒 + 双条地平线
					const cx = 18;
					const baseY = 17.5;
					const r = 5.6;

					ctx.strokeStyle = "#F5A623";
					ctx.lineWidth = 2;
					ctx.lineCap = "round";
					const angles = [-Math.PI, -Math.PI * 0.75, -Math.PI * 0.5, -Math.PI * 0.25, 0];
					for (const a of angles) {
						ctx.beginPath();
						ctx.moveTo(cx + Math.cos(a) * (r + 2.6), baseY + Math.sin(a) * (r + 2.6));
						ctx.lineTo(cx + Math.cos(a) * (r + 5.6), baseY + Math.sin(a) * (r + 5.6));
						ctx.stroke();
					}

					ctx.fillStyle = "#F5A623";
					ctx.beginPath();
					ctx.arc(cx, baseY, r, Math.PI, 0);
					ctx.closePath();
					ctx.fill();

					// 双条浅灰地平线
					ctx.strokeStyle = "#B8BCC2";
					ctx.lineWidth = 1.9;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(8.5, 21.4);
					ctx.lineTo(27.5, 21.4);
					ctx.moveTo(11.5, 25.4);
					ctx.lineTo(24.5, 25.4);
					ctx.stroke();
					return;
				}

				// 午间晴日：完整金色太阳 + 8 道均匀光芒
				const cx = 18;
				const cy = 15;
				const r = 5.4;
				ctx.strokeStyle = "#F5A623";
				ctx.lineWidth = 2;
				ctx.lineCap = "round";
				for (let i = 0; i < 8; i++) {
					const a = (i * Math.PI) / 4;
					ctx.beginPath();
					ctx.moveTo(cx + Math.cos(a) * (r + 2.6), cy + Math.sin(a) * (r + 2.6));
					ctx.lineTo(cx + Math.cos(a) * (r + 5.4), cy + Math.sin(a) * (r + 5.4));
					ctx.stroke();
				}
				ctx.fillStyle = "#F5A623";
				ctx.beginPath();
				ctx.arc(cx, cy, r, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);
}

/** 单座城市的圆角子卡（夜间深炭黑 / 日间纯白）。 */
function CityTile(props: {
	city: string;
	hour: number;
	minute: number;
	isDay: boolean;
}) {
	const { clock, meridiem } = format12Hour(props.hour, props.minute);
	const bg = props.isDay ? DAY_CARD_BG : NIGHT_CARD_BG;
	const timeColor = props.isDay ? DAY_TIME : NIGHT_TIME;
	const meridiemColor = props.isDay ? DAY_MERIDIEM : NIGHT_MERIDIEM;

	return (
		<View
			style={{
				flex: 1,
				minWidth: 0,
				borderRadius: 26,
				backgroundColor: bg,
				paddingHorizontal: 18,
				paddingTop: 15,
				paddingBottom: 14,
				justifyContent: "space-between",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<Text
					style={{
						flex: 1,
						minWidth: 0,
						fontSize: 22,
						lineHeight: 26,
						fontWeight: "600",
						letterSpacing: -0.35,
						color: CITY_ORANGE,
						numberOfLines: 1,
					}}
				>
					{props.city}
				</Text>
				<SkyIcon hour={props.hour} isDay={props.isDay} />
			</View>

			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
				<Text
					style={{
						fontFamily: MONO,
						fontSize: 38,
						lineHeight: 42,
						fontWeight: "500",
						fontVariant: ["tabular-nums"],
						letterSpacing: -0.6,
						color: timeColor,
					}}
				>
					{clock}
				</Text>
				<Text
					style={{
						fontSize: 18,
						lineHeight: 22,
						fontWeight: "500",
						color: meridiemColor,
					}}
				>
					{meridiem}
				</Text>
			</View>
		</View>
	);
}

export function WorldClockCard(props: WorldClockCardProps) {
	const now = props.now ?? new Date();
	const local = localOffsetHours(now);
	const rows = worldclockRows(props.items, now, local);
	const medium = isMediumWidget(props.size);
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `世界时钟 ${props.title ?? ""}，共 ${props.items.length} 个城市`;

	// small（300×300）：纵向 2 张城市子卡；medium（600×300）：2×2 网格最多 4 张。
	const shown = rows.slice(0, medium ? 4 : 2);
	const renderTile = (row: (typeof shown)[number]) => (
		<CityTile
			city={row.city}
			hour={Number(row.time.slice(0, 2))}
			minute={Number(row.time.slice(3, 5))}
			isDay={row.isDay}
		/>
	);

	return (
		<View
			testID={props.testID ?? "worldclock-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				borderRadius: 40,
				backgroundColor: SHELL_BG,
				padding: 16,
				gap: 12,
				boxShadow: SHELL_SHADOW,
			}}
		>
			{medium ? (
				shown.length <= 2 ? (
					<View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
						{shown.map(renderTile)}
					</View>
				) : (
					<>
						<View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
							{shown.slice(0, 2).map(renderTile)}
						</View>
						<View style={{ flex: 1, flexDirection: "row", gap: 12 }}>
							{shown.slice(2, 4).map(renderTile)}
						</View>
					</>
				)
			) : (
				shown.map(renderTile)
			)}
		</View>
	);
}

// ExpenseCard —— 环形胶囊支出卡（复刻 Apple 极简风格 radial pill-arc 支出圆环）。
//
// 数据由调用方给（任务结果里的 ```expense 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果；**合计由本组件在渲染时确定性累加**（`expenseTotal`）。
//
// 交互与视觉：
// - 纯白圆角卡 + 左上标题；
// - 中央由多段圆头粗胶囊弧拼成完整圆环，每段弧长严格按金额占比分配，相邻留白；
// - 长弧段两端同时印出金额与品类线描图标，短弧段收敛为圆胶囊居中展示图标；
// - 指针悬停或点按任意弧段：该段亮起鲜活翠绿（#2DC653）、图标转深墨色，圆心读数
//   实时切换为「品类名 / 金额 / spent」；移开后回显总支出。
// - medium（600×300）右侧并排给出交互式明细列表，与左侧圆环双向联动高亮。

import {
	Canvas,
	Text,
	View,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type TextStyle,
} from "nsgo";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { MOTION_FEEDBACK } from "./motion";

export type ExpenseVariant = 1 | 2 | 3;

export interface ExpenseItem {
	name: string;
	/** 金额 > 0（解析层保证）。 */
	amount: number;
	category?: string;
}

export interface ExpenseCardProps {
	title: string;
	/** 货币符号 / 代码（「$」「¥」「CNY」；缺省不显示）。 */
	currency?: string;
	/** 支出 1–20 笔（解析层保证）。 */
	items: ExpenseItem[];
	/** 脚注备注（来源说明等）。 */
	note?: string;
	/** 保留兼容字段（已统一为环形胶囊设计）。 */
	variant?: ExpenseVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const MONEY: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 金额显示：整数去掉小数尾巴，小数留 2 位；千分位。 */
function money(n: number): string {
	const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 确定性合计：按分累加再回元，避免浮点尾巴。纯函数，供测试与渲染共用。 */
export function expenseTotal(items: ExpenseItem[]): number {
	const cents = items.reduce((acc, item) => acc + Math.round(item.amount * 100), 0);
	return cents / 100;
}

type ExpenseGlyph = "dining" | "travel" | "home" | "shopping" | "work" | "bills" | "delivery";

const FALLBACK_GLYPHS: readonly ExpenseGlyph[] = [
	"dining",
	"travel",
	"home",
	"shopping",
	"work",
	"bills",
	"delivery",
];

function inferGlyph(item: ExpenseItem, idx: number): ExpenseGlyph {
	const text = `${item.category ?? ""} ${item.name}`.toLowerCase();
	if (/外卖|快递|配送|deliver|courier|shipping|truck/.test(text)) return "delivery";
	if (/餐|饭|食|咖啡|茶|吃|饮|dining|food|lunch|dinner|coffee|restaurant/.test(text)) return "dining";
	if (/飞|机票|旅|航|出差|travel|flight|trip|air/.test(text)) return "travel";
	if (/房|家|住|水电|物业|家具|home|house|rent|living/.test(text)) return "home";
	if (/购|买|衣|鞋|百货|商|shop|store|bag|retail/.test(text)) return "shopping";
	if (/办公|通勤|地铁|车|交通|商务|work|office|commute|briefcase|transit/.test(text)) return "work";
	if (/账单|税|费|订阅|票|bill|receipt|invoice|util/.test(text)) return "bills";
	return FALLBACK_GLYPHS[idx % FALLBACK_GLYPHS.length]!;
}

/** 在 (0, 0) 中心以指定尺寸绘制 7 种极简线描支出图标。 */
function drawGlyph(cx: CanvasRenderingContext2D, glyph: ExpenseGlyph, color: string, scale = 1) {
	cx.save();
	cx.scale(scale, scale);
	cx.strokeStyle = color;
	cx.fillStyle = color;
	cx.lineWidth = 1.45;
	cx.lineCap = "round";
	cx.lineJoin = "round";

	switch (glyph) {
		case "dining": {
			// 左叉
			cx.beginPath();
			cx.moveTo(-4, -6);
			cx.lineTo(-4, -1);
			cx.moveTo(-6, -6);
			cx.lineTo(-6, -2);
			cx.quadraticCurveTo(-6, 0, -4, 0);
			cx.moveTo(-2, -6);
			cx.lineTo(-2, -2);
			cx.quadraticCurveTo(-2, 0, -4, 0);
			cx.moveTo(-4, 0);
			cx.lineTo(-4, 6);
			cx.stroke();
			// 右刀
			cx.beginPath();
			cx.moveTo(3.5, 6);
			cx.lineTo(3.5, -6);
			cx.quadraticCurveTo(6.5, -4, 5.5, 1);
			cx.lineTo(3.5, 1);
			cx.stroke();
			break;
		}
		case "travel": {
			// 倾斜飞机
			cx.save();
			cx.rotate(-Math.PI / 4);
			cx.beginPath();
			cx.moveTo(-6.5, 0);
			cx.lineTo(6.5, 0);
			cx.moveTo(-1, 0);
			cx.lineTo(-3, -5.5);
			cx.lineTo(2.5, 0);
			cx.moveTo(-1, 0);
			cx.lineTo(-3, 5.5);
			cx.lineTo(2.5, 0);
			cx.moveTo(-5.5, -2.5);
			cx.lineTo(-4.5, 0);
			cx.lineTo(-5.5, 2.5);
			cx.stroke();
			cx.restore();
			break;
		}
		case "home": {
			// 房子轮廓 + 门
			cx.beginPath();
			cx.moveTo(-6, -0.5);
			cx.lineTo(0, -6);
			cx.lineTo(6, -0.5);
			cx.moveTo(-4.5, -1.5);
			cx.lineTo(-4.5, 5.5);
			cx.lineTo(4.5, 5.5);
			cx.lineTo(4.5, -1.5);
			cx.moveTo(-1.5, 5.5);
			cx.lineTo(-1.5, 1.5);
			cx.lineTo(1.5, 1.5);
			cx.lineTo(1.5, 5.5);
			cx.stroke();
			break;
		}
		case "shopping": {
			// 购物袋
			cx.beginPath();
			cx.moveTo(-5, -2.5);
			cx.lineTo(5, -2.5);
			cx.lineTo(5.6, 5.5);
			cx.lineTo(-5.6, 5.5);
			cx.closePath();
			cx.stroke();
			cx.beginPath();
			cx.arc(0, -2.5, 2.6, Math.PI, 0, false);
			cx.stroke();
			cx.beginPath();
			cx.arc(0, 1.5, 1.5, 0, Math.PI, false);
			cx.stroke();
			break;
		}
		case "work": {
			// 公文包
			cx.beginPath();
			cx.rect(-6, -2.5, 12, 8);
			cx.stroke();
			cx.beginPath();
			cx.moveTo(-2.5, -2.5);
			cx.lineTo(-2.5, -5);
			cx.lineTo(2.5, -5);
			cx.lineTo(2.5, -2.5);
			cx.moveTo(-2.5, -2.5);
			cx.lineTo(-2.5, 5.5);
			cx.moveTo(2.5, -2.5);
			cx.lineTo(2.5, 5.5);
			cx.stroke();
			break;
		}
		case "bills": {
			// 小票 + $
			cx.beginPath();
			cx.moveTo(-4.5, -6);
			cx.lineTo(4.5, -6);
			cx.lineTo(4.5, 6);
			cx.lineTo(2.2, 4.4);
			cx.lineTo(0, 6);
			cx.lineTo(-2.2, 4.4);
			cx.lineTo(-4.5, 6);
			cx.closePath();
			cx.stroke();
			cx.beginPath();
			cx.moveTo(0, -3.4);
			cx.lineTo(0, 2.8);
			cx.moveTo(1.8, -2.2);
			cx.quadraticCurveTo(-2.2, -2.8, -1.6, -0.5);
			cx.quadraticCurveTo(2.2, 0.2, 1.6, 1.8);
			cx.quadraticCurveTo(0.2, 2.6, -1.8, 1.8);
			cx.stroke();
			break;
		}
		case "delivery": {
			// 配送小货车
			cx.beginPath();
			cx.moveTo(-6.5, 2.5);
			cx.lineTo(-6.5, -4);
			cx.lineTo(1.5, -4);
			cx.lineTo(1.5, 2.5);
			cx.moveTo(1.5, -1.5);
			cx.lineTo(4.8, -1.5);
			cx.lineTo(6.5, 0.8);
			cx.lineTo(6.5, 2.5);
			cx.lineTo(-6.5, 2.5);
			cx.stroke();
			cx.beginPath();
			cx.arc(-3.5, 3.8, 1.7, 0, Math.PI * 2);
			cx.stroke();
			cx.beginPath();
			cx.arc(3.8, 3.8, 1.7, 0, Math.PI * 2);
			cx.stroke();
			break;
		}
	}

	cx.restore();
}

interface ArcSegment {
	idx: number;
	name: string;
	amount: number;
	glyph: ExpenseGlyph;
	startAngle: number;
	endAngle: number;
	span: number;
}

const ACTIVE_GREEN = "#2DC653";
const INACTIVE_PILL = "#EBEBEB";
const INACTIVE_ICON = "#8E8E93";
const INACTIVE_TEXT = "#9A9A9F";
const CARD_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 10px 30px -6px rgba(0,0,0,0.07), 0 1px 3px rgba(0,0,0,0.04)";

function normalizeAngle(a: number): number {
	const tau = Math.PI * 2;
	return ((a % tau) + tau) % tau;
}

function buildSegments(items: ExpenseItem[], radius: number, thickness: number): ArcSegment[] {
	const raw = items.slice(0, 8);
	const total = Math.max(expenseTotal(raw), 0.01);
	const n = raw.length;
	const gapPx = n >= 6 ? 5 : 7;
	const gapAngle = (thickness + gapPx) / radius;
	const available = Math.max(0, Math.PI * 2 - n * gapAngle);

	// 从左上角顺时针起排（对标参考图：上方长弧 → 右侧 → 底部小圆 → 左侧长弧）
	let cursor = -Math.PI * 0.72;
	return raw.map((item, idx) => {
		const span = available * (item.amount / total);
		const startAngle = cursor;
		const endAngle = cursor + span;
		cursor = endAngle + gapAngle;
		return {
			idx,
			name: item.name,
			amount: item.amount,
			glyph: inferGlyph(item, idx),
			startAngle,
			endAngle,
			span,
		};
	});
}

export function ExpenseCard(props: ExpenseCardProps) {
	const cur = props.currency ?? "";
	const total = expenseTotal(props.items);
	const moneyWith = (n: number) => `${cur}${money(n)}`;
	const medium = isMediumWidget(props.size);
	const frame = widgetFrameStyle(props.size, props.width);
	const hoveredIdx = signal<number | null>(null);
	const pinnedIdx = signal<number | null>(null);
	const activeIdx = () => hoveredIdx() ?? pinnedIdx();

	const ringBox = medium ? 236 : 228;
	const ringCenter = ringBox / 2;
	const ringR = ringBox * 0.375;
	const ringThickness = ringBox * 0.148;
	const segments = buildSegments(props.items, ringR, ringThickness);

	const activeSeg = () => {
		const i = activeIdx();
		return i !== null ? segments[i] ?? null : null;
	};
	const spentSuffix = cur === "$" || cur === "USD" ? "spent" : "支出";
	const accessibility = `记账 ${props.title}，${props.items.length} 笔，合计 ${moneyWith(total)}`;

	const hitTestRing = (px: number, py: number): number | null => {
		const dx = px - ringCenter;
		const dy = py - ringCenter;
		const dist = Math.hypot(dx, dy);
		if (Math.abs(dist - ringR) > ringThickness * 0.65) return null;
		const angle = normalizeAngle(Math.atan2(dy, dx));
		const capPad = (ringThickness * 0.52) / ringR;
		for (const seg of segments) {
			const s = normalizeAngle(seg.startAngle - capPad);
			const e = normalizeAngle(seg.endAngle + capPad);
			const hit = s <= e ? angle >= s && angle <= e : angle >= s || angle <= e;
			if (hit) return seg.idx;
		}
		return null;
	};

	const drawRing = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
		cx.clearRect(0, 0, size.width, size.height);
		const cxPos = size.width / 2;
		const cyPos = size.height / 2;
		const r = Math.min(size.width, size.height) * 0.375;
		const thick = Math.min(size.width, size.height) * 0.148;
		const active = activeIdx();

		for (const seg of segments) {
			const isActive = active === seg.idx;
			cx.save();
			cx.strokeStyle = isActive ? ACTIVE_GREEN : INACTIVE_PILL;
			cx.lineWidth = thick;
			cx.lineCap = "round";
			cx.beginPath();
			// span 为 0 时补极小弧角，保证 Canvas 绘出完整正圆胶囊。
			const endA = seg.span < 0.002 ? seg.startAngle + 0.002 : seg.endAngle;
			cx.arc(cxPos, cyPos, r, seg.startAngle, endA, false);
			cx.stroke();

			const iconColor = isActive ? "#111111" : INACTIVE_ICON;
			const textColor = isActive ? "#111111" : INACTIVE_TEXT;

			if (seg.span >= 0.56) {
				// 长弧段：一端印金额，一端印品类图标（完全复刻参考图）
				const startInset = Math.min(0.06, seg.span * 0.12);
				const endInset = Math.min(0.06, seg.span * 0.12);
				const aStart = seg.startAngle + startInset;
				const aEnd = seg.endAngle - endInset;
				// 左侧垂直大弧（位于左半圆）把图标放上端、金额放下端；其余弧段金额在起端、图标在尾端。
				const midA = (seg.startAngle + seg.endAngle) / 2;
				const onLeftHalf = Math.cos(midA) < -0.35;
				const iconAngle = onLeftHalf ? aEnd : aEnd;
				const labelAngle = onLeftHalf ? aStart : aStart;

				const ix = cxPos + r * Math.cos(iconAngle);
				const iy = cyPos + r * Math.sin(iconAngle);
				cx.save();
				cx.translate(ix, iy);
				drawGlyph(cx, seg.glyph, iconColor, 0.96);
				cx.restore();

				const lx = cxPos + r * Math.cos(labelAngle);
				const ly = cyPos + r * Math.sin(labelAngle);
				cx.fillStyle = textColor;
				cx.font = "500 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
				cx.textAlign = "center";
				cx.textBaseline = "middle";
				cx.fillText(moneyWith(seg.amount), lx, ly);
			} else {
				// 短弧段或圆点胶囊：居中绘制品类图标
				const midA = (seg.startAngle + seg.endAngle) / 2;
				const ix = cxPos + r * Math.cos(midA);
				const iy = cyPos + r * Math.sin(midA);
				cx.save();
				cx.translate(ix, iy);
				drawGlyph(cx, seg.glyph, iconColor, 0.96);
				cx.restore();
			}
			cx.restore();
		}
	};

	const ringView = (
		<View
			onMouseMove={(e) => {
				const hit = hitTestRing(e.position.x, e.position.y);
				if (hit !== hoveredIdx()) hoveredIdx.set(hit);
			}}
			onMouseLeave={() => hoveredIdx.set(null)}
			onPress={() => {
				const h = hoveredIdx();
				if (h === null) {
					pinnedIdx.set(null);
					return;
				}
				pinnedIdx.set(pinnedIdx() === h ? null : h);
			}}
			style={{
				width: ringBox,
				height: ringBox,
				position: "relative",
				alignItems: "center",
				justifyContent: "center",
				cursor: hoveredIdx() !== null ? "pointer" : "default",
				flexShrink: 0,
			}}
		>
			<Canvas
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					pointerEvents: "none",
				}}
				draw={drawRing}
			/>

			{/* 圆心实时读数：默认总支出，悬停/选中弧段时即时切换为该品类 */}
			<View
				style={{
					alignItems: "center",
					justifyContent: "center",
					gap: 1,
					maxWidth: ringBox * 0.54,
					pointerEvents: "none",
				}}
			>
				<Text
					style={{
						fontSize: 12.5,
						lineHeight: 16,
						fontWeight: "500",
						color: "#76767A",
						numberOfLines: 1,
						textAlign: "center",
					}}
				>
					{activeSeg() ? activeSeg()!.name : cur === "$" ? "Total" : "合计"}
				</Text>
				<Text
					style={{
						fontSize: 32,
						lineHeight: 37,
						fontWeight: "700",
						letterSpacing: -1,
						color: "#111111",
						...MONEY,
						numberOfLines: 1,
					}}
				>
					{moneyWith(activeSeg() ? activeSeg()!.amount : total)}
				</Text>
				<Text
					style={{
						fontSize: 12.5,
						lineHeight: 16,
						fontWeight: "500",
						color: "#76767A",
					}}
				>
					{spentSuffix}
				</Text>
			</View>
		</View>
	);

	if (medium) {
		return (
			<View
				testID={props.testID ?? "expense-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					paddingHorizontal: 24,
					paddingVertical: 20,
					borderRadius: 28,
					backgroundColor: "#FFFFFF",
					boxShadow: CARD_SHADOW,
					flexDirection: "row",
					alignItems: "center",
					gap: 22,
				}}
			>
				<View style={{ alignItems: "center", justifyContent: "center", gap: 4 }}>
					<Text
						style={{
							alignSelf: "flex-start",
							fontSize: 17,
							lineHeight: 22,
							fontWeight: "600",
							color: "#111111",
							numberOfLines: 1,
						}}
					>
						{props.title}
					</Text>
					{ringView}
				</View>

				{/* 右侧交互明细列表：与左侧圆环双向联动高亮 */}
				<View style={{ flex: 1, minWidth: 0, gap: 4, justifyContent: "center" }}>
					{segments.map((seg) => {
						const isAct = () => activeIdx() === seg.idx;
						const pct = Math.round((seg.amount / Math.max(total, 0.01)) * 100);
						return (
							<View
								role="button"
								accessibilityLabel={`${seg.name} ${moneyWith(seg.amount)}`}
								onMouseEnter={() => hoveredIdx.set(seg.idx)}
								onMouseLeave={() => {
									if (hoveredIdx() === seg.idx) hoveredIdx.set(null);
								}}
								onPress={() => pinnedIdx.set(pinnedIdx() === seg.idx ? null : seg.idx)}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 10,
									paddingHorizontal: 10,
									paddingVertical: 6,
									borderRadius: 12,
									backgroundColor: isAct() ? "rgba(45, 198, 83, 0.14)" : "transparent",
									cursor: "pointer",
									...MOTION_FEEDBACK,
								}}
								hoverStyle={{ backgroundColor: isAct() ? "rgba(45, 198, 83, 0.16)" : "rgba(0,0,0,0.035)" }}
							>
								<View
									style={{
										width: 8,
										height: 8,
										borderRadius: 4,
										backgroundColor: isAct() ? ACTIVE_GREEN : "#D4D4D8",
										flexShrink: 0,
									}}
								/>
								<Text
									style={{
										flex: 1,
										minWidth: 0,
										fontSize: 13,
										fontWeight: isAct() ? "600" : "500",
										color: "#111111",
										numberOfLines: 1,
									}}
								>
									{seg.name}
								</Text>
								<Text
									style={{
										fontSize: 11.5,
										color: "#8E8E93",
										...MONEY,
										flexShrink: 0,
									}}
								>
									{`${pct}%`}
								</Text>
								<Text
									style={{
										fontSize: 13,
										fontWeight: "600",
										color: isAct() ? "#15803D" : "#111111",
										...MONEY,
										flexShrink: 0,
									}}
								>
									{moneyWith(seg.amount)}
								</Text>
							</View>
						);
					})}
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "expense-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				paddingHorizontal: 22,
				paddingTop: 20,
				paddingBottom: 14,
				borderRadius: 28,
				backgroundColor: "#FFFFFF",
				boxShadow: CARD_SHADOW,
				justifyContent: "space-between",
			}}
		>
			<Text
				style={{
					fontSize: 18,
					lineHeight: 22,
					fontWeight: "600",
					letterSpacing: -0.3,
					color: "#111111",
					numberOfLines: 1,
				}}
			>
				{props.title}
			</Text>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
				{ringView}
			</View>
		</View>
	);
}

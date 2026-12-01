// GridCard —— 网格测试卡：只画卡片网格的线，不放任何内容。
//
// 用途是量尺寸与对齐：打开就看得到这张卡占了多少格、格子对不齐、边距是否一致。
//
// 网格口径（与 WIDGET_SIZE 对齐）：
// - 单元格 75pt，宽高各取 4 / 6 / 8 格（2 的倍数，最小 4），上限 8×8；
// - 4×4 = 300×300（等同 `small`），8×4 = 600×300（等同 `medium`）；
// - 每条格线单线绘制（每格只画右、下两边），不留内边距，格子严格等宽等高。

import { View, type JSX, type ViewStyle } from "nsgo";
import { T } from "./kit";
import { WIDGET_CARD_SHADOW } from "./kit-widget";

/** 网格单元格边长（pt）。 */
export const CARD_GRID_CELL = 75;
/** 网格最小格数（2 的倍数，最小 4）。 */
export const CARD_GRID_MIN = 4;
/** 网格最大格数（宽高上限各 8 格）。 */
export const CARD_GRID_MAX = 8;

/** 合法格数：4 / 6 / 8。 */
export type GridSpan = 4 | 6 | 8;

/** 收敛任意数字到合法格数（就近取偶数并夹到 4…8）。 */
export function normalizeGridSpan(value?: number): GridSpan {
	const n = Number.isFinite(value) ? Math.round(Number(value) / 2) * 2 : CARD_GRID_MIN;
	const clamped = Math.min(CARD_GRID_MAX, Math.max(CARD_GRID_MIN, n));
	return clamped as GridSpan;
}

/** 按格数换算卡片像素尺寸。 */
export function gridCardSize(cols?: number, rows?: number): { width: number; height: number } {
	return {
		width: normalizeGridSpan(cols) * CARD_GRID_CELL,
		height: normalizeGridSpan(rows) * CARD_GRID_CELL,
	};
}

export interface GridCardProps {
	/** 横向格数（4 / 6 / 8，默认 8）。 */
	cols?: number;
	/** 纵向格数（4 / 6 / 8，默认 4）。 */
	rows?: number;
	style?: ViewStyle;
}

/** 一格：只画右边与下边，相邻格共用一条线。 */
function GridCell(props: { line: string }): JSX.Element {
	return (
		<View
			style={{
				width: CARD_GRID_CELL,
				height: CARD_GRID_CELL,
				borderRightWidth: 1,
				borderBottomWidth: 1,
				borderRightColor: props.line,
				borderBottomColor: props.line,
			}}
		/>
	);
}

export function GridCard(props: GridCardProps): JSX.Element {
	const cols = normalizeGridSpan(props.cols ?? 8);
	const rows = normalizeGridSpan(props.rows ?? 4);
	const { width, height } = gridCardSize(cols, rows);

	return (
		<View
			style={{
				width,
				maxWidth: "100%",
				height,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: WIDGET_CARD_SHADOW,
				overflow: "hidden",
				...(props.style ?? {}),
			}}
		>
			<View style={{ flexDirection: "row", flexWrap: "wrap" }}>
				<Each of={Array.from({ length: cols * rows }, (_, i) => i)} key={(i) => i}>
					{() => <GridCell line={T.border} />}
				</Each>
			</View>
		</View>
	);
}

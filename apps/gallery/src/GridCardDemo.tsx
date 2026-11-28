// 网格测试卡活示例：同一张卡在全部网格规格间切换（宽高各取 4 / 6 / 8，共 9 档），
// 让「单元格 75、宽高取 2 的倍数且最小 4、上限 8×8」的口径在画廊里直接看得见。
// 卡片本身只有网格线，不放内容。

import { Text, View, type JSX } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { GridCard, type GridSpan } from "../../../shared/components/src/kit/kit-grid-card";
import { currentGridCardSpan, setGridCardSpan } from "./card-size";

const SPANS: GridSpan[] = [4, 6, 8];

/** 全部合法规格：宽 × 高各取 4 / 6 / 8，共 9 档（按高分组、宽递增）。 */
const SIZES: { cols: GridSpan; rows: GridSpan }[] = SPANS.flatMap((rows) =>
	SPANS.map((cols) => ({ cols, rows })),
);

/** 默认停在 8×4（等同既有 medium 600×300）；规格与右栏检查器共用一份状态。 */
export function GridCardDemo(): JSX.Element {
	const current = () => currentGridCardSpan() as (typeof SIZES)[number];
	return (
		<View style={{ gap: 14, alignItems: "flex-start" }}>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
				{SIZES.map((size) => {
					const selected = () => current().cols === size.cols && current().rows === size.rows;
					return (
						<View
							role="button"
							accessibilityLabel={`${size.cols}×${size.rows}`}
							onPress={() => setGridCardSpan(size)}
							style={{
								height: 28,
								paddingHorizontal: 11,
								borderRadius: 999,
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
								backgroundColor: selected() ? T.accentSoft : T.hoverTint,
								borderWidth: 1,
								borderColor: selected() ? T.accent : "transparent",
							}}
						>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									fontWeight: "600",
									color: selected() ? T.accent : T.foreground,
									fontVariant: ["tabular-nums"],
								}}
							>
								{`${size.cols}×${size.rows}`}
							</Text>
						</View>
					);
				})}
			</View>

			<Each of={[current()]} key={(size) => `${size.cols}x${size.rows}`}>
				{(size) => <GridCard cols={size().cols} rows={size().rows} />}
			</Each>

			<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>
				卡片网格：单元格 75pt · 宽高只取 2 的倍数且最小 4（4 / 6 / 8）· 上限 8×8
			</Text>
		</View>
	);
}

// 右栏 —— 检查器（全组件统一极简口径，不做属性 / 变体 / 尺寸 / 文案编辑）：
// - 顶部常驻：移动端 / 桌面端 切换 Tabs
// - 组件名 + 复制
// - 主题颜色（浅色 / 深色）
// - 背景（控制整个舞台背景色，五色色板 + 恢复默认）

import { Clipboard, Scroll, signal, Text, View } from "nsh";
import { colorScheme, setColorScheme } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { ColorSwatch } from "../../../shared/components/src/kit/kit-colors";
import { navItemOf, navSectionOf, type Preview } from "./nav";
import { CARD_GRID_CELL } from "../../../shared/components/src/kit/kit-grid-card";
import { cardGridSize } from "./card-size";

export interface InspectorProps {
	/** 当前正在查看的组件 id。 */
	activeId: () => string;
	/** 当前端档：移动端 / 桌面端。 */
	preview: () => Preview;
	onPreview: (mode: Preview) => void;
	/** 整个舞台的背景色（空串 = 默认主题底色）。 */
	canvasBg: () => string;
	onCanvasBg: (bg: string) => void;
}

const labelStyle = { fontSize: 11, fontWeight: "600", color: color.mutedForeground } as const;

const PREVIEW_ORDER: Preview[] = ["mobile", "desktop"];
const PREVIEW_LABELS = ["移动端", "桌面端"];

/** 舞台背景五色板：白 / 浅灰 / 深 / 强调蓝 / 紫。 */
const BG_PALETTE = ["#ffffff", "#f5f5f5", "#171717", "#0d99ff", "#7c3aed"];

export function Inspector(props: InspectorProps) {
	const id = () => props.activeId();
	const item = () => navItemOf(id());
	const gridSize = () => (navSectionOf(id()) === "cards" ? cardGridSize(id()) : null);
	const copied = signal("");

	const copyComponent = () => {
		const payload = `${item()?.label ?? id()}（${id()}）`;
		void Clipboard.writeText(payload);
		copied.set(payload);
		setTimeout(() => copied.set(""), 1600);
	};

	const scheme = () => colorScheme();

	return (
		<View style={{ width: 280, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border }}>
			{/* 顶部常驻：移动端 / 桌面端切换 */}
			<View style={{ paddingHorizontal: space.x3, paddingTop: space.x3 }}>
				<Tabs
					tabs={PREVIEW_LABELS}
					label="组件端档"
					size="sm"
					width="100%"
					active={() => PREVIEW_ORDER.indexOf(props.preview())}
					onChange={(index) => props.onPreview(PREVIEW_ORDER[index]!)}
				/>
			</View>

			<Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: space.x3, gap: space.x3 }}>
				{/* 组件名 + 复制 */}
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.x2 }}>
					<Text style={{ flex: 1, fontSize: text.base.size, fontWeight: "700", color: color.foreground, numberOfLines: 1 }}>
						{item()?.label ?? id()}
					</Text>
					<StyledButton
						label={() => (copied() !== "" ? "已复制" : "复制")}
						variant={3}
						size="sm"
						onPress={() => copyComponent()}
					/>
				</View>

				{/* 网格尺寸：卡片页写明这张卡占多少格（网格卡跟随规格切换） */}
				<If when={gridSize() !== null}>
					<View style={{ gap: 4 }}>
						<Text style={labelStyle}>网格尺寸</Text>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
							<Text
								style={{
									fontSize: 18,
									lineHeight: 22,
									fontWeight: "700",
									color: color.foreground,
									fontVariant: ["tabular-nums"],
								}}
							>
								{`${gridSize()?.cols} × ${gridSize()?.rows}`}
							</Text>
							<Text style={{ fontSize: 11.5, color: color.mutedForeground, fontVariant: ["tabular-nums"] }}>
								{`${(gridSize()?.cols ?? 0) * CARD_GRID_CELL} × ${(gridSize()?.rows ?? 0) * CARD_GRID_CELL} pt`}
							</Text>
						</View>
					</View>
				</If>

				{/* 主题颜色：深浅色切换 */}
				<View style={{ gap: 4 }}>
					<Text style={labelStyle}>主题颜色</Text>
					<Tabs
						tabs={["浅色", "深色"]}
						active={() => (scheme() === "dark" ? 1 : 0)}
						onChange={(index) => setColorScheme(index === 1 ? "dark" : "light")}
						width="100%"
					/>
				</View>

				{/* 舞台背景：整个舞台的背景色 */}
				<View style={{ gap: 4 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={labelStyle}>背景</Text>
						<StyledButton label="恢复默认" variant={4} size="sm" onPress={() => props.onCanvasBg("")} />
					</View>
					<ColorSwatch colors={BG_PALETTE} value={props.canvasBg} onSelect={(next) => props.onCanvasBg(next)} />
				</View>
			</Scroll>
		</View>
	);
}

// RecipeCard —— 食谱卡：菜名 / 用时份数 / 配料 / 步骤。
//
// 数据由调用方给（任务结果里的 ```recipe 围栏，见 `shared/ui/src/card-directive.ts`）：
// 食谱是生成型内容（模型知识 / 工具结果，同 Mermaid 先例），组件只排版，
// 不做营养计算、不改步骤顺序。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface RecipeMeta {
	/** 总用时（「25 分钟」）。 */
	time?: string;
	/** 份数（「2 人份」）。 */
	servings?: string;
	/** 难度（「简单」）。 */
	difficulty?: string;
}

export interface RecipeCardProps {
	/** 菜名。 */
	name: string;
	/** 用时 / 份数 / 难度。 */
	meta?: RecipeMeta;
	/** 配料，每条一行（「鸡蛋 2 个」）。 */
	ingredients: string[];
	/** 步骤，按顺序。 */
	steps: string[];
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const ICON_TILE: ViewStyle = {
	width: 34,
	height: 34,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
};

const NAME: TextStyle = {
	fontSize: 15,
	lineHeight: 20,
	fontWeight: "600",
	numberOfLines: 1,
};

const META_CHIP: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 5,
	paddingHorizontal: 9,
	paddingVertical: 4,
	borderRadius: 999,
	backgroundColor: T.surfaceSecondary,
	flexShrink: 1,
};

const META_TEXT: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	numberOfLines: 1,
};

const SECTION: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	letterSpacing: 0.4,
};

const INGREDIENT: TextStyle = {
	fontSize: 13,
	lineHeight: 19,
	numberOfLines: 1,
};

const STEP_TEXT: TextStyle = {
	fontSize: 13,
	lineHeight: 19,
	flex: 1,
	minWidth: 0,
};

const STEP_NUM_TILE: ViewStyle = {
	width: 20,
	height: 20,
	borderRadius: 999,
	backgroundColor: T.accentSoft,
	alignItems: "center",
	justifyContent: "center",
	flexShrink: 0,
};

const STEP_NUM: TextStyle = {
	fontSize: 11,
	lineHeight: 20,
	fontWeight: "600",
	fontVariant: ["tabular-nums"],
	color: T.accentSoftFg,
};

export function RecipeCard(props: RecipeCardProps) {
	const meta = props.meta;
	const chips: { icon: "clock" | "users" | "sparkle"; text: string }[] = [];
	if (meta?.time) chips.push({ icon: "clock", text: meta.time });
	if (meta?.servings) chips.push({ icon: "users", text: meta.servings });
	if (meta?.difficulty) chips.push({ icon: "sparkle", text: meta.difficulty });

	return (
		<View
			testID={props.testID ?? "recipe-card"}
			role="group"
			accessibilityLabel={`食谱 ${props.name}，${props.ingredients.length} 种配料，${props.steps.length} 步`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}>
				<View style={{ ...ICON_TILE, backgroundColor: T.accentSoft }}>
					<Icons name="book" size={18} color={T.accentSoftFg} />
				</View>
				<Text style={{ ...NAME, color: T.foreground, flex: 1, minWidth: 0 }}>{props.name}</Text>
			</View>

			<If when={chips.length > 0}>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 16, paddingBottom: 12 }}>
					<Each of={chips} key={(chip) => chip.text}>
						{(chip) => (
							<View style={META_CHIP}>
								<Icons name={chip().icon} size={12} color={T.muted} />
								<Text style={{ ...META_TEXT, color: T.foreground }}>{chip().text}</Text>
							</View>
						)}
					</Each>
				</View>
			</If>

			<View style={{ height: 1, marginHorizontal: 16, backgroundColor: T.surfaceSeparator }} />

			<Scroll scrollbar={false} style={{ maxHeight: 300 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<Text style={{ ...SECTION, color: T.muted, paddingBottom: 8 }}>配料</Text>
				{props.ingredients.map((line) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 3 }}>
						<View style={{ width: 4, height: 4, borderRadius: 999, backgroundColor: T.accentSoftFg, flexShrink: 0 }} />
						<Text style={{ ...INGREDIENT, color: T.foreground, flex: 1, minWidth: 0 }}>{line}</Text>
					</View>
				))}

				<View style={{ height: 1, marginTop: 10, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />

				<Text style={{ ...SECTION, color: T.muted, paddingBottom: 8 }}>步骤</Text>
				{props.steps.map((step, index) => (
					<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9, paddingBottom: index < props.steps.length - 1 ? 10 : 0 }}>
						<View style={STEP_NUM_TILE}>
							<Text style={STEP_NUM}>{index + 1}</Text>
						</View>
						<Text style={{ ...STEP_TEXT, color: T.foreground }}>{step}</Text>
					</View>
				))}
			</Scroll>
		</View>
	);
}

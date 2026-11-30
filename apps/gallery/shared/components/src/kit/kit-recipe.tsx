// RecipeCard —— 食谱卡：菜名 / 用时份数 / 配料 / 步骤。
//
// 数据由调用方给（任务结果里的 ```recipe 围栏，见 `shared/ui/src/card-directive.ts`）：
// 食谱是生成型内容（模型知识 / 工具结果，同 Mermaid 先例），组件只排版，
// 不做营养计算、不改步骤顺序。

import { Scroll, Text, View, colorScheme, signal } from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { T, TShadow } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

const WARM = "#EA580C";

export function RecipeCard(props: RecipeCardProps) {
	const medium = isMediumWidget(props.size);
	const tab = signal<"ingredients" | "steps">("ingredients");
	const meta = props.meta;
	const chips: { icon: "clock" | "users" | "sparkle"; text: string }[] = [];
	if (meta?.time) chips.push({ icon: "clock", text: meta.time });
	if (meta?.servings) chips.push({ icon: "users", text: meta.servings });
	if (meta?.difficulty) chips.push({ icon: "sparkle", text: meta.difficulty });

	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.1);
	const warmFg = () => (colorScheme() === "dark" ? "#FB923C" : "#C2410C");

	const metaChipsRow = (
		<If when={chips.length > 0}>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
				{chips.map((chip) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 4,
							paddingHorizontal: 8,
							paddingVertical: 3,
							borderRadius: 999,
							backgroundColor: T.hoverTint,
						}}
					>
						<Icons name={chip.icon} size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
							{chip.text}
						</Text>
					</View>
				))}
			</View>
		</If>
	);

	const ingredientsList = (
		<View style={{ gap: 6 }}>
			{props.ingredients.map((line) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
						paddingHorizontal: 10,
						paddingVertical: 6,
						borderRadius: 10,
						backgroundColor: T.hoverTint,
					}}
				>
					<View style={{ width: 5, height: 5, borderRadius: 999, backgroundColor: WARM, flexShrink: 0 }} />
					<Text style={{ fontSize: 12.5, lineHeight: 17, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{line}
					</Text>
				</View>
			))}
		</View>
	);

	const stepsList = (
		<View style={{ gap: 8 }}>
			{props.steps.map((step, index) => (
				<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 9 }}>
					<View
						style={{
							width: 20,
							height: 20,
							borderRadius: 999,
							backgroundColor: widgetAlpha(WARM, tintAlpha()),
							alignItems: "center",
							justifyContent: "center",
							flexShrink: 0,
							marginTop: 1,
						}}
					>
						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: warmFg() }}>
							{index + 1}
						</Text>
					</View>
					<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0 }}>
						{step}
					</Text>
				</View>
			))}
		</View>
	);

	return (
		<View
			testID={props.testID ?? "recipe-card"}
			role="group"
			accessibilityLabel={`食谱 ${props.name}，${props.ingredients.length} 种配料，${props.steps.length} 步`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 10,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, minHeight: 0, gap: 10 }}>
						{/* Small 顶栏：菜名 + 耗时/份数 */}
						<View style={{ gap: 6 }}>
							<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
								<Text style={{ fontSize: 16, lineHeight: 21, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
									{props.name}
								</Text>
								<View
									style={{
										paddingHorizontal: 8,
										paddingVertical: 3,
										borderRadius: 999,
										backgroundColor: widgetAlpha(WARM, tintAlpha()),
										flexShrink: 0,
									}}
								>
									<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: warmFg() }}>
										{`${props.steps.length} 步`}
									</Text>
								</View>
							</View>
							{metaChipsRow}
						</View>

						{/* 分段切换：配料 / 步骤（防止 300×300 拥挤截断） */}
						<View
							style={{
								flexDirection: "row",
								padding: 3,
								borderRadius: 12,
								backgroundColor: T.hoverTint,
								gap: 3,
							}}
						>
							{([
								["ingredients", `配料 (${props.ingredients.length})`],
								["steps", `步骤 (${props.steps.length})`],
							] as const).map(([key, label]) => {
								const active = () => tab() === key;
								return (
									<Button
										onPress={() => tab.set(key)}
										accessibilityLabel={label}
										style={{
											flex: 1,
											height: 28,
											borderRadius: 9,
											alignItems: "center",
											justifyContent: "center",
											backgroundColor: active() ? T.surface : "transparent",
											boxShadow: active() ? TShadow.surface : undefined,
											cursor: "pointer",
											...MOTION_FEEDBACK,
										}}
										activeStyle={{ transform: [{ scale: 0.97 }] }}
										focusStyle={{ boxShadow: FOCUS_RING }}
									>
										<Text
											style={{
												...WIDGET_NUM,
												fontSize: 12,
												lineHeight: 16,
												fontWeight: active() ? "600" : "500",
												color: active() ? T.foreground : T.muted,
											}}
										>
											{label}
										</Text>
									</Button>
								);
							})}
						</View>

						<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }}>
							<If when={tab() === "ingredients"} else={stepsList}>
								{ingredientsList}
							</If>
						</Scroll>
					</View>
				}
			>
				{/* Medium 左栏：菜名 + 元信息 + 配料清单 */}
				<View style={{ width: 228, flexShrink: 0, minHeight: 0, gap: 10 }}>
					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 18, lineHeight: 24, fontWeight: "600", color: T.foreground, numberOfLines: 2 }}>
							{props.name}
						</Text>
						{metaChipsRow}
					</View>

					<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: T.muted }}>
						{`配料 · ${props.ingredients.length} 项`}
					</Text>

					<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }}>
						{ingredientsList}
					</Scroll>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：完整步骤 */}
				<View style={{ flex: 1, minWidth: 0, minHeight: 0, gap: 10 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
							做法步骤
						</Text>
						<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
							{`共 ${props.steps.length} 步`}
						</Text>
					</View>
					<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }}>
						{stepsList}
					</Scroll>
				</View>
			</If>
		</View>
	);
}

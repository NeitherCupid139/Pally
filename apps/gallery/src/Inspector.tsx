// 右栏 —— 检查器（Figma Design 面板的收敛口径，2026-11-18 人工指示两轮：
// 属性编辑 / 大小 / 外观 / 信息介绍全部去掉，单选只给**组件名**；可调的只剩
// **背景**（帧实例底色，五色色板）与**布局**的水平对齐组）。
//
// 顶部常驻：**卡片三端档**（移动端 / 平板 / 电脑，套件 Tabs——2026-11-18
// 人工指示从底部工具条挪来，只有卡片页显示）。
//
// 无选中：当前页信息。单选：组件名 + **主题颜色**（深浅色切换，套件令牌是
// 读取时求值的 Proxy，整画布跟着翻）+ **背景**（五色色板 + 恢复默认）+
// **布局**（帧在画布行内的水平对齐，套件 ToggleButton 连体组）+ **复制**
// （组件名与 id 到剪贴板，套件 StyledButton）。多选：计数与清单。
// 形态切换走左栏悬浮的变体浮层（VariantFlyout），不再住这里。

import { Clipboard, Scroll, signal, Text, View, type Signal } from "nsh";
import { colorScheme, setColorScheme } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { ToggleButton } from "../../../shared/components/src/kit/kit-buttons";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { ColorSwatch } from "../../../shared/components/src/kit/kit-colors";
import {
	DEVICE_SIZE_ORDER,
	DEVICE_SIZE_SPEC,
	galleryDeviceSize,
	setDeviceSize,
} from "./card-size";
import { navItemOf } from "./nav";

export interface InspectorProps {
	/** 当前页（无选中时显示页面信息）。 */
	pageTitle: () => string;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected: () => string[];
	/** 这一页有没有卡片帧（有才给三端档切换）。 */
	hasCards: () => boolean;
	/** 帧实例底色覆盖（「背景」五色板写它，画布帧读它渲染）。 */
	frameStyles: Signal<Record<string, { bg?: string }>>;
	/** 画布行的水平对齐（布局组写它，画布实时生效）。 */
	rowJustify: () => string;
	onRowJustify: (value: string) => void;
}

const labelStyle = { fontSize: 11, fontWeight: "600", color: color.mutedForeground } as const;

/** 布局组：值与 Figma 的对齐图标一一对应。 */
const JUSTIFY_ITEMS = [
	{ value: "flex-start", label: "左", icon: "align-start-horizontal" },
	{ value: "center", label: "中", icon: "align-center-horizontal" },
	{ value: "flex-end", label: "右", icon: "align-end-horizontal" },
] as const;

/** 背景五色板（人工指示：5 种就够）——白 / 浅灰 / 深 / 强调蓝 / 紫。 */
const BG_PALETTE = ["#ffffff", "#f5f5f5", "#171717", "#0d99ff", "#7c3aed"];

/** 连体按钮组的 1px 分隔线（与 ToggleButtonGroup 同款）。 */
function GroupSeparator() {
	return <View style={{ width: 1, height: "50%", backgroundColor: "rgba(24,24,27,0.15)", alignSelf: "center" }} />;
}

export function Inspector(props: InspectorProps) {
	const ids = () => props.selected();
	const sel = () => (ids().length === 1 ? ids()[0]! : "");
	const item = () => (sel() ? navItemOf(sel()) : undefined);
	const multiNames = () =>
		ids()
			.map((id) => navItemOf(id)?.label ?? id)
			.join("、");
	const copied = signal("");
	const copyComponent = () => {
		const payload = `${item()?.label ?? sel()}（${sel()}）`;
		void Clipboard.writeText(payload);
		copied.set(payload);
		setTimeout(() => copied.set(""), 1600);
	};
	const scheme = () => colorScheme();
	const bgOf = () => props.frameStyles()[sel()]?.bg ?? "";
	const setBackground = (bg: string) =>
		props.frameStyles.set({ ...props.frameStyles(), [sel()]: { bg } });
	const resetBackground = () => {
		const next = { ...props.frameStyles() };
		delete next[sel()];
		props.frameStyles.set(next);
	};

	return (
		<View style={{ width: 280, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border }}>
			{/* 卡片三端档：套件 Tabs（人工指示：档位住右栏，不在底部工具条） */}
			<If when={props.hasCards()}>
				<View style={{ paddingHorizontal: space.x3, paddingTop: space.x3 }}>
					<Tabs
						tabs={DEVICE_SIZE_ORDER.map((size) => DEVICE_SIZE_SPEC[size].label)}
						label="卡片三端档"
						size="sm"
						width="100%"
						active={() => DEVICE_SIZE_ORDER.indexOf(galleryDeviceSize())}
						onChange={(index) => setDeviceSize(DEVICE_SIZE_ORDER[index]!)}
					/>
				</View>
			</If>
			{/* 多选：框选的批次，只给计数与清单 */}
			<If when={ids().length > 1}>
				<View style={{ padding: space.x3, gap: space.x2 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
						{`已选 ${String(ids().length)} 个组件`}
					</Text>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.secondaryForeground, numberOfLines: 4 }}>
						{multiNames()}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 18, color: color.mutedForeground }}>
						多选只作查看；点选其中一个帧回到单选。
					</Text>
				</View>
			</If>
			<If when={ids().length === 0}>
				<View style={{ padding: space.x3, gap: space.x2 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
						{props.pageTitle()}
					</Text>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
						在画布或左侧图层里点选一个组件，这里给出它的信息；悬浮图层行可快选形态。
					</Text>
				</View>
			</If>
				<If when={ids().length === 1}>
					<Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: space.x3, gap: space.x3 }}>
						{/* 头：组件名（人工指示：介绍与 id 都不要，名字就够） */}
						<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
							{item()?.label ?? sel()}
						</Text>

						{/* 主题颜色：深浅色切换（令牌是读取时求值的 Proxy，整画布跟着翻） */}
					<View style={{ gap: 4 }}>
						<Text style={labelStyle}>主题颜色</Text>
						<Tabs
							tabs={["浅色", "深色"]}
							active={() => (scheme() === "dark" ? 1 : 0)}
							onChange={(index) => setColorScheme(index === 1 ? "dark" : "light")}
							width="100%"
						/>
					</View>

					{/* 背景：帧实例底色，五色色板（人工指示：5 种就够） */}
					<View style={{ gap: 4 }}>
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
							<Text style={labelStyle}>背景</Text>
							<StyledButton label="恢复默认" variant={4} size="sm" onPress={() => resetBackground()} />
						</View>
						<ColorSwatch colors={BG_PALETTE} value={bgOf} onSelect={(next) => setBackground(next)} />
					</View>

					{/* 布局：帧在画布行内的水平对齐（套件连体按钮组，带图标） */}
					<View style={{ gap: 4 }}>
						<Text style={labelStyle}>布局</Text>
						<View style={{ flexDirection: "row", alignItems: "center", alignSelf: "flex-start" }}>
							{JUSTIFY_ITEMS.map((justify, index) => (
								<View style={{ flexDirection: "row", alignItems: "center" }}>
									<ToggleButton
										icon={justify.icon}
										iconOnly
										label={`布局 ${justify.label}`}
										size="sm"
										inGroup
										first={index === 0}
										last={index === JUSTIFY_ITEMS.length - 1}
										selected={() => props.rowJustify() === justify.value}
										onToggle={() => props.onRowJustify(justify.value)}
									/>
									<If when={index < JUSTIFY_ITEMS.length - 1}>
										<GroupSeparator />
									</If>
								</View>
							))}
						</View>
					</View>

					{/* 复制：组件名与 id 到剪贴板 */}
					<View style={{ gap: 4 }}>
						<Text style={labelStyle}>复制</Text>
						<StyledButton
							label={() => (copied() !== "" ? "已复制" : "复制组件")}
							variant={3}
							size="sm"
							stretch
							onPress={() => copyComponent()}
						/>
					</View>
				</Scroll>
			</If>
		</View>
	);
}

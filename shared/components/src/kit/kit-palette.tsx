// PaletteCard —— 配色卡：色板瓦 + 色名 / 用途，点一下复制 hex。
//
// 数据由调用方给（任务结果里的 ```palette 围栏，见 `shared/ui/src/card-directive.ts`）：
// 配色就是模型自己给出的方案（生成型内容），hex 已由解析层校验 6 位格式；
// 组件只排版与复制，不改色值、不做对比度计算。

import { Clipboard, Text, View, signal, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface PaletteColor {
	/** 6 位 hex（#RRGGBB，解析层已转大写）。 */
	hex: string;
	/** 色名（「深林黑」；缺省显示 hex）。 */
	name?: string;
	/** 用途（「背景」「主色」；缺省不显示）。 */
	usage?: string;
}

export interface PaletteCardProps {
	name: string;
	/** 主题定位（「深色」「暖调」；缺省不显示）。 */
	theme?: string;
	colors: PaletteColor[];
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

const SWATCH_H = 56;

/** 瓦的按压反馈（reduced-motion 由宿主自行裁掉）。 */
const MOTION: ViewStyle = {};

/** 亮 / 暗色瓦上的文字颜色：按相对亮度取黑或白，保证 hex / 名称读得清。 */
function inkOn(hex: string): string {
	const r = parseInt(hex.slice(1, 3), 16);
	const g = parseInt(hex.slice(3, 5), 16);
	const b = parseInt(hex.slice(5, 7), 16);
	return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.62 ? "#18181b" : "#fafafa";
}

export function PaletteCard(props: PaletteCardProps) {
	// 点击复制：一颗瓦一个复制态（复制 1.6s 后回弹到「点按复制」提示）。
	// 失败态单独记一个 hex——写剪贴板失败时明确说「复制失败」，而不是
	// 一点反应都没有（此前只接了成功分支）。
	const copied = signal<string | null>(null);
	const failed = signal<string | null>(null);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;
	const copy = (hex: string) => {
		failed.set(null);
		void Clipboard.writeText(hex)
			.then(() => {
				copied.set(hex);
				if (resetTimer) clearTimeout(resetTimer);
				resetTimer = setTimeout(() => copied.set(null), 1600);
			})
			.catch(() => {
				copied.set(null);
				failed.set(hex);
				if (resetTimer) clearTimeout(resetTimer);
				resetTimer = setTimeout(() => failed.set(null), 2200);
			});
	};

	return (
		<View
			testID={props.testID ?? "palette-card"}
			role="group"
			accessibilityLabel={`配色 ${props.name}，${props.colors.length} 个颜色`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 主题角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="palette" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.name}
					</Text>
				</View>
				<If when={!!props.theme}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0, maxWidth: 96 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: T.accentSoftFg }}>
							{props.theme}
						</Text>
					</View>
				</If>
			</View>

			{/* 色板瓦：等分横排；3–8 个由解析层保证，超宽会换行 */}
			<View style={{ paddingHorizontal: 12 }}>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					{props.colors.map((c, index) => {
						const ink = inkOn(c.hex);
						const isCopied = copied() === c.hex;
						const isFailed = failed() === c.hex;
						return (
							<View
								role="button"
								accessibilityLabel={isFailed ? `复制 ${c.hex} 失败，再点一次` : `复制 ${c.hex}`}
								onPress={() => copy(c.hex)}
								style={{
									flexGrow: 1,
									flexBasis: props.colors.length <= 4 ? "22%" : "28%",
									minWidth: 72,
									height: SWATCH_H,
									borderRadius: 14,
									backgroundColor: c.hex,
									alignItems: "center",
									justifyContent: "center",
									gap: 2,
									...MOTION,
								}}
								activeStyle={{ transform: [{ scale: 0.96 }] }}
							>
								<If
									when={!isCopied}
									else={
										<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
											<Icons name="check" size={11} color={ink} />
											<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: ink }}>
												已复制
											</Text>
										</View>
									}
								>
									{isFailed ? (
										<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
											<Icons name="triangle-alert" size={11} color={ink} />
											<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: ink }}>
												复制失败
											</Text>
										</View>
									) : (
										<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "700", fontVariant: ["tabular-nums"], color: ink }}>
											{c.hex}
										</Text>
									)}
								</If>
							</View>
						);
					})}
				</View>
			</View>

			{/* 脚：色名 + 用途列表 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ gap: 5 }}>
					{props.colors.map((c, index) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<View style={{ width: 10, height: 10, borderRadius: 999, backgroundColor: c.hex, flexShrink: 0, boxShadow: "0 0 0 1px rgba(0,0,0,0.08)" }} />
							<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 1 , numberOfLines: 1}}>
								{c.name ?? c.hex}
							</Text>
							<If when={!!c.usage}>
								<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, flex: 1, minWidth: 0, textAlign: "right" , numberOfLines: 1}}>
									{c.usage}
								</Text>
							</If>
						</View>
					))}
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 10 }}>
					<Icons name="copy" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>
						点色块复制 hex
					</Text>
				</View>
			</View>
		</View>
	);
}

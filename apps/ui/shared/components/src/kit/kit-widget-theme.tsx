// Agent 卡片统一浅色 / 深色质感令牌与极简原语：
// - 克制的中性色阶 + 极细高光描边 + 多层柔影（Apple HIG / Dieter Rams 精密工业风）
// - 卡片内极简分段切换器（无多余厚重底框，融入顶栏）

import { Text, View, colorScheme, type JSX, type ViewStyle } from "nsgo";
import { WIDGET_SIZE, type WidgetSize } from "./kit-widget";

export const WIDGET_LIGHT_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,1), 0 0 0 1px rgba(17,17,19,0.055), 0 14px 34px -12px rgba(17,17,19,0.10), 0 2px 6px -1px rgba(17,17,19,0.04)";

export const WIDGET_DARK_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.09), 0 0 0 1px rgba(255,255,255,0.07), 0 22px 48px -14px rgba(0,0,0,0.68), 0 4px 12px rgba(0,0,0,0.36)";

export const WIDGET_RADIUS = 26;

export interface WidgetTheme {
	isDark: boolean;
	/** 卡片主底面。 */
	bg: string;
	/** 表盘壳 / 柔和次级底面。 */
	bgSoft: string;
	/** 内部子区块底面。 */
	tileBg: string;
	/** 内部子区块选中态底面。 */
	tileActiveBg: string;
	/** 主墨色。 */
	fg: string;
	/** 次要文字色。 */
	fgSub: string;
	/** 极弱辅助文字色。 */
	fgMuted: string;
	/** 极细分隔线。 */
	hairline: string;
	/** 进度条底槽。 */
	track: string;
	/** 轻量胶囊底色。 */
	pillBg: string;
	/** 卡片外影。 */
	shadow: string;
}

export function widgetTheme(): WidgetTheme {
	const isDark = colorScheme() === "dark";
	if (isDark) {
		return {
			isDark: true,
			bg: "#18181B",
			bgSoft: "#121215",
			tileBg: "#222226",
			tileActiveBg: "#2C2C32",
			fg: "#F5F5F7",
			fgSub: "#8E8E93",
			fgMuted: "#5C5C62",
			hairline: "rgba(255,255,255,0.075)",
			track: "rgba(255,255,255,0.11)",
			pillBg: "rgba(255,255,255,0.08)",
			shadow: WIDGET_DARK_SHADOW,
		};
	}
	return {
		isDark: false,
		bg: "#FFFFFF",
		bgSoft: "#F5F5F7",
		tileBg: "#F7F7F9",
		tileActiveBg: "#ECECF0",
		fg: "#111113",
		fgSub: "#6E6E73",
		fgMuted: "#AEAEB2",
		hairline: "rgba(17,17,19,0.06)",
		track: "#ECECF0",
		pillBg: "#F2F2F6",
		shadow: WIDGET_LIGHT_SHADOW,
	};
}

/** 统一尺寸外壳基础样式（4×4 = 300×300 / 8×4 = 600×300）。 */
export function widgetShell(size: WidgetSize = "small", soft = false): ViewStyle {
	const th = widgetTheme();
	const dim = WIDGET_SIZE[size];
	return {
		width: dim.width,
		height: dim.height,
		borderRadius: WIDGET_RADIUS,
		backgroundColor: soft ? th.bgSoft : th.bg,
		boxShadow: th.shadow,
		overflow: "hidden",
	};
}

/** 卡片顶栏微标签（全卡统一的克制字阶）。 */
export function WidgetKicker(props: { text: string; color?: string }): JSX.Element {
	return (
		<Text
			style={{
				fontSize: 10.5,
				lineHeight: 14,
				fontWeight: "700",
				letterSpacing: 1.15,
				color: props.color ?? widgetTheme().fgMuted,
			}}
		>
			{props.text}
		</Text>
	);
}

/** 卡片内极简双态分段胶囊（无噪点、融入顶栏）。 */
export function WidgetModePill(props: {
	options: readonly [string, string];
	active: number;
	onToggle: () => void;
	onDarkSurface?: boolean;
}): JSX.Element {
	const th = widgetTheme();
	const wrapBg = props.onDarkSurface ? "rgba(255,255,255,0.12)" : th.pillBg;
	const activeBg = props.onDarkSurface ? "rgba(255,255,255,0.26)" : th.bg;
	const activeFg = props.onDarkSurface ? "#FFFFFF" : th.fg;
	const idleFg = props.onDarkSurface ? "rgba(255,255,255,0.62)" : th.fgSub;

	return (
		<View
			role="button"
			accessibilityLabel={`切换视图 ${props.options[0]} / ${props.options[1]}`}
			onPress={props.onToggle}
			style={{
				flexDirection: "row",
				alignItems: "center",
				padding: 2,
				borderRadius: 999,
				backgroundColor: wrapBg,
				cursor: "pointer",
			}}
		>
			{props.options.map((label, i) => {
				const isOn = props.active === i;
				return (
					<View
						style={{
							paddingHorizontal: 8,
							height: 20,
							borderRadius: 999,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: isOn ? activeBg : "transparent",
							boxShadow: isOn && !props.onDarkSurface ? "0 1px 2px rgba(0,0,0,0.08)" : undefined,
						}}
					>
						<Text
							style={{
								fontSize: 10.5,
								fontWeight: isOn ? "700" : "500",
								color: isOn ? activeFg : idleFg,
							}}
						>
							{label}
						</Text>
					</View>
				);
			})}
		</View>
	);
}

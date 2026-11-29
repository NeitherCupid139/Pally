// 桌面小组件统一浅色/深色主题令牌与通用精致原语：
// - 精细多层阴影与顶部微高光边（Apple HIG 材质质感）
// - 统一的 4×4 (300×300) / 8×4 (600×300) 尺寸辅助
// - 卡片内轻量化形态切换胶囊（如 单盘/四盘、单设备/全部、网格/列表、余额/明细）

import { Text, View, colorScheme, type JSX, type ViewStyle } from "nsh";
import { WIDGET_SIZE, type WidgetSize } from "./kit-widget";

export const WIDGET_LIGHT_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.95), 0 0 0 0.5px rgba(0,0,0,0.06), 0 16px 36px -10px rgba(15,23,42,0.10), 0 2px 6px -1px rgba(15,23,42,0.04)";

export const WIDGET_DARK_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.10), 0 0 0 0.5px rgba(255,255,255,0.08), 0 20px 44px -12px rgba(0,0,0,0.62), 0 4px 12px rgba(0,0,0,0.36)";

export const WIDGET_RADIUS = 28;

export interface WidgetTheme {
	isDark: boolean;
	/** 卡片主底面。 */
	bg: string;
	/** 表盘壳 / 拼贴外框底面。 */
	bgSoft: string;
	/** 内部子卡片/行底面。 */
	tileBg: string;
	/** 内部子卡片选中/高亮底面。 */
	tileActiveBg: string;
	/** 主文字色。 */
	fg: string;
	/** 次要文字色（Apple 语义灰）。 */
	fgSub: string;
	/** 弱标签文字色。 */
	fgMuted: string;
	/** 极细分隔线。 */
	hairline: string;
	/** 进度条底槽。 */
	track: string;
	/** 胶囊徽标底色。 */
	pillBg: string;
	/** 外壳阴影。 */
	shadow: string;
}

export function widgetTheme(): WidgetTheme {
	const isDark = colorScheme() === "dark";
	if (isDark) {
		return {
			isDark: true,
			bg: "#1C1C1F",
			bgSoft: "#141417",
			tileBg: "#28282C",
			tileActiveBg: "#34343A",
			fg: "#F5F5F7",
			fgSub: "rgba(255,255,255,0.60)",
			fgMuted: "rgba(255,255,255,0.38)",
			hairline: "rgba(255,255,255,0.08)",
			track: "rgba(255,255,255,0.13)",
			pillBg: "rgba(255,255,255,0.11)",
			shadow: WIDGET_DARK_SHADOW,
		};
	}
	return {
		isDark: false,
		bg: "#FFFFFF",
		bgSoft: "#F2F2F6",
		tileBg: "#F6F6F9",
		tileActiveBg: "#EAEAF0",
		fg: "#1C1C1E",
		fgSub: "#86868B",
		fgMuted: "#AEAEB2",
		hairline: "rgba(0,0,0,0.055)",
		track: "#E8E8ED",
		pillBg: "#F2F2F7",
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

/** 卡片内极简双态切换胶囊（不抢主视觉，点按切换子视图）。 */
export function WidgetModePill(props: {
	options: readonly [string, string];
	active: number;
	onToggle: () => void;
	onDarkSurface?: boolean;
}): JSX.Element {
	const th = widgetTheme();
	const darkBg = props.onDarkSurface ? "rgba(255,255,255,0.14)" : th.pillBg;
	const activeBg = props.onDarkSurface ? "rgba(255,255,255,0.28)" : th.bg;
	const activeFg = props.onDarkSurface ? "#FFFFFF" : th.fg;
	const idleFg = props.onDarkSurface ? "rgba(255,255,255,0.65)" : th.fgSub;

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
				backgroundColor: darkBg,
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
						}}
					>
						<Text
							style={{
								fontSize: 10.5,
								fontWeight: isOn ? "700" : "600",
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

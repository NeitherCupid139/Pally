// MusicCard —— 正在播放卡：曲目 / 艺术家 / 专辑 / 进度快照。
//
// 数据由调用方给（任务结果里的 ```music 围栏，见 `shared/ui/src/card-directive.ts`）：
// 只读 `music_now_playing` 工具结果或用户原话，组件只渲染快照——不做后台轮询、
// 不控制播放（与工具的契约一致，见 `apps/cli/src/tools/music.rs`）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface MusicCardProps {
	/** 曲目名。 */
	name: string;
	/** 艺术家。 */
	artist: string;
	/** 专辑名（缺省不显示）。 */
	album?: string;
	/** 播放状态（缺省按播放中画）。 */
	state?: "playing" | "paused";
	/** 曲目总时长（秒）。 */
	durationSec?: number;
	/** 已播放位置（秒）。 */
	positionSec?: number;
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
	fontSize: 15.5,
	lineHeight: 21,
	fontWeight: "600",
	numberOfLines: 2,
};

const ARTIST: TextStyle = {
	fontSize: 13,
	lineHeight: 18,
	numberOfLines: 1,
};

const TIME: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontVariant: ["tabular-nums"],
	numberOfLines: 1,
};

const STATE_CHIP: ViewStyle = {
	paddingHorizontal: 9,
	paddingVertical: 4,
	borderRadius: 999,
	backgroundColor: T.surfaceSecondary,
	flexShrink: 0,
};

const BAR: ViewStyle = {
	flex: 1,
	height: 4,
	borderRadius: 999,
	backgroundColor: T.surfaceTertiary,
	overflow: "hidden",
};

/** 秒数 → `m:ss`；非有限值按 0。 */
function clock(totalSec: number): string {
	const s = Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function MusicCard(props: MusicCardProps) {
	const paused = props.state === "paused";
	const duration = props.durationSec ?? 0;
	const position = props.positionSec ?? 0;
	// 进度只在两端都有效时画：位置越界按解析层拒绝，这里再兜一次底。
	const ratio =
		duration > 0 && position >= 0 && position <= duration ? Math.min(1, Math.max(0, position / duration)) : 0;

	return (
		<View
			testID={props.testID ?? "music-card"}
			role="group"
			accessibilityLabel={`正在播放 ${props.name} · ${props.artist}${paused ? "（已暂停）" : ""}`}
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
					<Icons name={paused ? "pause" : "play"} size={17} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...NAME, color: T.foreground }}>{props.name}</Text>
					<Text style={{ ...ARTIST, color: T.muted }}>
						{props.artist}
						<If when={!!props.album}>{` · ${props.album}`}</If>
					</Text>
				</View>
				<If when={paused}>
					<View style={STATE_CHIP}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.muted }}>已暂停</Text>
					</View>
				</If>
			</View>

			<If when={duration > 0}>
				<View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 6 }}>
					<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
						<View style={BAR}>
							<View style={{ width: `${Math.round(ratio * 100)}%`, height: 4, borderRadius: 999, backgroundColor: T.accent }} />
						</View>
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
						<Text style={{ ...TIME, color: T.muted }}>{clock(position)}</Text>
						<Text style={{ ...TIME, color: T.muted }}>-{clock(Math.max(0, duration - position))}</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

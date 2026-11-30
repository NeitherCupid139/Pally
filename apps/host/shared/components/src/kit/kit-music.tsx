// MusicCard —— 正在播放卡：曲目 / 艺术家 / 专辑 / 进度快照。
//
// 数据由调用方给（任务结果里的 ```music 围栏，见 `shared/ui/src/card-directive.ts`）：
// 只读 `music_now_playing` 工具结果或用户原话，组件只渲染快照——不做后台轮询、
// 不控制播放（与工具的契约一致，见 `apps/cli/src/tools/music.rs`）。

import { Text, View, colorScheme } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

const ROSE = "#E11D48";

/** 秒数 → `m:ss`；非有限值按 0。 */
function clock(totalSec: number): string {
	const s = Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 极简唱片封面视觉块（浅灰槽内同心唱片纹 + 播放态点缀）。 */
function CoverDisc(props: { size: number; paused: boolean; accent: string }) {
	const disc = Math.round(props.size * 0.72);
	const core = Math.round(props.size * 0.24);
	return (
		<View
			style={{
				width: props.size,
				height: props.size,
				borderRadius: props.size > 120 ? 20 : 16,
				backgroundColor: T.hoverTint,
				alignItems: "center",
				justifyContent: "center",
				flexShrink: 0,
			}}
		>
			<View
				style={{
					width: disc,
					height: disc,
					borderRadius: disc / 2,
					backgroundColor: colorScheme() === "dark" ? "#262626" : "#18181B",
					alignItems: "center",
					justifyContent: "center",
					boxShadow: "0 6px 18px rgba(0,0,0,0.14)",
				}}
			>
				<View
					style={{
						width: Math.round(disc * 0.76),
						height: Math.round(disc * 0.76),
						borderRadius: Math.round(disc * 0.38),
						borderWidth: 1,
						borderColor: "rgba(255,255,255,0.08)",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<View
						style={{
							width: core,
							height: core,
							borderRadius: core / 2,
							backgroundColor: props.paused ? T.muted : props.accent,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<Icons
							name={props.paused ? "pause" : "play"}
							size={props.size > 120 ? 15 : 11}
							color="#FFFFFF"
						/>
					</View>
				</View>
			</View>
		</View>
	);
}

export function MusicCard(props: MusicCardProps) {
	const medium = isMediumWidget(props.size);
	const paused = props.state === "paused";
	const duration = props.durationSec ?? 0;
	const position = props.positionSec ?? 0;
	const ratio =
		duration > 0 && position >= 0 && position <= duration
			? Math.min(1, Math.max(0, position / duration))
			: 0;
	const accent = paused ? T.muted : ROSE;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.1);

	const statusPill = (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 5,
				paddingHorizontal: 9,
				paddingVertical: 3,
				borderRadius: 999,
				backgroundColor: paused ? T.hoverTint : widgetAlpha(ROSE, tintAlpha()),
				flexShrink: 0,
			}}
		>
			<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
			<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: paused ? T.muted : ROSE }}>
				{paused ? "已暂停" : "正在播放"}
			</Text>
		</View>
	);

	const progressBlock = (
		<If when={duration > 0}>
			<View style={{ gap: 6 }}>
				<View style={{ height: 6, borderRadius: 999, backgroundColor: T.hoverTint, overflow: "hidden" }}>
					<View
						style={{
							width: `${Math.round(ratio * 100)}%`,
							height: 6,
							borderRadius: 999,
							backgroundColor: paused ? T.muted : ROSE,
						}}
					/>
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
					<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
						{clock(position)}
					</Text>
					<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
						{`-${clock(Math.max(0, duration - position))}`}
					</Text>
				</View>
			</View>
		</If>
	);

	return (
		<View
			testID={props.testID ?? "music-card"}
			role="group"
			accessibilityLabel={`正在播放 ${props.name} · ${props.artist}${paused ? "（已暂停）" : ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{/* Small 顶栏 */}
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
							{statusPill}
							<If when={!!props.album}>
								<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, textAlign: "right", numberOfLines: 1 }}>
									{props.album}
								</Text>
							</If>
						</View>

						{/* Small 中央：唱片视觉 + 曲目与歌手 */}
						<View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
							<CoverDisc size={84} paused={paused} accent={ROSE} />
							<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
								<Text style={{ fontSize: 19, lineHeight: 24, fontWeight: "600", color: T.foreground, numberOfLines: 2 }}>
									{props.name}
								</Text>
								<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, numberOfLines: 1 }}>
									{props.artist}
								</Text>
							</View>
						</View>

						{/* Small 底部进度条 */}
						{progressBlock}
					</View>
				}
			>
				{/* Medium 左栏：大号黑胶视觉封面 */}
				<View style={{ width: 204, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
					<CoverDisc size={184} paused={paused} accent={ROSE} />
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：状态 + 曲目信息 + 进度 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
						{statusPill}
						<If when={duration > 0}>
							<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
								{`总长 ${clock(duration)}`}
							</Text>
						</If>
					</View>

					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 26, lineHeight: 32, fontWeight: "600", letterSpacing: -0.6, color: T.foreground, numberOfLines: 2 }}>
							{props.name}
						</Text>
						<Text style={{ fontSize: 14, lineHeight: 20, color: T.muted, numberOfLines: 1 }}>
							{props.artist}
							<If when={!!props.album}>{` · ${props.album}`}</If>
						</Text>
					</View>

					{progressBlock}
				</View>
			</If>
		</View>
	);
}

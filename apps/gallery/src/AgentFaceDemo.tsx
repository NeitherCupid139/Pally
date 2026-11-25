// Live AgentFace demo in Gallery: 1:1 NSH port of open-bot-avatar (v0.5.1).
// Showcases implied 3D volumetric cross-sections, drag-to-rotate inspection,
// configurable depth (0..14), custom body color, all 6 states (including thinking
// dots, working ribbons, blocked exclamation, and done celebration spin + ribbons),
// neutral/happy moods, the standalone face component, and all 7 official avatars.

import { Text, View, signal } from "nsh";
import {
	AGENT_FACE_MOODS,
	AGENT_FACE_MOOD_LABELS,
	AGENT_FACE_STATES,
	AGENT_FACE_STATE_LABELS,
	AgentFaceEyes,
	type AgentFaceMood,
	type AgentFaceState,
} from "../../../shared/components/src/kit/agent-face-eyes";
import { AgentHead3D } from "../../../shared/components/src/kit/agent-head-3d";
import {
	AGENT_CHARACTERS,
	type AgentCharacterId,
} from "../../../shared/components/src/kit/agent-head-characters";
import { color, space, text } from "../../../shared/components/src/kit/tokens";

const DEPTH_STEPS = [0, 3, 6, 10, 14] as const;

const COLOR_SWATCHES = [
	{ label: "默认", value: "" },
	{ label: "橘橙", value: "#ff6a1a" },
	{ label: "翠绿", value: "#2fbf71" },
	{ label: "湖蓝", value: "#1f7cf2" },
	{ label: "紫罗兰", value: "#8c5cff" },
	{ label: "琥珀", value: "#ffb70f" },
	{ label: "青绿", value: "#12b3a6" },
	{ label: "石墨", value: "#5b6470" },
] as const;

export function AgentFaceDemo() {
	const character = signal<AgentCharacterId>("controller");
	const state = signal<AgentFaceState>("idle");
	const mood = signal<AgentFaceMood>("neutral");
	const depth = signal<number>(6);
	const customColor = signal<string>("");
	const animated = signal(true);

	const activeCharacter = () =>
		AGENT_CHARACTERS.find((c) => c.id === character()) ?? AGENT_CHARACTERS[0]!;
	const resolvedColor = () => customColor() || activeCharacter().color;
	const faceLabel = () =>
		`${activeCharacter().label} · ${AGENT_FACE_STATE_LABELS[state()]}${
			mood() === "happy" ? ` · ${AGENT_FACE_MOOD_LABELS.happy}` : ""
		}`;

	const nextCharacter = () => {
		const idx = AGENT_CHARACTERS.findIndex((c) => c.id === character());
		const next = AGENT_CHARACTERS[(idx + 1) % AGENT_CHARACTERS.length]!;
		character.set(next.id);
	};

	const pill = (label: string, active: boolean, onPress: () => void) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 6,
				paddingBottom: 6,
				paddingLeft: 12,
				paddingRight: 12,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
				cursor: "pointer",
			}}
		>
			<Text
				style={{
					fontSize: 12,
					fontWeight: active ? "600" : "500",
					color: active ? color.primaryForeground : color.secondaryForeground,
				}}
			>
				{label}
			</Text>
		</View>
	);

	const sectionLabel = (label: string) => (
		<Text
			style={{
				fontSize: text.xs.size,
				fontWeight: "600",
				color: color.mutedForeground,
				letterSpacing: 0.6,
			}}
		>
			{label}
		</Text>
	);

	return (
		<View style={{ gap: space.x6 }}>
			{/* 主舞台：左侧交互式 3D 展示台（支持拖拽旋转）+ 右侧状态、心情、厚度与配色控制 */}
			<View
				style={{
					flexDirection: "row",
					flexWrap: "wrap",
					gap: space.x6,
					alignItems: "center",
					padding: 24,
					borderRadius: 24,
					backgroundColor: color.card,
					borderWidth: 1,
					borderColor: color.border,
				}}
			>
				<View style={{ alignItems: "center", gap: 10 }}>
					<View
						style={{
							width: 268,
							height: 268,
							borderRadius: 20,
							backgroundColor: "#F6F4EE",
							alignItems: "center",
							justifyContent: "center",
							boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
						}}
					>
						<AgentHead3D
							size={188}
							state={state()}
							mood={mood()}
							character={character()}
							color={resolvedColor()}
							depth={depth()}
							animated={animated()}
							interactive={true}
						/>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{faceLabel()}
						</Text>
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>
							可拖拽旋转 3D 视角 · depth {depth()}
						</Text>
					</View>
				</View>

				<View style={{ flex: 1, minWidth: 260, gap: 16 }}>
					<View style={{ gap: 8 }}>
						{sectionLabel("状态 · 动效、标志与彩带")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_FACE_STATES.map((st) =>
								pill(AGENT_FACE_STATE_LABELS[st], state() === st, () => state.set(st)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("心情")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_FACE_MOODS.map((m) =>
								pill(AGENT_FACE_MOOD_LABELS[m], mood() === m, () => mood.set(m)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("3D 体积厚度（depth）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{DEPTH_STEPS.map((d) =>
								pill(d === 0 ? "0（平面）" : d === 6 ? "6（默认）" : String(d), depth() === d, () =>
									depth.set(d),
								),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("配色")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
							{COLOR_SWATCHES.map((sw) => {
								const active = () => customColor() === sw.value;
								if (!sw.value) {
									return pill(sw.label, active(), () => customColor.set(""));
								}
								return (
									<View
										role="button"
										accessibilityLabel={sw.label}
										onPress={() => customColor.set(sw.value)}
										style={{
											width: 24,
											height: 24,
											borderRadius: 999,
											backgroundColor: sw.value,
											cursor: "pointer",
											boxShadow: active()
												? `0 0 0 2px #fff, 0 0 0 3.5px ${color.primary}`
												: "inset 0 0 0 1px rgba(0,0,0,0.12)",
										}}
									/>
								);
							})}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("播放与切换")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{pill("动态开启", animated(), () => animated.set(true))}
							{pill("静止", !animated(), () => animated.set(false))}
							{pill("下一个造型", false, nextCharacter)}
						</View>
					</View>

					<Text style={{ fontSize: 12, color: color.mutedForeground, lineHeight: 18 }}>
						1:1 复刻自 open-bot-avatar v0.5.1（MIT）：由单条 100×100 SVG 轮廓推演 3D 体积横截面（Z/X 双栈切换），
						支持 6 种状态全身动效、思考/受阻 3D 标志、干活/完成 OKLCH 渐变彩带、420ms 眼型形变与拖拽 360° 视角查看。
					</Text>
				</View>
			</View>

			{/* 独立脸部组件（只画两只眼睛，不牵 3D 体积管线） */}
			<View
				style={{
					gap: 12,
					padding: 20,
					borderRadius: 20,
					backgroundColor: color.card,
					borderWidth: 1,
					borderColor: color.border,
				}}
			>
				{sectionLabel("脸 · 独立组件（AgentFaceEyes）· 六个状态")}
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
					{AGENT_FACE_STATES.map((st) => (
						<View style={{ alignItems: "center", gap: 6, width: 76 }}>
							<View
								style={{
									width: 64,
									height: 64,
									borderRadius: 16,
									backgroundColor: "#F6F4EE",
									alignItems: "center",
									justifyContent: "center",
									boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
								}}
							>
								<AgentFaceEyes
									size={44}
									state={st}
									mood={st === "done" ? "happy" : "neutral"}
								/>
							</View>
							<Text style={{ fontSize: 11, color: color.mutedForeground }}>
								{AGENT_FACE_STATE_LABELS[st]}
							</Text>
						</View>
					))}
				</View>
			</View>

			{/* 全系列多色 3D 物件网格 */}
			<View style={{ gap: space.x3 }}>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
					{sectionLabel(`open-bot-avatar 官方 ${AGENT_CHARACTERS.length} 款 · 点击切换`)}
				</View>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
					{AGENT_CHARACTERS.map((c) => {
						const selected = () => character() === c.id;
						return (
							<View
								role="button"
								accessibilityLabel={c.label}
								onPress={() => character.set(c.id)}
								style={{
									width: 112,
									paddingTop: 12,
									paddingBottom: 10,
									paddingLeft: 8,
									paddingRight: 8,
									borderRadius: 16,
									backgroundColor: color.card,
									alignItems: "center",
									gap: 6,
									position: "relative",
									cursor: "pointer",
									borderWidth: 1,
									borderColor: color.border,
								}}
							>
								<If when={selected()}>
									<View
										style={{
											position: "absolute",
											left: -1,
											top: -1,
											right: -1,
											bottom: -1,
											borderRadius: 16,
											boxShadow: `0 0 0 2px ${color.primary}`,
										}}
									/>
								</If>
								<AgentHead3D
									size={76}
									state={state()}
									mood={mood()}
									character={c.id}
									depth={depth()}
									animated={false}
									interactive={false}
								/>
								<Text
									style={{
										fontSize: 12,
										fontWeight: selected() ? "600" : "500",
										color: color.foreground,
									}}
								>
									{c.label}
								</Text>
							</View>
						);
					})}
				</View>
			</View>
		</View>
	);
}

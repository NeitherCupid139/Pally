// Live AgentHead3D demo in Gallery: 13 studio-lit multi-color 2.5D/3D object
// avatars with subtle breathing & tilt animation (fixed gentle 3D perspective,
// no 360° rotation) paired with the standalone AgentFaceEyes expression system.

import { Text, View, signal } from "nsh";
import {
	AGENT_FACE_STATES,
	AGENT_FACE_STATE_LABELS,
	type AgentFaceState,
} from "../../../shared/components/src/kit/agent-face-eyes";
import { AgentHead3D } from "../../../shared/components/src/kit/agent-head-3d";
import {
	AGENT_CHARACTERS,
	type AgentCharacterId,
} from "../../../shared/components/src/kit/agent-head-characters";
import { color, space, text } from "../../../shared/components/src/kit/tokens";

export function AgentHead3DDemo() {
	const character = signal<AgentCharacterId>("plant");
	const state = signal<AgentFaceState>("idle");
	const animated = signal(true);
	const blinkCount = signal(0);

	const activeCharacter = () =>
		AGENT_CHARACTERS.find((c) => c.id === character()) ?? AGENT_CHARACTERS[0]!;
	const headLabel = () =>
		`${activeCharacter().label} · ${AGENT_FACE_STATE_LABELS[state()]}`;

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
			{/* 主舞台：居中微倾棚拍 2.5D/3D 展示台 + 状态、心情与播放控制 */}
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
							width: 260,
							height: 260,
							borderRadius: 20,
							backgroundColor: "#F6F4EE",
							alignItems: "center",
							justifyContent: "center",
							boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
						}}
					>
						<AgentHead3D
							size={212}
							state={state()}
							character={character()}
							animated={animated()}
							blinkTrigger={blinkCount}
						/>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{headLabel()}
						</Text>
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>
							微倾 2.5D 棚拍光影 · 轻微呼吸摆动
						</Text>
					</View>
				</View>

				<View style={{ flex: 1, minWidth: 260, gap: 16 }}>
					<View style={{ gap: 8 }}>
						{sectionLabel("状态（state）")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_FACE_STATES.map((st) =>
								pill(AGENT_FACE_STATE_LABELS[st], state() === st, () => state.set(st)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						{sectionLabel("播放与切换")}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{pill("动态开启", animated(), () => animated.set(true))}
							{pill("静止", !animated(), () => animated.set(false))}
							{pill("眨一下眼", false, () => blinkCount.set(blinkCount() + 1))}
							{pill("下一个造型", false, nextCharacter)}
						</View>
					</View>

					<Text style={{ fontSize: 12, color: color.mutedForeground, lineHeight: 18 }}>
						回归最早的棚拍四段渐变 2.5D/3D 物件渲染：固定微倾正面视角 + 轻微上下左右呼吸微动（不做 360° 旋转），
						保留立体顶部开口（花盆泥土 / 咖啡液面 / 奖杯杯口）与部件表面细节，脸部表情直接复用独立组件 AgentFaceEyes。
					</Text>
				</View>
			</View>

			{/* 全系列 13 款多色 2.5D/3D 物件网格 */}
			<View style={{ gap: space.x3 }}>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
					{sectionLabel(`多色 2.5D/3D 物件造型 · 共 ${AGENT_CHARACTERS.length} 款 · 点击切换`)}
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
									character={c.id}
									animated={false}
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

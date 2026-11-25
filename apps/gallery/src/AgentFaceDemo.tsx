// Live AgentFace demo in Gallery: multi-color 3D object avatar showcase
// with interactive drag-to-rotate stage, elastic sticker expression controls, and full 10-object grid.

import { Text, View, signal } from "nsh";
import {
	AGENT_STICKERS,
	type AgentStickerId,
} from "../../../shared/components/src/kit/agent-face-stickers";
import { AgentHead3D } from "../../../shared/components/src/kit/agent-head-3d";
import {
	AGENT_CHARACTERS,
	type AgentCharacterId,
} from "../../../shared/components/src/kit/agent-head-characters";
import { color, space, text } from "../../../shared/components/src/kit/tokens";

export function AgentFaceDemo() {
	const character = signal<AgentCharacterId>("plant");
	const sticker = signal<AgentStickerId>("smile");
	const animated = signal(true);
	const blinks = signal(0);

	const activeCharacter = () => AGENT_CHARACTERS.find((c) => c.id === character()) ?? AGENT_CHARACTERS[0]!;
	const activeSticker = () => AGENT_STICKERS.find((s) => s.id === sticker()) ?? AGENT_STICKERS[0]!;

	const randomSticker = () => {
		const others = AGENT_STICKERS.filter((s) => s.id !== sticker());
		const pick = others[Math.floor(Math.random() * others.length)];
		if (pick) sticker.set(pick.id);
	};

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

	return (
		<View style={{ gap: space.x6 }}>
			{/* 主舞台：左侧交互式 3D 展示台 + 右侧表情与动效控制 */}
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
							width: 256,
							height: 256,
							borderRadius: 20,
							backgroundColor: "#F6F4EE",
							alignItems: "center",
							justifyContent: "center",
							boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.04)",
						}}
					>
						<AgentHead3D
							size={236}
							sticker={sticker()}
							character={character()}
							animated={animated()}
							interactive
							blinkTrigger={() => blinks()}
						/>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, fontWeight: "600", color: color.foreground }}>
							{`${activeCharacter().label} · ${activeSticker().label}`}
						</Text>
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>
							拖动旋转 · 松手回弹
						</Text>
					</View>
				</View>

				<View style={{ flex: 1, minWidth: 260, gap: 18 }}>
					<View style={{ gap: 8 }}>
						<Text
							style={{
								fontSize: text.xs.size,
								fontWeight: "600",
								color: color.mutedForeground,
								letterSpacing: 0.6,
							}}
						>
							表情贴图 · 弹性切换
						</Text>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{AGENT_STICKERS.map((st) =>
								pill(st.label, sticker() === st.id, () => sticker.set(st.id)),
							)}
						</View>
					</View>

					<View style={{ gap: 8 }}>
						<Text
							style={{
								fontSize: text.xs.size,
								fontWeight: "600",
								color: color.mutedForeground,
								letterSpacing: 0.6,
							}}
						>
							动效与互动
						</Text>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
							{pill("动态开启", animated(), () => animated.set(true))}
							{pill("静止", !animated(), () => animated.set(false))}
							{pill("眨眼", false, () => blinks.set(blinks() + 1))}
							{pill("随机表情", false, randomSticker)}
							{pill("下一个造型", false, nextCharacter)}
						</View>
					</View>

					<Text style={{ fontSize: 12, color: color.mutedForeground, lineHeight: 18 }}>
						多色水密 3D 小物件承载平面贴图表情，随表面曲率实时透视；切换表情带蓄力压扁、欠阻尼弹性过冲与眉嘴错峰。
					</Text>
				</View>
			</View>

			{/* 全系列 10 款多色 3D 物件网格 */}
			<View style={{ gap: space.x3 }}>
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
					<Text
						style={{
							fontSize: text.xs.size,
							fontWeight: "600",
							color: color.mutedForeground,
							letterSpacing: 0.6,
						}}
					>
						{`全部 ${AGENT_CHARACTERS.length} 款多色 3D 物件 · 点击切换`}
					</Text>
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
									sticker={sticker()}
									character={c.id}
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

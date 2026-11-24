// Live AgentFace demo in Gallery: interactive portrait/expression/roll playground
// plus a synchronized side-by-side comparison of Mona Lisa (Original WebP vs. TSX Canvas).

import { Text, View, signal } from "nsh";
import { AgentFace } from "../../../shared/components/src/kit/agent-face";
import { AGENT_FACE_IDS } from "../../../shared/components/src/kit/agent-face-data";
import {
	AGENT_STICKERS,
	type AgentStickerId,
} from "../../../shared/components/src/kit/agent-face-stickers";
import { AgentHead3D } from "../../../shared/components/src/kit/agent-head-3d";
import {
	AGENT_CHARACTERS,
	type AgentCharacterId,
} from "../../../shared/components/src/kit/agent-head-characters";
import { MONA_LISA_TSX_PORTRAIT } from "../../../shared/components/src/kit/mona-lisa-portrait";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { GALLERY_PORTRAITS, MONA_LISA_IMAGE_PORTRAIT } from "./AgentFacePortraits";

export function AgentFaceDemo() {
	const expression = signal<number>(AGENT_FACE_IDS[0]!);
	const roll = signal<number>(-6);
	const animated3d = signal(true);
	const blinks = signal(0);
	const character = signal<AgentCharacterId>("monalisa");
	const face3d = signal<"sticker" | "contour">("sticker");
	const sticker = signal<AgentStickerId>("neutral");

	const pill = (label: string, active: boolean, onPress: () => void) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 5,
				paddingBottom: 5,
				paddingLeft: 10,
				paddingRight: 10,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
			}}
		>
			<Text style={{ fontSize: 11, color: active ? color.primaryForeground : color.secondaryForeground }}>
				{label}
			</Text>
		</View>
	);

	return (
		<View style={{ gap: space.x6 }}>
			<AgentFace
				controls
				portraits={GALLERY_PORTRAITS}
				onExpressionChange={(id) => expression.set(id)}
				onRollChange={(deg) => roll.set(deg)}
			/>

			<View style={{ gap: space.x3 }}>
				<Text
					style={{
						fontSize: text.xs.size,
						fontWeight: "600",
						color: color.mutedForeground,
						letterSpacing: 0.6,
					}}
				>
					MONA LISA · WEBP VS. TSX
				</Text>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x5 }}>
					<View style={{ alignItems: "center", gap: space.x2 }}>
						<AgentFace
							size={200}
							expression={expression()}
							roll={roll()}
							portrait={MONA_LISA_IMAGE_PORTRAIT}
						/>
						<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
							Original (WebP)
						</Text>
					</View>
					<View style={{ alignItems: "center", gap: space.x2 }}>
						<AgentFace
							size={200}
							expression={expression()}
							roll={roll()}
							portrait={MONA_LISA_TSX_PORTRAIT}
						/>
						<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
							TSX Recreation
						</Text>
					</View>
				</View>
			</View>

			<View style={{ gap: space.x3 }}>
				<Text
					style={{
						fontSize: text.xs.size,
						fontWeight: "600",
						color: color.mutedForeground,
						letterSpacing: 0.6,
					}}
				>
					3D HEAD · 人物造型
				</Text>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x5, alignItems: "center" }}>
					<AgentHead3D
						size={220}
						expression={expression()}
						face={face3d()}
						sticker={sticker()}
						character={character()}
						animated={animated3d()}
						blinkTrigger={() => blinks()}
					/>
					<View style={{ gap: space.x2, maxWidth: 320 }}>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
							{pill("贴纸五官", face3d() === "sticker", () => face3d.set("sticker"))}
							{pill("2D 眼廓", face3d() === "contour", () => face3d.set("contour"))}
						</View>
						{face3d() === "sticker" ? (
							<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
								{AGENT_STICKERS.map((st) =>
									pill(st.label, sticker() === st.id, () => sticker.set(st.id)),
								)}
							</View>
						) : null}
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
							{AGENT_CHARACTERS.map((c) =>
								pill(c.label, character() === c.id, () => character.set(c.id)),
							)}
						</View>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
							{pill("动态开启", animated3d(), () => animated3d.set(true))}
							{pill("静止", !animated3d(), () => animated3d.set(false))}
							{pill("眨眼", false, () => blinks.set(blinks() + 1))}
						</View>
						<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
							贴纸逐点包裹在头部曲面上，转头会随角度畸变；拖动可旋转。「2D 眼廓」与上方 2D 面板同步。
						</Text>
					</View>
				</View>
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					{AGENT_CHARACTERS.filter((c) => c.id !== "none").map((c) => (
						<AgentHead3D
							size={72}
							expression={expression()}
							face={face3d()}
							sticker={sticker()}
							character={c.id}
							animated={animated3d()}
							interactive={false}
						/>
					))}
				</View>
			</View>
		</View>
	);
}

// Live AgentFace demo in Gallery: interactive portrait/expression/roll playground
// plus a synchronized side-by-side comparison of Mona Lisa (Original WebP vs. TSX Canvas).

import { Text, View, signal } from "nsh";
import { AgentFace } from "../../../shared/components/src/kit/agent-face";
import { AGENT_FACE_IDS } from "../../../shared/components/src/kit/agent-face-data";
import { MONA_LISA_TSX_PORTRAIT } from "../../../shared/components/src/kit/mona-lisa-portrait";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { GALLERY_PORTRAITS, MONA_LISA_IMAGE_PORTRAIT } from "./AgentFacePortraits";

export function AgentFaceDemo() {
	const expression = signal<number>(AGENT_FACE_IDS[0]!);
	const roll = signal<number>(-6);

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
		</View>
	);
}

// Live AgentFaceEyes demo in Gallery: clean 2×5 circular face expression showcase.

import { Text, View } from "nsh";
import {
	AGENT_FACE_EXPRESSIONS,
	AGENT_FACE_EXPRESSION_LABELS,
	AgentFaceEyes,
	type AgentFaceExpression,
} from "../../../shared/components/src/kit/agent-face-eyes";
import { color } from "../../../shared/components/src/kit/tokens";

export function AgentFaceEyesDemo() {
	const firstRow = AGENT_FACE_EXPRESSIONS.slice(0, 5);
	const secondRow = AGENT_FACE_EXPRESSIONS.slice(5, 10);

	const renderFaceTile = (expr: AgentFaceExpression) => (
		<View style={{ alignItems: "center", gap: 6 }}>
			<View
				style={{
					width: 96,
					height: 96,
					borderRadius: 22,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<AgentFaceEyes size={76} expression={expr} animated />
			</View>
			<Text
				style={{
					fontSize: 11,
					fontWeight: "500",
					color: color.mutedForeground,
				}}
			>
				{AGENT_FACE_EXPRESSION_LABELS[expr]}
			</Text>
		</View>
	);

	return (
		<View
			style={{
				gap: 14,
				padding: 24,
				borderRadius: 24,
				backgroundColor: color.card,
				borderWidth: 1,
				borderColor: color.border,
			}}
		>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
				{firstRow.map(renderFaceTile)}
			</View>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
				{secondRow.map(renderFaceTile)}
			</View>
		</View>
	);
}

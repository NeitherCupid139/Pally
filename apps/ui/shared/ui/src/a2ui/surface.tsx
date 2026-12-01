// A2UI Surface 宿主渲染组件：接收 JSONL / JSON A2UI 消息流，
// 维护每个 Surface 的响应式 DataModel，并在 NSH 中原生渲染组件树。

import { Text, View, type JSX } from "nsgo";
import { T } from "../../../components/src/kit/kit";
import { createA2UIRenderContext, renderA2UINode } from "./catalog";
import { A2UIDataModel } from "./data-model";
import { buildA2UISurfaces } from "./parser";
import type { A2UISurfaceModel, A2UIUserAction } from "./types";

function A2UISurfaceItem(props: {
	surface: A2UISurfaceModel;
	onAction?: (action: A2UIUserAction) => void;
}): JSX.Element {
	const model = new A2UIDataModel(props.surface.dataOps);
	const ctx = createA2UIRenderContext(props.surface, model, props.onAction);
	const rootNode = renderA2UINode(ctx, props.surface.rootId);

	if (!rootNode) {
		return (
			<View
				style={{
					width: "100%",
					padding: 12,
					borderRadius: 14,
					backgroundColor: T.hoverTint,
					borderWidth: 1,
					borderColor: T.surfaceSeparator,
				}}
			>
				<Text style={{ fontSize: 12.5, color: T.muted }}>
					{`A2UI Surface "${props.surface.surfaceId}" 缺少根节点 "${props.surface.rootId}"`}
				</Text>
			</View>
		);
	}

	return (
		<View
			accessibilityLabel={`A2UI surface ${props.surface.surfaceId}`}
			style={{ width: "100%", maxWidth: 620, minWidth: 0 }}
		>
			{rootNode}
		</View>
	);
}

/** 渲染一段 ```a2ui 围栏内的全部 Surface（支持流式增量到达与多 Surface）。 */
export function A2UISurface(props: {
	surfaceId: string;
	payload: string;
	streaming?: boolean;
	onAction?: (action: A2UIUserAction) => void;
}): JSX.Element {
	return (
		<View style={{ width: "100%", maxWidth: 620, minWidth: 0, gap: 10 }}>
			{() => {
				const { surfaces, error } = buildA2UISurfaces(props.payload, props.surfaceId);
				if (surfaces.length > 0) {
					return (
						<View style={{ width: "100%", minWidth: 0, gap: 10 }}>
							{surfaces.map((surface) => (
								<A2UISurfaceItem surface={surface} onAction={props.onAction} />
							))}
						</View>
					);
				}

				if (props.streaming) {
					return (
						<View
							style={{
								width: "100%",
								paddingHorizontal: 14,
								paddingVertical: 12,
								borderRadius: 16,
								backgroundColor: T.hoverTint,
								borderWidth: 1,
								borderColor: T.surfaceSeparator,
							}}
						>
							<Text style={{ fontSize: 12.5, color: T.muted }}>正在构建 A2UI 界面…</Text>
						</View>
					);
				}

				return (
					<View
						style={{
							width: "100%",
							padding: 12,
							borderRadius: 14,
							backgroundColor: "rgba(255,56,60,0.08)",
							borderWidth: 1,
							borderColor: "rgba(255,56,60,0.22)",
							gap: 4,
						}}
					>
						<Text style={{ fontSize: 12.5, fontWeight: "600", color: "#8F1D18" }}>
							A2UI 消息解析失败
						</Text>
						<Text style={{ fontSize: 12, color: "#8F1D18" }}>
							{error ?? "未找到有效的 createSurface / updateComponents 消息"}
						</Text>
					</View>
				);
			}}
		</View>
	);
}

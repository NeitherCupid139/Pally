// 画廊里的 OwAvatar 活示例 —— 动物头像（ADR-0023 烘焙管线）。
//
// 形状数据真源在 `shared/ui/src/avatars/data.ts`（离线烘焙产物），本文件只演示
// 渲染：全员图鉴 / 尺寸阶梯 / 姿势与动效 / 氛围底色 / 无底板。氛围色只染圆角
// 底板、不染毛色（毛色跟动物走）；动物中文名直接用产品的 ENTITY_LABELS。

import { Text, View } from "nsh";
import { DemoBlock } from "../../../shared/components/src/kit/kit";
import { color, space } from "../../../shared/components/src/kit/tokens";
import { OW_ENTITIES, OwAvatar } from "../../../shared/ui/src/avatars/painter";
import { ENTITY_LABELS } from "../../../shared/ui/src/data";

/** 氛围底色样本（只染底板）。 */
const ACCENTS: { label: string; hex: string }[] = [
	{ label: "紫", hex: "#8B5CF6" },
	{ label: "蓝", hex: "#0EA5E9" },
	{ label: "橙", hex: "#F59E0B" },
	{ label: "粉", hex: "#EC4899" },
	{ label: "绿", hex: "#17A34A" },
];

export function OwAvatarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="全员图鉴">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, maxWidth: 400 }}>
					{OW_ENTITIES.map((entity) => (
						<View style={{ alignItems: "center", gap: 4 }}>
							<OwAvatar entity={entity} size={56} accent="#8B5CF6" />
							<Text style={{ fontSize: 11, color: color.mutedForeground }}>{ENTITY_LABELS[entity] ?? entity}</Text>
						</View>
					))}
				</View>
			</DemoBlock>

			<DemoBlock title="尺寸阶梯">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14 }}>
					{[20, 28, 40, 54, 72].map((n) => (
						<OwAvatar entity="cat" size={n} accent="#8B5CF6" />
					))}
				</View>
			</DemoBlock>

			<DemoBlock title="姿势与动效">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18 }}>
					<View style={{ alignItems: "center", gap: 4 }}>
						<OwAvatar entity="dog" size={64} accent="#0EA5E9" animated />
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>待机（眨眼）</Text>
					</View>
					<View style={{ alignItems: "center", gap: 4 }}>
						<OwAvatar entity="dog" size={64} accent="#0EA5E9" pose="thinking" animated />
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>思考（浮动）</Text>
					</View>
					<View style={{ alignItems: "center", gap: 4 }}>
						<OwAvatar entity="dog" size={64} accent="#0EA5E9" />
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>静态</Text>
					</View>
				</View>
			</DemoBlock>

			<DemoBlock title="氛围底色">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
					{ACCENTS.map((a) => (
						<View style={{ alignItems: "center", gap: 4 }}>
							<OwAvatar entity="fox" size={56} accent={a.hex} />
							<Text style={{ fontSize: 11, color: color.mutedForeground }}>{a.label}</Text>
						</View>
					))}
				</View>
			</DemoBlock>

			<DemoBlock title="无底板">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 18 }}>
					<View style={{ alignItems: "center", gap: 4 }}>
						<OwAvatar entity="penguin" size={64} accent="#0EA5E9" />
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>圆形底板</Text>
					</View>
					<View style={{ alignItems: "center", gap: 4 }}>
						<OwAvatar entity="penguin" size={64} accent="#0EA5E9" tiled={false} />
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>裸形象</Text>
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

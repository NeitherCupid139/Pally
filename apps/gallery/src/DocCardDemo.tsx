// 画廊里的 DocCard（Notion / 知识库文件夹文档卡）活示例：双尺寸 small / medium。

import { View } from "nsh";
import { DocCard } from "../../../shared/components/src/kit/kit-doc";
import { CardSizes } from "./card-size";

export function DocCardDemo() {
	return (
		<View style={{ gap: 24 }}>
			<CardSizes
				render={(size) => (
					<DocCard
						size={size}
						emoji="🎨"
						title="System Design Guidelines"
						workspace="Teamspaces"
						source="notion"
						updated="2 小时前更新"
						excerpt="统一色彩令牌、圆角阶梯、动效时长与组件无障碍规范，供桌面端与移动端共享。"
					/>
				)}
			/>
		</View>
	);
}

// SnippetCard —— 纯白拟物代码片段卡：薄适配层，统一由 VaultCard（variant = "code"）派生。
// 彻底移除突兀大黑块，采用 Pally 纯白卡片 + 极浅冷灰内陷代码槽 + 轻量词法着色 + 一键复制。

import { VaultCard } from "./kit-vault";
import { type WidgetSizeInput } from "./kit-widget";

export interface SnippetCardProps {
	/** 片段标题（「防抖函数」「docker 清理镜像」）。 */
	title: string;
	/** 语言名（「TypeScript」「bash」；缺省不显示角标）。 */
	lang?: string;
	/** 代码原样（含换行）。 */
	code: string;
	/** 脚注备注（用法提醒等）。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export function SnippetCard(props: SnippetCardProps) {
	return (
		<VaultCard
			variant="code"
			title={props.title}
			badge={props.lang}
			content={props.code}
			note={props.note}
			size={props.size}
			width={props.width}
			testID={props.testID ?? "snippet-card"}
		/>
	);
}

// LinksCard —— 链接收藏卡：一组真实 http(s) 链接，点条目交给宿主打开。
//
// 数据由调用方给（任务结果里的 ```links 围栏，见 `shared/ui/src/card-directive.ts`）：
// url 必须来自工具 / 搜索结果或用户原话（解析层校验 http(s) 形状），不编域名；
// 组件只渲染、不取数。打开外链走 onOpen 回调（宿主侧有 scheme 白名单闸门）。

import { Text, View, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface LinksCardProps {
	title?: string;
	/** 链接 1–10 条（解析层保证）。 */
	items: { name: string; url: string }[];
	/** 脚注备注。 */
	note?: string;
	/** 打开一条链接（宿主 openExternal；缺省时条目不可点）。 */
	onOpen?: (url: string) => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

export function LinksCard(props: LinksCardProps) {
	return (
		<View
			testID={props.testID ?? "links-card"}
			role="group"
			accessibilityLabel={`链接 ${props.title ?? "收藏"}，${props.items.length} 条`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 条数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="link" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "链接收藏"}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.accentSoftFg }}>
						{`${props.items.length} 条`}
					</Text>
				</View>
			</View>

			{/* 每条一行：名称 + 链接；点按交给宿主打开 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<Each of={props.items} key={(item) => item.url}>
					{(item) => (
						<View
							role={props.onOpen ? "button" : "group"}
							accessibilityLabel={`打开链接：${item().name}`}
							onPress={props.onOpen ? () => props.onOpen?.(item().url) : undefined}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 9,
								paddingHorizontal: 10,
								paddingVertical: 8,
								borderRadius: 12,
								backgroundColor: T.surfaceSecondary,
							}}
							hoverStyle={{ backgroundColor: T.surfaceTertiary }}
						>
							<Icons name="external-link" size={13} color={T.muted} />
							<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
								<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{item().name}
								</Text>
								<Text style={{ fontSize: 11, lineHeight: 15, fontVariant: ["tabular-nums"], color: T.muted, numberOfLines: 1 }}>
									{item().url}
								</Text>
							</View>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="shield-check" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

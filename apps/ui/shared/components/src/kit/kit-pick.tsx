// PickCard —— 抽签卡：候选进围栏，抽中的结果由界面在本机随机抽。
//
// 数据由调用方给（任务结果里的 ```pick 围栏，见 `shared/ui/src/card-directive.ts`）：
// 候选来自用户原话 / 助理整理；**抽中的结果绝不进围栏**——模型不写随机结果
// （同密码先例：本机生成，围栏里出现 picked 整卡拒绝）。同一次挂载内结果稳定，
// 「重抽」在本机重新抽一次；不跨启动保留（重新打开会话会重抽，随机本就如此）。

import { signal, Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface PickCardProps {
	/** 抽签主题（「谁去买咖啡」）。 */
	title?: string;
	/** 候选 2–10 个（解析层保证不重复）。 */
	options: string[];
	/** 消息侧的稳定键：同一条卡片的抽中结果跨重挂载保持（缺省每次重抽）。 */
	seedKey?: string;
	/** 脚注备注。 */
	note?: string;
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

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 抽一个（纯函数：rand 注入便于测试与确定性验证）。 */
export function pickFrom(options: string[], rand: () => number = Math.random): string {
	return options[Math.floor(rand() * options.length)] ?? options[0]!;
}

/** 抽中结果缓存：key = seedKey（消息 id 派生的稳定 id），value = 抽中的候选。
 *  消息流窗口化 / 切会话会重挂载卡片，缓存让同一条卡不换结果。 */
const PICKED = new Map<string, string>();

export function PickCard(props: PickCardProps) {
	// 初值：有 seedKey 先查缓存（没有才抽并记下）；没有 seedKey（一览页样例）直接抽。
	const initial = () => {
		if (props.seedKey !== undefined) {
			const cached = PICKED.get(props.seedKey);
			if (cached && props.options.includes(cached)) return cached;
			const rolled = pickFrom(props.options);
			PICKED.set(props.seedKey, rolled);
			return rolled;
		}
		return pickFrom(props.options);
	};
	const picked = signal(initial());
	const reroll = () => {
		const next = pickFrom(props.options);
		if (props.seedKey !== undefined) PICKED.set(props.seedKey, next);
		picked.set(next);
	};
	return (
		<View
			testID={props.testID ?? "pick-card"}
			role="group"
			accessibilityLabel={`抽签 ${props.title ?? ""}，${props.options.length} 个候选，结果见卡片`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 候选数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="sparkles" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "抽签"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.options.length} 选 1`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Icons name="dices" size={12} color={T.accentSoftFg} />
				</View>
			</View>

			{/* 抽中结果：高亮块（随机在本机抽，模型不写） */}
			<View
				style={{
					marginHorizontal: 12,
					marginTop: 10,
					paddingHorizontal: 12,
					paddingVertical: 10,
					borderRadius: 12,
					backgroundColor: T.accentSoft,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
				}}
			>
				<View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: T.accent, flexShrink: 0 }}>
					<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "700", color: T.accentFg }}>抽中</Text>
				</View>
				<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "700", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{picked()}
				</Text>
			</View>

			{/* 候选：抽中的高亮，其余淡显 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				{props.options.map((option) => {
					const isPicked = option === picked();
					return (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								paddingHorizontal: 10,
								paddingVertical: 6,
								borderRadius: 10,
								backgroundColor: isPicked ? T.accentSoft : T.surfaceSecondary,
							}}
						>
							<Icons
								name={isPicked ? "circle-check" : "circle"}
								size={13}
								color={isPicked ? T.accentSoftFg : T.muted}
							/>
							<Text
								style={{
									fontSize: 12.5,
									lineHeight: 17,
									fontWeight: isPicked ? "700" : "500",
									color: isPicked ? T.accentSoftFg : T.muted,
									flex: 1,
									minWidth: 0,
									numberOfLines: 1,
								}}
							>
								{option}
							</Text>
						</View>
					);
				})}
			</View>

			{/* 重抽：在本机重新随机一次（同密码的「换一个」） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
				<View
					role="button"
					accessibilityLabel="重新抽一次"
					onPress={reroll}
					style={{
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 6,
						paddingVertical: 8,
						borderRadius: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Icons name="rotate-ccw" size={13} color={T.accentSoftFg} />
					<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.accentSoftFg }}>重抽</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="dices" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

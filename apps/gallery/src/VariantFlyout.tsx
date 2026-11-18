// 图层行的变体浮层 —— 悬浮左栏组件行时从行右侧弹出（盖在画布上，不挤压布局）。
//
// 内容按 playground 控件分组（「变体」「尺寸」「禁用」各一组），当前正显示的
// 形态带 ✓；点一条 = 把属性设成那档 + 进单组件页定位（App 的 onPick）。
// 信号与收起计时都在 App：浮层只管渲染——指针进浮层要保活（否则面板
// onMouseLeave 一触发它就闪没），离开即收。

import { Text, View, type Signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { TITLEBAR_HEIGHT } from "./TitleBar";
import { LAYERS_WIDTH } from "./canvas-constants";
import { demoStore, playgroundOf, variantGroups, type VariantPreset } from "./playground";

export interface VariantFlyoutProps {
	/** 悬浮中的组件（id + 行在面板内的纵坐标）；null = 不显示。 */
	flyout: Signal<{ id: string; y: number } | null>;
	/** 指针进了浮层：取消待执行的收起。 */
	onKeepAlive: () => void;
	/** 指针离开浮层：立即收起。 */
	onClose: () => void;
	/** 点一条形态：设档 + 定位。 */
	onPick: (id: string, preset: VariantPreset) => void;
}

/** 浮层里的形态行：当前档带 ✓ 与高亮底色。（能进浮层的组件必有 playground，
 *  defaults 因此恒非空——懒建 store 不能喂空表，否则缺键。） */
function VariantRow(props: { id: string; preset: () => VariantPreset; onPick: () => void }) {
	const active = () => props.preset().is?.(demoStore(props.id, playgroundOf(props.id)?.defaults ?? {})) ?? false;
	return (
		<Button
			onPress={props.onPick}
			accessibilityLabel={`形态 ${props.preset().label}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x1_5,
				paddingHorizontal: space.x1_5,
				paddingVertical: 5,
				borderRadius: radius.sm,
				backgroundColor: active() ? color.rowActive : "transparent",
			}}
			hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
		>
			<If when={active()}>
				<Icons name="check" size={12} color={color.foreground} />
			</If>
			<Text
				style={{
					flex: 1,
					fontSize: 12,
					fontWeight: active() ? "600" : "400",
					color: active() ? color.foreground : color.secondaryForeground,
					numberOfLines: 1,
				}}
			>
				{props.preset().label}
			</Text>
		</Button>
	);
}

export function VariantFlyout(props: VariantFlyoutProps) {
	const data = () => props.flyout();
	const top = () => TITLEBAR_HEIGHT + Math.max(8, data()!.y - 14);
	return (
		<If when={data() !== null}>
			<View
				onMouseEnter={() => props.onKeepAlive()}
				onMouseLeave={() => props.onClose()}
				style={{
					position: "absolute",
					left: LAYERS_WIDTH,
					top: top(),
					width: 192,
					padding: space.x1_5,
					gap: space.x2,
					borderRadius: radius.md,
					backgroundColor: color.popover,
					borderWidth: 1,
					borderColor: color.border,
					boxShadow: "0 12px 32px -12px rgba(0,0,0,0.25)",
				}}
			>
				<Each of={variantGroups(data()!.id)} key={(group) => `${data()!.id}:${group.label}`}>
					{(group) => (
						<View style={{ gap: 2 }}>
							<Text
								style={{
									fontSize: 10,
									fontWeight: "600",
									color: color.mutedForeground,
									paddingLeft: space.x1_5,
								}}
							>
								{group().label}
							</Text>
							<Each of={group().items} key={(preset) => `${data()!.id}:${group().label}:${preset.label}`}>
								{(preset) => (
									<VariantRow
										id={data()!.id}
										preset={preset}
										onPick={() => props.onPick(data()!.id, preset())}
									/>
								)}
							</Each>
						</View>
					)}
				</Each>
			</View>
		</If>
	);
}

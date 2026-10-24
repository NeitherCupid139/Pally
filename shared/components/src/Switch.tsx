// Layer 3 · Switch —— 苹果风格开关。行为在 `nsh/base` 的 Switch（层 2）。
// 原生优先：宿主注册了 `PallySwitch` 且未禁用时走 SwiftUI Toggle。

import { signal } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";
import { NativeSwitch, hasNative } from "./native";
import { colors, radii } from "./tokens";

export interface SwitchProps {
	/** 受控值；不传则由组件自己维护。 */
	checked?: boolean;
	onChange?: (checked: boolean) => void;
	disabled?: boolean;
	/** 无障碍标签。 */
	label: string;
	style?: import("nsh").ViewStyle;
}

export function Switch(props: SwitchProps) {
	const own = signal(false);
	const on = () => props.checked ?? own();
	const set = (v: boolean) => {
		if (props.checked === undefined) own.set(v);
		props.onChange?.(v);
	};

	const fallback = (
		<BaseSwitch
			checked={on()}
			disabled={props.disabled}
			accessibilityLabel={props.label}
			onChange={set}
			style={{ opacity: props.disabled ? 0.4 : 1, ...props.style }}
			trackStyle={{
				width: 51,
				height: 31,
				borderRadius: radii.pill,
				backgroundColor: on() ? colors.success : colors.fillStrong,
			}}
			thumbStyle={{
				position: "absolute",
				top: 2,
				left: on() ? 22 : 2,
				width: 27,
				height: 27,
				borderRadius: radii.pill,
				backgroundColor: "#FFFFFF",
				boxShadow: "0 2px 4px rgba(0,0,0,.18)",
				transitionProperty: "all",
				transitionDuration: "200ms",
			}}
		/>
	);

	return (
		<If when={hasNative("PallySwitch") && !props.disabled} else={fallback}>
			<NativeSwitch
				on={on()}
				label={props.label}
				onChange={set}
				style={{ width: 51, height: 31, ...props.style }}
			/>
		</If>
	);
}

// AnimatedNumber —— 统一数字过渡动画组件（基于 transitions.dev 02-number-pop-in / 36-number-subtle-change）。
//
// 用于统一 Pally 全站所有卡片与控件中的数值变化动效（温度、汇率、心率、预算、计数、百分比等）：
// - 强制 `tabular-nums` 等宽数字 + 统一行高 + 严格对齐（prefix / 数字列 / suffix 同轴无错位）；
// - `variant="pop"`（默认）：主指标数字切换，共享前缀静止，变化位逐位错峰弹入、旧数字向上淡出；
// - `variant="subtle"`：次级指标或高频刷新数字，按数值增减方向轻微上下交叉淡入淡出，安静克制；
// - 完整支持 `reduceMotion()`：系统开启减少动态效果时零动画直达终态。

import {
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type Easing,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { DemoBlock, StyledButton, T } from "./kit";
import { TDuration, TEase } from "./motion";

export type AnimatedNumberVariant = "pop" | "subtle";

export interface AnimatedNumberProps {
	/** 数值或已格式化的数字字符串（支持响应式访问器 `() => number | string`）。 */
	value: number | string | (() => number | string);
	/** 当 `value` 为 `number` 时的格式化函数，默认 `String`。 */
	format?: (value: number) => string;
	/** 前缀（如 `高`、`¥`、`$`、`+`），与数字共享同一行高与对齐基线。 */
	prefix?: string;
	/** 后缀（如 `°`、`%`、`km/h`），与数字共享同一行高或通过 `suffixStyle` 微调。 */
	suffix?: string;
	/** 动效风格：`"pop"`（主指标回弹切换）| `"subtle"`（次级/高频安静微移），默认 `"pop"`。 */
	variant?: AnimatedNumberVariant;
	/** 数字文本样式（自动补全 `tabular-nums` 与一致的 `lineHeight`）。 */
	style?: TextStyle;
	/** 前缀文本样式（继承 `style` 后覆写）。 */
	prefixStyle?: TextStyle;
	/** 后缀文本样式（继承 `style` 后覆写）。 */
	suffixStyle?: TextStyle;
	/** 外层行容器样式。 */
	containerStyle?: ViewStyle;
	/** prefix / 数字 / suffix 的纵轴对齐方式，默认 `"center"`（彻底消除不同字号或 nested View 的基线漂移）。 */
	align?: "center" | "baseline" | "flex-start" | "flex-end";
	/** 无障碍读屏标签；不传默认拼接 `prefix + text + suffix`。 */
	accessibilityLabel?: string;
	testID?: string;
}

const POP_ENTER_EASE: Easing = [0.34, 1.36, 0.64, 1];
const POP_ENTER_MS = 460;
const POP_EXIT_MS = 160;
const POP_STAGGER_MS = TDuration.stagger; // 40ms

const SUBTLE_ENTER_MS = 320;
const SUBTLE_EXIT_MS = 220;

function resolveTextAndNum(
	raw: number | string,
	format?: (n: number) => string,
): { text: string; num: number | null } {
	if (typeof raw === "number") {
		const n = Number.isFinite(raw) ? raw : 0;
		return { text: format ? format(n) : String(n), num: n };
	}
	const parsed = Number(raw.replace(/[^0-9.-]/g, ""));
	return { text: raw, num: Number.isFinite(parsed) ? parsed : null };
}

export function AnimatedNumber(props: AnimatedNumberProps) {
	const variant = props.variant ?? "pop";
	const readRaw = () => (typeof props.value === "function" ? props.value() : props.value);

	const init = resolveTextAndNum(readRaw(), props.format);
	const currText = signal(init.text);
	const prevText = signal("");
	const direction = signal<1 | -1>(1);
	const gen = signal(0);

	let lastText = init.text;
	let lastNum = init.num;

	effect(() => {
		const next = resolveTextAndNum(readRaw(), props.format);
		if (next.text === lastText) return;
		const dir: 1 | -1 =
			lastNum !== null && next.num !== null ? (next.num >= lastNum ? 1 : -1) : 1;
		const old = lastText;
		lastText = next.text;
		lastNum = next.num;

		direction.set(dir);
		if (reduceMotion()) {
			prevText.set("");
			currText.set(next.text);
			return;
		}
		prevText.set(old);
		currText.set(next.text);
		gen.set(gen() + 1);
	});

	const fontSize = props.style?.fontSize ?? 16;
	const lineHeight = props.style?.lineHeight ?? Math.round(fontSize * 1.18);
	const baseTextStyle: TextStyle = {
		...props.style,
		fontSize,
		lineHeight,
		fontVariant: ["tabular-nums"],
	};
	const popDist = Math.max(6, Math.round(fontSize * 0.24));
	const subtleDist = Math.max(3, Math.round(fontSize * 0.16));

	const renderDigits = () => {
		const g = gen();
		const nextStr = currText();
		const oldStr = prevText();
		const dir = direction();
		const still = reduceMotion() || g === 0 || oldStr.length === 0;

		const chars = nextStr.split("");
		const oldChars = oldStr.split("");
		const sameLen = oldChars.length === chars.length;

		// 计算哪些位不需要动画：
		// - pop：共享前导字符静止（02-number-pop-in）
		// - subtle：同长时所有未变化字符静止（36-number-subtle-change）
		let sharedPrefix = 0;
		if (!still && variant === "pop") {
			while (
				sharedPrefix < oldChars.length &&
				sharedPrefix < chars.length &&
				oldChars[sharedPrefix] === chars[sharedPrefix]
			) {
				sharedPrefix++;
			}
		}

		return (
			<View style={{ flexDirection: "row", alignItems: "center" }}>
				{chars.map((ch, i) => {
					const isDigit = ch >= "0" && ch <= "9";
					const unchanged =
						still ||
						(variant === "pop"
							? i < sharedPrefix || !isDigit
							: sameLen && oldChars[i] === ch);

					if (unchanged) {
						return <Text style={baseTextStyle}>{ch}</Text>;
					}

					// 从右对齐查找对应旧字符，供退出淡出使用
					const oldIdx = oldChars.length - (chars.length - i);
					const oldCh = oldIdx >= 0 && oldIdx < oldChars.length ? oldChars[oldIdx] : null;

					const fromEnd = chars.length - 1 - i;
					const stagger =
						variant === "pop"
							? fromEnd === 0
								? POP_STAGGER_MS * 2
								: fromEnd === 1
									? POP_STAGGER_MS
									: 0
							: 0;

					const inP = createAnimatedValue(0);
					const outP = createAnimatedValue(0);

					if (variant === "pop") {
						void inP.keyframes(
							[
								{ offset: 0, value: 0 },
								{ offset: 1, value: 1 },
							],
							{
								duration: POP_ENTER_MS,
								delay: stagger + 35,
								easing: POP_ENTER_EASE,
							},
						);
						if (oldCh !== null) {
							void outP.keyframes(
								[
									{ offset: 0, value: 0 },
									{ offset: 1, value: 1 },
								],
								{
									duration: POP_EXIT_MS,
									delay: stagger,
									easing: TEase.smoothOut,
								},
							);
						}
					} else {
						void inP.timing(1, { duration: SUBTLE_ENTER_MS, easing: TEase.smoothOut });
						if (oldCh !== null) {
							void outP.timing(1, { duration: SUBTLE_EXIT_MS, easing: TEase.smoothOut });
						}
					}

					const enterDist = variant === "pop" ? popDist : subtleDist * dir;
					const exitDist = variant === "pop" ? -popDist : -subtleDist * dir;

					return (
						<View style={{ position: "relative", alignItems: "center", justifyContent: "center" }}>
							<If when={oldCh !== null}>
								<Text
									accessibilityElementsHidden
									style={{
										...baseTextStyle,
										position: "absolute",
										left: 0,
										right: 0,
										top: 0,
										textAlign: "center",
										opacity: outP.sub(1).mul(-1),
										transform:
											variant === "pop"
												? [
														{ translateY: outP.mul(exitDist) },
														{ scale: outP.mul(-0.18).add(1) },
													]
												: [{ translateY: outP.mul(exitDist) }],
									}}
								>
									{oldCh ?? ""}
								</Text>
							</If>
							<Text
								style={{
									...baseTextStyle,
									opacity: inP,
									transform:
										variant === "pop"
											? [
													{ translateY: inP.sub(1).mul(-enterDist) },
													{ scale: inP.mul(0.18).add(0.82) },
												]
											: [{ translateY: inP.sub(1).mul(-enterDist) }],
								}}
							>
								{ch}
							</Text>
						</View>
					);
				})}
			</View>
		);
	};

	const label = () =>
		props.accessibilityLabel ?? `${props.prefix ?? ""}${currText()}${props.suffix ?? ""}`;

	return (
		<View
			testID={props.testID}
			accessibilityLabel={label()}
			style={[
				{
					flexDirection: "row",
					alignItems: props.align ?? "center",
				},
				props.containerStyle,
			]}
		>
			<If when={!!props.prefix}>
				<Text style={{ ...baseTextStyle, ...props.prefixStyle }}>{props.prefix ?? ""}</Text>
			</If>
			<Each of={[gen()]} key={(g) => g}>
				{() => renderDigits()}
			</Each>
			<If when={!!props.suffix}>
				<Text style={{ ...baseTextStyle, ...props.suffixStyle }}>{props.suffix ?? ""}</Text>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 画廊活示例
// ---------------------------------------------------------------------------

export function AnimatedNumberDemo() {
	const temp = signal(24);
	const price = signal(1284.5);

	return (
		<View style={{ gap: 20 }}>
			<DemoBlock title="主指标弹入（pop）">
				<View style={{ gap: 14, alignItems: "flex-start" }}>
					<AnimatedNumber
						value={temp}
						variant="pop"
						suffix="°"
						align="flex-start"
						style={{ fontSize: 56, lineHeight: 62, fontWeight: "400", letterSpacing: -2, color: T.foreground }}
						suffixStyle={{ fontSize: 32, lineHeight: 40, fontWeight: "300", color: T.muted, marginLeft: 1 }}
					/>
					<View style={{ flexDirection: "row", gap: 8 }}>
						<StyledButton label="-3°" size="sm" variant={1} onPress={() => temp.update((v) => v - 3)} />
						<StyledButton label="+3°" size="sm" variant={1} onPress={() => temp.update((v) => v + 3)} />
						<StyledButton label="随机温度" size="sm" onPress={() => temp.set(Math.floor(Math.random() * 32) + 4)} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="次级数值微移（subtle）">
				<View style={{ gap: 14, alignItems: "flex-start" }}>
					<AnimatedNumber
						value={price}
						variant="subtle"
						prefix="¥"
						format={(n) => n.toFixed(2)}
						style={{ fontSize: 28, lineHeight: 34, fontWeight: "600", letterSpacing: -0.5, color: T.foreground }}
						prefixStyle={{ fontSize: 20, lineHeight: 34, fontWeight: "500", color: T.muted, marginRight: 2 }}
					/>
					<View style={{ flexDirection: "row", gap: 8 }}>
						<StyledButton label="-12.5" size="sm" variant={1} onPress={() => price.update((v) => Math.max(0, v - 12.5))} />
						<StyledButton label="+18.25" size="sm" variant={1} onPress={() => price.update((v) => v + 18.25)} />
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}

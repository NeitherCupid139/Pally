// PasswordCard —— 密码卡：参数进围栏，密码本体由界面在本机生成。
//
// 数据由调用方给（任务结果里的 ```password 围栏，见 `shared/ui/src/card-directive.ts`）：
// 长度与字符集是用户原话 / 助理转述；**密码本身绝不进围栏**——模型不编密码，
// 本组件在界面侧生成（不出本机，同「密钥不出本机」的铁律）。生成用的是
// Math.random + 拒绝采样（保证每类至少一位）；换一个 = 重新生成一次。

import { Clipboard, signal, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type PasswordSet = "upper" | "lower" | "digit" | "symbol";

export interface PasswordCardProps {
	/** 用途标题（「WiFi 密码」）。 */
	title?: string;
	/** 长度 8–64（解析层保证）。 */
	length: number;
	/** 字符集（缺省全四类；解析层保证给了就非空）。 */
	sets?: PasswordSet[];
	/** "ambiguous" = 剔除易混字符（0 O 1 l I）。 */
	exclude?: "ambiguous";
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

const SET_LABEL: Record<PasswordSet, string> = {
	upper: "大写",
	lower: "小写",
	digit: "数字",
	symbol: "符号",
};

const POOLS: Record<PasswordSet, string> = {
	upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
	lower: "abcdefghijklmnopqrstuvwxyz",
	digit: "0123456789",
	symbol: "!@#$%^&*-_=+?",
};

/** 易混字符：从各字符池里剔除，避免抄写歧义。 */
const AMBIGUOUS = "0O1lI";

/** 生成一个密码（纯函数：rand 注入便于测试与确定性验证）。
 *  每个选中集合至少贡献一位，其余位置随机；末尾整串洗牌。 */
export function passwordGenerate(
	length: number,
	sets: PasswordSet[],
	exclude: "ambiguous" | undefined,
	rand: () => number = Math.random,
): string {
	const pools = sets.map((set) => {
		const raw = POOLS[set];
		if (exclude !== "ambiguous") return raw;
		return [...raw].filter((ch) => !AMBIGUOUS.includes(ch)).join("");
	});
	const chars: string[] = pools.map((pool) => pool[Math.floor(rand() * pool.length)]!);
	const all = pools.join("");
	for (let i = chars.length; i < length; i++) {
		chars.push(all[Math.floor(rand() * all.length)]!);
	}
	// Fisher–Yates：整串洗掉「前几位必含每类」的规律。
	for (let i = chars.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[chars[i], chars[j]] = [chars[j]!, chars[i]!];
	}
	return chars.join("");
}

const SETS_ALL: PasswordSet[] = ["upper", "lower", "digit", "symbol"];

/** 复制态小钮：按下写剪贴板，成功 / 失败在同一颗上换图标。 */
function CopyButton(props: { text: () => string; label?: string }) {
	const state = signal<"idle" | "done" | "failed">("idle");
	let timer: number | null = null;
	const copy = () => {
		void Clipboard.writeText(props.text())
			.then(() => state.set("done"))
			.catch(() => state.set("failed"));
		if (timer !== null) clearTimeout(timer);
		timer = setTimeout(() => state.set("idle"), 1400);
	};
	return (
		<View
			role="button"
			accessibilityLabel={props.label ?? "复制密码"}
			onPress={copy}
			style={{
				width: 30,
				height: 30,
				borderRadius: 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: T.accentSoft,
				flexShrink: 0,
			}}
		>
			<Icons
				name={state() === "idle" ? "copy" : state() === "done" ? "circle-check" : "circle-x"}
				size={15}
				color={state() === "failed" ? "#D14343" : T.accentSoftFg}
			/>
		</View>
	);
}

export function PasswordCard(props: PasswordCardProps) {
	const sets = props.sets ?? SETS_ALL;
	const current = signal(passwordGenerate(props.length, sets, props.exclude));
	const regenerate = () => current.set(passwordGenerate(props.length, sets, props.exclude));
	return (
		<View
			testID={props.testID ?? "password-card"}
			role="group"
			accessibilityLabel={`密码 ${props.title ?? ""}，${props.length} 位，在本机生成`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：用途 + 参数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="lock" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "密码"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.length} 位 · ${sets.map((set) => SET_LABEL[set]).join("+")}${props.exclude === "ambiguous" ? " · 去易混" : ""}`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Icons name="shield-check" size={12} color={T.accentSoftFg} />
				</View>
			</View>

			{/* 密码本体：等宽展示 + 卡内复制（复制扇拿不到生成值，密码在卡上复制） */}
			<View
				style={{
					marginHorizontal: 12,
					marginTop: 10,
					paddingHorizontal: 12,
					paddingVertical: 12,
					borderRadius: 12,
					backgroundColor: T.surfaceSecondary,
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
				}}
			>
				<Text
					accessibilityLabel="生成的密码"
					style={{
						fontSize: 15,
						lineHeight: 22,
						fontWeight: "600",
						fontVariant: ["tabular-nums"],
						color: T.foreground,
						flex: 1,
						minWidth: 0,
						numberOfLines: 2,
					}}
				>
					{current()}
				</Text>
				<CopyButton text={current} />
			</View>

			{/* 换一个：在本机重新生成，不碰网络 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
				<View
					role="button"
					accessibilityLabel="换一个密码"
					onPress={regenerate}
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
					<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.accentSoftFg }}>换一个</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="lock" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

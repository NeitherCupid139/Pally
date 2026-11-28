// PasswordCard —— 密码卡：参数进围栏，密码本体由界面在本机生成。
//
// 数据由调用方给（任务结果里的 ```password 围栏，见 `shared/ui/src/card-directive.ts`）：
// 长度与字符集是用户原话 / 助理转述；**密码本身绝不进围栏**——模型不编密码，
// 本组件在界面侧生成（不出本机，同「密钥不出本机」的铁律）。生成用的是
// Math.random + 拒绝采样（保证每类至少一位）；换一个 = 重新生成一次。

import { Clipboard, Text, View, colorScheme, signal } from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

/** 生成一个密码（纯函数：rand 注入便于测试与确定性验证）。 */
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
	for (let i = chars.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[chars[i], chars[j]] = [chars[j]!, chars[i]!];
	}
	return chars.join("");
}

const SETS_ALL: PasswordSet[] = ["upper", "lower", "digit", "symbol"];
const SAFE_GREEN = "#16A34A";

export function PasswordCard(props: PasswordCardProps) {
	const medium = isMediumWidget(props.size);
	const sets = props.sets ?? SETS_ALL;
	const current = signal(passwordGenerate(props.length, sets, props.exclude));
	const copyState = signal<"idle" | "done" | "failed">("idle");
	let resetTimer: ReturnType<typeof setTimeout> | null = null;

	const regenerate = () => {
		current.set(passwordGenerate(props.length, sets, props.exclude));
		copyState.set("idle");
	};

	const copy = () => {
		void Clipboard.writeText(current())
			.then(() => copyState.set("done"))
			.catch(() => copyState.set("failed"));
		if (resetTimer) clearTimeout(resetTimer);
		resetTimer = setTimeout(() => copyState.set("idle"), 1500);
	};

	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.1);
	const greenFg = () => (colorScheme() === "dark" ? "#4ADE80" : "#15803D");

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "密码"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(SAFE_GREEN, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: greenFg() }}>
					{`${props.length} 位`}
				</Text>
			</View>
		</View>
	);

	const passwordVault = (
		<View
			style={{
				borderRadius: medium ? 16 : 14,
				paddingHorizontal: medium ? 16 : 14,
				paddingVertical: medium ? 18 : 14,
				backgroundColor: T.hoverTint,
				gap: 4,
			}}
		>
			<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>本机离线生成 · 不出本机</Text>
			<Text
				accessibilityLabel="生成的密码"
				style={{
					...WIDGET_NUM,
					fontFamily: "monospace",
					fontSize: medium ? 20 : 17,
					lineHeight: medium ? 28 : 24,
					fontWeight: "600",
					letterSpacing: 0.4,
					color: T.foreground,
					numberOfLines: 2,
				}}
			>
				{current()}
			</Text>
		</View>
	);

	const ruleChips = (
		<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
			{sets.map((s) => (
				<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.hoverTint }}>
					<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{SET_LABEL[s]}</Text>
				</View>
			))}
			<If when={props.exclude === "ambiguous"}>
				<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.hoverTint }}>
					<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>去易混</Text>
				</View>
			</If>
		</View>
	);

	const actionRow = (
		<View style={{ flexDirection: "row", gap: 8 }}>
			<Button
				onPress={copy}
				accessibilityLabel="复制密码"
				style={{
					flex: 1,
					minWidth: 0,
					height: 36,
					borderRadius: 999,
					paddingHorizontal: 14,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 6,
					backgroundColor: copyState() === "done" ? SAFE_GREEN : copyState() === "failed" ? T.danger : T.accent,
					cursor: "pointer",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{
					backgroundColor: copyState() === "done" ? SAFE_GREEN : copyState() === "failed" ? T.danger : T.accentHover,
				}}
				activeStyle={{ transform: [{ scale: 0.98 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<Icons
					name={copyState() === "done" ? "check" : copyState() === "failed" ? "triangle-alert" : "copy"}
					size={13.5}
					color="#FFFFFF"
				/>
				<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: "#FFFFFF" }}>
					{copyState() === "done" ? "已复制" : copyState() === "failed" ? "复制失败" : "复制密码"}
				</Text>
			</Button>

			<Button
				onPress={regenerate}
				accessibilityLabel="换一个密码"
				style={{
					flexShrink: 0,
					height: 36,
					borderRadius: 999,
					paddingHorizontal: 14,
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "center",
					gap: 5,
					backgroundColor: T.hoverTint,
					cursor: "pointer",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: T.defaultBg }}
				activeStyle={{ transform: [{ scale: 0.98 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<Icons name="rotate-ccw" size={13} color={T.foreground} />
				<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: T.foreground }}>
					换一个
				</Text>
			</Button>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "password-card"}
			role="group"
			accessibilityLabel={`密码 ${props.title ?? ""}，${props.length} 位，在本机生成`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{passwordVault}
						{ruleChips}
						{actionRow}
					</View>
				}
			>
				{/* Medium 左栏：标题 + 字符集规则 + 隐私说明 */}
				<View style={{ width: 220, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					<View style={{ gap: 8 }}>
						<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: T.muted }}>
							包含字符集
						</Text>
						{ruleChips}
					</View>
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? "密码完全在本地生成，不经模型、不上传网络"}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：密码展示区 + 复制 / 换一个按钮 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ flex: 1, justifyContent: "center" }}>
						{passwordVault}
					</View>
					{actionRow}
				</View>
			</If>
		</View>
	);
}

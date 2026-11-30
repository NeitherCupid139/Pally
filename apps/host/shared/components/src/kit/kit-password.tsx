// PasswordCard —— 纯白拟物密码卡：参数进围栏，密码本体由界面在本机生成，展示与交互由 VaultCard（variant = "secret"）统一派生。

import { signal } from "nsgo";
import { VaultCard } from "./kit-vault";
import { type WidgetSizeInput } from "./kit-widget";

export type PasswordSet = "upper" | "lower" | "digit" | "symbol";

export interface PasswordCardProps {
	title?: string;
	length: number;
	sets?: PasswordSet[];
	exclude?: "ambiguous";
	note?: string;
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

const AMBIGUOUS = "0O1lI";

/** 生成一个密码（纯函数：rand 注入便于测试与确定性验证）。 */
export function passwordGenerate(
	length: number,
	sets: PasswordSet[],
	excludeAmbiguous: boolean,
	rand: () => number = Math.random,
): string {
	const activeSets: PasswordSet[] = sets.length > 0 ? sets : ["upper", "lower", "digit", "symbol"];
	const pools = activeSets
		.map((s) => {
			const raw = POOLS[s];
			return excludeAmbiguous
				? [...raw].filter((c) => !AMBIGUOUS.includes(c)).join("")
				: raw;
		})
		.filter((p) => p.length > 0);
	const all = pools.join("");
	if (!all) return "";
	const pick = (pool: string) => pool[Math.floor(rand() * pool.length) % pool.length]!;
	const chars: string[] = [];
	for (const p of pools) {
		if (chars.length < length) chars.push(pick(p));
	}
	while (chars.length < length) chars.push(pick(all));
	for (let i = chars.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1)) % (i + 1);
		[chars[i], chars[j]] = [chars[j]!, chars[i]!];
	}
	return chars.join("");
}

export function PasswordCard(props: PasswordCardProps) {
	const sets: PasswordSet[] = props.sets && props.sets.length > 0 ? props.sets : ["upper", "lower", "digit", "symbol"];
	const exclude = props.exclude === "ambiguous";
	const current = signal(passwordGenerate(props.length, sets, exclude));
	const chips = [
		...sets.map((s) => SET_LABEL[s]),
		...(exclude ? ["去易混"] : []),
	];

	return (
		<VaultCard
			variant="secret"
			title={props.title ?? "随机密码"}
			badge={`${props.length} 位`}
			accent="#16A34A"
			content={current()}
			caption="本机离线生成 · 不出本机"
			chips={chips}
			copyLabel="复制密码"
			secondaryLabel="换一个"
			onSecondaryPress={() => current.set(passwordGenerate(props.length, sets, exclude))}
			note={props.note ?? "密码完全在本地生成，不经模型、不上传网络"}
			size={props.size}
			width={props.width}
			testID={props.testID ?? "password-card"}
		/>
	);
}

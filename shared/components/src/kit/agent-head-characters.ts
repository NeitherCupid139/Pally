// AgentHead 造型库：open-bot-avatar 官方 7 款头像（定义 vendor 自上游，画法见 `agent-head-3d.tsx`）。
//
// 每个造型遵循 open-bot-avatar 100×100 视框契约：
// - 轮廓 / 眼睛中心原样取自上游 `examples.ts`（见 `oba/examples.ts`，MIT）；
// - 身体单色平涂：无渐变、无高光、无投影，每款只需一个主色。
//
// 上游定义不带配色（由使用方自选），这里按官方 banner / `DEFAULT_COLOR` 取色。
// 旧版 13 款自有物件的 id 通过 `LEGACY_CHARACTERS` 回退到最接近的新造型，
// 存量 bot 的 `Look.face` / 造型 id 不必迁移。

import { OBA_EXAMPLES } from "./oba/examples";
import type { AvatarDefinition, AvatarEyes } from "./oba/types";

export type AgentCharacterId =
	| "controller"
	| "barbell"
	| "mug"
	| "lightbulb"
	| "chat"
	| "sprout"
	| "watering-can";

export interface CharacterSpec {
	id: AgentCharacterId;
	label: string;
	/** 主色（平涂时就是身体的唯一颜色）。 */
	color: string;
	/** open-bot-avatar 100×100 轮廓与脸部中心定义。 */
	definition: AvatarDefinition;
}

function official(id: AgentCharacterId, label: string, color: string): CharacterSpec {
	const definition = OBA_EXAMPLES.find((e) => e.id === id);
	if (!definition) throw new Error(`open-bot-avatar 官方定义缺失：${id}`);
	return { id, label, color, definition };
}

/** 官方 7 款（顺序即画廊网格顺序）。 */
export const AGENT_CHARACTERS: readonly CharacterSpec[] = [
	official("controller", "手柄", "#ff6a1a"),
	official("barbell", "杠铃", "#5b6470"),
	official("mug", "咖啡杯", "#efd9b4"),
	official("lightbulb", "灯泡", "#ffb70f"),
	official("chat", "对话框", "#8c5cff"),
	official("sprout", "芽", "#2fbf71"),
	official("watering-can", "洒水壶", "#12b3a6"),
];

export const AGENT_CHARACTER_IDS: readonly AgentCharacterId[] = AGENT_CHARACTERS.map((c) => c.id);

/** 旧版 13 款自有物件 → 官方 7 款的回退（存量存档里的 id 直接落到最接近的造型）。 */
const LEGACY_CHARACTERS: Readonly<Record<string, AgentCharacterId>> = {
	plant: "sprout",
	cactus: "sprout",
	apple: "sprout",
	bulb: "lightbulb",
	book: "chat",
	tv: "chat",
	mug: "mug",
	headphones: "mug",
	rocket: "lightbulb",
	camera: "controller",
	console: "controller",
	alarm: "controller",
	trophy: "barbell",
};

export function characterSpec(id: AgentCharacterId | string | undefined): CharacterSpec {
	const key = id ? (LEGACY_CHARACTERS[id] ?? id) : AGENT_CHARACTERS[0]!.id;
	for (const c of AGENT_CHARACTERS) {
		if (c.id === key) return c;
	}
	return AGENT_CHARACTERS[0]!;
}

/** 仅为类型完整性导出：官方定义都是 100×100 + 眼睛中心。 */
export type { AvatarDefinition, AvatarEyes };

// Icons 页 —— lucide 全量字形总表（`shared/components/src/icons-data.ts`，
// 由 `gen-icons.mjs` 从 lucide 1.62.0 生成，1908 个）+ 实心品牌标。
//
// 一页铺开 `ICONS` 与 `BRAND` 的全部条目，点一格把该图标名复制到剪贴板——
// `Icons` 的 `name` 就是这一串（lucide 原名，kebab）。
//
// 为什么这页在画廊里：图标是 app 自己画的（不走图标库依赖），换名字前得先
// 看见有哪些、长什么样。宿主注册了 `PallySFSymbol` 时这里显示的是系统符号
// （分流在 `Icons` 里：苹果平台走 SF Symbol 白名单，缺映射或非苹果平台画
// lucide 路径），同一页两条路都是真实渲染，不是截图。

import { Clipboard, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text, MONO } from "./tokens";
import { ICONS } from "../../../shared/components/src/icons-data";
import { BRAND } from "../../../shared/components/src/icons-brand";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";
import { DemoBlock } from "./kit";

/** 全部字形名（lucide + 品牌标，去重后按字母序）：面板里按名字扫最省事。 */
const ICON_NAMES = [...new Set([...Object.keys(ICONS), ...Object.keys(BRAND)])].sort() as IconsName[];

/** 尺寸档 / 线宽档（`Icons` 的 `size` / `weight`）。 */
const SIZE_STEPS = [16, 20, 24, 32];
const WEIGHT_STEPS = [1.5, 2, 2.5];

/** 一格：图标 + 图标名。整格是复制按钮（`Button` 只给按压 / 键盘焦点，
 *  颜色尺寸由这里给）。 */
function IconCell(props: { name: IconsName; copied: () => boolean; onPress: () => void }) {
	return (
		<Button
			onPress={() => props.onPress()}
			accessibilityLabel={props.name}
			style={{
				width: 178,
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingHorizontal: space.x2,
				paddingVertical: space.x1_5,
				borderRadius: radius.lg,
				backgroundColor: props.copied() ? color.secondary : "transparent",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
			activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
		>
			<Icons name={props.name} size={18} color={color.icon} />
			<Text
				numberOfLines={1}
				style={{
					flex: 1,
					fontSize: text.xs.size,
					lineHeight: text.xs.line,
					fontFamily: MONO,
					color: props.copied() ? color.primary : color.mutedForeground,
				}}
			>
				{props.name}
			</Text>
		</Button>
	);
}

export function IconsDemo() {
	// 刚复制的那一格：名字变深 + 灰底，1.6s 后还原（与页面操作行的「已复制」同节奏）。
	const copied = signal("");
	const copy = (name: string) => {
		void Clipboard.writeText(name);
		copied.set(name);
		setTimeout(() => {
			// 中途又复制了别的就别把它清掉。
			if (copied() === name) copied.set("");
		}, 1600);
	};
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title={`全部字形（${ICON_NAMES.length}）`}>
				<View style={{ gap: space.x2 }}>
					<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x1 }}>
						<Each of={ICON_NAMES}>
							{(name) => (
								<IconCell
									name={name()}
									copied={() => copied() === name()}
									onPress={() => copy(name())}
								/>
							)}
						</Each>
					</View>
					<Text style={{ fontSize: text.sm.size, lineHeight: text.sm.line, color: color.mutedForeground }}>
						点任意一格复制图标名：`Icons` 的 `name` 就吃这一串。
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.x5 }}>
					{SIZE_STEPS.map((size) => (
						<View style={{ alignItems: "center", gap: space.x1 }}>
							<Icons name="sparkles" size={size} color={color.icon} />
							<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, fontFamily: MONO, color: color.mutedForeground }}>
								{`${size}px`}
							</Text>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="线宽">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.x5 }}>
					{WEIGHT_STEPS.map((weight) => (
						<View style={{ alignItems: "center", gap: space.x1 }}>
							<Icons name="sparkles" size={24} weight={weight} color={color.icon} />
							<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, fontFamily: MONO, color: color.mutedForeground }}>
								{`${weight}`}
							</Text>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x5 }}>
					<Icons name="circle-check" size={24} color={color.icon} />
					<Icons name="circle-check" size={24} color={color.iconMuted} />
					<Icons name="circle-check" size={24} color="#17c964" />
					<Icons name="circle-check" size={24} color="#f5a524" />
					<Icons name="circle-check" size={24} color="#ff383c" />
					<Icons name="circle-check" size={24} color="#0485f7" />
				</View>
			</DemoBlock>
		</View>
	);
}
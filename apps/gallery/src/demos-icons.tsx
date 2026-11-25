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
//
// 1908 格一律交给 `<List>`（原生虚拟化 + cell 回收）：只有视口附近的格子
// 真的挂载 / 有 `<Canvas>`，滚动时格子被复用（2026-11 性能优化，此前是一页
// 直接铺 1908 个 Canvas）。回收要求每格的显示内容都从 `item()` 现读，不能
// 把 item 先算成常量。

import { Clipboard, List, Text, View, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text, MONO } from "../../../shared/components/src/kit/tokens";
import { ICONS, type IconName } from "../../../shared/components/src/icons-data";
import { BRAND, type BrandName } from "../../../shared/components/src/icons-brand";
import { createIcons } from "../../../shared/components/src/icon-base";
import { DemoBlock } from "../../../shared/components/src/kit/kit";

/** 这页自己要**全量**表（app 别处用的 `Icons` 只是子集，见 `icons-used.ts`）：
 *  一份本地实例，只服务字形总表。 */
const AllIcons = createIcons(ICONS);

type AllName = IconName | BrandName;

/** 全部字形名（lucide + 品牌标，去重后按字母序）：面板里按名字扫最省事。 */
const ICON_NAMES = [...new Set([...Object.keys(ICONS), ...Object.keys(BRAND)])].sort() as AllName[];

/** 尺寸档 / 线宽档（`Icons` 的 `size` / `weight`）。 */
const SIZE_STEPS = [16, 20, 24, 32];
const WEIGHT_STEPS = [1.5, 2, 2.5];

/** 网格行高估算值（`List` 的原生虚拟化按它铺格子，只影响未测过的高度的初值，
 *  测过之后按真实高度走）。 */
const ICON_ROW_HEIGHT = 38;
/** 列数按窗口宽给一次（`numColumns` 挂载时定，之后不再变）。 */
const iconColumns = () => (windowSize().width >= 1200 ? 4 : windowSize().width >= 800 ? 3 : 2);
/** 网格自己的滚动框高度：让整页保持短，1908 格不进页面滚动区。 */
const listHeight = () => Math.max(320, Math.min(560, windowSize().height - 320));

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
					<List
						each={ICON_NAMES}
						keyExtractor={(name) => name}
						numColumns={iconColumns()}
						estimatedItemSize={ICON_ROW_HEIGHT}
						style={{ height: listHeight(), borderRadius: radius.lg }}
						contentStyle={{ gap: space.x0_5 }}
					>
						{(item) => (
							<Button
								onPress={() => copy(item())}
								accessibilityLabel={item()}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: space.x2,
									height: 32,
									paddingHorizontal: space.x2,
									borderRadius: radius.lg,
									backgroundColor: copied() === item() ? color.secondary : "transparent",
								}}
								hoverStyle={{ backgroundColor: color.accent }}
								activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
							>
								<AllIcons name={item()} size={18} color={color.icon} />
								<Text
									style={{
										numberOfLines: 1,
										flex: 1,
										fontSize: text.xs.size,
										lineHeight: text.xs.line,
										fontFamily: MONO,
										color: copied() === item() ? color.primary : color.mutedForeground,
									}}
								>
									{item()}
								</Text>
							</Button>
						)}
					</List>
					<Text style={{ fontSize: text.sm.size, lineHeight: text.sm.line, color: color.mutedForeground }}>
						点任意一格复制图标名：`Icons` 的 `name` 就吃这一串。
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.x5 }}>
					{SIZE_STEPS.map((size) => (
						<View style={{ alignItems: "center", gap: space.x1 }}>
							<AllIcons name="sparkles" size={size} color={color.icon} />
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
							<AllIcons name="sparkles" size={24} weight={weight} color={color.icon} />
							<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, fontFamily: MONO, color: color.mutedForeground }}>
								{`${weight}`}
							</Text>
						</View>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x5 }}>
					<AllIcons name="circle-check" size={24} color={color.icon} />
					<AllIcons name="circle-check" size={24} color={color.iconMuted} />
					<AllIcons name="circle-check" size={24} color="#17c964" />
					<AllIcons name="circle-check" size={24} color="#f5a524" />
					<AllIcons name="circle-check" size={24} color="#ff383c" />
					<AllIcons name="circle-check" size={24} color="#0485f7" />
				</View>
			</DemoBlock>
		</View>
	);
}
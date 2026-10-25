// 右栏：`On this page` + 赞助商跑马灯（截图右下）。
//
// 截图里这一页没有标题，所以目录区是一张「No Headings」的小卡片；
// 有标题的页面才会出现条目与左侧高亮块（`from-fd-primary/10` 的渐变）。

import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { color, layout, radius, space, text } from "./tokens";
import { Icon } from "./Icon";
import { type Section } from "./pages";
import { type GrabProps, grabbable } from "../../../shared/grab/grab";

/** `GrabProps`：grab 的 `ref` / `onLayout` 落到目录根视图（见 src/grab.tsx）。 */
export interface TocProps extends GrabProps {
	sections: () => Section[];
	/** 当前高亮的锚点 id（滚动时更新）。 */
	active: () => string;
	onJump: (id: string) => void;
}

const SPONSORS = [
	{ name: "General Translation", hue: "#0f766e" },
	{ name: "Ferry Health", hue: "#1d4ed8" },
	{ name: "assistant-ui", hue: "#7c3aed" },
	{ name: "Inkeep", hue: "#b45309" },
];

/** 目录里的一条（h2/h3 锚点）。`GrabProps` 由 grab 接管。 */
function TocItem(props: GrabProps & {
	section: Section;
	active: () => string;
	onJump: (id: string) => void;
}) {
	const selected = () => props.active() === props.section.id;
	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
			onPress={() => props.onJump(props.section.id)}
			accessibilityLabel={props.section.title}
			selected={selected()}
			style={{
				paddingVertical: space.x1,
				paddingRight: space.x2,
				paddingLeft: props.section.level === 3 ? space.x5 : space.x2,
				borderRadius: radius.md,
				backgroundColor: selected() ? "rgba(23,23,23,0.10)" : "transparent",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Text
				style={{
					fontSize: text.code.size,
					lineHeight: 20,
					color: selected() ? color.primary : color.mutedForeground,
				}}
			>
				{props.section.title}
			</Text>
		</Button>
	);
}

/** 底部的赞助商块（标题行 + 一排品牌）。 */
function Sponsors(props: GrabProps) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{ marginTop: "auto", gap: space.x2 }}
		>
			<Button
				accessibilityLabel="Sponsors"
				style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5, paddingVertical: space.x1 }}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}>
					Sponsors
				</Text>
				<Icon name="arrow-right" size={14} color={color.icon} />
			</Button>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x3 }}>
				<Each of={SPONSORS} key={(sponsor) => sponsor.name}>
					{(sponsor) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
							<View
								style={{
									width: 20,
									height: 20,
									borderRadius: radius.full,
									backgroundColor: sponsor().hue,
								}}
							/>
							<Text
								style={{ fontSize: text.xs.size, color: color.mutedForeground }}
								numberOfLines={1}
							>
								{sponsor().name}
							</Text>
						</View>
					)}
				</Each>
			</View>
		</View>
	);
}

// 就地包装：悬停即高亮、⌘C 复制（见 `shared/grab/grab.tsx`）。
const GrabbableTocItem = grabbable("TocItem", TocItem, "apps/components/src/Toc.tsx");
const GrabbableSponsors = grabbable("Sponsors", Sponsors, "apps/components/src/Toc.tsx");

export function Toc(props: TocProps) {
	const hasHeadings = () => props.sections().length > 0;

	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				width: layout.tocWidth - layout.tocInset,
				minHeight: 0,
				paddingTop: space.x8,
				gap: space.x1,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
				<Icon name="align-left" size={16} color={color.iconMuted} />
				<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>On this page</Text>
			</View>

			<View style={{ paddingVertical: space.x3, gap: space.x0_5 }}>
				<If when={!hasHeadings()}>
					<View
						style={{
							borderWidth: 1,
							borderColor: color.border,
							borderRadius: radius.lg,
							backgroundColor: color.card,
							padding: space.x3,
						}}
					>
						<Text style={{ fontSize: text.xs.size, lineHeight: text.xs.line, color: color.mutedForeground }}>
							No Headings
						</Text>
					</View>
				</If>
				<If when={hasHeadings()}>
					<View style={{ gap: space.x0_5 }}>
						{props.sections().map((section) => (
							<GrabbableTocItem
								section={section}
								active={props.active}
								onJump={props.onJump}
							/>
						))}
					</View>
				</If>
			</View>

			{/* 赞助商：标题行 + 静态跑马灯（截图里是横向滚动的一排） */}
			<GrabbableSponsors />
		</View>
	);
}

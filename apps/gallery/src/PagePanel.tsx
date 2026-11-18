// 中心列：面包屑顶栏 + 文档面板（rounded-2xl + border + shadow-sm）。
//
// 截图里的主面板：
//   顶栏（绝对定位，高 56，左侧面包屑）
//   滚动区：文档正文固定桌面宽 760（预览尺寸不缩文档，只缩活示例），居中
//     h1 1.75em/600
//     副标题 18pt 灰
//     操作行 + 分隔线
//     正文（16/28）
//     活示例（demos.tsx）：移动档换成条目的 `mobile` 演示，并放在手机宽度里
//     2 列链接卡片

import { Scroll, Text, View, type JSX } from "nsh";
import { color, layout, radius, shadow, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";
import { type DocPage } from "./pages";
import { type Preview } from "./nav";
import { Card, UIButton } from "./ui";
import { DemoSection, demoHasVariants } from "./demos";

/** 移动档活示例的栏宽（iPhone 16 Pro 逻辑宽 402pt）：只横向约束示例，文档不缩。 */
const MOBILE_PREVIEW_WIDTH = 402;

export interface PageProps {
	page: () => DocPage;
	/** 活示例 id：移动档优先用条目的 `mobile` 演示（m-*）。 */
	demoId: () => string;
	/** 面包屑的组名。 */
	group: () => string;
	copied: () => boolean;
	onCopy: () => void;
	onNavigate: (id: string) => void;
	/** 面板内容的左右内边距：面板宽减去桌面正文上限后居中分摊（至少 24）。 */
	contentInset?: () => number;
	/** 预览尺寸：只影响活示例的形态与顶栏标注，文档栏宽固定桌面档。 */
	viewport?: () => Preview;
}

/** 面包屑（组名 / 页名）。 */
function Breadcrumb(props: { group: () => string; page: () => DocPage }) {
	return (
		<View
			style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5, minWidth: 0 }}
		>
			<View
				style={{
					width: 16,
					height: 16,
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Icons name="wrench" size={14} color={color.iconMuted} />
			</View>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>{props.group()}</Text>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground, opacity: 0.5 }}>/</Text>
			<Text
				style={{ numberOfLines: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
			>
				{props.page().title}
			</Text>
		</View>
	);
}



function Cards(props: { page: () => DocPage; onNavigate: (id: string) => void; wide: () => boolean }) {
	const rows = () => {
		const cards = props.page().cards ?? [];
		const out: { title: string; description: string; target: string }[][] = [];
		if (props.wide()) {
			for (let i = 0; i < cards.length; i += 2) out.push(cards.slice(i, i + 2));
		} else {
			for (const card of cards) out.push([card]);
		}
		return out;
	};
	return (
		<View style={{ gap: space.x3 }}>
			{rows().map((row) => (
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					{row.map((card) => (
						<Card
							onPress={() => props.onNavigate(card.target)}
							style={{ flex: 1 }}
							gap={space.x1}
						>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.cardForeground }}>
								{card.title}
							</Text>
							<Text style={{ fontSize: text.sm.size, lineHeight: text.sm.line, color: color.mutedForeground }}>
								{card.description}
							</Text>
						</Card>
					))}
				</View>
			))}
		</View>
	);
}

/** 章节：正文里的 h2 / h3。 */
function Sections(props: { page: () => DocPage }) {
	return (
		<View style={{ gap: space.x6, paddingTop: space.x4 }}>
			{props.page().sections.map((section) => (
				<View style={{ gap: space.x3 }}>
					<Text
						style={{
							fontSize: section.level === 2 ? 24 : 20,
							fontWeight: "600",
							color: color.foreground,
						}}
					>
						{section.title}
					</Text>
					{(section.body ?? []).map((part) => (
						<Text
							style={{
								fontSize: text.prose.size,
								lineHeight: text.prose.line,
								color: color.prose,
							}}
						>
							{part.text}
						</Text>
					))}
					{(section.bullets ?? []).map((item) => (
						<View style={{ flexDirection: "row", gap: space.x2 }}>
							<Text
								style={{
									fontSize: text.prose.size,
									lineHeight: text.prose.line,
									color: color.prose,
								}}
							>
								•
							</Text>
							<Text
								style={{
									flex: 1,
									fontSize: text.prose.size,
									lineHeight: text.prose.line,
									color: color.prose,
								}}
							>
								{item}
							</Text>
						</View>
					))}
				</View>
			))}
			</View>
		);
}


export function PagePanel(props: PageProps) {
	const isMobile = () => (props.viewport?.() ?? "desktop") === "mobile";
	return (
		<View
			style={{
				flex: 1,
				minWidth: 0,
				minHeight: 0,
				marginVertical: layout.panelInset,
				marginLeft: 0,
				marginRight: layout.panelInset,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xxl,
				backgroundColor: color.background,
				boxShadow: shadow.sm,
				overflow: "hidden",
			}}
		>
			{/* 顶栏：绝对定位，渐变遮住滚动内容 */}
			<View
				style={{
					pointerEvents: "box-none",
					position: "absolute",
					left: 0,
					right: 0,
					top: 0,
					height: layout.headerHeight,
					zIndex: 10,
					flexDirection: "row",
					alignItems: "center",
					gap: space.x1_5,
					paddingLeft: space.x6,
					paddingRight: space.x4,
					backgroundImage: `linear-gradient(to bottom, ${color.background} 50%, ${color.backgroundFade})`,
				}}
			>
				<Breadcrumb group={props.group} page={props.page} />
				<View style={{ flex: 1 }} />
				{/* 当前预览尺寸（侧栏切；只换活示例，文档栏宽不变） */}
				<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
					{isMobile() ? "移动预览" : "桌面预览"}
				</Text>
			</View>

			{/* 滚动内容：顶部让开 56 */}
			<Scroll
				style={{ flex: 1 }}
				contentStyle={{
					flexDirection: "row",
					alignItems: "flex-start",
					paddingTop: layout.headerHeight + space.x6,
					paddingBottom: space.x8,
					paddingHorizontal: (props.contentInset ?? (() => space.x6))(),
				}}
			>
				<View
					style={{
						flex: 1,
						minWidth: 0,
						// 文档永远是桌面栏宽：预览尺寸不改文字 / 复制 / 介绍的排版，
						// 只把下面的活示例缩到手机宽度。
						maxWidth: layout.pageWidth,
						gap: space.x4,
					}}
				>
					<Text style={{ fontSize: 28, fontWeight: "600", color: color.foreground }}>
						{props.page().title}
					</Text>
					<If when={demoHasVariants(props.demoId())}>
						<Text
							style={{
								fontSize: text.lg.size,
								lineHeight: text.lg.line,
								color: color.mutedForeground,
							}}
						>
							{props.page().description}
						</Text>
					</If>

					{/* 操作行 */}
					<View
						style={{
							flexDirection: "row",
							flexWrap: "wrap",
							alignItems: "center",
							gap: space.x2,
							borderBottomWidth: 1,
							borderColor: color.border,
							paddingBottom: space.x6,
						}}
					>
						<UIButton
							tone="outline"
							size="sm"
							icon="copy"
							iconSize={14}
							label={props.copied() ? "已复制" : "复制"}
							onPress={props.onCopy}
						/>
					</View>

					<View
						style={{
							width: isMobile() ? MOBILE_PREVIEW_WIDTH : undefined,
							alignSelf: isMobile() ? "flex-start" : "stretch",
							minWidth: 0,
						}}
					>
						<DemoSection id={props.demoId} />
					</View>
					<Cards page={props.page} onNavigate={props.onNavigate} wide={() => layout.pageWidth > 0} />

					<Sections page={props.page} />
				</View>
			</Scroll>
		</View>
	);
}

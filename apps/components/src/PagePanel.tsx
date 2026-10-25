// 中间那一列：面包屑顶栏 + 文档面板（rounded-2xl + border + shadow-sm）。
//
// 截图里的主面板：
//   顶栏（绝对定位，高 56，左侧面包屑、右侧 Ask AI / GitHub / ⋯）
//   滚动区：页面宽 760，居中
//     h1 1.75em/600
//     副标题 18pt 灰
//     操作行 + 分隔线
//     正文（16/28）
//     包管理器标签 + 代码块（右上角复制）
//     2 列链接卡片
//     How is this guide?（上下边框 + 两个胶囊）
//     更新时间 + 上一页 / 下一页（rounded-2xl 卡片）

import { Scroll, Text, View, type JSX, type YNode } from "nsh";
import { Button, Tab, Tabs } from "nsh/base";
import { Clipboard } from "nsh/clipboard";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { Row } from "./ui";
import { type DocPage } from "./pages";
import { type GrabProps, grabbable } from "../../../shared/grab/grab";
import { GrabbableCard, GrabbableIconButton, GrabbableUIButton } from "./ui";

/** `GrabProps`：让 grab 的 `ref` / `onLayout` 能落到面板根视图（见 src/grab.tsx）。 */
export interface PageProps extends GrabProps {
	page: () => DocPage;
	/** 面包屑的组名。 */
	group: () => string;
	tabs: () => number;
	setTab: (index: number) => void;
	copied: () => boolean;
	onCopy: () => void;
	/** 反馈：`null` 未选。 */
	feedback: () => "good" | "bad" | null;
	onFeedback: (value: "good" | "bad") => void;
	onNavigate: (id: string) => void;
	onOpenSearch: () => void;
	/** 右侧目录：与正文同一个滚动区、同一个水平内边距计算（截图里 TOC 在面板内部）。 */
	toc?: import("nsh").JSX.Element;
	/** 是否显示目录（容器查询 `@max-5xl`）。 */
	showToc?: () => boolean;
	/** 面板内容的左右内边距：`max(24, (100% - 760 - 304) / 2)`。 */
	contentInset?: () => number;
	/** 正文滚动容器（目录跳转要用 `scrollTo`）。 */
	scrollRef?: (node: YNode | null) => void;
	/** 正文滚动位置（TOC 高亮用）。 */
	onScrollY?: (y: number) => void;
	/** 各锚点在内容坐标系里的偏移（`onLayout` 报上来）。 */
	onAnchors?: (anchors: Record<string, number>) => void;
}

/** 面包屑（组名 / 页名）。`GrabProps` 由 grab 接管。 */
function Breadcrumb(props: GrabProps & { group: () => string; page: () => DocPage }) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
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
				<Icon name="wrench" size={14} color={color.iconMuted} />
			</View>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>{props.group()}</Text>
			<Text style={{ fontSize: text.sm.size, color: "rgba(204,204,204,0.9)" }}>/</Text>
			<Text
				numberOfLines={1}
				style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
			>
				{props.page().title}
			</Text>
		</View>
	);
}

/** 顶栏右侧的操作组（Ask AI + GitHub + ⋯ 的胶囊壳）。 */
function HeaderActions(props: GrabProps & { onOpenSearch: () => void }) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x0_5,
				padding: space.x0_5,
				borderRadius: radius.lg,
				backgroundColor: color.background,
			}}
		>
			<Button
				onPress={props.onOpenSearch}
				accessibilityLabel="Ask AI"
				style={{
					height: 30,
					flexDirection: "row",
					alignItems: "center",
					gap: space.x1_5,
					paddingHorizontal: space.x2,
					borderRadius: radius.md,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Icon name="message-circle" size={16} color={color.iconMuted} />
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.mutedForeground }}>
					Ask AI
				</Text>
			</Button>
			<GrabbableIconButton name="github" iconSize={18} label="github" />
			<GrabbableIconButton name="ellipsis" iconSize={18} label="Options" onPress={props.onOpenSearch} />
		</View>
	);
}

/** 代码块：标签行（px-8，选中项主色下划线）+ 代码 + 右下角复制。
 *  根视图接 `ref` / `onLayout`（PageProps 里已带 GrabProps，包装在下方）。 */
function CodeTabs(props: PageProps) {
	const code = () => props.page().code;
	return (
		<If when={!!code()}>
			<View
				ref={props.ref}
				onLayout={props.onLayout}
				style={{
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.xl,
					overflow: "hidden",
					marginVertical: space.x4,
					backgroundColor: color.card,
				}}
			>
				<View
					style={{
						flexDirection: "row",
						paddingHorizontal: space.x2,
						overflow: "hidden",
					}}
				>
					<Tabs style={{ flexDirection: "row" }}>
						{(code()?.tabs ?? []).map((tab, index) => (
							<Tab
								selected={props.tabs() === index}
								onPress={() => props.setTab(index)}
								style={{
									position: "relative",
									paddingHorizontal: space.x2,
									paddingVertical: space.x1_5,
									justifyContent: "center",
								}}
							>
								<Text
									style={{
										fontSize: text.sm.size,
										fontWeight: "500",
										color: props.tabs() === index ? color.primary : color.mutedForeground,
									}}
								>
									{tab.label}
								</Text>
								{/* 选中态下划线：`absolute inset-x-2 bottom-0 h-px` */}
								<If when={props.tabs() === index}>
									<View
										style={{
											position: "absolute",
											left: space.x2,
											right: space.x2,
											bottom: 0,
											height: 1,
											backgroundColor: color.primary,
										}}
									/>
								</If>
							</Tab>
						))}
					</Tabs>
				</View>

				{/* 代码区：bg-fd-secondary，右上角复制 */}
				<View
					style={{
						position: "relative",
						backgroundColor: color.secondary,
						borderTopWidth: 1,
						borderTopColor: color.border,
					}}
				>
					<Scroll horizontal style={{ maxHeight: 600 }}>
						<View style={{ paddingVertical: space.x3_5, paddingHorizontal: space.x4 }}>
							{/* 代码行：按 shiki 的 token 分段着色（纯色，不做背景高亮） */}
							<View style={{ flexDirection: "row", flexWrap: "wrap" }}>
								<Each
									of={
										(code()?.tabs[props.tabs()] ?? code()?.tabs[0])?.tokens ?? [
											{
												text:
													(code()?.tabs[props.tabs()] ?? code()?.tabs[0])?.code ?? "",
												color: "#4c4f69",
											},
										]
									}
									key={(part) => part.text}
								>
									{(part) => (
										<Text
											style={{
												fontSize: text.code.size,
												lineHeight: text.code.line,
												fontFamily: "monospace",
												color: part().color,
											}}
										>
											{part().text}
										</Text>
									)}
								</Each>
							</View>
						</View>
					</Scroll>
					<View style={{ position: "absolute", top: space.x2, right: space.x2 }}>
						<GrabbableIconButton
							name="clipboard"
							size={28}
							iconSize={16}
							label={props.copied() ? "Copied" : "Copy Text"}
							color={props.copied() ? color.icon : color.iconMuted}
							onPress={() => {
								void Clipboard.writeText(
									(code()?.tabs[props.tabs()] ?? code()?.tabs[0])?.code ?? "",
								);
								props.onCopy();
							}}
						/>
					</View>
				</View>
			</View>
		</If>
	);
}

/** 导语段（可带内联链接）。空 lead 时 If 不渲染、ref 不挂——该项自然抓不到。 */
function Lead(props: GrabProps & { page: () => DocPage; onNavigate: (id: string) => void }) {
	return (
		<If when={(props.page().lead?.length ?? 0) > 0}>
			<Text
				ref={props.ref}
				onLayout={props.onLayout}
				style={{ fontSize: text.prose.size, lineHeight: text.prose.line, color: color.prose }}
			>
				{(props.page().lead ?? []).map((part) => (
					<If when={part.kind === "link"} else={<Text>{part.text}</Text>}>
						<Text
							onPress={() => props.onNavigate(part.kind === "link" ? part.target : "")}
							style={{
								fontSize: text.prose.size,
								lineHeight: text.prose.line,
								color: color.foreground,
								textDecorationLine: "underline",
							}}
						>
							{part.text}
						</Text>
					</If>
				))}
			</Text>
		</If>
	);
}

function Cards(props: GrabProps & { page: () => DocPage; onNavigate: (id: string) => void; wide: () => boolean }) {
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
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{ gap: space.x3 }}
		>
			{rows().map((row) => (
				<View style={{ flexDirection: "row", gap: space.x3 }}>
					{row.map((card) => (
						<GrabbableCard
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
						</GrabbableCard>
					))}
				</View>
			))}
		</View>
	);
}

/** 「How is this guide?」—— 上下边框 + 两个胶囊按钮。 */
function Feedback(props: GrabProps & {
	value: () => "good" | "bad" | null;
	onPick: (value: "good" | "bad") => void;
}) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				borderTopWidth: 1,
				borderBottomWidth: 1,
				borderColor: color.border,
				paddingVertical: space.x3,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
				<Text
					style={{
						paddingRight: space.x2,
						fontSize: text.sm.size,
						fontWeight: "500",
						color: color.foreground,
					}}
				>
					How is this guide?
				</Text>
				{(["good", "bad"] as const).map((value) => (
					<Button
						onPress={() => props.onPick(value)}
						selected={props.value() === value}
						accessibilityLabel={value === "good" ? "Good" : "Bad"}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							paddingHorizontal: space.x3,
							paddingVertical: space.x2,
							borderWidth: 1,
							borderColor: color.border,
							borderRadius: radius.full,
							backgroundColor:
								props.value() === value ? color.secondary : "transparent",
						}}
						hoverStyle={{ backgroundColor: color.accent }}
						activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
					>
						<Icon
							name={value === "good" ? "thumbs-up" : "thumbs-down"}
							size={16}
							color={props.value() === value ? color.icon : color.iconMuted}
						/>
						<Text
							style={{
								fontSize: text.sm.size,
								fontWeight: "500",
								color: props.value() === value ? color.foreground : color.mutedForeground,
							}}
						>
							{value === "good" ? "Good" : "Bad"}
						</Text>
					</Button>
				))}
			</View>
		</View>
	);
}

/**
 * 章节：正文里的 h2 / h3。
 *
 * `onLayout` 给的 `origin.y` 是**相对父级**的，所以按顺序累加，得到内容坐标系里
 * 的偏移再报给外层（TOC 的高亮与跳转都用它）。
 * 累加表放在组件内部（不是模块级），换页与多实例互不污染。
 */
function Sections(props: GrabProps & {
	page: () => DocPage;
	onAnchors?: (anchors: Record<string, number>) => void;
}) {
	const tops: Record<string, number> = {};

	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{ gap: space.x6, paddingTop: space.x4 }}
		>
			{props.page().sections.map((section, index) => (
				<View
					style={{ gap: space.x3 }}
					onLayout={(bounds) => {
						const earlier = props.page().sections
							.slice(0, index)
							.reduce((sum, item) => sum + (tops[item.id] ?? 0), 0);
						tops[section.id] = earlier + bounds.origin.y;
						props.onAnchors?.({ ...tops });
					}}
				>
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

/** 上一页 / 下一页：`rounded-2xl` 两列。 */
function PageNav(props: GrabProps & {
	page: () => DocPage;
	onNavigate: (id: string) => void;
}) {
	const box = (
		labelOf: string,
		title: string,
		icon: string,
		target: string,
		end: boolean,
	) => (
		<Button
			onPress={() => props.onNavigate(target)}
			accessibilityLabel={`${labelOf} ${title}`}
			style={{
				flex: 1,
				gap: space.x1,
				padding: space.x4,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xxl,
				alignItems: end ? "flex-end" : "flex-start",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
			activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
		>
			<Row gap={space.x1_5}>
				<Icon name={icon} size={14} color={color.iconMuted} />
				<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>{labelOf}</Text>
			</Row>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}>
				{title}
			</Text>
		</Button>
	);

	const prev = () => props.page().prev;
	const next = () => props.page().next;

	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{ flexDirection: "row", gap: space.x3, marginTop: space.x8 }}
		>
			<If when={!!prev()}>
				{box("Previous Page", prev()?.label ?? "", "arrow-left", prev()?.target ?? "", false)}
			</If>
			<If when={!prev()}>
				<View style={{ flex: 1 }} />
			</If>
			<If when={!!next()}>
				{box("Next Page", next()?.label ?? "", "arrow-right", next()?.target ?? "", true)}
			</If>
		</View>
	);
}

// 就地包装（内部组件不导出，包装写在旁边）：悬停即高亮、⌘C 复制，
// 见 `shared/grab/grab.tsx`。名字与组件定义一致，按名可 grep。
const GrabbableBreadcrumb = grabbable("Breadcrumb", Breadcrumb, "apps/components/src/PagePanel.tsx");
const GrabbableHeaderActions = grabbable("HeaderActions", HeaderActions, "apps/components/src/PagePanel.tsx");
const GrabbableCodeTabs = grabbable("CodeTabs", CodeTabs, "apps/components/src/PagePanel.tsx");
const GrabbableLead = grabbable("Lead", Lead, "apps/components/src/PagePanel.tsx");
const GrabbableCards = grabbable("Cards", Cards, "apps/components/src/PagePanel.tsx");
const GrabbableFeedback = grabbable("Feedback", Feedback, "apps/components/src/PagePanel.tsx");
const GrabbableSections = grabbable("Sections", Sections, "apps/components/src/PagePanel.tsx");
const GrabbablePageNav = grabbable("PageNav", PageNav, "apps/components/src/PagePanel.tsx");

export function PagePanel(props: PageProps) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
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
				pointerEvents="box-none"
				style={{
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
					backgroundImage:
						"linear-gradient(to bottom, #f5f5f5 50%, rgba(245,245,245,0))",
				}}
			>
				<GrabbableBreadcrumb group={props.group} page={props.page} />
				<View style={{ flex: 1 }} />
				<GrabbableHeaderActions onOpenSearch={props.onOpenSearch} />
			</View>

			{/* 滚动内容：顶部让开 56；正文与目录同属这一层（截图即如此） */}
			<Scroll
				style={{ flex: 1 }}
				ref={(node) => props.scrollRef?.(node)}
				scrollEventThrottle={16}
				onScroll={(event) => props.onScrollY?.(event.offset.y)}
				contentStyle={{
					flexDirection: "row",
					alignItems: "flex-start",
					paddingTop: layout.headerHeight + space.x6,
					paddingBottom: space.x8,
					paddingHorizontal: (props.contentInset ?? (() => space.x6))(),
				}}
			>
				<View style={{ flex: 1, minWidth: 0, maxWidth: layout.pageWidth, gap: space.x4 }}>
					<Text style={{ fontSize: 28, fontWeight: "600", color: color.foreground }}>
						{props.page().title}
					</Text>
					<Text
						style={{
							fontSize: text.lg.size,
							lineHeight: text.lg.line,
							color: color.mutedForeground,
						}}
					>
						{props.page().description}
					</Text>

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
						<GrabbableUIButton
							tone="outline"
							size="sm"
							icon="copy"
							iconSize={14}
							label={props.copied() ? "Copied" : "Copy Markdown"}
							onPress={props.onCopy}
						/>
						<GrabbableUIButton
							tone="outline"
							size="sm"
							icon="chevron-down"
							iconSize={14}
							label="Open"
						/>
					</View>

					<GrabbableLead page={props.page} onNavigate={props.onNavigate} />
					<GrabbableCodeTabs {...props} />
					<GrabbableCards page={props.page} onNavigate={props.onNavigate} wide={() => layout.pageWidth > 0} />

					{/* 章节：`onLayout` 报「内容坐标系里的 y」，TOC 据此高亮与跳转 */}
					<GrabbableSections page={props.page} onAnchors={props.onAnchors} />

					<View style={{ marginTop: space.x4 }}>
						<GrabbableFeedback value={props.feedback} onPick={props.onFeedback} />
					</View>

					<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
						{`Last updated on ${props.page().updated ?? "2026/10/22"}`}
					</Text>

					<GrabbablePageNav page={props.page} onNavigate={props.onNavigate} />
				</View>
				<If when={(props.showToc ?? (() => false))()}>
					<View style={{ marginLeft: "auto" }}>{props.toc}</View>
				</If>
			</Scroll>
		</View>
	);
}

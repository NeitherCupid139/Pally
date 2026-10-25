// 中间那一列：面包屑顶栏 + 文档面板（rounded-2xl + border + shadow-sm）。
//
// 截图里的主面板：
//   顶栏（绝对定位，高 56，左侧面包屑）
//   滚动区：页面宽 760，居中
//     h1 1.75em/600
//     副标题 18pt 灰
//     操作行 + 分隔线
//     正文（16/28）
//     包管理器标签 + 代码块（右上角复制）
//     2 列链接卡片

import { Scroll, Text, View, type JSX } from "nsh";
import { Button, Tab, Tabs } from "nsh/base";
import { Clipboard } from "nsh/clipboard";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { type DocPage } from "./pages";
import { Card, IconButton, UIButton } from "./ui";
import { DemoSection } from "./demos";

export interface PageProps {
	page: () => DocPage;
	/** 面包屑的组名。 */
	group: () => string;
	tabs: () => number;
	setTab: (index: number) => void;
	copied: () => boolean;
	onCopy: () => void;
	onNavigate: (id: string) => void;
	/** 面板内容的左右内边距：面板宽减去正文上限 760 后居中分摊（至少 24）。 */
	contentInset?: () => number;
	/** 双形态组件的形态（0=桌面 / 1=移动）；showVariant()（有 m-* 移动页）为真才显示切换 tab。 */
	variant?: () => number;
	onVariant?: (variant: number) => void;
	showVariant?: () => boolean;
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

/**
 * 双形态组件（如 Button）页面右上角的「桌面 / 移动」切换 tab。自绘分段钮
 * （触发钮与条目全是 `Button.onPress`，与侧栏分类选择器同一套已验证机制）；
 * 形态是**静态双树 + `<If>` 切换**——写在 style 属性里的派生样式会被
 * 「组件体只跑一次」冻结，不把动态值写进属性（见 SwitchDemo 的同一教训）。
 * 移动 / 桌面专属组件页没有这个 tab。
 */
function VariantTabs(props: { active: "desktop" | "mobile"; onVariant: (v: number) => void }) {
	const seg = (label: string, active: boolean, onPress: () => void) => (
		<Button
			onPress={onPress}
			accessibilityLabel={label}
			style={{
				paddingHorizontal: space.x3,
				paddingVertical: space.x0_5 + 1,
				borderWidth: 1,
				borderColor: active ? color.border : "transparent",
				borderRadius: radius.md,
				backgroundColor: active ? color.popover : "transparent",
			}}
		>
			<Text
				style={{
					fontSize: text.xs.size,
					fontWeight: active ? "500" : "400",
					color: active ? color.foreground : color.mutedForeground,
				}}
			>
				{label}
			</Text>
		</Button>
	);
	return (
		<View
			style={{
				flexDirection: "row",
				gap: 2,
				padding: 2,
				borderRadius: radius.lg,
				backgroundColor: "rgba(23,23,23,0.06)",
			}}
		>
			{seg("桌面", props.active === "desktop", () => props.onVariant(0))}
			{seg("移动", props.active === "mobile", () => props.onVariant(1))}
		</View>
	);
}

/** 代码块：标签行（px-8，选中项主色下划线）+ 代码 + 右下角复制。 */
function CodeTabs(props: PageProps) {
	const code = () => props.page().code;
	return (
		<If when={!!code()}>
			<View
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
						<IconButton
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

/** 导语段（可带内联链接）。空 lead 时 If 不渲染。 */
function Lead(props: { page: () => DocPage; onNavigate: (id: string) => void }) {
	return (
		<If when={(props.page().lead?.length ?? 0) > 0}>
			<Text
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
				<Breadcrumb group={props.group} page={props.page} />
				<View style={{ flex: 1 }} />
				{/* 双形态组件的 桌面 / 移动 tab（右上角；专属组件页与 Native 档不显示） */}
				<If when={props.showVariant?.() ?? false}>
					<If
						when={props.variant?.() === 1}
						else={
							<VariantTabs active="desktop" onVariant={props.onVariant ?? (() => {})} />
						}
					>
						<VariantTabs active="mobile" onVariant={props.onVariant ?? (() => {})} />
					</If>
				</If>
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
						<UIButton
							tone="outline"
							size="sm"
							icon="copy"
							iconSize={14}
							label={props.copied() ? "已复制" : "复制"}
							onPress={props.onCopy}
						/>
					</View>

					<Lead page={props.page} onNavigate={props.onNavigate} />
					<DemoSection id={() => props.page().id} />
					<CodeTabs {...props} />
					<Cards page={props.page} onNavigate={props.onNavigate} wide={() => layout.pageWidth > 0} />

					<Sections page={props.page} />
				</View>
			</Scroll>
		</View>
	);
}

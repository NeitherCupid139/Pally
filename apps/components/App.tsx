// Pally 组件画廊（Layer 3 · 液态玻璃外壳）
//
// 一屏看清：有哪些玻璃外壳组件、各自在哪一层、此刻走原生还是 TSX。
// 背景特意用彩色渐变——玻璃要有东西可「透」，否则看不出材质差异。

import { mount, Scroll, signal, Text, View, type JSX } from "nsh";
import { SafeAreaView } from "nsh/base";
import {
	colors,
	ComponentsCapabilityView,
	font,
	GlassBar,
	GlassButton,
	GlassMenu,
	GlassPanel,
	GlassPopover,
	GlassSearchField,
	GlassSegmentedControl,
	GlassSheet,
	GlassSidebar,
	GlassSurface,
	hasNative,
	layer1,
	layer2,
	layer3,
	nativeNames,
	nativeReady,
	radii,
	space,
	Toolbar,
} from "../../shared/components/src";

const WALLPAPER =
	"linear-gradient(135deg, #FF9A9E 0%, #C4A0F5 42%, #84FAB0 100%)";

function Chip(props: {
	children: JSX.Element | string;
	tone?: "native" | "fallback";
}) {
	const tone = () => props.tone ?? "fallback";
	return (
		<View
			style={{
				height: 22,
				paddingHorizontal: space.x2,
				borderRadius: radii.pill,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor:
					tone() === "native" ? "rgba(52,199,89,0.18)" : "rgba(0,0,0,0.06)",
			}}
		>
			<Text
				style={{
					fontSize: 11,
					fontWeight: "600",
					color: tone() === "native" ? "#1F7A3E" : colors.secondaryLabel,
				}}
			>
				{props.children}
			</Text>
		</View>
	);
}

function Section(props: {
	title: string;
	hint?: string;
	children: JSX.Element | JSX.Element[];
}) {
	return (
		<View style={{ gap: space.x3 }}>
			<View style={{ gap: 2 }}>
				<Text
					style={{
						fontSize: font.headline,
						fontWeight: "700",
						color: "#FFFFFF",
					}}
				>
					{props.title}
				</Text>
				<If when={!!props.hint}>
					<Text
						style={{ fontSize: font.caption, color: "rgba(255,255,255,0.75)" }}
					>
						{props.hint}
					</Text>
				</If>
			</View>
			{props.children}
		</View>
	);
}

function Head(props: { name: string; nativeName?: string }) {
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
			<Text
				style={{
					fontSize: font.callout,
					fontWeight: "600",
					color: colors.label,
				}}
			>
				{props.name}
			</Text>
			<If
				when={!!props.nativeName && hasNative(props.nativeName!)}
				else={<Chip>TSX 兜底</Chip>}
			>
				<Chip tone="native">原生</Chip>
			</If>
		</View>
	);
}

function Swatch(props: { label: string }) {
	return (
		<View
			style={{
				position: "relative",
				flex: 1,
				height: 76,
				borderRadius: radii.lg,
				overflow: "hidden",
			}}
		>
			<GlassSurface
				radius={radii.lg}
				variant={
					props.label === "dark"
						? "dark"
						: props.label === "clear"
							? "clear"
							: "regular"
				}
			/>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
				<Text
					style={{
						fontSize: font.caption,
						fontWeight: "600",
						color: props.label === "dark" ? "#FFFFFF" : colors.label,
					}}
				>
					{props.label}
				</Text>
			</View>
		</View>
	);
}

function App() {
	const segment = signal(0);
	const search = signal("");
	const sheetOpen = signal(false);
	const menuOpen = signal(false);

	return (
		<View style={{ flex: 1 }}>
			<ComponentsCapabilityView />

			{/* 彩色壁纸：玻璃材质的对照物 */}
			<View
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					right: 0,
					bottom: 0,
					backgroundImage: WALLPAPER,
				}}
			/>

			<SafeAreaView class="flex-1">
				<Toolbar
					title="液态玻璃"
					trailing={
						<GlassButton symbol="plus" label="新建" size={34}>
							<Text style={{ fontSize: 17, color: colors.label }}>＋</Text>
						</GlassButton>
					}
				>
					<GlassButton symbol="slider.horizontal.3" label="设置" size={34}>
						<Text style={{ fontSize: 15, color: colors.label }}>☰</Text>
					</GlassButton>
				</Toolbar>

				<Scroll style={{ flex: 1 }}>
					<View style={{ padding: space.x4, gap: space.x5, maxWidth: 760 }}>
						{/* 原生状态 */}
						<GlassPanel gap={space.x2}>
							<Text
								style={{
									fontSize: font.callout,
									fontWeight: "600",
									color: colors.label,
								}}
							>
								原生材质
							</Text>
							<If
								when={nativeReady()}
								else={
									<Text
										style={{
											fontSize: font.caption,
											color: colors.tertiaryLabel,
										}}
									>
										宿主未注册原生组件（dev host / Web / 老系统）：全部走 TSX
										玻璃近似。
									</Text>
								}
							>
								<Text
									style={{
										fontSize: font.caption,
										color: colors.secondaryLabel,
									}}
								>
									已注册 {nativeNames().length} 个：
									{nativeNames().join(" · ") || "—"}
								</Text>
							</If>
						</GlassPanel>

						{/* GlassSurface */}
						<Section
							title="GlassSurface"
							hint="玻璃材质底：regular / clear / dark"
						>
							<GlassPanel>
								<Head name="GlassSurface" nativeName="PallyGlassSurface" />
								<View style={{ flexDirection: "row", gap: space.x2 }}>
									<Swatch label="regular" />
									<Swatch label="clear" />
									<Swatch label="dark" />
								</View>
							</GlassPanel>
						</Section>

						{/* GlassButton */}
						<Section
							title="GlassButton"
							hint="系统液态玻璃按钮；图标按钮走 SF Symbol"
						>
							<GlassPanel>
								<Head name="GlassButton" nativeName="PallyGlassButton" />
								<View
									style={{
										flexDirection: "row",
										flexWrap: "wrap",
										gap: space.x2,
									}}
								>
									<GlassButton symbol="plus" label="新建">
										<Text style={{ fontSize: 17, color: colors.label }}>
											＋
										</Text>
									</GlassButton>
									<GlassButton symbol="ellipsis" label="更多" variant="clear">
										<Text style={{ fontSize: 16, color: colors.label }}>⋯</Text>
									</GlassButton>
									<GlassButton
										symbol="arrow.up"
										label="发送"
										variant="prominent"
									>
										<Text style={{ fontSize: 15, color: "#FFFFFF" }}>↑</Text>
									</GlassButton>
									<GlassButton label="带文字" text="完成" symbol="checkmark">
										<Text style={{ fontSize: 14, color: colors.label }}>✓</Text>
									</GlassButton>
								</View>
							</GlassPanel>
						</Section>

						{/* Segmented + Search */}
						<Section title="GlassSegmentedControl · GlassSearchField">
							<GlassPanel gap={space.x3}>
								<Head
									name="GlassSegmentedControl"
									nativeName="PallyGlassSegmented"
								/>
								<GlassSegmentedControl
									options={["概览", "任务", "设置"]}
									value={segment()}
									onChange={segment.set}
									label="分区"
								/>
								<View
									style={{ height: 1, backgroundColor: colors.separator }}
								/>
								<Head name="GlassSearchField" nativeName="PallySearchField" />
								<GlassSearchField
									value={search()}
									placeholder="搜索组件…"
									onChange={search.set}
								/>
							</GlassPanel>
						</Section>

						{/* GlassBar */}
						<Section title="GlassBar" hint="悬浮动作条">
							<GlassBar
								style={{ alignSelf: "flex-start", paddingHorizontal: space.x2 }}
							>
								<GlassButton symbol="chevron.backward" label="后退" size={32}>
									<Text style={{ fontSize: 14, color: colors.label }}>‹</Text>
								</GlassButton>
								<GlassButton symbol="chevron.forward" label="前进" size={32}>
									<Text style={{ fontSize: 14, color: colors.label }}>›</Text>
								</GlassButton>
								<GlassButton
									symbol="square.and.arrow.up"
									label="分享"
									size={32}
								>
									<Text style={{ fontSize: 14, color: colors.label }}>↗</Text>
								</GlassButton>
							</GlassBar>
						</Section>

						{/* GlassPanel / GlassSidebar */}
						<Section
							title="GlassPanel · GlassSidebar"
							hint="侧栏用 macOS 的 sidebar 材质"
						>
							<View
								style={{
									position: "relative",
									height: 220,
									borderRadius: radii.xl,
									overflow: "hidden",
									flexDirection: "row",
								}}
							>
								<GlassSurface radius={radii.xl} />
								<GlassSidebar width={168}>
									<View
										style={{
											paddingHorizontal: space.x3,
											paddingVertical: space.x2,
										}}
									>
										<Text
											style={{
												fontSize: font.callout,
												fontWeight: "600",
												color: colors.label,
											}}
										>
											Sidebar
										</Text>
									</View>
									<View
										style={{
											paddingHorizontal: space.x3,
											paddingVertical: space.x2,
											borderRadius: radii.sm,
											backgroundColor: "rgba(255,255,255,0.5)",
										}}
									>
										<Text
											style={{ fontSize: font.caption, color: colors.label }}
										>
											选中项
										</Text>
									</View>
									<View
										style={{
											paddingHorizontal: space.x3,
											paddingVertical: space.x2,
										}}
									>
										<Text
											style={{
												fontSize: font.caption,
												color: colors.secondaryLabel,
											}}
										>
											另一项
										</Text>
									</View>
								</GlassSidebar>
								<View style={{ flex: 1, padding: space.x4, gap: space.x2 }}>
									<Text
										style={{
											fontSize: font.headline,
											fontWeight: "600",
											color: colors.label,
										}}
									>
										内容区
									</Text>
									<Text
										style={{
											fontSize: font.callout,
											color: colors.secondaryLabel,
										}}
									>
										侧栏材质由 PallySidebar 提供；内容仍是普通 TSX。
									</Text>
								</View>
							</View>
						</Section>

						{/* Popover / Menu / Sheet */}
						<Section
							title="GlassPopover · GlassMenu · GlassSheet"
							hint="浮层行为来自 nsh/base"
						>
							<GlassPanel gap={space.x3}>
								<View
									style={{
										flexDirection: "row",
										flexWrap: "wrap",
										gap: space.x2,
									}}
								>
									<GlassPopover
										trigger={
											<GlassButton label="打开浮层" text="浮层">
												<Text style={{ fontSize: 14, color: colors.label }}>
													▢
												</Text>
											</GlassButton>
										}
									>
										<View style={{ gap: space.x1, width: 200 }}>
											<Text
												style={{
													fontSize: font.callout,
													fontWeight: "600",
													color: colors.label,
												}}
											>
												玻璃浮层
											</Text>
											<Text
												style={{
													fontSize: font.caption,
													color: colors.secondaryLabel,
												}}
											>
												定位与外部关闭由 Popover 负责。
											</Text>
										</View>
									</GlassPopover>

									<GlassMenu
										open={menuOpen()}
										onOpenChange={(open) => menuOpen.set(open)}
										trigger={
											<GlassButton label="打开菜单" text="菜单">
												<Text style={{ fontSize: 14, color: colors.label }}>
													≡
												</Text>
											</GlassButton>
										}
										items={[
											{ label: "新建窗口" },
											{ label: "导出…" },
											{ label: "删除", disabled: true },
										]}
									/>

									<GlassButton
										label="打开面板"
										text="Sheet"
										onPress={() => sheetOpen.set(true)}
									>
										<Text style={{ fontSize: 14, color: colors.label }}>▤</Text>
									</GlassButton>
								</View>
							</GlassPanel>
						</Section>

						{/* 清单 */}
						<Section title="组件清单" hint="层 3 的每个条目都标了原生名">
							<GlassPanel gap={space.x2}>
								{layer3.map((item) => (
									<View
										style={{
											flexDirection: "row",
											alignItems: "center",
											justifyContent: "space-between",
											gap: space.x2,
										}}
									>
										<View style={{ flex: 1, gap: 1 }}>
											<Text
												style={{ fontSize: font.callout, color: colors.label }}
											>
												{item.name}
											</Text>
											<Text
												style={{
													fontSize: font.caption,
													color: colors.tertiaryLabel,
												}}
											>
												{item.description}
											</Text>
										</View>
										<If
											when={
												item.nativeName ? hasNative(item.nativeName) : false
											}
											else={<Chip>{item.nativeName ? "TSX" : "组合"}</Chip>}
										>
											<Chip tone="native">原生</Chip>
										</If>
									</View>
								))}
							</GlassPanel>
						</Section>

						<Section title="层 2 · nsh/base" hint="有行为、无外观">
							<GlassPanel>
								<Text
									style={{
										fontSize: font.caption,
										color: colors.secondaryLabel,
										lineHeight: 20,
									}}
								>
									{layer2.join(" · ")}
								</Text>
							</GlassPanel>
						</Section>

						<Section title="层 1 · nsh primitives" hint="只有布局与绘制">
							<GlassPanel>
								<Text
									style={{
										fontSize: font.caption,
										color: colors.secondaryLabel,
										lineHeight: 20,
									}}
								>
									{layer1.join(" · ")}
								</Text>
							</GlassPanel>
						</Section>

						<View style={{ height: space.x8 }} />
					</View>
				</Scroll>

				<GlassSheet open={sheetOpen()} onClose={() => sheetOpen.set(false)}>
					<Text
						style={{
							fontSize: font.headline,
							fontWeight: "700",
							color: colors.label,
						}}
					>
						玻璃面板
					</Text>
					<Text
						style={{ fontSize: font.callout, color: colors.secondaryLabel }}
					>
						滑入/滑出、遮罩与 Escape 来自 nsh/base 的 Sheet；外观是玻璃。
					</Text>
					<GlassButton
						label="完成"
						text="完成"
						onPress={() => sheetOpen.set(false)}
					>
						<Text style={{ fontSize: 14, color: colors.label }}>✓</Text>
					</GlassButton>
				</GlassSheet>
			</SafeAreaView>
		</View>
	);
}

mount(App);

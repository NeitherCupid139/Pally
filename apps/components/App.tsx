// Pally 组件画廊 —— 三来源模型
//
// 回答一个问题：**这个组件到底是谁做的？**
// 不是「像不像苹果」，而是「是不是苹果的那一个」。
//
//   左栏：按来源分组 —— 宿主原生 / NSH Base UI / NSH 原语 / 本项目封装
//   右栏：选中项的实时演示 + 真源位置 + 换平台会怎样
//
// 背景用彩色渐变：玻璃要有东西可「透」，否则看不出材质。

import { mount, Scroll, signal, Text, View, type JSX } from "nsh";
import {
	AlertDialog,
	Button,
	Checkbox,
	Dialog,
	Menu,
	MenuItem,
	MenuSeparator,
	NavPage,
	NavStack,
	Popover,
	Radio,
	RadioGroup,
	SafeAreaView,
	Sheet,
	Submenu,
	Switch,
	Tab,
	Tabs,
	createNavStack,
} from "nsh/base";
import {
	baseComponents,
	colors,
	ComponentsCapabilityView,
	font,
	GlassPanel,
	GlassSearchField,
	GlassSegmentedControl,
	GlassSidebar,
	GlassSurface,
	GlassSwitch,
	hasNative,
	hostComponents,
	layer3,
	nativeNames,
	nativeReady,
	primitives,
	radii,
	SOURCE_LABEL,
	space,
	sources,
	TONE,
	Toolbar,
	type Source,
} from "../../shared/components/src";

const WALLPAPER = "linear-gradient(135deg, #FF9A9E 0%, #C4A0F5 42%, #84FAB0 100%)";

type Selection =
	| { kind: "source"; id: Source }
	| { kind: "host"; name: string }
	| { kind: "base"; name: string }
	| { kind: "primitive"; name: string }
	| { kind: "layer3"; name: string };

// ---------------------------------------------------------------------------
// 通用小件
// ---------------------------------------------------------------------------

function Badge(props: { children: JSX.Element | string; tone?: Source | "ok" | "off" }) {
	const style = () => {
		const t = props.tone;
		if (t === "ok") return { bg: "rgba(52,199,89,0.20)", fg: "#1B7A38" };
		if (t === "off") return { bg: "rgba(255,59,48,0.16)", fg: "#B3261E" };
		if (t) return { bg: `${TONE[t]}22`, fg: TONE[t] };
		return { bg: "rgba(0,0,0,0.07)", fg: "rgba(0,0,0,0.55)" };
	};
	return (
		<View
			style={{
				height: 20,
				paddingHorizontal: 7,
				borderRadius: 6,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: style().bg,
			}}
		>
			<Text style={{ fontSize: 11, fontWeight: "600", color: style().fg }}>
				{props.children}
			</Text>
		</View>
	);
}

function KV(props: { label: string; mono?: boolean; children: JSX.Element | string }) {
	return (
		<View style={{ gap: 2 }}>
			<Text style={{ fontSize: 11, fontWeight: "600", color: colors.tertiaryLabel }}>
				{props.label}
			</Text>
			<Text
				style={{
					fontSize: 12.5,
					lineHeight: 19,
					color: colors.secondaryLabel,
					fontFamily: props.mono === false ? undefined : "monospace",
				}}
			>
				{props.children}
			</Text>
		</View>
	);
}

function Cell(props: { label: string; children: JSX.Element | JSX.Element[] }) {
	return (
		<View style={{ gap: space.x2 }}>
			<Text style={{ fontSize: 11, fontWeight: "600", color: colors.tertiaryLabel }}>
				{props.label}
			</Text>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					flexWrap: "wrap",
					gap: space.x2,
					minHeight: 44,
				}}
			>
				{props.children}
			</View>
		</View>
	);
}

function SmallButton(props: { label: string; onPress: () => void }) {
	return (
		<View
			role="button"
			onPress={props.onPress}
			style={{
				height: 30,
				paddingHorizontal: 12,
				borderRadius: radii.sm,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: "rgba(0,0,0,0.08)",
			}}
		>
			<Text style={{ fontSize: font.callout }}>{props.label}</Text>
		</View>
	);
}

const POPUP = {
	backgroundColor: "#FFFFFF",
	borderRadius: radii.lg,
	borderWidth: 1,
	borderColor: "rgba(0,0,0,0.1)",
	boxShadow: "0 10px 30px -8px rgba(0,0,0,0.28)",
};

// ---------------------------------------------------------------------------
// nsh/base 演示：行为来自 base，外观由画廊给
// ---------------------------------------------------------------------------

function DemoButton() {
	const n = signal(0);
	return (
		<Cell label="按压计数">
			<Button
				onPress={() => n.update((v) => v + 1)}
				style={{
					height: 32,
					paddingHorizontal: 14,
					borderRadius: radii.sm,
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: "rgba(0,0,0,0.08)",
				}}
			>
				<Text style={{ fontSize: font.callout }}>按下 {n()}</Text>
			</Button>
		</Cell>
	);
}

function DemoCheckbox() {
	const checked = signal(false);
	const all = signal(true);
	return (
		<Cell label="勾选 / 半选">
			<Checkbox
				checked={checked()}
				onChange={checked.set}
				style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
				indicatorStyle={{
					width: 16,
					height: 16,
					borderRadius: 4,
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.3)",
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: checked() ? "#0A84FF" : "transparent",
				}}
				indicator={
					<Text style={{ fontSize: 11, color: "#FFFFFF" }}>{checked() ? "✓" : ""}</Text>
				}
			>
				<Text style={{ fontSize: font.callout }}>启用通知</Text>
			</Checkbox>
			<Checkbox
				checked={all()}
				onChange={all.set}
				style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
				indicatorStyle={{
					width: 16,
					height: 16,
					borderRadius: 4,
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.3)",
					alignItems: "center",
					justifyContent: "center",
					backgroundColor: all() ? "#0A84FF" : "transparent",
				}}
				indicator={
					<Text style={{ fontSize: 11, color: "#FFFFFF" }}>{all() ? "✓" : ""}</Text>
				}
			>
				<Text style={{ fontSize: font.callout }}>全选</Text>
			</Checkbox>
		</Cell>
	);
}

function DemoRadio() {
	const value = signal("a");
	return (
		<Cell label="单选">
			<RadioGroup style={{ flexDirection: "row", gap: space.x4 }}>
				{["a", "b", "c"].map((id) => (
					<Radio
						checked={value() === id}
						onChange={() => value.set(id)}
						style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
					>
						<View
							style={{
								width: 16,
								height: 16,
								borderRadius: 999,
								borderWidth: 1,
								borderColor: "rgba(0,0,0,0.3)",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<View
								style={{
									width: 8,
									height: 8,
									borderRadius: 999,
									backgroundColor: value() === id ? "#0A84FF" : "transparent",
								}}
							/>
						</View>
						<Text style={{ fontSize: font.callout }}>选项 {id}</Text>
					</Radio>
				))}
			</RadioGroup>
		</Cell>
	);
}

function DemoTabs() {
	const tab = signal(0);
	const labels = ["概览", "任务", "设置"];
	return (
		<Cell label="标签">
			<Tabs style={{ flexDirection: "row", gap: 2 }}>
				{labels.map((label, index) => (
					<Tab
						selected={tab() === index}
						onPress={() => tab.set(index)}
						style={{
							paddingHorizontal: 12,
							height: 30,
							borderRadius: radii.sm,
							alignItems: "center",
							justifyContent: "center",
							backgroundColor: tab() === index ? "rgba(0,0,0,0.08)" : "transparent",
						}}
					>
						<Text
							style={{
								fontSize: font.callout,
								fontWeight: tab() === index ? "600" : "400",
							}}
						>
							{label}
						</Text>
					</Tab>
				))}
			</Tabs>
		</Cell>
	);
}

function DemoSwitch() {
	const on = signal(true);
	return (
		<Cell label="开关（轨道与滑块都由调用方给）">
			<Switch
				checked={on()}
				onChange={on.set}
				style={{
					width: 46,
					height: 28,
					borderRadius: 999,
					padding: 3,
					justifyContent: on() ? "flex-end" : "flex-start",
					backgroundColor: on() ? "#22A355" : "rgba(0,0,0,0.18)",
				}}
				thumbStyle={{
					width: 22,
					height: 22,
					borderRadius: 999,
					backgroundColor: "#FFFFFF",
					boxShadow: "0 1px 2px rgba(0,0,0,0.28)",
				}}
			/>
		</Cell>
	);
}

function DemoPopover() {
	return (
		<Cell label="锚定浮层：定位 / 外部关闭 / Escape 全由 Popover 给">
			<Popover
				trigger={<SmallButton label="打开浮层" onPress={() => {}} />}
				popupStyle={{ ...POPUP, padding: space.x3, width: 230 }}
			>
				<View style={{ gap: 4 }}>
					<Text style={{ fontSize: font.callout, fontWeight: "600" }}>浮层内容</Text>
					<Text style={{ fontSize: font.caption, color: colors.secondaryLabel }}>
						Popover 负责定位与关闭，外观由调用方给。
					</Text>
				</View>
			</Popover>
		</Cell>
	);
}

function DemoMenu() {
	return (
		<Cell label="菜单：桌面弹层 / 触屏变 sheet">
			<Menu
				trigger={<SmallButton label="打开菜单" onPress={() => {}} />}
				popupStyle={{ ...POPUP, padding: space.x1, minWidth: 200 }}
			>
				<MenuItem
					style={{ paddingHorizontal: space.x3, paddingVertical: 8, borderRadius: radii.sm }}
				>
					<Text style={{ fontSize: font.callout }}>新建窗口</Text>
				</MenuItem>
				<MenuItem
					style={{ paddingHorizontal: space.x3, paddingVertical: 8, borderRadius: radii.sm }}
				>
					<Text style={{ fontSize: font.callout }}>导出…</Text>
				</MenuItem>
				<MenuSeparator
					style={{ height: 1, backgroundColor: "rgba(0,0,0,0.1)", marginVertical: 4 }}
				/>
				<Submenu
					trigger={
						<MenuItem
							style={{
								paddingHorizontal: space.x3,
								paddingVertical: 8,
								borderRadius: radii.sm,
							}}
						>
							<Text style={{ fontSize: font.callout }}>更多 ›</Text>
						</MenuItem>
					}
				>
					<MenuItem
						style={{ paddingHorizontal: space.x3, paddingVertical: 8, borderRadius: radii.sm }}
					>
						<Text style={{ fontSize: font.callout }}>子项一</Text>
					</MenuItem>
				</Submenu>
				<MenuItem
					disabled
					style={{ paddingHorizontal: space.x3, paddingVertical: 8, borderRadius: radii.sm }}
				>
					<Text style={{ fontSize: font.callout, color: colors.tertiaryLabel }}>删除</Text>
				</MenuItem>
			</Menu>
		</Cell>
	);
}

function DemoSheet() {
	const open = signal(false);
	return (
		<Cell label="边缘面板：滑入 / 遮罩 / Escape 由 Sheet 给">
			<SmallButton label="打开面板" onPress={() => open.set(true)} />
			<Sheet
				open={open()}
				onOpenChange={(next) => open.set(next)}
				backdropStyle={{ backgroundColor: "rgba(0,0,0,0.28)" }}
				popupStyle={{
					backgroundColor: "#FFFFFF",
					borderTopLeftRadius: radii.xl,
					borderTopRightRadius: radii.xl,
					padding: space.x4,
					gap: space.x3,
				}}
			>
				<Text style={{ fontSize: font.headline, fontWeight: "600" }}>面板</Text>
				<Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
					这里是内容，行为全由 Sheet 负责。
				</Text>
				<SmallButton label="关闭面板" onPress={() => open.set(false)} />
			</Sheet>
		</Cell>
	);
}

function DemoDialog() {
	const open = signal(false);
	return (
		<Cell label="模态面：独立原生窗口层">
			<SmallButton label="打开 Dialog" onPress={() => open.set(true)} />
			<Dialog
				open={open()}
				onOpenChange={(next) => open.set(next)}
				animation="fade"
				backdropStyle={{ backgroundColor: "rgba(0,0,0,0.28)" }}
				style={{
					backgroundColor: "#FFFFFF",
					borderRadius: radii.xl,
					padding: space.x4,
					gap: space.x2,
					width: 320,
					boxShadow: "0 20px 60px -20px rgba(0,0,0,0.4)",
				}}
			>
				<Text style={{ fontSize: font.headline, fontWeight: "600" }}>Dialog 内容</Text>
				<Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
					Dialog 自己没有 look，外观由调用方给。
				</Text>
				<SmallButton label="关闭对话框" onPress={() => open.set(false)} />
			</Dialog>
		</Cell>
	);
}

function DemoAlert() {
	const result = signal("—");
	return (
		<Cell label="系统警告框：这一条由平台原生画，不是 TSX">
			<SmallButton
				label="弹出系统框"
				onPress={() => {
					void AlertDialog.show({
						title: "系统警告框",
						description: "这个对话框由平台原生绘制。",
						actions: [
							{ label: "取消", role: "cancel" },
							{ label: "删除", role: "destructive" },
						],
					}).then((id) => result.set(id ?? "（关闭）"));
				}}
			/>
			<Badge>上一动作：{result()}</Badge>
		</Cell>
	);
}

function DemoNavStack() {
	const nav = createNavStack(["列表"]);
	return (
		<Cell label="导航栈：iOS 上是原生 UINavigationController">
			<View
				style={{
					width: 280,
					height: 160,
					borderRadius: radii.lg,
					overflow: "hidden",
					backgroundColor: "rgba(255,255,255,0.7)",
				}}
			>
				<NavStack state={nav} style={{ flex: 1 }}>
					{(route) => (
						<NavPage>
							<View style={{ padding: space.x3, gap: space.x2 }}>
								<Text style={{ fontSize: font.callout, fontWeight: "600" }}>{route}</Text>
								<SmallButton label="push" onPress={() => nav.push(`${route} ›`)} />
								<SmallButton label="pop" onPress={() => nav.pop()} />
							</View>
						</NavPage>
					)}
				</NavStack>
			</View>
		</Cell>
	);
}

function BaseDemo(name: string) {
	switch (name) {
		case "Button":
			return <DemoButton />;
		case "Checkbox":
			return <DemoCheckbox />;
		case "Radio":
		case "RadioGroup":
			return <DemoRadio />;
		case "Switch":
			return <DemoSwitch />;
		case "Tabs":
		case "Tab":
			return <DemoTabs />;
		case "Popover":
		case "Tooltip":
		case "ContextMenu":
			return <DemoPopover />;
		case "Menu":
		case "MenuItem":
		case "MenuSeparator":
		case "Submenu":
			return <DemoMenu />;
		case "Sheet":
			return <DemoSheet />;
		case "Dialog":
			return <DemoDialog />;
		case "AlertDialog":
			return <DemoAlert />;
		case "NavStack":
		case "NavPage":
			return <DemoNavStack />;
		default:
			return null;
	}
}

// ---------------------------------------------------------------------------
// 宿主原生演示
// ---------------------------------------------------------------------------

function DemoSegmented() {
	const seg = signal(0);
	return (
		<GlassSegmentedControl
			options={["概览", "任务", "设置"]}
			value={seg()}
			onChange={seg.set}
			label="分区"
		/>
	);
}

function DemoSearch() {
	const q = signal("");
	return (
		<View style={{ flex: 1, minWidth: 200 }}>
			<GlassSearchField value={q()} placeholder="搜索组件…" onChange={q.set} />
		</View>
	);
}

function DemoHostSwitch() {
	const on = signal(true);
	return (
		<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
			<GlassSwitch on={on()} onChange={on.set} label="示例开关" width={44} />
			<Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
				{on() ? "开" : "关"}
			</Text>
		</View>
	);
}

function HostDemo(name: string) {
	if (name === "GlassSurface") {
		return (
			<Cell label="三种材质">
				<View style={{ flexDirection: "row", gap: space.x2, flex: 1 }}>
					{(["regular", "clear", "dark"] as const).map((variant) => (
						<View
							style={{
								position: "relative",
								flex: 1,
								height: 84,
								borderRadius: radii.lg,
								overflow: "hidden",
							}}
						>
							<GlassSurface radius={radii.lg} variant={variant} />
							<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
								<Text style={{ fontSize: font.caption, fontWeight: "600" }}>{variant}</Text>
							</View>
						</View>
					))}
				</View>
			</Cell>
		);
	}
	if (name === "GlassButton" || name === "ProminentGlassButton") {
		return (
			<Cell label="顶栏的那两个按钮就是这个组件">
				<Text style={{ fontSize: 12, color: colors.secondaryLabel }}>
					prominent 变体见 Chat 页的发送键。这里的演示依赖当前宿主是否注册了原生组件。
				</Text>
			</Cell>
		);
	}
	if (name === "GlassSegmentedControl") {
		return (
			<Cell label="三段">
				<DemoSegmented />
			</Cell>
		);
	}
	if (name === "GlassSearchField") {
		return (
			<Cell label="搜索框">
				<DemoSearch />
			</Cell>
		);
	}
	if (name === "GlassSidebar") {
		return (
			<Cell label="侧栏材质：BehindWindow 混合，背后必须能透到底">
				<View style={{ flexDirection: "row", flex: 1, height: 168, gap: space.x3 }}>
					<View
						style={{
							width: 180,
							height: 168,
							borderRadius: radii.lg,
							overflow: "hidden",
						}}
					>
						<GlassSidebar width={180}>
							<View style={{ paddingHorizontal: space.x3, paddingVertical: space.x2 }}>
								<Text style={{ fontSize: font.callout, fontWeight: "600" }}>收件箱</Text>
							</View>
							<View
								style={{
									marginHorizontal: space.x2,
									paddingHorizontal: space.x2,
									paddingVertical: space.x2,
									borderRadius: radii.sm,
									backgroundColor: "rgba(0,0,0,0.06)",
								}}
							>
								<Text style={{ fontSize: font.caption }}>已选中</Text>
							</View>
							<View style={{ paddingHorizontal: space.x3, paddingVertical: space.x2 }}>
								<Text style={{ fontSize: font.caption, color: colors.secondaryLabel }}>
									草稿
								</Text>
							</View>
						</GlassSidebar>
					</View>
					<View style={{ flex: 1, padding: space.x3, gap: space.x1 }}>
						<Text style={{ fontSize: font.callout, fontWeight: "600" }}>内容区</Text>
						<Text style={{ fontSize: font.caption, color: colors.secondaryLabel }}>
							侧栏背后要能透到底；换成不透明底会让 BehindWindow 混合失效。
						</Text>
					</View>
				</View>
			</Cell>
		);
	}
	if (name === "NativeSwitch") {
		return (
			<Cell label="macOS 上是 NSSwitch；其它平台是 base 的 Switch">
				<DemoHostSwitch />
			</Cell>
		);
	}
	return null;
}

// ---------------------------------------------------------------------------
// 右栏
// ---------------------------------------------------------------------------

function DetailHeader(props: { title: string; tone: Source; subtitle: string }) {
	return (
		<View style={{ gap: 6 }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
				<Text style={{ fontSize: 20, fontWeight: "700" }}>{props.title}</Text>
				<Badge tone={props.tone}>{SOURCE_LABEL[props.tone]}</Badge>
			</View>
			<Text style={{ fontSize: 13, color: colors.secondaryLabel }}>{props.subtitle}</Text>
		</View>
	);
}

/** 「这个来源在不同平台上会怎样」—— 用户最关心的一件事。 */
function PlatformNote(props: { source: Source }) {
	return (
		<GlassPanel gap={space.x2}>
			<Text style={{ fontSize: 13, fontWeight: "600" }}>换平台会怎样</Text>
			<If
				when={props.source === "host"}
				else={
					<Text style={{ fontSize: 12.5, lineHeight: 19, color: colors.secondaryLabel }}>
						{props.source === "base"
							? "七端都有，行为完全一致。外观从来不由它决定，所以也谈不上「像不像」。"
							: "七端都有，绘制结果一致——它本来就是 nsh 自己实现的那一层。"}
					</Text>
				}
			>
				<Text style={{ fontSize: 12.5, lineHeight: 19, color: colors.secondaryLabel }}>
					macOS / iOS 上是**真的系统控件**（材质、动效、无障碍、降低透明度等辅助设置全部跟随系统）。
					Windows / Linux / Android / Web 上宿主没有它，模块自动回落到 NSH 近似——那时候才是「像」。
				</Text>
			</If>
		</GlassPanel>
	);
}

function SourceDetail(props: { id: Source }) {
	const s = sources.find((x) => x.id === props.id);
	if (!s) return null;
	return (
		<View style={{ gap: space.x4 }}>
			<DetailHeader title={s.name} tone={s.id} subtitle={s.from} />
			<GlassPanel gap={space.x3}>
				<KV label="负责" mono={false}>
					{s.does}
				</KV>
				<KV label="不负责" mono={false}>
					{s.doesNot}
				</KV>
				<KV label="跨平台" mono={false}>
					{s.portability}
				</KV>
			</GlassPanel>
			<PlatformNote source={s.id} />
			<If when={s.id === "host"}>
				<GlassPanel gap={space.x2}>
					<Text style={{ fontSize: 13, fontWeight: "600" }}>已实现的宿主组件</Text>
					<Text style={{ fontSize: 12.5, lineHeight: 20, color: colors.secondaryLabel }}>
						{hostComponents.map((h) => h.name).join(" · ")}
					</Text>
					<Text style={{ fontSize: 12, lineHeight: 18, color: colors.tertiaryLabel }}>
						macOS 与 iOS 各注册一份。iOS 没有侧栏，所以 PallySidebar 只在 macOS 上。
					</Text>
				</GlassPanel>
			</If>
			<If when={s.id === "base"}>
				<GlassPanel gap={space.x2}>
					<Text style={{ fontSize: 13, fontWeight: "600" }}>base 层最典型的用法</Text>
					<Text style={{ fontSize: 12.5, lineHeight: 20, color: colors.secondaryLabel }}>
						GlassPopover / GlassMenu / GlassSheet 的行为全部来自这一类，
						封装只负责加玻璃外观——行为与外观是分开的两件事。
					</Text>
				</GlassPanel>
			</If>
		</View>
	);
}

function HostDetail(props: { name: string }) {
	const item = hostComponents.find((h) => h.name === props.name);
	if (!item) return null;
	const live = item.registry === null ? null : hasNative(item.registry);
	const demo = HostDemo(item.name);
	return (
		<View style={{ gap: space.x4 }}>
			<DetailHeader title={item.name} tone="host" subtitle={item.description} />
			<GlassPanel gap={space.x3}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
					<Text style={{ fontSize: 13, fontWeight: "600" }}>本机探测</Text>
					<If
						when={live !== null}
						else={<Badge>探针不报名字</Badge>}
					>
						<If when={live === true} else={<Badge tone="off">未注册 · 回落 TSX</Badge>}>
							<Badge tone="ok">已注册 · 原生</Badge>
						</If>
					</If>
				</View>
				<KV label="原生实现">{item.native}</KV>
				<KV label="实现在">{item.implementedBy}</KV>
				<KV label="探针名">{item.registry ?? "不在 PallyComponentsCapability 名单里"}</KV>
			</GlassPanel>
			<PlatformNote source="host" />
			<If when={demo !== null} else={<GlassPanel>
				<Text style={{ fontSize: 12.5, color: colors.tertiaryLabel }}>
					这一项没有独立演示。
				</Text>
			</GlassPanel>}>
				<GlassPanel>{demo}</GlassPanel>
			</If>
		</View>
	);
}

function BaseDetail(props: { name: string }) {
	const item = baseComponents.find((b) => b.name === props.name);
	if (!item) return null;
	const demo = BaseDemo(item.name);
	return (
		<View style={{ gap: space.x4 }}>
			<DetailHeader title={item.name} tone="base" subtitle={item.description} />
			<GlassPanel gap={space.x3}>
				<KV label="来源" mono={false}>
					nsh/base —— 有行为与无障碍，无外观
				</KV>
				<KV label="它不负责" mono={false}>
					颜色、圆角、材质、尺寸（所以演示里的外观是画廊给的，不是它的）
				</KV>
				<KV label="跨平台" mono={false}>
					七端都有，行为一致
				</KV>
			</GlassPanel>
			<If
				when={demo !== null}
				else={
					<GlassPanel>
						<Text style={{ fontSize: 12.5, lineHeight: 19, color: colors.tertiaryLabel }}>
							这一项不单独演示：它是同组其它条目的一部分，或是一个模块对象
							（如 safeArea / Keyboard）。
						</Text>
					</GlassPanel>
				}
			>
				<GlassPanel>{demo}</GlassPanel>
			</If>
		</View>
	);
}

function PrimitiveDetail(props: { name: string }) {
	const item = primitives.find((p) => p.name === props.name);
	if (!item) return null;
	return (
		<View style={{ gap: space.x4 }}>
			<DetailHeader title={item.name} tone="nsh" subtitle={item.description} />
			<GlassPanel gap={space.x3}>
				<KV label="来源" mono={false}>
					nsh 包 —— 最底层，只有布局与绘制
				</KV>
				<KV label="它不负责" mono={false}>
					交互行为、无障碍、外观主题
				</KV>
				<KV label="跨平台" mono={false}>
					七端一致
				</KV>
			</GlassPanel>
			<PlatformNote source="nsh" />
		</View>
	);
}

function Layer3Detail(props: { name: string }) {
	const item = layer3.find((c) => c.name === props.name);
	if (!item) return null;
	const live = item.nativeName ? hasNative(item.nativeName) : false;
	return (
		<View style={{ gap: space.x4 }}>
			<DetailHeader title={item.name} tone={item.source} subtitle={item.description} />
			<GlassPanel gap={space.x3}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
					<Text style={{ fontSize: 13, fontWeight: "600" }}>本机走哪条路</Text>
					<If when={live} else={<Badge tone="off">TSX 近似</Badge>}>
						<Badge tone="ok">宿主原生</Badge>
					</If>
				</View>
				<KV label="有原生时">
					{item.nativeName ? `宿主原生 · ${item.nativeName}` : "（本组件没有原生实现）"}
				</KV>
				<KV label="没有时">
					{item.fallbackBase.length > 0
						? `由 ${item.fallbackBase.join(" + ")} 提供行为，外观自绘`
						: "由 NSH 原语直接拼装"}
				</KV>
			</GlassPanel>
			<If when={item.nativeName !== null} else={<GlassPanel>
				<Text style={{ fontSize: 12.5, lineHeight: 19, color: colors.tertiaryLabel }}>
					这个封装本身没有单独的原生实现，它只组合别的组件。
				</Text>
			</GlassPanel>}>
				<GlassPanel>
					HostDemo(item.name)
				</GlassPanel>
			</If>
		</View>
	);
}

function Detail(props: { sel: Selection }) {
	const sel = () => props.sel;
	return (
		<If when={sel().kind === "source"} else={<View />}>
			{() => <SourceDetail id={(sel() as { id: Source }).id} />}
		</If>
	);
}

// ---------------------------------------------------------------------------
// 左栏
// ---------------------------------------------------------------------------

function NavSection(props: { label: string }) {
	return (
		<Text
			style={{
				fontSize: 11,
				fontWeight: "700",
				color: colors.tertiaryLabel,
				paddingHorizontal: space.x2,
				paddingTop: space.x3,
				paddingBottom: 2,
			}}
		>
			{props.label}
		</Text>
	);
}

function NavRow(props: {
	label: string;
	hint?: string;
	tone?: Source;
	active: boolean;
	onPress: () => void;
}) {
	return (
		<View
			role="button"
			onPress={props.onPress}
			style={{
				paddingHorizontal: space.x2,
				paddingVertical: 6,
				borderRadius: radii.sm,
				gap: 1,
				backgroundColor: props.active ? "rgba(0,0,0,0.07)" : "transparent",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<If when={!!props.tone}>
					<View
						style={{
							width: 6,
							height: 6,
							borderRadius: 999,
							backgroundColor: TONE[props.tone as Source],
						}}
					/>
				</If>
				<Text
					style={{
						fontSize: 13,
						fontWeight: props.active ? "600" : "400",
						color: colors.label,
					}}
				>
					{props.label}
				</Text>
			</View>
			<If when={!!props.hint}>
				<Text
					numberOfLines={1}
					style={{
						fontSize: 11,
						color: colors.tertiaryLabel,
						paddingLeft: props.tone ? 12 : 0,
					}}
				>
					{props.hint}
				</Text>
			</If>
		</View>
	);
}

function same(a: Selection, b: Selection): boolean {
	if (a.kind !== b.kind) return false;
	if (a.kind === "source") return a.id === (b as { id: Source }).id;
	return a.name === (b as { name: string }).name;
}

// ---------------------------------------------------------------------------
// 应用
// ---------------------------------------------------------------------------

function App() {
	const sel = signal<Selection>({ kind: "source", id: "host" });

	return (
		<View style={{ flex: 1 }}>
			<ComponentsCapabilityView />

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
				<Toolbar title="组件画廊">
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
						<If when={nativeReady()} else={<Badge tone="off">无宿主原生</Badge>}>
							<Badge tone="ok">原生就绪 · {nativeNames().length}</Badge>
						</If>
					</View>
				</Toolbar>

				<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
					<View
						style={{
							width: 252,
							backgroundColor: "rgba(255,255,255,0.62)",
							borderRightWidth: 1,
							borderRightColor: "rgba(0,0,0,0.08)",
						}}
					>
						<Scroll style={{ flex: 1 }} contentStyle={{ paddingBottom: space.x6 }}>
							<View style={{ gap: 1, paddingHorizontal: space.x1 }}>
								<NavSection label="来源" />
								{sources.map((s) => (
									<NavRow
										label={s.name}
										hint={s.from}
										tone={s.id}
										active={same(sel(), { kind: "source", id: s.id })}
										onPress={() => sel.set({ kind: "source", id: s.id })}
									/>
								))}

								<NavSection label="宿主原生" />
								{hostComponents.map((h) => (
									<NavRow
										label={h.name}
										hint={
											h.registry
												? hasNative(h.registry)
													? "已注册 · 原生"
													: "未注册 · 回落"
												: "探针不报名字"
										}
										tone="host"
										active={same(sel(), { kind: "host", name: h.name })}
										onPress={() => sel.set({ kind: "host", name: h.name })}
									/>
								))}

								<NavSection label="NSH Base UI（有行为无外观）" />
								{baseComponents.map((b) => (
									<NavRow
										label={b.name}
										active={same(sel(), { kind: "base", name: b.name })}
										onPress={() => sel.set({ kind: "base", name: b.name })}
									/>
								))}

								<NavSection label="NSH 原语（布局与绘制）" />
								{primitives.map((p) => (
									<NavRow
										label={p.name}
										active={same(sel(), { kind: "primitive", name: p.name })}
										onPress={() => sel.set({ kind: "primitive", name: p.name })}
									/>
								))}

								<NavSection label="本项目封装（分流器）" />
								{layer3.map((c) => (
									<NavRow
										label={c.name}
										hint={
											c.nativeName
												? hasNative(c.nativeName)
													? "原生"
													: "TSX 近似"
												: "组合"
										}
										tone={c.source}
										active={same(sel(), { kind: "layer3", name: c.name })}
										onPress={() => sel.set({ kind: "layer3", name: c.name })}
									/>
								))}
							</View>
						</Scroll>
					</View>

					<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x4 }}>
						<View style={{ maxWidth: 680, gap: space.x4 }}>
							<Switch2ByKind sel={sel()} />
						</View>
					</Scroll>
				</View>
			</SafeAreaView>
		</View>
	);
}

/** 按 `sel` 的种类分发右栏。写成独立组件是因为 `<If when>` 的 children
 *  应当在挂载时就拿到具体值（COMPAT C-28：`when` 里必须直接读信号）。 */
function Switch2ByKind(props: { sel: Selection }) {
	const kind = props.sel.kind;
	if (kind === "source") {
		return <SourceDetail id={(props.sel as { id: Source }).id} />;
	}
	if (kind === "host") {
		return <HostDetail name={(props.sel as { name: string }).name} />;
	}
	if (kind === "base") {
		return <BaseDetail name={(props.sel as { name: string }).name} />;
	}
	if (kind === "primitive") {
		return <PrimitiveDetail name={(props.sel as { name: string }).name} />;
	}
	return <Layer3Detail name={(props.sel as { name: string }).name} />;
}

mount(App);

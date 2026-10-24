// Pally 组件画廊（Layer 3）
//
// 目的：一屏看清「我到底有哪些组件可以用、各自在哪一层、此刻走的是原生还是 TSX」。
// - 顶部状态卡读宿主探针（`PallyComponentsCapability`），列出已注册的原生组件；
// - 每个组件下面标出它当前的分流结果；
// - 末尾列出层 2（`nsh/base`）与层 1（`nsh` primitives）的清单。

import { mount, Scroll, signal, Text, View, type JSX } from "nsh";
import { SafeAreaView } from "nsh/base";
import {
	Badge,
	Button,
	Card,
	Checkbox,
	colors,
	ComponentsCapabilityView,
	Dialog,
	font,
	hasNative,
	IconButton,
	layer1,
	layer2,
	layer3,
	ListRow,
	nativeNames,
	nativeReady,
	Radio,
	radii,
	SegmentedControl,
	Sheet,
	space,
	Switch,
	TextField,
	Toast,
	TooltipBubble,
} from "../../shared/components/src";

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
						color: colors.label,
					}}
				>
					{props.title}
				</Text>
				<If when={!!props.hint}>
					<Text style={{ fontSize: font.caption, color: colors.tertiaryLabel }}>
						{props.hint}
					</Text>
				</If>
			</View>
			{props.children}
		</View>
	);
}

/** 组件标题行 + 当前的渲染路径。 */
function ComponentHeader(props: { name: string; nativeName?: string }) {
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
				else={<Badge tone="neutral">TSX 兜底</Badge>}
			>
				<Badge tone="success">原生 · {props.nativeName}</Badge>
			</If>
		</View>
	);
}

function Demo(props: { children: JSX.Element | JSX.Element[] }) {
	return <Card style={{ gap: space.x3 }}>{props.children}</Card>;
}

function App() {
	const switchOn = signal(true);
	const checked = signal(true);
	const radio = signal(0);
	const segment = signal(1);
	const text = signal("");
	const sheetOpen = signal(false);
	const dialogOpen = signal(false);

	return (
		<SafeAreaView
			class="flex-1"
			style={{ backgroundColor: colors.secondaryBackground }}
		>
			<ComponentsCapabilityView />

			<Scroll style={{ flex: 1 }}>
				<View style={{ padding: space.x4, gap: space.x5, maxWidth: 720 }}>
					{/* 标题 */}
					<View style={{ gap: 4 }}>
						<Text
							style={{
								fontSize: font.title,
								fontWeight: "700",
								color: colors.label,
							}}
						>
							Pally 组件
						</Text>
						<Text
							style={{ fontSize: font.callout, color: colors.secondaryLabel }}
						>
							层 1 primitives · 层 2 nsh/base · 层 3 本库（苹果风格，原生优先）
						</Text>
					</View>

					{/* 原生状态 */}
					<Card style={{ gap: space.x2 }}>
						<Text
							style={{
								fontSize: font.callout,
								fontWeight: "600",
								color: colors.label,
							}}
						>
							原生组件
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
									宿主未注册原生组件（当前 nsh run / Web / 老系统）：全部走 TSX
									兜底。
								</Text>
							}
						>
							<Text
								style={{ fontSize: font.caption, color: colors.secondaryLabel }}
							>
								已注册 {nativeNames().length} 个：
								{nativeNames().join(" · ") || "—"}
							</Text>
						</If>
					</Card>

					{/* Button */}
					<Section title="Button" hint="四种变体；原生可用时走 SwiftUI">
						<Demo>
							<ComponentHeader name="Button" nativeName="PallyButton" />
							<View
								style={{
									flexDirection: "row",
									flexWrap: "wrap",
									gap: space.x2,
								}}
							>
								<Button onPress={() => {}}>主要</Button>
								<Button variant="secondary" onPress={() => {}}>
									次要
								</Button>
								<Button variant="ghost" onPress={() => {}}>
									幽灵
								</Button>
								<Button variant="destructive" onPress={() => {}}>
									危险
								</Button>
							</View>
							<Button block disabled onPress={() => {}}>
								禁用 · 撑满宽度
							</Button>
						</Demo>
					</Section>

					{/* IconButton */}
					<Section title="IconButton" hint="图标由调用方给（目前只有 TSX）">
						<Demo>
							<ComponentHeader name="IconButton" />
							<View style={{ flexDirection: "row", gap: space.x2 }}>
								<IconButton label="添加" onPress={() => {}}>
									<Text style={{ fontSize: 20, color: colors.label }}>＋</Text>
								</IconButton>
								<IconButton label="更多" variant="filled" onPress={() => {}}>
									<Text style={{ fontSize: 18, color: colors.label }}>⋯</Text>
								</IconButton>
							</View>
						</Demo>
					</Section>

					{/* Switch */}
					<Section title="Switch" hint="受控或自持状态">
						<Demo>
							<ComponentHeader name="Switch" nativeName="PallySwitch" />
							<ListRow
								title="新消息通知"
								subtitle={switchOn() ? "已开启" : "已关闭"}
								trailing={
									<Switch
										label="新消息通知"
										checked={switchOn()}
										onChange={switchOn.set}
									/>
								}
							/>
							<ListRow
								title="禁用状态"
								trailing={
									<Switch
										label="禁用"
										checked={false}
										disabled
										onChange={() => {}}
									/>
								}
							/>
						</Demo>
					</Section>

					{/* Checkbox / Radio */}
					<Section title="Checkbox · Radio" hint="行为与无障碍来自 nsh/base">
						<Demo>
							<ComponentHeader name="Checkbox" />
							<Checkbox checked={checked()} onChange={checked.set}>
								记住这次选择
							</Checkbox>
							<Checkbox checked={false} indeterminate onChange={() => {}}>
								部分选中
							</Checkbox>
							<View style={{ height: 1, backgroundColor: colors.separator }} />
							<ComponentHeader name="Radio" />
							<Radio checked={radio() === 0} onChange={() => radio.set(0)}>
								每天
							</Radio>
							<Radio checked={radio() === 1} onChange={() => radio.set(1)}>
								每周
							</Radio>
						</Demo>
					</Section>

					{/* SegmentedControl */}
					<Section title="SegmentedControl" hint="胶囊背景 + 白色滑块">
						<Demo>
							<ComponentHeader
								name="SegmentedControl"
								nativeName="PallySegmentedControl"
							/>
							<SegmentedControl
								options={["概览", "任务", "设置"]}
								value={segment()}
								onChange={segment.set}
								label="分区"
							/>
						</Demo>
					</Section>

					{/* TextField */}
					<Section title="TextField" hint="密码与回车提交">
						<Demo>
							<ComponentHeader name="TextField" nativeName="PallyTextField" />
							<TextField
								value={text()}
								placeholder="说点什么…"
								label="输入"
								onChange={text.set}
								onSubmit={() => {}}
							/>
							<TextField
								placeholder="密码"
								secure
								label="密码"
								onChange={() => {}}
							/>
						</Demo>
					</Section>

					{/* Badge / Toast */}
					<Section title="Badge · Toast">
						<Demo>
							<ComponentHeader name="Badge" />
							<View
								style={{
									flexDirection: "row",
									flexWrap: "wrap",
									gap: space.x2,
								}}
							>
								<Badge>新建</Badge>
								<Badge tone="success">已完成</Badge>
								<Badge tone="neutral">草稿</Badge>
								<Badge tone="destructive">失败</Badge>
							</View>
							<View style={{ height: 1, backgroundColor: colors.separator }} />
							<ComponentHeader name="Toast" />
							<Toast>已保存</Toast>
							<Toast tone="success">任务完成</Toast>
							<Toast tone="error">连接失败</Toast>
						</Demo>
					</Section>

					{/* ListRow */}
					<Section title="ListRow" hint="整行可点，右侧可放开关 / 数值">
						<Demo>
							<ComponentHeader name="ListRow" />
							<ListRow
								title="账户"
								subtitle="z@example.com"
								onPress={() => {}}
							/>
							<ListRow
								title="自动更新"
								trailing={
									<Switch label="自动更新" checked onChange={() => {}} />
								}
							/>
						</Demo>
					</Section>

					{/* Sheet / Dialog */}
					<Section title="Sheet · Dialog" hint="行为与动画来自 nsh/base">
						<Demo>
							<ComponentHeader name="Sheet" />
							<View style={{ flexDirection: "row", gap: space.x2 }}>
								<Button variant="secondary" onPress={() => sheetOpen.set(true)}>
									打开 Sheet
								</Button>
								<Button
									variant="secondary"
									onPress={() => dialogOpen.set(true)}
								>
									打开 Dialog
								</Button>
							</View>
						</Demo>
					</Section>

					{/* Tooltip */}
					<Section title="TooltipBubble" hint="挂在元素的 tooltip 上">
						<Demo>
							<ComponentHeader name="TooltipBubble" />
							<View
								tooltip={<TooltipBubble>这是一条提示</TooltipBubble>}
								style={{
									alignSelf: "flex-start",
									paddingHorizontal: space.x3,
									paddingVertical: space.x2,
									borderRadius: radii.md,
									backgroundColor: colors.fill,
								}}
							>
								<Text style={{ fontSize: font.callout, color: colors.label }}>
									把鼠标放上来
								</Text>
							</View>
						</Demo>
					</Section>

					{/* 清单 */}
					<Section title="组件清单" hint="层 3 的每个条目都标了原生名">
						<Card style={{ gap: space.x2 }}>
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
										when={item.nativeName ? hasNative(item.nativeName) : false}
										else={<Badge tone="neutral">TSX</Badge>}
									>
										<Badge tone="success">原生</Badge>
									</If>
								</View>
							))}
						</Card>
					</Section>

					<Section title="层 2 · nsh/base" hint="有行为、无外观">
						<Card>
							<Text
								style={{
									fontSize: font.caption,
									color: colors.secondaryLabel,
									lineHeight: 20,
								}}
							>
								{layer2.join(" · ")}
							</Text>
						</Card>
					</Section>

					<Section title="层 1 · nsh primitives" hint="只有布局与绘制">
						<Card>
							<Text
								style={{
									fontSize: font.caption,
									color: colors.secondaryLabel,
									lineHeight: 20,
								}}
							>
								{layer1.join(" · ")}
							</Text>
						</Card>
					</Section>

					<View style={{ height: space.x8 }} />
				</View>
			</Scroll>

			<Sheet open={sheetOpen()} onClose={() => sheetOpen.set(false)}>
				<Text
					style={{
						fontSize: font.headline,
						fontWeight: "700",
						color: colors.label,
					}}
				>
					底部面板
				</Text>
				<Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
					行为来自 nsh/base 的 Sheet：遮罩、下滑、Escape 都已就绪。
				</Text>
				<Button block onPress={() => sheetOpen.set(false)}>
					完成
				</Button>
			</Sheet>

			<Dialog open={dialogOpen()} onClose={() => dialogOpen.set(false)}>
				<Text
					style={{
						fontSize: font.headline,
						fontWeight: "700",
						color: colors.label,
					}}
				>
					确认操作
				</Text>
				<Text style={{ fontSize: font.callout, color: colors.secondaryLabel }}>
					行为来自 nsh/base 的 Dialog。
				</Text>
				<View
					style={{
						flexDirection: "row",
						gap: space.x2,
						justifyContent: "flex-end",
					}}
				>
					<Button variant="ghost" onPress={() => dialogOpen.set(false)}>
						取消
					</Button>
					<Button onPress={() => dialogOpen.set(false)}>确定</Button>
				</View>
			</Dialog>
		</SafeAreaView>
	);
}

mount(App);

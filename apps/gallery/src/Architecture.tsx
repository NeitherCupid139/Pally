// 「架构」标签 —— 与组件 / 页面标签同款的三栏壳。
//
// 主视图是一张覆盖全部功能的 flowchart（含 Agent 运行时的聊天管线 / 双 Agent /
// 任务状态机 / 策略 / 审批 / 工具 / 存储 / 本地 API / IM 各环节），由套件的
// `MermaidDiagram` 渲染：常见图型各宿主都由 `kit-mermaid` + Canvas 原生画；
// 未覆盖图型交给桌面壳的 `PallyDiagram`（WKWebView + Pele）。左栏是按层分组的子系统清单（LAYERS_WIDTH），
// 右栏（INSPECTOR_WIDTH）给所选子系统的「负责什么 / 不负责什么 / 关键文件」
// ——口径与 docs/ARCHITECTURE.md 一致，卡片内容只放结论摘要（文档是真相源）。

import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { MermaidDiagram } from "../../../shared/components/src/kit/kit-diagram";
import { LAYERS_WIDTH, INSPECTOR_WIDTH } from "./canvas-constants";

export interface ArchNode {
	id: string;
	title: string;
	/** 仓库路径 / 归属（mono 显示）。 */
	path: string;
	/** 负责什么。 */
	duties: string[];
	/** 不负责什么。 */
	nonDuties: string[];
	/** 关键文件 / 契约。 */
	files: string[];
}

export interface ArchGroup {
	title: string;
	nodes: ArchNode[];
}

export const ARCH_GROUPS: ArchGroup[] = [
	{
		title: "外壳与中转",
		nodes: [
			{
				id: "shell",
				title: "宿主壳",
				path: "apps/desktop · apps/mobile",
				duties: [
					"原生窗口、通知 / 推送 / Keychain / 生物识别等平台能力",
					"签名包、限额档、宿主桥（grantCapabilities 是真正的边界）",
					"仅宿主原生的富交互媒体（WKWebView：产物预览 / 地图 / Craft / Mermaid）",
				],
				nonDuties: ["任何业务判断（风险 / 状态 / 放行都在 CLI）", "把 UI 逻辑下沉进原生层"],
				files: ["apps/desktop/src/main.rs", "apps/desktop/src/bridge.rs", "apps/mobile/"],
			},
			{
				id: "server",
				title: "中转",
				path: "apps/server",
				duties: [
					"身份 / 设备 / 票据 / 加密帧转发 / 限额",
					"计费 / 订阅权益（Dodo 托管收银台 + D1 权益表）",
				],
				nonDuties: ["业务决策", "替 CLI 执行任何工具或状态转移"],
				files: ["apps/server/"],
			},
		],
	},
	{
		title: "界面与套件",
		nodes: [
			{
				id: "ui",
				title: "业务 UI",
				path: "shared/ui",
				duties: [
					"页面与交互（只用 NSH 元素）",
					"消息卡围栏解析（card-directive：严格解析、不补数、不猜字段）",
					"聊天 feed 回放 / 草稿落盘 / 卡片一览 / 任务收件箱 / A2UI",
				],
				nonDuties: ["业务逻辑（该不该执行 / 风险等级 / 任务状态由 CLI 独断）", "手写契约类型（由 apps/cli/src/api 导出）"],
				files: ["shared/ui/App.tsx", "shared/ui/src/card-directive.ts", "shared/ui/src/chat-feed.ts"],
			},
			{
				id: "kit",
				title: "组件套件",
				path: "shared/components/src/kit",
				duties: [
					"套件组件（kit-forms / kit-display / kit-feedback …）与 tokens",
					"消息卡（TodoCard / CountdownCard / FxCard …）与图表 / 富卡",
					"设计档 variant 1–3 只在画廊比对，围栏与应用永远渲染 1",
				],
				nonDuties: ["围栏数据契约（真源在 card-directive 的 LANGS 白名单）", "业务语义"],
				files: ["shared/components/src/kit/kit.tsx", "shared/components/src/kit/tokens.ts"],
			},
		],
	},
	{
		title: "Agent 运行时（唯一业务层）",
		nodes: [
			{
				id: "api",
				title: "本地 API",
				path: "apps/cli/src/api",
				duties: ["loopback / UDS 监听，不暴露公网", "契约 CONTRACT_VERSION 只增不改，类型由它导出"],
				nonDuties: ["直接改状态（一切走 Store 的确定性转移）"],
				files: ["apps/cli/src/api/"],
			},
			{
				id: "chat",
				title: "聊天管线",
				path: "apps/cli/src（chat）",
				duties: [
					"消息双写（classify → 派发 / 排队，前台回合 ≤8s）",
					"每轮汇报回合（{{report}} 展开，[无需汇报] 静默）",
				],
				nonDuties: ["跳过策略 / 审批直达工具"],
				files: ["apps/cli/src/chat.rs"],
			},
			{
				id: "dual",
				title: "双 Agent",
				path: "apps/cli/src/runtime（ADR-0045）",
				duties: [
					"后台任务执行 + 任务级 steer / cancel",
					"近期对话上下文注入，追问不断层",
					"Tick 进度检查（30s×2ⁿ ≤4）",
				],
				nonDuties: ["绕过汇报回合直接改 UI"],
				files: ["apps/cli/src/runtime/"],
			},
			{
				id: "tasks",
				title: "任务状态机",
				path: "apps/cli/src/runtime::task",
				duties: ["确定性转移（非法转移拒绝 + 事件序号）", "排队超时 / 终态推送（task.terminal）"],
				nonDuties: ["由模型或 UI 决定状态"],
				files: ["apps/cli/src/runtime/", "apps/cli/src/store/"],
			},
			{
				id: "policy",
				title: "策略引擎",
				path: "apps/cli/src（policy）",
				duties: ["风险等级与放行判定：确定性、可审计、只能收紧", "高危接口永不授予可下发模块"],
				nonDuties: ["模糊放行；为通过测试而弱化"],
				files: ["docs/PERMISSIONS.md"],
			},
			{
				id: "approval",
				title: "审批",
				path: "apps/cli/src（approval）",
				duties: ["决定由应用内 Kit 审批弹窗采集，经宿主桥转发给 CLI", "放行 / 哈希复核 / 状态转移仍由 CLI 独断"],
				nonDuties: ["宿主或模块代做决定"],
				files: ["docs/adr/ADR-0035*"],
			},
			{
				id: "executor",
				title: "工具与 Executor",
				path: "apps/cli/src（tool）",
				duties: ["工具注册表 + ToolExecutor：策略前置 + 幂等键 + 审计", "所有工具同路过 Executor，无旁路执行入口"],
				nonDuties: ["未知结果盲目重放", "绕过策略直接下发高危接口"],
				files: ["apps/cli/src/loop/"],
			},
			{
				id: "store",
				title: "存储",
				path: "apps/cli/src/store",
				duties: ["schema_version 迁移，向前兼容不支持隐式降级", "日志与持久化不落密钥与正文"],
				nonDuties: ["跨版本隐式降级"],
				files: ["docs/DATA_MODEL.md"],
			},
			{
				id: "im",
				title: "IM 绑定",
				path: "apps/cli/src（IM，ADR-0041/0042）",
				duties: ["五通道（含 Telegram / Slack）绑当前助理", "自动回复走聊天管线，群聊 @ 制"],
				nonDuties: ["WhatsApp 暂不接", "通道内自建业务逻辑"],
				files: ["docs/adr/ADR-0041*", "docs/adr/ADR-0042*"],
			},
		],
	},
	{
		title: "扩展",
		nodes: [
			{
				id: "ext",
				title: "外部工具（MCP）",
				path: "apps/cli/src/mcp/ · ADR-0012",
				duties: [
					"MCP 标准实现复用（Reuse-First，禁重复造轮子）；cdylib 插件宿主已随 ADR-0046 移除",
					"外挂工具经 ToolExecutor 挂策略，一切工具同路过 Executor",
				],
				nonDuties: [
					"绕过 Executor 的执行入口",
					"产品级插件挂点（ADR-0014 已下线）",
					"octet 子进程扩展宿主（未启用）",
				],
				files: ["apps/cli/src/mcp/"],
			},
		],
	},
];

/** 架构流程图（Mermaid）：各宿主都由 kit-mermaid + Canvas 原生绘制。 */
export const ARCH_MERMAID = `flowchart TD
  desktop["桌面壳 apps/desktop"]
  ios["iOS 壳 apps/mobile"]
  server["中转 apps/server · 身份 · 设备 · 票据 · 转发 · 限额 · 权益"]

  subgraph uiG["业务 UI · shared/ui"]
    feed["聊天 feed 回放"]
    fences["消息卡围栏 card-directive"]
    inbox["卡片一览 · 任务收件箱 · A2UI"]
  end

  subgraph kitG["组件套件 · shared/components"]
    kitc["kit 组件 90+ · tokens"]
    cards["消息卡（variant 1–3 仅画廊比对）"]
  end

  subgraph cliG["Agent 运行时 · apps/cli（唯一业务层）"]
    api["本地 API loopback/UDS · 契约只增不改"]
    chat["聊天管线 · 双写 + 汇报回合"]
    dual["双 Agent 后台任务 · 上下文注入"]
    tasks["任务状态机 · 终态推送"]
    policy["策略引擎 · 确定性 · 只能收紧"]
    approval["审批 · Kit 弹窗经宿主桥"]
    executor["工具注册表 + Executor · 幂等键 · 审计"]
    store["存储 · schema_version 迁移"]
    im["IM 绑定五通道 · 群聊 @"]
  end

  subgraph extG["外部工具"]
    mcp["MCP"]
  end

  desktop -->|加载 bundle| feed
  ios -->|加载 bundle| feed
  feed --> fences
  inbox --> kitc
  fences --> cards
  feed --> kitc
  feed -->|IPC / 契约| api
  api --> chat
  api --> store
  chat --> dual
  chat --> im
  chat --> tasks
  dual --> tasks
  tasks --> policy
  policy --> approval
  policy --> executor
  executor --> store
  mcp --> executor
  im -->|收发| server
  server -->|推送| desktop`;

const archSelected = signal("");

function GroupHeader(props: { title: string }) {
	return (
		<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground, paddingLeft: space.x1, paddingTop: space.x2 }}>
			{props.title}
		</Text>
	);
}

function NodeRow(props: { node: ArchNode; selected: () => boolean; onSelect: (id: string) => void }) {
	const active = () => props.selected();
	return (
		<Button
			onPress={() => props.onSelect(props.node.id)}
			accessibilityLabel={`架构 ${props.node.title}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingHorizontal: space.x2,
				paddingVertical: 6,
				borderRadius: radius.md,
				backgroundColor: active() ? color.rowActive : "transparent",
			}}
			hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
		>
			<Text
				style={{
					flex: 1,
					fontSize: 12,
					fontWeight: active() ? "600" : "400",
					color: active() ? color.foreground : color.secondaryForeground,
					numberOfLines: 1,
				}}
			>
				{props.node.title}
			</Text>
			<Text style={{ fontSize: 10, fontFamily: "monospace", color: color.mutedForeground, numberOfLines: 1 }}>
				{props.node.path}
			</Text>
		</Button>
	);
}

function DetailBlock(props: { node: ArchNode }) {
	return (
		<View style={{ gap: space.x3 }}>
			<View style={{ gap: 2 }}>
				<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
					{props.node.title}
				</Text>
				<Text style={{ fontSize: 11, fontFamily: "monospace", color: color.mutedForeground }}>
					{props.node.path}
				</Text>
			</View>
			<View style={{ gap: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>负责什么</Text>
				<Each of={props.node.duties} key="index">
					{(duty) => (
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.foreground }}>
							{"· " + duty()}
						</Text>
					)}
				</Each>
			</View>
			<View style={{ gap: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>不负责什么</Text>
				<Each of={props.node.nonDuties} key="index">
					{(item) => (
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.foreground }}>
							{"· " + item()}
						</Text>
					)}
				</Each>
			</View>
			<View style={{ gap: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>关键文件</Text>
				<Each of={props.node.files} key="index">
					{(file) => (
						<Text style={{ fontSize: 11, fontFamily: "monospace", lineHeight: 18, color: color.secondaryForeground }}>
							{file()}
						</Text>
					)}
				</Each>
			</View>
		</View>
	);
}

/** 左栏：按层分组的子系统清单（与组件 / 页面标签的清单面板同款）。 */
function SubsystemList() {
	return (
		<Scroll style={{ width: LAYERS_WIDTH, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }} contentStyle={{ paddingBottom: space.x3 }}>
			<View style={{ paddingHorizontal: space.x2, paddingTop: space.x3, paddingBottom: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>架构</Text>
			</View>
			{ARCH_GROUPS.map((group) => (
				<View>
					<GroupHeader title={group.title} />
					<Each of={group.nodes} key={(entry) => entry.id}>
						{(entry) => (
							<NodeRow
								node={entry()}
								selected={() => archSelected() === entry().id}
								onSelect={(id) => archSelected.set(id)}
							/>
						)}
					</Each>
				</View>
			))}
		</Scroll>
	);
}

/** 右栏：所选子系统的负责 / 不负责 / 关键文件（与检查器同款面板）。 */
function DetailPanel() {
	const node = () => ARCH_GROUPS.flatMap((group) => group.nodes).find((entry) => entry.id === archSelected());
	return (
		<View style={{ width: INSPECTOR_WIDTH, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border }}>
			<If
				when={node() !== undefined}
				else={
					<View style={{ padding: space.x3, gap: space.x2 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>子系统</Text>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
							在左栏选一个子系统，这里给出它的负责 / 不负责与关键文件。
						</Text>
					</View>
				}
			>
				<Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: space.x3, paddingBottom: space.x6 }}>
					<If when={node() !== undefined}>
						<DetailBlock node={node()!} />
					</If>
				</Scroll>
			</If>
		</View>
	);
}

export function ArchitectureView() {
	return (
		<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
			<SubsystemList />
			<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x4, paddingBottom: space.x6 }}>
				<View style={{ gap: space.x2 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
						{"Pally 架构总览"}
					</Text>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
						{"Mermaid 流程图覆盖宿主壳、业务 UI、套件与 Agent 运行时各环节；左栏点选子系统看负责 / 不负责与关键文件。口径以 docs/ARCHITECTURE.md 为真相源。"}
					</Text>
				</View>
				<View style={{ paddingTop: space.x3 }}>
					<MermaidDiagram code={ARCH_MERMAID} height={640} title="Pally 架构" />
				</View>
			</Scroll>
			<DetailPanel />
		</View>
	);
}

/** 供 App 切到架构标签时重置选中。 */
export function resetArchitectureSelection(): void {
	archSelected.set("");
}

/** 顶栏搜索面板点选子系统时选中它（右栏详情跟着走）。 */
export function selectArchNode(id: string): void {
	archSelected.set(id);
}

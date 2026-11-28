// 「架构」标签 —— 与组件 / 页面标签同款的三栏壳。
//
// 左栏是与组件侧边栏（LayersPanel）同款的可折叠分组树（含「总览」与按层分组的 14 个子系统）。
// 点击「架构总览」展示全系统 Mermaid 架构图，点击任意子系统实时切换为该子系统的专属架构图，
// 右栏（INSPECTOR_WIDTH）同步给出「负责什么 / 不负责什么 / 关键文件」。
// 口径与 docs/ARCHITECTURE.md 一致，卡片内容只放结论摘要（文档是真相源）。

import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { Badge } from "../../../shared/components/src/kit/kit-display";
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls";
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
	/** 该子系统的专属 Mermaid 架构图。 */
	diagram: string;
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
				diagram: `flowchart TD
  subgraph hostG["原生宿主壳 · Desktop / iOS"]
    win(["原生窗口与生命周期"])
    cap[["平台能力 Keychain · 生物识别 · 通知"]]
    web["WKWebView 富媒体预览"]
  end
  subgraph bridgeG["宿主桥安全边界"]
    grant{"grantCapabilities 权限授予"}
    ipc["IPC / 审批转发通道"]
  end
  subgraph downG["业务界面与运行时"]
    ui["shared/ui Bundle"]
    cli[("Agent 运行时 CLI")]
  end
  win --> ui
  win --> grant
  grant --> cap
  grant --> web
  ui -->|请求能力| ipc
  ipc -->|唯一业务判定| cli`,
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
				diagram: `flowchart TD
  subgraph clientG["终端接入"]
    dev(["桌面 / iOS 设备"])
    im(["外部 IM 通道"])
  end
  subgraph relayG["中转网关 · apps/server"]
    auth{"身份与设备票据校验"}
    quota["限额与速率控制"]
    frame[["端到端加密帧转发"]]
  end
  subgraph billG["计费与权益"]
    dodo["Dodo 托管收银台"]
    d1[("D1 权益表")]
  end
  dev --> auth
  im --> auth
  auth --> quota
  quota --> frame
  dev -->|订阅升级| dodo
  dodo -->|Webhook| d1
  d1 -.->|权益查询| quota`,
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
				diagram: `flowchart TD
  subgraph pagesG["主应用页面 · shared/ui"]
    chat(["Chat 对话主页"])
    onb["Onboarding 引导流"]
    tasks["Tasks / 工作面板"]
    settings["Settings 设置"]
  end
  subgraph pipeG["消息与指令管线"]
    feed[["chat-feed 回放与草稿落盘"]]
    dir{"card-directive 严格围栏解析"}
  end
  subgraph renderG["套件与契约"]
    kit["shared/components 套件卡片"]
    api[("CLI 本地 API 契约")]
  end
  chat --> feed
  onb --> chat
  feed --> dir
  dir -->|命中白名单| kit
  tasks --> kit
  settings --> api
  feed <-->|IPC 契约| api`,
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
				diagram: `flowchart TD
  subgraph tokenG["设计令牌"]
    tok(["tokens · 颜色 / 间距 / 圆角 / 字体"])
    ico["Icons · Lucide 白名单"]
  end
  subgraph baseG["基础组件层"]
    forms["kit-forms 表单与按钮"]
    disp["kit-display 徽标与展示"]
    fb["kit-feedback 弹窗与提示"]
  end
  subgraph richG["富卡与图表层"]
    cards[["消息卡 Todo / Fx / Weather"]]
    diag["kit-mermaid + Canvas 图表"]
  end
  subgraph targetG["渲染目标"]
    app(["主应用 · 永远 variant 1"])
    gal(["画廊 · variant 1–3 比对"])
  end
  tok --> forms
  tok --> disp
  ico --> forms
  forms --> cards
  disp --> cards
  disp --> diag
  cards --> app
  cards --> gal
  diag --> gal`,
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
				diagram: `flowchart TD
  subgraph callerG["调用方"]
    ui(["shared/ui"])
    bridge(["宿主桥"])
  end
  subgraph apiG["本地 API · loopback / UDS"]
    listen[["本地端口 / UDS 监听"]]
    ver{"CONTRACT_VERSION 只增不改"}
    router["路由与类型导出"]
  end
  subgraph coreG["下游运行时"]
    chat["聊天管线"]
    store[("Store 确定性状态转移")]
  end
  ui --> listen
  bridge --> listen
  listen --> ver
  ver --> router
  router --> chat
  router --> store`,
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
				diagram: `flowchart TD
  in(["用户 / IM 消息"]) --> dw[["消息双写落盘"]]
  dw --> cls{"classify 意图分类"}
  subgraph turnG["执行与调度"]
    fg["前台快回合 ≤8s"]
    bg["后台任务排队"]
  end
  subgraph repG["汇报回合"]
    tpl["{{report}} 模板展开"]
    mute{"[无需汇报] 静默过滤"}
  end
  cls -->|轻对话| fg
  cls -->|长任务| bg
  fg --> tpl
  bg -.->|进度/终态| tpl
  tpl --> mute
  mute -->|输出| out(["推送至会话流"])`,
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
				diagram: `flowchart TD
  subgraph fgG["前台对话 Agent"]
    fg(["即时响应与追问"])
    ctx[["近期对话上下文注入"]]
  end
  subgraph bgG["后台执行 Agent"]
    run["后台任务执行"]
    ctrl{"任务级 steer / cancel"}
    tick["Tick 退避检查 30s×2ⁿ ≤4"]
  end
  subgraph outG["状态与汇报"]
    sm[("任务状态机")]
    rep(["汇报回合"])
  end
  fg --> ctx
  ctx --> run
  fg -->|纠偏/取消| ctrl
  ctrl --> run
  tick -.->|巡检| run
  run --> sm
  sm --> rep`,
			},
			{
				id: "tasks",
				title: "任务状态机",
				path: "apps/cli/src/runtime::task",
				duties: ["确定性转移（非法转移拒绝 + 事件序号）", "排队超时 / 终态推送（task.terminal）"],
				nonDuties: ["由模型或 UI 决定状态"],
				files: ["apps/cli/src/runtime/", "apps/cli/src/store/"],
				diagram: `flowchart TD
  q(["Queued 排队中"]) --> guard{"确定性转移校验 + 事件序号"}
  guard -->|合法| r["Running 执行中"]
  guard -->|非法转移| rej{{"直接拒绝"}}
  r --> done{"终态判定"}
  done --> ok(["Succeeded"])
  done --> fail(["Failed / Timeout"])
  done --> cancel(["Cancelled"])
  ok --> push[["task.terminal 终态推送"]]
  fail --> push
  cancel --> push
  push --> db[("Store 持久化")]`,
			},
			{
				id: "policy",
				title: "策略引擎",
				path: "apps/cli/src（policy）",
				duties: ["风险等级与放行判定：确定性、可审计、只能收紧", "高危接口永不授予可下发模块"],
				nonDuties: ["模糊放行；为通过测试而弱化"],
				files: ["docs/PERMISSIONS.md"],
				diagram: `flowchart TD
  req(["工具 / 能力调用请求"]) --> risk{"风险分级评估"}
  subgraph ruleG["策略判定（确定性 · 只能收紧）"]
    low["低危 · 自动放行"]
    mid["中危 · 触发审批"]
    high{{"高危 · 禁止授予可下发模块"}}
  end
  risk -->|Low| low
  risk -->|Medium| mid
  risk -->|High| high
  low --> exec[["ToolExecutor 执行"]]
  mid --> appr["审批弹窗复核"]
  high --> deny(["拒绝并写入审计"])`,
			},
			{
				id: "approval",
				title: "审批",
				path: "apps/cli/src（approval）",
				duties: ["决定由应用内 Kit 审批弹窗采集，经宿主桥转发给 CLI", "放行 / 哈希复核 / 状态转移仍由 CLI 独断"],
				nonDuties: ["宿主或模块代做决定"],
				files: ["docs/adr/ADR-0035*"],
				diagram: `flowchart TD
  pol(["策略引擎要求审批"]) --> hash[["生成请求摘要哈希"]]
  subgraph uiG["应用内采集"]
    bridge["宿主桥转发"]
    modal["Kit 审批弹窗"]
  end
  subgraph cliG["CLI 独断裁决"]
    verify{"哈希与有效期复核"}
    allow(["放行至 Executor"])
    reject(["拒绝并记录终态"])
  end
  hash --> bridge
  bridge --> modal
  modal -->|用户确认/拒绝| verify
  verify -->|通过| allow
  verify -->|不匹配/拒绝| reject`,
			},
			{
				id: "executor",
				title: "工具与 Executor",
				path: "apps/cli/src（tool）",
				duties: ["工具注册表 + ToolExecutor：策略前置 + 幂等键 + 审计", "所有工具同路过 Executor，无旁路执行入口"],
				nonDuties: ["未知结果盲目重放", "绕过策略直接下发高危接口"],
				files: ["apps/cli/src/loop/"],
				diagram: `flowchart TD
  subgraph srcG["统一工具来源"]
    builtin["内置工具"]
    mcp["MCP 外部工具"]
  end
  reg[["工具注册表 Registry"]]
  subgraph execG["ToolExecutor（唯一执行通道）"]
    pol{"策略前置校验"}
    idem["幂等键防盲目重放"]
    run["沙箱 / 工具调用"]
  end
  audit[("审计日志 & Store")]
  builtin --> reg
  mcp --> reg
  reg --> pol
  pol --> idem
  idem --> run
  run --> audit`,
			},
			{
				id: "store",
				title: "存储",
				path: "apps/cli/src/store",
				duties: ["schema_version 迁移，向前兼容不支持隐式降级", "日志与持久化不落密钥与正文"],
				nonDuties: ["跨版本隐式降级"],
				files: ["docs/DATA_MODEL.md"],
				diagram: `flowchart TD
  subgraph writeG["写入来源"]
    api["本地 API"]
    task["任务状态机"]
    exec["ToolExecutor 审计"]
  end
  subgraph guardG["安全与迁移守卫"]
    mig{"schema_version 向前迁移"}
    redact[["脱敏过滤 · 不落密钥与正文"]]
  end
  db[("本地持久化 Store")]
  log[("脱敏运行日志")]
  api --> mig
  task --> mig
  exec --> redact
  mig -->|拒绝隐式降级| db
  redact --> log
  redact --> db`,
			},
			{
				id: "im",
				title: "IM 绑定",
				path: "apps/cli/src（IM，ADR-0041/0042）",
				duties: ["五通道（含 Telegram / Slack）绑当前助理", "自动回复走聊天管线，群聊 @ 制"],
				nonDuties: ["WhatsApp 暂不接", "通道内自建业务逻辑"],
				files: ["docs/adr/ADR-0041*", "docs/adr/ADR-0042*"],
				diagram: `flowchart TD
  subgraph chG["五通道接入"]
    tg(["Telegram"])
    sl(["Slack"])
    other(["其余绑定通道"])
  end
  subgraph gateG["路由与触发规则"]
    bind["绑定当前助理"]
    rule{"私聊直通 / 群聊 @ 制"}
  end
  subgraph cliG["统一业务管线"]
    chat[["聊天管线"]]
    relay["中转回发自动回复"]
  end
  tg --> bind
  sl --> bind
  other --> bind
  bind --> rule
  rule -->|命中| chat
  chat --> relay`,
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
				diagram: `flowchart TD
  subgraph extG["外部 MCP 服务"]
    s1(["MCP Server A"])
    s2(["MCP Server B"])
  end
  subgraph clientG["标准协议接入 · Reuse-First"]
    mcp[["MCP Client 协议适配"]]
    reg["工具注册表"]
  end
  subgraph cliG["统一管控（无旁路）"]
    exec{"ToolExecutor 策略 + 幂等 + 审计"}
    store[("审计记录")]
  end
  s1 --> mcp
  s2 --> mcp
  mcp --> reg
  reg --> exec
  exec --> store`,
			},
		],
	},
];

/** 架构总览流程图（Mermaid）：按层分色 + 差异化节点形状 + 正交直线连线。 */
export const ARCH_MERMAID = `flowchart TD
  desktop(["桌面壳 apps/desktop"]):::shell
  ios(["iOS 壳 apps/mobile"]):::shell
  server(["中转 apps/server · 身份 · 票据 · 转发 · 限额 · 权益"]):::relay

  subgraph uiG["业务 UI · shared/ui"]
    feed["聊天 feed 回放"]
    fences{"消息卡围栏 card-directive"}
    inbox["卡片一览 · 任务收件箱 · A2UI"]
  end

  subgraph kitG["组件套件 · shared/components"]
    kitc["kit 组件 90+ · tokens"]
    cards[["消息卡（variant 1–3 仅画廊比对）"]]
  end

  subgraph cliG["Agent 运行时 · apps/cli（唯一业务层）"]
    api[["本地 API loopback/UDS · 契约只增不改"]]
    chat["聊天管线 · 双写 + 汇报回合"]
    dual["双 Agent 后台任务 · 上下文注入"]
    tasks["任务状态机 · 终态推送"]
    policy{{"策略引擎 · 确定性 · 只能收紧"}}:::warn
    approval{"审批 · Kit 弹窗经宿主桥"}:::warn
    executor[["工具注册表 + Executor · 幂等键 · 审计"]]
    store[("存储 · schema_version 迁移")]:::db
    im["IM 绑定五通道 · 群聊 @"]
  end

  subgraph extG["外部工具"]
    mcp(["MCP 外部工具"]):::ext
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
  server -->|推送| desktop

  classDef shell fill:rgba(59,130,246,0.14),stroke:#3b82f6,stroke-width:1.6
  classDef relay fill:rgba(99,102,241,0.14),stroke:#6366f1,stroke-width:1.6
  classDef warn fill:rgba(245,158,11,0.15),stroke:#f59e0b,stroke-width:1.6
  classDef db fill:rgba(6,182,212,0.15),stroke:#06b6d4,stroke-width:1.6
  classDef ext fill:rgba(244,63,94,0.14),stroke:#f43f5e,stroke-width:1.6`;

const archSelected = signal("");
/** 分组折叠状态；默认全部展开，与组件侧边栏一致。 */
const expandedArchGroups = signal<Record<string, boolean>>({});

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

/** 左栏：可折叠的架构分组树（与组件侧边栏 LayersPanel 同款设计）。 */
function SubsystemList() {
	const groupOpen = (title: string) => {
		const v = expandedArchGroups()[title];
		return v !== undefined ? v : true;
	};
	const toggleGroup = (title: string) =>
		expandedArchGroups.update((map) => ({
			...map,
			[title]: !(map[title] !== undefined ? map[title] : true),
		}));

	const overviewOpen = () => groupOpen("总览");
	const overviewActive = () => archSelected() === "";

	return (
		<View style={{ width: LAYERS_WIDTH, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}>
			<ScrollShadow
				style={{ flex: 1, minHeight: 0 }}
				edge={color.card}
				scrollbar={false}
				contentStyle={{ paddingHorizontal: space.x2, paddingVertical: space.x2, gap: 2 }}
			>
				{/* 总览分组 */}
				<View style={{ gap: 1 }}>
					<Button
						onPress={() => toggleGroup("总览")}
						accessibilityLabel="架构分组 总览"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x1_5,
							paddingHorizontal: space.x1_5,
							paddingVertical: 6,
							borderRadius: radius.md,
							backgroundColor: overviewActive() ? color.rowActive : "transparent",
						}}
						hoverStyle={{ backgroundColor: overviewActive() ? color.rowActive : color.accent }}
					>
						<If when={overviewOpen()} else={<Icons name="chevron-right" size={13} color={color.iconMuted} />}>
							<Icons name="chevron-down" size={13} color={color.iconMuted} />
						</If>
						<Text
							style={{
								flex: 1,
								fontSize: text.sm.size,
								fontWeight: overviewActive() ? "600" : "500",
								color: overviewActive() ? color.foreground : color.secondaryForeground,
								numberOfLines: 1,
							}}
						>
							总览
						</Text>
						<Badge standalone size="sm" variant="soft">
							1
						</Badge>
					</Button>
					<If when={overviewOpen()}>
						<View style={{ paddingLeft: space.x2, gap: 1 }}>
							<Button
								onPress={() => archSelected.set("")}
								accessibilityLabel="架构 架构总览"
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: space.x2,
									paddingLeft: space.x1 + 14,
									paddingRight: space.x2,
									paddingVertical: 6,
									borderRadius: radius.md,
									backgroundColor: overviewActive() ? color.rowActive : "transparent",
								}}
								hoverStyle={{ backgroundColor: overviewActive() ? color.rowActive : color.accent }}
							>
								<Icons
									name="network"
									size={12}
									color={overviewActive() ? color.foreground : color.iconMuted}
								/>
								<Text
									style={{
										flex: 1,
										fontSize: 12,
										fontWeight: overviewActive() ? "600" : "400",
										color: overviewActive() ? color.foreground : color.secondaryForeground,
										numberOfLines: 1,
									}}
								>
									架构总览
								</Text>
							</Button>
						</View>
					</If>
				</View>

				{/* 分层子系统 */}
				{ARCH_GROUPS.map((group) => {
					const groupActive = () => group.nodes.some((n) => n.id === archSelected());
					const open = () => groupOpen(group.title);
					return (
						<View style={{ gap: 1 }}>
							<Button
								onPress={() => toggleGroup(group.title)}
								accessibilityLabel={`架构分组 ${group.title}`}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: space.x1_5,
									paddingHorizontal: space.x1_5,
									paddingVertical: 6,
									borderRadius: radius.md,
									backgroundColor: groupActive() ? color.rowActive : "transparent",
								}}
								hoverStyle={{ backgroundColor: groupActive() ? color.rowActive : color.accent }}
							>
								<If when={open()} else={<Icons name="chevron-right" size={13} color={color.iconMuted} />}>
									<Icons name="chevron-down" size={13} color={color.iconMuted} />
								</If>
								<Text
									style={{
										flex: 1,
										fontSize: text.sm.size,
										fontWeight: groupActive() ? "600" : "500",
										color: groupActive() ? color.foreground : color.secondaryForeground,
										numberOfLines: 1,
									}}
								>
									{group.title}
								</Text>
								<Badge standalone size="sm" variant="soft">
									{group.nodes.length}
								</Badge>
							</Button>
							<If when={open()}>
								<View style={{ paddingLeft: space.x2, gap: 1 }}>
									<Each of={group.nodes} key={(entry) => entry.id}>
										{(entry) => {
											const itemActive = () => archSelected() === entry().id;
											return (
												<Button
													onPress={() => archSelected.set(entry().id)}
													accessibilityLabel={`架构 ${entry().title}`}
													style={{
														flexDirection: "row",
														alignItems: "center",
														gap: space.x2,
														paddingLeft: space.x1 + 14,
														paddingRight: space.x2,
														paddingVertical: 6,
														borderRadius: radius.md,
														backgroundColor: itemActive() ? color.rowActive : "transparent",
													}}
													hoverStyle={{ backgroundColor: itemActive() ? color.rowActive : color.accent }}
												>
													<Icons
														name="box"
														size={12}
														color={itemActive() ? color.foreground : color.iconMuted}
													/>
													<Text
														style={{
															flex: 1,
															fontSize: 12,
															fontWeight: itemActive() ? "600" : "400",
															color: itemActive() ? color.foreground : color.secondaryForeground,
															numberOfLines: 1,
														}}
													>
														{entry().title}
													</Text>
												</Button>
											);
										}}
									</Each>
								</View>
							</If>
						</View>
					);
				})}
			</ScrollShadow>
		</View>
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
							在左栏选一个子系统，中间会切换到该子系统的专属架构图，这里给出它的负责 / 不负责与关键文件。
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
	const activeNode = () => ARCH_GROUPS.flatMap((group) => group.nodes).find((entry) => entry.id === archSelected());
	const activeCode = () => activeNode()?.diagram ?? ARCH_MERMAID;
	const activeTitle = () => (activeNode() ? `${activeNode()!.title} · 架构图` : "Pally 架构");
	const activeHeading = () => (activeNode() ? `${activeNode()!.title} 架构图` : "Pally 架构总览");
	const activeSubtitle = () =>
		activeNode()
			? `${activeNode()!.path} · ${activeNode()!.duties[0] ?? ""}`
			: "Mermaid 流程图覆盖宿主壳、业务 UI、套件与 Agent 运行时各环节；左栏点选子系统可切换专属架构图并查看负责 / 不负责与关键文件。口径以 docs/ARCHITECTURE.md 为真相源。";

	return (
		<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
			<SubsystemList />
			<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x4, paddingBottom: space.x6 }}>
				<View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.x3 }}>
					<View style={{ flex: 1, gap: space.x1_5 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
							{activeHeading()}
						</Text>
						<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
							{activeSubtitle()}
						</Text>
					</View>
					<If when={activeNode() !== undefined}>
						<StyledButton
							label="返回总览"
							variant={3}
							size="sm"
							onPress={() => archSelected.set("")}
						/>
					</If>
				</View>
				<View style={{ paddingTop: space.x3 }}>
					<MermaidDiagram code={activeCode} height={640} title={activeTitle} />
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

/** 顶栏搜索面板点选子系统时选中它（中间图表与右栏详情跟着走）。 */
export function selectArchNode(id: string): void {
	archSelected.set(id);
}

/** 当前选中的架构子系统 id（空串表示总览，供 App 持久化浏览位置）。 */
export function currentArchNode(): string {
	return archSelected();
}

/** 校验子系统 id 是否存在（供恢复持久化状态时防失效）。 */
export function hasArchNode(id: string): boolean {
	return ARCH_GROUPS.some((group) => group.nodes.some((entry) => entry.id === id));
}

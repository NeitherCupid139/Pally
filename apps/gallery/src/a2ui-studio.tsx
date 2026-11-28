// A2UIStudio —— A2UI v1.0 结构化 JSON → Pally 动态原语卡片实时演示页。
//
// 展示两类能力：
//   1. 重做为 Pally Kit 视觉风格的 A2UI Basic Catalog 原语（白卡、分段药丸 Tabs、圆角输入/滑块/复选/主按钮）；
//   2. 6 大动态数据卡片原型（SwapCard / GaugeCard / RingCard / WaveCard / ScheduleCard / SpotlightCard）
//      通过纯结构化 JSON（含 @path 数据绑定）动态派生任意领域卡片，无需为每个长尾场景硬编码组件。

import { Scroll, Text, View, signal } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { WIDGET_CARD_SHADOW, WIDGET_NUM } from "../../../shared/components/src/kit/kit-widget";
import { A2UI_BASIC_CATALOG_ID, A2UI_PALLY_CATALOG_ID } from "../../../shared/ui/src/a2ui/protocol";
import { A2UISurfacePreview } from "../../../shared/ui/src/a2ui/renderer";

interface Preset {
	id: string;
	label: string;
	tag: string;
	envelope: Record<string, unknown>;
}

const PRESETS: Preset[] = [
	{
		id: "basic-form",
		label: "Basic 原语表单",
		tag: "Basic Catalog · Pally Kit 重做",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-basic",
				catalogId: A2UI_BASIC_CATALOG_ID,
				components: [
					{ id: "root", component: "Card", child: "body" },
					{ id: "body", component: "Column", children: ["header", "div1", "tabs", "div2", "actions"] },
					{ id: "header", component: "Row", align: "center", justify: "spaceBetween", children: ["titleCol", "iconBadge"] },
					{ id: "titleCol", component: "Column", children: ["title", "sub"] },
					{ id: "title", component: "Text", text: { "@call": "formatString", args: { value: "会议纪要设置 · ${/form/title}" } } },
					{ id: "sub", component: "Text", variant: "caption", text: "全部由 A2UI Basic 原语渲染，已统一为 Pally Kit 视觉规范" },
					{ id: "iconBadge", component: "Icon", name: "settings" },
					{ id: "div1", component: "Divider" },
					{
						id: "tabs",
						component: "Tabs",
						tabs: [
							{ title: "基础配置", child: "tabBasic" },
							{ title: "通知策略", child: "tabNotify" },
						],
					},
					{ id: "tabBasic", component: "Column", children: ["nameField", "budgetSlider", "modePicker"] },
					{ id: "nameField", component: "TextField", label: "主题名称", value: { "@path": "/form/title" }, placeholder: "输入主题" },
					{ id: "budgetSlider", component: "Slider", label: "摘要详略度（%）", min: 20, max: 100, steps: 8, value: { "@path": "/form/detail" } },
					{
						id: "modePicker",
						component: "ChoicePicker",
						label: "输出语言",
						variant: "singleSelection",
						value: { "@path": "/form/lang" },
						options: [
							{ label: "简体中文", value: "zh" },
							{ label: "English", value: "en" },
							{ label: "中英双语", value: "bi" },
						],
					},
					{ id: "tabNotify", component: "Column", children: ["chkSync", "dateInput"] },
					{ id: "chkSync", component: "CheckBox", label: "会后自动同步到日历并提醒参会人", value: { "@path": "/form/autoSync" } },
					{ id: "dateInput", component: "DateTimeInput", label: "截止日期", enableDate: true, value: { "@path": "/form/due" } },
					{ id: "div2", component: "Divider" },
					{ id: "actions", component: "Row", justify: "end", children: ["cancelBtn", "saveBtn"] },
					{ id: "cancelBtn", component: "Button", variant: "secondary", child: "cancelTxt", action: { event: { name: "reset_form" } } },
					{ id: "cancelTxt", component: "Text", text: "重置" },
					{
						id: "saveBtn",
						component: "Button",
						variant: "primary",
						child: "saveTxt",
						action: {
							event: {
								name: "save_settings",
								context: { title: { "@path": "/form/title" }, detail: { "@path": "/form/detail" }, lang: { "@path": "/form/lang" } },
							},
						},
					},
					{ id: "saveTxt", component: "Text", text: "保存配置" },
				],
				dataModel: {
					form: {
						title: "Q4 产品规划",
						detail: 70,
						lang: "zh",
						autoSync: true,
						due: "2026-12-05",
					},
				},
			},
		},
	},
	{
		id: "swap-fuel",
		label: "SwapCard · 油电成本",
		tag: "Pally Card Catalog · 动态换算",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-swap",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "SwapCard",
						size: "medium",
						from: {
							label: "燃油车 · 500 km",
							value: { "@path": "/trip/gasCost" },
							subtitle: "百公里 7.8 L · 92# ¥7.65/L",
							badge: { code: "GAS", symbol: "油", bg: "#F97316" },
						},
						to: {
							label: "纯电车 · 500 km",
							value: { "@path": "/trip/evCost" },
							subtitle: "百公里 15.2 kWh · 家充 ¥0.56/度 · 省 ¥256",
							badge: { code: "EV", symbol: "电", bg: "#10B981" },
						},
					},
				],
				dataModel: { trip: { gasCost: "¥298.4", evCost: "¥42.6" } },
			},
		},
	},
	{
		id: "gauge-score",
		label: "GaugeCard · 性能评分",
		tag: "Pally Card Catalog · 弧形仪表盘",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-gauge",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "GaugeCard",
						size: "medium",
						title: "Lighthouse 综合性能",
						valueText: { "@path": "/perf/score" },
						unit: "分",
						subtitle: "首屏渲染极快 · 超过 92% 同类站点",
						position: 0.91,
						activeSegment: 2,
						segments: [
							{ weight: 50, color: "#EF4444", label: "较差", range: "0–49" },
							{ weight: 40, color: "#F59E0B", label: "一般", range: "50–89" },
							{ weight: 10, color: "#10B981", label: "优秀", range: "90–100" },
						],
						metrics: [
							{ label: "LCP", value: "1.1", unit: "s" },
							{ label: "CLS", value: "0.02" },
							{ label: "INP", value: "48", unit: "ms" },
						],
						note: "由 CLI 实测结果灌入 A2UI dataModel",
					},
				],
				dataModel: { perf: { score: "94" } },
			},
		},
	},
	{
		id: "ring-spend",
		label: "RingCard · 月度开支",
		tag: "Pally Card Catalog · 环形占比",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-ring",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "RingCard",
						size: "medium",
						title: "11 月账单构成",
						badgeText: "结余 32%",
						badgeColor: "#10B981",
						centerValue: { "@path": "/bill/total" },
						centerLabel: "本月总支出",
						slices: [
							{ label: "居住与水电", value: 4800, color: "#3B82F6", display: "¥4,800", sub: "52%" },
							{ label: "餐饮日用", value: 2650, color: "#10B981", display: "¥2,650", sub: "29%" },
							{ label: "交通出行", value: 1120, color: "#F59E0B", display: "¥1,120", sub: "12%" },
							{ label: "订阅与影音", value: 640, color: "#8B5CF6", display: "¥640", sub: "7%" },
						],
						note: "同一 RingCard 原语，无需单独维护 ExpenseCard",
					},
				],
				dataModel: { bill: { total: "¥9,210" } },
			},
		},
	},
	{
		id: "wave-trend",
		label: "WaveCard · 电量/负载",
		tag: "Pally Card Catalog · 趋势波形",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-wave",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "WaveCard",
						size: "medium",
						title: "服务 QPS 24h 曲线",
						badgeText: "健康",
						valueText: { "@path": "/qps/peak" },
						unit: "req/s",
						subtitle: "晚高峰 20:30 达到峰值，未触及限流阈值",
						points: [0.18, 0.14, 0.12, 0.15, 0.28, 0.46, 0.62, 0.58, 0.64, 0.78, 0.86, 0.52],
						color: "#0EA5E9",
						refLine: 0.9,
						highlightIndex: 10,
						metrics: [
							{ label: "均值", value: "1,420", unit: "/s" },
							{ label: "P99 延迟", value: "38", unit: "ms" },
							{ label: "错误率", value: "0.01", unit: "%" },
						],
						note: "虚线为 3,500 req/s 告警水位",
					},
				],
				dataModel: { qps: { peak: "3,180" } },
			},
		},
	},
	{
		id: "schedule-release",
		label: "ScheduleCard · 发布窗口",
		tag: "Pally Card Catalog · 分组排期",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-schedule",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "ScheduleCard",
						size: "medium",
						title: "v2.4 发布排期",
						subtitle: "2 个阶段 · 均已通过 CI 门禁",
						groups: [
							{
								tab: "灰度",
								tabSub: "2",
								heading: "灰度放量 · 10%",
								meta: "周五 14:00 起观察 2 小时",
								items: [
									{ title: "合并 CLI 契约与 A2UI Catalog", subtitle: "14:00 · 自动化验证", trailing: "已完成", color: "#10B981", done: true },
									{ title: "桌面端与 iOS 灰度推送", subtitle: "14:30 · 监控崩溃率与延迟", trailing: "进行中", color: "#3B82F6" },
								],
							},
							{
								tab: "全量",
								tabSub: "2",
								heading: "全量发布 · 100%",
								meta: "周六 10:00 窗口",
								items: [
									{ title: "开放全量更新", subtitle: "10:00 · CDN 刷新", trailing: "待开始", color: "#8B5CF6" },
									{ title: "发布变更日志", subtitle: "10:30 · Release Notes", trailing: "待开始", color: "#F59E0B" },
								],
							},
						],
					},
				],
				dataModel: {},
			},
		},
	},
	{
		id: "spotlight-launch",
		label: "SpotlightCard · 上线倒数",
		tag: "Pally Card Catalog · 氛围里程碑",
		envelope: {
			version: "1.0",
			createSurface: {
				surfaceId: "studio-spotlight",
				catalogId: A2UI_PALLY_CATALOG_ID,
				components: [
					{
						id: "root",
						component: "SpotlightCard",
						size: "medium",
						title: "Pally 2.0 正式发布",
						subtitle: "2026-12-15 10:00 · 剩余 17 天",
						accent: "#6366F1",
						plateTop: "DEC",
						plateMain: "15",
						badgeText: "冲刺中",
						progress: { ratio: 0.78, label: "里程碑完成度", value: "78%" },
						stats: [
							{ label: "剩余阻塞", value: "2 项", accent: "#6366F1" },
							{ label: "用例通过", value: "352 / 352" },
							{ label: "负责人", value: "Core 团队" },
						],
						note: "同一 SpotlightCard 原语即可覆盖所有倒数日与里程碑",
					},
				],
				dataModel: {},
			},
		},
	},
];

export function A2UIStudioDemo() {
	const activeIdx = signal(0);
	const lastAction = signal("");
	const current = () => PRESETS[activeIdx()] ?? PRESETS[0]!;

	return (
		<View style={{ width: "100%", gap: 18 }}>
			{/* 顶部预设切换：直接复用套件 Tabs（滑动白药丸分段控件） */}
			<Tabs
				tabs={PRESETS.map((p) => p.label)}
				active={() => activeIdx()}
				onChange={(i) => {
					activeIdx.set(i);
					lastAction.set("");
				}}
				size="sm"
				label="A2UI 预设切换"
			/>

			{/* 实时渲染结果 */}
			<View style={{ gap: 10 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 12, fontWeight: "600", color: T.muted }}>{() => current().tag}</Text>
					{() =>
						lastAction() ? (
							<View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: T.accentSoft }}>
								<Text style={{ fontSize: 11.5, fontWeight: "600", color: T.accent, ...WIDGET_NUM }}>
									已触发动作：{lastAction()}
								</Text>
							</View>
						) : null
					}
				</View>
				<A2UISurfacePreview
					envelope={() => current().envelope}
					onAction={(name, ctx) => lastAction.set(`${name} ${JSON.stringify(ctx)}`)}
				/>
			</View>

			{/* 结构化 A2UI JSON 源码 */}
			<View
				style={{
					width: "100%",
					maxWidth: 620,
					padding: 16,
					borderRadius: 20,
					backgroundColor: T.surface,
					boxShadow: WIDGET_CARD_SHADOW,
					gap: 8,
				}}
			>
				<Text style={{ fontSize: 12, fontWeight: "600", color: T.muted }}>
					结构化 A2UI v1.0 JSON（AI 只需输出此 JSON 即可动态渲染上方界面）
				</Text>
				<Scroll style={{ maxHeight: 240 }}>
					<Text
						style={{
							fontSize: 11.5,
							lineHeight: 17,
							fontFamily: "monospace",
							color: T.foreground,
						}}
					>
						{() => JSON.stringify(current().envelope, null, 2)}
					</Text>
				</Scroll>
			</View>
		</View>
	);
}

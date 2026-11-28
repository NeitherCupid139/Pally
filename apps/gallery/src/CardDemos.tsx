// 卡片组件活示例表：覆盖 shared/components/src/kit/ 下的全部卡片围栏组件，
// 供 demos.tsx 合并进 DEMOS。每张卡片默认同屏展示 small（300×300）与 medium（600×300）。

import { View, type JSX } from "nsh";
import { FxCard } from "../../../shared/components/src/kit/kit-fx";
import { WordCard } from "../../../shared/components/src/kit/kit-word";
import { CompareCard } from "../../../shared/components/src/kit/kit-compare";
import { TripCard } from "../../../shared/components/src/kit/kit-trip";
import { PaletteCard } from "../../../shared/components/src/kit/kit-palette";
import { TimelineCard } from "../../../shared/components/src/kit/kit-timeline";
import { HabitCard } from "../../../shared/components/src/kit/kit-habit";
import { SnippetCard } from "../../../shared/components/src/kit/kit-snippet";
import { SplitCard } from "../../../shared/components/src/kit/kit-split";
import { ChartCard } from "../../../shared/components/src/kit/kit-chart";
import { ExpenseCard } from "../../../shared/components/src/kit/kit-expense";
import { GoalCard } from "../../../shared/components/src/kit/kit-goal";
import { ConvertCard } from "../../../shared/components/src/kit/kit-convert";
import { LinksCard } from "../../../shared/components/src/kit/kit-links";
import { LoanCard } from "../../../shared/components/src/kit/kit-loan";
import { BmiCard } from "../../../shared/components/src/kit/kit-bmi";
import { ShortcutCard } from "../../../shared/components/src/kit/kit-shortcut";
import { GitDiffCard } from "../../../shared/components/src/kit/kit-gitdiff";
import { DecisionCard } from "../../../shared/components/src/kit/kit-decision";
import { WorldClockCard } from "../../../shared/components/src/kit/kit-worldclock";
import { PasswordCard } from "../../../shared/components/src/kit/kit-password";
import { CronCard } from "../../../shared/components/src/kit/kit-cron";
import { QuoteCard } from "../../../shared/components/src/kit/kit-quote";
import { MonthCard } from "../../../shared/components/src/kit/kit-month";
import { BudgetCard } from "../../../shared/components/src/kit/kit-budget";
import { PickCard } from "../../../shared/components/src/kit/kit-pick";
import { QuizCard } from "../../../shared/components/src/kit/kit-quiz";
import { WorkoutCard } from "../../../shared/components/src/kit/kit-workout";
import { ScorecardCard } from "../../../shared/components/src/kit/kit-scorecard";
import { QrCard } from "../../../shared/components/src/kit/kit-qrcode";
import { SavingsCard } from "../../../shared/components/src/kit/kit-savings";
import { RegexCard } from "../../../shared/components/src/kit/kit-regex";
import { TextStatsCard } from "../../../shared/components/src/kit/kit-textstats";
import { SleepCard } from "../../../shared/components/src/kit/kit-sleep";
import { SunCard } from "../../../shared/components/src/kit/kit-sun";
import { TdeeCard } from "../../../shared/components/src/kit/kit-tdee";
import { ElementCard } from "../../../shared/components/src/kit/kit-element";
import { EpochCard } from "../../../shared/components/src/kit/kit-epoch";
import { AqiCard } from "../../../shared/components/src/kit/kit-aqi";
import { Base64Card } from "../../../shared/components/src/kit/kit-base64";
import { UnitPriceCard } from "../../../shared/components/src/kit/kit-unitprice";
import { BurnCard } from "../../../shared/components/src/kit/kit-burn";
import { PaceCard } from "../../../shared/components/src/kit/kit-pace";
import { FuelCard } from "../../../shared/components/src/kit/kit-fuel";
import { PercentCard } from "../../../shared/components/src/kit/kit-percent";
import { RadixCard } from "../../../shared/components/src/kit/kit-radix";
import { CaffeineCard } from "../../../shared/components/src/kit/kit-caffeine";
import { AgeCard } from "../../../shared/components/src/kit/kit-age";
import { SalaryCard } from "../../../shared/components/src/kit/kit-salary";
import { WaterCard } from "../../../shared/components/src/kit/kit-water";
import { DownloadCard } from "../../../shared/components/src/kit/kit-download";
import { GradeCard } from "../../../shared/components/src/kit/kit-grade";
import { RatioCard } from "../../../shared/components/src/kit/kit-ratio";
import { CalcCard } from "../../../shared/components/src/kit/kit-calc";
import { DiscountCard } from "../../../shared/components/src/kit/kit-discount";
import { PlaybackCard } from "../../../shared/components/src/kit/kit-playback";
import { EtaCard } from "../../../shared/components/src/kit/kit-eta";
import { DistanceCard } from "../../../shared/components/src/kit/kit-distance";
import { NumCnCard } from "../../../shared/components/src/kit/kit-numcn";
import { InstallmentCard } from "../../../shared/components/src/kit/kit-installment";
import { PregnancyCard } from "../../../shared/components/src/kit/kit-pregnancy";
import { IdCardCard } from "../../../shared/components/src/kit/kit-idcard";
import { TipCard } from "../../../shared/components/src/kit/kit-tip";
import { VatCard } from "../../../shared/components/src/kit/kit-vat";
import { TargetCard } from "../../../shared/components/src/kit/kit-target";
import { PowerCard } from "../../../shared/components/src/kit/kit-power";
import { ParkingCard } from "../../../shared/components/src/kit/kit-parking";
import { TileCard } from "../../../shared/components/src/kit/kit-tile";
import { BodyFatCard } from "../../../shared/components/src/kit/kit-bodyfat";
import { SubscriptionCard } from "../../../shared/components/src/kit/kit-subscription";
import { ContrastCard } from "../../../shared/components/src/kit/kit-contrast";
import { OneRepMaxCard } from "../../../shared/components/src/kit/kit-onerepmax";
import { MacrosCard } from "../../../shared/components/src/kit/kit-macros";
import { SubnetCard } from "../../../shared/components/src/kit/kit-subnet";
import { RoiCard } from "../../../shared/components/src/kit/kit-roi";
import { StepsCard } from "../../../shared/components/src/kit/kit-steps";
import { InflateCard } from "../../../shared/components/src/kit/kit-inflate";
import { HourlyCard } from "../../../shared/components/src/kit/kit-hourly";
import { OvertimeCard } from "../../../shared/components/src/kit/kit-overtime";
import { PaintCard } from "../../../shared/components/src/kit/kit-paint";
import { DeficitCard } from "../../../shared/components/src/kit/kit-deficit";
import { TodoCard } from "../../../shared/components/src/kit/kit-todo";
import { CountdownCard } from "../../../shared/components/src/kit/kit-countdown";
import { TranslateCard } from "../../../shared/components/src/kit/kit-translate";
import { RecipeCard } from "../../../shared/components/src/kit/kit-recipe";
import { MusicCard } from "../../../shared/components/src/kit/kit-music";
import { MermaidDiagram } from "../../../shared/components/src/kit/kit-diagram";
import { type WidgetSize } from "../../../shared/components/src/kit/kit-widget";
import { VaultCard } from "../../../shared/components/src/kit/kit-vault";
import { MetricCard } from "../../../shared/components/src/kit/kit-metric";
import { RecordCard } from "../../../shared/components/src/kit/kit-record";
import { SwapCard } from "../../../shared/components/src/kit/kit-swap";
import { CardSizes } from "./card-size";
import { UI4AStudioDemo } from "./ui4a-studio";

/** 同一条卡的多个设计档，每档同屏展示 small 与 medium。 */
function Variants(props: { designs: { label: string; render: (size: WidgetSize) => JSX.Element }[] }) {
	return (
		<View style={{ gap: 28 }}>
			{props.designs.map((design) => (
				<CardSizes title={design.label} render={design.render} />
			))}
		</View>
	);
}

export const CARD_DEMOS: Record<string, () => JSX.Element> = {
	"ui4a-studio": () => <UI4AStudioDemo />,
	"vault-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 纯白代码片段（code · 浅灰凹槽 + 轻量着色）",
					render: (size) => (
						<VaultCard
							size={size}
							variant="code"
							title="debounce.ts"
							badge="TypeScript"
							content={`// 防抖封装\nexport function debounce(fn: () => void, ms = 300) {\n  let timer = 0;\n  return () => { clearTimeout(timer); timer = setTimeout(fn, ms); };\n}`}
							note="浅灰内陷代码槽 + 一键复制，彻底告别突兀黑块"
						/>
					),
				},
				{
					label: "派生 2 · Git Diff 审查（diff）",
					render: (size) => (
						<VaultCard
							size={size}
							variant="diff"
							title="kit-navigation.tsx"
							badge="diff"
							lines={[
								{ kind: "ctx", text: "const isControlled = props.active !== undefined;" },
								{ kind: "del", text: "const internalActive = signal(0);" },
								{ kind: "add", text: "const selection = createSelection({ items: tabItems, mode: 'single' });" },
								{ kind: "add", text: "const roving = createRovingFocus({ items: tabItems, orientation: 'horizontal' });" },
							]}
						/>
					),
				},
				{
					label: "派生 3 · 本机密码（secret · 同原语派生 PasswordCard）",
					render: (size) => <PasswordCard size={size} title="WiFi 密码" length={16} exclude="ambiguous" />,
				},
				{
					label: "派生 4 · 键值参数表（kv · 点选复制）",
					render: (size) => (
						<VaultCard
							size={size}
							variant="kv"
							title="IPv4 子网 · 10.24.8.0/22"
							badge="CIDR"
							entries={[
								{ key: "网络地址", value: "10.24.8.0", accent: "#2563EB" },
								{ key: "广播地址", value: "10.24.11.255" },
								{ key: "可用主机", value: "1,022 台", accent: "#16A34A" },
								{ key: "子网掩码", value: "255.255.252.0" },
							]}
						/>
					),
				},
				{
					label: "派生 5 · 二维码（qr）",
					render: (size) => (
						<VaultCard
							size={size}
							variant="qr"
							title="连接 Pally 移动端"
							badge="QR"
							content="https://pally.ai/pair?code=849201"
							caption="扫码自动填充本机配对码"
						/>
					),
				},
			]}
		/>
	),
	"metric-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 纯白精密倒数时计（dial · 重做 DateCard）",
					render: (size) => <CountdownCard size={size} title="2027 新年倒数" date="2027-01-01" tag="目标日" />,
				},
				{
					label: "派生 2 · 纯白精密专注计时（timer · 重做 TimerCard）",
					render: (size) => <MetricCard size={size} variant="timer" title="深度专注" subtitle="拖动刻度或按方向键调时长" minutes={25} />,
				},
				{
					label: "派生 3 · 200° 弧形仪表盘（gauge）",
					render: (size) => <BmiCard size={size} title="体检 BMI" height={170} weight={65} age={28} />,
				},
				{
					label: "派生 4 · 360° 环形占比（ring）",
					render: (size) => (
						<MetricCard
							size={size}
							variant="ring"
							title="11 月账单构成"
							badgeText="结余 32%"
							accent="#10B981"
							valueText="¥9,210"
							subtitle="本月总支出"
							slices={[
								{ label: "居住与水电", value: 4800, color: "#3B82F6", display: "¥4,800", sub: "52%" },
								{ label: "餐饮日用", value: 2650, color: "#10B981", display: "¥2,650", sub: "29%" },
								{ label: "交通出行", value: 1120, color: "#F59E0B", display: "¥1,120", sub: "12%" },
							]}
						/>
					),
				},
			]}
		/>
	),
	"record-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 纯白锯齿小票（receipt · 去黑框重做 ViennaReceipt）",
					render: (size) => (
						<RecordCard
							size={size}
							variant="receipt"
							title="VIENNA COFFEE ROASTERS"
							subtitle="NO.00419 · 2026-11-28 09:15"
							status="已支付"
							items={[
								{ label: "Flat White ×2", value: "€8.40", sub: "燕麦奶 +€0.60" },
								{ label: "Kouign-Amann ×1", value: "€4.20" },
								{ label: "VAT (10%)", value: "€1.26" },
							]}
							details={[
								{ label: "支付方式", value: "Apple Pay · •••• 4821" },
								{ label: "费用分类", value: "差旅餐饮" },
								{ label: "商户城市", value: "Vienna, AT" },
							]}
							totalLabel="TOTAL EUR"
							totalValue="€13.86"
							code="VCR-20261128-00419"
						/>
					),
				},
				{
					label: "派生 2 · 纯白登机牌（pass）",
					render: (size) => (
						<RecordCard
							size={size}
							variant="pass"
							title="NH 920 · 全日空"
							subtitle="2026-12-03 · T2 航站楼"
							accent="#2563EB"
							status="准点"
							fromCode="PVG"
							fromLabel="上海浦东 13:25"
							toCode="NRT"
							toLabel="东京成田 17:15"
							items={[
								{ label: "登机口 / 舱位", value: "D74 · 商务舱", sub: "12:45 开始登机" },
								{ label: "座位号", value: "04A · 靠窗" },
								{ label: "托运行李", value: "2 件 · 32 kg" },
							]}
							code="NH920-PVGNRT-04A"
						/>
					),
				},
				{
					label: "派生 3 · 氛围里程碑（spotlight）",
					render: (size) => (
						<RecordCard
							size={size}
							variant="spotlight"
							title="Pally 2.0 发布"
							subtitle="2026-12-15 10:00 · 剩余 17 天"
							accent="#6366F1"
							status="冲刺中"
							plateTop="DEC"
							plateMain="15"
							progress={{ ratio: 0.78, label: "里程碑进度", value: "78%" }}
							stats={[
								{ label: "剩余阻塞", value: "2 项", accent: "#6366F1" },
								{ label: "用例通过", value: "352 / 352" },
								{ label: "负责人", value: "Core" },
							]}
						/>
					),
				},
			]}
		/>
	),
	"todo-card": () => (
		<CardSizes
			render={(size) => (
				<TodoCard
					size={size}
					title="提醒事项"
					items={[
						{ text: "回设计评审邮件", note: "今天 15:00", done: false },
						{ text: "整理本周工作周报", note: "工作", done: false },
						{ text: "预约下周牙科复查", note: "个人", done: false },
						{ text: "取快递", note: "已完成", done: true },
					]}
					footer="4 条来自提醒事项"
				/>
			)}
		/>
	),
	"countdown-card": () => (
		<CardSizes
			render={(size) => (
				<CountdownCard
					size={size}
					title="考研"
					date="2026-12-20"
					time="08:30 开考"
					tag="考试"
				/>
			)}
		/>
	),
	"habit-card": () => {
		const days = [
			{ date: "2026-11-11", done: true },
			{ date: "2026-11-12", done: true },
			{ date: "2026-11-13", done: false },
			{ date: "2026-11-14", done: true },
			{ date: "2026-11-15", done: true },
			{ date: "2026-11-16", done: true },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 深色连击", render: (size) => <HabitCard size={size} name="早起" days={days} variant={1} /> },
					{ label: "方案 B · 纸面打卡表", render: (size) => <HabitCard size={size} name="早起" days={days} variant={2} /> },
					{ label: "方案 C · 完成率", render: (size) => <HabitCard size={size} name="早起" days={days} variant={3} /> },
				]}
			/>
		);
	},
	"timeline-card": () => {
		const items = [
			{ date: "11-18", label: "功能冻结", desc: "只修 bug", done: true },
			{ date: "11-22", label: "灰度 20%", done: false },
			{ date: "11-25", label: "全量发布" },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 深色轨道", render: (size) => <TimelineCard size={size} title="上线冲刺" items={items} variant={1} /> },
					{ label: "方案 B · 横向步进", render: (size) => <TimelineCard size={size} title="上线冲刺" items={items} variant={2} /> },
					{ label: "方案 C · 变更日志", render: (size) => <TimelineCard size={size} title="上线冲刺" items={items} variant={3} /> },
				]}
			/>
		);
	},
	"worldclock-card": () => {
		// 固定 12:41 UTC 基准时刻：Seattle (04:41 AM 夜间深卡) + New York (07:41 AM 晨曦白卡)，
		// medium 2×2 额外展示 London (12:41 PM 日间白卡) + Tokyo (09:41 PM 夜间深卡)。
		const demoNow = new Date(Date.UTC(2026, 10, 20, 12, 41, 0));
		const items = [
			{ city: "Seattle", offset: -8 },
			{ city: "New York", offset: -5 },
			{ city: "London", offset: 0 },
			{ city: "Tokyo", offset: 9 },
		];
		return <CardSizes render={(size) => <WorldClockCard size={size} items={items} now={demoNow} />} />;
	},
	"month-card": () => {
		const marks = [
			{ date: "2027-01-01", label: "元旦", kind: "holiday" as const },
			{ date: "2027-01-08", label: "答辩", kind: "deadline" as const },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 极简网格", render: (size) => <MonthCard size={size} month="2027-01" marks={marks} variant={1} /> },
					{ label: "方案 B · 深色月历", render: (size) => <MonthCard size={size} month="2027-01" marks={marks} variant={2} /> },
					{ label: "方案 C · 纸面月历", render: (size) => <MonthCard size={size} month="2027-01" marks={marks} variant={3} /> },
				]}
			/>
		);
	},
	"eta-card": () => {
		const legs = [
			{ minutes: 42, label: "高铁" },
			{ minutes: 25, label: "地铁" },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 到达牌", render: (size) => <EtaCard size={size} title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={1} /> },
					{ label: "方案 B · 深色行程", render: (size) => <EtaCard size={size} title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={2} /> },
					{ label: "方案 C · 行程票", render: (size) => <EtaCard size={size} title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={3} /> },
				]}
			/>
		);
	},
	"fx-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 汇率换算（FxCard）",
					render: (size) => (
						<FxCard
							size={size}
							from="USD"
							to="CNY"
							amount={100}
							converted={723.1}
							rate={7.231}
							date="2026-11-13"
						/>
					),
				},
				{
					label: "派生 2 · 单位换算（ConvertCard · 点击下卡胶囊切单位）",
					render: (size) => (
						<ConvertCard
							size={size}
							value={180}
							unit="磅"
							items={[
								{ unit: "公斤", value: 81.6 },
								{ unit: "英石", value: 12.86 },
							]}
						/>
					),
				},
				{
					label: "派生 3 · 进制转换（RadixCard · 点击下卡胶囊切进制）",
					render: (size) => <RadixCard size={size} value={255} base={10} />,
				},
				{
					label: "派生 4 · Base64 编解码（Base64Card）",
					render: (size) => <Base64Card size={size} text="server=prod" mode="encode" />,
				},
				{
					label: "派生 5 · 时间戳换算（EpochCard · 点击下卡胶囊切时区）",
					render: (size) => <EpochCard size={size} ts={1731500000} unit="s" />,
				},
				{
					label: "派生 6 · 中文数字大写（NumCnCard · 点击下卡胶囊切格式）",
					render: (size) => <NumCnCard size={size} value={12300} currency="¥" />,
				},
				{
					label: "派生 7 · 价税分离（VatCard）",
					render: (size) => <VatCard size={size} title="专票" amount={1130} rate={0.13} mode="invent" />,
				},
				{
					label: "派生 8 · 折扣满减（DiscountCard）",
					render: (size) => (
						<DiscountCard
							size={size}
							title="秋冬外套"
							original={599}
							discount={0.8}
							tiers={[{ threshold: 300, off: 40 }]}
						/>
					),
				},
				{
					label: "派生 9 · 倍速播放（PlaybackCard · 点击下卡胶囊切倍速）",
					render: (size) => <PlaybackCard size={size} title="播客长访谈" durationSec={7200} speed={1.5} />,
				},
			]}
		/>
	),
	"split-card": () => (
		<Variants
			designs={[
				{
					label: "分账 · 垫付结算",
					render: (size) => (
						<SplitCard
							size={size}
							title="周末聚餐"
							currency="¥"
							people={["阿明", "小林", "我"]}
							expenses={[
								{ payer: "阿明", amount: 300, note: "晚饭" },
								{ payer: "小林", amount: 96, note: "打车" },
							]}
						/>
					),
				},
				{ label: "小费 · 账单均摊", render: (size) => <TipCard size={size} title="这顿晚餐" bill={368} tipRate={0.15} people={4} /> },
			]}
		/>
	),
	"expense-card": () => {
		const items = [
			{ name: "Travel", amount: 612, category: "travel" },
			{ name: "Housing", amount: 423, category: "home" },
			{ name: "Shopping", amount: 110, category: "shopping" },
			{ name: "Work", amount: 38, category: "work" },
			{ name: "Bills", amount: 26, category: "bills" },
			{ name: "Deliveries", amount: 55, category: "delivery" },
			{ name: "Dining", amount: 816, category: "dining" },
		];
		return (
			<CardSizes
				render={(size) => (
					<ExpenseCard size={size} title="Expenses" currency="$" items={items} />
				)}
			/>
		);
	},
	"budget-card": () => {
		const items = [
			{ category: "餐饮", budget: 3000, spent: 2150 },
			{ category: "交通", budget: 800, spent: 760 },
			{ category: "娱乐", budget: 600, spent: 720 },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 总览", render: (size) => <BudgetCard size={size} title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={1} /> },
					{ label: "方案 B · 深色仪表", render: (size) => <BudgetCard size={size} title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={2} /> },
					{ label: "方案 C · 预算表", render: (size) => <BudgetCard size={size} title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={3} /> },
				]}
			/>
		);
	},
	"loan-card": () => (
		<Variants
			designs={[
				{ label: "房贷 · 月供与利息", render: (size) => <LoanCard size={size} title="首套房" principal={120} rate={3.6} years={30} /> },
				{ label: "分期 · 每期还款与 IRR", render: (size) => <InstallmentCard size={size} title="这台手机分期" principal={12000} months={12} feeRate={0.006} /> },
			]}
		/>
	),
	"savings-card": () => (
		<CardSizes render={(size) => <SavingsCard size={size} title="买车基金" principal={10000} monthly={2000} rate={2.5} years={10} currency="¥" />} />
	),
	"unitprice-card": () => (
		<CardSizes
			render={(size) => (
				<UnitPriceCard
					size={size}
					title="超市比价"
					currency="¥"
					items={[
						{ name: "纯牛奶", price: 12.8, qty: 500, unit: "g" },
						{ name: "酸奶", price: 25, qty: 1000, unit: "g" },
					]}
				/>
			)}
		/>
	),
	"fuel-card": () => (
		<CardSizes render={(size) => <FuelCard size={size} title="自驾去杭州" distanceKm={320} consumption={7.5} price={8.1} />} />
	),
	"salary-card": () => (
		<Variants
			designs={[
				{ label: "税后工资", render: (size) => <SalaryCard size={size} title="10 月工资" gross={25000} social={3000} special={1500} /> },
				{ label: "时薪", render: (size) => <HourlyCard size={size} title="这份 offer" monthly={20000} /> },
				{ label: "加班费", render: (size) => <OvertimeCard size={size} title="这个月的加班" monthly={15000} hours={20} kind="workday" /> },
			]}
		/>
	),
	"discount-card": () => (
		<CardSizes
			render={(size) => <DiscountCard size={size} title="这件外套" original={499} discount={0.8} tiers={[{ threshold: 300, off: 40 }]} />}
		/>
	),
	"vat-card": () => <CardSizes render={(size) => <VatCard size={size} title="这张发票" amount={1130} rate={0.13} />} />,
	"inflate-card": () => <CardSizes render={(size) => <InflateCard size={size} title="婚礼预算" amount={300000} rate={0.03} years={10} />} />,
	"trip-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 行程安排（TripCard · 点击 D1/D2 切天）",
					render: (size) => (
						<TripCard
							size={size}
							title="东京三日"
							meta={{ days: "3 天", budget: "人均 ¥8000" }}
							days={[
								{ label: "D1", title: "经典打卡", items: [{ time: "09:00", name: "浅草寺", place: "台东区", note: "早去避开人流" }, { time: "14:00", name: "晴空塔", place: "墨田区" }] },
								{ label: "D2", title: "海鲜与银座", items: [{ time: "08:30", name: "筑地市场", place: "中央区" }, { time: "13:00", name: "银座逛街" }] },
							]}
							tips={["西瓜卡提前买"]}
						/>
					),
				},
				{
					label: "派生 2 · 项目时间线（TimelineCard · 全部/待办/已完成切换）",
					render: (size) => (
						<TimelineCard
							size={size}
							title="v2.0 发布计划"
							items={[
								{ date: "11-10", label: "接口冻结", desc: "契约 v4 封板", done: true },
								{ date: "11-20", label: "灰度放量", desc: "先开 10% 设备", done: true },
								{ date: "12-01", label: "全量发布", desc: "同步更新文档" },
							]}
						/>
					),
				},
				{
					label: "派生 3 · 训练计划（WorkoutCard）",
					render: (size) => (
						<WorkoutCard
							size={size}
							title="居家练背"
							meta={{ duration: "20 分钟", level: "中级" }}
							items={[
								{ name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" },
								{ name: "超人式", sets: 3, reps: "12" },
								{ name: "平板支撑", sets: 3, reps: "45 秒" },
							]}
						/>
					),
				},
				{
					label: "派生 4 · Cron 调度排期（CronCard · 触发时刻/五域拆解切换）",
					render: (size) => <CronCard size={size} expr="30 9 * * 1-5" desc="工作日早上 9 点半" />,
				},
			]}
		/>
	),
	"recipe-card": () => (
		<CardSizes
			render={(size) => (
				<RecipeCard
					size={size}
					name="番茄炒蛋"
					meta={{ time: "15 分钟", servings: "2 人份", difficulty: "简单" }}
					ingredients={["番茄 2 个", "鸡蛋 3 个"]}
					steps={["番茄切块，鸡蛋打散。", "热锅下油，先炒蛋盛出。", "下番茄炒软，回锅合炒调味。"]}
				/>
			)}
		/>
	),
	"music-card": () => (
		<CardSizes
			render={(size) => <MusicCard size={size} name="夜曲" artist="周杰伦" album="11月的萧邦" state="playing" durationSec={214} positionSec={58} />}
		/>
	),
	"sleep-card": () => <CardSizes render={(size) => <SleepCard size={size} mode="wake" time="07:00" />} />,
	"sun-card": () => <CardSizes render={(size) => <SunCard size={size} place="北京" lat={39.9} lon={116.4} tz={8} />} />,
	"aqi-card": () => <CardSizes render={(size) => <AqiCard size={size} place="上海" aqi={72} pm25={38} pm10={62} o3={88} />} />,
	"age-card": () => <CardSizes render={(size) => <AgeCard size={size} title="生日" date="1995-08-20" />} />,
	"water-card": () => (
		<CardSizes
			render={(size) => (
				<WaterCard size={size} weightKg={60} cups={[{ name: "水杯", ml: 250, at: "08:10" }, { name: "水杯", ml: 250, at: "10:30" }]} />
			)}
		/>
	),
	"distance-card": () => (
		<CardSizes
			render={(size) => (
				<DistanceCard
					size={size}
					title="北京 → 上海"
					from={{ name: "北京", lat: 39.9042, lng: 116.4074 }}
					to={{ name: "上海", lat: 31.2304, lng: 121.4737 }}
				/>
			)}
		/>
	),
	"pregnancy-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 孕周里程碑（PregnancyCard）",
					render: (size) => <PregnancyCard size={size} title="宝宝" lmp="2026-05-10" />,
				},
				{
					label: "派生 2 · 生日与年龄（AgeCard）",
					render: (size) => <AgeCard size={size} title="生日" date="1995-08-20" />,
				},
				{
					label: "派生 3 · 到达时刻（EtaCard）",
					render: (size) => (
						<EtaCard
							size={size}
							title="高铁回家"
							depart="14:20"
							legs={[
								{ minutes: 25, label: "地铁去南站" },
								{ minutes: 140, label: "高铁二等座" },
								{ minutes: 20, label: "打车到家" },
							]}
						/>
					),
				},
			]}
		/>
	),
	"idcard-card": () => <CardSizes render={(size) => <IdCardCard size={size} id="33010219950820123X" />} />,
	"paint-card": () => (
		<Variants
			designs={[
				{ label: "涂料用量", render: (size) => <PaintCard size={size} title="客厅刷墙" lengthM={5} widthM={4} /> },
				{ label: "瓷砖用量", render: (size) => <TileCard size={size} title="客厅铺砖" areaM2={30} /> },
			]}
		/>
	),
	"bmi-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 健康指标（BmiCard）",
					render: (size) => <BmiCard size={size} title="体检 BMI" height={170} weight={65} age={28} />,
				},
				{
					label: "派生 2 · 体脂率估算（BodyFatCard）",
					render: (size) => (
						<BodyFatCard size={size} title="体脂估算" sex="male" heightCm={178} waistCm={85} neckCm={38} weightKg={75} />
					),
				},
				{
					label: "派生 3 · 空气质量（AqiCard）",
					render: (size) => <AqiCard size={size} place="上海" aqi={72} pm25={38} pm10={62} o3={88} />,
				},
				{
					label: "派生 4 · 颜色对比度（ContrastCard）",
					render: (size) => <ContrastCard size={size} title="正文配色" fg="#1E40AF" bg="#EFF6FF" />,
				},
				{
					label: "派生 5 · 热量缺口（DeficitCard · Medium 档可点选日均缺口）",
					render: (size) => <DeficitCard size={size} title="减到 70 公斤" nowKg={78} goalKg={70} />,
				},
			]}
		/>
	),
	"workout-card": () => (
		<CardSizes
			render={(size) => (
				<WorkoutCard
					size={size}
					title="居家练背"
					meta={{ duration: "20 分钟", level: "中级" }}
					items={[
						{ name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" },
						{ name: "超人式", sets: 3, reps: "12" },
						{ name: "平板支撑", sets: 3, reps: "45 秒" },
					]}
				/>
			)}
		/>
	),
	"tdee-card": () => <CardSizes render={(size) => <TdeeCard size={size} sex="female" age={28} height={165} weight={50} activity="light" />} />,
	"burn-card": () => <CardSizes render={(size) => <BurnCard size={size} activity="run" minutes={30} weightKg={65} />} />,
	"pace-card": () => <CardSizes render={(size) => <PaceCard size={size} distanceKm={5} durationSec={1500} />} />,
	"caffeine-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 咖啡因衰减（CaffeineCard）",
					render: (size) => (
						<CaffeineCard
							size={size}
							items={[
								{ name: "冰美式", mg: 150, at: "09:30" },
								{ name: "拿铁", mg: 95, at: "14:30" },
							]}
							bedtime="23:30"
						/>
					),
				},
				{
					label: "派生 2 · 睡眠周期波（SleepCard · 顶栏 Tabs 切周期）",
					render: (size) => <SleepCard size={size} mode="wake" time="07:00" />,
				},
				{
					label: "派生 3 · 日出日落弧（SunCard）",
					render: (size) => <SunCard size={size} place="北京" lat={39.9} lon={116.4} tz={8} />,
				},
				{
					label: "派生 4 · 复利储蓄曲线（SavingsCard）",
					render: (size) => <SavingsCard size={size} title="教育基金" principal={50000} monthly={2000} rate={4.5} years={10} currency="¥" />,
				},
				{
					label: "派生 5 · 通胀购买力（InflateCard · 顶栏 Tabs 切往后/往前）",
					render: (size) => <InflateCard size={size} title="婚礼预算" amount={300000} rate={0.03} years={10} />,
				},
				{
					label: "派生 6 · 回本曲线（RoiCard）",
					render: (size) => <RoiCard size={size} title="开个小店" invest={120000} monthlyProfit={3500} />,
				},
			]}
		/>
	),
	"steps-card": () => <CardSizes render={(size) => <StepsCard size={size} title="今天的步数" steps={8500} />} />,
	"deficit-card": () => <CardSizes render={(size) => <DeficitCard size={size} title="减到 70 公斤" nowKg={78} goalKg={70} />} />,
	"translate-card": () => (
		<CardSizes
			render={(size) => (
				<TranslateCard
					size={size}
					source="The quick brown fox jumps over the lazy dog."
					translated="敏捷的棕色狐狸跳过了懒惰的狗。"
					from="英语"
					to="中文"
				/>
			)}
		/>
	),
	"word-card": () => (
		<CardSizes
			render={(size) => (
				<WordCard
					size={size}
					word="serendipity"
					phonetic="/ˌserənˈdɪpəti/"
					lang="英语"
					meanings={[{ pos: "n.", def: "意外发现珍宝的运气；机缘巧合" }]}
					examples={[{ text: "Finding this café was pure serendipity.", translated: "找到这家咖啡馆纯属机缘巧合。" }]}
					note="联想：serene（宁静）+ dip（浸入）→ 在宁静中撞见惊喜"
				/>
			)}
		/>
	),
	"snippet-card": () => (
		<CardSizes
			render={(size) => (
				<SnippetCard
					size={size}
					title="防抖函数"
					lang="TypeScript"
					code={"function debounce(fn: () => void, ms: number) {\n  let t: number | undefined\n  return () => {\n    clearTimeout(t)\n    t = setTimeout(fn, ms)\n  }\n}"}
					note="首次调用立即安排，连续触发只执行最后一次"
				/>
			)}
		/>
	),
	"gitdiff-card": () => (
		<CardSizes
			render={(size) => (
				<GitDiffCard
					size={size}
					title="把回调改成 async/await"
					lang="TypeScript"
					lines={[
						{ op: "del", text: "fs.readFile(p, (err, d) => {" },
						{ op: "del", text: "  if (err) throw err;" },
						{ op: "del", text: "});" },
						{ op: "add", text: "const d = await fs.promises.readFile(p);" },
						{ op: "add", text: "console.log(d);" },
						{ op: "ctx", text: "" },
					]}
					note="改动建议不会自动应用"
				/>
			)}
		/>
	),
	"shortcut-card": () => (
		<CardSizes
			render={(size) => (
				<ShortcutCard
					size={size}
					title="VS Code 常用"
					items={[
						{ keys: "⌘⇧P", desc: "命令面板" },
						{ keys: "⌥⇧F", desc: "格式化文档" },
						{ keys: "⌘B", desc: "切换侧栏" },
					]}
				/>
			)}
		/>
	),
	"password-card": () => <CardSizes render={(size) => <PasswordCard size={size} title="WiFi 密码" length={16} exclude="ambiguous" />} />,
	"cron-card": () => <CardSizes render={(size) => <CronCard size={size} expr="30 9 * * 1-5" desc="工作日早上 9 点半" />} />,
	"qr-card": () => <CardSizes render={(size) => <QrCard size={size} text="https://nsh.dev/" label="会议室签到" />} />,
	"regex-card": () => (
		<CardSizes
			render={(size) => (
				<RegexCard
					size={size}
					pattern="^\\d{4}-(0[1-9]|1[0-2])$"
					samples={["2026-11", "2026-13", "abc"]}
					note="日期格式校验：只收 01-12 月"
				/>
			)}
		/>
	),
	"textstats-card": () => (
		<CardSizes
			render={(size) => (
				<TextStatsCard
					size={size}
					title="这段简介"
					text={"Pally 是一个本地优先的 AI 助理。\n业务逻辑都跑在本机 CLI 里，界面只是展示。\n\n一段用来统计的示例文字。"}
				/>
			)}
		/>
	),
	"element-card": () => <CardSizes render={(size) => <ElementCard size={size} z={26} />} />,
	"download-card": () => (
		<CardSizes
			render={(cardSize) => (
				<DownloadCard cardSize={cardSize} title="下这个游戏" size={50} sizeUnit="GB" speed={500} speedUnit="Mbps" />
			)}
		/>
	),
	"grade-card": () => (
		<CardSizes
			render={(size) => (
				<GradeCard
					size={size}
					title="这学期"
					items={[
						{ name: "高数", score: 92, credit: 5 },
						{ name: "英语", score: 88, credit: 3 },
						{ name: "体育", score: 95, credit: 1 },
					]}
				/>
			)}
		/>
	),
	"target-card": () => (
		<CardSizes
			render={(size) => (
				<TargetCard
					size={size}
					title="高数"
					target={90}
					items={[{ name: "期中", score: 88, weight: 30 }]}
					remainingWeight={70}
					remainingName="期末"
				/>
			)}
		/>
	),
	"power-card": () => <CardSizes render={(size) => <PowerCard size={size} title="空调开一晚" watts={1500} hoursPerDay={8} />} />,
	"parking-card": () => (
		<CardSizes render={(size) => <ParkingCard size={size} title="商场停车" enter="10:20" exit="14:05" ratePerHour={8} freeMinutes={15} />} />
	),
	"bodyfat-card": () => (
		<CardSizes render={(size) => <BodyFatCard size={size} title="体脂估算" sex="male" heightCm={178} waistCm={85} neckCm={38} weightKg={75} />} />
	),
	"subscription-card": () => (
		<CardSizes
			render={(size) => (
				<SubscriptionCard
					size={size}
					title="我的订阅"
					items={[
						{ name: "Netflix", amount: 68, cycle: "month" },
						{ name: "iCloud 200G", amount: 21, cycle: "month" },
						{ name: "健身房年卡", amount: 2400, cycle: "year" },
					]}
				/>
			)}
		/>
	),
	"contrast-card": () => <CardSizes render={(size) => <ContrastCard size={size} title="正文配色" fg="#767676" bg="#FFFFFF" />} />,
	"onerepmax-card": () => <CardSizes render={(size) => <OneRepMaxCard size={size} title="卧推" weightKg={80} reps={5} />} />,
	"macros-card": () => (
		<Variants
			designs={[
				{
					label: "派生 1 · 宏量营养素（MacrosCard）",
					render: (size) => <MacrosCard size={size} title="减脂期的一天" kcal={2200} weightKg={70} goal="cut" />,
				},
				{
					label: "派生 2 · 今日饮水（WaterCard）",
					render: (size) => (
						<WaterCard
							size={size}
							weightKg={60}
							cups={[
								{ name: "温水", ml: 300, at: "08:10" },
								{ name: "矿泉水", ml: 500, at: "10:30" },
								{ name: "气泡水", ml: 330, at: "14:20" },
							]}
						/>
					),
				},
				{
					label: "派生 3 · 今日步数（StepsCard）",
					render: (size) => <StepsCard size={size} title="今天的步数" steps={8500} />,
				},
				{
					label: "派生 4 · 目标进度（GoalCard）",
					render: (size) => (
						<GoalCard
							size={size}
							title="年度阅读"
							unit="本"
							done={18}
							target={24}
							deadline="2026-12-31"
							milestones={[{ label: "读完 12 本", done: true }, { label: "写 10 篇书评" }]}
						/>
					),
				},
				{
					label: "派生 5 · 本月预算（BudgetCard）",
					render: (size) => (
						<BudgetCard
							size={size}
							title="11 月预算"
							currency="¥"
							items={[
								{ category: "餐饮", budget: 2500, spent: 1820 },
								{ category: "交通", budget: 800, spent: 540 },
								{ category: "购物", budget: 1500, spent: 1680 },
							]}
						/>
					),
				},
				{
					label: "派生 6 · 税后工资构成（SalaryCard）",
					render: (size) => <SalaryCard size={size} title="11 月工资" gross={25000} social={4200} special={1500} />,
				},
			]}
		/>
	),
	"subnet-card": () => <CardSizes render={(size) => <SubnetCard size={size} title="办公室网段" ip="192.168.1.10" prefix={24} />} />,
	"roi-card": () => <CardSizes render={(size) => <RoiCard size={size} title="开个小店" invest={120000} monthlyProfit={3500} />} />,
	"mermaid-diagram": () => (
		<MermaidDiagram
			code={"flowchart LR\n  A[用户] --> B{要图吗}\n  B -- 要 --> C[输出 mermaid]"}
			height={200}
			title="图表"
		/>
	),
	"compare-card": () => (
		<Variants
			designs={[
				{
					label: "对比 · 优缺点 + 结论",
					render: (size) => (
						<CompareCard
							size={size}
							title="周末去哪"
							options={[
								{ name: "上山", tagline: "凉快", pros: ["看日出", "人少"], cons: ["要早起"], score: 8.5 },
								{ name: "下海", tagline: "玩水", pros: ["晒太阳"], cons: ["晒黑", "堵车"] },
							]}
							verdict="想睡懒觉就下海，想看日出就上山"
						/>
					),
				},
				{
					label: "决策 · 权重占比",
					render: (size) => (
						<DecisionCard
							size={size}
							title="周末去哪"
							options={[
								{ label: "上山", weight: 3 },
								{ label: "下海", weight: 1 },
							]}
							chosen="上山"
							reason="天气预报周日晴，适合看日出"
						/>
					),
				},
				{
					label: "评分 · 逐项打分",
					render: (size) => (
						<ScorecardCard
							size={size}
							title="候选人评估"
							items={[
								{ label: "沟通表达", score: 4 },
								{ label: "技术深度", score: 3 },
								{ label: "协作意识", score: 5 },
							]}
							verdict="整体过硬，技术深度可以再补一个实际案例"
						/>
					),
				},
			]}
		/>
	),
	"goal-card": () => (
		<CardSizes
			render={(size) => (
				<GoalCard
					size={size}
					title="存款计划"
					unit="元"
					target={50000}
					done={18000}
					deadline="2026-12-31"
					milestones={[{ label: "攒出第一个一万", done: true }, { label: "过半" }]}
				/>
			)}
		/>
	),
	"palette-card": () => (
		<CardSizes
			render={(size) => (
				<PaletteCard
					size={size}
					name="暗夜森林"
					theme="深色"
					colors={[
						{ hex: "#0B1E14", name: "深林黑", usage: "背景" },
						{ hex: "#7BC96F", name: "萤光", usage: "主色" },
						{ hex: "#E8F0E4", name: "晨雾", usage: "文字" },
					]}
				/>
			)}
		/>
	),
	"chart-card": () => (
		<CardSizes
			render={(size) => (
				<ChartCard
					size={size}
					title="本周专注时长"
					unit="分钟"
					items={[
						{ label: "周一", value: 50 },
						{ label: "周二", value: 100 },
						{ label: "周三", value: 25 },
						{ label: "周四", value: 75 },
					]}
				/>
			)}
		/>
	),
	"convert-card": () => (
		<Variants
			designs={[
				{
					label: "单位换算",
					render: (size) => (
						<ConvertCard
							size={size}
							value={180}
							unit="磅"
							items={[
								{ unit: "公斤", value: 81.6 },
								{ unit: "英石", value: 12.86 },
							]}
						/>
					),
				},
				{ label: "Base64", render: (size) => <Base64Card size={size} text="server=prod" mode="encode" /> },
				{ label: "进制", render: (size) => <RadixCard size={size} value={255} base={10} /> },
				{ label: "中文数字", render: (size) => <NumCnCard size={size} value={12300} currency="¥" /> },
				{ label: "时间戳", render: (size) => <EpochCard size={size} ts={1779000000} label="这条日志的时间" /> },
			]}
		/>
	),
	"links-card": () => (
		<CardSizes
			render={(size) => (
				<LinksCard
					size={size}
					title="Rust 入门"
					items={[
						{ name: "The Rust Book", url: "https://doc.rust-lang.org/book/" },
						{ name: "Rust by Example", url: "https://doc.rust-lang.org/rust-by-example/" },
					]}
				/>
			)}
		/>
	),
	"quote-card": () => (
		<CardSizes
			render={(size) => (
				<QuoteCard
					size={size}
					text="凡不能毁灭我的，必使我更强大"
					author="尼采"
					source="《偶像的黄昏》"
					note="内容是助理给的，引用请再核对原文"
				/>
			)}
		/>
	),
	"pick-card": () => <CardSizes render={(size) => <PickCard size={size} title="谁去买咖啡" options={["阿明", "小林", "老王"]} />} />,
	"quiz-card": () => (
		<CardSizes
			render={(size) => (
				<QuizCard
					size={size}
					title="前端面试自测"
					items={[
						{ q: "HTTP 302 表示什么？", a: "临时重定向：资源暂时换地址，客户端之后还应继续用原地址。" },
						{ q: "const 声明的对象能改属性吗？", a: "能。const 只锁定绑定（不能整体重新赋值），对象内部仍可变。" },
					]}
				/>
			)}
		/>
	),
	"percent-card": () => <CardSizes render={(size) => <PercentCard size={size} title="本月支出占比" part={3200} whole={8000} />} />,
	"ratio-card": () => (
		<CardSizes render={(size) => <RatioCard size={size} title="焖饭" baseName="米" baseAmount={300} items={[{ name: "水", per: 1.2 }]} unit="g" />} />
	),
	"calc-card": () => <CardSizes render={(size) => <CalcCard size={size} title="房费" expr="388 * 3 - 75" unit="元" />} />,
	"playback-card": () => <CardSizes render={(size) => <PlaybackCard size={size} title="这门课" durationSec={7200} speed={2} />} />,
};

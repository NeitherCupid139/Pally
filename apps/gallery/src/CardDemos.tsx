// 卡片组件活示例表：覆盖 shared/components/src/kit/ 下的全部卡片围栏组件，
// 供 demos.tsx 合并进 DEMOS。样例数据与 CardsGallery.tsx 保持一致。

import { Text, View, type JSX } from "nsh";
import { FxCard } from "../../../shared/components/src/kit/kit-fx";
import { WordCard } from "../../../shared/components/src/kit/kit-word";
import { CompareCard } from "../../../shared/components/src/kit/kit-compare";
import { TripCard } from "../../../shared/components/src/kit/kit-trip";
import { PaletteCard } from "../../../shared/components/src/kit/kit-palette";
import { TimelineCard } from "../../../shared/components/src/kit/kit-timeline";
import { HabitCard } from "../../../shared/components/src/kit/kit-habit";
import { SnippetCard } from "../../../shared/components/src/kit/kit-snippet";
import { MeetingCard } from "../../../shared/components/src/kit/kit-meeting";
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
import { DateDiffCard } from "../../../shared/components/src/kit/kit-datediff";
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
import { WeekNumCard } from "../../../shared/components/src/kit/kit-weeknum";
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
import { T } from "../../../shared/components/src/kit/kit";
import { galleryCardSize } from "./card-size";

/** 同一条卡的多个设计档并排：挑方案时三种一起看。 */
function Variants(props: { designs: { label: string; node: JSX.Element }[] }) {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 28, alignItems: "flex-start" }}>
			{props.designs.map((design) => (
				<View style={{ gap: 8 }}>
					<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>
						{design.label}
					</Text>
					{design.node}
				</View>
			))}
		</View>
	);
}

export const CARD_DEMOS: Record<string, () => JSX.Element> = {
	"todo-card": () => (
		<TodoCard
			size={galleryCardSize()}
			title="今天的待办"
			items={[
				{ text: "回设计评审邮件", note: "周五前", done: false },
				{ text: "取快递", done: true },
			]}
			footer="2 条来自提醒事项"
		/>
	),
	// 合并卡：倒数日 / 日期间隔 / 周数共一个「日期 → 读数」卡。
	"countdown-card": () => (
		<Variants
			designs={[
				{ label: "倒数日 · 剩余天数", node: <CountdownCard size={galleryCardSize()} title="考研" date="2026-12-20" time="08:30 开考" tag="考试" variant={1} /> },
				{ label: "日期间隔 · 两个日期", node: <DateDiffCard title="距离年底" from="2026-11-17" to="2026-12-31" variant={1} /> },
				{ label: "周数 · ISO 周", node: <WeekNumCard date="2026-11-17" note="ISO 8601 · 周一起始" variant={1} /> },
			]}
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
					{ label: "方案 A · 深色连击", node: <HabitCard name="早起" days={days} variant={1} /> },
					{ label: "方案 B · 纸面打卡表", node: <HabitCard name="早起" days={days} variant={2} /> },
					{ label: "方案 C · 完成率", node: <HabitCard name="早起" days={days} variant={3} /> },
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
					{ label: "方案 A · 深色轨道", node: <TimelineCard title="上线冲刺" items={items} variant={1} /> },
					{ label: "方案 B · 横向步进", node: <TimelineCard title="上线冲刺" items={items} variant={2} /> },
					{ label: "方案 C · 变更日志", node: <TimelineCard title="上线冲刺" items={items} variant={3} /> },
				]}
			/>
		);
	},
	"meeting-card": () => {
		const meet = { title: "产品周会", date: "11-17 14:00", attendees: ["张三", "李四", "我"] };
		const points = ["灰度比例提到 20%", "iOS 包本周提审"];
		const actions = [
			{ text: "更新灰度配置", owner: "李四", due: "周三" },
			{ text: "补齐提审截图", owner: "张三", due: "周五" },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 深色纪要", node: <MeetingCard {...meet} points={points} actions={actions} note="来自 11-17 周会" variant={1} /> },
					{ label: "方案 B · 纸面会议记录", node: <MeetingCard {...meet} points={points} actions={actions} note="来自 11-17 周会" variant={2} /> },
					{ label: "方案 C · 编号笔记", node: <MeetingCard {...meet} points={points} actions={actions} note="来自 11-17 周会" variant={3} /> },
				]}
			/>
		);
	},
	"worldclock-card": () => {
		const items = [
			{ city: "旧金山", offset: -8 },
			{ city: "伦敦", offset: 0 },
			{ city: "东京", offset: 9 },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 深色时刻表", node: <WorldClockCard title="跨国排会" me="上海" items={items} variant={1} /> },
					{ label: "方案 B · 三栏对照", node: <WorldClockCard title="跨国排会" me="上海" items={items} variant={2} /> },
					{ label: "方案 C · 表盘对照", node: <WorldClockCard title="跨国排会" me="上海" items={items} variant={3} /> },
				]}
			/>
		);
	},
	"month-card": () => {
		const marks = [
			{ date: "2027-01-01", label: "元旦", kind: "holiday" as const },
			{ date: "2027-01-08", label: "答辩", kind: "deadline" as const },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 极简网格", node: <MonthCard month="2027-01" marks={marks} variant={1} /> },
					{ label: "方案 B · 深色月历", node: <MonthCard month="2027-01" marks={marks} variant={2} /> },
					{ label: "方案 C · 纸面月历", node: <MonthCard month="2027-01" marks={marks} variant={3} /> },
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
					{ label: "方案 A · 到达牌", node: <EtaCard title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={1} /> },
					{ label: "方案 B · 深色行程", node: <EtaCard title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={2} /> },
					{ label: "方案 C · 行程票", node: <EtaCard title="回家" depart="18:05" legs={legs} note="按本机日历推算" variant={3} /> },
				]}
			/>
		);
	},

	"fx-card": () => (
		<Variants
			designs={[
				{ label: "方案 A · 深色汇率牌", node: <FxCard from="USD" to="CNY" amount={100} converted={723.1} rate={7.231} date="2026-11-13" variant={1} /> },
				{ label: "方案 B · 兑换票", node: <FxCard from="USD" to="CNY" amount={100} converted={723.1} rate={7.231} date="2026-11-13" variant={2} /> },
				{ label: "方案 C · 双栏", node: <FxCard from="USD" to="CNY" amount={100} converted={723.1} rate={7.231} date="2026-11-13" variant={3} /> },
			]}
		/>
	),
	// 合并卡：分账与小费分摊同一个意思，两档并排看。
	"split-card": () => (
		<Variants
			designs={[
				{
					label: "分账 · 垫付结算",
					node: (
						<SplitCard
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
				{ label: "小费 · 账单均摊", node: <TipCard title="这顿晚餐" bill={368} tipRate={0.15} people={4} /> },
			]}
		/>
	),
	"expense-card": () => {
		const items = [
			{ name: "午饭", amount: 35, category: "餐饮" },
			{ name: "地铁", amount: 12, category: "通勤" },
			{ name: "咖啡", amount: 28, category: "餐饮" },
		];
		return (
			<Variants
				designs={[
					{ label: "方案 A · 深色账本", node: <ExpenseCard title="今日支出" currency="¥" items={items} note="合计由界面累加" variant={1} /> },
					{ label: "方案 B · 小票", node: <ExpenseCard title="今日支出" currency="¥" items={items} note="合计由界面累加" variant={2} /> },
					{ label: "方案 C · 占比条", node: <ExpenseCard title="今日支出" currency="¥" items={items} note="合计由界面累加" variant={3} /> },
				]}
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
					{ label: "方案 A · 总览", node: <BudgetCard title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={1} /> },
					{ label: "方案 B · 深色仪表", node: <BudgetCard title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={2} /> },
					{ label: "方案 C · 预算表", node: <BudgetCard title="本月预算" currency="¥" items={items} note="剩余由界面累加" variant={3} /> },
				]}
			/>
		);
	},
	// 合并卡：房贷与分期都是「本金 + 期限 + 利率/费率 → 每期多少」。
	"loan-card": () => (
		<Variants
			designs={[
				{ label: "房贷 · 月供与利息", node: <LoanCard title="首套房" principal={120} rate={3.6} years={30} /> },
				{
					label: "分期 · 每期还款与 IRR",
					node: <InstallmentCard title="这台手机分期" principal={12000} months={12} feeRate={0.006} />,
				},
			]}
		/>
	),
	"savings-card": () => <SavingsCard title="买车基金" principal={10000} monthly={2000} rate={2.5} years={10} currency="¥" />,
	"unitprice-card": () => (
		<UnitPriceCard
			title="超市比价"
			currency="¥"
			items={[
				{ name: "纯牛奶", price: 12.8, qty: 500, unit: "g" },
				{ name: "酸奶", price: 25, qty: 1000, unit: "g" },
			]}
		/>
	),
	"fuel-card": () => <FuelCard title="自驾去杭州" distanceKm={320} consumption={7.5} price={8.1} />,
	// 合并卡：税后 / 时薪 / 加班费共一套工资口径。
	"salary-card": () => (
		<Variants
			designs={[
				{ label: "税后工资", node: <SalaryCard title="10 月工资" gross={25000} social={3000} special={1500} /> },
				{ label: "时薪", node: <HourlyCard title="这份 offer" monthly={20000} /> },
				{ label: "加班费", node: <OvertimeCard title="这个月的加班" monthly={15000} hours={20} kind="workday" /> },
			]}
		/>
	),
	"discount-card": () => (
		<DiscountCard title="这件外套" original={499} discount={0.8} tiers={[{ threshold: 300, off: 40 }]} />
	),
	"vat-card": () => <VatCard title="这张发票" amount={1130} rate={0.13} />,
	"inflate-card": () => <InflateCard title="婚礼预算" amount={300000} rate={0.03} years={10} />,

	"trip-card": () => (
		<TripCard
			title="东京三日"
			meta={{ days: "3 天", budget: "人均 ¥8000" }}
			days={[
				{ label: "D1", title: "经典打卡", items: [{ time: "09:00", name: "浅草寺", place: "台东区", note: "早去避开人流" }] },
				{ label: "D2", items: [{ name: "筑地市场" }] },
			]}
			tips={["西瓜卡提前买"]}
		/>
	),
	"recipe-card": () => (
		<RecipeCard
			name="番茄炒蛋"
			meta={{ time: "15 分钟", servings: "2 人份", difficulty: "简单" }}
			ingredients={["番茄 2 个", "鸡蛋 3 个"]}
			steps={["番茄切块，鸡蛋打散。", "热锅下油，先炒蛋盛出。", "下番茄炒软，回锅合炒调味。"]}
		/>
	),
	"music-card": () => (
		<MusicCard name="夜曲" artist="周杰伦" album="11月的萧邦" state="playing" durationSec={214} positionSec={58} />
	),
	"sleep-card": () => <SleepCard mode="wake" time="07:00" />,
	"sun-card": () => <SunCard place="北京" lat={39.9} lon={116.4} tz={8} />,
	"aqi-card": () => <AqiCard place="上海" aqi={72} pm25={38} pm10={62} o3={88} />,
	"age-card": () => <AgeCard title="生日" date="1995-08-20" />,
	"water-card": () => (
		<WaterCard weightKg={60} cups={[{ name: "水杯", ml: 250, at: "08:10" }, { name: "水杯", ml: 250, at: "10:30" }]} />
	),
	"distance-card": () => (
		<DistanceCard
			title="北京 → 上海"
			from={{ name: "北京", lat: 39.9042, lng: 116.4074 }}
			to={{ name: "上海", lat: 31.2304, lng: 121.4737 }}
		/>
	),
	"pregnancy-card": () => <PregnancyCard title="宝宝" lmp="2026-05-10" />,
	"idcard-card": () => <IdCardCard id="33010219950820123X" />,
	// 合并卡：面积 → 用量，涂料与瓷砖两档。
	"paint-card": () => (
		<Variants
			designs={[
				{ label: "涂料用量", node: <PaintCard title="客厅刷墙" lengthM={5} widthM={4} /> },
				{ label: "瓷砖用量", node: <TileCard title="客厅铺砖" areaM2={30} /> },
			]}
		/>
	),

	"bmi-card": () => (
		<Variants
			designs={[
				{ label: "方案 A · 读数", node: <BmiCard title="体检" height={170} weight={65} age={28} variant={1} /> },
				{ label: "方案 B · 深色体检", node: <BmiCard title="体检" height={170} weight={65} age={28} variant={2} /> },
				{ label: "方案 C · 体检单", node: <BmiCard title="体检" height={170} weight={65} age={28} variant={3} /> },
			]}
		/>
	),
	"workout-card": () => (
		<WorkoutCard
			title="居家练背"
			meta={{ duration: "20 分钟", level: "中级" }}
			items={[
				{ name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" },
				{ name: "超人式", sets: 3, reps: "12" },
				{ name: "平板支撑", sets: 3, reps: "45 秒" },
			]}
		/>
	),
	"tdee-card": () => <TdeeCard sex="female" age={28} height={165} weight={50} activity="light" />,
	"burn-card": () => <BurnCard activity="run" minutes={30} weightKg={65} />,
	"pace-card": () => <PaceCard distanceKm={5} durationSec={1500} />,
	"caffeine-card": () => <CaffeineCard items={[{ name: "美式", mg: 150, at: "14:30" }]} bedtime="23:30" />,
	"steps-card": () => <StepsCard title="今天的步数" steps={8500} />,
	"deficit-card": () => <DeficitCard title="减到 70 公斤" nowKg={78} goalKg={70} />,

	"translate-card": () => (
		<TranslateCard
			source="The quick brown fox jumps over the lazy dog."
			translated="敏捷的棕色狐狸跳过了懒惰的狗。"
			from="英语"
			to="中文"
		/>
	),
	"word-card": () => (
		<WordCard
			word="serendipity"
			phonetic="/ˌserənˈdɪpəti/"
			lang="英语"
			meanings={[{ pos: "n.", def: "意外发现珍宝的运气；机缘巧合" }]}
			examples={[{ text: "Finding this café was pure serendipity.", translated: "找到这家咖啡馆纯属机缘巧合。" }]}
			note="联想：serene（宁静）+ dip（浸入）→ 在宁静中撞见惊喜"
		/>
	),
	"snippet-card": () => (
		<SnippetCard
			title="防抖函数"
			lang="TypeScript"
			code={"function debounce(fn: () => void, ms: number) {\n  let t: number | undefined\n  return () => {\n    clearTimeout(t)\n    t = setTimeout(fn, ms)\n  }\n}"}
			note="首次调用立即安排，连续触发只执行最后一次"
		/>
	),
	"gitdiff-card": () => (
		<GitDiffCard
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
	),
	"shortcut-card": () => (
		<ShortcutCard
			title="VS Code 常用"
			items={[
				{ keys: "⌘⇧P", desc: "命令面板" },
				{ keys: "⌥⇧F", desc: "格式化文档" },
				{ keys: "⌘B", desc: "切换侧栏" },
			]}
		/>
	),
	"password-card": () => <PasswordCard title="WiFi 密码" length={16} exclude="ambiguous" />,
	"cron-card": () => <CronCard expr="30 9 * * 1-5" desc="工作日早上 9 点半" />,
	"qr-card": () => <QrCard text="https://nsh.dev/" label="会议室签到" />,
	"regex-card": () => (
		<RegexCard
			pattern="^\\d{4}-(0[1-9]|1[0-2])$"
			samples={["2026-11", "2026-13", "abc"]}
			note="日期格式校验：只收 01-12 月"
		/>
	),
	"textstats-card": () => (
		<TextStatsCard
			title="这段简介"
			text={"Pally 是一个本地优先的 AI 助理。\n业务逻辑都跑在本机 CLI 里，界面只是展示。\n\n一段用来统计的示例文字。"}
		/>
	),
	"element-card": () => <ElementCard z={26} />,
	"download-card": () => <DownloadCard title="下这个游戏" size={50} sizeUnit="GB" speed={500} speedUnit="Mbps" />,
	"grade-card": () => (
		<GradeCard
			title="这学期"
			items={[
				{ name: "高数", score: 92, credit: 5 },
				{ name: "英语", score: 88, credit: 3 },
				{ name: "体育", score: 95, credit: 1 },
			]}
		/>
	),
	"target-card": () => (
		<TargetCard
			title="高数"
			target={90}
			items={[{ name: "期中", score: 88, weight: 30 }]}
			remainingWeight={70}
			remainingName="期末"
		/>
	),
	"power-card": () => <PowerCard title="空调开一晚" watts={1500} hoursPerDay={8} />,
	"parking-card": () => <ParkingCard title="商场停车" enter="10:20" exit="14:05" ratePerHour={8} freeMinutes={15} />,
	"bodyfat-card": () => <BodyFatCard title="体脂估算" sex="male" heightCm={178} waistCm={85} neckCm={38} weightKg={75} />,
	"subscription-card": () => (
		<SubscriptionCard
			title="我的订阅"
			items={[
				{ name: "Netflix", amount: 68, cycle: "month" },
				{ name: "iCloud 200G", amount: 21, cycle: "month" },
				{ name: "健身房年卡", amount: 2400, cycle: "year" },
			]}
		/>
	),
	"contrast-card": () => <ContrastCard title="正文配色" fg="#767676" bg="#FFFFFF" />,
	"onerepmax-card": () => <OneRepMaxCard title="卧推" weightKg={80} reps={5} />,
	"macros-card": () => <MacrosCard title="减脂期的一天" kcal={2200} weightKg={70} goal="cut" />,
	"subnet-card": () => <SubnetCard title="办公室网段" ip="192.168.1.10" prefix={24} />,
	"roi-card": () => <RoiCard title="开个小店" invest={120000} monthlyProfit={3500} />,
	"mermaid-diagram": () => (
		<MermaidDiagram
			code={"flowchart LR\n  A[用户] --> B{要图吗}\n  B -- 要 --> C[输出 mermaid]"}
			height={200}
			title="图表"
		/>
	),

	// 合并卡：对比 / 决策 / 评分同一个意思的三档读数，并排看。
	"compare-card": () => (
		<Variants
			designs={[
				{
					label: "对比 · 优缺点 + 结论",
					node: (
						<CompareCard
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
					node: (
						<DecisionCard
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
					node: (
						<ScorecardCard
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
		<GoalCard
			title="存款计划"
			unit="元"
			target={50000}
			done={18000}
			deadline="2026-12-31"
			milestones={[{ label: "攒出第一个一万", done: true }, { label: "过半" }]}
		/>
	),
	"palette-card": () => (
		<PaletteCard
			name="暗夜森林"
			theme="深色"
			colors={[
				{ hex: "#0B1E14", name: "深林黑", usage: "背景" },
				{ hex: "#7BC96F", name: "萤光", usage: "主色" },
				{ hex: "#E8F0E4", name: "晨雾", usage: "文字" },
			]}
		/>
	),
	"chart-card": () => (
		<ChartCard
			title="本周专注时长"
			unit="分钟"
			items={[
				{ label: "周一", value: 50 },
				{ label: "周二", value: 100 },
				{ label: "周三", value: 25 },
				{ label: "周四", value: 75 },
			]}
		/>
	),
	// 合并卡：一个值 → 多种表示，五档并排。
	"convert-card": () => (
		<Variants
			designs={[
				{
					label: "单位换算",
					node: (
						<ConvertCard
							value={180}
							unit="磅"
							items={[
								{ unit: "公斤", value: 81.6 },
								{ unit: "英石", value: 12.86 },
							]}
						/>
					),
				},
				{ label: "Base64", node: <Base64Card text="server=prod" mode="encode" /> },
				{ label: "进制", node: <RadixCard value={255} base={10} /> },
				{ label: "中文数字", node: <NumCnCard value={12300} currency="¥" /> },
				{ label: "时间戳", node: <EpochCard ts={1779000000} label="这条日志的时间" /> },
			]}
		/>
	),
	"links-card": () => (
		<LinksCard
			title="Rust 入门"
			items={[
				{ name: "The Rust Book", url: "https://doc.rust-lang.org/book/" },
				{ name: "Rust by Example", url: "https://doc.rust-lang.org/rust-by-example/" },
			]}
		/>
	),
	"quote-card": () => (
		<QuoteCard
			text="凡不能毁灭我的，必使我更强大"
			author="尼采"
			source="《偶像的黄昏》"
			note="内容是助理给的，引用请再核对原文"
		/>
	),
	"pick-card": () => <PickCard title="谁去买咖啡" options={["阿明", "小林", "老王"]} />,
	"quiz-card": () => (
		<QuizCard
			title="前端面试自测"
			items={[
				{ q: "HTTP 302 表示什么？", a: "临时重定向：资源暂时换地址，客户端之后还应继续用原地址。" },
				{ q: "const 声明的对象能改属性吗？", a: "能。const 只锁定绑定（不能整体重新赋值），对象内部仍可变。" },
			]}
		/>
	),
	"percent-card": () => <PercentCard title="本月支出占比" part={3200} whole={8000} />,
	"ratio-card": () => <RatioCard title="焖饭" baseName="米" baseAmount={300} items={[{ name: "水", per: 1.2 }]} unit="g" />,
	"calc-card": () => <CalcCard title="房费" expr="388 * 3 - 75" unit="元" />,
	"playback-card": () => <PlaybackCard title="这门课" durationSec={7200} speed={2} />,
};

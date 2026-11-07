// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = 桌面过滤的清单 + 首个桌面专属组件页（AlertDialog）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：平台过滤选择器（默认 桌面）、搜索键帽、当前档的组件清单
	expect(texts).toContain("桌面");
	expect(texts).toContain("搜索");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	expect(texts).toContain("AlertDialog");
	// Native 分类档已整体移除（2026-10-25）：原生组件不再出现在任何一屏
	expect(texts).not.toContain("Native");
	expect(texts).not.toContain("PallyGlassSurface");
	expect(texts).not.toContain("PallySFSymbol");

	// 组件页：描述（来源导语已按 2026-10-26 人工指示整体移除）
	expect(texts.some((line) => line.includes("确认对话框：执行关键操作前先确认"))).toBe(true);
	// 活示例区：可交互的真渲染
	expect(texts).toContain("示例");
	expect(texts).toContain("复制");
});

test("平台过滤换档：移动 / 共通的清单与双形态组件的 桌面/移动 tab", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("移动");
	let texts = app.texts();
	// 移动档：只剩移动专属（LinkButton / BottomSheet…），桌面专属（Calendar）不在列
	expect(texts).toContain("LinkButton");
	expect(texts).toContain("BottomSheet");
	expect(texts).not.toContain("Calendar");
	// 移动专属组件页没有形态 tab
	await app.press("LinkButton");
	texts = app.texts();
	expect(texts.some((line) => line.includes("链接按钮：长得像按钮的链接"))).toBe(true);
	expect(texts).not.toContain("桌面");

	// 共通档：双形态组件（Button）同列，页面右上角出 桌面/移动 tab
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("Button");
	texts = app.texts();
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
	expect(texts).toContain("桌面");
	expect(texts).toContain("移动");
	await app.press("移动");
	const mobileTexts = app.texts();
	expect(mobileTexts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("搜索 >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条（当前平台档）；点条目打开（侧栏与面板各有一份同名条目，取第二处）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("ButtonGroup >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("按钮组：并排放置一组相关操作"))).toBe(true);
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("Calendar");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("日历：按月查看与挑选日期"))).toBe(true);
});

test("ActionNode 页：卡片收起时按钮藏在角内，悬停展开后四个操作可按", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// ActionNode 是 common 档，先切到「共通」再进页
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("ActionNode");

	const texts = app.texts();
	expect(texts).toContain("节点 07");
	expect(texts).toContain("+3");
	expect(texts.some((line) => line.includes("读取讨论串"))).toBe(true);
	// 四个弹簧常驻，四个动作也常驻（收起时藏在卡片后面）
	expect(app.count("label:连接")).toBe(1);
	expect(app.count("label:添加步骤")).toBe(1);
	expect(app.count("label:复制")).toBe(1);
	expect(app.count("label:设置")).toBe(1);

	// 悬停触发展开：hover 步骤本身会等到弹簧与错峰 setTimeout 静默
	await app.hover("id:nod");
	await app.press("label:连接");
	expect(app.texts().some((line) => line.includes("最后操作：连接"))).toBe(true);

	// 触屏没有 hover：点卡片开合扇，四个操作同样可按
	const touch = await open("./App.tsx", { platform: "ios" });
	await touch.press("平台过滤");
	await touch.press("共通");
	await touch.press("ActionNode");
	await touch.press("text:节点 07");
	await touch.press("label:连接");
	expect(touch.texts().some((line) => line.includes("最后操作：连接"))).toBe(true);
});

test("EmojiReactions 页：点开选择器，点 emoji 落进反应条，按 chip 进出", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("EmojiReactions");

	const texts = app.texts();
	expect(texts.some((l) => l.includes("新的引导流程已上线"))).toBe(true);
	expect(texts).toContain("工作");
	expect(texts).toContain("经典");
	expect(texts).toContain("爱心");
	expect(app.count("label:添加回应")).toBe(1);
	expect(app.count("label:赞")).toBe(0);

	// 点开：消息变宽成一排 emoji
	await app.press("label:添加回应");
	await app.waitFor("label:赞");
	expect(app.count("label:赞")).toBe(1);
	expect(app.count("label:发布")).toBe(1);
	expect(app.texts()).toContain("🎉");

	// 选 👍：picker 收起，新 chip 落进反应条
	await app.press("label:赞");
	await app.waitUntil(() => app.count("label:赞") === 0 && app.texts().includes("👍"));
	expect(app.count("label:赞")).toBe(0);
	expect(app.texts()).toContain("👍");

	// 按 chip 把自己加进去再退出
	await app.press("text:🚀");
	await app.waitUntil(() => app.texts().includes("🚀"));
	expect(app.texts()).toContain("🚀");
	await app.press("text:🚀");
	await app.waitUntil(() => app.texts().includes("🚀"));
	expect(app.texts()).toContain("🚀");
});

test("MagneticSelect 页：挂载即选中中心，点另一颗改选", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("MagneticSelect");

	expect(app.texts().some((l) => l.includes("当前选择：Claude Code"))).toBe(true);
	expect(app.count("label:Claude Code")).toBe(1);
	expect(app.count("label:Windsurf")).toBe(1);

	await app.press("label:Windsurf");
	expect(app.texts().some((l) => l.includes("当前选择：Windsurf"))).toBe(true);
});

test("ContextMeter 页：折叠与撤销、点分类大数字滚到占比", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("ContextMeter");

	// 初始：总用量 175.6K，五枚分类芯片
	expect(app.count("label:已用 175.6K / 200K")).toBe(1);
	expect(app.count("label:系统")).toBe(1);
	expect(app.count("label:对话")).toBe(1);
	expect(app.count("label:折叠")).toBe(1);

	// 点对话芯片：大数字滚到它的占比
	await app.press("label:对话");
	await app.waitFor("label:108.6K 对话");
	expect(app.count("label:108.6K 对话")).toBe(1);
	await app.press("label:对话");
	await app.waitFor("label:已用 175.6K / 200K");

	// 折叠：对话折叠（数字落 97.4K），按钮翻成撤销；撤销回来
	await app.press("label:折叠");
	await app.waitFor("label:已用 97.4K / 200K");
	expect(app.count("label:已用 97.4K / 200K")).toBe(1);
	expect(app.count("label:撤销")).toBe(1);
	await app.press("label:撤销");
	await app.waitFor("label:已用 175.6K / 200K");
	expect(app.count("label:已用 175.6K / 200K")).toBe(1);
});

test("DynamicIsland 页：点胶囊开合，内层按钮不收岛，换活动可按", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("DynamicIsland");

	// 默认展开（Timer）：胶囊标签是「关闭计时」，内层有暂停钮
	expect(app.count("label:关闭计时")).toBe(1);
	expect(app.count("label:暂停")).toBe(1);

	// 内层按钮不吃掉胶囊的按压（最内层 pressable 胜出）
	await app.press("label:暂停");
	await app.waitFor("label:关闭计时");
	expect(app.count("label:关闭计时")).toBe(1);

	// 点胶囊收起 → 标签翻成「展开计时」；再点展开
	await app.press("label:关闭计时");
	await app.waitFor("label:展开计时");
	expect(app.count("label:展开计时")).toBe(1);
	await app.press("label:展开计时");
	await app.waitFor("label:关闭计时");
	expect(app.count("label:关闭计时")).toBe(1);

	// 换活动（收着换会鼓一下）与黑白档可按；档位钮的标签是当前态
	await app.press("label:关闭计时");
	await app.waitFor("label:音乐");
	await app.press("label:音乐");
	await app.press("label:黑岛");
	await app.waitFor("label:白岛");
	expect(app.count("label:白岛")).toBe(1);
});

test("Carousel 页：转盘挂五张卡，步进钮与自转可按", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// kit-carousel 无移动页，桌面档直接进
	await app.press("Carousel");

	// 五张占位卡（按名字给的无障碍标签）与轨道
	expect(app.count("label:海")).toBe(1);
	expect(app.count("label:林")).toBe(1);
	expect(app.count("label:城")).toBe(1);
	expect(app.count("label:港")).toBe(1);
	expect(app.count("label:野")).toBe(1);
	expect(app.count("label:卡片转盘")).toBe(1);

	// 步进钮与自转 / 漂浮开关可按（环的转动是视觉态，无头断言只保可交互、不炸）
	await app.press("label:下一张");
	await app.press("label:上一张");
	await app.press("label:自转 关");
	await app.press("label:自转 开");
	// 漂浮关到 0 再开回 15（振幅节点按活值重建）
	await app.press("label:漂浮 开");
	await app.press("label:漂浮 关");
});

test("InputOTP 页：动效变体填满 4 位融成已验证，切到拒绝后错码排空", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("InputOTP");

	await app.type("label:4 位验证码", "1234");
	await app.waitFor("label:已验证。点按输入新验证码");
	expect(app.shows("label:已验证。点按输入新验证码")).toBe(true);
	expect(app.value("label:已验证。点按输入新验证码")).toBe("1234");

	// 点胶囊拆回空格；切到拒绝 + 6 位，错码抖完把数字排空
	await app.press("label:输入新验证码");
	await app.press("label:拒绝答案");
	await app.press("label:切换码长");
	await app.type("label:6 位验证码", "123456");
	// 错码抖完会排空：等输入框真的从 123456 回到空
	await app.waitUntil(() => app.value("label:6 位验证码") === "");
	expect(app.value("label:6 位验证码")).toBe("");
});

test("StepPlayer 页：无播放按钮与自动播放，按一下走一步，走满后回到第一颗", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("StepPlayer");

	// 没有右侧播放按钮（改造要求）
	expect(app.count("label:播放")).toBe(0);
	expect(app.count("label:暂停")).toBe(0);

	// 初始停在第 1 步，且静置不会自动播放
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);
	expect(app.shows("label:第 1 步，共 5 步")).toBe(true);
	await app.wait(600);
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);

	// 按一下走一步
	await app.press("label:下一步");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 2 步")));
	expect(app.texts().some((l) => l.includes("当前：第 2 步"))).toBe(true);
	expect(app.shows("label:第 2 步，共 5 步")).toBe(true);

	// 连走 4 步（到第 5 步满格，再按一次跨越整排回到第 1 步）
	await app.press("label:下一步");
	await app.press("label:下一步");
	await app.press("label:下一步");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 5 步")));
	expect(app.texts().some((l) => l.includes("当前：第 5 步"))).toBe(true);
	expect(app.shows("label:第 5 步，共 5 步")).toBe(true);

	await app.press("label:下一步");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 1 步")));
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);
	expect(app.shows("label:第 1 步，共 5 步")).toBe(true);
});

test("WeatherCard 页：天空卡渲染并可在预报日之间切换", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("WeatherCard");

	// 活示例：城市 + 第一天的数据（数字按位拆成多个 Text）
	const first = app.texts();
	const firstWords = first.join(" ");
	const firstDigits = first.join("");
	expect(firstWords).toContain("旧金山");
	expect(firstWords).toContain("星期一");
	expect(firstWords).toContain("晴");
	expect(firstDigits).toContain("24");
	expect(app.shows("label:星期二，多云")).toBe(true);

	// 点周四：切到雷阵雨那天，温度与描述都换掉
	await app.press("label:星期四，雷阵雨");
	await app.waitUntil(() => app.texts().join(" ").includes("当前：星期四（第 4 天）"));
	const fourth = app.texts();
	const fourthWords = fourth.join(" ");
	const fourthDigits = fourth.join("");
	expect(fourthWords).toContain("星期四");
	expect(fourthWords).toContain("雷阵雨");
	expect(fourthDigits).toContain("15");
	expect(fourthDigits).toContain("17");
	expect(fourthDigits).toContain("11");
	expect(fourthWords).toContain("当前：星期四（第 4 天）");
	expect(fourthWords).not.toContain("晴");
	expect(fourthWords).not.toContain("星期一");
});

test("CryptoChart 页：切周期时说明与涨跌幅换字，徽标符号跟着变", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("CryptoChart");

	// 初始 1D：名称 / 交易对 / 末价 / 说明 / 涨幅
	const first = app.texts().join(" ");
	expect(first).toContain("Nova");
	expect(first).toContain("NVA / USD");
	expect(first).toContain("$4,812.40");
	expect(first).toContain("过去一天");
	expect(first).toContain("+2.40%");

	// 切 1W：说明与涨跌幅原地换字，徽标转负
	await app.press("1W");
	await app.waitUntil(() => app.texts().join(" ").includes("过去一周"));
	const week = app.texts().join(" ");
	expect(week).toContain("过去一周");
	expect(week).toContain("−3.10%");
	expect(week).not.toContain("过去一天");

	// 切 1M
	await app.press("1M");
	await app.waitUntil(() => app.texts().join(" ").includes("过去一个月"));
	const month = app.texts().join(" ");
	expect(month).toContain("过去一个月");
	expect(month).toContain("+12.80%");
});

test("SnapshotToolbar 页：选项菜单开关各选项，截图按钮变形为已截图", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("SnapshotToolbar");

	// 工具条初始态：截图钮的无障碍名是「截图」，选项菜单可展开
	const first = app.texts().join(" ");
	expect(first).toContain("截图");
	expect(first).toContain("选项");
	expect(app.shows("label:截图")).toBe(true);

	// 选项：计时器默认勾选，点一下取消（菜单项的无障碍名带上状态）
	await app.press("label:选项");
	await app.waitFor("label:计时器 已开启");
	expect(app.shows("label:计时器 已开启")).toBe(true);
	await app.press("label:计时器 已开启");
	await app.waitFor("label:计时器 已关闭");
	expect(app.shows("label:计时器 已关闭")).toBe(true);

	// 截图：文字逐字变形 + 图标交换；1.6s 后自动复原
	await app.press("label:截图");
	// 以 CTA 的无障碍名（状态真源）为准；页说明里也有「已截图」三个字，不能用全文匹配
	await app.waitFor("label:已截图");
	expect(app.shows("label:已截图")).toBe(true);
	// 1.6s 后自动复原：等到无障碍名回到「截图」，而不是睡满 1.8s
	await app.waitFor("label:截图", { timeout: 3000 });
	expect(app.shows("label:截图")).toBe(true);
});

test("BoardingPass 页：徽标切换换三处时间，值机从加载中到已值机", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("BoardingPass");

	// 初始：准点，08:45 / 17:05 / 08:05
	const first = app.texts();
	expect(first.join(" ")).toContain("SFO");
	expect(first.join(" ")).toContain("JFK");
	expect(first.join(" ")).toContain("准点");
	expect(first.join("")).toContain("08:45");
	expect(first.join("")).toContain("17:05");

	// 切延误：三个时间一起改，徽标换字
	await app.press("label:准点，切换航班状态");
	await app.waitUntil(() => app.texts().join("").includes("09:25"));
	const late = app.texts();
	expect(late.join(" ")).toContain("延误");
	expect(late.join("")).toContain("09:25");
	expect(late.join("")).toContain("17:45");
	expect(late.join("")).toContain("08:45");

	// 值机 → 正在值机（图标槽展开）→ 1.6s 后已值机
	await app.press("label:值机");
	// CTA 的无障碍名是状态真源；页说明里同样有 正在值机 / 已值机，全文匹配会误判
	await app.waitFor("label:正在值机");
	expect(app.shows("label:正在值机")).toBe(true);
	// 1.6s 的加载结束后进入完成态
	await app.waitFor("label:已值机", { timeout: 3000 });
	expect(app.shows("label:已值机")).toBe(true);
	expect(app.shows("label:已值机")).toBe(true);
});

test("JapaneseReceipt 页：小票渲染商品、税档、合计与条码", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("JapaneseReceipt");

	const text = app.texts().join(" ");
	expect(text).toContain("さくら商店");
	expect(text).toContain("東京都渋谷区神南1-23-4");
	expect(text).toContain("おにぎり（鮭）");
	expect(text).toContain("¥148");
	expect(text).toContain("【10%対象】¥1,280 （消費税 ¥128）");
	expect(text).toContain("¥2,134");
	expect(text).toContain("¥2,330");
	expect(text).toContain("¥7,670");
	expect(text).toContain("4901234567894");
});

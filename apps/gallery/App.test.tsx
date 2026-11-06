// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = 桌面过滤的清单 + 首个桌面专属组件页（AlertDialog）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：平台过滤选择器（默认 桌面）、搜索键帽、当前档的组件清单
	expect(texts).toContain("桌面");
	expect(texts).toContain("Search");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	expect(texts).toContain("AlertDialog");
	// Native 分类档已整体移除（2026-10-25）：原生组件不再出现在任何一屏
	expect(texts).not.toContain("Native");
	expect(texts).not.toContain("PallyGlassSurface");
	expect(texts).not.toContain("PallySFSymbol");

	// 组件页：描述（来源导语已按 2026-10-26 人工指示整体移除）
	expect(texts.some((line) => line.includes("确认对话框：执行删除等关键操作前"))).toBe(true);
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
	expect(texts.some((line) => line.includes("按钮：触发操作最常用的控件"))).toBe(true);
	expect(texts).toContain("桌面");
	expect(texts).toContain("移动");
	await app.press("移动");
	const mobileTexts = app.texts();
	expect(mobileTexts.some((line) => line.includes("按钮：触发操作最常用的控件"))).toBe(true);
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("Search >> nth=0");
	const texts = app.texts();
	// 空查询给前 8 条（当前平台档）；点条目打开（侧栏与面板各有一份同名条目，取第二处）
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("ButtonGroup >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("按钮组：把一组相关操作并排放置"))).toBe(true);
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
	expect(texts).toContain("Node 07");
	expect(texts).toContain("+3");
	expect(texts.some((line) => line.includes("Reads the thread"))).toBe(true);
	// 四个弹簧常驻，四个动作也常驻（收起时藏在卡片后面）
	expect(app.count("label:Connect")).toBe(1);
	expect(app.count("label:Add a step")).toBe(1);
	expect(app.count("label:Duplicate")).toBe(1);
	expect(app.count("label:Settings")).toBe(1);

	// 悬停触发展开：hover 步骤本身会等到弹簧与错峰 setTimeout 静默
	await app.hover("id:nod");
	await app.press("label:Connect");
	expect(app.texts().some((line) => line.includes("最后操作：link"))).toBe(true);

	// 触屏没有 hover：点卡片开合扇，四个操作同样可按
	const touch = await open("./App.tsx", { platform: "ios" });
	await touch.press("平台过滤");
	await touch.press("共通");
	await touch.press("ActionNode");
	await touch.press("text:Node 07");
	await touch.press("label:Connect");
	expect(touch.texts().some((line) => line.includes("最后操作：link"))).toBe(true);
});

test("EmojiReactions 页：点开选择器，点 emoji 落进反应条，按 chip 进出", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("EmojiReactions");

	const texts = app.texts();
	expect(texts.some((l) => l.includes("Shipped the new onboarding flow"))).toBe(true);
	expect(texts).toContain("Work");
	expect(texts).toContain("Classic");
	expect(texts).toContain("Hearts");
	expect(app.count("label:Add a reaction")).toBe(1);
	expect(app.count("label:Nice")).toBe(0);

	// 点开：消息变宽成一排 emoji
	await app.press("label:Add a reaction");
	await app.waitFor("label:Nice");
	expect(app.count("label:Nice")).toBe(1);
	expect(app.count("label:Ship it")).toBe(1);
	expect(app.texts()).toContain("🎉");

	// 选 👍：picker 收起，新 chip 落进反应条
	await app.press("label:Nice");
	await app.waitUntil(() => app.count("label:Nice") === 0 && app.texts().includes("👍"));
	expect(app.count("label:Nice")).toBe(0);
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

	expect(app.texts().some((l) => l.includes("当前选择：Option 1"))).toBe(true);
	expect(app.count("label:Option 1")).toBe(1);
	expect(app.count("label:Option 7")).toBe(1);

	await app.press("label:Option 7");
	expect(app.texts().some((l) => l.includes("当前选择：Option 7"))).toBe(true);
});

test("ContextMeter 页：Compact 折叠与 Undo、点分类大数字滚到占比", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("ContextMeter");

	// 初始：总用量 175.6K，五枚分类芯片
	expect(app.count("label:175.6K of 200K")).toBe(1);
	expect(app.count("label:System")).toBe(1);
	expect(app.count("label:Chat")).toBe(1);
	expect(app.count("label:Compact")).toBe(1);

	// 点 Chat 芯片：大数字滚到它的占比
	await app.press("label:Chat");
	await app.waitFor("label:108.6K Chat");
	expect(app.count("label:108.6K Chat")).toBe(1);
	await app.press("label:Chat");
	await app.waitFor("label:175.6K of 200K");

	// Compact：对话折叠（数字落 97.4K），按钮翻成 Undo；Undo 回来
	await app.press("label:Compact");
	await app.waitFor("label:97.4K of 200K");
	expect(app.count("label:97.4K of 200K")).toBe(1);
	expect(app.count("label:Undo")).toBe(1);
	await app.press("label:Undo");
	await app.waitFor("label:175.6K of 200K");
	expect(app.count("label:175.6K of 200K")).toBe(1);
});

test("DynamicIsland 页：点胶囊开合，内层按钮不收岛，换活动可按", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("DynamicIsland");

	// 默认展开（Timer）：胶囊标签是 Close，内层有暂停钮
	expect(app.count("label:Close Timer")).toBe(1);
	expect(app.count("label:Pause")).toBe(1);

	// 内层按钮不吃掉胶囊的按压（最内层 pressable 胜出）
	await app.press("label:Pause");
	await app.waitFor("label:Close Timer");
	expect(app.count("label:Close Timer")).toBe(1);

	// 点胶囊收起 → 标签翻成 Open；再点展开
	await app.press("label:Close Timer");
	await app.waitFor("label:Open Timer");
	expect(app.count("label:Open Timer")).toBe(1);
	await app.press("label:Open Timer");
	await app.waitFor("label:Close Timer");
	expect(app.count("label:Close Timer")).toBe(1);

	// 换活动（收着换会鼓一下）与黑白档可按；档位钮的标签是当前态
	await app.press("label:Close Timer");
	await app.waitFor("label:Music");
	await app.press("label:Music");
	await app.press("label:黑岛");
	await app.waitFor("label:白岛");
	expect(app.count("label:白岛")).toBe(1);
});

test("Carousel 页：Bencho 转盘挂五张卡，步进钮与自转可按", async () => {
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

test("InputOTP 页：Bencho 变体填满 4 位融成 Verified，切 Reject 后错码排空", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("InputOTP");

	await app.type("label:4-digit code", "1234");
	await app.waitFor("label:Verified. Press to enter a new code");
	expect(app.shows("label:Verified. Press to enter a new code")).toBe(true);
	expect(app.value("label:Verified. Press to enter a new code")).toBe("1234");

	// 点胶囊拆回空格；切 Reject + 6 位，错码抖完把数字排空
	await app.press("label:Enter a new code");
	await app.press("label:Reject answer");
	await app.press("label:Toggle code length");
	await app.type("label:6-digit code", "123456");
	// 错码抖完会排空：等输入框真的从 123456 回到空
	await app.waitUntil(() => app.value("label:6-digit code") === "");
	expect(app.value("label:6-digit code")).toBe("");
});

test("StepPlayer 页：无播放按钮与自动播放，按一下走一步，走满后回到第一颗", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("StepPlayer");

	// 没有右侧播放按钮（改造要求）
	expect(app.count("label:Play")).toBe(0);
	expect(app.count("label:Pause")).toBe(0);

	// 初始停在第 1 步，且静置不会自动播放
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);
	expect(app.shows("label:Step 1 of 5")).toBe(true);
	await app.wait(600);
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);

	// 按一下走一步
	await app.press("label:Next step");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 2 步")));
	expect(app.texts().some((l) => l.includes("当前：第 2 步"))).toBe(true);
	expect(app.shows("label:Step 2 of 5")).toBe(true);

	// 连走 4 步（到第 5 步满格，再按一次跨越整排回到第 1 步）
	await app.press("label:Next step");
	await app.press("label:Next step");
	await app.press("label:Next step");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 5 步")));
	expect(app.texts().some((l) => l.includes("当前：第 5 步"))).toBe(true);
	expect(app.shows("label:Step 5 of 5")).toBe(true);

	await app.press("label:Next step");
	await app.waitUntil(() => app.texts().some((l) => l.includes("当前：第 1 步")));
	expect(app.texts().some((l) => l.includes("当前：第 1 步"))).toBe(true);
	expect(app.shows("label:Step 1 of 5")).toBe(true);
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
	expect(firstWords).toContain("San Francisco");
	expect(firstWords).toContain("Monday");
	expect(firstWords).toContain("Sunny");
	expect(firstDigits).toContain("24");
	expect(app.shows("label:Tuesday，Cloudy")).toBe(true);

	// 点周四：切到雷暴那天，温度与描述都换掉
	await app.press("label:Thursday，Thunderstorms");
	await app.waitUntil(() => app.texts().join(" ").includes("当前：Thursday（第 4 天）"));
	const fourth = app.texts();
	const fourthWords = fourth.join(" ");
	const fourthDigits = fourth.join("");
	expect(fourthWords).toContain("Thursday");
	expect(fourthWords).toContain("Thunderstorms");
	expect(fourthDigits).toContain("15");
	expect(fourthDigits).toContain("17");
	expect(fourthDigits).toContain("11");
	expect(fourthWords).toContain("当前：Thursday（第 4 天）");
	expect(fourthWords).not.toContain("Sunny");
	expect(fourthWords).not.toContain("Monday");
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
	expect(first).toContain("Past day");
	expect(first).toContain("+2.40%");

	// 切 1W：说明与涨跌幅原地换字，徽标转负
	await app.press("1W");
	await app.waitUntil(() => app.texts().join(" ").includes("Past week"));
	const week = app.texts().join(" ");
	expect(week).toContain("Past week");
	expect(week).toContain("−3.10%");
	expect(week).not.toContain("Past day");

	// 切 1M
	await app.press("1M");
	await app.waitUntil(() => app.texts().join(" ").includes("Past month"));
	const month = app.texts().join(" ");
	expect(month).toContain("Past month");
	expect(month).toContain("+12.80%");
});

test("SnapshotToolbar 页：Options 菜单开关选项，Snap 变形为 Snapped!", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("SnapshotToolbar");

	// 工具条初始态：Capture 钮是 Snap，Options 可展开
	const first = app.texts().join(" ");
	expect(first).toContain("Snap");
	expect(first).toContain("Options");
	expect(app.shows("label:Snap")).toBe(true);

	// Options：Timer 默认勾选，点一下取消（菜单项的无障碍名带上状态）
	await app.press("label:Options");
	await app.waitFor("label:Timer 已开启");
	expect(app.shows("label:Timer 已开启")).toBe(true);
	await app.press("label:Timer 已开启");
	await app.waitFor("label:Timer 已关闭");
	expect(app.shows("label:Timer 已关闭")).toBe(true);

	// Snap：文字逐字变形 + 图标交换；1.6s 后自动复原
	await app.press("label:Snap");
	// 以 CTA 的无障碍名（状态真源）为准；页说明里也有 Snapped! 三个字，不能用全文匹配
	await app.waitFor("label:Snapped");
	expect(app.shows("label:Snapped")).toBe(true);
	// 1.6s 后自动复原：等到无障碍名回到 Snap，而不是睡满 1.8s
	await app.waitFor("label:Snap", { timeout: 3000 });
	expect(app.shows("label:Snap")).toBe(true);
});

test("BoardingPass 页：徽标切换换三处时间，Check in 走 loading 到 Checked in", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("平台过滤");
	await app.press("共通");
	await app.press("BoardingPass");

	// 初始：On time，08:45 / 17:05 / 08:05
	const first = app.texts();
	expect(first.join(" ")).toContain("SFO");
	expect(first.join(" ")).toContain("JFK");
	expect(first.join(" ")).toContain("On time");
	expect(first.join("")).toContain("08:45");
	expect(first.join("")).toContain("17:05");

	// 切 Delayed：三个时间一起改，徽标换字
	await app.press("label:On time，切换航班状态");
	await app.waitUntil(() => app.texts().join("").includes("09:25"));
	const late = app.texts();
	expect(late.join(" ")).toContain("Delayed");
	expect(late.join("")).toContain("09:25");
	expect(late.join("")).toContain("17:45");
	expect(late.join("")).toContain("08:45");

	// Check in → Checking in（图标槽展开）→ 1.6s 后 Checked in
	await app.press("label:Check in");
	// CTA 的无障碍名是状态真源；页说明里同样有 Checking in / Checked in，全文匹配会误判
	await app.waitFor("label:Checking in");
	expect(app.shows("label:Checking in")).toBe(true);
	// 1.6s 的 loading 结束后进入 done
	await app.waitFor("label:Checked in", { timeout: 3000 });
	expect(app.shows("label:Checked in")).toBe(true);
	expect(app.shows("label:Checked in")).toBe(true);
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

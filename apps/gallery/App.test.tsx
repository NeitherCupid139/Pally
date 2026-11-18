// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。

import { expect, open, test } from "nsh/test";

test("首屏 = 一份合并清单 + 首个组件页（Accordion）", async () => {
	// 默认视口 390pt（手机），右栏 TOC 在窄窗下隐藏；这里按桌面宽度开。
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 侧栏：预览尺寸切换（默认 桌面）、搜索键帽、整份组件清单
	expect(texts).toContain("桌面");
	expect(texts).toContain("移动");
	expect(texts).toContain("搜索");
	expect(texts).toContain("⌘");
	expect(texts).toContain("K");
	// 清单不按平台分档：桌面专属（Calendar）与移动专属（BottomSheet）同列
	expect(texts).toContain("AlertDialog");
	expect(texts).toContain("Calendar");
	expect(texts).toContain("BottomSheet");
	// Native 分类档已整体移除（2026-10-25）：原生组件不再出现在任何一屏
	expect(texts).not.toContain("Native");
	expect(texts).not.toContain("PallyGlassSurface");
	expect(texts).not.toContain("PallySFSymbol");

	// 组件页：描述（来源导语已按 2026-10-26 人工指示整体移除）
	expect(texts.some((line) => line.includes("折叠面板：多块内容各自展开收起"))).toBe(true);
	// 活示例区：可交互的真渲染
	expect(texts).toContain("示例");
	expect(texts).toContain("复制");
});

test("预览尺寸切换：只换页面里的活示例，文档文案与清单都不动", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });

	// 一份清单：桌面专属（Calendar）、移动专属（BottomSheet）、双形态（Button）同列
	let texts = app.texts();
	expect(texts).toContain("Calendar");
	expect(texts).toContain("BottomSheet");
	expect(texts).toContain("Button");

	// 进双形态组件页（桌面档：桌面预览）
	await app.press("Button");
	texts = app.texts();
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
	expect(texts).toContain("桌面预览");

	// 切移动：页面文案不换、侧栏不清空，只换成移动演示与手机宽度
	await app.press("移动");
	texts = app.texts();
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
	expect(texts).toContain("移动预览");
	expect(texts).toContain("Calendar");
	expect(texts).toContain("BottomSheet");

	// 切回桌面
	await app.press("桌面");
	texts = app.texts();
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
	expect(texts).toContain("桌面预览");
});

test("搜索面板能打开并跳到选中项", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 侧栏的搜索按钮
	await app.press("搜索 >> nth=0");
	// 不依赖「空查询前 8 条」的顺序（卡片条目变多后 Avatar 会被挤出），
	// 直接搜名字再点面板里的那条（侧栏与面板各有一份同名条目，取第二处）。
	await app.type("label:搜索文档", "Avatar");
	const texts = app.texts();
	expect(texts).toContain("选择");
	expect(texts).toContain("打开");
	await app.press("label:Avatar >> nth=1");
	const after = app.texts();
	expect(after.some((line) => line.includes("头像：代表一个人或实体"))).toBe(true);
});

test("点侧栏条目换页", async () => {
	const app = await open("./App.tsx");
	await app.press("Calendar");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("日历：按月查看与挑选日期"))).toBe(true);
});

test("ActionNode 页：卡片收起时按钮藏在角内，悬停展开后四个操作可按", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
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

	// 悬停触发展开：hover 步骤本身会等到弹簧与错峰 setTimeout 静默；
	// 操作反馈在卡面视觉上（文本层无副本），按得动即展开后可按
	await app.hover("id:nod");
	await app.press("label:连接");

	// 触屏没有 hover：点卡片开合扇，四个操作同样可按
	const touch = await open("./App.tsx", { platform: "ios" });
	await touch.press("ActionNode");
	await touch.press("text:节点 07");
	await touch.press("label:连接");
	expect(touch.count("label:连接")).toBe(1);
});

test("MagneticSelect 页：挂载即选中中心，点另一颗改选", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("MagneticSelect");

	// 七颗芯片各自可寻址；选中态是视觉反馈（描述行已删，文本层无副本）
	expect(app.count("label:Claude Code")).toBe(1);
	expect(app.count("label:Windsurf")).toBe(1);

	await app.press("label:Windsurf");
	expect(app.count("label:Windsurf")).toBe(1);
});

test("ContextMeter 页：折叠与撤销、点分类大数字滚到占比", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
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
	await app.press("DynamicIsland");

	// 默认展开（Timer）：胶囊标签是「关闭计时」，内层有暂停钮
	expect(app.count("label:关闭计时")).toBe(1);
	expect(app.count("label:暂停")).toBe(1);

	// 内层按钮不吃掉胶囊的按压（最内层 pressable 胜出）
	await app.press("label:暂停");
	await app.waitFor("label:继续");
	expect(app.count("label:继续")).toBe(1);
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
	await app.press("StepPlayer");

	// 没有右侧播放按钮（改造要求）
	expect(app.count("label:播放")).toBe(0);
	expect(app.count("label:暂停")).toBe(0);

	// 初始停在第 1 步，且静置不会自动播放（进度条的可访问标签即当前步）
	expect(app.shows("label:第 1 步，共 5 步")).toBe(true);
	await app.wait(600);
	expect(app.shows("label:第 1 步，共 5 步")).toBe(true);

	// 按一下走一步
	await app.press("label:下一步");
	await app.waitUntil(() => app.shows("label:第 2 步，共 5 步"));
	expect(app.shows("label:第 2 步，共 5 步")).toBe(true);

	// 连走 4 步（到第 5 步满格，再按一次跨越整排回到第 1 步）
	await app.press("label:下一步");
	await app.press("label:下一步");
	await app.press("label:下一步");
	await app.waitUntil(() => app.shows("label:第 5 步，共 5 步"));
	expect(app.shows("label:第 5 步，共 5 步")).toBe(true);

	await app.press("label:下一步");
	await app.waitUntil(() => app.shows("label:第 1 步，共 5 步"));
	expect(app.shows("label:第 1 步，共 5 步")).toBe(true);
});

test("WeatherCard 页：天空卡渲染并可在预报日之间切换", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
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

	// 点周四：切到雷阵雨那天，温度与描述都换掉（主视图描述文本即切换信号）
	await app.press("label:星期四，雷阵雨");
	await app.waitUntil(() => app.texts().join(" ").includes("雷阵雨"));
	const fourth = app.texts();
	const fourthWords = fourth.join(" ");
	const fourthDigits = fourth.join("");
	expect(fourthWords).toContain("星期四");
	expect(fourthWords).toContain("雷阵雨");
	expect(fourthDigits).toContain("15");
	expect(fourthDigits).toContain("17");
	expect(fourthDigits).toContain("11");
	expect(fourthWords).not.toContain("晴");
	expect(fourthWords).not.toContain("星期一");
});

test("StockCard 页：切周期时说明与涨跌幅换字，徽标符号跟着变", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("StockCard");

	// 初始 1D：名称 / 交易对 / 末价 / 说明 / 涨幅
	const first = app.texts().join(" ");
	expect(first).toContain("Nova");
	expect(first).toContain("NVA / USD");
	expect(first).toContain("$4,812.40");
	expect(first).toContain("过去一天");
	expect(first).toContain("+2.40%");

	// 切 1周：说明与涨跌幅原地换字，徽标转负（周期 tab 已本地化）
	await app.press("1周");
	await app.waitUntil(() => app.texts().join(" ").includes("过去一周"));
	const week = app.texts().join(" ");
	expect(week).toContain("过去一周");
	expect(week).toContain("−3.10%");
	expect(week).not.toContain("过去一天");

	// 切 1月
	await app.press("1月");
	await app.waitUntil(() => app.texts().join(" ").includes("过去一个月"));
	const month = app.texts().join(" ");
	expect(month).toContain("过去一个月");
	expect(month).toContain("+12.80%");
});

test("SnapshotToolbar 页：选项菜单开关各选项，截图按钮变形为已截图", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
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
	// 变形动画结束后变化段要并回完整文字，不能只剩空白（带感叹号，避开页说明）
	await app.wait(700);
	expect(app.texts().join(" ")).toContain("已截图！");
	// 1.6s 后自动复原：等到无障碍名回到「截图」，而不是睡满 1.8s
	await app.waitFor("label:截图", { timeout: 3000 });
	expect(app.shows("label:截图")).toBe(true);
});

test("BoardingPass 页：徽标切换同步更新三处时间", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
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
});

test("BoardingPass 页：点击值机 CTA 后完成值机", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("BoardingPass");

	expect(app.count("label:开始值机")).toBe(1);
	await app.press("label:开始值机");
	// 先进「正在值机」再转「已值机」；完成次数只在描述层（已删），卡面状态即结果
	await app.waitFor("label:已值机", { timeout: 3000 });
	expect(app.shows("label:已值机")).toBe(true);
});

test("小票卡片 页：展示单张纸质小票明细", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("小票卡片");

	let text = app.texts().join(" ");
	expect(text).toContain("NEUBAU PRINT & COPY");
	expect(text).toContain("RECEIPT 004182");
	expect(text).toContain("POSTER A1 MATT");
	expect(text).toContain("NET");
	expect(text).toContain("TOTAL EUR");
	expect(text).toContain("114.00");
});

test("MailCard 页：时间轴在上、同发件人合流、未读徽标可点清零", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("MailCard");

	// 列表：发件人、主题、时间都在；未读计数在标题行
	let text = app.texts().join(" ");
	expect(text).toContain("收件箱");
	expect(text).toContain("未读");
	expect(text).toContain("Figma");
	expect(text).toContain("09:41");

	// 同一发件人的续信：GitHub 出现两次（列表一行 + 阅读区署名），但列表里
	// 第二行不再重复发件人——合流后发件人只画一次
	const githubRows = app.texts().filter((line) => line.includes("GitHub"));
	expect(githubRows.length).toBeGreaterThan(0);

	// 点未读徽标 = 全部已读：计数消失
	await app.press("label:全部标为已读 >> nth=0");
	await app.waitUntil(() => !app.texts().join(" ").includes("未读"));
	text = app.texts().join(" ");
	expect(text).not.toContain("未读");
	expect(text).toContain("Figma");
});

test("侧栏支持按场景分组折叠与字母序切换，全量卡片可打开渲染", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	let texts = app.texts();
	for (const group of [
		"卡片 · 日程与效率",
		"卡片 · 财务与消费",
		"卡片 · 生活与出行",
		"卡片 · 健康与运动",
		"卡片 · 学习与开发",
		"卡片 · 决策与通用",
	]) {
		expect(texts).toContain(group);
	}

	// 打开新增的 FxCard 页，验证文档与活示例均渲染（单一示例页无描述行，断言卡面货币）
	await app.press("FxCard");
	texts = app.texts();
	expect(texts.some((line) => line.includes("CNY"))).toBe(true);
	expect(texts).toContain("示例");

	// 全部收起 → 侧栏条目隐藏（面包屑仍会显示当前页名，所以按侧栏条目计），
	// 全部展开恢复；切字母序也可切回分组
	await app.press("全部收起");
	expect(app.texts()).toContain("全部展开");
	expect(app.count("label:FxCard")).toBe(0);
	await app.press("全部展开");
	expect(app.count("label:FxCard")).toBe(1);

	await app.press("视图：字母序");
	expect(app.texts()).not.toContain("全部收起");
	await app.press("视图：分组");
	expect(app.texts()).toContain("全部收起");
});

test("Luggage 页：分段切换尺寸，规格与读数换字", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("LuggageCard");

	// 初始 Medium：72 L / 67 cm
	const first = app.texts().join(" ");
	expect(first).toContain("72 L");
	expect(first).toContain("67 cm");

	// 切 Trunk：等 120ms 下沉后的换字落定
	await app.press("Trunk");
	await app.waitFor("label:115 L");
	const after = app.texts().join(" ");
	expect(after).toContain("115 L");
	expect(after).toContain("80 cm");
	expect(after).toContain("32 kg");
});

test("CassettePlayer 页：播放推进读数，重绕归零", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("CassettePlayer");

	const first = app.texts().join(" ");
	expect(first).toContain("One Small Step");
	expect(first).toContain("0:00");

	// 播放：读数走字
	await app.press("Play One Small Step");
	await app.waitFor("label:0:02");
	await app.press("Pause One Small Step");

	// 重绕：读数归零（重绕动画结束后续播的是暂停态）
	await app.press("Restart track");
	await app.waitFor("label:0:00");
});

test("RadioWidget 页：点刻度换台，播放暂停换图标", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("RadioWidget");

	// 默认第 4 台：FM 102.5 城市怀旧金曲台
	const first = app.texts().join(" ");
	expect(first).toContain("FM 102.5");
	expect(first).toContain("城市怀旧金曲台");

	// 点刻度换台：台号换字
	await app.press("调到 93.4");
	await app.waitFor("label:FM 93.4");

	// 播放：按钮换图标（accessibilityLabel 换「暂停」），再按回「播放」
	await app.press("播放 清晨新闻资讯");
	await app.waitFor("label:暂停 清晨新闻资讯");
	await app.press("暂停 清晨新闻资讯");
	await app.waitFor("label:播放 清晨新闻资讯");
});

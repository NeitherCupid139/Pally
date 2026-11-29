// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。
//
// 画廊 = 三标签设计系统工作台：
//   组件（左栏分类树 + 中间 100% 原比例居中舞台直接展示全部形态 + 右栏极简检查器）
//   页面（软件真实页面活预览 + 右栏移动端/桌面端切换）
//   架构（Mermaid 总览 + 子系统详情）

import { expect, open, test } from "nsh/test";

test("首屏 = 组件标签三栏：居中舞台直接展示 Button 全部形态，右栏极简统一", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 标题栏：三个标签 + 右端搜索钮
	expect(texts).toContain("组件");
	expect(texts).toContain("页面");
	expect(texts).toContain("架构");
	expect(texts).not.toContain("组件画廊");
	expect(app.count("label:搜索")).toBe(2);

	// 舞台直接铺开 Button 的全部形态（可直接上手点击交互）
	expect(texts).toContain("变体");
	expect(texts).toContain("尺寸");
	expect(texts).toContain("带图标");
	expect(texts).toContain("仅图标");
	expect(texts).toContain("加载态");
	expect(texts).toContain("上传文件");
	expect(texts).toContain("禁用态");

	// 右栏检查器：仅端档 / 组件名 + 复制 / 主题颜色 / 背景，不做属性编辑
	expect(texts).toContain("移动端");
	expect(texts).toContain("桌面端");
	expect(texts).toContain("Button");
	expect(texts).toContain("主题颜色");
	expect(texts).toContain("背景");
	expect(texts).toContain("复制");
	expect(texts).not.toContain("属性与状态");
	expect(app.count("布局")).toBe(1);
});

test("检查器操作：移动端 / 桌面端切换、恢复默认背景与复制组件", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:移动端");
	await app.press("label:桌面端");
	await app.press("label:恢复默认");
	await app.press("label:复制");
	expect(app.count("label:已复制")).toBe(1);
});

test("舞台活组件可直接交互（点击上传文件进加载态）", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:上传文件");
	expect(app.texts()).toContain("上传中…");
});

test("跨组直达：Spotlight 搜索面板搜到别的分类直达该组件", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:搜索 >> nth=0");
	await app.type("label:搜索框", "Calendar");
	await app.press("label:搜索 Calendar");
	expect(app.texts()).toContain("Calendar");

	await app.press("label:搜索 >> nth=0");
	await app.type("label:搜索框", "Tabs");
	await app.press("label:搜索 Tabs");
	expect(app.texts()).toContain("Tabs");
});

test("卡片组件：右栏移动端 / 桌面端切换在位可切", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 卡片");
	await app.press("label:分组 网格规范");
	await app.press("label:图层 网格卡 · Grid");
	const texts = app.texts();
	expect(texts).toContain("网格卡 · Grid");
	expect(texts).toContain("4×4");
	expect(texts).toContain("8×6");
	expect(texts).toContain("8×8");
	expect(texts).toContain("移动端");
	expect(texts).toContain("桌面端");
	await app.press("label:移动端");
	await app.press("label:桌面端");
});

test("卡片组件：Agent 卡片分组含 20 枚双尺寸双主题卡片且无总览墙与系统启动器杂卡", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 卡片");
	await app.press("label:分组 Agent 卡片");

	const navTexts = app.texts();
	expect(navTexts).not.toContain("小组件总览 · Wall");
	expect(navTexts).not.toContain("MessageCard · 消息");
	expect(navTexts).not.toContain("SiriCard · 建议");
	expect(navTexts).not.toContain("DownloadCard · 下载");
	expect(navTexts).not.toContain("ShortcutsCard · 快捷指令");

	// 天气卡：4×4 与 8×4 及深浅色切换
	await app.press("label:图层 WeatherCard · 天气");
	expect(app.texts()).toContain("4 × 4");
	expect(app.texts()).toContain("Shanghai");
	await app.press("label:尺寸 8×4");
	expect(app.texts()).toContain("8 × 4");
	expect(app.texts()).toContain("MON");

	// 深浅色切换
	await app.press("label:深色");
	await app.press("label:浅色");

	// 时钟卡：4×4 为沿边 60 刻度极简数字时钟，切到 8×4 显示 WORLD CLOCK 宽版
	await app.press("label:尺寸 4×4");
	await app.press("label:图层 ClockCard · 时钟");
	expect(app.texts()).toContain("4 × 4");
	expect(app.texts()).toContain("9:41");
	await app.press("label:尺寸 8×4");
	expect(app.texts()).toContain("8 × 4");
	expect(app.texts()).toContain("WORLD CLOCK");

	// 噪音计与决策转盘卡
	await app.press("label:尺寸 4×4");
	await app.press("label:图层 NoiseCard · 噪音计");
	expect(app.texts()).toContain("47.8");
	expect(app.texts()).toContain("32-80");

	await app.press("label:图层 DecisionCard · 决策转盘");
	expect(app.texts()).toContain("spin");

	// 设备卡：4×4 支持 单设备/全部 切换
	await app.press("label:尺寸 4×4");
	await app.press("label:图层 DevicesCard · 设备");
	expect(app.texts()).toContain("yuhang's Airpods Max");
	await app.press("label:切换视图 单设备 / 全部");
	expect(app.texts()).toContain("Yuhang's iPhone");
});

test("标签页：页面 = shared/ui 真组件活预览（可独立挂载的页面已接真组件）", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 页面");
	const texts = app.texts();
	expect(texts).toContain("会话（主界面）");
	expect(texts).toContain("引导");
	expect(texts).toContain("任务");
	expect(texts).toContain("设置");
	expect(texts).not.toContain("卡片一览");
	expect(texts).toContain("待接");
	expect(texts.some((line) => line.includes("待接入"))).toBe(true);
	expect(texts).toContain("移动端");
	expect(texts).toContain("桌面端");
	expect(texts).toContain("复制");

	await app.press("label:页面 引导");
	await app.waitFor("创建助理");
	expect(app.texts().some((line) => line.includes("创建助理"))).toBe(true);

	await app.press("label:页面 设置");
	expect(app.texts().some((line) => line.includes("关于") || line.includes("语言"))).toBe(true);
	await app.press("label:移动端");
	expect(app.texts().some((line) => line.includes("关于") || line.includes("通用"))).toBe(true);
	await app.press("label:桌面端");

	await app.press("label:页面 任务");
	expect(app.texts().some((line) => line.includes("待接入") && line.includes("任务"))).toBe(true);

	await app.press("label:搜索");
	await app.type("label:搜索框", "设置");
	await app.press("label:搜索 设置");
	expect(app.texts().some((line) => line.includes("关于") || line.includes("语言"))).toBe(true);

	await app.press("label:标签 组件");
	expect(app.texts()).toContain("Button");
});

test("标签页：架构 = Mermaid 总览 + 子系统详情", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 架构");
	let texts = app.texts();
	expect(texts.some((line) => line.includes("Pally 架构"))).toBe(true);
	expect(texts).toContain("子系统");
	expect(texts).toContain("Agent 运行时（唯一业务层）");

	await app.press("label:架构 策略引擎");
	texts = app.texts();
	expect(texts.some((line) => line.includes("策略引擎 架构图"))).toBe(true);
	expect(texts).toContain("返回总览");
	expect(texts).toContain("负责什么");
	expect(texts).toContain("不负责什么");
	expect(texts.some((line) => line.includes("只能收紧"))).toBe(true);

	await app.press("label:架构 架构总览");
	expect(app.texts().some((line) => line.includes("Pally 架构总览"))).toBe(true);

	await app.press("label:搜索");
	await app.type("label:搜索框", "存储");
	await app.press("label:搜索 存储");
	expect(app.texts()).toContain("负责什么");

	await app.press("label:标签 组件");
	expect(app.texts()).toContain("Button");
});

// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。
//
// 画廊 = Figma 式三标签工作台：组件（无限画布 + 底部浮动工具条 + 收敛后的
// 检查器——三端档住右栏顶部，可进单组件页看全部形态）、页面（软件真实页面
// 总览）、架构（Mermaid 总览）。属性编辑已按人工指示撤出检查器——形态快选
// 走图层行的悬浮浮层（浮层靠 hover 打开，headless 模拟不了，不在此覆盖）。
// headless 引擎只对视口内的内容出文本树——断言尽量落在检查器（常驻可见）或
// 适配后可见的首屏帧上。

import { expect, open, test } from "nsh/test";

test("首屏 = 组件标签三栏：标题栏只有标签，底部浮动工具条在位", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 标题栏：三个标签 + 右端搜索钮（图标钮，无可见文案）；没有「组件画廊」文案
	expect(texts).toContain("组件");
	expect(texts).toContain("页面");
	expect(texts).toContain("架构");
	expect(texts).not.toContain("组件画廊");
	expect(app.count("label:搜索")).toBe(1);
	// 画布：按钮页的全部帧（标签 + mono id）
	expect(texts).toContain("kit-button");
	expect(texts).toContain("m-link-button");
	// 底部工具条：两档工具 + 缩放（适配是图标钮，按无障碍标签数）
	expect(app.count("label:选中工具")).toBe(1);
	expect(app.count("label:抓手工具")).toBe(1);
	expect(app.count("label:适配页面")).toBe(1);
	expect(texts.some((line) => /^\d+%$/.test(line))).toBe(true);
	// 检查器：未选中给页面信息
	expect(texts.some((line) => line.includes("在画布或左侧图层里点选一个组件"))).toBe(true);
});

test("图层点本体 → 单组件页（全部形态），返回后画布铺开恢复", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:图层 Button");

	// 本体 = 全部：单组件页标题 + 形态铺开 + 底部返回钮（套件钮，无障碍名 = 组件名）；
	// 检查器不再有属性编辑区
	let texts = app.texts();
	expect(texts.some((line) => line.includes("单组件页"))).toBe(true);
	expect(texts).toContain("全部形态");
	expect(texts).toContain("开始使用");
	expect(app.count("label:Button")).toBe(1);
	expect(texts).not.toContain("属性");

	// 返回画布：铺开恢复，检查器照常给信息与布局
	await app.press("label:Button");
	texts = app.texts();
	expect(texts.some((line) => line.includes("单组件页"))).toBe(false);
	expect(texts).toContain("kit-button-group");
	expect(texts).toContain("布局");
});

test("检查器分区：组件名 / 主题颜色 / 布局 / 复制；介绍与其余分区全撤", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:图层 Button");
	const texts = app.texts();
	// 单选只给组件名（一句话介绍 / 分类与形态数 Chip / mono id 都不要）
	expect(texts).toContain("Button");
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(false);
	expect(texts).not.toContain("信息");
	expect(texts).not.toContain("12 种形态");
	// 分区
	expect(texts).toContain("主题颜色");
	expect(texts).toContain("浅色");
	expect(texts).toContain("深色");
	expect(texts).toContain("背景");
	expect(texts).toContain("布局");
	expect(texts).toContain("复制");
	// 2026-11-18 人工指示撤掉的分区，一个都不留
	expect(texts).not.toContain("大小");
	expect(texts).not.toContain("外观");
	expect(texts).not.toContain("圆角");
	expect(texts).not.toContain("内边距");
	expect(texts).not.toContain("属性 JSON");
	// 布局组（套件连体钮，图标 + a11y = 布局 左/中/右）可按；恢复默认与复制可按
	await app.press("label:布局 左");
	await app.press("label:布局 中");
	await app.press("label:布局 右");
	await app.press("label:恢复默认");
	await app.press("label:复制组件");
	// 复制后文案与无障碍名换成「已复制」，1.6s 后还原
	expect(app.count("label:已复制")).toBe(1);
});

test("跨组直达：搜索到别的分类也能一步进单组件页，返回后画布换到那一组", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 搜索是全库的：不用先切分类
	await app.type("label:筛选组件", "Calendar");
	await app.press("label:图层 Calendar");
	// 直接进单组件页
	expect(app.texts().some((line) => line.includes("单组件页"))).toBe(true);
	await app.press("label:Calendar");
	// 画布分组自动跟过去；按钮页不再显示
	const texts = app.texts();
	expect(texts).toContain("kit-calendar");
	expect(texts).not.toContain("kit-button");
	// 顶栏搜索面板同口径（组件标签搜组件）：点开 → 输入 → 点结果进单组件页
	await app.press("label:搜索");
	await app.type("label:搜索框", "Tabs");
	await app.press("label:搜索 Tabs");
	expect(app.texts().some((line) => line.includes("单组件页"))).toBe(true);
});

test("卡片页：右栏三端档（移动端/平板/电脑）在位可切，检查器不再给帧宽档", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:分组 卡片 · 日程与效率");
	await app.press("label:图层 TodoCard");
	const texts = app.texts();
	expect(texts).toContain("移动端");
	expect(texts).toContain("平板");
	expect(texts).toContain("电脑");
	// 三端切换可按（档位是右栏顶部的套件 Tabs）
	await app.press("label:移动端");
	await app.press("label:平板");
	await app.press("label:电脑");
	// 检查器的大小/帧宽档已撤，卡片帧宽全由三端档控制
	expect(texts).not.toContain("帧宽");
});

test("缩放控件（底部）：放大/缩小/点按百分比回 100%", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 打开时先自动适配，起点不一定是 100%——从屏幕上读当前值再断言相对变化。
	const readPercent = () =>
		Number(app.texts().find((line) => /^\d+%$/.test(line))?.replace("%", "") ?? 0);
	const before = readPercent();
	await app.press("label:放大");
	const after = readPercent();
	expect(after).toBeGreaterThan(before);
	// 百分比钮的无障碍名就是当前档（套件 StyledButton，label 跟信号走）
	await app.press(`label:${String(after)}%`);
	expect(readPercent()).toBe(100);
	await app.press("label:缩小");
	expect(readPercent()).toBe(90);
});

test("图层筛选：按名字过滤当前页清单", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.type("label:筛选组件", "LinkButton");
	expect(app.texts()).toContain("全库匹配 1 项");
});

test("画布工具：选中 / 抓手两档切换，抓手回来选中档照常点帧", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:抓手工具");
	await app.press("label:选中工具");
	// 选中档下帧内活组件可按
	await app.press("label:开始使用");
	expect(app.count("label:开始使用")).toBe(1);
});

test("画布帧内的活组件可交互", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 按钮页（首屏适配后帧可见）：帧内的活按钮可按，无障碍标签 = 文案
	expect(app.count("label:开始使用")).toBe(1);
	await app.press("label:开始使用");
	expect(app.count("label:开始使用")).toBe(1);
});

test("标签页：页面 = shared/ui 真组件活预览（可独立挂载的页面已接真组件）", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 页面");
	const texts = app.texts();
	// 左栏清单 = shared/ui 的真实页面；要会话管线状态的三行带「待接」标记
	expect(texts).toContain("会话（主界面）");
	expect(texts).toContain("引导");
	expect(texts).toContain("任务");
	expect(texts).toContain("设置");
	expect(texts).toContain("卡片一览");
	expect(texts).toContain("待接");
	// 默认停在会话（待接）：一行如实说明（要 App 层状态，不是资源问题）
	expect(texts.some((line) => line.includes("待接入"))).toBe(true);
	// 右栏只给页面名与复制
	expect(texts).toContain("复制");
	// 真组件挂载：卡片一览 = CardsGallery（与主应用同一份代码）
	await app.press("label:页面 卡片一览");
	const cards = app.texts();
	expect(cards).toContain("本机取数");
	expect(cards).toContain("按场景");
	// 真组件挂载：引导 = Onboarding 首步
	await app.press("label:页面 引导");
	expect(app.texts().some((line) => line.includes("继续"))).toBe(true);
	// 真组件挂载：设置（SettingsIndex 分区清单，画廊自备的示例状态）
	await app.press("label:页面 设置");
	expect(app.texts().some((line) => line.includes("关于") || line.includes("语言"))).toBe(true);
	// 任务页是手机档页面（桌面端任务在工作面板），点开只有如实待接说明
	await app.press("label:页面 任务");
	expect(app.texts().some((line) => line.includes("待接入") && line.includes("任务"))).toBe(true);
	// 顶栏搜索面板：页面标签搜页面，点选即切那页
	await app.press("label:搜索");
	await app.type("label:搜索框", "卡片");
	await app.press("label:搜索 卡片一览");
	expect(app.texts()).toContain("本机取数");
	// 回组件标签照常
	await app.press("label:标签 组件");
	expect(app.texts()).toContain("kit-button");
});

test("标签页：架构 = Mermaid 总览 + 子系统详情", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 架构");
	let texts = app.texts();
	expect(texts.some((line) => line.includes("Pally 架构"))).toBe(true);
	expect(texts).toContain("子系统");
	expect(texts).toContain("Agent 运行时（唯一业务层）");
	// 子系统详情：点「策略引擎」→ 负责什么 / 不负责什么
	await app.press("label:架构 策略引擎");
	texts = app.texts();
	expect(texts).toContain("负责什么");
	expect(texts).toContain("不负责什么");
	expect(texts.some((line) => line.includes("只能收紧"))).toBe(true);
	// 顶栏搜索面板：架构标签搜子系统，点选右栏给详情
	await app.press("label:搜索");
	await app.type("label:搜索框", "存储");
	await app.press("label:搜索 存储");
	expect(app.texts()).toContain("负责什么");
	// 回组件标签照常工作
	await app.press("label:标签 组件");
	expect(app.texts()).toContain("kit-button");
});

// 只断言「挂在屏幕上的文字与层级」，不做视觉验证（仓库约定见 docs/TESTING.md）。
//
// 画廊已改版为 Figma 式组件工作台（三栏 + 无限画布 + 属性检查器）：
// 这里测的是工作台行为——页面/图层导航、选中 → 检查器、属性编辑 → 画布
// 实时生效、缩放控件、⌘K 跳转与图层筛选。组件本体的深度交互（拖转盘、
// 验证码、收银条…）仍由各自的 demo 逻辑保证，不在这里重复。

import { expect, open, test } from "nsh/test";

test("首屏 = 工作台三栏：页面/图层/画布（按钮页全帧）+ 无选中的页面信息", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	const texts = app.texts();

	// 左栏：页面段 + 图层段（「筛选到 N 项」只在筛选时出现）
	expect(texts).toContain("页面");
	expect(texts).toContain("图层");
	expect(texts).toContain("LinkButton");
	// 画布：按钮页的全部帧（标签 + mono id）
	expect(texts).toContain("kit-button");
	expect(texts).toContain("kit-button-group");
	expect(texts).toContain("m-link-button");
	// 顶栏：搜索与缩放（打开时先自动适配，起点不一定是 100%；适配是纯图标钮）
	expect(texts).toContain("搜索");
	expect(texts.some((line) => /^\d+%$/.test(line))).toBe(true);
	expect(app.count("label:适配页面")).toBe(1);
	// 检查器：未选中给页面信息
	expect(texts.some((line) => line.includes("在画布或左侧图层里点选一个组件"))).toBe(true);
});

test("图层点选 → 检查器出现属性区，画布帧给出可编辑的活实例", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:图层 Button");

	const texts = app.texts();
	expect(texts).toContain("属性");
	expect(texts).toContain("文案");
	expect(texts).toContain("变体");
	expect(texts).toContain("禁用");
	expect(texts).toContain("帧宽");
	// 帧宽三档 + playground 按钮的初始文案
	expect(texts).toContain("窄");
	expect(texts).toContain("标准");
	expect(texts).toContain("宽");
	expect(texts).toContain("开始使用");
});

test("检查器改文案 → 画布帧内实时更新", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:图层 Button");
	await app.type("label:属性 文案", "点我");
	// 帧内按钮文本跟着变（属性信号 → playground 渲染；type 追加在原值后）
	expect(app.texts().some((line) => line.includes("点我"))).toBe(true);
});

test("检查器数字步进 → 滑杆读数同步", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:页面 控件");
	await app.press("label:图层 Slider");
	// 数值 40 起，+7 步到 47；滑杆的 Output 是 Text 节点
	for (let i = 0; i < 7; i++) await app.press("label:增加");
	await app.waitFor("text:47");
	expect(app.count("text:47")).toBeGreaterThanOrEqual(1);
});

test("页面切换：画布换帧、选中清空回到页面信息", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:图层 Button");
	expect(app.texts()).toContain("属性");
	await app.press("label:页面 表单");

	const texts = app.texts();
	expect(texts).toContain("kit-input");
	expect(texts).not.toContain("kit-button");
	expect(texts.some((line) => line.includes("在画布或左侧图层里点选一个组件"))).toBe(true);
});

test("卡片页：顶栏出现规格档，卡片帧的检查器只给规格档提示", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:页面 卡片 · 日程与效率");
	expect(app.texts()).toContain("小 2×2");
	expect(app.texts()).toContain("中 4×2");

	await app.press("label:图层 TodoCard");
	const texts = app.texts();
	expect(texts.some((line) => line.includes("卡片帧宽随规格档"))).toBe(true);
	// 卡片帧不给帧宽档（宽度由规格档控制）
	expect(texts).not.toContain("帧宽");
});

test("缩放控件：放大/缩小/点按百分比回 100%", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 打开时先自动适配，起点不一定是 100%——从屏幕上读当前值再断言相对变化。
	const readPercent = () =>
		Number(app.texts().find((line) => /^\d+%$/.test(line))?.replace("%", "") ?? 0);
	const before = readPercent();
	await app.press("label:放大");
	const after = readPercent();
	expect(after).toBeGreaterThan(before);
	await app.press(`label:缩放 ${String(after)}%，点按回到 100%`);
	expect(readPercent()).toBe(100);
	await app.press("label:缩小");
	expect(readPercent()).toBe(90);
});

test("⌘K 搜索：跳页 + 选中 + 未接属性的组件给登记提示", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:搜索组件（⌘K）");
	await app.type("label:搜索文档", "Calendar");
	await app.press("label:Calendar");

	const texts = app.texts();
	expect(texts).toContain("kit-calendar");
	expect(texts.some((line) => line.includes("该组件暂未接属性编辑"))).toBe(true);
});

test("图层筛选：按名字过滤当前页清单", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.type("label:筛选组件", "LinkButton");
	expect(app.texts()).toContain("筛选到 1 项");
});

test("标签页：页面 = 每组件一页的文档视图（描述 / 复制 / 活示例）", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("label:标签 页面");
	// 文档页：首个组件（Button）的描述与复制钮都在
	let texts = app.texts();
	expect(texts.some((line) => line.includes("按钮：触发一个操作"))).toBe(true);
	expect(texts).toContain("复制");
	// 左栏切组选组件：文档页跟着换
	await app.press("label:页面 日期与时间");
	await app.press("label:图层 Calendar");
	expect(app.texts().some((line) => line.includes("日历：按月查看与挑选日期"))).toBe(true);
	// 回到组件标签：画布上就是刚看的组件
	await app.press("label:标签 组件");
	expect(app.texts()).toContain("kit-calendar");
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
	// 回组件标签照常工作
	await app.press("label:标签 组件");
	expect(app.texts()).toContain("kit-button");
});

test("画布工具：选中 / 抓手两档切换，抓手回来选中档照常点帧", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	expect(app.count("label:选中工具")).toBe(1);
	expect(app.count("label:抓手工具")).toBe(1);
	await app.press("label:抓手工具");
	await app.press("label:选中工具");
	// 选中档下帧内活组件可按
	await app.press("label:开始使用");
	expect(app.count("label:开始使用")).toBe(1);
});

test("画布帧内的活组件可交互，属性编辑实时联动到帧", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	// 按钮页（首屏适配后帧可见）：帧内的活按钮可按，无障碍标签 = 文案
	expect(app.count("label:开始使用")).toBe(1);
	await app.press("label:开始使用");
	// 检查器改文案 → 帧内按钮的标签跟着换（type 追加在原值后）
	await app.press("label:图层 Button");
	await app.type("label:属性 文案", "点我");
	expect(app.count("label:开始使用点我")).toBe(1);
	expect(app.count("label:开始使用")).toBe(0);
});


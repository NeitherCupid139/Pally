// 画廊里的 MailCard 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-mail.tsx`
// 的组件只负责渲染，发件人、正文与附件都由这里给。默认展开第一封，
// 其余邮件留在卡内的滚动列表里。

import { View } from "nsh";
import { MailCard, type MailItem } from "../../../shared/components/src/kit/kit-mail";

const MAILS: MailItem[] = [
	{
		id: "figma-review",
		from: "Figma",
		initials: "F",
		color: "#7C3AED",
		subject: "设计评审已排期：周四 14:00",
		preview: "评审将覆盖邮件卡与设置页改版，请提前在文件里标注待决议项。",
		body: [
			"评审集中在两个议题：邮件卡的信息层级，以及设置页的分组方式。请在周四上午前把意见写进文件批注。",
			"会议链接在日程邀请里，评审结束后我会把结论同步到这条邮件。",
		],
		time: "09:41",
		unread: true,
		group: "今天",
		attachments: [{ name: "评审议程.pdf", size: "248 KB" }],
	},
	{
		id: "vercel-deploy",
		from: "Vercel",
		initials: "V",
		color: "#3F3F46",
		subject: "Production deployment completed",
		preview: "pally-web 的构建已就绪，预览地址 30 分钟后失效。",
		body: [
			"pally-web 的构建已完成并通过全部检查。",
			"预览环境将在 30 分钟后失效；发布到生产请在项目里点 Promote。",
		],
		time: "09:12",
		unread: true,
		group: "今天",
	},
	{
		id: "linear-sprint",
		from: "Linear",
		initials: "L",
		color: "#5E6AD2",
		subject: "本周冲刺进度已更新",
		preview: "已完成 18 个议题，还剩 6 个在进行中，两个阻塞项等待设计确认。",
		body: [
			"冲刺进行到第 3 天：已完成 18 个议题，还剩 6 个在进行中。",
			"两个阻塞项都卡在等待设计确认，其余按计划推进。",
		],
		time: "08:47",
		unread: true,
		group: "今天",
	},
	{
		id: "standup-move",
		from: "产品团队",
		initials: "产",
		color: "#0E7490",
		subject: "周一站会改到 10:30",
		preview: "日历邀请已经更新，地点仍在 2 号会议室，不需要手动改。",
		body: ["从本周起，周一站会改到 10:30，地点仍在 2 号会议室。", "日历邀请已经更新，不需要手动改。"],
		time: "08:20",
		group: "今天",
	},
	{
		id: "finance-reimburse",
		from: "财务部",
		initials: "财",
		color: "#047857",
		subject: "11 月报销单已通过",
		preview: "报销单通过财务审核，预计 3 个工作日内到账。",
		body: ["你提交的 11 月报销单已通过财务审核，预计 3 个工作日内到账。", "如有疑问请直接回复本邮件。"],
		time: "18:20",
		group: "昨天",
	},
	{
		id: "github-advisory",
		from: "GitHub",
		initials: "G",
		color: "#3F3F46",
		subject: "Security advisory resolved",
		preview: "A dependency vulnerability in pally-web has been patched.",
		body: [
			"A dependency vulnerability in `pally-web` has been patched and the alert is now closed.",
			"No action is needed.",
		],
		time: "16:05",
		group: "昨天",
	},
	{
		id: "stripe-invoice",
		from: "Stripe",
		initials: "S",
		color: "#635BFF",
		subject: "Your November invoice is ready",
		preview: "The card ending in 4242 will be charged on November 12.",
		body: [
			"Your November invoice for Pally Pro is attached.",
			"The card ending in 4242 will be charged on November 12.",
		],
		time: "10:32",
		group: "昨天",
		attachments: [{ name: "invoice-11.pdf", size: "96 KB" }],
	},
	{
		id: "notion-weekly",
		from: "Notion",
		initials: "N",
		color: "#B45309",
		subject: "本周编辑回顾",
		preview: "本周共编辑 24 个页面，新增 3 个数据库模板。",
		body: ["本周共编辑 24 个页面，新增 3 个数据库模板。", "最常协作的成员是 Maya 和 Leo。"],
		time: "周一",
		group: "更早",
	},
	{
		id: "design-mail-card",
		from: "设计团队",
		initials: "设",
		color: "#BE123C",
		subject: "组件库邮件卡定稿",
		preview: "邮件卡规格已定稿，附 Figma 源文件，改样式前先看命名。",
		body: [
			"邮件卡规格已定稿：卡片宽 360，行高按内容自适应，展开区展示正文与附件。",
			"附件是 Figma 源文件，改样式前先看一眼命名。",
		],
		time: "周一",
		group: "更早",
		attachments: [
			{ name: "邮件卡规格.fig", size: "1.2 MB" },
			{ name: "走查清单.md", size: "12 KB" },
		],
	},
];

export function MailCardDemo() {
	return (
		<View style={{ alignItems: "flex-start" }}>
			<MailCard items={MAILS} initialOpen={0} testID="mail-card" />
		</View>
	);
}

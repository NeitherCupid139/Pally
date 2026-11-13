// 画廊里的 MailCard 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-mail.tsx`
// 的组件只负责渲染，发件人、正文与附件都由这里给。两段示例是同一份数据、同一颗
// 组件：窄版固定 360，宽版交给容器（文档栏宽），到 620 以上自己切成双栏。

import { View, signal } from "nsh";
import { DemoBlock } from "../../../shared/components/src/kit/kit";
import { MailCard, type MailItem } from "../../../shared/components/src/kit/kit-mail";

const MAILS: MailItem[] = [
	{
		id: "figma-review",
		from: "Figma",
		address: "notifications@figma.com",
		initials: "F",
		color: "#7C3AED",
		subject: "设计评审已排期：周四 14:00",
		preview: "评审将覆盖邮件卡与设置页改版，请提前在文件里标注待决议项。",
		body: [
			"周四 14:00 的评审集中在两个议题：邮件卡的信息层级，以及设置页的分组方式。请在周四上午前把意见写进文件批注，没写批注的条目按默认方案处理。",
			"邮件卡这边，窄宽度下只保留一行摘要，展开后正文与附件压在行内；宽度到 620 以上换成左边的收件箱列表加右边的阅读区，右侧正文列有可读宽度上限，再宽也不会拉成一行长字。请重点看这个切换点够不够自然。",
			"设置页这边只改分组标题与间距，控件本身不动。",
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
		address: "notifications@vercel.com",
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
		address: "no-reply@linear.app",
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
		address: "team@pally.dev",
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
		address: "finance@pally.dev",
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
		address: "notifications@github.com",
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
		id: "github-advisory-followup",
		from: "GitHub",
		address: "notifications@github.com",
		initials: "G",
		color: "#3F3F46",
		subject: "Security advisory follow-up",
		preview: "同一发件人的第二封：头像与发件人只画一次，主题列对齐。",
		body: ["这是同一发件人的续信，列表里头像与发件人只画第一封。"],
		time: "16:42",
		group: "昨天",
	},
	{
		id: "stripe-invoice",
		from: "Stripe",
		address: "invoice+stripe@stripe.com",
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
		address: "team@makenotion.com",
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
		address: "design@pally.dev",
		initials: "设",
		color: "#BE123C",
		subject: "组件库邮件卡定稿",
		preview: "邮件卡规格已定稿，附 Figma 源文件，改样式前先看命名。",
		body: [
			"邮件卡规格已定稿：窄版行内展开正文与附件，卡宽到 620 以上换成列表加阅读双栏。",
			"这封正文走 **Markdown** 排版：",
			"",
			"- 时间固定在右上，成一条时间轴",
			"- 同一发件人的连续邮件合流",
			"- 附件在窄版与双栏是同一种文件卡",
			"",
			"改样式前先看附件里的命名。",
		],
		markdown: true,
		time: "周一",
		group: "更早",
		attachments: [
			{ name: "邮件卡规格.fig", size: "1.2 MB" },
			{ name: "走查清单.md", size: "12 KB" },
		],
	},
];

export function MailCardDemo() {
	// 「标为已读」是活示例：点徽标把未读清零，点阅读区的「已读」把单封标记掉。
	const mails = signal<MailItem[]>(MAILS);
	const markAllRead = () => mails.set(mails().map((mail) => ({ ...mail, unread: false })));
	const markRead = (index: number) =>
		mails.update((list) =>
			list.map((mail, i) => (i === index ? { ...mail, unread: false } : mail)),
		);

	return (
		<View style={{ gap: 24, alignSelf: "stretch" }}>
			<DemoBlock title="窄版：行内展开">
				<View style={{ alignSelf: "flex-start" }}>
					<MailCard
						items={mails}
						initialOpen={0}
						onMarkAllRead={markAllRead}
						onMarkRead={markRead}
						testID="mail-card"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="宽版：收件箱 + 阅读双栏">
				<MailCard
					items={mails}
					initialOpen={0}
					width="100%"
					onMarkAllRead={markAllRead}
					onMarkRead={markRead}
					testID="mail-card-wide"
				/>
			</DemoBlock>
		</View>
	);
}

// 画廊里的 MailCard 活示例（Apple Mail Widget 风格）。
//
// 同屏展示 small（300×300 收件箱小组件 + 点入快捷阅读与上下翻封）与 medium（600×300 双栏分组列表 + 阅读区）。

import { View, signal } from "nsh";
import { CardSizes } from "./card-size";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { MailCard, type MailItem } from "../../../shared/components/src/kit/kit-mail";

const INITIAL_MAILS: MailItem[] = [
	{
		id: "figma-review",
		from: "Figma",
		address: "notifications@figma.com",
		initials: "F",
		color: "#7C3AED",
		subject: "设计评审已排期：周四 14:00",
		preview: "评审将覆盖邮件卡与设置页改版，请提前在文件里标注待决议项。",
		body: [
			"周四 14:00 的评审集中在两个议题：邮件卡的信息层级，以及设置页的分组方式。请在周四上午前把意见写进文件批注，未标注的条目按默认方案推进。",
			"会议链接已同步到日程邀请里，评审结束后我会把最终结论整理到这条邮件。",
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
		preview: "pally-web 构建已就绪，预览链接 30 分钟后失效。",
		body: [
			"pally-web 的生产构建已完成并通过全部检查。",
			"预览环境将在 30 分钟后失效；如需正式切换流量，请在项目控制台点击 Promote。",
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
		preview: "已完成 18 个议题，还剩 6 个进行中，2 个阻塞项等待设计确认。",
		body: [
			"冲刺进行到第 3 天：已完成 18 个议题，还剩 6 个在进行中。",
			"两个阻塞项均在等待设计确认，其余按计划推进。",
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
		preview: "日历邀请已经更新，地点仍在 2 号会议室，无需手动调整。",
		body: [
			"从本周起，周一站会改到 10:30，地点仍在 2 号会议室。",
			"日历邀请已经自动更新，不需要手动修改。",
		],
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
		preview: "报销单已通过审核，预计 3 个工作日内到账。",
		body: [
			"你提交的 11 月差旅与办公报销单已通过财务审核，预计 3 个工作日内打款到账。",
			"如有疑问请直接回复本邮件。",
		],
		time: "昨天",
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
		time: "昨天",
		group: "昨天",
		attachments: [{ name: "invoice-11.pdf", size: "96 KB" }],
	},
	{
		id: "design-mail-card",
		from: "设计团队",
		address: "design@pally.dev",
		initials: "设",
		color: "#BE123C",
		subject: "组件库邮件卡定稿",
		preview: "邮件卡规格已定稿，附源文件与走查清单。",
		body: [
			"邮件卡双尺寸定稿要点（**Markdown** 排版示例）：",
			"",
			"- 未读与已读通过蓝点、字重与时间色明确分层",
			"- 小卡点入阅读支持上下翻封",
			"- 宽卡左栏按日期分组，右栏平滑切换正文与附件",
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
	const mails = signal<MailItem[]>(INITIAL_MAILS);
	const unreadCount = () => mails().reduce((n, m) => n + (m.unread ? 1 : 0), 0);

	const markAllRead = () => mails.set(mails().map((mail) => ({ ...mail, unread: false })));
	const markRead = (index: number) =>
		mails.update((list) =>
			list.map((mail, i) => (i === index ? { ...mail, unread: false } : mail)),
		);
	const resetUnread = () => mails.set(INITIAL_MAILS);

	return (
		<View style={{ gap: 14 }}>
			<CardSizes
				render={(size) => (
					<MailCard
						size={size}
						items={mails}
						initialOpen={0}
						onMarkAllRead={markAllRead}
						onMarkRead={markRead}
						testID={size === "small" ? "mail-card" : "mail-card-wide"}
					/>
				)}
			/>
			<If when={unreadCount() < 3}>
				<View style={{ flexDirection: "row" }}>
					<StyledButton label="重置未读状态" icon="rotate-ccw" size="sm" variant={2} onPress={resetUnread} />
				</View>
			</If>
		</View>
	);
}

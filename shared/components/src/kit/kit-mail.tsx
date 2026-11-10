// MailCard —— 邮件卡：一张卡里叠着收件箱，点一行在原地展开正文与附件。
//
// 数据由调用方给（画廊的示例数据只存在于 `apps/gallery`）；颜色走 kit 令牌，
// 深浅色一起翻。行是 `nsh/base` 的 Button（悬停 / 按压反馈交给宿主状态样式），
// 展开时正文由 enterMotion 淡入，容器高度交给宿主 LayoutAnimation；
// 减少动态时直接落位。列表在卡内滚动，长收件箱不会把卡片撑出屏幕。

import {
	LayoutAnimation,
	Scroll,
	Text,
	View,
	reduceMotion,
	signal,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { enterMotion } from "./motion";

// ---------------------------------------------------------------------------
// 数据
// ---------------------------------------------------------------------------

export interface MailAttachment {
	name: string;
	/** 人类可读大小（248 KB / 1.2 MB）。 */
	size?: string;
}

export interface MailItem {
	id?: string;
	/** 发件人显示名。 */
	from: string;
	/** 头像字；缺省按 `from` 推（中文取首字，英文取首字母）。 */
	initials?: string;
	/** 头像底色；缺省按主题色板轮转。 */
	color?: string;
	subject: string;
	/** 收起态的一行摘要。 */
	preview: string;
	/** 展开态的正文段落；缺省用 preview 一段。 */
	body?: string[];
	/** 时间（09:41 / 昨天 / 周一）。 */
	time: string;
	unread?: boolean;
	attachments?: MailAttachment[];
	/** 列表分组小标题（今天 / 昨天）；相邻同组只出现一次。 */
	group?: string;
}

export interface MailCardProps {
	items: MailItem[];
	/** 卡片标题，默认「收件箱」。 */
	title?: string;
	/** 卡内列表的最大高度（点），默认 384。 */
	maxHeight?: number;
	/** 初始展开的那一封；缺省全部收起。 */
	initialOpen?: number;
	/** 展开状态变化时回调，-1 表示全部收起。 */
	onOpenChange?: (index: number) => void;
	testID?: string;
}

// ---------------------------------------------------------------------------
// 头像色板：白字在六档上都过 AA，深浅色通用
// ---------------------------------------------------------------------------

const MAIL_TINTS = ["#2563EB", "#7C3AED", "#B45309", "#047857", "#BE123C", "#0E7490"] as const;

/** `#rrggbb` + alpha。 */
function alpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function initialsOf(from: string): string {
	const trimmed = from.trim();
	if (!trimmed) return "?";
	if (/[\u4e00-\u9fff]/.test(trimmed)) return trimmed.slice(0, 1);
	const words = trimmed.split(/\s+/).filter(Boolean);
	if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
	return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

// ---------------------------------------------------------------------------
// 静态几何：主题色一律在 JSX 里现读，深浅色切换才会跟着变
// ---------------------------------------------------------------------------

const M_CARD: ViewStyle = {
	width: 360,
	maxWidth: "100%",
	borderRadius: 24,
	boxShadow:
		"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
	overflow: "hidden",
};

const M_HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	paddingHorizontal: 16,
	paddingTop: 14,
	paddingBottom: 10,
};

const M_HEAD_ICON: ViewStyle = {
	width: 30,
	height: 30,
	borderRadius: 9,
	alignItems: "center",
	justifyContent: "center",
};

const M_TITLE: TextStyle = { fontSize: 15, lineHeight: 20, fontWeight: "600" };

const M_BADGE: ViewStyle = {
	paddingHorizontal: 8,
	paddingVertical: 3,
	borderRadius: 999,
};

const M_BADGE_TEXT: TextStyle = { fontSize: 11, lineHeight: 14, fontWeight: "600" };

const M_HEAD_SEPARATOR: ViewStyle = { height: 1, marginHorizontal: 16 };

const M_GROUP: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	letterSpacing: 0.4,
	paddingHorizontal: 16,
	paddingTop: 12,
	paddingBottom: 3,
};

const M_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-start",
	paddingHorizontal: 14,
	paddingVertical: 11,
};

const M_DOT_COL: ViewStyle = { width: 9, paddingTop: 7, alignItems: "flex-start" };
const M_DOT: ViewStyle = { width: 7, height: 7, borderRadius: 999 };

const M_AVATAR: ViewStyle = {
	width: 36,
	height: 36,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
	marginRight: 10,
};

const M_AVATAR_TEXT: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "600",
	letterSpacing: 0.2,
	color: "#ffffff",
};

const M_MAIN: ViewStyle = { flex: 1, minWidth: 0, gap: 1 };
const M_SENDER: TextStyle = { fontSize: 13, lineHeight: 18, numberOfLines: 1 };
const M_TIME: TextStyle = { fontSize: 11, lineHeight: 15, fontVariant: ["tabular-nums"] };
const M_SUBJECT: TextStyle = { fontSize: 13, lineHeight: 18, numberOfLines: 1 };
const M_PREVIEW_LINE: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 6 };
const M_PREVIEW: TextStyle = { flex: 1, fontSize: 12, lineHeight: 16, numberOfLines: 1 };
const M_SIDE: ViewStyle = { width: 44, alignItems: "flex-end", gap: 11, marginLeft: 6 };
const M_SEPARATOR: ViewStyle = { height: 1, marginHorizontal: 14 };

const M_BODY: ViewStyle = {
	marginTop: 8,
	paddingLeft: 10,
	borderLeftWidth: 2,
	gap: 6,
};

const M_BODY_TEXT: TextStyle = { fontSize: 13, lineHeight: 19 };

const M_ATTACHMENTS: ViewStyle = { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 };

const M_ATTACHMENT: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 5,
	paddingHorizontal: 8,
	paddingVertical: 5,
	borderRadius: 8,
};

const M_ATTACHMENT_NAME: TextStyle = { fontSize: 11.5, lineHeight: 15, flexShrink: 1, numberOfLines: 1 };
const M_ATTACHMENT_SIZE: TextStyle = { fontSize: 10.5, lineHeight: 14 };

// ---------------------------------------------------------------------------
// 展开区：正文段落 + 附件条；只在展开时挂载，入场动效才有因
// ---------------------------------------------------------------------------

function MailBody(props: { item: () => MailItem; tint: string }) {
	const enter = enterMotion(6, 240);
	const paragraphs = () => (props.item().body?.length ? props.item().body! : [props.item().preview]);
	const attachments = () => props.item().attachments ?? [];

	return (
		<View
			style={[
				M_BODY,
				{ borderLeftColor: alpha(props.tint, 0.4) },
				enter.style,
			]}
		>
			<Each of={paragraphs()} key="index">
				{(line) => <Text style={{ ...M_BODY_TEXT, color: T.foreground, opacity: 0.8 }}>{line()}</Text>}
			</Each>

			<If when={attachments().length > 0}>
				<View style={M_ATTACHMENTS}>
					<Each of={attachments()} key={(file) => file.name}>
						{(file) => (
							<View style={{ ...M_ATTACHMENT, backgroundColor: T.surfaceSecondary }}>
								<Icons name="paperclip" size={12} color={T.muted} />
								<Text style={{ ...M_ATTACHMENT_NAME, color: T.foreground }}>{file().name}</Text>
								<If when={!!file().size}>
									<Text style={{ ...M_ATTACHMENT_SIZE, color: T.muted }}>{file().size}</Text>
								</If>
							</View>
						)}
					</Each>
				</View>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 一行邮件：未读点 + 头像 + 发件人 / 主题 / 摘要 + 时间与展开箭头
// ---------------------------------------------------------------------------

function MailRow(props: {
	item: () => MailItem;
	index: number;
	open: () => boolean;
	toggle: () => void;
	still: boolean;
	separator: boolean;
}) {
	const item = props.item;
	const unread = () => !!item().unread;
	const tint = () => item().color ?? MAIL_TINTS[props.index % MAIL_TINTS.length];
	const rowBg = () => (unread() ? alpha(T.accent, 0.055) : "transparent");
	const hoverBg = () => (unread() ? alpha(T.accent, 0.11) : T.hoverTint);

	return (
		<View>
			<Button
				onPress={props.toggle}
				accessibilityLabel={`${item().from}，${item().subject}，${item().time}${
					unread() ? "，未读" : ""
				}`}
				style={{
					...M_ROW,
					backgroundColor: rowBg(),
					transitionProperty: "background-color, transform, opacity",
					transitionDuration: 140,
					transitionTimingFunction: "ease-out",
				}}
				hoverStyle={{ backgroundColor: hoverBg() }}
				activeStyle={props.still ? {} : { transform: [{ scale: 0.995 }] }}
			>
				<View style={M_DOT_COL}>
					<If when={unread()}>
						<View style={{ ...M_DOT, backgroundColor: T.accent }} />
					</If>
				</View>

				<View style={{ ...M_AVATAR, backgroundColor: tint() }}>
					<Text style={M_AVATAR_TEXT}>{item().initials ?? initialsOf(item().from)}</Text>
				</View>

				<View style={M_MAIN}>
					<Text
						style={{ ...M_SENDER, fontWeight: unread() ? "600" : "500", color: T.foreground }}
					>
						{item().from}
					</Text>
					<Text
						style={{ ...M_SUBJECT, fontWeight: unread() ? "600" : "500", color: T.foreground }}
					>
						{item().subject}
					</Text>

					<If when={!props.open()}>
						<View style={M_PREVIEW_LINE}>
							<Text style={{ ...M_PREVIEW, color: T.muted }}>{item().preview}</Text>
							<If when={(item().attachments?.length ?? 0) > 0}>
								<Icons name="paperclip" size={13} color={T.muted} />
							</If>
						</View>
					</If>

					<If when={props.open()}>
						<MailBody item={item} tint={tint()} />
					</If>
				</View>

				<View style={M_SIDE}>
					<Text
						style={{
							...M_TIME,
							fontWeight: unread() ? "600" : "500",
							color: unread() ? T.accentSoftFg : T.muted,
						}}
					>
						{item().time}
					</Text>
					<Icons
						name="chevron-down"
						size={13}
						color={T.muted}
						style={{
							transform: [{ rotate: props.open() ? "180deg" : "0deg" }],
							transitionProperty: "transform",
							transitionDuration: 180,
							transitionTimingFunction: "ease-out",
						}}
					/>
				</View>
			</Button>

			<If when={props.separator}>
				<View style={{ ...M_SEPARATOR, backgroundColor: T.separator }} />
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function MailCard(props: MailCardProps) {
	const items = props.items;
	const title = props.title ?? "收件箱";
	const still = reduceMotion();
	const start =
		props.initialOpen !== undefined && props.initialOpen >= 0 && props.initialOpen < items.length
			? props.initialOpen
			: -1;
	const openIndex = signal(start);
	const unreadCount = () => items.reduce((n, item) => n + (item.unread ? 1 : 0), 0);

	const toggle = (index: number) => {
		const next = openIndex() === index ? -1 : index;
		if (!still) {
			LayoutAnimation.configureNext({ duration: 240, update: { type: "easeInEaseOut" } });
		}
		openIndex.set(next);
		props.onOpenChange?.(next);
	};

	if (items.length === 0) {
		return (
			<View
				testID={props.testID ?? "mail-card"}
				role="group"
				accessibilityLabel={title}
				style={{ ...M_CARD, backgroundColor: T.surface }}
			>
				<View style={M_HEADER}>
					<View style={{ ...M_HEAD_ICON, backgroundColor: T.accentSoft }}>
						<Icons name="inbox" size={16} color={T.accent} />
					</View>
					<Text style={{ ...M_TITLE, color: T.foreground }}>{title}</Text>
				</View>
				<View style={{ ...M_HEAD_SEPARATOR, backgroundColor: T.surfaceSeparator }} />
				<Text style={{ padding: 20, fontSize: 13, lineHeight: 19, color: T.muted }}>
					收件箱是空的。
				</Text>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "mail-card"}
			role="group"
			accessibilityLabel={`${title}，${items.length} 封邮件`}
			style={{ ...M_CARD, backgroundColor: T.surface }}
		>
			<View style={M_HEADER}>
				<View style={{ ...M_HEAD_ICON, backgroundColor: T.accentSoft }}>
					<Icons name="inbox" size={16} color={T.accent} />
				</View>
				<Text style={{ ...M_TITLE, flex: 1, color: T.foreground }}>{title}</Text>
				<If when={unreadCount() > 0}>
					<View style={{ ...M_BADGE, backgroundColor: T.accentSoft }}>
						<Text style={{ ...M_BADGE_TEXT, color: T.accentSoftFg }}>{`${unreadCount()} 未读`}</Text>
					</View>
				</If>
			</View>

			<View style={{ ...M_HEAD_SEPARATOR, backgroundColor: T.surfaceSeparator }} />

			<Scroll scrollbar={false} style={{ maxHeight: props.maxHeight ?? 384 }}>
				<Each of={items} key={(item, i) => item.id ?? `${item.from}-${i}`}>
					{(item, index) => {
						const i = index();
						const group = item().group;
						const previous = i > 0 ? items[i - 1].group : undefined;
						const next = i + 1 < items.length ? items[i + 1].group : undefined;
						// 同组还没结束就画行分隔线；换组时让分组标题自己当分隔。
						const separator = i < items.length - 1 && (!next || next === group);

						return (
							<View>
								<If when={!!group && group !== previous}>
									<Text style={{ ...M_GROUP, color: T.muted }}>{group}</Text>
								</If>
								<MailRow
									item={item}
									index={i}
									open={() => openIndex() === i}
									toggle={() => toggle(i)}
									still={still}
									separator={separator}
								/>
							</View>
						);
					}}
				</Each>
			</Scroll>
		</View>
	);
}

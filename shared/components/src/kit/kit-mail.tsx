// MailCard —— 邮件卡：收件箱 + 阅读区。
//
// 形态由实测的卡内宽度决定，调用方只给 `width`（默认 360）：
// - 窄（< 620）：单栏。收件箱列表里点一行，在原地展开正文与附件；
//   列表在卡内滚动，长收件箱不会把卡撑出屏幕。
// - 宽（>= 620）：双栏。左边常驻列表，右边是整封的阅读区（大标题 + 完整
//   正文 + 附件行）；正文列有可读宽度上限，卡再宽也不会拉成一行长字。
//
// 数据由调用方给（画廊的示例数据只存在于 `apps/gallery`）；颜色走 kit 令牌，
// 深浅色一起翻。行是 `nsh/base` 的 Button（悬停 / 按压 / 选中交给宿主状态样式），
// 展开时正文由 enterMotion 淡入，容器高度交给宿主 LayoutAnimation；
// 减少动态时直接落位。

import {
	LayoutAnimation,
	Scroll,
	Text,
	View,
	reduceMotion,
	signal,
	type DimensionValue,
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
	/** 发件地址；只出现在双栏阅读区的署名处，缺省不画。 */
	address?: string;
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
	/** 卡片宽度，默认 360；卡内宽度到 620 以上自动切成双栏。 */
	width?: DimensionValue;
	/** 窄版卡内列表的最大高度（点），默认 384。 */
	maxHeight?: number;
	/** 双栏模式的总高度（点），默认 460；窄版不读它。 */
	height?: number;
	/** 初始展开 / 选中的那一封；缺省全部收起。 */
	initialOpen?: number;
	/** 展开 / 选中变化时回调，-1 表示全部收起。 */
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

/** 卡宽到这一档才切成双栏：再窄，阅读区的正文会挤成一条。 */
const SPLIT_MIN = 620;
/** 双栏时的列表宽；卡更宽也不让列表跟着变长。 */
const LIST_W = 288;
/** 双栏时的默认总高。 */
const SPLIT_H = 460;
/** 阅读区正文列的可读宽度上限。 */
const READER_TEXT_W = 600;

const M_CARD: ViewStyle = {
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
	borderRadius: 10,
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
const M_LIST_SEPARATOR: ViewStyle = { height: 1, marginHorizontal: 12 };
const M_PANE_SEPARATOR: ViewStyle = { height: 1 };

const M_GROUP: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	letterSpacing: 0.4,
	paddingHorizontal: 16,
	paddingTop: 12,
	paddingBottom: 3,
};

const M_GROUP_DENSE: TextStyle = {
	fontSize: 10.5,
	lineHeight: 14,
	fontWeight: "600",
	letterSpacing: 0.4,
	paddingHorizontal: 12,
	paddingTop: 10,
	paddingBottom: 2,
};

// 行：窄版三行（发件人 / 主题 / 摘要），双栏版同样的三行但压紧一档。

const M_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-start",
	paddingHorizontal: 14,
	paddingVertical: 11,
};

const M_ROW_DENSE: ViewStyle = {
	flexDirection: "row",
	alignItems: "flex-start",
	paddingHorizontal: 12,
	paddingVertical: 9,
};

const M_DOT_COL: ViewStyle = { width: 9, paddingTop: 6, alignItems: "flex-start" };
const M_DOT: ViewStyle = { width: 7, height: 7, borderRadius: 999 };

const M_AVATAR: ViewStyle = {
	width: 36,
	height: 36,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
	marginRight: 10,
};

const M_AVATAR_DENSE: ViewStyle = {
	...M_AVATAR,
	width: 32,
	height: 32,
	borderRadius: 10,
	marginRight: 9,
};

const M_AVATAR_TEXT: TextStyle = {
	fontSize: 12,
	lineHeight: 16,
	fontWeight: "600",
	letterSpacing: 0.2,
	color: "#ffffff",
};

const M_MAIN: ViewStyle = { flex: 1, minWidth: 0, gap: 1 };
const M_MAIN_DENSE: ViewStyle = { flex: 1, minWidth: 0, gap: 2 };
const M_SENDER_LINE: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 6 };
const M_SENDER: TextStyle = { flexShrink: 1, fontSize: 13, lineHeight: 18, numberOfLines: 1 };
const M_TIME: TextStyle = { fontSize: 11, lineHeight: 15, fontVariant: ["tabular-nums"] };
const M_SUBJECT: TextStyle = { fontSize: 13, lineHeight: 18, numberOfLines: 1 };
const M_SUBJECT_DENSE: TextStyle = { fontSize: 12.5, lineHeight: 17, numberOfLines: 1 };
const M_PREVIEW_LINE: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 6 };
const M_PREVIEW: TextStyle = { flex: 1, fontSize: 12, lineHeight: 16, numberOfLines: 1 };
const M_PREVIEW_DENSE: TextStyle = { flex: 1, fontSize: 11.5, lineHeight: 15, numberOfLines: 1 };
const M_SIDE: ViewStyle = { width: 44, alignItems: "flex-end", gap: 11, marginLeft: 6 };
const M_SEPARATOR: ViewStyle = { height: 1, marginHorizontal: 14 };

// 窄版展开区：左侧一道主色细线，正文与附件缩进在它右边。

const M_BODY: ViewStyle = {
	marginTop: 8,
	paddingLeft: 10,
	borderLeftWidth: 2,
	gap: 7,
};

const M_BODY_TEXT: TextStyle = { fontSize: 13, lineHeight: 19, opacity: 0.86 };

const M_ATTACHMENTS: ViewStyle = { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 1 };

const M_ATTACHMENT: ViewStyle = {
	maxWidth: "100%",
	flexDirection: "row",
	alignItems: "center",
	gap: 5,
	paddingHorizontal: 8,
	paddingVertical: 5,
	borderRadius: 8,
};

const M_ATTACHMENT_NAME: TextStyle = { fontSize: 11.5, lineHeight: 15, flexShrink: 1, numberOfLines: 1 };
const M_ATTACHMENT_SIZE: TextStyle = { fontSize: 10.5, lineHeight: 14 };

// 双栏阅读区：署名行 + 正文列 + 附件行。

const M_READER_HEAD: ViewStyle = { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12, gap: 10 };
const M_READER_SUBJECT: TextStyle = { fontSize: 16.5, lineHeight: 23, fontWeight: "600" };
const M_READER_META: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 10 };
const M_READER_AVATAR: ViewStyle = {
	width: 30,
	height: 30,
	borderRadius: 9,
	alignItems: "center",
	justifyContent: "center",
};
const M_READER_FROM: TextStyle = { fontSize: 13, lineHeight: 18, fontWeight: "600" };
const M_READER_ADDRESS: TextStyle = { fontSize: 11, lineHeight: 15, numberOfLines: 1 };
const M_READER_TEXT: TextStyle = { fontSize: 13.5, lineHeight: 22, opacity: 0.86 };

const M_FILE_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	paddingHorizontal: 10,
	paddingVertical: 8,
	borderRadius: 10,
};

const M_FILE_ICON: ViewStyle = {
	width: 26,
	height: 26,
	borderRadius: 7,
	alignItems: "center",
	justifyContent: "center",
};

const M_FILE_NAME: TextStyle = { flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 17, numberOfLines: 1 };
const M_FILE_SIZE: TextStyle = { fontSize: 11, lineHeight: 15, flexShrink: 0 };

const M_EMPTY_PANE: ViewStyle = {
	flex: 1,
	alignItems: "center",
	justifyContent: "center",
	gap: 8,
	padding: 24,
};

// ---------------------------------------------------------------------------
// 正文段落：两处形态共用一份取段逻辑
// ---------------------------------------------------------------------------

function MailParagraphs(props: { item: () => MailItem; style: TextStyle; tone: string }) {
	const paragraphs = () => (props.item().body?.length ? props.item().body! : [props.item().preview]);
	return (
		<Each of={paragraphs()} key="index">
			{(line) => <Text style={{ ...props.style, color: props.tone }}>{line()}</Text>}
		</Each>
	);
}

// ---------------------------------------------------------------------------
// 窄版展开区：正文段落 + 附件条；只在展开时挂载，入场动效才有因
// ---------------------------------------------------------------------------

function MailBodyInline(props: { item: () => MailItem; tint: string }) {
	const enter = enterMotion(6, 240);
	const attachments = () => props.item().attachments ?? [];

	return (
		<View style={[M_BODY, { borderLeftColor: alpha(props.tint, 0.4) }, enter.style]}>
			<MailParagraphs item={props.item} style={M_BODY_TEXT} tone={T.foreground} />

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
// 双栏阅读区：主题 + 署名 + 正文 + 附件；没有选中时给一句空态
// ---------------------------------------------------------------------------

function MailReader(props: { item: () => MailItem | null; tint: () => string }) {
	const item = () => props.item();
	const attachments = () => item()?.attachments ?? [];

	return (
		<If
			when={!!item()}
			else={
				<View style={M_EMPTY_PANE}>
					<Icons name="mail" size={22} color={T.muted} />
					<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.muted }}>选择一封邮件</Text>
				</View>
			}
		>
			<View style={{ flex: 1, minWidth: 0 }}>
				<View style={M_READER_HEAD}>
					<View style={{ maxWidth: READER_TEXT_W, gap: 10 }}>
						<Text style={{ ...M_READER_SUBJECT, color: T.foreground }}>{item()!.subject}</Text>
						<View style={M_READER_META}>
							<View style={{ ...M_READER_AVATAR, backgroundColor: props.tint() }}>
								<Text style={M_AVATAR_TEXT}>{item()!.initials ?? initialsOf(item()!.from)}</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ ...M_READER_FROM, color: T.foreground }}>{item()!.from}</Text>
								<If when={!!item()!.address}>
									<Text style={{ ...M_READER_ADDRESS, color: T.muted }}>{item()!.address}</Text>
								</If>
							</View>
							<Text style={{ ...M_TIME, color: T.muted }}>{item()!.time}</Text>
						</View>
					</View>
				</View>

				<View style={{ ...M_PANE_SEPARATOR, backgroundColor: T.surfaceSeparator }} />

				<Scroll
					scrollbar={false}
					style={{ flex: 1 }}
					contentStyle={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 20 }}
				>
					<View style={{ maxWidth: READER_TEXT_W, gap: 10 }}>
						<MailParagraphs item={() => item()!} style={M_READER_TEXT} tone={T.foreground} />

						<If when={attachments().length > 0}>
							<View style={{ gap: 6, paddingTop: 4 }}>
								<Each of={attachments()} key={(file) => file.name}>
									{(file) => (
										<View style={{ ...M_FILE_ROW, backgroundColor: T.surfaceSecondary }}>
											<View style={{ ...M_FILE_ICON, backgroundColor: T.surface }}>
												<Icons name="file" size={13} color={T.muted} />
											</View>
											<Text style={{ ...M_FILE_NAME, color: T.foreground }}>{file().name}</Text>
											<If when={!!file().size}>
												<Text style={{ ...M_FILE_SIZE, color: T.muted }}>{file().size}</Text>
											</If>
										</View>
									)}
								</Each>
							</View>
						</If>
					</View>
				</Scroll>
			</View>
		</If>
	);
}

// ---------------------------------------------------------------------------
// 一行邮件：未读点 + 头像 + 发件人 / 主题 / 摘要 + 时间（窄版多一枚展开箭头）
// ---------------------------------------------------------------------------

function MailRow(props: {
	item: () => MailItem;
	index: number;
	active: () => boolean;
	press: () => void;
	still: boolean;
	dense: boolean;
	separator: boolean;
}) {
	const item = props.item;
	const unread = () => !!item().unread;
	const tint = () => item().color ?? MAIL_TINTS[props.index % MAIL_TINTS.length];
	const dense = props.dense;
	// 双栏里选中行常驻主色底；未读只在未选中时留一层很浅的水印。
	const rowBg = () => {
		if (dense) return unread() ? alpha(T.accent, 0.04) : "transparent";
		return unread() ? alpha(T.accent, 0.055) : "transparent";
	};
	const hoverBg = () => {
		if (dense) return props.active() ? T.accentSoftHover : T.hoverTint;
		return unread() ? alpha(T.accent, 0.11) : T.hoverTint;
	};

	return (
		<View>
			<Button
				onPress={props.press}
				selected={dense && props.active()}
				accessibilityLabel={`${item().from}，${item().subject}，${item().time}${
					unread() ? "，未读" : ""
				}`}
				style={{
					...(dense ? M_ROW_DENSE : M_ROW),
					backgroundColor: rowBg(),
					transitionProperty: "background-color, transform, opacity",
					transitionDuration: 140,
					transitionTimingFunction: "ease-out",
				}}
				hoverStyle={{ backgroundColor: hoverBg() }}
				selectedStyle={{ backgroundColor: T.accentSoft }}
				activeStyle={props.still ? {} : { transform: [{ scale: dense ? 0.998 : 0.995 }] }}
			>
				<View style={M_DOT_COL}>
					<If when={unread()}>
						<View style={{ ...M_DOT, backgroundColor: T.accent }} />
					</If>
				</View>

				<View style={{ ...(dense ? M_AVATAR_DENSE : M_AVATAR), backgroundColor: tint() }}>
					<Text style={M_AVATAR_TEXT}>{item().initials ?? initialsOf(item().from)}</Text>
				</View>

				<View style={dense ? M_MAIN_DENSE : M_MAIN}>
					<View style={M_SENDER_LINE}>
						<Text
							style={{
								...M_SENDER,
								fontWeight: unread() ? "600" : "500",
								color: T.foreground,
							}}
						>
							{item().from}
						</Text>
						<If when={!dense}>
							<View style={{ flex: 1 }} />
						</If>
					</View>

					<Text
						style={{
							...(dense ? M_SUBJECT_DENSE : M_SUBJECT),
							fontWeight: unread() ? "600" : "500",
							color: T.foreground,
						}}
					>
						{item().subject}
					</Text>

					{/* 双栏里列表行不因选中变矮：选中只换底色，摘要留着。 */}
					<If when={dense || !props.active()}>
						<View style={M_PREVIEW_LINE}>
							<Text style={{ ...(dense ? M_PREVIEW_DENSE : M_PREVIEW), color: T.muted }}>
								{item().preview}
							</Text>
							<If when={(item().attachments?.length ?? 0) > 0}>
								<Icons name="paperclip" size={12} color={T.muted} />
							</If>
						</View>
					</If>
				</View>

				<If when={!dense}>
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
								transform: [{ rotate: props.active() ? "180deg" : "0deg" }],
								transitionProperty: "transform",
								transitionDuration: 180,
								transitionTimingFunction: "ease-out",
							}}
						/>
					</View>
				</If>

				<If when={dense}>
					<Text style={{ ...M_TIME, color: T.muted, marginLeft: 8 }}>{item().time}</Text>
				</If>
			</Button>

			{/* 展开的正文画在行下面、不塞进发件人那一列：窄卡里也只有一行摘要的缩进，
			 *  正文拿到整行宽（360 宽时从 227 涨到 320），读起来不再是细长条。
			 *  它不在按钮里，读正文时的点击 / 选字不会把邮件收起来。 */}
			<If when={!dense && props.active()}>
				<View style={{ paddingHorizontal: 14, paddingBottom: 12, backgroundColor: rowBg() }}>
					<MailBodyInline item={item} tint={tint()} />
				</View>
			</If>

			<If when={props.separator}>
				<View
					style={{
						...(dense ? M_LIST_SEPARATOR : M_SEPARATOR),
						backgroundColor: T.surfaceSeparator,
					}}
				/>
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

	// 宽度实测：数字 width 直接当首帧答案，百分比 / auto 等宿主量完再切双栏。
	const measured = signal(typeof props.width === "number" ? props.width : 0);
	const split = () => measured() >= SPLIT_MIN;
	const tintOf = (index: number) => items[index]?.color ?? MAIL_TINTS[index % MAIL_TINTS.length];

	const press = (index: number) => {
		if (split()) {
			// 双栏里点行是换阅读对象；再点一次不收起，避免右侧整片空白。
			if (openIndex() === index) return;
			openIndex.set(index);
			props.onOpenChange?.(index);
			return;
		}
		const next = openIndex() === index ? -1 : index;
		if (!still) {
			LayoutAnimation.configureNext({ duration: 240, update: { type: "easeInEaseOut" } });
		}
		openIndex.set(next);
		props.onOpenChange?.(next);
	};

	const cardStyle: ViewStyle = {
		...M_CARD,
		width: props.width ?? 360,
		backgroundColor: T.surface,
	};
	if (split()) cardStyle.height = props.height ?? SPLIT_H;

	if (items.length === 0) {
		return (
			<View
				testID={props.testID ?? "mail-card"}
				role="group"
				accessibilityLabel={title}
				style={cardStyle}
			>
				<View style={M_HEADER}>
					<View style={{ ...M_HEAD_ICON, backgroundColor: T.accentSoft }}>
						<Icons name="inbox" size={16} color={T.accent} />
					</View>
					<Text style={{ ...M_TITLE, color: T.foreground }}>{title}</Text>
				</View>
				<View style={{ ...M_HEAD_SEPARATOR, backgroundColor: T.surfaceSeparator }} />
				<View style={{ ...M_EMPTY_PANE, padding: 28 }}>
					<Icons name="inbox" size={22} color={T.muted} />
					<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.muted }}>收件箱是空的。</Text>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "mail-card"}
			role="group"
			accessibilityLabel={`${title}，${items.length} 封邮件`}
			onLayout={({ bounds }) => {
				const w = bounds.size.width;
				if (w !== measured()) measured.set(w);
			}}
			style={cardStyle}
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

			<If when={split()}>
				<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
					<View
						style={{
							width: LIST_W,
							borderRightWidth: 1,
							borderColor: T.surfaceSeparator,
						}}
					>
						<Scroll scrollbar={false} style={{ flex: 1 }}>
							<MailList
								items={items}
								openIndex={openIndex}
								press={press}
								still={still}
								dense
							/>
						</Scroll>
					</View>
					<MailReader
						item={() => items[openIndex()] ?? null}
						tint={() => tintOf(openIndex())}
					/>
				</View>
			</If>

			<If when={!split()}>
				<Scroll scrollbar={false} style={{ maxHeight: props.maxHeight ?? 384 }}>
					<MailList
						items={items}
						openIndex={openIndex}
						press={press}
						still={still}
						dense={false}
					/>
				</Scroll>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 列表：分组小标题 + 行；两种形态共用同一份分组规则
// ---------------------------------------------------------------------------

function MailList(props: {
	items: MailItem[];
	openIndex: () => number;
	press: (index: number) => void;
	still: boolean;
	dense: boolean;
}) {
	const items = props.items;
	return (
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
							<Text
								style={{
									...(props.dense ? M_GROUP_DENSE : M_GROUP),
									color: T.muted,
								}}
							>
								{group}
							</Text>
						</If>
						<MailRow
							item={item}
							index={i}
							active={() => props.openIndex() === i}
							press={() => props.press(i)}
							still={props.still}
							dense={props.dense}
							separator={separator}
						/>
					</View>
				);
			}}
		</Each>
	);
}

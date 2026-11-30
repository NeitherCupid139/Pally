// MailCard —— 邮件卡（Apple Mail Widget 精修版）：
//
// 按 Apple Widget 两档标准尺寸做真正布局适配（`kit-widget.tsx`）：
// - `small`（300 × 300）：紧凑收件箱小组件。顶部为 Apple Mail 蓝底白信封徽标 + 标题 +
//   未读胶囊；正文为清晰区隔未读/已读的三行列表（蓝点未读标 + 加粗发件人 + 右上等宽时间轴 +
//   主题 + 一行摘要 + 内缩发丝分隔线）。点任一封进入卡片内快捷阅读，支持上下翻封与标为已读。
// - `medium`（600 × 300）：双栏收件箱 + 阅读区。左栏（248px）带分组眉标（今天 / 昨天 / 更早）
//   与胶囊选中态；右栏（351px）带平滑切封过渡、发件人徽标与地址、大标题、正文 / Markdown、
//   按文件类型区分图标的附件卡与标为已读按钮。
//
// 颜色随深浅色主题响应式切换（`colorScheme()`），尊重系统「减少动态效果」（`reduceMotion()`）。

import {
	Canvas,
	Scroll,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type DimensionValue,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import { Button, TextView } from "nsgo/base";
import { Icons, type IconsName } from "../Icons";
import { TEase, enterMotion } from "./motion";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

// ---------------------------------------------------------------------------
// 数据类型（保持完整契约兼容）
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
	/** 发件地址；出现在阅读区署名处，缺省不画。 */
	address?: string;
	/** 头像字；缺省按 `from` 推（中文取首字，英文取首字母）。 */
	initials?: string;
	/** 头像底色；缺省按主题色板轮转。 */
	color?: string;
	subject: string;
	/** 列表摘要。 */
	preview: string;
	/** 展开态的正文段落；缺省用 preview 一段。 */
	body?: string[];
	/** 正文按 Markdown 渲染；缺省 false = 纯文本段落。 */
	markdown?: boolean;
	/** 时间（09:41 / 昨天 / 周一）。 */
	time: string;
	unread?: boolean;
	/** 附件行。 */
	attachments?: MailAttachment[];
	/** 列表分组标签（今天 / 昨天 / 更早；Medium 左栏按分组显示眉标）。 */
	group?: string;
}

export interface MailCardProps {
	/** 邮件列表访问器（套件约定）。 */
	items: () => MailItem[];
	/** 卡片标题，默认「收件箱」。 */
	title?: string;
	/** 可选宽度覆盖；默认随 `size`（small 300 / medium 600）。 */
	width?: DimensionValue;
	/** 兼容旧参数（Widget 固定高度为 300，仅显式传 height 时覆盖）。 */
	maxHeight?: number;
	height?: number;
	/** 初始选中的邮件下标（Medium 右栏默认选中；Small 默认停在收件箱总览）。 */
	initialOpen?: number;
	/** 选中邮件变化回调，-1 表示返回列表。 */
	onOpenChange?: (index: number) => void;
	/** 点未读角标「全部标为已读」回调；不传则角标为纯计数展示。 */
	onMarkAllRead?: () => void;
	/** 点阅读区「标为已读」回调（index）。 */
	onMarkRead?: (index: number) => void;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	testID?: string;
}

// ---------------------------------------------------------------------------
// Apple Mail 色彩与辅助函数
// ---------------------------------------------------------------------------

const AVATAR_TINTS = ["#007AFF", "#5856D6", "#AF52DE", "#FF9500", "#34C759", "#FF2D55"] as const;

interface MailPalette {
	surface: string;
	headerBg: string;
	headerBorder: string;
	appleBlue: string;
	appleBlueSoft: string;
	appleBlueHover: string;
	unreadDotGlow: string;
	rowSelected: string;
	rowHover: string;
	separator: string;
	paneBg: string;
	chipBg: string;
	chipHoverBg: string;
	chipBorder: string;
	cardShadow: string;
	fg: string;
	fgSecondary: string;
	muted: string;
	mutedSoft: string;
}

function getMailPalette(dark: boolean): MailPalette {
	if (dark) {
		return {
			surface: "#1C1C1E",
			headerBg: "linear-gradient(180deg, rgba(10, 132, 255, 0.14) 0%, rgba(10, 132, 255, 0.04) 100%)",
			headerBorder: "rgba(255, 255, 255, 0.08)",
			appleBlue: "#0A84FF",
			appleBlueSoft: "rgba(10, 132, 255, 0.20)",
			appleBlueHover: "rgba(10, 132, 255, 0.30)",
			unreadDotGlow: "0 0 0 2px rgba(10, 132, 255, 0.22)",
			rowSelected: "rgba(10, 132, 255, 0.22)",
			rowHover: "rgba(255, 255, 255, 0.06)",
			separator: "rgba(255, 255, 255, 0.085)",
			paneBg: "#232325",
			chipBg: "rgba(255, 255, 255, 0.06)",
			chipHoverBg: "rgba(255, 255, 255, 0.10)",
			chipBorder: "rgba(255, 255, 255, 0.10)",
			cardShadow:
				"0 0 0 1px rgba(255,255,255,0.09), 0 14px 36px -6px rgba(0,0,0,0.48), 0 2px 6px 0 rgba(0,0,0,0.28)",
			fg: "#FFFFFF",
			fgSecondary: "rgba(235, 235, 245, 0.78)",
			muted: "#8E8E93",
			mutedSoft: "rgba(235, 235, 245, 0.44)",
		};
	}
	return {
		surface: "#FFFFFF",
		headerBg: "linear-gradient(180deg, rgba(0, 122, 255, 0.06) 0%, rgba(0, 122, 255, 0.015) 100%)",
		headerBorder: "rgba(0, 0, 0, 0.055)",
		appleBlue: "#007AFF",
		appleBlueSoft: "rgba(0, 122, 255, 0.10)",
		appleBlueHover: "rgba(0, 122, 255, 0.17)",
		unreadDotGlow: "0 0 0 2px rgba(0, 122, 255, 0.16)",
		rowSelected: "rgba(0, 122, 255, 0.095)",
		rowHover: "rgba(0, 0, 0, 0.032)",
		separator: "rgba(60, 60, 67, 0.10)",
		paneBg: "#FAFAFC",
		chipBg: "#FFFFFF",
		chipHoverBg: "#F2F4F8",
		chipBorder: "rgba(60, 60, 67, 0.11)",
		cardShadow:
			"0 0 0 1px rgba(0,0,0,0.045), 0 10px 32px -6px rgba(0,0,0,0.08), 0 1px 3px 0 rgba(0,0,0,0.04)",
		fg: "#141416",
		fgSecondary: "#48484A",
		muted: "#8E8E93",
		mutedSoft: "rgba(60, 60, 67, 0.48)",
	};
}

function initialsOf(from: string): string {
	const trimmed = from.trim();
	if (!trimmed) return "?";
	if (/[\u4e00-\u9fff]/.test(trimmed)) return trimmed.slice(0, 1);
	const words = trimmed.split(/\s+/).filter(Boolean);
	if (words.length === 1) return words[0]!.slice(0, 1).toUpperCase();
	return (words[0]![0] + words[words.length - 1]![0]).toUpperCase();
}

function attachmentIconOf(name: string): IconsName {
	const ext = name.split(".").pop()?.toLowerCase() ?? "";
	if (ext === "pdf" || ext === "md" || ext === "txt" || ext === "doc" || ext === "docx") return "file-text";
	if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp" || ext === "svg") return "image";
	if (ext === "ts" || ext === "tsx" || ext === "js" || ext === "json") return "code";
	return "paperclip";
}

function roundRectPath(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	cx.beginPath();
	cx.moveTo(x + r, y);
	cx.lineTo(x + w - r, y);
	cx.quadraticCurveTo(x + w, y, x + w, y + r);
	cx.lineTo(x + w, y + h - r);
	cx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
	cx.lineTo(x + r, y + h);
	cx.quadraticCurveTo(x, y + h, x, y + h - r);
	cx.lineTo(x, y + r);
	cx.quadraticCurveTo(x, y, x + r, y);
	cx.closePath();
}

/** 绘制 Apple Mail 经典蓝底白信封 App 图标（天蓝到深钴蓝渐变 + 立体信封折痕）。 */
function drawAppleMailIcon(cx: CanvasRenderingContext2D, size: CanvasSize) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);

	const r = w * 0.27;
	roundRectPath(cx, 0, 0, w, h, r);
	const grad = cx.createLinearGradient(0, 0, 0, h);
	grad.addColorStop(0, "#42C0FF");
	grad.addColorStop(1, "#007AFF");
	cx.fillStyle = grad;
	cx.fill();

	// 顶部微弱高光边
	roundRectPath(cx, 0.5, 0.5, w - 1, h - 1, Math.max(2, r - 0.5));
	cx.strokeStyle = "rgba(255, 255, 255, 0.28)";
	cx.lineWidth = 1;
	cx.stroke();

	// 白色圆角信封主体
	const ex = w * 0.17;
	const ey = h * 0.26;
	const ew = w * 0.66;
	const eh = h * 0.48;
	const er = Math.max(1.5, w * 0.085);
	roundRectPath(cx, ex, ey, ew, eh, er);
	cx.fillStyle = "#FFFFFF";
	cx.fill();

	// 信封折痕 V 线与底角折线
	cx.strokeStyle = "#168AFF";
	cx.lineWidth = Math.max(1.15, w * 0.056);
	cx.lineCap = "round";
	cx.lineJoin = "round";

	cx.beginPath();
	cx.moveTo(ex + ew * 0.07, ey + eh * 0.14);
	cx.lineTo(ex + ew * 0.5, ey + eh * 0.57);
	cx.lineTo(ex + ew * 0.93, ey + eh * 0.14);
	cx.stroke();

	cx.strokeStyle = "rgba(22, 138, 255, 0.34)";
	cx.lineWidth = Math.max(0.9, w * 0.042);
	cx.beginPath();
	cx.moveTo(ex + ew * 0.08, ey + eh * 0.87);
	cx.lineTo(ex + ew * 0.36, ey + eh * 0.52);
	cx.moveTo(ex + ew * 0.92, ey + eh * 0.87);
	cx.lineTo(ex + ew * 0.64, ey + eh * 0.52);
	cx.stroke();
}

function AppleMailAppBadge(props: { size?: number }) {
	const s = props.size ?? 24;
	return (
		<View
			accessibilityElementsHidden
			style={{
				width: s,
				height: s,
				borderRadius: Math.round(s * 0.27),
				flexShrink: 0,
				boxShadow: "0 2px 6px rgba(0, 122, 255, 0.26)",
			}}
		>
			<Canvas style={{ width: s, height: s }} draw={drawAppleMailIcon} />
		</View>
	);
}

// ---------------------------------------------------------------------------
// 静态样式常量
// ---------------------------------------------------------------------------

const SPLIT_MIN = 520;
const MEDIUM_LIST_W = 248;

const CARD_SHELL: ViewStyle = {
	borderRadius: 24,
	overflow: "hidden",
};

const HEADER_BAR: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 8,
	paddingHorizontal: 15,
	paddingTop: 12,
	paddingBottom: 10,
};

const HEADER_TITLE: TextStyle = {
	fontSize: 15,
	lineHeight: 20,
	fontWeight: "700",
	letterSpacing: -0.25,
	numberOfLines: 1,
};

const UNREAD_PILL: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 4,
	paddingHorizontal: 8,
	paddingVertical: 3,
	borderRadius: 999,
	flexShrink: 0,
};

const UNREAD_PILL_TEXT: TextStyle = {
	fontSize: 11.5,
	lineHeight: 15,
	fontWeight: "600",
	fontVariant: ["tabular-nums"],
};

// ---------------------------------------------------------------------------
// 共享子部件：正文 / 附件 / 未读徽标 / 切封过渡
// ---------------------------------------------------------------------------

function MailBodyContent(props: { item: () => MailItem; palette: () => MailPalette; compact?: boolean }) {
	const fontSize = props.compact ? 12.5 : 13;
	const lineHeight = props.compact ? 19 : 20.5;
	const paragraphs = () => (props.item().body?.length ? props.item().body! : [props.item().preview]);
	const markdown = () => paragraphs().join("\n\n");

	return (
		<If
			when={props.item().markdown === true}
			else={
				<View style={{ gap: props.compact ? 7 : 9 }}>
					<Each of={paragraphs()} key="index">
						{(line) => (
							<Text style={{ fontSize, lineHeight, color: props.palette().fgSecondary }}>
								{line()}
							</Text>
						)}
					</Each>
				</View>
			}
		>
			<TextView
				markdown={markdown()}
				selectable
				links="open"
				style={{ maxWidth: "100%", minWidth: 0 }}
				styles={{
					root: {
						fontSize,
						lineHeight,
						color: props.palette().fgSecondary,
						maxWidth: "100%",
						minWidth: 0,
					},
					paragraph: { marginBottom: 7 },
				}}
			/>
		</If>
	);
}

function AttachmentChips(props: { files: () => MailAttachment[]; palette: () => MailPalette }) {
	return (
		<If when={props.files().length > 0}>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 4 }}>
				<Each of={props.files()} key={(file) => file.name}>
					{(file) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
								paddingHorizontal: 9,
								paddingVertical: 5.5,
								borderRadius: 10,
								backgroundColor: props.palette().chipBg,
								borderWidth: 1,
								borderColor: props.palette().chipBorder,
								maxWidth: "100%",
							}}
						>
							<Icons
								name={attachmentIconOf(file().name)}
								size={12}
								color={props.palette().appleBlue}
							/>
							<Text
								style={{
									fontSize: 11.5,
									lineHeight: 15,
									fontWeight: "500",
									color: props.palette().fg,
									numberOfLines: 1,
									flexShrink: 1,
								}}
							>
								{file().name}
							</Text>
							<If when={!!file().size}>
								<Text
									style={{
										fontSize: 10.5,
										lineHeight: 14,
										color: props.palette().muted,
										fontVariant: ["tabular-nums"],
										flexShrink: 0,
									}}
								>
									{file().size}
								</Text>
							</If>
						</View>
					)}
				</Each>
			</View>
		</If>
	);
}

function UnreadBadge(props: {
	count: () => number;
	palette: () => MailPalette;
	onMarkAllRead?: () => void;
	compact?: boolean;
}) {
	const label = () => (props.compact ? `${props.count()}` : `${props.count()} 未读`);
	return (
		<If when={props.count() > 0}>
			<If
				when={props.onMarkAllRead !== undefined}
				else={
					<View style={{ ...UNREAD_PILL, backgroundColor: props.palette().appleBlueSoft }}>
						<Text style={{ ...UNREAD_PILL_TEXT, color: props.palette().appleBlue }}>{label()}</Text>
					</View>
				}
			>
				<Button
					onPress={() => props.onMarkAllRead?.()}
					accessibilityLabel="全部标为已读"
					style={{
						...UNREAD_PILL,
						backgroundColor: props.palette().appleBlueSoft,
						transitionProperty: "background-color, transform",
						transitionDuration: 140,
					}}
					hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
					activeStyle={{ transform: [{ scale: 0.95 }] }}
				>
					<Text style={{ ...UNREAD_PILL_TEXT, color: props.palette().appleBlue }}>{label()}</Text>
				</Button>
			</If>
		</If>
	);
}

// ---------------------------------------------------------------------------
// Apple Mail 风格列表行：清晰未读/已读对比 + 时间轴右对齐 + 内缩发丝线
// ---------------------------------------------------------------------------

function AppleMailRow(props: {
	item: () => MailItem;
	selected: () => boolean;
	onPress: () => void;
	palette: () => MailPalette;
	still: () => boolean;
	pillMode: boolean;
	showSeparator: boolean;
}) {
	const item = props.item;
	const unread = () => !!item().unread;
	const hasAttach = () => (item().attachments?.length ?? 0) > 0;

	return (
		<View>
			<Button
				onPress={props.onPress}
				selected={props.pillMode && props.selected()}
				accessibilityLabel={`${item().from}，${item().subject}，${item().time}${unread() ? "，未读" : ""}`}
				style={{
					flexDirection: "row",
					alignItems: "flex-start",
					gap: props.pillMode ? 7 : 8,
					paddingLeft: props.pillMode ? 8 : 11,
					paddingRight: props.pillMode ? 10 : 14,
					paddingVertical: props.pillMode ? 8 : 9,
					borderRadius: props.pillMode ? 11 : 0,
					backgroundColor:
						props.pillMode && props.selected() ? props.palette().rowSelected : "transparent",
					transitionProperty: "background-color, transform",
					transitionDuration: 140,
					transitionTimingFunction: "ease-out",
				}}
				hoverStyle={{
					backgroundColor:
						props.pillMode && props.selected()
							? props.palette().rowSelected
							: props.palette().rowHover,
				}}
				activeStyle={props.still() ? {} : { transform: [{ scale: 0.992 }] }}
			>
				{/* 未读蓝点（已读留空以保持文字左缘严格对齐） */}
				<View
					style={{
						width: 8,
						paddingTop: 5,
						alignItems: "center",
						flexShrink: 0,
					}}
				>
					<If when={unread()}>
						<View
							style={{
								width: 7,
								height: 7,
								borderRadius: 3.5,
								backgroundColor: props.palette().appleBlue,
								boxShadow: props.palette().unreadDotGlow,
							}}
						/>
					</If>
				</View>

				<View style={{ flex: 1, minWidth: 0, gap: props.pillMode ? 1.5 : 2 }}>
					{/* 第一行：发件人 + 右上时间轴 + 附件/箭头微标 */}
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: props.pillMode ? 13 : 13.5,
								lineHeight: 17,
								fontWeight: unread() ? "700" : "500",
								color: unread() ? props.palette().fg : props.palette().fgSecondary,
								letterSpacing: -0.15,
								numberOfLines: 1,
							}}
						>
							{item().from}
						</Text>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
							<If when={hasAttach()}>
								<Icons name="paperclip" size={10.5} color={props.palette().muted} />
							</If>
							<Text
								style={{
									fontSize: 11,
									lineHeight: 15,
									fontWeight: unread() ? "600" : "400",
									color: unread() ? props.palette().appleBlue : props.palette().muted,
									fontVariant: ["tabular-nums"],
								}}
							>
								{item().time}
							</Text>
							<If when={!props.pillMode}>
								<Icons name="chevron-right" size={11} color={props.palette().mutedSoft} />
							</If>
						</View>
					</View>

					{/* 第二行：主题 */}
					<Text
						style={{
							fontSize: props.pillMode ? 12 : 12.5,
							lineHeight: 16.5,
							fontWeight: unread() ? "600" : "400",
							color: unread() ? props.palette().fg : props.palette().fgSecondary,
							numberOfLines: 1,
						}}
					>
						{item().subject}
					</Text>

					{/* 第三行：一行摘要 */}
					<Text
						style={{
							fontSize: props.pillMode ? 11.5 : 12,
							lineHeight: 15.5,
							color: props.palette().muted,
							numberOfLines: 1,
						}}
					>
						{item().preview}
					</Text>
				</View>
			</Button>

			{/* Apple 经典内缩发丝分隔线（与文字左缘齐平） */}
			<If when={props.showSeparator}>
				<View
					style={{
						height: 1,
						marginLeft: props.pillMode ? 23 : 27,
						marginRight: props.pillMode ? 10 : 14,
						backgroundColor: props.palette().separator,
					}}
				/>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Small 模式内的快捷阅读视图（支持上一封 / 下一封快速切换与标为已读）
// ---------------------------------------------------------------------------

function SmallQuickReader(props: {
	item: () => MailItem;
	index: () => number;
	total: () => number;
	tint: () => string;
	palette: () => MailPalette;
	still: () => boolean;
	onBack: () => void;
	onStep: (delta: -1 | 1) => void;
	onMarkRead?: () => void;
}) {
	const enter = enterMotion(6, 200);
	const swapOpacity = createAnimatedValue(1);
	const swapY = createAnimatedValue(0);
	let lastKey = `${props.index()}:${props.item().id ?? props.item().subject}`;
	effect(() => {
		const nextKey = `${props.index()}:${props.item().id ?? props.item().subject}`;
		if (nextKey === lastKey) return;
		lastKey = nextKey;
		if (props.still()) return;
		swapOpacity.set(0.35);
		swapY.set(5);
		void swapOpacity.timing(1, { duration: 180, easing: TEase.smoothOut });
		void swapY.timing(0, { duration: 180, easing: TEase.smoothOut });
	});

	const item = props.item;
	const hasPrev = () => props.index() > 0;
	const hasNext = () => props.index() < props.total() - 1;

	return (
		<View style={[{ flex: 1, minHeight: 0 }, enter.style]}>
			{/* 顶栏：Apple 蓝「返回」+ 标为已读 + 上下封翻页 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: 10,
					paddingTop: 10,
					paddingBottom: 9,
					backgroundImage: props.palette().headerBg,
					borderBottomWidth: 1,
					borderBottomColor: props.palette().headerBorder,
				}}
			>
				<Button
					onPress={props.onBack}
					accessibilityLabel="返回收件箱"
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 2,
						paddingHorizontal: 6,
						paddingVertical: 3,
						borderRadius: 8,
					}}
					hoverStyle={{ backgroundColor: props.palette().appleBlueSoft }}
				>
					<Icons name="chevron-left" size={14} color={props.palette().appleBlue} />
					<Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "600", color: props.palette().appleBlue }}>
						收件箱
					</Text>
				</Button>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
					<If when={item().unread === true && props.onMarkRead !== undefined}>
						<Button
							onPress={() => props.onMarkRead?.()}
							accessibilityLabel="标为已读"
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 3,
								paddingHorizontal: 8,
								paddingVertical: 3.5,
								borderRadius: 999,
								backgroundColor: props.palette().appleBlueSoft,
							}}
							hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
						>
							<Icons name="check" size={11} color={props.palette().appleBlue} />
							<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: props.palette().appleBlue }}>
								已读
							</Text>
						</Button>
					</If>

					<Button
						onPress={() => hasPrev() && props.onStep(-1)}
						disabled={!hasPrev()}
						accessibilityLabel="上一封"
						style={{
							width: 24,
							height: 24,
							borderRadius: 8,
							alignItems: "center",
							justifyContent: "center",
							opacity: hasPrev() ? 1 : 0.3,
						}}
						hoverStyle={hasPrev() ? { backgroundColor: props.palette().rowHover } : {}}
					>
						<Icons name="chevron-up" size={13} color={props.palette().fgSecondary} />
					</Button>
					<Button
						onPress={() => hasNext() && props.onStep(1)}
						disabled={!hasNext()}
						accessibilityLabel="下一封"
						style={{
							width: 24,
							height: 24,
							borderRadius: 8,
							alignItems: "center",
							justifyContent: "center",
							opacity: hasNext() ? 1 : 0.3,
						}}
						hoverStyle={hasNext() ? { backgroundColor: props.palette().rowHover } : {}}
					>
						<Icons name="chevron-down" size={13} color={props.palette().fgSecondary} />
					</Button>
				</View>
			</View>

			<Scroll
				scrollbar={false}
				style={{ flex: 1 }}
				contentStyle={{ paddingHorizontal: 15, paddingTop: 12, paddingBottom: 16, gap: 10 }}
			>
				<View style={{ gap: 10, opacity: swapOpacity, transform: [{ translateY: swapY }] }}>
					{/* 发件人行 */}
					<View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
						<View
							style={{
								width: 30,
								height: 30,
								borderRadius: 15,
								backgroundColor: props.tint(),
								alignItems: "center",
								justifyContent: "center",
								flexShrink: 0,
							}}
						>
							<Text style={{ fontSize: 12, lineHeight: 15, fontWeight: "700", color: "#FFFFFF" }}>
								{item().initials ?? initialsOf(item().from)}
							</Text>
						</View>
						<View style={{ flex: 1, minWidth: 0 }}>
							<Text
								style={{
									fontSize: 13,
									lineHeight: 17,
									fontWeight: "700",
									color: props.palette().fg,
									numberOfLines: 1,
								}}
							>
								{item().from}
							</Text>
							<If when={!!item().address}>
								<Text
									style={{
										fontSize: 10.5,
										lineHeight: 14,
										color: props.palette().muted,
										numberOfLines: 1,
									}}
								>
									{item().address}
								</Text>
							</If>
						</View>
						<Text
							style={{
								fontSize: 11,
								lineHeight: 15,
								color: props.palette().muted,
								fontVariant: ["tabular-nums"],
							}}
						>
							{item().time}
						</Text>
					</View>

					{/* 主题 */}
					<Text
						style={{
							fontSize: 14.5,
							lineHeight: 20,
							fontWeight: "700",
							letterSpacing: -0.2,
							color: props.palette().fg,
						}}
					>
						{item().subject}
					</Text>

					<View style={{ height: 1, backgroundColor: props.palette().separator }} />

					<MailBodyContent item={item} palette={props.palette} compact />
					<AttachmentChips files={() => item().attachments ?? []} palette={props.palette} />
				</View>
			</Scroll>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Medium 右栏：Apple Mail 阅读区（带切封平滑过渡）
// ---------------------------------------------------------------------------

function MediumReaderPane(props: {
	item: () => MailItem | null;
	selectedKey: () => string;
	tint: () => string;
	palette: () => MailPalette;
	still: () => boolean;
	onMarkRead?: () => void;
}) {
	const item = props.item;
	const fade = createAnimatedValue(1);
	const shiftY = createAnimatedValue(0);
	let prevKey = props.selectedKey();
	effect(() => {
		const nextKey = props.selectedKey();
		if (nextKey === prevKey) return;
		prevKey = nextKey;
		if (props.still()) return;
		fade.set(0.35);
		shiftY.set(5);
		void fade.timing(1, { duration: 190, easing: TEase.smoothOut });
		void shiftY.timing(0, { duration: 190, easing: TEase.smoothOut });
	});

	return (
		<If
			when={!!item()}
			else={
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }}>
					<AppleMailAppBadge size={32} />
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: props.palette().fg }}>
						选择一封邮件
					</Text>
				</View>
			}
		>
			<View style={{ flex: 1, minWidth: 0, backgroundColor: props.palette().paneBg }}>
				<View style={{ flex: 1, opacity: fade, transform: [{ translateY: shiftY }] }}>
					{/* 发件人 + 时间 + 标为已读 */}
					<View style={{ paddingHorizontal: 20, paddingTop: 15, paddingBottom: 12, gap: 10 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
							<View
								style={{
									width: 34,
									height: 34,
									borderRadius: 17,
									backgroundColor: props.tint(),
									alignItems: "center",
									justifyContent: "center",
									flexShrink: 0,
									boxShadow: "0 2px 6px rgba(0, 0, 0, 0.10)",
								}}
							>
								<Text style={{ fontSize: 13, lineHeight: 16, fontWeight: "700", color: "#FFFFFF" }}>
									{item()!.initials ?? initialsOf(item()!.from)}
								</Text>
							</View>

							<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
								<Text
									style={{
										fontSize: 13.5,
										lineHeight: 18,
										fontWeight: "700",
										color: props.palette().fg,
										numberOfLines: 1,
									}}
								>
									{item()!.from}
								</Text>
								<If when={!!item()!.address}>
									<Text
										style={{
											fontSize: 11,
											lineHeight: 14.5,
											color: props.palette().muted,
											numberOfLines: 1,
										}}
									>
										{item()!.address}
									</Text>
								</If>
							</View>

							<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
								<Text
									style={{
										fontSize: 11.5,
										lineHeight: 15,
										color: props.palette().muted,
										fontVariant: ["tabular-nums"],
									}}
								>
									{item()!.time}
								</Text>
								<If when={item()!.unread === true && props.onMarkRead !== undefined}>
									<Button
										onPress={() => props.onMarkRead?.()}
										accessibilityLabel="标为已读"
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 4,
											paddingHorizontal: 8.5,
											paddingVertical: 3.5,
											borderRadius: 999,
											backgroundColor: props.palette().appleBlueSoft,
											transitionProperty: "background-color, transform",
											transitionDuration: 140,
										}}
										hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
										activeStyle={{ transform: [{ scale: 0.95 }] }}
									>
										<Icons name="check" size={11} color={props.palette().appleBlue} />
										<Text
											style={{
												fontSize: 11,
												lineHeight: 14,
												fontWeight: "600",
												color: props.palette().appleBlue,
											}}
										>
											标为已读
										</Text>
									</Button>
								</If>
							</View>
						</View>

						{/* 邮件主题 */}
						<Text
							style={{
								fontSize: 15.5,
								lineHeight: 21,
								fontWeight: "700",
								letterSpacing: -0.25,
								color: props.palette().fg,
								numberOfLines: 2,
							}}
						>
							{item()!.subject}
						</Text>
					</View>

					<View style={{ height: 1, marginHorizontal: 20, backgroundColor: props.palette().separator }} />

					{/* 正文与附件 */}
					<Scroll
						scrollbar={false}
						style={{ flex: 1 }}
						contentStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18, gap: 10 }}
					>
						<MailBodyContent item={() => item()!} palette={props.palette} />
						<AttachmentChips files={() => item()!.attachments ?? []} palette={props.palette} />
					</Scroll>
				</View>
			</View>
		</If>
	);
}

// ---------------------------------------------------------------------------
// 主组件
// ---------------------------------------------------------------------------

export function MailCard(props: MailCardProps) {
	const items = () => props.items();
	const title = props.title ?? "收件箱";
	const still = () => reduceMotion();
	const medium = isMediumWidget(props.size);
	const isDark = () => colorScheme() === "dark";
	const palette = () => getMailPalette(isDark());

	const validInitial =
		props.initialOpen !== undefined && props.initialOpen >= 0 && props.initialOpen < items().length
			? props.initialOpen
			: 0;

	// Medium 默认选中第一封（或 initialOpen）；Small 默认停在收件箱列表总览（-1）
	const selectedIndex = signal(validInitial);
	const smallOpenIndex = signal(-1);

	// 列表长度动态缩小时自动夹紧下标，避免越界
	effect(() => {
		const len = items().length;
		if (len === 0) {
			if (smallOpenIndex() !== -1) smallOpenIndex.set(-1);
			return;
		}
		if (selectedIndex() >= len) selectedIndex.set(len - 1);
		if (smallOpenIndex() >= len) smallOpenIndex.set(len - 1);
	});

	const measured = signal(typeof props.width === "number" ? props.width : medium ? 600 : 300);
	const split = () => medium || measured() >= SPLIT_MIN;

	const unreadCount = () => items().reduce((n, mail) => n + (mail.unread ? 1 : 0), 0);
	const safeSelected = () => Math.min(Math.max(0, selectedIndex()), Math.max(0, items().length - 1));
	const tintOf = (idx: number) => items()[idx]?.color ?? AVATAR_TINTS[idx % AVATAR_TINTS.length]!;

	const selectMedium = (idx: number) => {
		if (selectedIndex() === idx) return;
		selectedIndex.set(idx);
		props.onOpenChange?.(idx);
	};

	const openSmall = (idx: number) => {
		smallOpenIndex.set(idx);
		selectedIndex.set(idx);
		props.onOpenChange?.(idx);
	};

	const stepSmall = (delta: -1 | 1) => {
		const next = smallOpenIndex() + delta;
		if (next < 0 || next >= items().length) return;
		smallOpenIndex.set(next);
		selectedIndex.set(next);
		props.onOpenChange?.(next);
	};

	const closeSmall = () => {
		smallOpenIndex.set(-1);
		props.onOpenChange?.(-1);
	};

	const cardStyle = (): ViewStyle => {
		const style: ViewStyle = {
			...CARD_SHELL,
			...widgetFrameStyle(props.size, typeof props.width === "number" ? props.width : undefined),
			backgroundColor: palette().surface,
			boxShadow: palette().cardShadow,
		};
		if (props.height !== undefined) style.height = props.height;
		return style;
	};

	return (
		<View
			testID={props.testID ?? "mail-card"}
			role="group"
			accessibilityLabel={items().length > 0 ? `${title}，${items().length} 封邮件` : title}
			onLayout={({ bounds }) => {
				const w = bounds.size.width;
				if (w !== measured()) measured.set(w);
			}}
			style={cardStyle()}
		>
			<If
				when={items().length > 0}
				else={
					<View style={{ flex: 1, minHeight: 0 }}>
						<View
							style={{
								...HEADER_BAR,
								backgroundImage: palette().headerBg,
								borderBottomWidth: 1,
								borderBottomColor: palette().headerBorder,
							}}
						>
							<AppleMailAppBadge size={24} />
							<Text style={{ ...HEADER_TITLE, flex: 1, color: palette().fg }}>{title}</Text>
						</View>
						<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }}>
							<Icons name="inbox" size={24} color={palette().muted} />
							<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: palette().muted }}>
								收件箱已清空
							</Text>
						</View>
					</View>
				}
			>
				{/* Medium（600 × 300）：双栏收件箱 + 阅读区 */}
				<If when={split()}>
					<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
						{/* 左栏：Apple Mail 收件箱列表（带分组眉标） */}
						<View style={{ width: MEDIUM_LIST_W, flexShrink: 0, minHeight: 0 }}>
							<View
								style={{
									...HEADER_BAR,
									paddingHorizontal: 14,
									backgroundImage: palette().headerBg,
									borderBottomWidth: 1,
									borderBottomColor: palette().headerBorder,
								}}
							>
								<AppleMailAppBadge size={22} />
								<Text style={{ ...HEADER_TITLE, fontSize: 14.5, flex: 1, color: palette().fg }}>
									{title}
								</Text>
								<UnreadBadge
									count={unreadCount}
									palette={palette}
									onMarkAllRead={props.onMarkAllRead}
									compact
								/>
							</View>

							<Scroll
								scrollbar={false}
								style={{ flex: 1 }}
								contentStyle={{ paddingHorizontal: 7, paddingTop: 6, paddingBottom: 10, gap: 2 }}
							>
								<Each of={items()} key={(mail, i) => mail.id ?? `${mail.from}-${i}`}>
									{(mail, idx) => {
										const i = idx();
										const isSel = () => safeSelected() === i;
										const nextSel = () => safeSelected() === i + 1;
										const showGroup = () => {
											const g = mail().group;
											if (!g) return false;
											if (i === 0) return true;
											return items()[i - 1]?.group !== g;
										};
										const nextGroupChange = () => {
											const cur = mail().group;
											const next = items()[i + 1]?.group;
											return !!next && next !== cur;
										};
										return (
											<View>
												<If when={showGroup()}>
													<Text
														style={{
															paddingLeft: 23,
															paddingTop: i === 0 ? 2 : 8,
															paddingBottom: 3,
															fontSize: 10.5,
															lineHeight: 14,
															fontWeight: "600",
															color: palette().mutedSoft,
														}}
													>
														{mail().group}
													</Text>
												</If>
												<AppleMailRow
													item={mail}
													selected={isSel}
													onPress={() => selectMedium(i)}
													palette={palette}
													still={still}
													pillMode
													showSeparator={
														i < items().length - 1 &&
														!isSel() &&
														!nextSel() &&
														!nextGroupChange()
													}
												/>
											</View>
										);
									}}
								</Each>
							</Scroll>
						</View>

						{/* 中缝分隔线 */}
						<View style={{ width: 1, backgroundColor: palette().separator }} />

						{/* 右栏：完整邮件阅读区 */}
						<MediumReaderPane
							item={() => items()[safeSelected()] ?? null}
							selectedKey={() => `${safeSelected()}:${items()[safeSelected()]?.id ?? ""}`}
							tint={() => tintOf(safeSelected())}
							palette={palette}
							still={still}
							onMarkRead={props.onMarkRead ? () => props.onMarkRead!(safeSelected()) : undefined}
						/>
					</View>
				</If>

				{/* Small（300 × 300）：收件箱小组件 + 点入快捷阅读 */}
				<If when={!split()}>
					<If
						when={smallOpenIndex() >= 0 && !!items()[smallOpenIndex()]}
						else={
							<View style={{ flex: 1, minHeight: 0 }}>
								<View
									style={{
										...HEADER_BAR,
										backgroundImage: palette().headerBg,
										borderBottomWidth: 1,
										borderBottomColor: palette().headerBorder,
									}}
								>
									<AppleMailAppBadge size={24} />
									<Text style={{ ...HEADER_TITLE, flex: 1, color: palette().fg }}>{title}</Text>
									<UnreadBadge
										count={unreadCount}
										palette={palette}
										onMarkAllRead={props.onMarkAllRead}
									/>
								</View>

								<Scroll scrollbar={false} style={{ flex: 1 }}>
									<Each of={items()} key={(mail, i) => mail.id ?? `${mail.from}-${i}`}>
										{(mail, idx) => {
											const i = idx();
											return (
												<AppleMailRow
													item={mail}
													selected={() => false}
													onPress={() => openSmall(i)}
													palette={palette}
													still={still}
													pillMode={false}
													showSeparator={i < items().length - 1}
												/>
											);
										}}
									</Each>
								</Scroll>
							</View>
						}
					>
						<SmallQuickReader
							item={() => items()[smallOpenIndex()]!}
							index={() => smallOpenIndex()}
							total={() => items().length}
							tint={() => tintOf(smallOpenIndex())}
							palette={palette}
							still={still}
							onBack={closeSmall}
							onStep={stepSmall}
							onMarkRead={props.onMarkRead ? () => props.onMarkRead!(smallOpenIndex()) : undefined}
						/>
					</If>
				</If>
			</If>
		</View>
	);
}

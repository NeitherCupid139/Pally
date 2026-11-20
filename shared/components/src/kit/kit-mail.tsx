// MailCard —— 邮件卡（Apple Mail Widget 风格）：
//
// 按 Apple Widget 两档标准尺寸做真正布局适配（`kit-widget.tsx`）：
// - `small`（300 × 300）：Apple Mail 经典收件箱小组件。顶部是 Apple Mail 标志性蓝底信封
//   图标 + 邮箱标题 + 未读计数；正文是干净的无头像极简三行列表（左侧蓝点未读标、加粗发件人、
//   右上等宽时间轴、主题、一行摘要 + 内缩细分隔线）。点任一封切入卡片内快捷阅读页，点「返回」回列表。
// - `medium`（600 × 300）：2:1 双栏布局。左栏（248px）为 Apple Mail 紧凑收件箱列表与选中胶囊，
//   右栏（351px）为完整邮件阅读区（圆形发件人徽标、发件地址、大标题、正文 / Markdown、附件卡与标为已读）。
//
// 颜色随深浅色主题响应式切换（`colorScheme()` + `T`），减少动态时关闭过渡动画。

import {
	Canvas,
	Scroll,
	Text,
	View,
	colorScheme,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type DimensionValue,
	type TextStyle,
	type ViewStyle,
} from "nsh";
import { Button, TextView } from "nsh/base";
import { Icons } from "../Icons";
import { enterMotion } from "./motion";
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
	/** 列表分组标签（保留字段兼容；Widget 视图保持 Apple 风格紧凑时间序）。 */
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
	rowSelected: string;
	rowHover: string;
	separator: string;
	paneBg: string;
	chipBg: string;
	chipBorder: string;
	cardShadow: string;
	fg: string;
	fgSecondary: string;
	muted: string;
}

function getMailPalette(dark: boolean): MailPalette {
	if (dark) {
		return {
			surface: "#1C1C1E",
			headerBg: "linear-gradient(180deg, rgba(10, 132, 255, 0.17) 0%, rgba(10, 132, 255, 0.07) 100%)",
			headerBorder: "rgba(255, 255, 255, 0.08)",
			appleBlue: "#0A84FF",
			appleBlueSoft: "rgba(10, 132, 255, 0.20)",
			appleBlueHover: "rgba(10, 132, 255, 0.28)",
			rowSelected: "rgba(10, 132, 255, 0.22)",
			rowHover: "rgba(255, 255, 255, 0.06)",
			separator: "rgba(255, 255, 255, 0.09)",
			paneBg: "#242426",
			chipBg: "rgba(255, 255, 255, 0.07)",
			chipBorder: "rgba(255, 255, 255, 0.10)",
			cardShadow:
				"0 0 0 1px rgba(255,255,255,0.09), 0 14px 36px -6px rgba(0,0,0,0.48), 0 2px 6px 0 rgba(0,0,0,0.28)",
			fg: "#FFFFFF",
			fgSecondary: "#EBEBF5",
			muted: "#8E8E93",
		};
	}
	return {
		surface: "#FFFFFF",
		headerBg: "linear-gradient(180deg, #F2F8FF 0%, #F8FBFF 100%)",
		headerBorder: "rgba(0, 122, 255, 0.10)",
		appleBlue: "#007AFF",
		appleBlueSoft: "rgba(0, 122, 255, 0.11)",
		appleBlueHover: "rgba(0, 122, 255, 0.18)",
		rowSelected: "rgba(0, 122, 255, 0.10)",
		rowHover: "rgba(0, 0, 0, 0.035)",
		separator: "rgba(60, 60, 67, 0.12)",
		paneBg: "#F9FAFC",
		chipBg: "#F2F2F7",
		chipBorder: "rgba(60, 60, 67, 0.08)",
		cardShadow:
			"0 0 0 1px rgba(0,0,0,0.05), 0 12px 34px -6px rgba(0,0,0,0.09), 0 2px 6px 0 rgba(0,0,0,0.04)",
		fg: "#1C1C1E",
		fgSecondary: "#3A3A3C",
		muted: "#8E8E93",
	};
}

function initialsOf(from: string): string {
	const trimmed = from.trim();
	if (!trimmed) return "?";
	if (/[\u4e00-\u9fff]/.test(trimmed)) return trimmed.slice(0, 1);
	const words = trimmed.split(/\s+/).filter(Boolean);
	if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
	return (words[0][0] + words[words.length - 1][0]).toUpperCase();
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

	// 1. Squircle 背景渐变（Apple Mail 标志蓝）
	const r = w * 0.26;
	roundRectPath(cx, 0, 0, w, h, r);
	const grad = cx.createLinearGradient(0, 0, 0, h);
	grad.addColorStop(0, "#38B6FF");
	grad.addColorStop(1, "#007AFF");
	cx.fillStyle = grad;
	cx.fill();

	// 顶部微弱高光
	roundRectPath(cx, 0.5, 0.5, w - 1, h - 1, Math.max(2, r - 0.5));
	cx.strokeStyle = "rgba(255, 255, 255, 0.24)";
	cx.lineWidth = 1;
	cx.stroke();

	// 2. 白色圆角信封主体
	const ex = w * 0.18;
	const ey = h * 0.27;
	const ew = w * 0.64;
	const eh = h * 0.46;
	const er = Math.max(1.5, w * 0.08);
	roundRectPath(cx, ex, ey, ew, eh, er);
	cx.fillStyle = "#FFFFFF";
	cx.fill();

	// 3. 信封折痕 V 线与底角折线
	cx.strokeStyle = "#198CFF";
	cx.lineWidth = Math.max(1.1, w * 0.055);
	cx.lineCap = "round";
	cx.lineJoin = "round";

	cx.beginPath();
	cx.moveTo(ex + ew * 0.06, ey + eh * 0.14);
	cx.lineTo(ex + ew * 0.5, ey + eh * 0.56);
	cx.lineTo(ex + ew * 0.94, ey + eh * 0.14);
	cx.stroke();

	cx.strokeStyle = "rgba(25, 140, 255, 0.35)";
	cx.lineWidth = Math.max(0.9, w * 0.042);
	cx.beginPath();
	cx.moveTo(ex + ew * 0.08, ey + eh * 0.88);
	cx.lineTo(ex + ew * 0.36, ey + eh * 0.52);
	cx.moveTo(ex + ew * 0.92, ey + eh * 0.88);
	cx.lineTo(ex + ew * 0.64, ey + eh * 0.52);
	cx.stroke();
}

function AppleMailAppBadge(props: { size?: number }) {
	const s = props.size ?? 26;
	return (
		<View
			accessibilityElementsHidden
			style={{
				width: s,
				height: s,
				borderRadius: Math.round(s * 0.26),
				flexShrink: 0,
				boxShadow: "0 2px 6px rgba(0, 122, 255, 0.28)",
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
	borderRadius: 26,
	overflow: "hidden",
};

const SMALL_HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 9,
	paddingHorizontal: 16,
	paddingTop: 13,
	paddingBottom: 11,
};

const MEDIUM_LIST_HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 8,
	paddingHorizontal: 14,
	paddingTop: 13,
	paddingBottom: 10,
};

const HEADER_TITLE: TextStyle = {
	fontSize: 15.5,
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
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
};

// ---------------------------------------------------------------------------
// 共享子部件：正文 / 附件 / 未读徽标
// ---------------------------------------------------------------------------

function MailBodyContent(props: { item: () => MailItem; palette: () => MailPalette; compact?: boolean }) {
	const fontSize = props.compact ? 12.5 : 13;
	const lineHeight = props.compact ? 18.5 : 20;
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
								paddingVertical: 5,
								borderRadius: 10,
								backgroundColor: props.palette().chipBg,
								borderWidth: 1,
								borderColor: props.palette().chipBorder,
								maxWidth: "100%",
							}}
						>
							<Icons name="paperclip" size={11} color={props.palette().appleBlue} />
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
					style={{ ...UNREAD_PILL, backgroundColor: props.palette().appleBlueSoft }}
					hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
					activeStyle={{ transform: [{ scale: 0.96 }] }}
				>
					<Text style={{ ...UNREAD_PILL_TEXT, color: props.palette().appleBlue }}>{label()}</Text>
				</Button>
			</If>
		</If>
	);
}

// ---------------------------------------------------------------------------
// Apple Mail 风格列表行：极简蓝点未读标 + 发件人/时间基线对齐 + 主题 + 摘要
// ---------------------------------------------------------------------------

function AppleMailRow(props: {
	item: () => MailItem;
	selected: () => boolean;
	onPress: () => void;
	palette: () => MailPalette;
	still: boolean;
	/** Medium 左栏为胶囊选中行；Small 为纯白底内缩细线行。 */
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
					paddingRight: props.pillMode ? 10 : 15,
					paddingVertical: props.pillMode ? 8 : 10,
					borderRadius: props.pillMode ? 12 : 0,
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
				activeStyle={props.still ? {} : { transform: [{ scale: 0.992 }] }}
			>
				{/* Apple Mail 标志性蓝色未读圆点（已读留空以保持文字左缘严格对齐） */}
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
								width: 7.5,
								height: 7.5,
								borderRadius: 4,
								backgroundColor: props.palette().appleBlue,
							}}
						/>
					</If>
				</View>

				<View style={{ flex: 1, minWidth: 0, gap: props.pillMode ? 1.5 : 2 }}>
					{/* 第一行：发件人 + 右上角时间轴 + 附件/箭头微标 */}
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: props.pillMode ? 13 : 13.5,
								lineHeight: 17,
								fontWeight: unread() ? "700" : "600",
								color: props.palette().fg,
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
									fontWeight: "500",
									color: props.palette().muted,
									fontVariant: ["tabular-nums"],
								}}
							>
								{item().time}
							</Text>
							<If when={!props.pillMode}>
								<Icons name="chevron-right" size={11} color={props.palette().muted} />
							</If>
						</View>
					</View>

					{/* 第二行：主题 */}
					<Text
						style={{
							fontSize: props.pillMode ? 12 : 12.5,
							lineHeight: 16.5,
							fontWeight: unread() ? "600" : "500",
							color: props.palette().fg,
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

			{/* Apple iOS 经典内缩发丝分隔线（与文字左缘齐平） */}
			<If when={props.showSeparator}>
				<View
					style={{
						height: 1,
						marginLeft: props.pillMode ? 23 : 27,
						marginRight: props.pillMode ? 10 : 15,
						backgroundColor: props.palette().separator,
					}}
				/>
			</If>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Small 模式内的快捷阅读视图（点选邮件后切入，点返回回收件箱）
// ---------------------------------------------------------------------------

function SmallQuickReader(props: {
	item: () => MailItem;
	tint: () => string;
	palette: () => MailPalette;
	onBack: () => void;
	onMarkRead?: () => void;
}) {
	const enter = enterMotion(6, 200);
	const item = props.item;

	return (
		<View style={[{ flex: 1, minHeight: 0 }, enter.style]}>
			{/* 顶栏：Apple 蓝「返回」+ 未读「标为已读」 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: 12,
					paddingTop: 11,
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

				<If when={item().unread === true && props.onMarkRead !== undefined}>
					<Button
						onPress={() => props.onMarkRead?.()}
						accessibilityLabel="标为已读"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 4,
							paddingHorizontal: 8,
							paddingVertical: 3,
							borderRadius: 999,
							backgroundColor: props.palette().appleBlueSoft,
						}}
						hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
					>
						<Icons name="check" size={11} color={props.palette().appleBlue} />
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: props.palette().appleBlue }}>
							标为已读
						</Text>
					</Button>
				</If>
			</View>

			<Scroll
				scrollbar={false}
				style={{ flex: 1 }}
				contentStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 10 }}
			>
				{/* 发件人行 */}
				<View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
					<View
						style={{
							width: 28,
							height: 28,
							borderRadius: 14,
							backgroundColor: props.tint(),
							alignItems: "center",
							justifyContent: "center",
							flexShrink: 0,
						}}
					>
						<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "700", color: "#FFFFFF" }}>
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
			</Scroll>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Medium 右栏：Apple Mail 阅读区
// ---------------------------------------------------------------------------

function MediumReaderPane(props: {
	item: () => MailItem | null;
	tint: () => string;
	palette: () => MailPalette;
	onMarkRead?: () => void;
}) {
	const item = props.item;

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
				{/* 发件人 + 时间 + 标为已读 */}
				<View style={{ paddingHorizontal: 20, paddingTop: 15, paddingBottom: 11, gap: 9 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
						<View
							style={{
								width: 32,
								height: 32,
								borderRadius: 16,
								backgroundColor: props.tint(),
								alignItems: "center",
								justifyContent: "center",
								flexShrink: 0,
							}}
						>
							<Text style={{ fontSize: 12.5, lineHeight: 16, fontWeight: "700", color: "#FFFFFF" }}>
								{item()!.initials ?? initialsOf(item()!.from)}
							</Text>
						</View>

						<View style={{ flex: 1, minWidth: 0 }}>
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
										paddingHorizontal: 8,
										paddingVertical: 3.5,
										borderRadius: 999,
										backgroundColor: props.palette().appleBlueSoft,
									}}
									hoverStyle={{ backgroundColor: props.palette().appleBlueHover }}
									activeStyle={{ transform: [{ scale: 0.96 }] }}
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
										已读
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
					contentStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, gap: 10 }}
				>
					<MailBodyContent item={() => item()!} palette={props.palette} />
					<AttachmentChips files={() => item()!.attachments ?? []} palette={props.palette} />
				</Scroll>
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
	const still = reduceMotion();
	const medium = isMediumWidget(props.size);
	const isDark = () => colorScheme() === "dark";
	const palette = () => getMailPalette(isDark());

	const validInitial =
		props.initialOpen !== undefined && props.initialOpen >= 0 && props.initialOpen < items().length
			? props.initialOpen
			: 0;

	// Medium 默认选中第一封（或 initialOpen）；Small 默认停在 Apple Mail 收件箱列表总览（-1）
	const selectedIndex = signal(validInitial);
	const smallOpenIndex = signal(-1);

	const measured = signal(typeof props.width === "number" ? props.width : medium ? 600 : 300);
	const split = () => medium || measured() >= SPLIT_MIN;

	const unreadCount = () => items().reduce((n, mail) => n + (mail.unread ? 1 : 0), 0);
	const tintOf = (idx: number) => items()[idx]?.color ?? AVATAR_TINTS[idx % AVATAR_TINTS.length];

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

	// 空收件箱
	if (items().length === 0) {
		return (
			<View
				testID={props.testID ?? "mail-card"}
				role="group"
				accessibilityLabel={title}
				style={cardStyle()}
			>
				<View
					style={{
						...SMALL_HEADER,
						backgroundImage: palette().headerBg,
						borderBottomWidth: 1,
						borderBottomColor: palette().headerBorder,
					}}
				>
					<AppleMailAppBadge size={26} />
					<Text style={{ ...HEADER_TITLE, flex: 1, color: palette().fg }}>{title}</Text>
				</View>
				<View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }}>
					<Icons name="inbox" size={24} color={palette().muted} />
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: palette().muted }}>
						收件箱已清空
					</Text>
				</View>
			</View>
		);
	}

	return (
		<View
			testID={props.testID ?? "mail-card"}
			role="group"
			accessibilityLabel={`${title}，${items().length} 封邮件`}
			onLayout={({ bounds }) => {
				const w = bounds.size.width;
				if (w !== measured()) measured.set(w);
			}}
			style={cardStyle()}
		>
			{/* Medium（600 × 300）：2:1 双栏 Apple Mail Widget */}
			<If when={split()}>
				<View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
					{/* 左栏：Apple Mail 收件箱列表 */}
					<View style={{ width: MEDIUM_LIST_W, flexShrink: 0, minHeight: 0 }}>
						<View style={MEDIUM_LIST_HEADER}>
							<AppleMailAppBadge size={24} />
							<Text style={{ ...HEADER_TITLE, fontSize: 15, flex: 1, color: palette().fg }}>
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
							contentStyle={{ paddingHorizontal: 8, paddingBottom: 10, gap: 2 }}
						>
							<Each of={items()} key={(mail, i) => mail.id ?? `${mail.from}-${i}`}>
								{(mail, idx) => {
									const i = idx();
									const isSel = () => selectedIndex() === i;
									const nextSel = () => selectedIndex() === i + 1;
									return (
										<AppleMailRow
											item={mail}
											selected={isSel}
											onPress={() => selectMedium(i)}
											palette={palette}
											still={still}
											pillMode
											showSeparator={i < items().length - 1 && !isSel() && !nextSel()}
										/>
									);
								}}
							</Each>
						</Scroll>
					</View>

					{/* 中缝分隔线 */}
					<View style={{ width: 1, backgroundColor: palette().separator }} />

					{/* 右栏：完整邮件阅读区 */}
					<MediumReaderPane
						item={() => items()[selectedIndex()] ?? items()[0] ?? null}
						tint={() => tintOf(selectedIndex())}
						palette={palette}
						onMarkRead={props.onMarkRead ? () => props.onMarkRead!(selectedIndex()) : undefined}
					/>
				</View>
			</If>

			{/* Small（300 × 300）：Apple Mail 经典收件箱小组件 + 点入快捷阅读 */}
			<If when={!split()}>
				<If
					when={smallOpenIndex() >= 0 && !!items()[smallOpenIndex()]}
					else={
						<View style={{ flex: 1, minHeight: 0 }}>
							<View
								style={{
									...SMALL_HEADER,
									backgroundImage: palette().headerBg,
									borderBottomWidth: 1,
									borderBottomColor: palette().headerBorder,
								}}
							>
								<AppleMailAppBadge size={26} />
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
						tint={() => tintOf(smallOpenIndex())}
						palette={palette}
						onBack={closeSmall}
						onMarkRead={props.onMarkRead ? () => props.onMarkRead!(smallOpenIndex()) : undefined}
					/>
				</If>
			</If>
		</View>
	);
}

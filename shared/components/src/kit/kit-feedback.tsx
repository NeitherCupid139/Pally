// 套件 · 反馈族 —— Alert / Meter / ProgressBar / ProgressCircle / Skeleton(-Group) /
// Spinner。
//
// 视觉规格（桌面档）：Alert白底 px 16 py 12
// gap 16、**圆角 24**（min(32, --radius-3xl)）+ surface 影；indicator 容器
// p 4、图标 16（色 = 各档 soft-foreground；default/accent = info、success =
// circle-check、warning = triangle-alert、danger = circle-x）；title 14/24
// medium（同 soft-foreground 色）、description 14/20 muted，两行之间无间距；
// Meter / ProgressBar h 2（sm 1 / lg 3）、bg default、填充 accent 系；
// ProgressCircle 尺寸 20/28/36、描边 accent + 底环 default（Canvas 弧线）；
// Skeleton 圆角 4、bg surface-tertiary 70%、shimmer 用 pulse 关键帧近似；
// Spinner 16/24/32/40。

import { Canvas, type CanvasRenderingContext2D } from "nsh";
import { Text, View, type JSX } from "nsh";
import { space, text } from "./tokens";
import { Icons, type IconsName } from "../Icons";
import { DemoBlock, Spinner, StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";

// ---------------------------------------------------------------------------
// Alert
// ---------------------------------------------------------------------------

type AlertStatus = "default" | "accent" | "success" | "warning" | "danger";

/** 各档的默认图标与前景（indicator 与 title 同色，逐条对照 alert.css）。 */
const ALERT_STATUS: Record<AlertStatus, { icon: IconsName; fg: string }> = new Proxy(
	{} as Record<AlertStatus, { icon: IconsName; fg: string }>,
	{
		get: (_target, key) =>
			({
				default: { icon: "info", fg: T.foreground },
				accent: { icon: "info", fg: T.accentSoftFg },
				success: { icon: "circle-check", fg: T.successSoftFg },
				warning: { icon: "triangle-alert", fg: T.warningSoftFg },
				danger: { icon: "circle-x", fg: T.dangerSoftFg },
			})[key as AlertStatus],
	},
);

/** Alert：白底 px 16 py 12、行内 gap 16、圆角
 * 24 + surface 影；indicator = 图标 16（容器 p 4，可换 Spinner 或自定义
 * 图标）；title 14/24 medium、description 14/20 muted（之间无间距，soft
 * 前景色只上 indicator 与 title）；动作钮 / 关闭钮挂在行尾（顶部对齐）。 */
function Alert(props: {
	status?: AlertStatus;
	title: string;
	description?: string;
	/** 描述下方的附加内容（项目符号列表等）。 */
	children?: JSX.Element;
	/** 行尾动作钮（Usage 桌面档的那颗）。 */
	action?: JSX.Element;
	/** 行尾关闭钮。 */
	closable?: boolean;
	onClose?: () => void;
	/** 自定义指示图标（lucide 名）；默认按 status 映射。 */
	indicator?: IconsName;
	/** 指示位换成 Spinner（loading 档）。 */
	loading?: boolean;
	/** 根框样式覆盖（Customization 档；渐变 / 模糊 NSH 表达不了，见演示注）。 */
	styleOverrides?: { borderRadius?: number; borderColor?: string; backgroundColor?: string };
	/** 宽度（默认 576）；传 "100%" 可随容器自适应。 */
	width?: number | `${number}%`;
}) {
	const status = props.status ?? "default";
	const palette = () => ALERT_STATUS[status];
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: space.x4,
				paddingHorizontal: space.x4,
				paddingVertical: space.x3,
				borderRadius: props.styleOverrides?.borderRadius ?? 24,
				borderWidth: props.styleOverrides?.borderColor ? 1 : undefined,
				borderColor: props.styleOverrides?.borderColor,
				backgroundColor: props.styleOverrides?.backgroundColor ?? T.surface,
				boxShadow: TShadow.surface,
				width: props.width ?? 576,
				alignSelf: "flex-start",
			}}
		>
			<View style={{ padding: space.x1 }}>
				<If
					when={props.loading === true}
					else={<Icons name={props.indicator ?? palette().icon} size={16} color={palette().fg} />}
				>
					<Spinner size={16} color={palette().fg} />
				</If>
			</View>
			<View style={{ flex: 1, alignItems: "flex-start" }}>
				<Text style={{ fontSize: text.sm.size, lineHeight: 24, fontWeight: "500", color: palette().fg }}>
					{props.title}
				</Text>
				<If when={props.description !== undefined}>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>
						{props.description ?? ""}
					</Text>
				</If>
				{props.children}
			</View>
			<If when={props.action !== undefined}>{props.action}</If>
			<If when={props.closable === true}>
				<CloseButton onPress={props.onClose} />
			</If>
		</View>
	);
}

function AlertDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			{/* 结构与文案照原规格文档 Usage（六条一组，max-w-xl = 576）。 */}
			<DemoBlock title="基本用法">
				<View style={{ gap: space.x4 }}>
					<Alert
						title="新功能已上线"
						description="查看我们的最新更新，包括深色模式支持与无障碍功能改进。"
					/>
					<Alert
						status="accent"
						title="有可用更新"
						description="应用有新版本可用。请刷新以获取最新功能与问题修复。"
						action={<StyledButton variant={0} size="sm" label="刷新" />}
					/>
					<Alert
						status="danger"
						title="无法连接服务器"
						description="我们遇到连接问题，请尝试以下操作："
						action={<StyledButton variant={5} size="sm" label="重试" />}
					>
						{/* 描述里的项目符号列表（mt-2 + space-y-1 + text-sm）。 */}
						<View style={{ marginTop: space.x2, gap: space.x1 }}>
							{["检查你的网络连接", "刷新页面", "清除浏览器缓存"].map(
								(line) => (
									<View style={{ flexDirection: "row", gap: space.x2 }}>
										<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>•</Text>
										<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>{line}</Text>
									</View>
								),
							)}
						</View>
					</Alert>
					<Alert status="success" title="资料更新成功" closable onClose={() => {}} />
					<Alert
						loading
						status="accent"
						title="正在处理你的请求"
						description="正在同步你的数据，请稍候。"
					/>
					<Alert
						status="warning"
						title="计划维护"
						description="服务将于 3 月 15 日（周日）凌晨 2:00 至 6:00（UTC）进行计划维护，期间暂时不可用。"
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义">
				{/* 原示例的渐变底与模糊光斑（bg-linear / blur）NSH 表达不了，
				  以 warning 10% 实底 + 1px warning/20 边框近似，圆角按示例 12。 */}
				<Alert
					status="warning"
					title="支付方式即将过期"
					description="尾号 4242 的 Visa 卡将于 3 月 28 日到期。请更新账单信息，以免 Pro 订阅中断。"
					action={<StyledButton variant={2} size="sm" label="更新账单" />}
					closable
					onClose={() => {}}
					styleOverrides={{
						borderRadius: 12,
						borderColor: "rgba(245,165,36,0.2)",
						backgroundColor: T.warningSoft,
					}}
				/>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Meter / ProgressBar
// ---------------------------------------------------------------------------

const TRACK_KEYS = ["default", "accent", "success", "warning", "danger"];
const trackColor = (name?: string): string =>
	({
		default: T.foreground,
		accent: T.accent,
		success: T.success,
		warning: T.warning,
		danger: T.danger,
	})[name ?? "accent"] ?? T.accent;

const TRACK_LABELS: Record<string, string> = {
	default: "默认",
	accent: "强调",
	success: "成功",
	warning: "警告",
	danger: "危险",
};

/** Meter / ProgressBar 的公共条：bg default + 填充。 */
function Track(props: {
	value?: number;
	color?: string;
	height?: number;
	indeterminate?: boolean;
	label?: string;
	showValue?: boolean;
}) {
	const fill = () => trackColor(props.color);
	const height = props.height ?? 8;
	const value = props.value ?? 0;
	return (
		<View style={{ gap: space.x1, alignSelf: "stretch" }}>
			<If when={!!props.label || props.showValue}>
				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					<If when={!!props.label}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							{props.label}
						</Text>
					</If>
					<If when={props.showValue}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							{`${Math.round(value * 100)}%`}
						</Text>
					</If>
				</View>
			</If>
			<View style={{ height, borderRadius: 2, backgroundColor: T.defaultBg, overflow: "hidden" }}>
				<If
					when={props.indeterminate ?? false}
					else={
						<View
							style={{
								width: `${Math.min(100, Math.max(0, value * 100))}%`,
								height,
								borderRadius: 2,
								backgroundColor: fill(),
							}}
						/>
					}
				>
					<View
						style={{
							width: "40%",
							height,
							borderRadius: 2,
							backgroundColor: fill(),
							animationName: "pulse",
							animationDuration: "1.2s",
							animationIterationCount: "infinite",
						}}
					/>
				</If>
			</View>
		</View>
	);
}

function MeterDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ width: 320 }}>
					<Track value={0.6} label="存储空间" showValue />
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ width: 320, gap: space.x4 }}>
					{TRACK_KEYS.map((color) => (
						<Track value={0.7} color={color} label={TRACK_LABELS[color]} showValue />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ width: 320, gap: space.x4 }}>
					<Track value={0.5} height={4} label="小" showValue />
					<Track value={0.5} height={8} label="中" showValue />
					<Track value={0.5} height={12} label="大" showValue />
				</View>
			</DemoBlock>
		</View>
	);
}

function ProgressBarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ width: 320 }}>
					<Track value={0.4} label="上传中" showValue />
				</View>
			</DemoBlock>
			<DemoBlock title="不定进度">
				<View style={{ width: 320 }}>
					<Track indeterminate label="加载中…" />
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ width: 320, gap: space.x4 }}>
					{TRACK_KEYS.map((color) => (
						<Track value={0.8} color={color} label={TRACK_LABELS[color]} showValue />
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ProgressCircle
// ---------------------------------------------------------------------------

function ProgressCircle(props: { value: number; size?: number; color?: string }) {
	const size = props.size ?? 28;
	const stroke = trackColor(props.color);
	const draw = (ctx: CanvasRenderingContext2D) => {
		const r = size / 2 - 2;
		ctx.lineWidth = 3;
		ctx.lineCap = "round";
		ctx.strokeStyle = T.defaultBg;
		ctx.beginPath();
		ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
		ctx.stroke();
		ctx.strokeStyle = stroke;
		ctx.beginPath();
		ctx.arc(size / 2, size / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * props.value);
		ctx.stroke();
	};
	return <Canvas style={{ width: size, height: size }} draw={draw} />;
}

function ProgressCircleDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<ProgressCircle value={0.4} />
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<ProgressCircle value={0.4} size={20} />
					<ProgressCircle value={0.4} size={28} />
					<ProgressCircle value={0.4} size={36} />
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					{TRACK_KEYS.map((color) => (
						<ProgressCircle value={0.7} color={color} />
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Skeleton / SkeletonGroup
// ---------------------------------------------------------------------------

function Skeleton(props: { width?: number; height: number; circle?: boolean }) {
	return (
		<View
			style={{
				width: props.circle ? props.height : props.width,
				height: props.height,
				borderRadius: props.circle ? props.height / 2 : 4,
				backgroundColor: T.defaultSoft,
				animationName: "pulse",
				animationDuration: "1s",
				animationTimingFunction: "linear",
				animationIterationCount: "infinite",
				alignSelf: props.width === undefined ? "stretch" : "flex-start",
			}}
		/>
	);
}

function SkeletonDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ gap: space.x2, width: 320 }}>
					<Skeleton height={16} />
					<Skeleton height={16} width={240} />
					<Skeleton height={16} width={160} />
				</View>
			</DemoBlock>
			<DemoBlock title="圆形">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<Skeleton height={40} circle />
					<View style={{ gap: space.x2, flex: 1 }}>
						<Skeleton height={14} />
						<Skeleton height={14} width={200} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="卡片">
				<View style={{ gap: space.x3, width: 320 }}>
					<Skeleton height={120} />
					<Skeleton height={16} />
					<Skeleton height={16} width={220} />
				</View>
			</DemoBlock>
		</View>
	);
}

function SkeletonGroupDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ flexDirection: "row", gap: space.x4, width: 448 }}>
					{[0, 1, 2].map(() => (
						<View style={{ gap: space.x3, flex: 1 }}>
							<Skeleton height={36} circle />
							<View style={{ gap: space.x2 }}>
								<Skeleton height={12} />
								<Skeleton height={12} />
								<Skeleton height={12} width={80} />
							</View>
						</View>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Spinner
// ---------------------------------------------------------------------------

function SpinnerDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<Spinner size={24} />
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<Spinner size={16} />
					<Spinner size={24} />
					<Spinner size={32} />
					<Spinner size={40} />
				</View>
			</DemoBlock>
			<DemoBlock title="颜色">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<Spinner size={24} color={T.foreground} />
					<Spinner size={24} color={T.accent} />
					<Spinner size={24} color={T.success} />
					<Spinner size={24} color={T.warning} />
					<Spinner size={24} color={T.danger} />
				</View>
			</DemoBlock>
		</View>
	);
}

export {
	Alert,
	AlertDemo,
	MeterDemo,
	ProgressBarDemo,
	ProgressCircle,
	ProgressCircleDemo,
	Skeleton,
	SkeletonDemo,
	SkeletonGroupDemo,
	SpinnerDemo,
	// 复用提炼（2026-10-26）：Meter / ProgressBar 的公共条，主 app 的用量行直接用。
	Track,
};
export type { AlertStatus };

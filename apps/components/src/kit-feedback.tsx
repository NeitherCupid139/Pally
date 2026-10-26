// 套件 · 反馈族 —— Alert / Meter / ProgressBar / ProgressCircle / Skeleton(-Group) /
// Spinner。
//
// 视觉规格（桌面档）：Alert（对照 HeroUI v3 alert.css）白底 px 16 py 12
// gap 16、**圆角 24**（min(32, --radius-3xl)）+ surface 影；indicator 容器
// p 4、图标 16（色 = 各档 soft-foreground；default/accent = info、success =
// circle-check、warning = triangle-alert、danger = circle-x）；title 14/24
// medium（同 soft-foreground 色）、description 14/20 muted，两行之间无间距；
// Meter / ProgressBar h 2（sm 1 / lg 3）、bg default、填充 accent 系；
// ProgressCircle 尺寸 20/28/36、描边 accent + 底环 default（Canvas 弧线）；
// Skeleton 圆角 4、bg surface-tertiary 70%、shimmer 用 pulse 关键帧近似；
// Spinner 16/24/32/40。

import { Canvas, type CanvasRenderingContext2D } from "nsh/canvas";
import { Text, View, type JSX } from "nsh";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, Spinner, StyledButton, T, TShadow } from "./kit";
import { CloseButton } from "./kit-buttons";

// ---------------------------------------------------------------------------
// Alert
// ---------------------------------------------------------------------------

type AlertStatus = "default" | "accent" | "success" | "warning" | "danger";

/** 各档的默认图标与前景（indicator 与 title 同色，逐条对照 alert.css）。 */
const ALERT_STATUS: Record<AlertStatus, { icon: string; fg: string }> = {
	default: { icon: "info", fg: T.foreground },
	accent: { icon: "info", fg: T.accentSoftFg },
	success: { icon: "circle-check", fg: T.successSoftFg },
	warning: { icon: "triangle-alert", fg: T.warningSoftFg },
	danger: { icon: "circle-x", fg: T.dangerSoftFg },
};

/** Alert（对照 HeroUI v3 alert.css）：白底 px 16 py 12、行内 gap 16、圆角
 *  24 + surface 影；indicator = 图标 16（容器 p 4，可换 Spinner 或自定义
 *  图标）；title 14/24 medium、description 14/20 muted（之间无间距，soft
 *  前景色只上 indicator 与 title）；动作钮 / 关闭钮挂在行尾（顶部对齐）。 */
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
	indicator?: string;
	/** 指示位换成 Spinner（loading 档）。 */
	loading?: boolean;
	/** 根框样式覆盖（Customization 档；渐变 / 模糊 NSH 表达不了，见演示注）。 */
	styleOverrides?: { borderRadius?: number; borderColor?: string; backgroundColor?: string };
	width?: number;
}) {
	const status = props.status ?? "default";
	const palette = ALERT_STATUS[status];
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
					else={<Icon name={props.indicator ?? palette.icon} size={16} color={palette.fg} />}
				>
					<Spinner size={16} color={palette.fg} />
				</If>
			</View>
			<View style={{ flex: 1, alignItems: "flex-start" }}>
				<Text style={{ fontSize: text.sm.size, lineHeight: 24, fontWeight: "500", color: palette.fg }}>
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
			{/* 结构与文案照 HeroUI 文档 Usage（六条一组，max-w-xl = 576）。 */}
			<DemoBlock title="Usage">
				<View style={{ gap: space.x4 }}>
					<Alert
						title="New features available"
						description="Check out our latest updates including dark mode support and improved accessibility features."
					/>
					<Alert
						status="accent"
						title="Update available"
						description="A new version of the application is available. Please refresh to get the latest features and bug fixes."
						action={<StyledButton variant={0} size="sm" label="Refresh" />}
					/>
					<Alert
						status="danger"
						title="Unable to connect to server"
						description="We're experiencing connection issues. Please try the following:"
						action={<StyledButton variant={5} size="sm" label="Retry" />}
					>
						{/* 描述里的项目符号列表（mt-2 + space-y-1 + text-sm）。 */}
						<View style={{ marginTop: space.x2, gap: space.x1 }}>
							{["Check your internet connection", "Refresh the page", "Clear your browser cache"].map(
								(line) => (
									<View style={{ flexDirection: "row", gap: space.x2 }}>
										<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>•</Text>
										<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: T.muted }}>{line}</Text>
									</View>
								),
							)}
						</View>
					</Alert>
					<Alert status="success" title="Profile updated successfully" closable onClose={() => {}} />
					<Alert
						loading
						status="accent"
						title="Processing your request"
						description="Please wait while we sync your data. This may take a few moments."
					/>
					<Alert
						status="warning"
						title="Scheduled maintenance"
						description="Our services will be unavailable on Sunday, March 15th from 2:00 AM to 6:00 AM UTC for scheduled maintenance."
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Customization">
				{/* HeroUI 示例的渐变底与模糊光斑（bg-linear / blur）NSH 表达不了，
				    以 warning 10% 实底 + 1px warning/20 边框近似，圆角按示例 12。 */}
				<Alert
					status="warning"
					title="Payment method expires soon"
					description="Your Visa ending in 4242 expires on March 28. Update billing to avoid interrupting your Pro subscription."
					action={<StyledButton variant={2} size="sm" label="Update billing" />}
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

const TRACK_COLORS: Record<string, string> = {
	default: T.foreground,
	accent: T.accent,
	success: T.success,
	warning: T.warning,
	danger: T.danger,
};

const TRACK_LABELS: Record<string, string> = {
	default: "Default",
	accent: "Accent",
	success: "Success",
	warning: "Warning",
	danger: "Danger",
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
	const fill = TRACK_COLORS[props.color ?? "accent"];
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
								backgroundColor: fill,
							}}
						/>
					}
				>
					<View
						style={{
							width: "40%",
							height,
							borderRadius: 2,
							backgroundColor: fill,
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
			<DemoBlock title="Basic">
				<View style={{ width: 320 }}>
					<Track value={0.6} label="Storage" showValue />
				</View>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ width: 320, gap: space.x4 }}>
					{Object.keys(TRACK_COLORS).map((color) => (
						<Track value={0.7} color={color} label={TRACK_LABELS[color]} showValue />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ width: 320, gap: space.x4 }}>
					<Track value={0.5} height={4} label="Small" showValue />
					<Track value={0.5} height={8} label="Medium" showValue />
					<Track value={0.5} height={12} label="Large" showValue />
				</View>
			</DemoBlock>
		</View>
	);
}

function ProgressBarDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ width: 320 }}>
					<Track value={0.4} label="Uploading" showValue />
				</View>
			</DemoBlock>
			<DemoBlock title="Indeterminate">
				<View style={{ width: 320 }}>
					<Track indeterminate label="Loading" />
				</View>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ width: 320, gap: space.x4 }}>
					{Object.keys(TRACK_COLORS).map((color) => (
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
	const stroke = TRACK_COLORS[props.color ?? "accent"];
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
			<DemoBlock title="Basic">
				<ProgressCircle value={0.4} />
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<ProgressCircle value={0.4} size={20} />
					<ProgressCircle value={0.4} size={28} />
					<ProgressCircle value={0.4} size={36} />
				</View>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					{Object.keys(TRACK_COLORS).map((color) => (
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
				backgroundColor: "rgba(234,234,235,0.7)",
				animationName: "pulse",
				animationDuration: "1.5s",
				animationIterationCount: "infinite",
				alignSelf: props.width === undefined ? "stretch" : "flex-start",
			}}
		/>
	);
}

function SkeletonDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2, width: 320 }}>
					<Skeleton height={16} />
					<Skeleton height={16} width={240} />
					<Skeleton height={16} width={160} />
				</View>
			</DemoBlock>
			<DemoBlock title="Circle">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<Skeleton height={40} circle />
					<View style={{ gap: space.x2, flex: 1 }}>
						<Skeleton height={14} />
						<Skeleton height={14} width={200} />
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Card">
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
			<DemoBlock title="Basic">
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
			<DemoBlock title="Basic">
				<Spinner size={24} />
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
					<Spinner size={16} />
					<Spinner size={24} />
					<Spinner size={32} />
					<Spinner size={40} />
				</View>
			</DemoBlock>
			<DemoBlock title="Colors">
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
	AlertDemo,
	MeterDemo,
	ProgressBarDemo,
	ProgressCircleDemo,
	SkeletonDemo,
	SkeletonGroupDemo,
	SpinnerDemo,
};

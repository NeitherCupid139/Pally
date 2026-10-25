// 套件 · 反馈族 —— Alert / Meter / ProgressBar / ProgressCircle / Skeleton(-Group) /
// Spinner。
//
// 视觉规格（桌面档）：Alert 白底 px 16 py 12 gap 16、**无圆角**、图标 16、
// title 14 medium（色 = 各档 soft-foreground）、description 14 muted；Meter /
// ProgressBar h 2（sm 1 / lg 3）、bg default、填充 accent 系；ProgressCircle
// 尺寸 20/28/36、描边 accent + 底环 default（Canvas 弧线）；Skeleton 圆角 4、
// bg surface-tertiary 70%、shimmer 用 pulse 关键帧近似；Spinner 16/24/32/40。

import { Canvas, type CanvasRenderingContext2D } from "nsh/canvas";
import { Text, View, type JSX } from "nsh";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, Spinner, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// Alert
// ---------------------------------------------------------------------------

const ALERT_SEVERITIES = [
	{ name: "default", icon: "info", fg: T.foreground },
	{ name: "accent", icon: "circle-help", fg: T.accentSoftFg },
	{ name: "success", icon: "circle-check", fg: T.successSoftFg },
	{ name: "warning", icon: "triangle-alert", fg: T.warningSoftFg },
	{ name: "danger", icon: "circle-x", fg: T.dangerSoftFg },
] as const;

function Alert(props: {
	severity?: (typeof ALERT_SEVERITIES)[number]["name"];
	title: string;
	description?: string;
	children?: JSX.Element;
	width?: number;
}) {
	const severity = ALERT_SEVERITIES.find((entry) => entry.name === props.severity) ?? ALERT_SEVERITIES[0];
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "flex-start",
				gap: space.x4,
				paddingHorizontal: space.x4,
				paddingVertical: space.x3,
				backgroundColor: T.surface,
				boxShadow: TShadow.surface,
				width: props.width ?? 448,
			}}
		>
			<View style={{ padding: 4 }}>
				<Icon name={severity.icon} size={16} color={severity.fg} />
			</View>
			<View style={{ flex: 1, gap: space.x0_5, alignItems: "flex-start" }}>
				<Text style={{ fontSize: text.sm.size, lineHeight: 24, fontWeight: "500", color: severity.fg }}>
					{props.title}
				</Text>
				<If when={!!props.description}>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>{props.description}</Text>
				</If>
				{props.children}
			</View>
		</View>
	);
}

function AlertDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Alert
					severity="accent"
					title="Heads up!"
					description="You can add components to your app using the CLI."
				/>
			</DemoBlock>
			<DemoBlock title="Colors">
				<View style={{ gap: space.x3 }}>
					{ALERT_SEVERITIES.map((severity) => (
						<Alert
							severity={severity.name}
							title={`This is a ${severity.name} alert`}
							description="Alerts can have a title and an optional description."
						/>
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="With Action">
				<Alert
					severity="warning"
					title="This is a warning alert"
					description="You can add components to your app using the CLI."
				>
					<View style={{ marginTop: space.x2 }}>
						<View
							style={{
								borderRadius: 999,
								backgroundColor: T.warning,
								paddingHorizontal: space.x3,
								height: 28,
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Action</Text>
						</View>
					</View>
				</Alert>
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

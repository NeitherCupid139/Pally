// DynamicIsland —— 复刻并展示对话页顶部真实的「助理灵动岛」（与 shared/ui Chat.tsx 同款）：
//
// 紧凑态：头像 + 助理名（任务执行中显示「任务」）+ 绑定的 IM 通道徽标 + 状态灯 / 连接转圈。
// 展开态：头部（大头像 / 名字 / 状态 / 收起钮）+ 模型选择 + 操作确认 + 上下文点阵（复用真实 ContextMeter）。
// 展开/收起采用与 Chat.tsx 相同的弹簧积分（K = 380 / 0.9, C = 34 / 0.9）与交叉淡化。

import {
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	signal,
} from "nsh";
import { color, space } from "../../../shared/components/src/kit/tokens";
import { DemoBlock, StyledButton } from "../../../shared/components/src/kit/kit";
import { Select, selectFlat } from "../../../shared/components/src/kit/kit-forms";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { FOCUS_RING, MOTION_FEEDBACK } from "../../../shared/components/src/kit/motion";
import Avatar from "../../../shared/ui/src/components/Avatar";
import ContextMeter from "../../../shared/ui/src/components/ContextMeter";
import { Spinner } from "../../../shared/ui/src/components/Spinner";
import { DEFAULT_LOOK, type Look } from "../../../shared/ui/src/data";
import { IM_PROVIDERS, type ImProviderId } from "../../../shared/ui/src/im-providers";
import { STATUS } from "../../../shared/ui/src/theme";
import type { UsageContextData } from "../../../shared/ui/src/bridge";

export type IslandMode = "idle" | "working" | "offline" | "connecting";

const MODES: { id: IslandMode; label: string }[] = [
	{ id: "idle", label: "空闲" },
	{ id: "working", label: "任务中" },
	{ id: "offline", label: "离线" },
	{ id: "connecting", label: "连接中" },
];

const MODEL_OPTIONS = [
	{ id: "__default__", label: "跟随全局默认 · claude-sonnet-4" },
	{ id: "claude-opus-4", label: "claude-opus-4" },
	{ id: "gpt-5", label: "gpt-5" },
	{ id: "gemini-2.5-pro", label: "gemini-2.5-pro" },
];

const APPROVAL_OPTIONS = [
	{ id: "ask", label: "操作前询问" },
	{ id: "allow_all", label: "全部允许" },
];

const DEMO_CONTEXT: UsageContextData = {
	tokens: 124_600,
	window: 200_000,
	model: "claude-sonnet-4",
	// 最近 12 次调用的 prompt 侧 token 走势（旧 → 新）。
	recent: [42_000, 86_000, 124_600],
	updated_at: 0,
	breakdown: {
		sys: 4_200,
		tools: 12_800,
		files: 28_100,
		chat: 75_600,
		mem: 3_900,
	},
};

const DEMO_CONTEXT_COMPACT: UsageContextData = {
	tokens: 68_400,
	window: 200_000,
	model: "claude-sonnet-4",
	recent: [42_000, 86_000, 124_600, 68_400],
	updated_at: 1,
	breakdown: {
		sys: 4_200,
		tools: 12_800,
		files: 24_100,
		chat: 23_400,
		mem: 3_900,
	},
};

const ISLAND_COMPACT_H = 36;
const ISLAND_COMPACT_R = 18;
const ISLAND_OPEN_W = 316;
const ISLAND_OPEN_H = 472;
const ISLAND_OPEN_R = 26;

const textW = (s: string) =>
	Array.from(s).reduce((n, ch) => n + (/[\x00-\x7F]/.test(ch) ? 8.5 : 15), 0);

/** 对话页顶部「助理灵动岛」活组件（画廊演示版，不依赖真实 CLI 桥）。 */
export function DynamicIsland(props: {
	name?: string;
	look?: Look;
	mode?: () => IslandMode;
	imBadges?: () => ImProviderId[];
	startOpen?: boolean;
} = {}) {
	const still = reduceMotion();
	const name = props.name ?? "Pally";
	const look: Look = props.look ?? DEFAULT_LOOK;
	const modeOf = () => props.mode?.() ?? "idle";
	const badgesOf = () => props.imBadges?.() ?? [];

	const open = signal(props.startOpen === true);
	const model = signal("__default__");
	const approval = signal<"ask" | "allow_all">("ask");
	const demoCtx = signal(DEMO_CONTEXT);

	const label = () => (modeOf() === "working" ? "任务" : name);
	const statusInfo = () => {
		const m = modeOf();
		if (m === "working") return STATUS.working;
		if (m === "offline") return STATUS.offline;
		return STATUS.idle;
	};
	const avatarState = () => (modeOf() === "working" ? "running" : "idle");

	const compactW = () =>
		Math.min(264, Math.max(164, 92 + textW(label()) + badgesOf().length * 23));

	const frame = signal(performance.now());
	const shape = {
		w: open() ? ISLAND_OPEN_W : compactW(),
		h: open() ? ISLAND_OPEN_H : ISLAND_COMPACT_H,
		r: open() ? ISLAND_OPEN_R : ISLAND_COMPACT_R,
		vw: 0,
		vh: 0,
		vr: 0,
	};
	let raf = 0;

	const targetOf = () =>
		open()
			? { w: ISLAND_OPEN_W, h: ISLAND_OPEN_H, r: ISLAND_OPEN_R }
			: { w: compactW(), h: ISLAND_COMPACT_H, r: ISLAND_COMPACT_R };

	const wake = () => {
		if (raf) return;
		const K = 380 / 0.9;
		const C = 34 / 0.9;
		let prev = 0;
		const tick = (t: number) => {
			const dt = prev ? Math.min(2.5, Math.max(0, (t - prev) / 16.67)) : 1;
			prev = t;
			const h = dt / 60;
			const target = targetOf();
			let busy = false;
			const step = (cur: number, v: number, to: number): [number, number, boolean] => {
				if (still) return [to, 0, false];
				const nv = v + ((to - cur) * K - v * C) * h;
				const nc = cur + nv * h;
				if (Math.abs(to - nc) < 0.02 && Math.abs(nv) < 0.02) return [to, 0, false];
				return [nc, nv, true];
			};
			const [w, vw, bw] = step(shape.w, shape.vw, target.w);
			const [hh, vh, bh] = step(shape.h, shape.vh, target.h);
			const [r, vr, br] = step(shape.r, shape.vr, target.r);
			shape.w = w; shape.vw = vw;
			shape.h = hh; shape.vh = vh;
			shape.r = r; shape.vr = vr;
			if (bw || bh || br) busy = true;
			frame.set(performance.now());
			raf = busy ? requestAnimationFrame(tick) : 0;
		};
		raf = requestAnimationFrame(tick);
	};

	effect(() => () => {
		cancelAnimationFrame(raf);
		raf = 0;
	});
	effect(() => {
		void open();
		void label();
		void badgesOf().length;
		wake();
	});

	const compactFade = createAnimatedValue(open() ? 0 : 1);
	const openFade = createAnimatedValue(open() ? 1 : 0);
	effect(() => {
		const o = open();
		if (still) {
			compactFade.set(o ? 0 : 1);
			openFade.set(o ? 1 : 0);
			return;
		}
		void compactFade.timing(o ? 0 : 1, { duration: 150, easing: "easeOut" });
		void openFade.timing(o ? 1 : 0, { duration: 220, easing: "easeOut" });
	});

	const size = () => {
		void frame();
		return shape;
	};

	return (
		<View style={{ minHeight: ISLAND_OPEN_H + 8, width: ISLAND_OPEN_W, alignItems: "center", paddingTop: 4 }}>
			<View
				role={open() ? undefined : "button"}
				accessibilityLabel={open() ? `${name} 的动态` : `${name}，点击展开灵动岛`}
				onPress={open() ? undefined : () => open.set(true)}
				style={{
					width: size().w,
					height: size().h,
					borderRadius: size().r,
					backgroundColor: "#FFFFFF",
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.07)",
					boxShadow: "0 10px 34px -12px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.05)",
					overflow: "hidden",
					position: "relative",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={open() ? {} : { backgroundColor: "#FCFCFC" }}
				activeStyle={open() ? {} : { transform: [{ scale: 0.98 }] }}
				focusStyle={open() ? {} : { boxShadow: FOCUS_RING }}
			>
				{/* 紧凑态：头像 + 名字/任务 + IM 通道徽标 + 状态灯 */}
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						opacity: compactFade,
						flexDirection: "row",
						alignItems: "center",
						justifyContent: "center",
						gap: 7,
						paddingHorizontal: 12,
						pointerEvents: "none",
					}}
				>
					<Avatar look={look} size={22} state={avatarState} />
					<Text
						style={{
							numberOfLines: 1,
							flexShrink: 1,
							fontSize: 14,
							fontWeight: "600",
							letterSpacing: -0.14,
							color: "#050505",
						}}
					>
						{label()}
					</Text>
					<Each of={badgesOf()} key={(p) => p}>
						{(p) => (
							<View
								style={{
									width: 16,
									height: 16,
									borderRadius: 5,
									flexShrink: 0,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: IM_PROVIDERS[p()].brand,
								}}
							>
								<Text style={{ fontSize: 8.5, fontWeight: "700", color: "#fff" }}>
									{IM_PROVIDERS[p()].glyph}
								</Text>
							</View>
						)}
					</Each>
					<If
						when={modeOf() === "connecting"}
						else={
							<View
								style={{
									width: 7,
									height: 7,
									borderRadius: 999,
									backgroundColor: statusInfo().color,
									flexShrink: 0,
								}}
							/>
						}
					>
						<Spinner size={10} color="#2F6BEA" />
					</If>
				</View>

				{/* 展开态：头部 + 模型选择 + 操作确认 + 上下文点阵 */}
				<View
					style={{
						position: "absolute",
						top: 0,
						right: 0,
						bottom: 0,
						left: 0,
						opacity: openFade,
						pointerEvents: open() ? "auto" : "none",
						flexDirection: "column",
						padding: 14,
						gap: 10,
					}}
				>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
						<Avatar look={look} size={32} state={avatarState} />
						<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
							<Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", letterSpacing: -0.15, color: "#050505" }}>
								{name}
							</Text>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
								<If
									when={modeOf() === "connecting"}
									else={<View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: statusInfo().color }} />}
								>
									<Spinner size={10} color="#2F6BEA" />
								</If>
								<Text style={{ fontSize: 11.5, fontWeight: "500", color: "rgba(0,0,0,0.6)" }}>
									{modeOf() === "connecting" ? "正在连接…" : statusInfo().label}
								</Text>
							</View>
						</View>
						<StyledButton label="收起" icon="chevron-up" iconOnly variant={2} size="sm" onPress={() => open.set(false)} />
					</View>

					<View style={{ flex: 1, minHeight: 0, gap: 10 }}>
						<Select
							stretch
							panelWidth={288}
							sections={selectFlat(MODEL_OPTIONS)}
							selected={() => new Set([model()])}
							onToggle={(id) => model.set(id)}
						/>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<Text style={{ fontSize: 11, fontWeight: "600", color: "rgba(0,0,0,0.45)" }}>
								操作确认
							</Text>
							<View style={{ flex: 1, minWidth: 0, gap: 4 }}>
								<Select
									stretch
									panelWidth={228}
									sections={selectFlat(APPROVAL_OPTIONS)}
									selected={() => new Set([approval()])}
									onToggle={(id) => approval.set(id === "allow_all" ? "allow_all" : "ask")}
								/>
								<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "500", color: "rgba(0,0,0,0.45)" }}>
									{approval() === "allow_all"
										? "R2 自动执行；密钥 / 设备 / 审批仍确认。"
										: "R2 逐次询问；只读与本地记忆自动放行。"}
								</Text>
							</View>
						</View>
						<View
							style={{
								paddingHorizontal: 10,
								paddingVertical: 10,
								borderRadius: 12,
								borderWidth: 1,
								borderColor: "rgba(0,0,0,0.06)",
								backgroundColor: "rgba(0,0,0,0.02)",
							}}
						>
							<ContextMeter
								context={() => (modeOf() === "offline" ? null : demoCtx())}
								onCompact={async () => {
									const compacted = demoCtx().tokens > DEMO_CONTEXT_COMPACT.tokens;
									demoCtx.set(DEMO_CONTEXT_COMPACT);
									return {
										ok: true,
										outcome: {
											bot_id: "demo",
											compacted,
											message: compacted ? "已压缩 8 条早期对话" : "当前对话较短，无需压缩",
											compacted_messages: compacted ? 8 : 0,
											kept_messages: 6,
											before_tokens: DEMO_CONTEXT.tokens,
											after_tokens: DEMO_CONTEXT_COMPACT.tokens,
											saved_tokens: compacted ? DEMO_CONTEXT.tokens - DEMO_CONTEXT_COMPACT.tokens : 0,
											context: DEMO_CONTEXT_COMPACT,
										},
									};
								}}
							/>
						</View>
					</View>
				</View>
			</View>
		</View>
	);
}

/** 静态紧凑胶囊（用于上方各状态一字排开对比）。 */
function CompactPill(props: {
	label: string;
	mode: IslandMode;
	imBadges?: ImProviderId[];
}) {
	const badges = props.imBadges ?? [];
	const st = props.mode === "working" ? STATUS.working : props.mode === "offline" ? STATUS.offline : STATUS.idle;
	const state = () => (props.mode === "working" ? "running" : "idle");
	return (
		<View
			style={{
				height: ISLAND_COMPACT_H,
				borderRadius: ISLAND_COMPACT_R,
				backgroundColor: "#FFFFFF",
				borderWidth: 1,
				borderColor: "rgba(0,0,0,0.07)",
				boxShadow: "0 10px 34px -12px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.05)",
				flexDirection: "row",
				alignItems: "center",
				gap: 7,
				paddingHorizontal: 12,
			}}
		>
			<Avatar look={DEFAULT_LOOK} size={22} state={state} />
			<Text style={{ fontSize: 14, fontWeight: "600", letterSpacing: -0.14, color: "#050505" }}>
				{props.label}
			</Text>
			{badges.map((p) => (
				<View
					style={{
						width: 16,
						height: 16,
						borderRadius: 5,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: IM_PROVIDERS[p].brand,
					}}
				>
					<Text style={{ fontSize: 8.5, fontWeight: "700", color: "#fff" }}>
						{IM_PROVIDERS[p].glyph}
					</Text>
				</View>
			))}
			<If
				when={props.mode === "connecting"}
				else={<View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: st.color }} />}
			>
				<Spinner size={10} color="#2F6BEA" />
			</If>
		</View>
	);
}

export function DynamicIslandDemo() {
	const mode = signal<IslandMode>("idle");
	const withIm = signal(true);
	const badges = (): ImProviderId[] => (withIm() ? ["feishu", "wechat"] : []);

	return (
		<View style={{ gap: space.x5, alignItems: "flex-start" }}>
			<DemoBlock title="交互示例（点击胶囊展开 / 收起）">
				<View style={{ gap: space.x3, alignItems: "flex-start" }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2, flexWrap: "wrap" }}>
						<Tabs
							size="sm"
							tabs={MODES.map((m) => m.label)}
							active={() => MODES.findIndex((m) => m.id === mode())}
							onChange={(i) => mode.set(MODES[i]!.id)}
							width={260}
						/>
						<StyledButton
							label={() => (withIm() ? "隐藏 IM 徽标" : "显示 IM 徽标")}
							variant={2}
							size="sm"
							onPress={() => withIm.update((v) => !v)}
						/>
					</View>
					<DynamicIsland mode={() => mode()} imBadges={badges} startOpen={false} />
				</View>
			</DemoBlock>

			<DemoBlock title="紧凑态状态一览">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x3, alignItems: "center" }}>
					<CompactPill label="Pally" mode="idle" />
					<CompactPill label="Pally" mode="idle" imBadges={["feishu", "wechat"]} />
					<CompactPill label="任务" mode="working" />
					<CompactPill label="Pally" mode="connecting" />
					<CompactPill label="Pally" mode="offline" />
				</View>
			</DemoBlock>
		</View>
	);
}

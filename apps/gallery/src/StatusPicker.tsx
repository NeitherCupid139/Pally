// StatusPicker —— 渐变球上的状态徽章：按下徽章，同一只环弹成一排状态药丸，
// 悬停哪颗浮出它的名字，按下一颗药丸折回徽章、徽章戴上它；再开再按同一颗
// 即摘下。末位是「自定义」，进去打自己的状态。
//
// 移植到 Pally 画廊（apps/gallery，开发用、不进生产路径）时的适配，均为仓库现状决定：
//  1. 没有 framer-motion：徽章与状态行共用**一颗进度弹簧** p（0 合拢 → 1 展开），
//     环的宽高与位移、每颗状态的落点/缩放/透明度全部从 p 线性推导，每颗再按
//     序号错开一小段相位（pi = clamp((p − i·st)/(1 − st·(n−1)))）得到逐颗跟上的
//     节奏。弹簧本身复用 `./ActionNode` 导出的 useSpring / springOf / clamp
//     （「one spring, for everything that settles」的仓库真源）；NSH 的原生
//     AnimatedValue 绑不了 width / height（DynamicIsland 同款结论），JS 逐帧
//     推导由 p 的 signal 读数驱动。
//  2. 渐变球：radial-gradient 只认 `circle at`（椭圆两值插值语法不可用），
//     高光锚在左上 32% 28%；投影走 boxShadow（CSS 字符串）。
//  3. 自定义状态的录入用 nsh/base 的原生 `<Input>`（0.4.0 起事件回调收单个
//     对象：onChange={(e) => …e.value}）；提交用旁边的确认钮（不赌
//     onSubmitEditing 是否存在）。
//  4. 悬停名字：option 上 onMouseEnter / onMouseLeave（只有 View 收悬停），
//     名字签浮在药丸上方；点空白处合拢 = 根卡 onPress（嵌套按压最内层胜出，
//     option 的按压天然不被吞）。

import { Text, View, reduceMotion, signal, type InputRef } from "nsh";
import { Input } from "nsh/base";
import { color } from "../../../shared/components/src/kit/tokens";
import { clamp, useSpring } from "./ActionNode";

const stillness = () => reduceMotion();

/* 卡面尺寸与球心：环合拢时抱住球心的徽章，展开时弹到球上方。 */
const CARD_W = 430;
const CARD_H = 368;
const ORB_X = CARD_W / 2; // 球心 x
const ORB_Y = 190; // 球心 y

const TRAY_SHUT = { w: 58, h: 58 }; // 合拢：徽章外的一圈「卡面地环」
const TRAY_OPEN = { w: 324, h: 64 }; // 展开：悬在球上方的状态药丸
const TRAY_OPEN_Y = 124; // 展开时药丸中心（球心上方）

type StatusOption = { e: string; name: string; custom?: boolean };

const STATUS_OPTIONS: StatusOption[] = [
	{ e: "🎧", name: "听歌" },
	{ e: "🎯", name: "专注" },
	{ e: "☕", name: "咖啡" },
	{ e: "🌙", name: "休息" },
	{ e: "✏️", name: "自定义", custom: true },
];

/* 展开药丸里的槽位：内容居中，槽宽 44、间距 14。 */
const SLOT_W = 44;
const SLOT_GAP = 14;
const ROW_LEFT = (TRAY_OPEN.w - (SLOT_W * STATUS_OPTIONS.length + SLOT_GAP * (STATUS_OPTIONS.length - 1))) / 2;
const slotX = (i: number) => ROW_LEFT + i * (SLOT_W + SLOT_GAP);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => clamp(v, 0, 1);

export function StatusPicker(props: {
	/** 开合的活泼程度（0–100）。 */
	bounce?: number;
	/** 球的直径，px。 */
	size?: number;
	/** 球的色相，°。 */
	hue?: number;
} = {}) {
	const bounce = props.bounce ?? 35;
	const orbSize = props.size ?? 128;
	const hue = props.hue ?? 220;
	const still = stillness();

	const open = signal(false);
	const pick = signal<string | null>(null); // 戴上的状态：emoji，或 "✏️" 前缀的自定义文字
	const hover = signal(-1);
	const customMode = signal(false);
	const draft = signal("");
	const inputRef = signal<InputRef | null>(null);

	/* 进度弹簧：合拢 0 ↔ 展开 1。bounce 直接当调子喂给仓库真源。 */
	const p = useSpring(() => (open() ? 1 : 0), () => bounce, still);

	const toggle = () => {
		if (open()) {
			open.set(false);
			customMode.set(false);
			hover.set(-1);
		} else {
			draft.set("");
			open.set(true);
		}
	};

	const wear = (o: StatusOption) => {
		if (o.custom) {
			customMode.set(true);
			hover.set(-1);
			setTimeout(() => inputRef()?.focus(), 30);
			return;
		}
		pick.update((cur) => (cur === o.e ? null : o.e));
		open.set(false);
		hover.set(-1);
	};

	const wearCustom = () => {
		const t = draft().trim();
		pick.set(t ? `✏️${t}` : null);
		open.set(false);
		customMode.set(false);
	};

	/* 由 p 推导的几何：环的合拢/展开两态之间线性插值。 */
	const tray = () => ({
		w: lerp(TRAY_SHUT.w, TRAY_OPEN.w, p()),
		h: lerp(TRAY_SHUT.h, TRAY_OPEN.h, p()),
		x: lerp(ORB_X - TRAY_SHUT.w / 2, ORB_X - TRAY_OPEN.w / 2, p()),
		y: lerp(ORB_Y - TRAY_SHUT.h / 2, TRAY_OPEN_Y - TRAY_OPEN.h / 2, p()),
		r: lerp(TRAY_SHUT.w / 2, TRAY_OPEN.h / 2, p()),
	});
	/* 每颗状态的相位：按序号错开一小段，展开时逐颗跟上、合拢时倒序收回。 */
	const phase = (i: number) => {
		const st = 0.05;
		return clamp01((p() - st * i) / (1 - st * (STATUS_OPTIONS.length - 1)));
	};

	const hairline = `0 0 0 1px ${color.border}`;
	const orbShadow = `0 18px 40px hsla(${hue}, 62%, 42%, 0.32)`;

	return (
		<View
			testID="spk"
			onPress={() => {
				if (open()) toggle();
			}}
			style={{
				position: "relative",
				width: CARD_W,
				height: CARD_H,
				borderRadius: 24,
				backgroundColor: color.card,
				boxShadow: hairline,
			}}
		>
			{/* 渐变球：高光锚左上，投影染球色 */}
			<View
				style={{
					position: "absolute",
					left: ORB_X - orbSize / 2,
					top: ORB_Y - orbSize / 2,
					width: orbSize,
					height: orbSize,
					borderRadius: orbSize / 2,
					backgroundImage: `radial-gradient(circle at 32% 28%, hsl(${hue}, 85%, 76%), hsl(${hue}, 72%, 56%) 52%, hsl(${hue}, 66%, 46%))`,
					boxShadow: orbShadow,
				}}
			/>

			{/* 环即是托盘：合拢是抱住徽章的一圈卡面地环，展开是球上方的状态药丸 */}
			<View
				style={{
					position: "absolute",
					left: tray().x,
					top: tray().y,
					width: tray().w,
					height: tray().h,
					borderRadius: tray().r,
					backgroundColor: color.popover,
					boxShadow: hairline,
					pointerEvents: open() ? "auto" : "none",
				}}
			>
				{/* 展开态：状态行（自定义档换成录入行） */}
				<If when={open()}>
					<View style={{ position: "absolute", left: 0, top: 0, width: TRAY_OPEN.w, height: TRAY_OPEN.h }}>
						<If when={!customMode()}>
							{STATUS_OPTIONS.map((o, i) => {
								const ph = () => phase(i);
								return (
									<View
										role="button"
										accessibilityLabel={o.name}
										onPress={() => wear(o)}
										onMouseEnter={() => hover.set(i)}
										onMouseLeave={() => hover.update((h) => (h === i ? -1 : h))}
										hoverStyle={{ scale: 1.12 }}
										activeStyle={{ scale: 0.9 }}
										style={{
											position: "absolute",
											left: lerp(TRAY_SHUT.w / 2 - SLOT_W / 2, slotX(i), ph()),
											top: lerp(TRAY_SHUT.h / 2 - SLOT_W / 2, (TRAY_OPEN.h - SLOT_W) / 2, ph()),
											width: SLOT_W,
											height: SLOT_W,
											borderRadius: SLOT_W / 2,
											alignItems: "center",
											justifyContent: "center",
											scale: lerp(0.5, 1, ph()),
											opacity: clamp01(ph() * 1.4),
											transitionProperty: "transform",
											transitionDuration: 150,
										}}
									>
										<Text style={{ fontSize: 22 }}>{o.e}</Text>
									</View>
								);
							})}
						</If>
						<If when={customMode()}>
							<View
								style={{
									position: "absolute",
									left: 14,
									right: 14,
									top: 12,
									height: 40,
									flexDirection: "row",
									alignItems: "center",
									gap: 8,
								}}
							>
								<View
									style={{
										flex: 1,
										height: 40,
										borderRadius: 20,
										backgroundColor: color.secondary,
										justifyContent: "center",
										paddingLeft: 14,
										paddingRight: 14,
									}}
								>
									<Input
										ref={(node) => inputRef.set(node)}
										value={draft()}
										onChange={(e) => draft.set(e.value)}
										placeholder="打你自己的状态…"
										style={{
											fontSize: 14,
											color: color.foreground,
											height: 40,
											placeholderColor: color.mutedForeground,
										}}
									/>
								</View>
								<View
									role="button"
									accessibilityLabel="采用自定义状态"
									onPress={wearCustom}
									hoverStyle={{ scale: 1.06 }}
									activeStyle={{ scale: 0.92 }}
									style={{
										width: 40,
										height: 40,
										borderRadius: 20,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: color.primary,
									}}
								>
									<Text style={{ fontSize: 16, fontWeight: "600", color: color.primaryForeground }}>✓</Text>
								</View>
							</View>
						</If>
					</View>
				</If>

				{/* 悬停名字签：浮在药丸上方，对准悬停那颗的槽位 */}
				<If when={open() && !customMode() && hover() >= 0}>
					<View
						style={{
							position: "absolute",
							left: clamp(slotX(hover()) + SLOT_W / 2 - 40, 0, TRAY_OPEN.w - 80),
							top: -40,
							width: 80,
							alignItems: "center",
							pointerEvents: "none",
						}}
					>
						<View
							style={{
								paddingTop: 4,
								paddingBottom: 4,
								paddingLeft: 10,
								paddingRight: 10,
								borderRadius: 8,
								backgroundColor: color.primary,
							}}
						>
							<Text style={{ fontSize: 11, color: color.primaryForeground }}>{STATUS_OPTIONS[hover()].name}</Text>
						</View>
					</View>
				</If>
			</View>

			{/* 徽章（spk-dot）：合拢时坐在环心，戴上状态就穿它 */}
			<View
				role="button"
				accessibilityLabel={pick() ? `当前状态 ${pick()}` : "设置状态"}
				onPress={toggle}
				style={{
					position: "absolute",
					left: ORB_X - TRAY_SHUT.w / 2,
					top: ORB_Y - TRAY_SHUT.h / 2,
					width: TRAY_SHUT.w,
					height: TRAY_SHUT.h,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: TRAY_SHUT.w / 2,
					opacity: clamp01(1 - p() * 1.3),
					pointerEvents: open() ? "none" : "auto",
				}}
			>
				<If when={!!pick()}>
					<View
						style={{
							maxWidth: TRAY_SHUT.w - 10,
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<Text style={{ fontSize: pick()?.startsWith("✏️") ? 13 : 24, fontWeight: "500", color: color.foreground }}>
							{pick()}
						</Text>
					</View>
				</If>
				<If when={!pick()}>
					<View
						style={{
							width: 10,
							height: 10,
							borderRadius: 5,
							backgroundColor: color.mutedForeground,
							opacity: 0.55,
						}}
					/>
				</If>
			</View>
		</View>
	);
}

export function StatusPickerDemo() {
	const hue = signal(220);
	const pill = (label: string, onPress: () => void, active = false) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 6,
				paddingBottom: 6,
				paddingLeft: 12,
				paddingRight: 12,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
			}}
		>
			<Text style={{ fontSize: 12, color: active ? color.primaryForeground : color.secondaryForeground }}>
				{label}
			</Text>
		</View>
	);
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<View style={{ flexDirection: "row", gap: 8 }}>
				{[220, 150, 26].map((h) => pill(`色相 ${h}`, () => hue.set(h), hue() === h))}
			</View>
			<StatusPicker hue={hue()} />
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				按球上的徽章展开状态行，悬停看名字，按一颗折回戴上；再开再按同一颗即摘下。「自定义」进去打字。
			</Text>
		</View>
	);
}

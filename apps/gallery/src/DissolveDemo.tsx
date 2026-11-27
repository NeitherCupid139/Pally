// 画廊里的消散容器（ParticleDissolve / FlameBurn）活示例。

import { Text, View, createAnimatedValue, effect, reduceMotion, signal } from "nsh";
import { DemoBlock, StyledButton, T } from "../../../shared/components/src/kit/kit";
import { space, text } from "../../../shared/components/src/kit/tokens";
import { FlameBurn, ParticleDissolve } from "../../../shared/components/src/kit/kit-dissolve";

function SampleCard(props: { title: string; subtitle: string; accent: string }) {
	return (
		<View
			style={{
				width: 300,
				padding: 18,
				borderRadius: 20,
				backgroundColor: T.surface,
				borderWidth: 1,
				borderColor: T.border,
				gap: 6,
				boxShadow: "0 6px 20px -6px rgba(0,0,0,0.08)",
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: props.accent }} />
				<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
					{props.title}
				</Text>
			</View>
			<Text style={{ fontSize: text.xs.size, lineHeight: 18, color: T.muted }}>
				{props.subtitle}
			</Text>
		</View>
	);
}

export function DissolveDemo() {
	const particleActive = signal(false);
	const particleProgress = createAnimatedValue(0);
	const flameActive = signal(false);
	const flameProgress = createAnimatedValue(0);

	let timers: ReturnType<typeof setTimeout>[] = [];
	const clearTimers = () => {
		for (const t of timers) clearTimeout(t);
		timers = [];
	};
	effect(() => () => clearTimers());

	const runParticle = () => {
		particleActive.set(true);
		particleProgress.set(0);
		const dur = reduceMotion() ? 220 : 1100;
		void particleProgress.timing(1, { duration: dur, easing: "linear" });
		timers.push(
			setTimeout(() => {
				particleActive.set(false);
				particleProgress.set(0);
			}, dur + 400),
		);
	};

	const runFlame = () => {
		flameActive.set(true);
		flameProgress.set(0);
		const dur = reduceMotion() ? 220 : 1200;
		void flameProgress.timing(1, { duration: dur, easing: "linear" });
		timers.push(
			setTimeout(() => {
				flameActive.set(false);
				flameProgress.set(0);
			}, dur + 400),
		);
	};

	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="ParticleDissolve 粒子消散">
				<View style={{ gap: space.x3, alignItems: "flex-start" }}>
					<ParticleDissolve active={particleActive} progress={particleProgress}>
						<SampleCard
							title="引导阶段完成"
							subtitle="点击下方按钮触发 WGSL 粒子上浮消散效果，播完自动复位。"
							accent="#0485F7"
						/>
					</ParticleDissolve>
					<StyledButton
						label="触发粒子消散"
						variant={1}
						size="sm"
						onPress={runParticle}
					/>
				</View>
			</DemoBlock>

			<DemoBlock title="FlameBurn 火焰焚烧消散">
				<View style={{ gap: space.x3, alignItems: "flex-start" }}>
					<FlameBurn active={flameActive} progress={flameProgress}>
						<SampleCard
							title="清空旧阶段"
							subtitle="自下而上点燃、焦化并化作火焰与火星燃尽，播完自动复位。"
							accent="#F97316"
						/>
					</FlameBurn>
					<StyledButton
						label="触发火焰消散"
						variant={1}
						size="sm"
						onPress={runFlame}
					/>
				</View>
			</DemoBlock>
		</View>
	);
}

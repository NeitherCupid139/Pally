// WaterCard —— 饮水卡：由 RingCard 环形进度原型派生。
//
// 数据由调用方给（任务结果里的 ```water 围栏，见 `shared/ui/src/card-directive.ts`）：
// 体重与每杯的量来自用户原话；**推荐量 / 合计 / 剩余不进围栏**——本组件在渲染时算。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";

export interface WaterCup {
	name: string;
	ml: number;
	at?: string;
}

export interface WaterCardProps {
	title?: string;
	weightKg: number;
	cups: WaterCup[];
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export const WATER_ML_PER_KG = 30;

export interface WaterReport {
	recommendMl: number;
	totalMl: number;
	remainingMl: number;
	percent: number;
	done: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 饮水推算（纯函数）：推荐量、合计、剩余与完成度。 */
export function waterReport(weightKg: number, cups: WaterCup[]): WaterReport | null {
	if (!(weightKg > 0) || !Array.isArray(cups) || cups.length === 0) return null;
	let totalMl = 0;
	for (const cup of cups) {
		if (!cup || typeof cup.ml !== "number" || !(cup.ml > 0)) return null;
		totalMl += cup.ml;
	}
	const recommendMl = Math.round(weightKg * WATER_ML_PER_KG);
	return {
		recommendMl,
		totalMl,
		remainingMl: Math.max(0, recommendMl - totalMl),
		percent: round1(Math.min((totalMl / recommendMl) * 100, 999.9)),
		done: totalMl >= recommendMl,
	};
}

export function WaterCard(props: WaterCardProps) {
	const r = waterReport(props.weightKg, props.cups);
	const done = r?.done ?? false;
	const accent = done ? "#16A34A" : "#0EA5E9";

	return (
		<RingCard
			testID={props.testID ?? "water-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "今天喝水"}
			badgeText={done ? "已达标" : `${r?.percent ?? 0}%`}
			badgeColor={accent}
			centerValue={`${r?.totalMl ?? 0}`}
			centerLabel={`/ ${r?.recommendMl ?? 0} ml`}
			total={r?.recommendMl ?? 1}
			note={props.note ?? `${props.weightKg} kg × ${WATER_ML_PER_KG} ml 推荐参考`}
			accessibilityLabel={`今天已喝水 ${r?.totalMl ?? 0} 毫升，推荐 ${r?.recommendMl ?? 0} 毫升，${done ? "已达标" : `还差 ${r?.remainingMl ?? 0} 毫升`}`}
			slices={[
				{
					label: done ? "已超目标" : "已喝",
					value: r?.totalMl ?? 0,
					color: accent,
					display: `${r?.totalMl ?? 0} ml`,
					sub: `共 ${props.cups.length} 杯`,
				},
				{
					label: done ? "超出" : "还差",
					value: 0,
					color: "#94A3B8",
					display: r ? (done ? `+${r.totalMl - r.recommendMl} ml` : `${r.remainingMl} ml`) : "0 ml",
					sub: `目标 ${r?.recommendMl ?? 0} ml`,
				},
				{
					label: "最近一次",
					value: 0,
					color: "#38BDF8",
					display: props.cups[props.cups.length - 1]
						? `${props.cups[props.cups.length - 1]!.ml} ml`
						: "—",
					sub: props.cups[props.cups.length - 1]?.at ?? props.cups[props.cups.length - 1]?.name,
				},
			]}
		/>
	);
}

// CronCard —— Cron 表达式卡：5 字段解析 + 未来触发时刻由界面推算。
//
// 数据由调用方给（任务结果里的 ```cron 围栏，见 `shared/ui/src/card-directive.ts`）：
// 表达式与说明是生成型内容（同代码片段先例）；**下次触发时间不进围栏**——
// 由本组件按本机时区确定性推算（快进法：月 / 日 / 时 / 分逐级跳），模型不写。
// 解析失败整卡拒绝（解析层用同一个 parseCronExpr 校验，同倒数日的日历日先例）。
// 语义按 Vixie cron：域为 分 时 日 月 周；dom 与 dow 都被限定时取并集；dow 的 7 视作 0。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface CronFields {
	min: Set<number>;
	hour: Set<number>;
	dom: Set<number>;
	mon: Set<number>;
	dow: Set<number>;
	/** dom / dow 是否被限定（`*` 与 `?` 视作不限定）。 */
	domRestricted: boolean;
	dowRestricted: boolean;
}

const FIELD_RANGES: [number, number][] = [
	[0, 59], // 分
	[0, 23], // 时
	[1, 31], // 日
	[1, 12], // 月
	[0, 7], // 周（7 视作 0）
];

/** 单域解析：星号 / 问号 / 单值 / 区间 / 区间加步进 / 整域加步进，逗号分隔多段。 */
function parseField(raw: string, min: number, max: number, isDow: boolean): Set<number> | null {
	const out = new Set<number>();
	for (const part of raw.split(",")) {
		if (part === "") return null;
		let body = part;
		let step = 1;
		const slash = body.indexOf("/");
		if (slash >= 0) {
			const stepStr = body.slice(slash + 1);
			if (!/^\d+$/.test(stepStr) || Number(stepStr) === 0) return null;
			step = Number(stepStr);
			body = body.slice(0, slash);
		}
		let lo: number;
		let hi: number;
		if (body === "*" || body === "?") {
			lo = min;
			hi = max;
		} else if (/^\d+$/.test(body)) {
			lo = hi = Number(body);
		} else {
			const dash = body.indexOf("-");
			if (dash <= 0 || dash === body.length - 1) return null;
			const a = body.slice(0, dash);
			const b = body.slice(dash + 1);
			if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) return null;
			lo = Number(a);
			hi = Number(b);
		}
		if (lo < min || hi > max || lo > hi) return null;
		if (slash < 0 && body !== "*" && body !== "?") {
			for (let v = lo; v <= hi; v++) out.add(v);
		} else {
			for (let v = lo; v <= hi; v += step) out.add(v);
		}
	}
	if (out.size === 0) return null;
	if (isDow && out.delete(7)) out.add(0);
	return out;
}

/** 解析 5 字段 cron 表达式；不合法返回 null（整卡拒绝）。 */
export function parseCronExpr(expr: string): CronFields | null {
	const parts = expr.trim().split(/\s+/);
	if (parts.length !== 5) return null;
	const fields: Set<number>[] = [];
	for (let i = 0; i < 5; i++) {
		const [min, max] = FIELD_RANGES[i]!;
		const parsed = parseField(parts[i]!, min, max, i === 4);
		if (!parsed) return null;
		fields.push(parsed);
	}
	return {
		min: fields[0]!,
		hour: fields[1]!,
		dom: fields[2]!,
		mon: fields[3]!,
		dow: fields[4]!,
		domRestricted: parts[2] !== "*" && parts[2] !== "?",
		dowRestricted: parts[4] !== "*" && parts[4] !== "?",
	};
}

/** 某时刻的「日」域是否命中（Vixie 语义：dom 与 dow 都限定时取并集）。 */
function dayMatches(f: CronFields, t: Date): boolean {
	const domOk = f.dom.has(t.getDate());
	const dowOk = f.dow.has(t.getDay());
	return f.domRestricted && f.dowRestricted
		? domOk || dowOk
		: f.domRestricted
			? domOk
			: f.dowRestricted
				? dowOk
				: true;
}

/** 未来 count 次触发时刻（含 from 之后；本机时区、分钟精度）。
 *  快进法：月不命中跳下月 1 日、日不命中跳次日、时不命中跳整点、
 *  分不命中跳下一分钟。horizonYears 内找不到就提前收尾（如 2 月 30 日）。 */
export function cronNextRuns(f: CronFields, from: Date, count: number, horizonYears = 8): Date[] {
	const out: Date[] = [];
	const end = from.getTime() + horizonYears * 366 * 86_400_000;
	let t = new Date(from.getFullYear(), from.getMonth(), from.getDate(), from.getHours(), from.getMinutes() + 1);
	while (out.length < count && t.getTime() <= end) {
		if (!f.mon.has(t.getMonth() + 1)) {
			t = new Date(t.getFullYear(), t.getMonth() + 1, 1);
			continue;
		}
		if (!dayMatches(f, t)) {
			t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
			continue;
		}
		if (!f.hour.has(t.getHours())) {
			t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours() + 1);
			continue;
		}
		if (!f.min.has(t.getMinutes())) {
			t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes() + 1);
			continue;
		}
		out.push(new Date(t));
		t = new Date(t.getFullYear(), t.getMonth(), t.getDate(), t.getHours(), t.getMinutes() + 1);
	}
	return out;
}

const pad2 = (n: number) => `${n < 10 ? "0" : ""}${n}`;

/** 触发时刻的紧凑形态（「11-18 09:30」）。 */
export function cronRunLabel(t: Date): string {
	return `${pad2(t.getMonth() + 1)}-${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
}

const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export interface CronCardProps {
	/** 5 字段表达式（解析层保证合法）。 */
	expr: string;
	/** 一句话人话描述（「工作日早上 9 点半」）。 */
	desc?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export function CronCard(props: CronCardProps) {
	// 解析层已保证 expr 合法；这里再走一次同一解析拿到域集合（防御式）。
	const fields = parseCronExpr(props.expr);
	// 渲染那一瞬的快照基准。
	const now = new Date();
	const runs = fields ? cronNextRuns(fields, now, 5) : [];
	return (
		<View
			testID={props.testID ?? "cron-card"}
			role="group"
			accessibilityLabel={`Cron ${props.expr}${props.desc ? `，${props.desc}` : ""}`}
			style={{
				...widgetFrameStyle(props.size, props.width),
				maxWidth: "100%",
				borderRadius: 24,
				overflow: "hidden",
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：表达式 + 说明 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="timer" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text
						accessibilityLabel="Cron 表达式"
						style={{ fontSize: 14.5, lineHeight: 20, fontWeight: "700", fontVariant: ["tabular-nums"], color: T.foreground, numberOfLines: 1 }}
					>
						{props.expr}
					</Text>
					<If when={!!props.desc}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.desc}</Text>
					</If>
				</View>
			</View>

			{/* 域拆解：分 时 日 月 周 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				{[
					["分", props.expr.trim().split(/\s+/)[0] ?? ""],
					["时", props.expr.trim().split(/\s+/)[1] ?? ""],
					["日", props.expr.trim().split(/\s+/)[2] ?? ""],
					["月", props.expr.trim().split(/\s+/)[3] ?? ""],
					["周", props.expr.trim().split(/\s+/)[4] ?? ""],
				].map(([label, raw]) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<View style={{ width: 26, height: 18, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: T.surfaceSecondary }}>
							<Text style={{ fontSize: 10, lineHeight: 13, color: T.muted }}>{label}</Text>
						</View>
						<Text style={{ fontSize: 12, lineHeight: 17, fontVariant: ["tabular-nums"], color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{raw}
						</Text>
					</View>
				))}
			</View>

			{/* 下次触发：界面推算，最多 5 次 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
					{`接下来${runs.length > 0 ? ` ${runs.length}` : ""} 次（本机时区）`}
				</Text>
				<If when={runs.length === 0}>
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>未来 8 年内没有触发时刻（检查「日 × 月」组合，比如 2 月 30 日）。</Text>
				</If>
				{runs.map((t, i) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, width: 34 }}>{`${i + 1}.`}</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.foreground, flex: 1, minWidth: 0 }}>
							{`${cronRunLabel(t)} ${WEEKDAY[t.getDay()]!}`}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="timer" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

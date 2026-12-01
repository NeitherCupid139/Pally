// CronCard —— Cron 表达式卡：由 ScheduleCard 分组日程原型派生（触发排期 + 五字段拆解切换）。
//
// 数据由调用方给（任务结果里的 ```cron 围栏，见 `shared/ui/src/card-directive.ts`）：
// 表达式与说明进围栏；**下次触发时间不进围栏**——由本组件按 Vixie cron 语义推算。

import { ScheduleCard } from "./kit-schedule";
import type { WidgetSizeInput } from "./kit-widget";

export interface CronFields {
	min: Set<number>;
	hour: Set<number>;
	dom: Set<number>;
	mon: Set<number>;
	dow: Set<number>;
	domRestricted: boolean;
	dowRestricted: boolean;
}

const FIELD_RANGES: [number, number][] = [
	[0, 59],
	[0, 23],
	[1, 31],
	[1, 12],
	[0, 7],
];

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

export function cronRunLabel(t: Date): string {
	return `${pad2(t.getMonth() + 1)}-${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
}

const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export interface CronCardProps {
	expr: string;
	desc?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export function CronCard(props: CronCardProps) {
	const fields = parseCronExpr(props.expr);
	const runs = fields ? cronNextRuns(fields, new Date(), 5) : [];
	const parts = props.expr.trim().split(/\s+/);
	const fieldDefs = [
		["分钟", "0–59", parts[0] ?? "*"],
		["小时", "0–23", parts[1] ?? "*"],
		["日期", "1–31", parts[2] ?? "*"],
		["月份", "1–12", parts[3] ?? "*"],
		["星期", "0–6", parts[4] ?? "*"],
	];

	return (
		<ScheduleCard
			testID={props.testID ?? "cron-card"}
			size={props.size}
			width={props.width}
			title={props.desc ?? "Cron 调度"}
			subtitle={props.expr}
			note={props.note ?? `表达式 ${props.expr} · 本机时区推算`}
			accessibilityLabel={`Cron ${props.expr}${props.desc ? `，${props.desc}` : ""}`}
			groups={[
				{
					tab: "触发时刻",
					meta: `${props.expr} · 最近 ${runs.length} 次`,
					items: runs.map((t, i) => ({
						title: cronRunLabel(t),
						subtitle: i === 0 ? "下一次触发" : `第 ${i + 1} 次触发`,
						trailing: WEEKDAY[t.getDay()]!,
						color: i === 0 ? "#6366F1" : "#0EA5E9",
					})),
				},
				{
					tab: "五域拆解",
					meta: props.expr,
					items: fieldDefs.map(([name, range, raw]) => ({
						title: name!,
						subtitle: `范围 ${range}`,
						trailing: raw!,
						color: raw !== "*" && raw !== "?" ? "#6366F1" : "#71717A",
						done: raw === "*" || raw === "?",
					})),
				},
			]}
		/>
	);
}

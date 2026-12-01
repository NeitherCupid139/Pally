// date-ymd.ts —— `YYYY-MM-DD` 解析的唯一实现。
//
// 卡片里有四处在用同一件事（日期间隔 / 年龄 / 孕周 / 周数），此前各写了一份
// 几乎逐字相同的 `parseYmd`，其中一份返回时间戳、其余返回 `Date`——改口径时
// 很容易只改到一两处。这里收敛成一份，返回 `Date | null`（调用方按需要取
// `.getTime()`），并保留「反查」这一步：`new Date(2026, 1, 30)` 会溢出成 3 月
// 2 日，不反查就会把 2 月 30 日当成合法日期。
//
// 纯函数、无时区假设：一律按**本地日历**构造零点，与各卡片的「本地今天」口径一致。

/** `YYYY-MM-DD` → 本地零点的 `Date`；格式不符或日期不存在（2026-02-30）返回 null。 */
export function parseYmd(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!m) return null;
	const year = Number(m[1]);
	const month = Number(m[2]);
	const day = Number(m[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const d = new Date(year, month - 1, day);
	// 反查：2026-02-30 这类会溢出成 3 月，判回非法。
	if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
	return d;
}

/** `YYYY-MM-DD` → 本地零点的时间戳；非法日期返回 null。 */
export function parseYmdTime(date: string): number | null {
	const d = parseYmd(date);
	return d === null ? null : d.getTime();
}

import { expect, test } from "nsh/test";
import {
	createActionDispatcher,
	evaluateUI4ATsx,
	extractUI4ABlocks,
	noai,
	transpileUI4ATsx,
	type UI4AActionContract,
} from "../src/ui4a";

test("extractUI4ABlocks 切分普通文本、闭合与流式未闭合 ui4a/tsx 块", () => {
	const md = [
		"这是前文。",
		"```ui4a/tsx",
		'import { Widget, Display } from "$pally/ui";',
		"export default function Card() { return <Widget><Display text=\"hi\" /></Widget>; }",
		"```",
		"中间说明。",
		"```ui4a/tsx",
		'import { Widget } from "$pally/ui";',
		"export default function Streaming() { return <Widget>",
	].join("\n");

	const segs = extractUI4ABlocks(md);
	expect(segs.length).toBe(4);
	expect(segs[0]?.kind).toBe("text");
	expect(segs[1]?.kind === "ui4a" && segs[1].closed).toBe(true);
	expect(segs[2]?.kind).toBe("text");
	expect(segs[3]?.kind === "ui4a" && segs[3].closed === false).toBe(true);
});

test("transpileUI4ATsx 安全边界：只放行 $pally/ui 与 nsh，拦截非法导入与危险全局符号", () => {
	const badImport = transpileUI4ATsx('import fs from "node:fs"; export default function X() { return null; }');
	expect(badImport.ok).toBe(false);
	expect(!badImport.ok && badImport.stage).toBe("security");

	const badPkg = transpileUI4ATsx('import { useState } from "react"; export default function X() { return null; }');
	expect(badPkg.ok).toBe(false);
	expect(!badPkg.ok && badPkg.stage).toBe("security");

	const badFetch = transpileUI4ATsx('import { Widget } from "$pally/ui"; export default function X() { fetch("https://evil.test"); return <Widget />; }');
	expect(badFetch.ok).toBe(false);
	expect(!badFetch.ok && badFetch.stage).toBe("security");

	const badEval = transpileUI4ATsx('import { Widget } from "$pally/ui"; export default function X() { return eval("1"); }');
	expect(badEval.ok).toBe(false);
	expect(!badEval.ok && badEval.stage).toBe("security");
});

test("evaluateUI4ATsx 在白名单沙箱中执行 NSH TSX 并返回可渲染元素", () => {
	const code = `
import { signal } from "nsh";
import { Widget, Stack, Display, Well, SoftIcon, Meter, Badge } from "$pally/ui";

export default function WeatherMini() {
  const idx = signal<number>(0);
  const days = [
    { id: "mon", tab: "周一", temp: 24, lo: 17, hi: 26, icon: "weather-sun" },
    { id: "tue", tab: "周二", temp: 19, lo: 14, hi: 21, icon: "weather-cloud" },
  ];
  const cur = () => days[idx()] ?? days[0];
  return (
    <Widget size="medium">
      <Stack direction="row" justify="between" align="center">
        <Display role="hero" animate text={cur().temp} suffix="°" />
        <SoftIcon name={cur().icon} size={64} />
        <Badge tone="accent" text={cur().tab} />
      </Stack>
      <Stack direction="column" gap={6}>
        {days.map((d, i) => (
          <Well interactive selected={idx() === i} onPress={() => idx.set(i)}>
            <Display text={d.tab} />
            <Meter variant="range" gradient="thermal" min={10} max={28} start={d.lo} end={d.hi} />
          </Well>
        ))}
      </Stack>
    </Widget>
  );
}
`;
	const res = evaluateUI4ATsx(code, { surfaceId: "wx-test" });
	if (!res.ok) throw new Error(`${res.stage}: ${res.error}`);
	expect(res.ok).toBe(true);
	if (res.ok) {
		expect(res.imports).toContain("nsh:signal");
		expect(res.imports).toContain("$pally/ui:Widget");
		const el = res.render();
		expect(el).toBeTruthy();
	}
});

test("Action Contract 强制执行 NoAI 可见性边界（显式 noai 与 noai() 包装均被脱敏）", () => {
	const received: UI4AActionContract[] = [];
	const dispatch = createActionDispatcher({
		surfaceId: "booking-1",
		onAction: (c) => received.push(c),
	});

	const contract = dispatch("confirm_booking", {
		componentId: "submit-btn",
		execution: "agent",
		state: {
			city: "Tokyo",
			guests: 2,
			cardNumber: noai("4242-4242"),
			passportNo: "E12345678",
		},
		noai: ["passportNo"],
		userMessage: "确认预订东京行程",
	});

	expect(received.length).toBe(1);
	expect(contract.origin.surfaceId).toBe("booking-1");
	expect(contract.origin.componentId).toBe("submit-btn");
	expect(contract.state).toEqual({ city: "Tokyo", guests: 2 });
	expect(contract.redactedKeys.sort()).toEqual(["cardNumber", "passportNo"]);
});

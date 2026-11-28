// UI4AStudio —— UI4A-NSH（Component-Native Generative UI Harness）实时演示页。
//
// 模型直接输出标准 NSH TSX（import + component + state + action），
// 运行时强制校验 `$pally/ui` / `nsh` 白名单与 Action Contract（含 NoAI 边界），
// 无需 A2UI JSON 套壳与专属拟物卡片。

import { Scroll, Text, View, signal } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { WIDGET_CARD_SHADOW, WIDGET_NUM } from "../../../shared/components/src/kit/kit-widget";
import { UI4ASurface, type UI4AActionContract } from "../../../shared/ui/src/ui4a";

interface UI4APreset {
	id: string;
	label: string;
	tag: string;
	code: string;
}

const PRESETS: UI4APreset[] = [
	{
		id: "ui4a-weather",
		label: "天气 · UI4A",
		tag: "NSH TSX + signal + SoftIcon + Meter(range) · 零专属拟物卡",
		code: `import { signal } from "nsh";
import { Widget, Split, Stack, Well, Display, Badge, SoftIcon, Meter } from "$pally/ui";

export default function WeatherWidget() {
  const active = signal(0);
  const days = [
    { tab: "周一", cond: "晴朗", temp: 24, lo: 17, hi: 26, icon: "weather-sun" },
    { tab: "周二", cond: "多云", temp: 19, lo: 14, hi: 21, icon: "weather-cloud" },
    { tab: "周三", cond: "小雨", temp: 16, lo: 12, hi: 18, icon: "weather-rain" },
    { tab: "周四", cond: "雷阵雨", temp: 15, lo: 11, hi: 17, icon: "weather-storm" },
  ];
  const cur = () => days[active()] ?? days[0];

  return (
    <Widget size="medium">
      <Split ratio={0.48}>
        <Stack direction="column" justify="between" gap={10}>
          <Stack direction="row" justify="between" align="center">
            <Display role="title" text="旧金山" />
            <Badge tone="accent" text={cur().cond} />
          </Stack>
          <Stack direction="row" justify="between" align="center">
            <Stack direction="column" gap={2}>
              <Display role="hero" animate text={cur().temp} suffix="°" />
              <Display role="caption" text={"最高 " + cur().hi + "° · 最低 " + cur().lo + "°"} />
            </Stack>
            <SoftIcon name={cur().icon} size={64} />
          </Stack>
          <Well direction="row" justify="between" padding={10}>
            <Stack align="center" gap={2}><Display role="caption" text="体感" /><Display text="23°" /></Stack>
            <Stack align="center" gap={2}><Display role="caption" text="湿度" /><Display text="54%" /></Stack>
            <Stack align="center" gap={2}><Display role="caption" text="风速" /><Display text="14 km/h" /></Stack>
          </Well>
        </Stack>
        <Stack direction="column" gap={6}>
          {days.map((d, i) => (
            <Well
              direction="row"
              align="center"
              gap={10}
              padding={10}
              radius={12}
              tone="surface"
              interactive
              selected={active() === i}
              onPress={() => active.set(i)}
            >
              <Display text={d.tab} />
              <SoftIcon name={d.icon} size={22} />
              <Display role="caption" text={d.lo} suffix="°" />
              <Meter variant="range" gradient="thermal" min={10} max={28} start={d.lo} end={d.hi} />
              <Display text={d.hi} suffix="°" />
            </Well>
          ))}
        </Stack>
      </Split>
    </Widget>
  );
}`,
	},
	{
		id: "ui4a-heart",
		label: "心率 · UI4A",
		tag: "NSH TSX + signal + Display(hero, animate) + Spark(pulse)",
		code: `import { signal } from "nsh";
import { Widget, Split, Stack, Well, Display, Badge, Spark, Tabs } from "$pally/ui";

export default function HeartWidget() {
  const mode = signal(0);
  const modes = [
    {
      label: "静息", zone: "正常区间", bpm: 68, cur: "68 bpm", avg: "64 bpm", max: "76 bpm",
      note: "静息心率平稳，恢复状态良好",
      wave: [0.5, 0.5, 0.52, 0.48, 0.5, 0.58, 0.5, 0.42, 0.92, 0.16, 0.6, 0.5, 0.55, 0.5, 0.5, 0.52, 0.48, 0.5, 0.58, 0.5, 0.42, 0.9, 0.18, 0.58, 0.5],
    },
    {
      label: "活动", zone: "有氧燃脂", bpm: 132, cur: "132 bpm", avg: "126 bpm", max: "148 bpm",
      note: "处于高效有氧区间，建议保持配速",
      wave: [0.5, 0.56, 0.44, 0.96, 0.12, 0.66, 0.5, 0.58, 0.42, 0.94, 0.14, 0.64, 0.5, 0.58, 0.42, 0.95, 0.12, 0.66, 0.5, 0.56, 0.44, 0.92, 0.16, 0.62, 0.5],
    },
  ];
  const cur = () => modes[mode()] ?? modes[0];

  return (
    <Widget size="medium">
      <Split ratio={0.46}>
        <Stack direction="column" justify="between" gap={10}>
          <Stack direction="row" justify="between" align="center">
            <Display role="title" text="心率监测" />
            <Badge accent="#EC4A4A" text={cur().zone} />
          </Stack>
          <Display role="hero" animate accent="#EC4A4A" text={cur().bpm} unit="bpm" />
          <Well direction="row" justify="between" padding={10}>
            <Stack align="center" gap={2}><Display role="caption" text="当前" /><Display text={cur().cur} /></Stack>
            <Stack align="center" gap={2}><Display role="caption" text="平均" /><Display text={cur().avg} /></Stack>
            <Stack align="center" gap={2}><Display role="caption" text="峰值" /><Display text={cur().max} /></Stack>
          </Well>
        </Stack>
        <Stack direction="column" justify="between" gap={12}>
          <Tabs tabs={["静息", "活动"]} active={mode()} onChange={(i) => mode.set(i)} />
          <Well padding={12}>
            <Spark variant="pulse" accent="#EC4A4A" height={96} points={cur().wave} />
          </Well>
          <Display role="caption" text={cur().note} />
        </Stack>
      </Split>
    </Widget>
  );
}`,
	},
	{
		id: "ui4a-compare",
		label: "规格对比 · Action",
		tag: "NSH TSX + Well 选中态 + 结构化 Action Contract",
		code: `import { signal } from "nsh";
import { Widget, Stack, Well, Display, Badge, Button, action } from "$pally/ui";

export default function PlanCompare() {
  const picked = signal(1);
  const plans = [
    { id: "lite", name: "轻量入门", price: "¥68/月", spec: "2C · 4G · 5 Mbps", summary: "适合个人博客与轻量测试环境" },
    { id: "balanced", name: "均衡主力", price: "¥149/月", spec: "4C · 8G · 10 Mbps", summary: "综合单核成本与带宽表现，推荐均衡主力" },
    { id: "pro", name: "高配计算", price: "¥320/月", spec: "8C · 16G · 20 Mbps", summary: "面向高并发服务与多模型推理负载" },
  ];
  const cur = () => plans[picked()] ?? plans[1];

  return (
    <Widget size="medium" gap={14}>
      <Stack direction="row" justify="between" align="center">
        <Display role="title" text="云主机规格对比" />
        <Badge tone="accent" text={"已选：" + cur().name} />
      </Stack>
      <Stack direction="row" gap={10}>
        {plans.map((p, i) => (
          <Well flex={1} gap={6} padding={14} radius={16} interactive selected={picked() === i} onPress={() => picked.set(i)}>
            <Display role="title" text={p.name} />
            <Display tone="accent" text={p.price} />
            <Display role="caption" text={p.spec} />
          </Well>
        ))}
      </Stack>
      <Well direction="row" justify="between" align="center" padding={12}>
        <Display role="caption" text={cur().summary} />
        <Button
          variant="primary"
          label="确认规格"
          onPress={() => action("select_plan", { componentId: "confirm-plan", state: { planId: cur().id, price: cur().price } })}
        />
      </Well>
    </Widget>
  );
}`,
	},
	{
		id: "ui4a-noai-form",
		label: "表单 · NoAI 边界",
		tag: "Action Contract + noai 敏感字段自动脱敏",
		code: `import { signal } from "nsh";
import { Widget, Stack, Well, Display, Input, Checkbox, Button, action, noai } from "$pally/ui";

export default function BookingForm() {
  const city = signal("东京");
  const token = signal("sk-live-secret-4242");
  const notify = signal(true);

  return (
    <Widget size="medium" gap={12}>
      <Display role="title" text="行程确认（NoAI 边界演示）" />
      <Stack direction="row" gap={12}>
        <Stack flex={1} gap={6}>
          <Display role="caption" text="目的地（可发送给模型）" />
          <Input value={city()} onChange={(v) => city.set(v)} placeholder="输入城市" />
        </Stack>
        <Stack flex={1} gap={6}>
          <Display role="caption" text="私有凭证（NoAI：仅留本机）" />
          <Input value={token()} onChange={(v) => token.set(v)} placeholder="敏感字段" />
        </Stack>
      </Stack>
      <Checkbox selected={notify()} onToggle={() => notify.set(!notify())} label="确认后同步写入本地日程" />
      <Well direction="row" justify="between" align="center" padding={10}>
        <Display role="caption" text="点击提交查看 Action Contract 中的 redactedKeys" />
        <Button
          variant="primary"
          label="提交确认"
          onPress={() =>
            action("submit_trip", {
              componentId: "trip-submit",
              state: { city: city(), notify: notify(), credential: noai(token()) },
              userMessage: "确认预订 " + city(),
            })
          }
        />
      </Well>
    </Widget>
  );
}`,
	},
];

export function UI4AStudioDemo() {
	const activeIdx = signal(0);
	const lastContract = signal<UI4AActionContract | null>(null);
	const current = () => PRESETS[activeIdx()] ?? PRESETS[0]!;

	return (
		<View style={{ width: "100%", gap: 18 }}>
			<Tabs
				tabs={PRESETS.map((p) => p.label)}
				active={() => activeIdx()}
				onChange={(i) => {
					activeIdx.set(i);
					lastContract.set(null);
				}}
				size="sm"
				label="UI4A 预设切换"
			/>

			<View style={{ gap: 10 }}>
				<View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
					<Text style={{ fontSize: 12, fontWeight: "600", color: T.muted }}>{() => current().tag}</Text>
					{() => {
						const c = lastContract();
						if (!c) return null;
						return (
							<View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: T.accentSoft }}>
								<Text style={{ fontSize: 11.5, fontWeight: "600", color: T.accent, ...WIDGET_NUM }}>
									{`Action: ${c.name} · state=${JSON.stringify(c.state)}${c.redactedKeys.length ? ` · NoAI已脱敏=[${c.redactedKeys.join(",")}]` : ""}`}
								</Text>
							</View>
						);
					}}
				</View>

				<UI4ASurface
					surfaceId={current().id}
					code={() => current().code}
					onAction={(c) => lastContract.set(c)}
				/>
			</View>

			<View
				style={{
					width: "100%",
					maxWidth: 620,
					padding: 16,
					borderRadius: 20,
					backgroundColor: T.surface,
					boxShadow: WIDGET_CARD_SHADOW,
					gap: 8,
				}}
			>
				<Text style={{ fontSize: 12, fontWeight: "600", color: T.muted }}>
					UI4A-NSH 源码（模型直接输出 ```ui4a/tsx，白名单注册表 $pally/ui + Action Contract）
				</Text>
				<Scroll style={{ maxHeight: 260 }}>
					<Text style={{ fontSize: 11.5, lineHeight: 17, fontFamily: "monospace", color: T.foreground }}>
						{() => current().code}
					</Text>
				</Scroll>
			</View>
		</View>
	);
}

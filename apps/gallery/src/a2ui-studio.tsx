// A2UIStudio —— A2UI (https://a2ui.org/) NSH 原生渲染器示例集。

import { Text, View, signal, type JSX } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { A2UISurface, type A2UIUserAction } from "../../../shared/ui/src/a2ui";

const A2UI_WEATHER_JSONL = [
	JSON.stringify({
		version: "v0.9",
		createSurface: {
			surfaceId: "weather-demo",
			catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
			theme: { primaryColor: "#0284C7" },
		},
	}),
	JSON.stringify({
		version: "v0.9",
		updateComponents: {
			surfaceId: "weather-demo",
			components: [
				{ id: "root", component: "Card", child: "mainCol" },
				{ id: "mainCol", component: "Column", children: ["headRow", "heroTemp", "div1", "forecastTitle", "dayList"] },
				{ id: "headRow", component: "Row", justify: "spaceBetween", align: "center", children: ["cityCol", "locIcon"] },
				{ id: "cityCol", component: "Column", children: ["cityTitle", "condCaption"] },
				{ id: "cityTitle", component: "Text", text: { "@path": "/city" }, variant: "h2" },
				{ id: "condCaption", component: "Text", text: { "@path": "/summary" }, variant: "caption" },
				{ id: "locIcon", component: "Icon", name: "locationOn" },
				{
					id: "heroTemp",
					component: "Text",
					text: { "@call": "formatString", args: { value: "${/temp}°C · 湿度 ${/humidity} · 风速 ${/wind}" } },
					variant: "h1",
				},
				{ id: "div1", component: "Divider" },
				{ id: "forecastTitle", component: "Text", text: "未来 4 日预报（动态 List 模板渲染）", variant: "caption" },
				{ id: "dayList", component: "List", direction: "vertical", children: { path: "/days", componentId: "dayRow" } },
				{ id: "dayRow", component: "Row", justify: "spaceBetween", align: "center", children: ["dayLabel", "dayCond", "dayTemp"] },
				{ id: "dayLabel", component: "Text", text: { "@path": "day" }, variant: "h4" },
				{ id: "dayCond", component: "Text", text: { "@path": "cond" }, variant: "caption" },
				{ id: "dayTemp", component: "Text", text: { "@path": "range" }, variant: "body" },
			],
		},
	}),
	JSON.stringify({
		version: "v0.9",
		updateDataModel: {
			surfaceId: "weather-demo",
			path: "/",
			value: {
				city: "大阪",
				summary: "晴间多云 · 体感舒适",
				temp: 19,
				humidity: "46%",
				wind: "11 km/h",
				days: [
					{ day: "今天", cond: "晴", range: "12° / 20°" },
					{ day: "明天", cond: "多云", range: "11° / 18°" },
					{ day: "周一", cond: "小雨", range: "10° / 15°" },
					{ day: "周二", cond: "晴", range: "9° / 17°" },
				],
			},
		},
	}),
].join("\n");

const A2UI_BOOKING_JSONL = [
	JSON.stringify({
		version: "1.0",
		createSurface: {
			surfaceId: "booking-demo",
			catalogId: "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
			theme: { primaryColor: "#0485F7" },
			components: [
				{ id: "root", component: "Card", child: "col" },
				{ id: "col", component: "Column", children: ["title", "subtitle", "tabs", "div", "footerRow"] },
				{ id: "title", component: "Text", text: "航班改签确认（A2UI v1.0 双向绑定）", variant: "h3" },
				{ id: "subtitle", component: "Text", text: "NH 960 · KIX → PVG · 表单实时写入 DataModel 并校验 @checks", variant: "caption" },
				{
					id: "tabs",
					component: "Tabs",
					tabs: [
						{ title: "座位与餐食", child: "prefCol" },
						{ title: "通知与时间", child: "notifyCol" },
					],
				},
				{ id: "prefCol", component: "Column", children: ["nameField", "seatPicker", "baggageSlider"] },
				{
					id: "nameField",
					component: "TextField",
					label: "乘机人姓名",
					value: { "@path": "/form/passenger" },
					placeholder: "请输入姓名",
					"@checks": [
						{
							condition: { "@call": "required", args: { value: { "@path": "/form/passenger" } } },
							message: "请填写乘机人姓名",
						},
					],
				},
				{
					id: "seatPicker",
					component: "ChoicePicker",
					label: "靠过道座位",
					variant: "mutuallyExclusive",
					displayStyle: "chips",
					value: { "@path": "/form/seat" },
					options: [
						{ label: "14C 主舱过道", value: "14C" },
						{ label: "9F 紧急出口", value: "9F" },
						{ label: "21D 后排过道", value: "21D" },
					],
				},
				{
					id: "baggageSlider",
					component: "Slider",
					label: "托运行李额度 (kg)",
					min: 10,
					max: 40,
					steps: 6,
					value: { "@path": "/form/baggageKg" },
				},
				{ id: "notifyCol", component: "Column", children: ["dateField", "smsCheck"] },
				{
					id: "dateField",
					component: "DateTimeInput",
					label: "改签出发日期",
					enableDate: true,
					enableTime: false,
					value: { "@path": "/form/date" },
				},
				{ id: "smsCheck", component: "CheckBox", label: "同步发送登机口变更提醒", value: { "@path": "/form/notify" } },
				{ id: "div", component: "Divider" },
				{ id: "footerRow", component: "Row", justify: "spaceBetween", align: "center", children: ["summaryText", "submitBtn"] },
				{
					id: "summaryText",
					component: "Text",
					text: { "@call": "formatString", args: { value: "座位 ${/form/seat} · 行李 ${/form/baggageKg}kg" } },
					variant: "caption",
				},
				{
					id: "submitBtn",
					component: "Button",
					variant: "primary",
					child: "submitLabel",
					action: {
						event: {
							name: "confirm_rebooking",
							context: {
								passenger: { "@path": "/form/passenger" },
								seat: { "@path": "/form/seat" },
								baggageKg: { "@path": "/form/baggageKg" },
								date: { "@path": "/form/date" },
								notify: { "@path": "/form/notify" },
							},
						},
					},
				},
				{ id: "submitLabel", component: "Text", text: "确认改签" },
			],
			dataModel: {
				form: {
					passenger: "Alex",
					seat: ["14C"],
					baggageKg: 20,
					date: "2026-12-01",
					notify: true,
				},
			},
		},
	}),
].join("\n");

const A2UI_V08_JSONL = [
	JSON.stringify({
		surfaceUpdate: {
			surfaceId: "legacy-v08",
			components: [
				{ id: "root", component: { Card: { child: "col" } } },
				{ id: "col", component: { Column: { children: { explicitList: ["h1", "body", "btn"] } } } },
				{ id: "h1", component: { Text: { text: { literalString: "A2UI v0.8 兼容模式" }, usageHint: "h3" } } },
				{ id: "body", component: { Text: { text: { path: "/note" }, usageHint: "body" } } },
				{ id: "btn", component: { Button: { child: "btnText", primary: true, action: { name: "ack_v08", context: [{ key: "version", value: { literalString: "0.8" } }] } } } },
				{ id: "btnText", component: { Text: { text: { literalString: "触发 v0.8 Action" } } } },
			],
		},
	}),
	JSON.stringify({
		dataModelUpdate: {
			surfaceId: "legacy-v08",
			contents: [{ key: "note", valueString: "渲染器自动兼容 v0.8 的 surfaceUpdate / dataModelUpdate / beginRendering 消息格式。" }],
		},
	}),
	JSON.stringify({
		beginRendering: { surfaceId: "legacy-v08", root: "root" },
	}),
].join("\n");

function A2UIDemoShell(props: { id: string; payload: string }): JSX.Element {
	const lastAction = signal<A2UIUserAction | null>(null);
	return (
		<View style={{ width: "100%", maxWidth: 640, gap: 12 }}>
			<A2UISurface
				surfaceId={props.id}
				payload={props.payload}
				onAction={(act) => lastAction.set(act)}
			/>
			<If when={!!lastAction()}>
				<View
					style={{
						padding: 12,
						borderRadius: 14,
						backgroundColor: T.hoverTint,
						borderWidth: 1,
						borderColor: T.surfaceSeparator,
						gap: 4,
					}}
				>
					<Text style={{ fontSize: 11.5, fontWeight: "600", color: T.muted }}>
						已派发 A2UI userAction：
					</Text>
					<Text style={{ fontFamily: "monospace", fontSize: 11.5, color: T.foreground }}>
						{JSON.stringify(lastAction(), null, 2)}
					</Text>
				</View>
			</If>
		</View>
	);
}

export function A2UIWeatherDemo(): JSX.Element {
	return <A2UIDemoShell id="a2ui-weather" payload={A2UI_WEATHER_JSONL} />;
}

export function A2UIBookingDemo(): JSX.Element {
	return <A2UIDemoShell id="a2ui-booking" payload={A2UI_BOOKING_JSONL} />;
}

export function A2UIV08Demo(): JSX.Element {
	return <A2UIDemoShell id="a2ui-v08" payload={A2UI_V08_JSONL} />;
}

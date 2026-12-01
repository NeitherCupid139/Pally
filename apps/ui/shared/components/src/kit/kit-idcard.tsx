// IdCardCard —— 身份证解析卡：18 位号码 → 校验位验证、出生日期、性别、省份。
//
// 数据由调用方给（任务结果里的 ```idcard 围栏，见 `shared/ui/src/card-directive.ts`）：
// 号码来自用户原话；**校验结论 / 出生日期 / 性别 / 省份不进围栏**——本组件按
// GB 11643-1999 的 MOD 11-2 校验位算法与内置省码表推算，模型不写「四川」。
// 号码在卡片上打码展示（只露前 6 与后 4，出生日期段掩去），完整号码不出卡。
//
// 口径：校验位 = Σ(系数ᵢ × 数字ᵢ) mod 11 → 查表（1 0 X 9 8 7 6 5 4 3 2）；
// 省份取前两位（内置 34 省码）；地址码日期段是 8 位出生日期（YYYYMMDD），
// 顺序码第 17 位奇数男 / 偶数女；15 位旧证不支持（缺校验位也无法推出生年）。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

/** 省级行政区代码（GB/T 2260 前两位）。 */
export const IDCARD_PROVINCES: Record<string, string> = {
	"11": "北京", "12": "天津", "13": "河北", "14": "山西", "15": "内蒙古",
	"21": "辽宁", "22": "吉林", "23": "黑龙江",
	"31": "上海", "32": "江苏", "33": "浙江", "34": "安徽", "35": "福建", "36": "江西", "37": "山东",
	"41": "河南", "42": "湖北", "43": "湖南", "44": "广东", "45": "广西", "46": "海南",
	"50": "重庆", "51": "四川", "52": "贵州", "53": "云南", "54": "西藏",
	"61": "陕西", "62": "甘肃", "63": "青海", "64": "宁夏", "65": "新疆",
	"71": "台湾", "81": "香港", "82": "澳门",
};

/** 校验位权重（GB 11643-1999）。 */
const WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
/** 余数 → 校验码。 */
const CHECK_CODES = ["1", "0", "X", "9", "8", "7", "6", "5", "4", "3", "2"];

export interface IdCardReport {
	/** 打码号码（前 6 + **** + 出生段掩去 + 后 4；「330102 ******** 123X」）。 */
	masked: string;
	/** 校验位是否正确。 */
	checkOk: boolean;
	/** 应有的校验位（错时对照用）。 */
	expectedCheck: string;
	/** 出生日期 `YYYY-MM-DD`（地址码日期段）。 */
	birth: string;
	/** 性别（「男」/「女」）。 */
	gender: string;
	/** 省份（「浙江」；未知码给 null）。 */
	province: string | null;
}

/** 身份证解析（纯函数，复制文本与测试共用）。号码非法（长度 / 字符 / 日期）返回 null；校验位错不算非法——结论里如实给出。 */
export function idCardReport(id: string): IdCardReport | null {
	if (typeof id !== "string") return null;
	const trimmed = id.trim().toUpperCase();
	if (!/^\d{17}[\dX]$/.test(trimmed)) return null;
	const digits = trimmed.slice(0, 17);
	// 校验位：Σ(权重 × 数字) mod 11 → 查表。
	let sum = 0;
	for (let i = 0; i < 17; i++) sum += WEIGHTS[i] * Number(digits[i]);
	const expectedCheck = CHECK_CODES[sum % 11];
	const checkOk = trimmed[17] === expectedCheck;
	// 地址码日期段必须是真实日历日（1900 年后）。
	const y = Number(digits.slice(6, 10));
	const mo = Number(digits.slice(10, 12));
	const d = Number(digits.slice(12, 14));
	if (y < 1900 || y > new Date().getFullYear() || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
	const birthDate = new Date(y, mo - 1, d);
	if (birthDate.getFullYear() !== y || birthDate.getMonth() !== mo - 1 || birthDate.getDate() !== d) return null;
	const province = IDCARD_PROVINCES[digits.slice(0, 2)] ?? null;
	const gender = Number(digits[16]) % 2 === 1 ? "男" : "女";
	const birth = `${digits.slice(6, 10)}-${digits.slice(10, 12)}-${digits.slice(12, 14)}`;
	const masked = `${trimmed.slice(0, 6)} **** **** ${trimmed.slice(14)}`;
	return { masked, checkOk, expectedCheck, birth, gender, province };
}

const OK_GREEN = "#16A34A";
const ERR_RED = "#EC4A4A";

export function IdCardCard(props: {
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	id: string;
	title?: string;
}) {
	const medium = isMediumWidget(props.size);
	const r = idCardReport(props.id);
	const ok = r?.checkOk ?? false;
	const statusHex = ok ? OK_GREEN : ERR_RED;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.1);

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "身份证解析"}
			</Text>
			<If when={!!r}>
				<View
					style={{
						paddingHorizontal: 8,
						paddingVertical: 3,
						borderRadius: 999,
						backgroundColor: widgetAlpha(statusHex, tintAlpha()),
						flexShrink: 0,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: statusHex }}>
						{ok ? "校验通过" : "校验不符"}
					</Text>
				</View>
			</If>
		</View>
	);

	const maskedBadge = (
		<View
			style={{
				borderRadius: 12,
				paddingVertical: medium ? 12 : 10,
				paddingLeft: 10,
				paddingRight: 12,
				backgroundColor: T.hoverTint,
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
			}}
		>
			<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: statusHex }} />
			<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
				<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>
					脱敏号码 · 完整号不出卡
				</Text>
				<Text
					style={{
						...WIDGET_NUM,
						fontSize: medium ? 15 : 14,
						lineHeight: 20,
						fontWeight: "600",
						letterSpacing: 0.4,
						color: T.foreground,
						numberOfLines: 1,
					}}
					adjustsFontSizeToFit
				>
					{r?.masked ?? props.id}
				</Text>
			</View>
		</View>
	);

	const fields: [string, string, boolean][] = [
		["出生日期", r?.birth ?? "—", false],
		["性别", r?.gender ?? "—", false],
		["省份", r?.province ?? "未知码", false],
		["校验位", r ? (r.checkOk ? "正确" : `应为 ${r.expectedCheck}`) : "—", !ok && !!r],
	];

	return (
		<View
			testID={props.testID ?? "idcard-card"}
			role="group"
			accessibilityLabel={`身份证解析，校验位${r?.checkOk ? "正确" : `不对，应为 ${r?.expectedCheck}`}，出生 ${r?.birth ?? "—"}，${r?.gender ?? ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{maskedBadge}

						{/* 2×2 解析字段网格 */}
						<View style={{ gap: 6 }}>
							{[0, 2].map((start) => (
								<View style={{ flexDirection: "row", gap: 6 }}>
									{fields.slice(start, start + 2).map(([cap, val, warn]) => (
										<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
											<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{cap}</Text>
											<Text
												style={{
													...WIDGET_NUM,
													fontSize: 14.5,
													lineHeight: 19,
													fontWeight: "600",
													color: warn ? ERR_RED : T.foreground,
													numberOfLines: 1,
												}}
											>
												{val}
											</Text>
										</View>
									))}
								</View>
							))}
						</View>

						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
							{props.note ?? "GB 11643-1999 MOD 11-2 本地离线校验"}
						</Text>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 脱敏号码卡 + 隐私说明 */}
				<View style={{ width: 236, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{maskedBadge}
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? "按 GB 11643-1999 校验位与省码表离线解析，完整号码不出卡"}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：四项解析明细 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 8 }}>
					{fields.map(([cap, val, warn]) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								justifyContent: "space-between",
								paddingVertical: 10,
								paddingHorizontal: 14,
								borderRadius: 12,
								backgroundColor: warn ? widgetAlpha(ERR_RED, tintAlpha()) : T.hoverTint,
							}}
						>
							<Text style={{ fontSize: 12.5, lineHeight: 17, color: T.muted }}>{cap}</Text>
							<Text
								style={{
									...WIDGET_NUM,
									fontSize: 15,
									lineHeight: 20,
									fontWeight: "600",
									color: warn ? ERR_RED : T.foreground,
								}}
							>
								{val}
							</Text>
						</View>
					))}
				</View>
			</If>
		</View>
	);
}

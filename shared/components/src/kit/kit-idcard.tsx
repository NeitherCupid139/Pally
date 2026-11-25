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

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function IdCardCard(props: {
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	id: string;
	title?: string;
}) {
	const r = idCardReport(props.id);
	return (
		<View
			testID={props.testID ?? "idcard-card"}
			role="group"
			accessibilityLabel={`身份证解析，校验位${r?.checkOk ? "正确" : `不对，应为 ${r?.expectedCheck}`}，出生 ${r?.birth ?? "—"}，${r?.gender ?? ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 打码号码 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="id-card" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "身份证解析"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{r?.masked ?? props.id}
					</Text>
				</View>
				<If when={!!r}>
					<View
						style={{
							paddingHorizontal: 9,
							paddingVertical: 4,
							borderRadius: 999,
							backgroundColor: r?.checkOk ? T.successSoft : T.dangerSoft,
							flexShrink: 0,
						}}
					>
						<Text
							style={{
								fontSize: 11,
								lineHeight: 15,
								fontWeight: "600",
								color: r?.checkOk ? T.successSoftFg : T.dangerSoftFg,
							}}
						>
							{r?.checkOk ? "校验通过" : "校验不符"}
						</Text>
					</View>
				</If>
			</View>

			{/* 明细：出生 / 性别 / 省份 / 校验位 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>出生日期</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.birth ?? "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>性别</Text>
						<Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.gender ?? "—"}
						</Text>
					</View>
				</View>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>省份</Text>
						<Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.province ?? "未知码"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>校验位</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: r?.checkOk ? T.foreground : T.dangerSoftFg }}>
							{r ? (r.checkOk ? "正确" : `应为 ${r.expectedCheck}`) : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="shield-check" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

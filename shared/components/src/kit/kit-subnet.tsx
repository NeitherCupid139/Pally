// SubnetCard —— IPv4 子网卡：这个 IP / 掩码的网段边界与可用范围。
//
// 数据由调用方给（任务结果里的 ```subnet 围栏，见 `shared/ui/src/card-directive.ts`）：
// IP 与掩码位数来自用户原话；**网络地址 / 广播地址 / 主机数不进围栏**——
// 本组件在渲染时按位运算算，模型不写「网络号 192.168.1.0」。
//
// 口径：网络地址 = IP AND 掩码；广播地址 = 网络地址 OR 反掩码；
// /0–/30 可用主机 = 2^(32−前缀) − 2；/31 按 RFC 3021 点对点链路算 2 个，
// /32 是单主机。IPv4 只有四段十进制（不认 IPv6 与缩写形式）。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface SubnetCardProps {
	/** 标题（「办公室网段」）。 */
	title?: string;
	/** IPv4 地址（如 192.168.1.10）。 */
	ip: string;
	/** 掩码位数（0–32）。 */
	prefix: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const OCTETS = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** 点分十进制 IPv4 → 32 位无符号整数；非法返回 null。 */
export function parseIpv4(ip: string): number | null {
	if (typeof ip !== "string" || !OCTETS.test(ip.trim())) return null;
	const parts = ip.trim().split(".").map((p) => Number(p));
	return ((parts[0]! * 256 + parts[1]!) * 256 + parts[2]!) * 256 + parts[3]!;
}

/** 32 位无符号整数 → 点分十进制。 */
export function ipv4Text(value: number): string {
	const n = value >>> 0;
	return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
}

export interface SubnetReport {
	/** 前缀位数。 */
	prefix: number;
	/** 网络地址（含前缀）。 */
	network: string;
	/** 子网掩码。 */
	mask: string;
	/** 反掩码（wildcard）。 */
	wildcard: string;
	/** 广播地址。 */
	broadcast: string;
	/** 第一个可用主机（/31、/32 时与网络地址相同）。 */
	firstHost: string;
	/** 最后一个可用主机（/31、/32 时与广播地址相同）。 */
	lastHost: string;
	/** 可用主机数。 */
	hostCount: number;
	/** 网段类型：普通 / 点对点（/31）/ 单主机（/32）。 */
	kind: "network" | "point" | "host";
}

/** 子网推算（纯函数，复制文本与测试共用）。 */
export function subnetReport(ip: string, prefix: number): SubnetReport | null {
	const addr = parseIpv4(ip);
	if (addr === null) return null;
	if (typeof prefix !== "number" || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) return null;
	const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
	const network = (addr & mask) >>> 0;
	const wildcard = (~mask & 0xffffffff) >>> 0;
	const broadcast = (network | wildcard) >>> 0;
	const size = Math.pow(2, 32 - prefix);
	const point = prefix === 31;
	const host = prefix === 32;
	const hostCount = host ? 1 : point ? 2 : size - 2;
	const firstHost = point || host ? network : (network + 1) >>> 0;
	const lastHost = point || host ? broadcast : (broadcast - 1) >>> 0;
	return {
		prefix,
		network: `${ipv4Text(network)}/${prefix}`,
		mask: ipv4Text(mask),
		wildcard: ipv4Text(wildcard),
		broadcast: ipv4Text(broadcast),
		firstHost: ipv4Text(firstHost),
		lastHost: ipv4Text(lastHost),
		hostCount,
		kind: host ? "host" : point ? "point" : "network",
	};
}

/** 主机数展示：千分位（QuickJS 没有 Intl，手写分组）。 */
function hostCountText(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const NET_BLUE = "#0284C7";

export function SubnetCard(props: SubnetCardProps) {
	const medium = isMediumWidget(props.size);
	const r = subnetReport(props.ip, props.prefix);
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const blueFg = () => (colorScheme() === "dark" ? "#38BDF8" : "#0369A1");

	const hostSummary = r
		? `${hostCountText(r.hostCount)} 个可用主机${r.kind === "point" ? " · /31 点对点" : r.kind === "host" ? " · /32 单主机" : ""}`
		: "IP 或掩码不合法";

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "IPv4 子网"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(NET_BLUE, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: blueFg() }}>
					{`/${props.prefix}`}
				</Text>
			</View>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, color: T.muted }}>网络地址</Text>
			<Text
				style={{
					...WIDGET_NUM,
					fontFamily: "monospace",
					fontSize: medium ? 24 : 22,
					lineHeight: medium ? 30 : 28,
					fontWeight: "600",
					letterSpacing: -0.5,
					color: T.foreground,
					numberOfLines: 1,
				}}
				adjustsFontSizeToFit
			>
				{r?.network ?? "—"}
			</Text>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
				{hostSummary}
			</Text>
		</View>
	);

	const rows: { label: string; value: string; highlight?: boolean }[] = r
		? [
				{ label: "可用范围", value: `${r.firstHost} – ${r.lastHost}`, highlight: true },
				{ label: "子网掩码", value: r.mask },
				{ label: "广播地址", value: r.broadcast },
				{ label: "反掩码", value: r.wildcard },
			]
		: [];

	return (
		<View
			testID={props.testID ?? "subnet-card"}
			role="group"
			accessibilityLabel={
				r ? `${r.network} 网段，可用 ${r.firstHost} 到 ${r.lastHost}，共 ${r.hostCount} 个主机` : "IP 或掩码不合法"
			}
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
						{heroBlock}

						{/* 可用范围高亮槽 */}
						<If when={!!r}>
							<View
								style={{
									borderRadius: 12,
									paddingVertical: 9,
									paddingLeft: 10,
									paddingRight: 12,
									backgroundColor: widgetAlpha(NET_BLUE, tintAlpha()),
									flexDirection: "row",
									alignItems: "center",
									gap: 10,
								}}
							>
								<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: NET_BLUE }} />
								<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
									<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>可用主机范围</Text>
									<Text
										style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 12, lineHeight: 16, fontWeight: "600", color: blueFg(), numberOfLines: 1 }}
										adjustsFontSizeToFit
									>
										{r ? `${r.firstHost} – ${r.lastHost}` : "—"}
									</Text>
								</View>
							</View>
						</If>

						{/* 底部双列掩码/广播 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>子网掩码</Text>
								<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{r?.mask ?? "—"}
								</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>广播地址</Text>
								<Text style={{ ...WIDGET_NUM, fontFamily: "monospace", fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{r?.broadcast ?? "—"}
								</Text>
							</View>
						</View>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 网络地址 + 输入说明 */}
				<View style={{ width: 236, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? `输入 ${props.ip}/${props.prefix} · 按位与 / 或推算`}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：四项网段边界明细 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 8 }}>
					{rows.map((row) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
								paddingVertical: 10,
								paddingLeft: 10,
								paddingRight: 14,
								borderRadius: 12,
								backgroundColor: row.highlight ? widgetAlpha(NET_BLUE, tintAlpha()) : T.hoverTint,
							}}
						>
							<View style={{ width: 3, height: 18, borderRadius: 2, backgroundColor: row.highlight ? NET_BLUE : T.separatorTertiary }} />
							<Text style={{ fontSize: 12, lineHeight: 16, color: T.muted, width: 58, flexShrink: 0 }}>
								{row.label}
							</Text>
							<Text
								style={{
									...WIDGET_NUM,
									fontFamily: "monospace",
									flex: 1,
									minWidth: 0,
									textAlign: "right",
									fontSize: 12.5,
									lineHeight: 17,
									fontWeight: "600",
									color: row.highlight ? blueFg() : T.foreground,
									numberOfLines: 1,
								}}
								adjustsFontSizeToFit
							>
								{row.value}
							</Text>
						</View>
					))}
				</View>
			</If>
		</View>
	);
}

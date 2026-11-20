// SubnetCard —— IPv4 子网卡：这个 IP / 掩码的网段边界与可用范围。
//
// 数据由调用方给（任务结果里的 ```subnet 围栏，见 `shared/ui/src/card-directive.ts`）：
// IP 与掩码位数来自用户原话；**网络地址 / 广播地址 / 主机数不进围栏**——
// 本组件在渲染时按位运算算，模型不写「网络号 192.168.1.0」。
//
// 口径：网络地址 = IP AND 掩码；广播地址 = 网络地址 OR 反掩码；
// /0–/30 可用主机 = 2^(32−前缀) − 2；/31 按 RFC 3021 点对点链路算 2 个，
// /32 是单主机。IPv4 只有四段十进制（不认 IPv6 与缩写形式）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 主机数展示：千分位（QuickJS 没有 Intl，手写分组）。 */
function hostCountText(n: number): string {
	return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function SubnetCard(props: SubnetCardProps) {
	const r = subnetReport(props.ip, props.prefix);
	const rows: { label: string; value: string }[] = r
		? [
				{ label: "子网掩码", value: r.mask },
				{ label: "反掩码", value: r.wildcard },
				{ label: "可用范围", value: `${r.firstHost} – ${r.lastHost}` },
				{ label: "广播地址", value: r.broadcast },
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
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 输入 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="network" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "IPv4 子网"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.ip}/${props.prefix} · 按位与 / 或推算`}
					</Text>
				</View>
			</View>

			{/* 主行：网络地址 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>网络地址</Text>
					<Text style={{ ...NUM, fontSize: 26, lineHeight: 32, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.network ?? "—"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r
							? `${hostCountText(r.hostCount)} 个可用主机${r.kind === "point" ? " · /31 点对点" : r.kind === "host" ? " · /32 单主机" : ""}`
							: "IP 或掩码不合法"}
					</Text>
				</View>
			</View>

			{/* 明细 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 2 }}>
				<Each of={rows} key={(row) => row.label}>
					{(row) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
							<Text style={{ width: 60, fontSize: 11, lineHeight: 15, color: T.muted }}>{row().label}</Text>
							<Text style={{ ...NUM, flex: 1, minWidth: 0, textAlign: "right", fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
								{row().value}
							</Text>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="network" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 3 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
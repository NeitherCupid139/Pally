// QrCard —— 二维码卡：内容进围栏，**码由 UI 在本机编码渲染**（同密码先例）。
//
// 数据由调用方给（任务结果里的 ```qrcode 围栏，见 `shared/ui/src/card-directive.ts`）：
// 解析层已用同一编码器（qr-encode）校验过可编码性，组件里的 try/catch 只是兜底。
// 渲染走 `<Canvas>` 静态自绘（同 kit-qr-arrival 的画法，不用成百上千个 View 拼格子）：
// 坐标是点，平台按屏幕密度栅格化；白底留足静区，不单独画定位图形外的留白。

import { Canvas, Clipboard, Text, View, signal, type CanvasRenderingContext2D } from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";
import { encodeQr } from "./qr-encode";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import {
	isMediumWidget,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface QrCardProps {
	/** 要编码的内容（链接 / 文本；解析层保证编码器容量内）。 */
	text: string;
	/** 标题（「会议室签到」）。 */
	label?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const INK = "#141416";
const PAPER = "#FFFFFF";
const OK_GREEN = "#16A34A";

export function QrCard(props: QrCardProps) {
	const medium = isMediumWidget(props.size);
	let qr: ReturnType<typeof encodeQr> | null = null;
	try {
		qr = encodeQr(props.text);
	} catch {
		qr = null;
	}

	const copied = signal(false);
	let resetTimer: ReturnType<typeof setTimeout> | undefined;
	const copyText = () => {
		void Clipboard.writeText(props.text).then(() => {
			copied.set(true);
			if (resetTimer) clearTimeout(resetTimer);
			resetTimer = setTimeout(() => copied.set(false), 1600);
		});
	};

	const canvasSize = medium ? 220 : 172;
	const draw = (ctx: CanvasRenderingContext2D) => {
		if (!qr) return;
		ctx.fillStyle = PAPER;
		ctx.fillRect(0, 0, canvasSize, canvasSize);
		const cell = Math.floor((canvasSize - 16) / qr.size);
		const span = cell * qr.size;
		const origin = Math.floor((canvasSize - span) / 2);
		ctx.fillStyle = INK;
		for (let row = 0; row < qr.size; row++) {
			const line = qr.modules[row]!;
			for (let col = 0; col < qr.size; col++) {
				if (line[col]) ctx.fillRect(origin + col * cell, origin + row * cell, cell, cell);
			}
		}
	};

	const qrBox = (
		<View
			style={{
				padding: medium ? 10 : 8,
				borderRadius: medium ? 18 : 16,
				backgroundColor: T.hoverTint,
				alignItems: "center",
				justifyContent: "center",
				alignSelf: "center",
			}}
		>
			<If when={qr}>
				<Canvas style={{ width: canvasSize, height: canvasSize, borderRadius: 12 }} draw={draw} />
			</If>
			<If when={!qr}>
				<View
					style={{
						width: canvasSize,
						height: canvasSize,
						borderRadius: 12,
						backgroundColor: T.surface,
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>内容太长，编不出码</Text>
				</View>
			</If>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "qrcode-card"}
			role="group"
			accessibilityLabel={`二维码 ${props.label ?? ""}，内容可在卡上复制`}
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
						{/* Small 顶栏：标题 + 复制胶囊 */}
						<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
							<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{props.label ?? "二维码"}
							</Text>
							<Button
								onPress={copyText}
								accessibilityLabel={copied() ? "已复制" : "复制内容"}
								style={{
									height: 26,
									paddingHorizontal: 10,
									borderRadius: 999,
									flexDirection: "row",
									alignItems: "center",
									gap: 4,
									backgroundColor: copied() ? T.successSoft : T.hoverTint,
									flexShrink: 0,
									cursor: "pointer",
									...MOTION_FEEDBACK,
								}}
								hoverStyle={{ backgroundColor: copied() ? T.successSoft : T.defaultBg }}
								activeStyle={{ transform: [{ scale: 0.96 }] }}
								focusStyle={{ boxShadow: FOCUS_RING }}
							>
								<Icons name={copied() ? "check" : "copy"} size={11} color={copied() ? T.successSoftFg : T.foreground} />
								<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: copied() ? T.successSoftFg : T.foreground }}>
									{copied() ? "已复制" : "复制"}
								</Text>
							</Button>
						</View>

						{/* 居中码面 */}
						{qrBox}

						{/* 底部原文摘要 */}
						<Text
							style={{
								fontFamily: "monospace",
								fontSize: 11,
								lineHeight: 15,
								color: T.muted,
								textAlign: "center",
								numberOfLines: 1,
							}}
						>
							{props.text}
						</Text>
					</View>
				}
			>
				{/* Medium 左栏：大尺寸清晰码面 */}
				<View style={{ width: 244, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
					{qrBox}
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：标题 + 编码内容 + 复制按钮 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
						<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.label ?? "二维码"}
						</Text>
						<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.hoverTint, flexShrink: 0 }}>
							<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>本机编码</Text>
						</View>
					</View>

					<View style={{ gap: 8 }}>
						<View style={{ borderRadius: 12, padding: 12, backgroundColor: T.hoverTint, gap: 4 }}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>编码内容</Text>
							<Text style={{ fontFamily: "monospace", fontSize: 12.5, lineHeight: 18, color: T.foreground, numberOfLines: 4 }}>
								{props.text}
							</Text>
						</View>
						<If when={!!props.note}>
							<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
								{props.note}
							</Text>
						</If>
					</View>

					<Button
						onPress={copyText}
						accessibilityLabel={copied() ? "已复制" : "复制内容"}
						style={{
							height: 36,
							borderRadius: 999,
							paddingHorizontal: 14,
							flexDirection: "row",
							alignItems: "center",
							justifyContent: "center",
							gap: 6,
							backgroundColor: copied() ? OK_GREEN : T.accent,
							cursor: "pointer",
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ backgroundColor: copied() ? OK_GREEN : T.accentHover }}
						activeStyle={{ transform: [{ scale: 0.98 }] }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<Icons name={copied() ? "check" : "copy"} size={13.5} color="#FFFFFF" />
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: "#FFFFFF" }}>
							{copied() ? "已复制到剪贴板" : "复制内容"}
						</Text>
					</Button>
				</View>
			</If>
		</View>
	);
}

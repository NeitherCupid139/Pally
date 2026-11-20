// QrCard —— 二维码卡：内容进围栏，**码由 UI 在本机编码渲染**（同密码先例）。
//
// 数据由调用方给（任务结果里的 ```qrcode 围栏，见 `shared/ui/src/card-directive.ts`）：
// 解析层已用同一编码器（qr-encode）校验过可编码性，组件里的 try/catch 只是兜底。
// 渲染走 `<Canvas>` 静态自绘（同 kit-qr-arrival 的画法，不用成百上千个 View 拼格子）：
// 坐标是点，平台按屏幕密度栅格化；白底留足静区，不单独画定位图形外的留白。

import { Clipboard, Canvas, Text, View, signal, type CanvasRenderingContext2D, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { encodeQr } from "./qr-encode";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

/** 码面画布尺寸（点）：模块 cell 按矩阵边长取整适配，码居中。 */
const CANVAS = 248;
const INK = "#141416";
const PAPER = "#FFFFFF";

/** 文本行的固定深底：与代码片段同口径——「内容色」不随主题切换。 */
const TEXT_BG = "#1B1D22";
const TEXT_FG = "#E6E8EC";

export function QrCard(props: QrCardProps) {
	// 组件体只跑一次：编码在挂载时做一次（解析层已保证可编码），失败兜底出失败态。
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

	const draw = (ctx: CanvasRenderingContext2D) => {
		if (!qr) return;
		ctx.fillStyle = PAPER;
		ctx.fillRect(0, 0, CANVAS, CANVAS);
		// cell 按边长适配并留 2 模块静区（卡面已有留白，这里是码面自身的呼吸）。
		const cell = Math.floor((CANVAS - 16) / qr.size);
		const span = cell * qr.size;
		const origin = Math.floor((CANVAS - span) / 2);
		ctx.fillStyle = INK;
		for (let row = 0; row < qr.size; row++) {
			const line = qr.modules[row]!;
			for (let col = 0; col < qr.size; col++) {
				if (line[col]) ctx.fillRect(origin + col * cell, origin + row * cell, cell, cell);
			}
		}
	};

	return (
		<View
			testID={props.testID ?? "qrcode-card"}
			role="group"
			accessibilityLabel={`二维码 ${props.label ?? ""}，内容可在卡上复制`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 本机生成口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="qr-code" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.label ?? "二维码"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						码在你设备上生成 · 对准扫一扫
					</Text>
				</View>
			</View>

			{/* 码面：静态 Canvas 自绘（白底黑模块）；编码兜底失败给失败态而不是空面板 */}
			<View style={{ alignItems: "center", paddingTop: 10 }}>
				<If when={qr}>
					<Canvas style={{ width: CANVAS, height: CANVAS, borderRadius: 16 }} draw={draw} />
				</If>
				<If when={!qr}>
					<View style={{ width: CANVAS, height: CANVAS, borderRadius: 16, backgroundColor: T.surfaceSecondary, alignItems: "center", justifyContent: "center" }}>
						<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>内容太长，编不出码</Text>
					</View>
				</If>
			</View>

			{/* 内容行：等宽显示要编码的原文 + 复制（长按识别之前先拿到原文） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				<View
					style={{
						borderRadius: 12,
						backgroundColor: TEXT_BG,
						paddingHorizontal: 12,
						paddingVertical: 9,
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
					}}
				>
					<Text style={{ ...TEXT_STYLE, flex: 1, minWidth: 0 }}>
						{props.text}
					</Text>
					<View
						role="button"
						accessibilityLabel={copied() ? "已复制" : "复制内容"}
						onPress={copyText}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 5,
							paddingHorizontal: 9,
							paddingVertical: 5,
							borderRadius: 999,
							backgroundColor: copied() ? T.success : "rgba(255,255,255,0.12)",
							flexShrink: 0,
						}}
					>
						<Icons name={copied() ? "check" : "copy"} size={11} color={copied() ? T.successFg : TEXT_FG} />
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: copied() ? T.successFg : TEXT_FG }}>
							{copied() ? "已复制" : "复制"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="qr-code" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

const TEXT_STYLE: TextStyle = {
	fontSize: 12,
	lineHeight: 17,
	color: TEXT_FG,
	numberOfLines: 2,
};

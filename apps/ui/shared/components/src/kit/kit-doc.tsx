// kit-doc.tsx —— Notion / 知识库文件夹文档卡片（1:1 复刻视觉 + transitions.dev 微动效）。
//
// 结构分层：
//   1. 外框：300×300（small，默认）或 600×300（medium）大圆角（44pt）圆方文件夹卡
//   2. 顶部凹槽背板：Canvas 暖石灰色内凹渐变（暗色模式切深炭灰）
//   3. 双层纸页：后页微倾（2.5°）、前页端正纯白；悬停时按 transitions.dev fast (250ms)
//      smooth-out 轻柔探出，遵守 reduceMotion()
//   4. 文件夹前盖：Canvas 贝塞尔 S 曲线折页 + 顶边高光 + 底部枕状柔影
//   5. 内容层：Emoji / 文档图标 + 粗体标题 + 底部空间名 + 右下角单色 3D Notion 方块徽标

import {
	Canvas,
	Path2D,
	Text,
	View,
	colorScheme,
	createAnimatedValue,
	reduceMotion,
	type ViewStyle,
} from "nsgo";
import { Icons } from "../Icons";
import { FOCUS_RING, TDuration, TEase, TCssEase, TScale } from "./motion";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type DocCardSource = "notion" | "docs" | "obsidian" | "doc";

export interface DocCardProps {
	/** 文档标题（如 "System Design Guidelines"）。 */
	title: string;
	/** 所属空间 / 文件夹（如 "Teamspaces"）。 */
	workspace?: string;
	/** 顶部 Emoji 图标（如 "🎨"）；缺省显示简洁文档图标。 */
	emoji?: string;
	/** 外部文档链接（真实 http(s) URL）；传入且提供 onOpen 时整卡可点击打开。 */
	url?: string;
	/** 来源徽标（缺省 "notion"，右下角显示单色 3D Notion N 立方体）。 */
	source?: DocCardSource;
	/** 文档摘录（medium 宽卡下展示，small 保持与原图一致的极简构图）。 */
	excerpt?: string;
	/** 最近更新时间（medium 宽卡下拼在空间名旁）。 */
	updated?: string;
	/** 脚注备注（可选）。 */
	note?: string;
	/** 点击打开链接回调。 */
	onOpen?: (url: string) => void;
	/** 卡片尺寸：small (300×300，默认) / medium (600×300)。 */
	size?: WidgetSizeInput;
	style?: ViewStyle;
}

const CARD_RADIUS = 44;

// ---------------------------------------------------------------------------
// 单色 3D Notion 立方体 "N" 徽标（Canvas 矢量绘制，36×36）
// ---------------------------------------------------------------------------

function NotionCubeIcon(props: { size?: number; color: () => string; bg: () => string }) {
	const s = props.size ?? 36;
	return (
		<Canvas
			accessibilityElementsHidden
			style={{ width: s, height: s, flexShrink: 0 }}
			draw={(cx, dim) => {
				const w = dim.width;
				const h = dim.height;
				if (w <= 0 || h <= 0) return;
				cx.clearRect(0, 0, w, h);
				cx.save();
				// 基于 100×100 坐标系等比缩放，确保各尺寸下线条匀称无锯齿
				cx.scale(w / 100, h / 100);

				const ink = props.color();
				const fill = props.bg();

				// 1. 3D 外壳（左脊 + 顶盖 + 右前主面，微倾透视）
				const shell = new Path2D(
					"M 11 19.5 C 11 15.6 13.8 12.6 17.7 12.2 L 69.5 8.5 C 72.4 8.3 75.2 9.2 77.5 10.9 L 87.8 18.6 C 90.0 20.3 91.2 22.8 91.2 25.6 L 91.2 80.5 C 91.2 84.5 88.2 87.8 84.2 88.1 L 27.6 91.6 C 24.4 91.8 21.4 90.6 19.2 88.3 L 13.0 81.4 C 11.7 79.9 11 78.0 11 76.0 Z",
				);
				cx.fillStyle = ink;
				cx.fill(shell);

				// 2. 顶面镂空浅色斜条（体现立体厚度）
				const topFace = new Path2D(
					"M 19.5 17.6 L 69.8 14.0 C 71.3 13.9 72.7 14.3 73.9 15.2 L 80.8 20.4 L 27.6 24.0 L 18.6 18.4 C 18.5 18.0 18.9 17.7 19.5 17.6 Z",
				);
				cx.fillStyle = fill;
				cx.fill(topFace);

				// 3. 正面卡片内腔（柔和圆角矩形，带轻微透视斜度）
				const frontFace = new Path2D(
					"M 27.5 29.8 L 83.2 26.2 C 84.5 26.1 85.6 27.1 85.6 28.4 L 85.6 79.4 C 85.6 81.2 84.2 82.6 82.5 82.7 L 29.2 86.0 C 27.8 86.1 26.6 85.0 26.6 83.6 L 26.6 31.2 C 26.6 30.4 27.0 29.8 27.5 29.8 Z",
				);
				cx.fillStyle = fill;
				cx.fill(frontFace);

				// 4. 正面衬线体 "N"（忠实还原 Notion 标志字形）
				const letterN = new Path2D(
					"M 36.2 41.2 L 48.2 40.4 L 64.5 64.2 L 64.5 43.2 L 60.0 43.5 L 60.0 39.6 L 75.0 38.6 L 75.0 42.6 L 70.6 42.9 L 70.6 74.6 L 63.0 75.1 L 45.8 49.4 L 45.8 71.8 L 50.4 71.5 L 50.4 75.8 L 36.2 76.7 L 36.2 72.4 L 40.4 72.1 L 40.4 45.0 L 36.2 45.3 Z",
				);
				cx.fillStyle = ink;
				cx.fill(letterN);

				cx.restore();
			}}
		/>
	);
}

// ---------------------------------------------------------------------------
// 主组件：DocCard
// ---------------------------------------------------------------------------

export function DocCard(props: DocCardProps) {
	const medium = () => isMediumWidget(props.size);
	const dark = () => colorScheme() === "dark";
	const source = (): DocCardSource => props.source ?? "notion";
	const interactive = () => Boolean(props.url && props.onOpen);

	// 悬停纸页轻探动效（transitions.dev fast 250ms smooth-out，reduceMotion 下静止）
	const backSheetY = createAnimatedValue(0);
	const frontSheetY = createAnimatedValue(0);

	const animatePapers = (hovered: boolean) => {
		if (reduceMotion()) return;
		void backSheetY.timing(hovered ? -7 : 0, {
			duration: TDuration.fast,
			easing: TEase.smoothOut,
		});
		void frontSheetY.timing(hovered ? -4 : 0, {
			duration: TDuration.fast,
			easing: TEase.smoothOut,
		});
	};

	const cardShadow = () =>
		dark()
			? "0 14px 34px -8px rgba(0, 0, 0, 0.56), 0 0 0 1px rgba(255, 255, 255, 0.08)"
			: "0 14px 34px -8px rgba(0, 0, 0, 0.09), 0 3px 10px -2px rgba(0, 0, 0, 0.045), 0 0 0 0.5px rgba(0, 0, 0, 0.04)";

	const titleColor = () => (dark() ? "#F3F2EC" : "#252422");
	const subtitleColor = () => (dark() ? "#96948D" : "#8D8B84");
	const badgeColor = () => (dark() ? "#A2A098" : "#84827B");
	const flapBaseBg = () => (dark() ? "#252421" : "#F2F1EC");
	const backPaperBg = () => (dark() ? "#353430" : "#E8E6E1");
	const frontPaperBg = () => (dark() ? "#42413C" : "#FFFFFF");

	const workspaceLabel = () => {
		const base =
			props.workspace ??
			(source() === "notion"
				? "Notion"
				: source() === "obsidian"
					? "Obsidian"
					: source() === "docs"
						? "Docs"
						: "文档");
		if (medium() && props.updated) return `${base} · ${props.updated}`;
		return base;
	};

	const handlePress = () => {
		if (props.url && props.onOpen) props.onOpen(props.url);
	};

	return (
		<View
			role={interactive() ? "button" : undefined}
			accessibilityLabel={
				interactive()
					? `打开文档：${props.title}${props.workspace ? `（${props.workspace}）` : ""}`
					: `文档卡片：${props.title}`
			}
			onPress={interactive() ? handlePress : undefined}
			onMouseEnter={() => animatePapers(true)}
			onMouseLeave={() => animatePapers(false)}
			style={[
				widgetFrameStyle(props.size),
				{
					position: "relative",
					borderRadius: CARD_RADIUS,
					backgroundColor: flapBaseBg(),
					boxShadow: cardShadow(),
					cursor: interactive() ? "pointer" : "default",
					transitionProperty: "transform, box-shadow",
					transitionDuration: reduceMotion() ? 0 : TDuration.quick,
					transitionTimingFunction: TCssEase.smoothOut,
				},
				props.style,
			]}
			activeStyle={
				interactive() && !reduceMotion()
					? { transform: [{ scale: TScale.small }] }
					: undefined
			}
			focusStyle={interactive() ? { boxShadow: `${cardShadow()}, ${FOCUS_RING}` } : undefined}
		>
			{/* 第 1 层：顶部内凹口袋背板（暖石灰色纵向渐层） */}
			<Canvas
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					pointerEvents: "none",
				}}
				draw={(cx, dim) => {
					const w = dim.width;
					const h = dim.height;
					if (w <= 0 || h <= 0) return;
					cx.clearRect(0, 0, w, h);

					const isDark = dark();
					const grad = cx.createLinearGradient(0, 0, 0, h * 0.42);
					if (isDark) {
						grad.addColorStop(0, "#141413");
						grad.addColorStop(0.28, "#21201E");
						grad.addColorStop(0.75, "#2A2926");
						grad.addColorStop(1, "#1D1C1A");
					} else {
						grad.addColorStop(0, "#A9A7A0");
						grad.addColorStop(0.22, "#BDBAB3");
						grad.addColorStop(0.7, "#C8C5BE");
						grad.addColorStop(1, "#B8B5AE");
					}
					cx.fillStyle = grad;
					cx.fillRect(0, 0, w, h);

					// 顶部内缘柔和暗角，强化口袋景深
					const topShade = cx.createLinearGradient(0, 0, 0, 26);
					topShade.addColorStop(0, isDark ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.12)");
					topShade.addColorStop(1, "rgba(0,0,0,0)");
					cx.fillStyle = topShade;
					cx.fillRect(0, 0, w, 26);
				}}
			/>

			{/* 第 2 层：后纸页（顺时针微倾 2.6°，探出在左上方与右侧边缘） */}
			<View
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: 28,
					left: medium() ? 42 : 34,
					right: medium() ? 36 : 24,
					height: 112,
					borderRadius: 18,
					backgroundColor: backPaperBg(),
					borderWidth: 0.5,
					borderColor: dark() ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
					pointerEvents: "none",
					transform: [{ translateY: backSheetY }, { rotate: "2.6deg" }],
				}}
			/>

			{/* 第 3 层：前纸页（端正纯白，居中插在口袋内） */}
			<View
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: 39,
					left: medium() ? 34 : 28,
					right: medium() ? 34 : 28,
					height: 116,
					borderRadius: 18,
					backgroundColor: frontPaperBg(),
					boxShadow: dark()
						? "0 -1px 6px rgba(0,0,0,0.35)"
						: "0 -1px 6px rgba(0,0,0,0.06)",
					pointerEvents: "none",
					transform: [{ translateY: frontSheetY }],
				}}
			/>

			{/* 第 4 层：文件夹前盖（贝塞尔 S 曲线折页 + 顶边柔光 + 底部枕状渐变） */}
			<Canvas
				accessibilityElementsHidden
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					pointerEvents: "none",
				}}
				draw={(cx, dim) => {
					const w = dim.width;
					const h = dim.height;
					if (w <= 0 || h <= 0) return;
					cx.clearRect(0, 0, w, h);

					const isDark = dark();
					const yHigh = h * 0.218;
					const yLow = h * 0.304;
					const xStart = medium() ? w * 0.36 : w * 0.415;
					const xEnd = medium() ? w * 0.50 : w * 0.625;
					const c1x = xStart + (xEnd - xStart) * 0.42;
					const c2x = xStart + (xEnd - xStart) * 0.58;

					const flap = new Path2D(
						`M 0 ${yHigh} L ${xStart} ${yHigh} C ${c1x} ${yHigh} ${c2x} ${yLow} ${xEnd} ${yLow} L ${w} ${yLow} L ${w} ${h} L 0 ${h} Z`,
					);

					// 轻微向上的折页投射阴影，贴合前纸页
					cx.save();
					cx.shadowColor = isDark ? "rgba(0,0,0,0.45)" : "rgba(0,0,0,0.08)";
					cx.shadowBlur = 12;
					cx.shadowOffsetX = 0;
					cx.shadowOffsetY = -2;

					const grad = cx.createLinearGradient(0, yHigh, 0, h);
					if (isDark) {
						grad.addColorStop(0, "#2E2D2A");
						grad.addColorStop(0.76, "#262522");
						grad.addColorStop(0.93, "#201F1D");
						grad.addColorStop(1, "#191816");
					} else {
						grad.addColorStop(0, "#F9F8F5");
						grad.addColorStop(0.76, "#F3F2ED");
						grad.addColorStop(0.93, "#ECEAE4");
						grad.addColorStop(1, "#E2E0D9");
					}
					cx.fillStyle = grad;
					cx.fill(flap);
					cx.restore();

					// 折页顶边 1px 高光细线
					const rim = new Path2D(
						`M 0 ${yHigh} L ${xStart} ${yHigh} C ${c1x} ${yHigh} ${c2x} ${yLow} ${xEnd} ${yLow} L ${w} ${yLow}`,
					);
					cx.strokeStyle = isDark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.88)";
					cx.lineWidth = 1.25;
					cx.stroke(rim);
				}}
			/>

			{/* 第 5 层：前盖内容区（Emoji / 标题 / 底部空间名 + 徽标） */}
			<View
				style={{
					position: "absolute",
					top: 0,
					right: 0,
					bottom: 0,
					left: 0,
					paddingTop: 84,
					paddingHorizontal: 26,
					paddingBottom: 24,
					justifyContent: "space-between",
				}}
			>
				{/* 上半区：Emoji + 粗体标题（+ medium 摘录） */}
				<View style={{ gap: 10 }}>
					{props.emoji ? (
						<Text
							style={{
								fontSize: 34,
								lineHeight: 38,
							}}
						>
							{props.emoji}
						</Text>
					) : (
						<View
							style={{
								width: 36,
								height: 36,
								borderRadius: 11,
								backgroundColor: dark()
									? "rgba(255,255,255,0.08)"
									: "rgba(0,0,0,0.055)",
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<Icons name="file-text" size={20} color={titleColor()} />
						</View>
					)}

					<Text
						style={{
							fontSize: 24,
							lineHeight: 30,
							fontWeight: "700",
							letterSpacing: -0.45,
							color: titleColor(),
							numberOfLines: medium() ? 2 : 3,
						}}
					>
						{props.title}
					</Text>

					{medium() && props.excerpt ? (
						<Text
							style={{
								fontSize: 13.5,
								lineHeight: 19,
								color: subtitleColor(),
								numberOfLines: 2,
							}}
						>
							{props.excerpt}
						</Text>
					) : null}
				</View>

				{/* 底行：左侧空间名 + 右下角单色 Notion 3D 方块徽标 */}
				<View
					style={{
						flexDirection: "row",
						alignItems: "flex-end",
						justifyContent: "space-between",
						gap: 12,
					}}
				>
					<Text
						style={{
							flex: 1,
							minWidth: 0,
							fontSize: 15.5,
							lineHeight: 20,
							fontWeight: "400",
							color: subtitleColor(),
							numberOfLines: 1,
						}}
					>
						{workspaceLabel()}
					</Text>

					{source() === "notion" ? (
						<NotionCubeIcon size={36} color={badgeColor} bg={flapBaseBg} />
					) : (
						<View
							style={{
								width: 34,
								height: 34,
								borderRadius: 10,
								borderWidth: 1.5,
								borderColor: badgeColor(),
								alignItems: "center",
								justifyContent: "center",
							}}
						>
							<Icons
								name={source() === "obsidian" ? "book-open" : "file-text"}
								size={18}
								color={badgeColor()}
							/>
						</View>
					)}
				</View>
			</View>
		</View>
	);
}

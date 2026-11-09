// GrokFace —— 只留表情：GrokBot 25 套眼廓，固定左视角、原地过渡，可套在空白脸肖像上。
//
// 数据见 ./GrokFaceData.ts（zhulin025/LaoA-GrokBot，MIT，作者：老A玩AI）。
// 底图见 ./GrokFacePortraits.ts（用户提供的空白脸肖像，脸框按像素肤色量得）。
// 原站 25 套眼廓散在 229×229 头部的不同位置与角度（有的偏右上、有的偏左下），
// 切表情就等于切位置。这里按「头是球体、可以转」的口径把它们对齐到同一视角：
//   1. 先按头部圆心镜像 x：原版整体看右 → 看左；
//   2. 每套按球面经度旋转，令双眼中心落在固定左向经度 LOOK_YAW；
//   3. 每只眼按 cos(转后经度)/cos(原经度) 横向透视缩放（原站 app.js 同款）；
//   4. 纵向把双眼中心统一到 CY，消掉上下的位置漂移。
// 归一化只在模块加载时算一次；之后 25 套之间逐点插值，变换过程中位置不动。
// 身体 / 部件 / 配饰 / 状态动作 / 眨眼 / 跟手视线全部不取。
//
// 肖像只作底图：每张按自己的脸框把归一化眼廓整体缩放平移（不做逐表情重定位），
// 所以「表情对上脸」和「固定位置」同时成立；底图用 objectFit="fill" 拉成方形，
// 与 face 的归一化坐标一一对应。

import {
	Canvas,
	Image,
	Path2D,
	Text,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
} from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import {
	GROK_EXPRESSIONS,
	type GrokExpression,
	type GrokPoint,
	type GrokRing,
} from "./GrokFaceData";
import { PORTRAITS } from "./GrokFacePortraits";

const VB = 229; // 原站 viewBox
const CX = 114.2705; // 球面中心 x（原站 app.js）
const CY = 114.228; // 头部圆心 y（原站 clipPath）
const R = 105; // 球面半径（原站 app.js）
const LOOK_YAW = -0.42; // 固定的左向视角（弧度）：负 = 看左
const PAIR_CX = CX + R * Math.sin(LOOK_YAW); // 归一化后双眼中心（71.4557）
const PAIR_CY = CY;

const PORTRAIT_INK = "#2a1a12"; // 肖像固定浅色纸面，眼睛用固定深墨，不随外观翻白
const FACE_ANCHOR_X = 0.47; // 双眼中心落在脸框的横向位置，略偏左保留看左
const FACE_ANCHOR_Y = 0.42; // 眼线高度（脸框内）
const FACE_EYE_SCALE = 1.15; // 229 视框映射到脸框后的放大系数

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const centroid = (r: GrokRing): GrokPoint => {
	let x = 0,
		y = 0;
	for (const p of r) {
		x += p[0] / r.length;
		y += p[1] / r.length;
	}
	return [x, y];
};

/** 把一套原始眼廓搬到固定左向视角；返回新的点数组，不改原始数据。 */
function atFixedAngle(expr: GrokExpression): GrokExpression {
	// 镜像：原版看右 → 看左
	const m: GrokExpression = [
		expr[0].map(([x, y]) => [2 * CX - x, y] as GrokPoint),
		expr[1].map(([x, y]) => [2 * CX - x, y] as GrokPoint),
	];
	const c0 = centroid(m[0]),
		c1 = centroid(m[1]);
	const pairCx = (c0[0] + c1[0]) / 2,
		pairCy = (c0[1] + c1[1]) / 2;
	// 转到固定经度：每套各自转多少，就是「球体可以转」的那一步
	const yaw = LOOK_YAW - Math.asin(clamp((pairCx - CX) / R, -1, 1));
	const move = (ring: GrokRing, c: GrokPoint): GrokRing => {
		const base = Math.asin(clamp((c[0] - CX) / R, -1, 1));
		const lon = base + yaw;
		const persp = clamp(
			Math.max(Math.cos(lon), 0.02) / Math.max(Math.cos(base), 0.02),
			0.02,
			2.4,
		);
		const x = CX + R * Math.sin(lon);
		const y = CY + (c[1] - pairCy);
		return ring.map(([px, py]) => [x + (px - c[0]) * persp, y + (py - c[1])] as GrokPoint);
	};
	const moved: GrokExpression = [move(m[0], c0), move(m[1], c1)];
	// 双眼中心严格钉死：两只眼各自投影，平均经度不等于平均投影 x，补一次平移
	const mc0 = centroid(moved[0]),
		mc1 = centroid(moved[1]);
	const dx = PAIR_CX - (mc0[0] + mc1[0]) / 2;
	const dy = PAIR_CY - (mc0[1] + mc1[1]) / 2;
	return [
		moved[0].map(([x, y]) => [x + dx, y + dy] as GrokPoint),
		moved[1].map(([x, y]) => [x + dx, y + dy] as GrokPoint),
	];
}

/** 25 套归一化后的表情：位置与角度一律相同，只有眼廓形状不同。 */
export const GROK_FACES: GrokExpression[] = GROK_EXPRESSIONS.map(atFixedAngle);

export function GrokFace(props: { size?: number; expression?: number; controls?: boolean } = {}) {
	const size = props.size ?? 320;
	const still = reduceMotion();
	const start = clamp(Math.trunc(props.expression ?? 0), 0, GROK_FACES.length - 1);
	// 0 = 原样（只画眼廓），1..N = PORTRAITS[i-1]
	const portrait = signal(1);

	const S = {
		from: GROK_FACES[start]!,
		to: GROK_FACES[start]!,
		morph: 1,
		velocity: 0,
	};
	const frame = signal(0);
	let raf = 0,
		lastMs = 0;

	/** 切表情时把当前插值结果作为新起点，连点两次也不会跳回。 */
	const snapshot = (): GrokExpression => {
		const t = clamp(S.morph, 0, 1);
		return [
			S.from[0].map(
				(p, i) =>
					[
						p[0] + (S.to[0][i]![0] - p[0]) * t,
						p[1] + (S.to[0][i]![1] - p[1]) * t,
					] as GrokPoint,
			),
			S.from[1].map(
				(p, i) =>
					[
						p[0] + (S.to[1][i]![0] - p[0]) * t,
						p[1] + (S.to[1][i]![1] - p[1]) * t,
					] as GrokPoint,
			),
		];
	};

	const tick = () => {
		const now = performance.now();
		const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 1 / 60;
		lastMs = now;
		// 原站 app.js 的弹簧：morph → 1，允许过冲
		S.velocity += (-14 * S.velocity - 49 * (S.morph - 1)) * dt;
		S.morph += S.velocity * dt;
		if (!Number.isFinite(S.morph)) {
			S.morph = 1;
			S.velocity = 0;
		}
		const done = Math.abs(S.morph - 1) < 0.001 && Math.abs(S.velocity) < 0.001;
		if (done) {
			S.morph = 1;
			S.velocity = 0;
			raf = 0;
		}
		frame.set(now);
		if (!done) raf = requestAnimationFrame(tick);
	};
	const wake = () => {
		if (still || raf) return;
		lastMs = 0;
		raf = requestAnimationFrame(tick);
	};

	const expr = signal(start);
	let first = true;
	effect(() => {
		const i = expr();
		if (first) {
			first = false;
			return;
		}
		S.from = snapshot();
		S.to = GROK_FACES[i]!;
		S.morph = 0;
		S.velocity = 0;
		if (still) {
			S.morph = 1;
			frame.set(performance.now());
		} else wake();
	});
	effect(() => {
		if (still) frame.set(1);
		return () => {
			cancelAnimationFrame(raf);
			raf = 0;
		};
	});

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame(); // 逐帧重算
		const p = portrait();
		const spec = p > 0 ? PORTRAITS[p - 1] : undefined;
		cx.clearRect(0, 0, box.width, box.height);
		cx.save();
		if (spec) {
			// 把 229 视框整体映射进这张肖像的脸框：一个仿射变换，所有表情共用
			const [fx, fy, fw, fh] = spec.face;
			const s = (Math.min(fw, fh) * box.width) / VB * FACE_EYE_SCALE;
			cx.translate(
				(fx + FACE_ANCHOR_X * fw) * box.width - PAIR_CX * s,
				(fy + FACE_ANCHOR_Y * fh) * box.height - PAIR_CY * s,
			);
			cx.scale(s, s);
			cx.fillStyle = PORTRAIT_INK;
		} else {
			cx.scale(box.width / VB, box.height / VB);
			cx.fillStyle = color.foreground;
		}
		const t = clamp(S.morph, 0, 1);
		for (let e = 0; e < 2; e++) {
			const a = S.from[e]!,
				b = S.to[e]!;
			const path = new Path2D();
			for (let i = 0; i < a.length; i++) {
				const q = a[i]!,
					r = b[i]!;
				const x = q[0] + (r[0] - q[0]) * t;
				const y = q[1] + (r[1] - q[1]) * t;
				if (i === 0) path.moveTo(x, y);
				else path.lineTo(x, y);
			}
			path.closePath();
			cx.fill(path);
		}
		cx.restore();
	};

	const pill = (label: string, onPress: () => void, active: boolean) => (
		<View
			role="button"
			accessibilityLabel={label}
			onPress={onPress}
			style={{
				paddingTop: 5,
				paddingBottom: 5,
				paddingLeft: 9,
				paddingRight: 9,
				borderRadius: 999,
				backgroundColor: active ? color.primary : color.secondary,
			}}
		>
			<Text
				style={{
					fontSize: 11,
					color: active ? color.primaryForeground : color.secondaryForeground,
				}}
			>
				{label}
			</Text>
		</View>
	);

	const pickPortrait = (i: number) => {
		portrait.set(i);
		frame.set(performance.now());
	};

	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<View style={{ width: size, height: size, position: "relative" }}>
				<If when={portrait()}>
					{(i) => (
						<Image
							src={PORTRAITS[i() - 1]!.src}
							accessibilityLabel={PORTRAITS[i() - 1]!.label}
							style={{
								position: "absolute",
								left: 0,
								top: 0,
								width: size,
								height: size,
								objectFit: "fill",
							}}
						/>
					)}
				</If>
				<Canvas
					style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}
					draw={draw}
				/>
			</View>
			{props.controls ? (
				<View style={{ gap: 8, width: size }}>
					<View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
						{pill("原样", () => pickPortrait(0), portrait() === 0)}
						{PORTRAITS.map((p, i) =>
							pill(p.label, () => pickPortrait(i + 1), portrait() === i + 1),
						)}
					</View>
					<View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
						{GROK_FACES.map((_, i) =>
							pill(String(i).padStart(2, "0"), () => expr.set(i), expr() === i),
						)}
					</View>
				</View>
			) : null}
		</View>
	);
}

export function GrokFaceDemo() {
	return <GrokFace controls />;
}

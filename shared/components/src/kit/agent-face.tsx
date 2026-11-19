// AgentFace — procedural eye expressions (20 normalized eye-contour sets) aligned to a
// fixed left-facing spherical gaze with smooth in-place spring morphing.
//
// Contour data: ./agent-face-data.ts
// Portrait face-box specs: ./agent-face-portraits.ts
//
// Each portrait acts purely as a backdrop (either an image asset or a custom TSX renderer);
// the normalized 229x229 eye contours are affine-mapped once into `portrait.face` so
// expressions morph in place without shifting position or head angle.

import {
	Canvas,
	Image,
	Path2D,
	Text,
	View,
	effect,
	reduceMotion,
	signal,
	untracked,
	type CanvasRenderingContext2D,
	type ImageAsset,
	type JSX,
} from "nsh";
import { color } from "./tokens";
import {
	AGENT_EXPRESSIONS,
	AGENT_FACE_IDS,
	type AgentExpression,
	type AgentPoint,
	type AgentRing,
} from "./agent-face-data";

const VB = 229;
const CX = 114.2705;
const CY = 114.228;
const R = 105;
const LOOK_YAW = -0.42; // Fixed left-facing yaw (radians)
const PAIR_CX = CX + R * Math.sin(LOOK_YAW);
const PAIR_CY = CY;

const PORTRAIT_INK = "#2a1a12";
const FACE_ANCHOR_X = 0.47;
const FACE_ANCHOR_Y = 0.42;
const FACE_EYE_SCALE = 1.15;

const DEG = Math.PI / 180;
const PAIR_ROLL_DEG = -6;
/** Per-expression roll tweak (degrees, added to PAIR_ROLL_DEG), keyed by expression ID. */
const EXPR_ROLL_DEG: Readonly<Record<number, number>> = {};
/** Selectable roll angle steps in the gallery controls. */
export const AGENT_FACE_ANGLE_STEPS = [-6, -4, -2, 0, 2, 4, 6] as const;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const centroid = (r: AgentRing): AgentPoint => {
	let x = 0,
		y = 0;
	for (const p of r) {
		x += p[0] / r.length;
		y += p[1] / r.length;
	}
	return [x, y];
};

/** Normalize a raw eye-contour pair onto the fixed left-facing gaze without mutating input. */
function atFixedAngle(expr: AgentExpression): AgentExpression {
	// Mirror horizontally so the gaze faces left
	const m: AgentExpression = [
		expr[0].map(([x, y]) => [2 * CX - x, y] as AgentPoint),
		expr[1].map(([x, y]) => [2 * CX - x, y] as AgentPoint),
	];
	const c0 = centroid(m[0]),
		c1 = centroid(m[1]);
	const pairCx = (c0[0] + c1[0]) / 2,
		pairCy = (c0[1] + c1[1]) / 2;
	const yaw = LOOK_YAW - Math.asin(clamp((pairCx - CX) / R, -1, 1));
	const move = (ring: AgentRing, c: AgentPoint): AgentRing => {
		const base = Math.asin(clamp((c[0] - CX) / R, -1, 1));
		const lon = base + yaw;
		const persp = clamp(
			Math.max(Math.cos(lon), 0.02) / Math.max(Math.cos(base), 0.02),
			0.02,
			2.4,
		);
		const x = CX + R * Math.sin(lon);
		const y = CY + (c[1] - pairCy);
		return ring.map(([px, py]) => [x + (px - c[0]) * persp, y + (py - c[1])] as AgentPoint);
	};
	const moved: AgentExpression = [move(m[0], c0), move(m[1], c1)];
	const mc0 = centroid(moved[0]),
		mc1 = centroid(moved[1]);
	const dx = PAIR_CX - (mc0[0] + mc1[0]) / 2;
	const dy = PAIR_CY - (mc0[1] + mc1[1]) / 2;
	const tilt = Math.atan2(mc1[1] - mc0[1], Math.abs(mc1[0] - mc0[0]));
	const cos = Math.cos(tilt),
		sin = Math.sin(tilt);
	const out: AgentRing[] = [];
	for (const ring of moved) {
		const turned: AgentRing = [];
		for (const [x, y] of ring) {
			const ax = x + dx - PAIR_CX,
				ay = y + dy - PAIR_CY;
			turned.push([PAIR_CX + ax * cos - ay * sin, PAIR_CY + ax * sin + ay * cos] as AgentPoint);
		}
		out.push(turned);
	}
	return [out[0]!, out[1]!];
}

/** 20 normalized expressions: identical position and baseline angle, varying only in contour shape. */
export const AGENT_FACES: AgentExpression[] = AGENT_FACE_IDS.map((i) =>
	atFixedAngle(AGENT_EXPRESSIONS[i]!),
);

/** Portrait backdrop descriptor: either an image asset (`src`) or a custom TSX renderer (`render`). */
export interface AgentFacePortrait {
	label: string;
	src?: ImageAsset | string;
	render?: (size: number) => JSX.Element;
	face: readonly [number, number, number, number];
}

/**
 * Renders procedural agent eyes, optionally mapped onto a portrait backdrop.
 * - `expression`: expression ID from `AGENT_FACE_IDS` (invalid IDs fall back to the first).
 * - `roll`: optional external roll override in degrees.
 * - `portrait`: single backdrop portrait; omit to render eyes only.
 * - `controls` + `portraits`: interactive gallery controls for switching portraits, expressions, and roll.
 */
export function AgentFace(
	props: {
		size?: number;
		expression?: number;
		roll?: number;
		portrait?: AgentFacePortrait;
		controls?: boolean;
		portraits?: readonly AgentFacePortrait[];
		onExpressionChange?: (id: number) => void;
		onRollChange?: (deg: number) => void;
	} = {},
) {
	const size = props.size ?? 320;
	const still = reduceMotion();
	const wanted = Math.trunc(props.expression ?? AGENT_FACE_IDS[0]!);
	const start = Math.max(0, AGENT_FACE_IDS.indexOf(wanted));
	// 0 = Eyes Only, 1..N = props.portraits[i - 1]
	const portrait = signal(props.portraits?.length ? 1 : 0);
	const activePortrait = (): AgentFacePortrait | undefined =>
		props.portraits
			? portrait() > 0
				? props.portraits[portrait() - 1]
				: undefined
			: props.portrait;
	const roll = signal<number[]>(
		AGENT_FACE_IDS.map((id) => props.roll ?? PAIR_ROLL_DEG + (EXPR_ROLL_DEG[id] ?? 0)),
	);
	const initialRoll = props.roll ?? roll()[start]!;

	const S = {
		from: AGENT_FACES[start]!,
		to: AGENT_FACES[start]!,
		rollFrom: initialRoll,
		rollTo: initialRoll,
		morph: 1,
		velocity: 0,
	};
	const frame = signal(0);
	let raf = 0,
		lastMs = 0;

	const snapshot = (): AgentExpression => {
		const t = clamp(S.morph, 0, 1);
		return [
			S.from[0].map(
				(p, i) =>
					[
						p[0] + (S.to[0][i]![0] - p[0]) * t,
						p[1] + (S.to[0][i]![1] - p[1]) * t,
					] as AgentPoint,
			),
			S.from[1].map(
				(p, i) =>
					[
						p[0] + (S.to[1][i]![0] - p[0]) * t,
						p[1] + (S.to[1][i]![1] - p[1]) * t,
					] as AgentPoint,
			),
		];
	};

	const tick = () => {
		const now = performance.now();
		const dt = lastMs ? Math.min(0.05, (now - lastMs) / 1000) : 1 / 60;
		lastMs = now;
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
		S.to = AGENT_FACES[i]!;
		S.rollFrom = S.rollFrom + (S.rollTo - S.rollFrom) * clamp(S.morph, 0, 1);
		S.rollTo = props.roll ?? untracked(() => roll()[i]!);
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
	effect(() => {
		const next = props.expression;
		if (next === undefined) return;
		expr.set(Math.max(0, AGENT_FACE_IDS.indexOf(Math.trunc(next))));
	});
	effect(() => {
		const nextRoll = props.roll;
		if (nextRoll === undefined) return;
		S.rollFrom = nextRoll;
		S.rollTo = nextRoll;
		frame.set(performance.now());
	});
	effect(() => {
		void props.portrait;
		void portrait();
		frame.set(performance.now());
	});

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		const spec = activePortrait();
		cx.clearRect(0, 0, box.width, box.height);
		cx.save();
		if (spec) {
			const [fx, fy, fw, fh] = spec.face;
			const s = ((Math.min(fw, fh) * box.width) / VB) * FACE_EYE_SCALE;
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
		const rollDeg = S.rollFrom + (S.rollTo - S.rollFrom) * t;
		cx.translate(PAIR_CX, PAIR_CY);
		cx.rotate(-rollDeg * DEG);
		cx.translate(-PAIR_CX, -PAIR_CY);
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

	const pickExpr = (i: number) => {
		expr.set(i);
		props.onExpressionChange?.(AGENT_FACE_IDS[i]!);
	};

	const pickRoll = (deg: number) => {
		const next = roll().slice();
		next[expr()] = deg;
		roll.set(next);
		S.rollFrom = deg;
		S.rollTo = deg;
		frame.set(performance.now());
		props.onRollChange?.(deg);
	};

	return (
		<View style={{ gap: 12 }}>
			<View style={{ width: size, height: size, position: "relative" }}>
				<If when={activePortrait()}>
					{(p) =>
						p().render ? (
							<View
								style={{
									position: "absolute",
									left: 0,
									top: 0,
									width: size,
									height: size,
								}}
							>
								{p().render!(size)}
							</View>
						) : p().src ? (
							<Image
								src={p().src!}
								accessibilityLabel={p().label}
								style={{
									position: "absolute",
									left: 0,
									top: 0,
									width: size,
									height: size,
									objectFit: "fill",
								}}
							/>
						) : null
					}
				</If>
				<Canvas
					style={{ position: "absolute", left: 0, top: 0, width: size, height: size }}
					draw={draw}
				/>
			</View>
			{props.controls && props.portraits ? (
				<View style={{ gap: 8, width: size }}>
					<View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
						{pill("Eyes Only", () => pickPortrait(0), portrait() === 0)}
						{props.portraits.map((p, i) =>
							pill(p.label, () => pickPortrait(i + 1), portrait() === i + 1),
						)}
					</View>
					<View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
						{AGENT_FACE_IDS.map((id, i) =>
							pill(String(id).padStart(2, "0"), () => pickExpr(i), expr() === i),
						)}
					</View>
					<View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
						{AGENT_FACE_ANGLE_STEPS.map((deg) =>
							pill(
								`${deg > 0 ? "+" : ""}${deg}°`,
								() => pickRoll(deg),
								roll()[expr()] === deg,
							),
						)}
					</View>
				</View>
			) : null}
		</View>
	);
}

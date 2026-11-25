// AgentHead3D — 1:1 NSH port of open-bot-avatar (v0.5.1).
//
// Renders any open-bot-avatar `AvatarDefinition` (official 7 characters or custom JSON)
// onto NSH's native `<Canvas>` with:
// - Implied 3D volumetric stacked cross-sections (Z-stack & X-stack switching on yaw)
// - Configurable `depth` (0..14, default 6), `color`, `eyeColor`, and `view: { yaw, pitch }`
// - All 6 states (`idle`, `thinking`, `working`, `waiting`, `blocked`, `done`) with full body
//   motion (hop, roll, squash/stretch, 360° done spin), 3D state marks (thinking dots, blocked
//   exclamation), and multi-lane OKLCH gradient ribbons (working & done)
// - Both moods (`neutral`, `happy`) with smooth 420ms pose & eye-outline morphing (`createAnimator`)
// - Interactive drag-to-turn 3D inspection via NSH `PanResponder` (with smooth return to rest)
// - Shared single-rAF scheduler, `reduceMotion()` & `lifecycle()` awareness, and fast static path.
//
// Upstream: https://github.com/DominikScholz/open-bot-avatar (MIT License, Copyright Dominik Scholz)

import {
	Canvas,
	PanResponder,
	View,
	effect,
	lifecycle,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
} from "nsh";
import type { AgentFaceMood, AgentFaceState } from "./agent-face-eyes";
import { characterSpec, type AgentCharacterId } from "./agent-head-characters";
import { createAnimator } from "./oba/animator";
import { paintAvatarFrame } from "./oba/paint-nsh";
import { DEFAULT_COLOR, DEFAULT_DEPTH, DEFAULT_EYE_COLOR, liveFrame } from "./oba/render";
import type { AvatarDefinition, RenderOptions } from "./oba/types";

/** Avatars smaller than this (pt) throttle to SMALL_FPS (matching upstream `dom/mount.ts`). */
const SMALL_SIZE = 128;
const SMALL_FPS = 30;
const FRAME_SLACK_MS = 4;

/** Still avatars pad the 0..100 viewBox slightly so resting 3D depth never clips inside tight boxes. */
const STILL_VIEW = 108;
const STILL_PAD = (STILL_VIEW - 100) / 2;

/** Live canvas overhang fraction per side so working/done ribbons & marks orbit without clipping. */
const LIVE_OVERHANG_RATIO = 0.24;

/** Global shared rAF scheduler: all live avatars share one animation loop (matching `dom/clock.ts`). */
const activeTickers = new Set<(now: number) => void>();
let sharedRaf = 0;
function runSharedRaf(now: number) {
	sharedRaf = 0;
	for (const fn of activeTickers) fn(now);
	if (activeTickers.size > 0) sharedRaf = requestAnimationFrame(runSharedRaf);
}
function registerTicker(fn: (now: number) => void): () => void {
	activeTickers.add(fn);
	if (sharedRaf === 0) sharedRaf = requestAnimationFrame(runSharedRaf);
	return () => {
		activeTickers.delete(fn);
		if (activeTickers.size === 0 && sharedRaf !== 0) {
			cancelAnimationFrame(sharedRaf);
			sharedRaf = 0;
		}
	};
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export interface AgentHead3DProps {
	size?: number;
	/** Official character preset (default `"sprout"`). Ignored when `definition` is passed. */
	character?: AgentCharacterId;
	/** Custom open-bot-avatar JSON definition (100×100 SVG path + eyes). */
	definition?: AvatarDefinition;
	/** Body color (#rgb or #rrggbb). Defaults to the character's color or `#ff6a1a`. */
	color?: string;
	/** Eye color (#rgb or #rrggbb). Defaults to `#151515`. */
	eyeColor?: string;
	/** 3D volume depth, 0 (flat) to 14. Default: 6. */
	depth?: number;
	/** What the bot is doing (default `"idle"`). */
	state?: AgentFaceState;
	/** How the bot feels (default `"neutral"`). `"happy"` turns eyes into happy arcs on any state. */
	mood?: AgentFaceMood;
	/** Fixed gaze direction (-1..1 per axis). */
	lookAt?: { x: number; y: number } | null;
	/** Hold current gaze without drifting back to rest. */
	holdGaze?: boolean;
	/** Extra view rotation in radians on top of the resting 3D angle. */
	view?: { yaw: number; pitch: number };
	/** Enable live motion, blinking, ribbons and transitions (default `true`). */
	animated?: boolean;
	/** Upstream alias for `animated={false}`: render one fixed 3D pose and never animate. */
	still?: boolean;
	/** Allow dragging to rotate the 3D avatar (default `true` when animated, `false` when still). */
	interactive?: boolean;
	/** `true`, `false`, or `"system"` (default: follows OS reduced-motion setting). */
	reducedMotion?: boolean | "system";
	/** Accessible name; defaults to the definition's name. `""` marks decorative. */
	label?: string;
	/** Optional counter trigger that nudges an extra blink/refresh when incremented. */
	blinkTrigger?: () => number;
}

function resolveDefinition(props: AgentHead3DProps): { def: AvatarDefinition; color: string } {
	if (props.definition) {
		return { def: props.definition, color: props.color ?? DEFAULT_COLOR };
	}
	const spec = characterSpec(props.character);
	return { def: spec.definition, color: props.color ?? spec.color };
}

/** Fast static 3D path: single native Canvas recording, zero rAF overhead. */
function StaticAgentHead3D(props: AgentHead3DProps) {
	const size = () => props.size ?? 220;
	const drawStatic = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		const { def, color } = resolveDefinition(props);
		const s = Math.min(box.width, box.height);
		const frame = liveFrame(def, {
			color,
			eyeColor: props.eyeColor ?? DEFAULT_EYE_COLOR,
			depth: props.depth ?? DEFAULT_DEPTH,
			state: props.state ?? "idle",
			mood: props.mood ?? "neutral",
			view: props.view,
			gaze: props.lookAt ?? undefined,
			size: s,
			reducedMotion: true,
		});
		const scale = s / STILL_VIEW;
		const ox = (box.width - s) / 2 + STILL_PAD * scale;
		const oy = (box.height - s) / 2 + STILL_PAD * scale;
		paintAvatarFrame(cx, box, frame, scale, ox, oy);
	};

	const label = () => {
		if (props.label === "") return undefined;
		return props.label ?? resolveDefinition(props).def.name;
	};

	return (
		<View
			accessibilityLabel={label()}
			style={{ width: size(), height: size() }}
		>
			<Canvas style={{ width: size(), height: size() }} draw={drawStatic} />
		</View>
	);
}

export function AgentHead3D(props: AgentHead3DProps) {
	if ((props.animated === false || props.still === true) && !props.blinkTrigger) {
		return <StaticAgentHead3D {...props} />;
	}

	const size = () => props.size ?? 220;
	const isReduced = () =>
		props.reducedMotion === "system" || props.reducedMotion === undefined
			? reduceMotion()
			: props.reducedMotion;
	const isStill = () => props.still === true || props.animated === false;
	const allowDrag = () => props.interactive ?? !isStill();

	const animator = createAnimator();
	const frameTick = signal(0);
	let seq = 0;
	const bump = () => frameTick.set(++seq);

	const S = {
		time: 0,
		timeOffset: 0,
		lastNow: performance.now(),
		dragging: false,
		dragYaw: 0,
		dragPitch: 0,
		dragStartYaw: 0,
		dragStartPitch: 0,
	};

	const panResponder = PanResponder.create({
		onStartShouldSetPanResponder: () => allowDrag(),
		onMoveShouldSetPanResponder: (_, gs) =>
			allowDrag() && (Math.abs(gs.dx) > 2 || Math.abs(gs.dy) > 2),
		onPanResponderGrant: () => {
			S.dragging = true;
			S.dragStartYaw = S.dragYaw;
			S.dragStartPitch = S.dragPitch;
			bump();
		},
		onPanResponderMove: (_, gs) => {
			if (!S.dragging) return;
			const denom = Math.max(80, size());
			S.dragYaw = S.dragStartYaw + (gs.dx / denom) * Math.PI * 1.4;
			S.dragPitch = clamp(S.dragStartPitch - (gs.dy / denom) * Math.PI * 0.9, -1.15, 1.15);
			bump();
		},
		onPanResponderRelease: () => {
			S.dragging = false;
			bump();
		},
		onPanResponderTerminate: () => {
			S.dragging = false;
			bump();
		},
	});

	// Redraw whenever reactive visual options change.
	effect(() => {
		void props.character;
		void props.definition;
		void props.color;
		void props.eyeColor;
		void props.depth;
		void props.state;
		void props.mood;
		void props.lookAt;
		void props.holdGaze;
		void props.view;
		void props.animated;
		void props.still;
		void props.reducedMotion;
		bump();
	});

	// Support external blinkTrigger by aligning the phase to the next blink peak.
	let lastBlink = props.blinkTrigger?.() ?? 0;
	effect(() => {
		const n = props.blinkTrigger?.();
		if (n === undefined || n === lastBlink) return;
		lastBlink = n;
		// Advance time offset to land right in a blink slot without breaking monotonic motion.
		S.timeOffset += 4.2;
		bump();
	});

	// Shared animation loop.
	effect(() => {
		if (isStill()) return;
		if (lifecycle() !== "active") return;
		let alive = true;
		let stopTicker: (() => void) | null = null;
		let lastDraw = -1e9;
		S.lastNow = performance.now();

		const startTimer = setTimeout(() => {
			if (!alive) return;
			S.lastNow = performance.now();
			stopTicker = registerTicker((now) => {
				if (!alive) return;
				const dt = Math.min(0.05, Math.max(0, (now - S.lastNow) / 1000));
				S.lastNow = now;
				S.time += dt;

				// Smoothly spring drag rotation back toward resting view once released.
				let dragSettling = false;
				if (!S.dragging && (Math.abs(S.dragYaw) > 0.002 || Math.abs(S.dragPitch) > 0.002)) {
					const k = 1 - Math.exp(-dt / 0.24);
					S.dragYaw *= 1 - k;
					S.dragPitch *= 1 - k;
					if (Math.abs(S.dragYaw) <= 0.002) S.dragYaw = 0;
					if (Math.abs(S.dragPitch) <= 0.002) S.dragPitch = 0;
					dragSettling = true;
				}

				const reduced = isReduced();
				if (reduced && !S.dragging && !dragSettling) {
					return;
				}

				const s = size();
				const minGapMs = s < SMALL_SIZE ? 1000 / SMALL_FPS - FRAME_SLACK_MS : 0;
				if (minGapMs <= 0 || now - lastDraw >= minGapMs) {
					lastDraw = now;
					bump();
				}
			});
		}, 60);

		return () => {
			alive = false;
			clearTimeout(startTimer);
			stopTicker?.();
		};
	});

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frameTick();
		const { def, color } = resolveDefinition(props);
		const s = size();
		const reduced = isReduced() || isStill();
		const now = performance.now();
		const step = animator.step({
			now,
			state: props.state ?? "idle",
			mood: props.mood ?? "neutral",
			target: props.lookAt ?? null,
			hold: props.holdGaze || S.dragging,
			reducedMotion: reduced,
		});

		const baseYaw = props.view?.yaw ?? 0;
		const basePitch = props.view?.pitch ?? 0;
		const totalYaw = baseYaw + S.dragYaw;
		const totalPitch = basePitch + S.dragPitch;
		const view =
			totalYaw !== 0 || totalPitch !== 0 ? { yaw: totalYaw, pitch: totalPitch } : undefined;

		const options: RenderOptions = {
			color,
			eyeColor: props.eyeColor ?? DEFAULT_EYE_COLOR,
			depth: props.depth ?? DEFAULT_DEPTH,
			state: props.state ?? "idle",
			mood: props.mood ?? "neutral",
			stateAge: step.stateAge,
			motionBlend: step.motionBlend,
			size: s,
			time: S.time + S.timeOffset,
			gaze: step.gaze,
			view,
			reducedMotion: reduced,
		};

		const frame = liveFrame(def, options);
		const overhang = Math.round(s * LIVE_OVERHANG_RATIO);
		const scale = s / 100;
		paintAvatarFrame(cx, box, frame, scale, overhang, overhang);
	};

	const label = () => {
		if (props.label === "") return undefined;
		return props.label ?? resolveDefinition(props).def.name;
	};

	const overhang = () => Math.round(size() * LIVE_OVERHANG_RATIO);
	const canvasSize = () => size() + overhang() * 2;

	return (
		<View
			{...(allowDrag() ? panResponder.panHandlers : {})}
			accessibilityLabel={label()}
			style={{
				width: size(),
				height: size(),
				position: "relative",
				cursor: allowDrag() ? "grab" : undefined,
			}}
		>
			<Canvas
				style={{
					position: "absolute",
					left: -overhang(),
					top: -overhang(),
					width: canvasSize(),
					height: canvasSize(),
				}}
				draw={draw}
			/>
		</View>
	);
}

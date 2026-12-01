// Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar)
// Copyright (c) Dominik Scholz — MIT License
//
// 1:1 NSH Canvas 2D painter ported from `packages/core/src/dom/paint.ts` and
// `packages/core/src/dom/eye.ts`. Paints an `AvatarFrame` (stacked 3D slices,
// surface-projected eyes, thinking/blocked marks, and gradient ribbons) onto
// NSH's native `<Canvas>` (`CanvasRenderingContext2D` + `Path2D`).

import { Path2D, type CanvasRenderingContext2D } from "nsgo";
import type { AvatarFrame, EyeMark, FramePath, Matrix } from "./render";

export interface Bounds {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

interface Section {
	d: string;
	box: FramePath["box"];
	path: Path2D;
	rule: "evenodd" | "nonzero";
	round: boolean;
}

const MAX_SECTIONS = 4096;
const sections = new Map<string, Section>();

/** Bounding box of an eye mark in face-plane coordinates (ported 1:1 from `dom/eye.ts`). */
export function eyeBox(mark: EyeMark): FramePath["box"] {
	if (mark.shape === "pill") {
		return { x: mark.x, y: mark.y, w: mark.width, h: mark.height };
	}
	const reach = mark.shape === "arc" ? mark.strokeWidth : 0;
	const nums = (mark.d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (let i = 0; i < nums.length; i += 2) {
		const x = nums[i]!;
		const y = nums[i + 1]!;
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (y < minY) minY = y;
		if (y > maxY) maxY = y;
	}
	if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 };
	const x = minX - reach;
	const y = minY - reach;
	return { x, y, w: maxX + reach - x, h: maxY + reach - y };
}

/** Fill or stroke an eye mark in the context's current styles (ported 1:1 from `dom/eye.ts`). */
export function paintEye(ctx: CanvasRenderingContext2D, mark: EyeMark) {
	if (mark.shape === "path") {
		ctx.fill(new Path2D(mark.d));
		return;
	}
	if (mark.shape === "arc") {
		ctx.lineWidth = mark.strokeWidth;
		ctx.lineCap = "round";
		ctx.stroke(new Path2D(mark.d));
		return;
	}
	const { x, y, width: w, height: h, radius: r } = mark;
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
	ctx.fill();
}

/**
 * Each shape's matrix with `frame.root` applied, and the bounds of everything
 * painted in viewBox units (ported 1:1 from `dom/paint.ts`).
 */
export function framePlacement(frame: AvatarFrame): { matrices: Matrix[]; bounds: Bounds } {
	const boxes = new Map(frame.paths.map((p) => [p.id, p.box]));
	const [ra, rb, rc, rd, re, rf] = frame.root;
	const bounds: Bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
	const add = (m: Matrix, x: number, y: number) => {
		const X = m[0] * x + m[2] * y + m[4];
		const Y = m[1] * x + m[3] * y + m[5];
		if (X < bounds.x0) bounds.x0 = X;
		if (X > bounds.x1) bounds.x1 = X;
		if (Y < bounds.y0) bounds.y0 = Y;
		if (Y > bounds.y1) bounds.y1 = Y;
	};
	const matrices = frame.shapes.map((shape) => {
		const [a, b, c, d, e, f] = shape.matrix;
		const m: Matrix = [
			ra * a + rc * b,
			rb * a + rd * b,
			ra * c + rc * d,
			rb * c + rd * d,
			ra * e + rc * f + re,
			rb * e + rd * f + rf,
		];
		const box =
			shape.kind === "slice"
				? boxes.get(shape.path)
				: shape.kind === "eye"
					? eyeBox(shape.mark)
					: shape.box;
		if (box) {
			add(m, box.x, box.y);
			add(m, box.x + box.w, box.y);
			add(m, box.x, box.y + box.h);
			add(m, box.x + box.w, box.y + box.h);
		}
		return m;
	});
	return { matrices, bounds };
}

/**
 * Paint one `AvatarFrame` onto an NSH `CanvasRenderingContext2D`.
 *
 * - `scale`: points per viewBox unit (typically `avatarSize / 100`, matching upstream `paintCanvas`).
 * - `offsetX`, `offsetY`: canvas-point offset where viewBox `(0, 0)` sits.
 * - `fill`, `ink`: optional color overrides (default `frame.color` / `frame.ink`).
 */
export function paintAvatarFrame(
	ctx: CanvasRenderingContext2D,
	box: { width: number; height: number },
	frame: AvatarFrame,
	scale: number,
	offsetX: number,
	offsetY: number,
	fill = frame.color,
	ink = frame.ink,
) {
	if (scale <= 0) return;

	if (sections.size > MAX_SECTIONS) sections.clear();
	for (const { id, d, evenOdd, box: pBox, round } of frame.paths) {
		const known = sections.get(id);
		if (!known || known.d !== d || known.round !== (round === true)) {
			sections.set(id, {
				d,
				box: pBox,
				path: new Path2D(d),
				rule: evenOdd ? "evenodd" : "nonzero",
				round: round === true,
			});
		}
	}

	const { matrices } = framePlacement(frame);

	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, box.width, box.height);
	ctx.lineCap = "round";
	ctx.strokeStyle = ink;
	ctx.fillStyle = fill;

	for (let i = 0; i < frame.shapes.length; i++) {
		const shape = frame.shapes[i]!;
		const m = matrices[i]!;
		ctx.setTransform(
			scale * m[0],
			scale * m[1],
			scale * m[2],
			scale * m[3],
			scale * m[4] + offsetX,
			scale * m[5] + offsetY,
		);
		if (shape.kind === "slice") {
			const section = sections.get(shape.path);
			if (section) {
				ctx.fill(section.path, section.rule);
			}
		} else if (shape.kind === "eye") {
			ctx.fillStyle = ink;
			paintEye(ctx, shape.mark);
			ctx.fillStyle = fill;
		} else {
			const g = shape.gradient;
			const paint = ctx.createLinearGradient(g.x1, g.y1, g.x2, g.y2);
			const last = Math.max(1, g.stops.length - 1);
			for (let s = 0; s < g.stops.length; s++) {
				paint.addColorStop(s / last, g.stops[s]!);
			}
			ctx.fillStyle = paint;
			ctx.fill(new Path2D(shape.d));
			ctx.fillStyle = fill;
		}
	}

	ctx.setTransform(1, 0, 0, 1, 0, 0);
}

// Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar)
// Copyright (c) Dominik Scholz — MIT License
//
// True 3D orthographic projection for volumetric cross-section slices and
// surface tangent-plane eye placement.

import type { Bounds, Point } from "./path";
import type { EyePlane, Vec3, Volume, VolumeSlice } from "./volume";

/** 2D affine transform matrix `[a, b, c, d, e, f]` matching Canvas2D `setTransform`. */
export type Matrix = [number, number, number, number, number, number];

export interface ViewBasis {
	cY: number;
	sY: number;
	cP: number;
	sP: number;
	/** cos(yaw) * cos(pitch): > 0 when the front faces the viewer. */
	facing: number;
}

/** Closest on-screen spacing, px, between cross-sections a small live avatar keeps. */
const SLICE_GAP_PX = 0.75;

export function mul(m: Matrix, n: Matrix): Matrix {
	return [
		m[0] * n[0] + m[2] * n[1],
		m[1] * n[0] + m[3] * n[1],
		m[0] * n[2] + m[2] * n[3],
		m[1] * n[2] + m[3] * n[3],
		m[0] * n[4] + m[2] * n[5] + m[4],
		m[1] * n[4] + m[3] * n[5] + m[5],
	];
}

export function translate(x: number, y: number): Matrix {
	return [1, 0, 0, 1, x, y];
}

export function about(x: number, y: number, m: Matrix): Matrix {
	return mul(translate(x, y), mul(m, translate(-x, -y)));
}

export function pivotOf(b: Bounds): Point {
	return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
}

export function viewBasis(yaw: number, pitch: number): ViewBasis {
	const cY = Math.cos(yaw);
	const cP = Math.cos(pitch);
	return { cY, sY: Math.sin(yaw), cP, sP: Math.sin(pitch), facing: cY * cP };
}

/** Toward-viewer component of a model-space direction under this view (1 = straight at viewer). */
export function facingOf(v: ViewBasis, [x, y, z]: Vec3): number {
	return v.sP * y + v.cP * (-v.sY * x + v.cY * z);
}

/** True when the eye's surface tangent plane faces the viewer (disappears naturally at the limb). */
export function eyeVisible(v: ViewBasis, plane: EyePlane): boolean {
	return facingOf(v, [-plane.dzdx, -plane.dzdy, 1]) > 1e-6;
}

/**
 * Orthographic projection of the plane at depth z, pivoting on `pivot` at z = 0.
 * Yaw turns about the vertical axis, then pitch tips about the horizontal axis.
 */
export function planeMatrix(v: ViewBasis, z: number, pivot: Point): Matrix {
	const [cx, cy] = pivot;
	return [
		v.cY,
		v.sY * v.sP,
		0,
		v.cP,
		cx - v.cY * cx + v.sY * z,
		cy - v.cP * cy - v.sY * v.sP * cx - v.cY * v.sP * z,
	];
}

/** Projection of the side plane x = x0, whose local coordinates are (u = -z, y). */
export function sidePlaneMatrix(v: ViewBasis, x0: number, pivot: Point): Matrix {
	const [cx, cy] = pivot;
	return [
		-v.sY,
		v.cY * v.sP,
		0,
		v.cP,
		cx + v.cY * (x0 - cx),
		cy - v.cP * cy + v.sY * v.sP * (x0 - cx),
	];
}

/** Projection matrix for an eye resting on its host surface's tangent plane. */
export function eyeMatrix(v: ViewBasis, { x, y, z, dzdx, dzdy }: EyePlane, pivot: Point): Matrix {
	const m = planeMatrix(v, z - x * dzdx - y * dzdy, pivot);
	m[0] += v.sY * dzdx;
	m[1] -= v.cY * v.sP * dzdx;
	m[2] += v.sY * dzdy;
	m[3] -= v.cY * v.sP * dzdy;
	return m;
}

/** Which slice stack faces the viewer more: front-facing z-planes or side-facing x-planes. */
export function activeStack(v: ViewBasis): "z" | "x" {
	return Math.abs(v.cY) >= Math.abs(v.sY) ? "z" : "x";
}

/** Whether a slice of the active stack shows: z-slices hidden behind the core are skipped. */
export function sliceCull(v: ViewBasis): (s: Pick<VolumeSlice, "axis" | "at" | "inset">) => boolean {
	const sweep = Math.hypot(v.sY, v.cY * v.sP);
	const inset = Math.min(Math.abs(v.cY), Math.abs(v.cP));
	return (s) => s.axis !== "z" || s.inset <= 0 || Math.abs(s.at) * sweep > s.inset * inset;
}

/** Per-slice keep mask at rendered `size` px so small avatars stay crisp and fast. */
export function sliceDetail(vol: Volume, stack: "z" | "x", size: number): boolean[] {
	const px = Number.isFinite(size) && size > 0 ? Math.round(size) : 0;
	const gap = px ? (SLICE_GAP_PX * 100) / px : 0;
	return vol.parts.flatMap((part) => {
		const slices = stack === "z" ? part.zSlices : part.xSlices;
		let last = -Infinity;
		return slices.map((s, j) => {
			const core = s.axis === "z" && s.at === 0 && s.inset === 0;
			const kept = core || j === 0 || j === slices.length - 1 || s.at - last >= gap;
			if (kept) last = s.at;
			return kept;
		});
	});
}

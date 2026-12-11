package kit

// [INPUT]: 移植自旧 oba/projection.ts（正交投影：yaw/pitch 视图基、平面矩阵、眼位切平面矩阵、切片保留掩码）
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [OUTPUT]: 提供 h3Matrix 运算、h3ViewBasis、h3PlaneMatrixInto、h3EyeMatrix、h3EyeVisible 与 h3SliceDetail
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（投影）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import "math"

// h3Matrix 是 2D 仿射矩阵 [a b c d e f]（Canvas2D setTransform 口径）。
type h3Matrix [6]float64

// h3Mul 矩阵乘法 m*n。
func h3Mul(m, n h3Matrix) h3Matrix {
	return h3Matrix{
		m[0]*n[0] + m[2]*n[1],
		m[1]*n[0] + m[3]*n[1],
		m[0]*n[2] + m[2]*n[3],
		m[1]*n[2] + m[3]*n[3],
		m[0]*n[4] + m[2]*n[5] + m[4],
		m[1]*n[4] + m[3]*n[5] + m[5],
	}
}

// h3MulInto 就地矩阵乘 out = m*n。
func h3MulInto(m, n h3Matrix, out *h3Matrix) {
	m0, m1, m2, m3, m4, m5 := m[0], m[1], m[2], m[3], m[4], m[5]
	n0, n1, n2, n3, n4, n5 := n[0], n[1], n[2], n[3], n[4], n[5]
	out[0] = m0*n0 + m2*n1
	out[1] = m1*n0 + m3*n1
	out[2] = m0*n2 + m2*n3
	out[3] = m1*n2 + m3*n3
	out[4] = m0*n4 + m2*n5 + m4
	out[5] = m1*n4 + m3*n5 + m5
}

// h3Translate 平移矩阵。
func h3Translate(x, y float64) h3Matrix { return h3Matrix{1, 0, 0, 1, x, y} }

// h3About 绕 (x,y) 枢轴的复合变换。
func h3About(x, y float64, m h3Matrix) h3Matrix {
	return h3Mul(h3Translate(x, y), h3Mul(m, h3Translate(-x, -y)))
}

// h3PivotOf 求包围盒中心枢轴。
func h3PivotOf(b h3Bounds) h3Pt {
	return h3Pt{(b.MinX + b.MaxX) / 2, (b.MinY + b.MaxY) / 2}
}

// h3ViewBasis 是视角基（yaw/pitch 的三角值）。
type h3ViewBasis struct {
	CY, SY float64
	CP, SP float64
	// Facing 是 cos(yaw)*cos(pitch)：>0 表示正面朝向观察者。
	Facing float64
}

// h3ViewBasisOf 由 yaw/pitch 求视图基。
func h3ViewBasisOf(yaw, pitch float64) h3ViewBasis {
	cY := math.Cos(yaw)
	cP := math.Cos(pitch)
	return h3ViewBasis{CY: cY, SY: math.Sin(yaw), CP: cP, SP: math.Sin(pitch), Facing: cY * cP}
}

// h3FacingOf 求模型方向的朝观察者分量（1 = 正对观察者）。
func h3FacingOf(v h3ViewBasis, x, y, z float64) float64 {
	return v.SP*y + v.CP*(-v.SY*x+v.CY*z)
}

// h3EyeVisible 判眼位切平面是否朝向观察者。
func h3EyeVisible(v h3ViewBasis, plane h3EyePlane) bool {
	return h3FacingOf(v, -plane.Dzdx, -plane.Dzdy, 1) > 1e-6
}

// h3PlaneMatrixInto 就地写深度 z 平面的正交投影矩阵（枢轴在 z=0）。
func h3PlaneMatrixInto(v h3ViewBasis, z float64, pivot h3Pt, out *h3Matrix) {
	cx, cy := pivot[0], pivot[1]
	out[0] = v.CY
	out[1] = v.SY * v.SP
	out[2] = 0
	out[3] = v.CP
	out[4] = cx - v.CY*cx + v.SY*z
	out[5] = cy - v.CP*cy - v.SY*v.SP*cx - v.CY*v.SP*z
}

// h3PlaneMatrix 求深度 z 平面投影矩阵。
func h3PlaneMatrix(v h3ViewBasis, z float64, pivot h3Pt) h3Matrix {
	var out h3Matrix
	h3PlaneMatrixInto(v, z, pivot, &out)
	return out
}

// h3EyeMatrix 求眼位切平面的投影矩阵。
func h3EyeMatrix(v h3ViewBasis, plane h3EyePlane, pivot h3Pt) h3Matrix {
	m := h3PlaneMatrix(v, plane.Z-plane.X*plane.Dzdx-plane.Y*plane.Dzdy, pivot)
	m[0] += v.SY * plane.Dzdx
	m[1] -= v.CY * v.SP * plane.Dzdx
	m[2] += v.SY * plane.Dzdy
	m[3] -= v.CY * v.SP * plane.Dzdy
	return m
}

// h3SliceDetail 求渲染尺寸 px 下的切片保留掩码（小头像跳过间距不足的截面）。
func h3SliceDetail(vol h3Volume, stack string, size float64, gapPx float64) []bool {
	px := 0
	if !math.IsInf(size, 0) && !math.IsNaN(size) && size > 0 {
		px = int(math.Round(size))
	}
	gap := 0.0
	if px != 0 {
		gap = (gapPx * 100) / float64(px)
	}
	out := []bool{}
	for _, part := range vol.Parts {
		slices := part.ZSlices
		if stack == "x" {
			slices = part.XSlices
		}
		last := math.Inf(-1)
		for j, s := range slices {
			core := s.Axis == "z" && s.At == 0 && s.Inset == 0
			kept := core || j == 0 || j == len(slices)-1 || s.At-last >= gap
			if kept {
				last = s.At
			}
			out = append(out, kept)
		}
	}
	return out
}

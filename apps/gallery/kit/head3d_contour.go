package kit

// [INPUT]: 移植自旧 oba/contour.ts（采样标量场的等值线：行进方块追踪成闭合环并简化）
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [OUTPUT]: 提供 h3Field、h3RunRange、h3RunsOf、h3ContourOutlines、h3ContourLoops 与 h3SimplifyLoop
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（截面轮廓生成）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import "math"

// h3Field 是采样标量场（行优先 nx*ny，最外圈应低于任一水平）。
type h3Field struct {
	Values []float64
	Nx     int
	Ny     int
	X0     float64
	Y0     float64
	Step   float64
}

// h3Run 是每行每 run 的单元格数（旧 RUN）。
const h3Run = 8

// h3RunsOf 求一行 n 采样宽的 run 数。
func h3RunsOf(nx int) int { return (nx - 1 + h3Run - 1) / h3Run }

// h3RunRange 求每个 run 触及样本的最小/最大（两行合并）。
func h3RunRange(values []float64, nx, ny int) (minOut, maxOut []float64) {
	runs := h3RunsOf(nx)
	lo := make([]float64, runs*ny)
	hi := make([]float64, runs*ny)
	for j := 0; j < ny; j++ {
		for r := 0; r < runs; r++ {
			a := infPos()
			b := infNeg()
			end := j*nx + minInt(nx-1, (r+1)*h3Run)
			for k := j*nx + r*h3Run; k <= end; k++ {
				v := values[k]
				if v < a {
					a = v
				}
				if v > b {
					b = v
				}
			}
			lo[j*runs+r] = a
			hi[j*runs+r] = b
		}
	}
	n := runs * maxInt(0, ny-1)
	minOut = make([]float64, n)
	maxOut = make([]float64, n)
	for k := 0; k < n; k++ {
		minOut[k] = h3MinF(lo[k], lo[k+runs])
		maxOut[k] = h3MaxF(hi[k], hi[k+runs])
	}
	return minOut, maxOut
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
func h3MinF(a, b float64) float64 {
	if a < b {
		return a
	}
	return b
}
func h3MaxF(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}
func infPos() float64 { return 1.7976931348623157e308 }
func infNeg() float64 { return -1.7976931348623157e308 }

// 追踪 scratch（调用间保留，与旧实现同口径）。
var h3LinkA, h3LinkB []int32
var h3Passed []uint8
var h3Order = make([]int32, 256)
var h3Traced []float64
var h3Ends = make([]int32, 16)

func h3Trace(field h3Field, level float64, flat []uint8) int {
	values, nx, ny := field.Values, field.Nx, field.Ny
	if len(h3LinkA) < 2*nx*ny {
		h3LinkA = make([]int32, 2*nx*ny)
		h3LinkB = make([]int32, 2*nx*ny)
		for i := range h3LinkA {
			h3LinkA[i] = -1
			h3LinkB[i] = -1
		}
		h3Passed = make([]uint8, 2*nx*ny)
	}
	a, b := h3LinkA, h3LinkB
	count := 0
	join := func(p, q int) {
		if a[p] < 0 {
			if count == len(h3Order) {
				grown := make([]int32, 2*count)
				copy(grown, h3Order)
				h3Order = grown
			}
			h3Order[count] = int32(p)
			count++
			a[p] = int32(q)
		} else {
			b[p] = int32(q)
		}
	}
	link := func(p, q int) {
		join(p, q)
		join(q, p)
	}
	runs := h3RunsOf(nx)
	for j := 0; j < ny-1; j++ {
		row := j * nx
		for r := 0; r < runs; r++ {
			if flat != nil && flat[j*runs+r] != 0 {
				continue
			}
			i := r * h3Run
			end := minInt(nx-1, i+h3Run)
			tl := values[row+i]-level >= 0
			bl := values[row+nx+i]-level >= 0
			for ; i < end; i++ {
				tr := values[row+i+1]-level >= 0
				br := values[row+nx+i+1]-level >= 0
				if tl != tr || tr != br || br != bl {
					top := 2 * (row + i)
					bottom := 2 * (row + nx + i)
					left := top + 1
					right := top + 3
					if tl == br && tr == bl {
						center := ((values[row+i]-level)+(values[row+i+1]-level)+(values[row+nx+i+1]-level)+(values[row+nx+i]-level))/4 >= 0
						if tl == center {
							link(top, right)
							link(bottom, left)
						} else {
							link(left, top)
							link(right, bottom)
						}
					} else if tl != tr {
						if tr != br {
							link(top, right)
						} else if br != bl {
							link(top, bottom)
						} else {
							link(top, left)
						}
					} else if tr != br {
						if br != bl {
							link(right, bottom)
						} else {
							link(right, left)
						}
					} else {
						link(bottom, left)
					}
				}
				tl = tr
				bl = br
			}
		}
	}
	if len(h3Traced) < 2*count {
		h3Traced = make([]float64, 4*count)
	}
	xy := h3Traced
	n := 0
	loops := 0
	for k := 0; k < count; k++ {
		if h3Passed[h3Order[k]] != 0 {
			continue
		}
		prev := -1
		cur := int(h3Order[k])
		for h3Passed[cur] == 0 {
			h3Passed[cur] = 1
			idx := cur >> 1
			i := idx % nx
			j := (idx - i) / nx
			v := values[idx] - level
			if cur&1 != 0 {
				t := v / (v - (values[idx+nx] - level))
				xy[n] = field.X0 + float64(i)*field.Step
				xy[n+1] = field.Y0 + (float64(j)+t)*field.Step
			} else {
				t := v / (v - (values[idx+1] - level))
				xy[n] = field.X0 + (float64(i)+t)*field.Step
				xy[n+1] = field.Y0 + float64(j)*field.Step
			}
			n += 2
			next := int(a[cur])
			if next == prev || h3Passed[next] != 0 {
				next = int(b[cur])
				if next < 0 || next == prev || h3Passed[next] != 0 {
					break
				}
			}
			prev = cur
			cur = next
		}
		if loops == len(h3Ends) {
			grown := make([]int32, 2*loops)
			copy(grown, h3Ends)
			h3Ends = grown
		}
		h3Ends[loops] = int32(n)
		loops++
	}
	for k := 0; k < count; k++ {
		a[h3Order[k]] = -1
		b[h3Order[k]] = -1
		h3Passed[h3Order[k]] = 0
	}
	return loops
}

func h3PointsOf(xy []float64, start, end int, keep []uint8) []h3Pt {
	loop := []h3Pt{}
	for k := start; k < end; k += 2 {
		if keep == nil || keep[(k-start)>>1] != 0 {
			loop = append(loop, h3Pt{xy[k], xy[k+1]})
		}
	}
	return loop
}

// h3ContourLoops 求场跨越 level 的闭合环（内侧 = 值 ≥ level）。
func h3ContourLoops(field h3Field, level float64, flat []uint8) [][]h3Pt {
	loops := [][]h3Pt{}
	n := h3Trace(field, level, flat)
	start := 0
	for k := 0; k < n; k++ {
		if int(h3Ends[k])-start >= 6 {
			loops = append(loops, h3PointsOf(h3Traced, start, int(h3Ends[k]), nil))
		}
		start = int(h3Ends[k])
	}
	return loops
}

// h3ContourOutlines 同 contourLoops，但每环经 simplify 简化并剔除不足 3 点者。
func h3ContourOutlines(field h3Field, level, tolerance float64, flat []uint8) [][]h3Pt {
	loops := [][]h3Pt{}
	n := h3Trace(field, level, flat)
	start := 0
	for k := 0; k < n; k++ {
		points := (int(h3Ends[k]) - start) >> 1
		if points < 3 {
			start = int(h3Ends[k])
			continue
		}
		if points <= 8 {
			loops = append(loops, h3PointsOf(h3Traced, start, int(h3Ends[k]), nil))
		} else {
			keep := h3Simplify(h3Traced, start, points, tolerance)
			kept := 0
			for q := 0; q < points; q++ {
				kept += int(keep[q])
			}
			if kept >= 3 {
				loops = append(loops, h3PointsOf(h3Traced, start, int(h3Ends[k]), keep))
			}
		}
		start = int(h3Ends[k])
	}
	return loops
}

const h3Clear = 1e-9

var h3Kept []uint8
var h3Chains []int

// h3Simplify 对闭合环作 Ramer-Douglas-Peucker，返回保留标记（下次调用前有效）。
func h3Simplify(xy []float64, start, n int, tolerance float64) []uint8 {
	if len(h3Kept) < n {
		h3Kept = make([]uint8, 2*n)
	}
	keep := h3Kept
	for i := 0; i < n; i++ {
		keep[i] = 0
	}
	x0 := xy[start]
	y0 := xy[start+1]
	far := 0
	top := -1.0
	next := -1.0
	for k := 1; k < n; k++ {
		dx := xy[start+2*k] - x0
		dy := xy[start+2*k+1] - y0
		d := dx*dx + dy*dy
		if d > top {
			next = top
			top = d
			far = k
		} else if d > next {
			next = d
		}
	}
	if next >= top*(1-h3Clear) {
		best := -1.0
		far = 0
		for k := 1; k < n; k++ {
			d := math.Hypot(xy[start+2*k]-x0, xy[start+2*k+1]-y0)
			if d > best {
				best = d
				far = k
			}
		}
	}
	keep[0] = 1
	keep[far] = 1
	if len(h3Chains) < 4 {
		h3Chains = make([]int, 64)
	}
	open := 0
	push := func(v int) {
		if open+4 > len(h3Chains) {
			grown := make([]int, 2*len(h3Chains))
			copy(grown, h3Chains)
			h3Chains = grown
		}
		h3Chains[open] = v
		open++
	}
	push(0)
	push(far)
	push(far)
	push(n)
	for open > 0 {
		open--
		e := h3Chains[open]
		open--
		s := h3Chains[open]
		ax := xy[start+2*s]
		ay := xy[start+2*s+1]
		dx := xy[start+2*(e%n)] - ax
		dy := xy[start+2*(e%n)+1] - ay
		idx := -1
		lead := -1.0
		second := -1.0
		for k := s + 1; k < e; k++ {
			d := math.Abs(dx*(ay-xy[start+2*k+1]) - dy*(ax-xy[start+2*k]))
			if d > lead {
				second = lead
				lead = d
				idx = k
			} else if d > second {
				second = d
			}
		}
		bar := tolerance * math.Sqrt(dx*dx+dy*dy)
		if lead <= bar*(1-h3Clear) && bar > 0 {
			idx = -1
		} else if !(lead > bar*(1+h3Clear) && second < lead*(1-h3Clear)) {
			length := math.Hypot(dx, dy)
			max := tolerance
			idx = -1
			for k := s + 1; k < e; k++ {
				px := xy[start+2*k]
				py := xy[start+2*k+1]
				var d float64
				if length == 0 {
					d = math.Hypot(px-ax, py-ay)
				} else {
					d = math.Abs(dx*(ay-py)-dy*(ax-px)) / length
				}
				if d > max {
					max = d
					idx = k
				}
			}
		}
		if idx >= 0 {
			keep[idx] = 1
			push(s)
			push(idx)
			push(idx)
			push(e)
		}
	}
	return keep
}

// h3SimplifyLoop 对闭合环作 RDP。
func h3SimplifyLoop(loop []h3Pt, tolerance float64) []h3Pt {
	if len(loop) <= 8 {
		return loop
	}
	xy := make([]float64, 2*len(loop))
	for k, q := range loop {
		xy[2*k] = q[0]
		xy[2*k+1] = q[1]
	}
	keep := h3Simplify(xy, 0, len(loop), tolerance)
	out := []h3Pt{}
	for k, q := range loop {
		if keep[k] != 0 {
			out = append(out, q)
		}
	}
	return out
}

// h3SimplifiedLoop 是 xy 中 n 点的简化环（xy 为 x、y 交错）。
func h3SimplifiedLoop(xy []float64, n int, tolerance float64) []h3Pt {
	if n <= 8 {
		return h3PointsOf(xy, 0, 2*n, nil)
	}
	return h3PointsOf(xy, 0, 2*n, h3Simplify(xy, 0, n, tolerance))
}

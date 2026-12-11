package kit

// [INPUT]: 移植自旧 oba/path.ts（受限 SVG 路径解析/规范化/展平，命令集 M L H V C S Q T A Z 绝对与相对形式）
// [INPUT]: Adapted from open-bot-avatar (https://github.com/DominikScholz/open-bot-avatar), Copyright (c) Dominik Scholz — MIT License
// [OUTPUT]: 提供 h3Pt、h3Seg、h3ParsePath、h3SerializePath、h3FlattenPath、h3Winding、h3IsInside、h3BoundsOf、h3FilledArea、h3SplitSubpaths 与 h3EdgeBands（直算实现，与旧带索引版结果一致）
// [POS]: gallery/kit 的 AgentHead3D 本体基础层（路径几何）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
)

// h3Pt 是二维点（旧 Point 元组等价）。
type h3Pt [2]float64

// h3Seg 是归一化段（绝对 M/L/C/Q/A/Z）。
type h3Seg struct {
	C              byte
	X, Y           float64
	X1, Y1, X2, Y2 float64
	Rx, Ry, Rot    float64
	Large, Sweep   int
}

const h3Flatness = 0.02

var h3ArgCount = map[byte]int{'M': 2, 'L': 2, 'H': 1, 'V': 1, 'C': 6, 'S': 4, 'Q': 4, 'T': 2, 'A': 7, 'Z': 0}

type h3Token struct {
	cmd   byte
	num   float64
	isCmd bool
}

func h3Tokenize(d string) ([]h3Token, error) {
	tokens := []h3Token{}
	i := 0
	isDigit := func(c byte) bool { return c >= '0' && c <= '9' }
	for i < len(d) {
		c := d[i]
		if c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == ',' {
			i++
			continue
		}
		if strings.IndexByte("MmLlHhVvCcSsQqTtAaZz", c) >= 0 {
			tokens = append(tokens, h3Token{cmd: c, isCmd: true})
			i++
			continue
		}
		if isDigit(c) || c == '+' || c == '-' || c == '.' {
			start := i
			if c == '+' || c == '-' {
				i++
			}
			digits := 0
			for i < len(d) && isDigit(d[i]) {
				i++
				digits++
			}
			if i < len(d) && d[i] == '.' {
				i++
				for i < len(d) && isDigit(d[i]) {
					i++
					digits++
				}
			}
			if digits == 0 {
				return nil, fmt.Errorf("h3: cannot parse number near %q", d[start:])
			}
			if i < len(d) && (d[i] == 'e' || d[i] == 'E') {
				j := i + 1
				if j < len(d) && (d[j] == '+' || d[j] == '-') {
					j++
				}
				k := j
				for k < len(d) && isDigit(d[k]) {
					k++
				}
				if k > j {
					i = k
				}
			}
			v, err := strconv.ParseFloat(d[start:i], 64)
			if err != nil {
				return nil, fmt.Errorf("h3: cannot parse number near %q", d[start:])
			}
			tokens = append(tokens, h3Token{num: v})
			continue
		}
		return nil, fmt.Errorf("h3: unsupported character %q", string(c))
	}
	return tokens, nil
}

// h3ParsePath 解析并归一为绝对 M/L/C/Q/A/Z 段；非法返回错误。
func h3ParsePath(d string) ([]h3Seg, error) {
	if strings.TrimSpace(d) == "" {
		return nil, fmt.Errorf("h3: path is empty")
	}
	if len(d) > 6000 {
		return nil, fmt.Errorf("h3: path longer than 6000 characters")
	}
	tokens, err := h3Tokenize(d)
	if err != nil {
		return nil, err
	}
	out := []h3Seg{}
	i := 0
	var cx, cy, sx, sy float64
	var prevC, prevQ *[2]float64
	var cmd byte
	subpaths := 0
	open := false
	for i < len(tokens) {
		t := tokens[i]
		if t.isCmd {
			cmd = t.cmd
			i++
			if cmd == 'Z' || cmd == 'z' {
				if !open {
					return nil, fmt.Errorf("h3: Z without an open subpath")
				}
				out = append(out, h3Seg{C: 'Z'})
				cx, cy = sx, sy
				prevC, prevQ = nil, nil
				open = false
				continue
			}
		} else if cmd == 0 {
			return nil, fmt.Errorf("h3: path must start with M")
		} else if cmd == 'Z' || cmd == 'z' {
			return nil, fmt.Errorf("h3: numbers after Z")
		}
		up := cmd
		if up >= 'a' && up <= 'z' {
			up -= 32
		}
		rel := cmd != up
		if len(out) == 0 && up != 'M' {
			return nil, fmt.Errorf("h3: path must start with M")
		}
		n := h3ArgCount[up]
		args := make([]float64, n)
		for k := 0; k < n; k++ {
			if i+k >= len(tokens) || tokens[i+k].isCmd {
				return nil, fmt.Errorf("h3: command %c expects %d numbers", cmd, n)
			}
			v := tokens[i+k].num
			if math.IsInf(v, 0) || math.IsNaN(v) {
				return nil, fmt.Errorf("h3: non-finite number")
			}
			args[k] = v
		}
		i += n
		ox, oy := 0.0, 0.0
		if rel {
			ox, oy = cx, cy
		}
		var nextC, nextQ *[2]float64
		switch up {
		case 'M':
			if open {
				out = append(out, h3Seg{C: 'Z'})
			}
			cx, cy = args[0]+ox, args[1]+oy
			sx, sy = cx, cy
			out = append(out, h3Seg{C: 'M', X: cx, Y: cy})
			subpaths++
			open = true
			if rel {
				cmd = 'l'
			} else {
				cmd = 'L'
			}
		case 'L':
			cx, cy = args[0]+ox, args[1]+oy
			out = append(out, h3Seg{C: 'L', X: cx, Y: cy})
		case 'H':
			cx = args[0] + ox
			out = append(out, h3Seg{C: 'L', X: cx, Y: cy})
		case 'V':
			cy = args[0] + oy
			out = append(out, h3Seg{C: 'L', X: cx, Y: cy})
		case 'C':
			s := h3Seg{C: 'C', X1: args[0] + ox, Y1: args[1] + oy, X2: args[2] + ox, Y2: args[3] + oy, X: args[4] + ox, Y: args[5] + oy}
			out = append(out, s)
			nextC = &[2]float64{s.X2, s.Y2}
			cx, cy = s.X, s.Y
		case 'S':
			x1, y1 := cx, cy
			if prevC != nil {
				x1, y1 = 2*cx-prevC[0], 2*cy-prevC[1]
			}
			s := h3Seg{C: 'C', X1: x1, Y1: y1, X2: args[0] + ox, Y2: args[1] + oy, X: args[2] + ox, Y: args[3] + oy}
			out = append(out, s)
			nextC = &[2]float64{s.X2, s.Y2}
			cx, cy = s.X, s.Y
		case 'Q':
			s := h3Seg{C: 'Q', X1: args[0] + ox, Y1: args[1] + oy, X: args[2] + ox, Y: args[3] + oy}
			out = append(out, s)
			nextQ = &[2]float64{s.X1, s.Y1}
			cx, cy = s.X, s.Y
		case 'T':
			x1, y1 := cx, cy
			if prevQ != nil {
				x1, y1 = 2*cx-prevQ[0], 2*cy-prevQ[1]
			}
			s := h3Seg{C: 'Q', X1: x1, Y1: y1, X: args[0] + ox, Y: args[1] + oy}
			out = append(out, s)
			nextQ = &[2]float64{x1, y1}
			cx, cy = s.X, s.Y
		case 'A':
			rx, ry, rot, la, sw := args[0], args[1], args[2], args[3], args[4]
			if rx < 0 || ry < 0 {
				return nil, fmt.Errorf("h3: arc radii must be non-negative")
			}
			if (la != 0 && la != 1) || (sw != 0 && sw != 1) {
				return nil, fmt.Errorf("h3: arc flags must be 0 or 1, written as separate numbers")
			}
			cx, cy = args[5]+ox, args[6]+oy
			out = append(out, h3Seg{C: 'A', Rx: rx, Ry: ry, Rot: rot, Large: int(la), Sweep: int(sw), X: cx, Y: cy})
		default:
			return nil, fmt.Errorf("h3: unsupported command %c", cmd)
		}
		prevC, prevQ = nextC, nextQ
		if len(out) > 400 {
			return nil, fmt.Errorf("h3: more than 400 segments")
		}
	}
	if open {
		out = append(out, h3Seg{C: 'Z'})
	}
	if subpaths > 16 {
		return nil, fmt.Errorf("h3: more than 16 subpaths")
	}
	for _, s := range out {
		vals := []float64{s.X, s.Y, s.X1, s.Y1, s.X2, s.Y2, s.Rx, s.Ry}
		for _, v := range vals {
			if v < -20 || v > 120 {
				return nil, fmt.Errorf("h3: coordinate %v far outside the 0..100 viewBox", v)
			}
		}
	}
	return out, nil
}

func h3FmtNum(n float64) string {
	r := math.Round(n*100) / 100
	if r == 0 {
		r = 0
	}
	return strconv.FormatFloat(r, 'f', -1, 64)
}

// h3SerializePath 紧凑绝对序列化（仅由已解析数值生成）。
func h3SerializePath(segs []h3Seg) string {
	var b strings.Builder
	for _, s := range segs {
		switch s.C {
		case 'M':
			b.WriteString("M" + h3FmtNum(s.X) + " " + h3FmtNum(s.Y))
		case 'L':
			b.WriteString("L" + h3FmtNum(s.X) + " " + h3FmtNum(s.Y))
		case 'C':
			b.WriteString("C" + h3FmtNum(s.X1) + " " + h3FmtNum(s.Y1) + " " + h3FmtNum(s.X2) + " " + h3FmtNum(s.Y2) + " " + h3FmtNum(s.X) + " " + h3FmtNum(s.Y))
		case 'Q':
			b.WriteString("Q" + h3FmtNum(s.X1) + " " + h3FmtNum(s.Y1) + " " + h3FmtNum(s.X) + " " + h3FmtNum(s.Y))
		case 'A':
			b.WriteString("A" + h3FmtNum(s.Rx) + " " + h3FmtNum(s.Ry) + " " + h3FmtNum(s.Rot) + " " + strconv.Itoa(s.Large) + " " + strconv.Itoa(s.Sweep) + " " + h3FmtNum(s.X) + " " + h3FmtNum(s.Y))
		case 'Z':
			b.WriteString("Z")
		}
	}
	return b.String()
}

func h3SampleArc(x0, y0 float64, s h3Seg, out *[]h3Pt) {
	rx, ry := s.Rx, s.Ry
	x, y := s.X, s.Y
	if rx == 0 || ry == 0 || (x0 == x && y0 == y) {
		*out = append(*out, h3Pt{x, y})
		return
	}
	phi := s.Rot * math.Pi / 180
	cosP, sinP := math.Cos(phi), math.Sin(phi)
	dx := (x0 - x) / 2
	dy := (y0 - y) / 2
	x1p := cosP*dx + sinP*dy
	y1p := -sinP*dx + cosP*dy
	rx, ry = math.Abs(rx), math.Abs(ry)
	lambda := (x1p*x1p)/(rx*rx) + (y1p*y1p)/(ry*ry)
	if lambda > 1 {
		k := math.Sqrt(lambda)
		rx *= k
		ry *= k
	}
	num := rx*rx*ry*ry - rx*rx*y1p*y1p - ry*ry*x1p*x1p
	den := rx*rx*y1p*y1p + ry*ry*x1p*x1p
	coef := math.Sqrt(math.Max(0, num/den))
	if s.Large == s.Sweep {
		coef = -coef
	}
	cxp := (coef * rx * y1p) / ry
	cyp := (-coef * ry * x1p) / rx
	cx := cosP*cxp - sinP*cyp + (x0+x)/2
	cy := sinP*cxp + cosP*cyp + (y0+y)/2
	ang := func(ux, uy, vx, vy float64) float64 { return math.Atan2(ux*vy-uy*vx, ux*vx+uy*vy) }
	t1 := ang(1, 0, (x1p-cxp)/rx, (y1p-cyp)/ry)
	dt := ang((x1p-cxp)/rx, (y1p-cyp)/ry, (-x1p-cxp)/rx, (-y1p-cyp)/ry)
	if s.Sweep == 0 && dt > 0 {
		dt -= 2 * math.Pi
	}
	if s.Sweep == 1 && dt < 0 {
		dt += 2 * math.Pi
	}
	step := 2 * math.Acos(math.Max(-1, 1-h3Flatness/math.Max(rx, ry)))
	steps := int(math.Min(256, math.Max(4, math.Ceil(math.Abs(dt)/step))))
	for k := 1; k <= steps; k++ {
		t := t1 + (dt*float64(k))/float64(steps)
		ex := rx * math.Cos(t)
		ey := ry * math.Sin(t)
		*out = append(*out, h3Pt{cosP*ex - sinP*ey + cx, sinP*ex + cosP*ey + cy})
	}
}

// h3FlattenPath 展平为闭合多边形（每子路径一个）。
func h3FlattenPath(segs []h3Seg) [][]h3Pt {
	polys := [][]h3Pt{}
	var cur []h3Pt
	var px, py float64
	push := func() {
		if len(cur) > 0 {
			polys = append(polys, cur)
		}
	}
	for _, s := range segs {
		switch s.C {
		case 'M':
			push()
			cur = []h3Pt{{s.X, s.Y}}
			px, py = s.X, s.Y
		case 'L':
			cur = append(cur, h3Pt{s.X, s.Y})
			px, py = s.X, s.Y
		case 'C':
			m := math.Max(math.Hypot(px-2*s.X1+s.X2, py-2*s.Y1+s.Y2), math.Hypot(s.X1-2*s.X2+s.X, s.Y1-2*s.Y2+s.Y))
			n := int(math.Min(128, math.Max(2, math.Ceil(math.Sqrt((0.75*m)/h3Flatness)))))
			for k := 1; k <= n; k++ {
				t := float64(k) / float64(n)
				u := 1 - t
				cur = append(cur, h3Pt{u*u*u*px + 3*u*u*t*s.X1 + 3*u*t*t*s.X2 + t*t*t*s.X, u*u*u*py + 3*u*u*t*s.Y1 + 3*u*t*t*s.Y2 + t*t*t*s.Y})
			}
			px, py = s.X, s.Y
		case 'Q':
			n := int(math.Min(128, math.Max(2, math.Ceil(math.Sqrt((0.25*math.Hypot(px-2*s.X1+s.X, py-2*s.Y1+s.Y))/h3Flatness)))))
			for k := 1; k <= n; k++ {
				t := float64(k) / float64(n)
				u := 1 - t
				cur = append(cur, h3Pt{u*u*px + 2*u*t*s.X1 + t*t*s.X, u*u*py + 2*u*t*s.Y1 + t*t*s.Y})
			}
			px, py = s.X, s.Y
		case 'A':
			h3SampleArc(px, py, s, &cur)
			px, py = s.X, s.Y
		case 'Z':
			if len(cur) > 0 {
				polys = append(polys, cur)
				px, py = cur[0][0], cur[0][1]
			}
			cur = nil
		}
	}
	push()
	out := [][]h3Pt{}
	for _, p := range polys {
		if len(p) >= 3 {
			out = append(out, p)
		}
	}
	return out
}

// h3Winding 是非零绕数（默认填充规则）。
func h3Winding(polys [][]h3Pt, x, y float64) int {
	w := 0
	for _, poly := range polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			xi, yi := poly[i][0], poly[i][1]
			xj, yj := poly[j][0], poly[j][1]
			if yj <= y {
				if yi > y && (xi-xj)*(y-yj)-(x-xj)*(yi-yj) > 0 {
					w++
				}
			} else if yi <= y && (xi-xj)*(y-yj)-(x-xj)*(yi-yj) < 0 {
				w--
			}
			i++
		}
	}
	return w
}

// h3IsInside 判点是否在非零填充内。
func h3IsInside(polys [][]h3Pt, x, y float64) bool { return h3Winding(polys, x, y) != 0 }

// h3InsideRow 求一行上升 x 序列的内侧标志（单遍扫边，与逐点绕数同结果）。
func h3InsideRow(polys [][]h3Pt, y float64, xs []float64) []uint8 {
	type hit struct {
		x   float64
		dir int
	}
	hits := []hit{}
	for _, poly := range polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			xj, yj := poly[j][0], poly[j][1]
			xi, yi := poly[i][0], poly[i][1]
			if yj <= y && yi > y {
				hits = append(hits, hit{xj + ((y-yj)*(xi-xj))/(yi-yj), 1})
			} else if yi <= y && yj > y {
				hits = append(hits, hit{xj + ((y-yj)*(xi-xj))/(yi-yj), -1})
			}
			i++
		}
	}
	sort.Slice(hits, func(a, b int) bool { return hits[a].x < hits[b].x })
	out := make([]uint8, len(xs))
	w, h := 0, 0
	for k := range xs {
		for h < len(hits) && hits[h].x < xs[k] {
			w += hits[h].dir
			h++
		}
		if w != 0 {
			out[k] = 1
		}
	}
	return out
}

// h3Bounds 是多边形集包围盒。
type h3Bounds struct{ MinX, MinY, MaxX, MaxY float64 }

// h3BoundsOf 求包围盒。
func h3BoundsOf(polys [][]h3Pt) h3Bounds {
	b := h3Bounds{MinX: math.Inf(1), MinY: math.Inf(1), MaxX: math.Inf(-1), MaxY: math.Inf(-1)}
	for _, p := range polys {
		for _, q := range p {
			if q[0] < b.MinX {
				b.MinX = q[0]
			}
			if q[1] < b.MinY {
				b.MinY = q[1]
			}
			if q[0] > b.MaxX {
				b.MaxX = q[0]
			}
			if q[1] > b.MaxY {
				b.MaxY = q[1]
			}
		}
	}
	return b
}

// h3EdgeBands 是多边形内侧查询面（直算实现；与旧带索引版逐位一致）。
type h3EdgeBands struct{ polys [][]h3Pt }

// h3EdgeBandsOf 为多边形建查询面（多边形此后不得改动）。
func h3EdgeBandsOf(polys [][]h3Pt) *h3EdgeBands { return &h3EdgeBands{polys: polys} }

// Winding 同 h3Winding。
func (e *h3EdgeBands) Winding(x, y float64) int { return h3Winding(e.polys, x, y) }

// InsideRow 同 h3InsideRow。
func (e *h3EdgeBands) InsideRow(y float64, xs []float64) []uint8 { return h3InsideRow(e.polys, y, xs) }

// InsideRowAt 判 (x,y) 是否在行内侧。
func (e *h3EdgeBands) InsideRowAt(x, y float64) bool {
	hits := e.crossings(y)
	w := 0
	for _, h := range hits {
		if h.x < x {
			w += h.dir
		}
	}
	return w != 0
}

type h3Hit struct {
	x   float64
	dir int
}

func (e *h3EdgeBands) crossings(y float64) []h3Hit {
	hits := []h3Hit{}
	for _, poly := range e.polys {
		for i, j := 0, len(poly)-1; i < len(poly); j = i - 1 {
			xj, yj := poly[j][0], poly[j][1]
			xi, yi := poly[i][0], poly[i][1]
			dir := 0
			if yj <= y && yi > y {
				dir = 1
			} else if yi <= y && yj > y {
				dir = -1
			} else {
				i++
				continue
			}
			x := xj + ((y-yj)*(xi-xj))/(yi-yj)
			hits = append(hits, h3Hit{x, dir})
			i++
		}
	}
	sort.Slice(hits, func(a, b int) bool { return hits[a].x < hits[b].x })
	return hits
}

// h3FilledArea 在 1 单位采样网格上估填充面积（非零规则）。
func h3FilledArea(polys [][]h3Pt) float64 {
	b := h3BoundsOf(polys)
	n := 0
	xs := []float64{}
	for x := math.Floor(b.MinX) + 0.5; x < b.MaxX; x++ {
		xs = append(xs, x)
	}
	index := h3EdgeBandsOf(polys)
	for y := math.Floor(b.MinY) + 0.5; y < b.MaxY; y++ {
		row := index.InsideRow(y, xs)
		for _, v := range row {
			n += int(v)
		}
	}
	return float64(n)
}

// h3SplitSubpaths 按子路径拆段列。
func h3SplitSubpaths(segs []h3Seg) [][]h3Seg {
	out := [][]h3Seg{}
	for _, s := range segs {
		if s.C == 'M' {
			out = append(out, []h3Seg{})
		}
		if len(out) > 0 {
			out[len(out)-1] = append(out[len(out)-1], s)
		}
	}
	return out
}

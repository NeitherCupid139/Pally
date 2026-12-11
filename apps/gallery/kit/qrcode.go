package kit

// [INPUT]: 移植自旧 qr-encode.ts（byte 模式、纠错 L、版本 1–10 自动选取，结构照 ISO/IEC 18004）
// [OUTPUT]: 提供 EncodeQR（文本 → 深色模块矩阵）
// [POS]: gallery/kit 的二维码地基，供 QrArrival 与二维码卡渲染；不引第三方包
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

var qrDataCodewords = []int{0, 19, 34, 55, 80, 108, 136, 156, 194, 232, 274}
var qrEccBlocks = []int{0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4}
var qrEccPerBlock = []int{0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18}
var qrTotalCodewords = []int{0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346}
var qrAlignmentCenters = [][]int{
	{}, {},
	{6, 18}, {6, 22}, {6, 26}, {6, 30}, {6, 34}, {6, 22, 38}, {6, 24, 42}, {6, 26, 46}, {6, 28, 50},
}

func qrCharCountBits(version int) int {
	if version <= 9 {
		return 8
	}
	return 16
}

func qrPickVersion(byteLen int) int {
	for v := 1; v <= 10; v++ {
		capacity := (qrDataCodewords[v]*8 - 4 - qrCharCountBits(v)) / 8
		if byteLen <= capacity {
			return v
		}
	}
	return -1
}

type qrBitBuffer struct{ bits []int }

func (b *qrBitBuffer) push(value, length int) {
	for i := length - 1; i >= 0; i-- {
		b.bits = append(b.bits, (value>>i)&1)
	}
}

var qrGFExp [512]byte
var qrGFLog [256]byte

func init() {
	x := 1
	for i := 0; i < 255; i++ {
		qrGFExp[i] = byte(x)
		qrGFLog[byte(x)] = byte(i)
		x <<= 1
		if x&0x100 != 0 {
			x ^= 0x11d
		}
	}
	for i := 255; i < 512; i++ {
		qrGFExp[i] = qrGFExp[i-255]
	}
}

func qrGFMul(a, b byte) byte {
	if a == 0 || b == 0 {
		return 0
	}
	return qrGFExp[int(qrGFLog[a])+int(qrGFLog[b])]
}

func qrRsGenerator(degree int) []byte {
	poly := []byte{1}
	for i := 0; i < degree; i++ {
		root := qrGFExp[i]
		next := make([]byte, len(poly)+1)
		for j := range poly {
			next[j] ^= poly[j]
			next[j+1] ^= qrGFMul(poly[j], root)
		}
		poly = next
	}
	return poly[1:]
}

func qrRsRemainder(data []byte, degree int, generator []byte) []byte {
	result := make([]byte, degree)
	for _, byt := range data {
		factor := byt ^ result[0]
		copy(result, result[1:])
		result[degree-1] = 0
		if factor != 0 {
			for i := 0; i < degree; i++ {
				result[i] ^= qrGFMul(generator[i], factor)
			}
		}
	}
	return result
}

func qrMakeCodewords(data []byte, version int) []byte {
	dataCount := qrDataCodewords[version]
	blockCount := qrEccBlocks[version]
	eccPerBlock := qrEccPerBlock[version]
	buf := &qrBitBuffer{}
	buf.push(0b0100, 4)
	buf.push(len(data), qrCharCountBits(version))
	for _, byt := range data {
		buf.push(int(byt), 8)
	}
	capacityBits := dataCount * 8
	term := capacityBits - len(buf.bits)
	if term > 4 {
		term = 4
	}
	buf.push(0, term)
	for len(buf.bits)%8 != 0 {
		buf.bits = append(buf.bits, 0)
	}
	dataBytes := []byte{}
	for i := 0; i < len(buf.bits); i += 8 {
		byt := 0
		for j := 0; j < 8; j++ {
			byt = (byt << 1) | buf.bits[i+j]
		}
		dataBytes = append(dataBytes, byte(byt))
	}
	for pad := 0xec; len(dataBytes) < dataCount; pad ^= 0xec ^ 0x11 {
		dataBytes = append(dataBytes, byte(pad))
	}
	shortData := dataCount / blockCount
	longBlocks := dataCount % blockCount
	generator := qrRsGenerator(eccPerBlock)
	dataBlocks := [][]byte{}
	eccBlocks := [][]byte{}
	offset := 0
	for i := 0; i < blockCount; i++ {
		length := shortData
		if i >= blockCount-longBlocks {
			length++
		}
		block := dataBytes[offset : offset+length]
		offset += length
		dataBlocks = append(dataBlocks, block)
		eccBlocks = append(eccBlocks, qrRsRemainder(block, eccPerBlock, generator))
	}
	codewords := []byte{}
	maxData := shortData
	if longBlocks > 0 {
		maxData++
	}
	for i := 0; i < maxData; i++ {
		for _, block := range dataBlocks {
			if i < len(block) {
				codewords = append(codewords, block[i])
			}
		}
	}
	for i := 0; i < eccPerBlock; i++ {
		for _, block := range eccBlocks {
			codewords = append(codewords, block[i])
		}
	}
	return codewords
}

func qrMaskBit(mask, row, col int) bool {
	switch mask {
	case 0:
		return (row+col)%2 == 0
	case 1:
		return row%2 == 0
	case 2:
		return col%3 == 0
	case 3:
		return (row+col)%3 == 0
	case 4:
		return (row/2+col/3)%2 == 0
	case 5:
		return ((row*col)%2)+((row*col)%3) == 0
	case 6:
		return (((row * col) % 2) + ((row * col) % 3)) % 2 == 0
	default:
		return (((row+col)%2)+((row*col)%3))%2 == 0
	}
}

func qrBuildMatrix(codewords []byte, version int) (modules [][]bool, reserved [][]bool) {
	size := version*4 + 17
	modules = make([][]bool, size)
	reserved = make([][]bool, size)
	for i := range modules {
		modules[i] = make([]bool, size)
		reserved[i] = make([]bool, size)
	}
	setFunction := func(x, y int, dark bool) {
		if x < 0 || y < 0 || x >= size || y >= size {
			return
		}
		modules[y][x] = dark
		reserved[y][x] = true
	}
	placeFinder := func(cx, cy int) {
		for dy := -1; dy <= 7; dy++ {
			for dx := -1; dx <= 7; dx++ {
				inside := dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6
				dark := inside && (dx == 0 || dx == 6 || dy == 0 || dy == 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4))
				setFunction(cx+dx, cy+dy, dark)
			}
		}
	}
	placeFinder(0, 0)
	placeFinder(size-7, 0)
	placeFinder(0, size-7)
	for i := 8; i < size-8; i++ {
		setFunction(i, 6, i%2 == 0)
		setFunction(6, i, i%2 == 0)
	}
	centers := qrAlignmentCenters[version]
	for _, cy := range centers {
		for _, cx := range centers {
			if (cx == 6 && cy == 6) || (cx == 6 && cy == size-7) || (cx == size-7 && cy == 6) {
				continue
			}
			for dy := -2; dy <= 2; dy++ {
				for dx := -2; dx <= 2; dx++ {
					adx, ady := dx, dy
					if adx < 0 {
						adx = -adx
					}
					if ady < 0 {
						ady = -ady
					}
					m := adx
					if ady > m {
						m = ady
					}
					setFunction(cx+dx, cy+dy, m != 1)
				}
			}
		}
	}
	for i := 0; i <= 8; i++ {
		if i != 6 {
			setFunction(8, i, false)
			setFunction(i, 8, false)
		}
	}
	for i := 0; i < 8; i++ {
		setFunction(size-1-i, 8, false)
		setFunction(8, size-1-i, false)
	}
	setFunction(8, size-8, true)
	if version >= 7 {
		for i := 0; i < 18; i++ {
			a := size - 11 + (i % 3)
			b := i / 3
			setFunction(a, b, false)
			setFunction(b, a, false)
		}
	}
	bitIndex := 0
	upward := true
	for right := size - 1; right >= 1; right -= 2 {
		if right == 6 {
			right = 5
		}
		for vert := 0; vert < size; vert++ {
			y := vert
			if upward {
				y = size - 1 - vert
			}
			for j := 0; j < 2; j++ {
				x := right - j
				if reserved[y][x] {
					continue
				}
				bit := false
				if bitIndex < len(codewords)*8 {
					bit = ((codewords[bitIndex>>3] >> (7 - (bitIndex & 7))) & 1) == 1
				}
				modules[y][x] = bit
				bitIndex++
			}
		}
		upward = !upward
	}
	return modules, reserved
}

func qrPenalty(modules [][]bool) int {
	size := len(modules)
	result := 0
	runs := func(get func(i, j int) bool) {
		for i := 0; i < size; i++ {
			runColor := get(i, 0)
			run := 1
			for j := 1; j < size; j++ {
				color := get(i, j)
				if color == runColor {
					run++
					if run == 5 {
						result += 3
					} else if run > 5 {
						result += 1
					}
				} else {
					runColor = color
					run = 1
				}
			}
		}
	}
	runs(func(i, j int) bool { return modules[i][j] })
	runs(func(i, j int) bool { return modules[j][i] })
	for y := 0; y < size-1; y++ {
		for x := 0; x < size-1; x++ {
			color := modules[y][x]
			if color == modules[y][x+1] && color == modules[y+1][x] && color == modules[y+1][x+1] {
				result += 3
			}
		}
	}
	finder := []bool{true, false, true, true, true, false, true}
	matches := func(get func(i, j int) bool, i, j int) bool {
		for k := 0; k < 7; k++ {
			if get(i, j+k) != finder[k] {
				return false
			}
		}
		return true
	}
	whites := func(get func(i, j int) bool, i, start, end int) bool {
		for j := start; j < end; j++ {
			if j >= 0 && j < size && get(i, j) {
				return false
			}
		}
		return true
	}
	for i := 0; i < size; i++ {
		for j := 0; j+7 <= size; j++ {
			if !matches(func(a, b int) bool { return modules[a][b] }, i, j) {
				continue
			}
			if whites(func(a, b int) bool { return modules[a][b] }, i, j-4, j) {
				result += 40
			}
			if whites(func(a, b int) bool { return modules[a][b] }, i, j+7, j+11) {
				result += 40
			}
		}
	}
	for j := 0; j < size; j++ {
		for i := 0; i+7 <= size; i++ {
			if !matches(func(a, b int) bool { return modules[b][a] }, j, i) {
				continue
			}
			if whites(func(a, b int) bool { return modules[b][a] }, j, i-4, i) {
				result += 40
			}
			if whites(func(a, b int) bool { return modules[b][a] }, j, i+7, i+11) {
				result += 40
			}
		}
	}
	dark := 0
	for _, row := range modules {
		for _, cell := range row {
			if cell {
				dark++
			}
		}
	}
	d := dark*20 - size*size*10
	if d < 0 {
		d = -d
	}
	result += (d / (size * size)) * 10
	return result
}

func qrPlaceFormat(modules [][]bool, mask int) {
	size := len(modules)
	data := (0b01 << 3) | mask
	rem := data << 10
	for i := 14; i >= 10; i-- {
		if ((rem >> i) & 1) == 1 {
			rem ^= 0x537 << (i - 10)
		}
	}
	bits := ((data << 10) | rem) ^ 0x5412
	bit := func(i int) bool { return ((bits >> i) & 1) == 1 }
	set := func(x, y int, dark bool) { modules[y][x] = dark }
	for i := 0; i <= 5; i++ {
		set(8, i, bit(i))
	}
	set(8, 7, bit(6))
	set(8, 8, bit(7))
	set(7, 8, bit(8))
	for i := 9; i < 15; i++ {
		set(14-i, 8, bit(i))
	}
	for i := 0; i < 8; i++ {
		set(size-1-i, 8, bit(i))
	}
	for i := 8; i < 15; i++ {
		set(8, size-15+i, bit(i))
	}
	set(8, size-8, true)
}

func qrPlaceVersion(modules [][]bool, version int) {
	if version < 7 {
		return
	}
	size := len(modules)
	rem := version
	for i := 0; i < 12; i++ {
		rem = (rem << 1) ^ ((rem >> 11) * 0x1f25)
	}
	bits := (version << 12) | rem
	for i := 0; i < 18; i++ {
		dark := ((bits >> i) & 1) == 1
		a := size - 11 + (i % 3)
		b := i / 3
		modules[b][a] = dark
		modules[a][b] = dark
	}
}

// EncodeQR 把文本编成 QR 深色模块矩阵（byte 模式 / 纠错 L / 版本 1–10）；超容量返回空。
func EncodeQR(text string) (modules [][]bool, version int, ok bool) {
	data := []byte(text)
	version = qrPickVersion(len(data))
	if version < 0 {
		return nil, 0, false
	}
	codewords := qrMakeCodewords(data, version)
	if len(codewords) != qrTotalCodewords[version] {
		return nil, 0, false
	}
	base, reserved := qrBuildMatrix(codewords, version)
	size := len(base)
	bestMask := 0
	bestScore := int(^uint(0) >> 1)
	var best [][]bool
	for mask := 0; mask < 8; mask++ {
		candidate := make([][]bool, size)
		for y := range base {
			candidate[y] = make([]bool, size)
			for x := range base[y] {
				dark := base[y][x]
				if !reserved[y][x] && qrMaskBit(mask, y, x) {
					dark = !dark
				}
				candidate[y][x] = dark
			}
		}
		score := qrPenalty(candidate)
		if score < bestScore {
			bestScore = score
			bestMask = mask
			best = candidate
		}
	}
	qrPlaceFormat(best, bestMask)
	qrPlaceVersion(best, version)
	return best, version, true
}

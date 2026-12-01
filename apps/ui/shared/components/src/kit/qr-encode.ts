// QR 编码（byte mode，ECC L，版本 1–10）——只给二维码渲染组件用。
//
// 不引第三方包：套件要求自足、无运行时依赖。这里只实现显示设备配对链接所需的
// 那一档：8 位字节模式、纠错 L、版本按内容自动选（v1 = 21 模块，v10 = 57 模块），
// 超出 v10 抛错由调用方显示失败态。矩阵约定 `true` = 深色模块。
//
// 结构照 ISO/IEC 18004：模式 + 字符数 → 数据码字 → 每块 Reed-Solomon 纠错 →
// 交织 → 功能图形 → 之字形落位 → 掩码（八档取罚分最低）→ 格式 / 版本信息。

export interface QrMatrix {
	/** 每边模块数（17 + 4 × version）。 */
	size: number
	version: number
	/** `modules[row][col]`，`true` 为深色。 */
	modules: boolean[][]
}

/** byte 模式在 v1–9 / v10 起的字符数位数。 */
function charCountBits(version: number): number {
	return version <= 9 ? 8 : 16
}

/** 纠错 L：每版 数据码字数 / 纠错块数 / 每块纠错码字数。 */
const L_DATA_CODEWORDS = [0, 19, 34, 55, 80, 108, 136, 156, 194, 232, 274]
const L_ECC_BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4]
const L_ECC_PER_BLOCK = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18]

/** 每版总码字数（数据 + 纠错），用于校验块表。 */
const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346]

/** 对齐图形中心（v1 没有）。 */
const ALIGNMENT_CENTERS: number[][] = [
	[],
	[],
	[6, 18],
	[6, 22],
	[6, 26],
	[6, 30],
	[6, 34],
	[6, 22, 38],
	[6, 24, 42],
	[6, 26, 46],
	[6, 28, 50],
]

/** UTF-8 字节（不依赖宿主是否存在 TextEncoder）。 */
function utf8Bytes(text: string): number[] {
	const out: number[] = []
	for (const ch of text) {
		const cp = ch.codePointAt(0)!
		if (cp < 0x80) out.push(cp)
		else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f))
		else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f))
		else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f))
	}
	return out
}

function pickVersion(byteLength: number): number {
	for (let version = 1; version <= 10; version++) {
		const capacity = Math.floor((L_DATA_CODEWORDS[version] * 8 - 4 - charCountBits(version)) / 8)
		if (byteLength <= capacity) return version
	}
	throw new Error("二维码内容超出 v10 容量")
}

class BitBuffer {
	bits: number[] = []
	/** 写 `length` 位（高位在前）。 */
	push(value: number, length: number) {
		for (let i = length - 1; i >= 0; i--) this.bits.push((value >> i) & 1)
	}
}

// ---------- GF(256) 与 Reed-Solomon ----------

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
	let x = 1
	for (let i = 0; i < 255; i++) {
		GF_EXP[i] = x
		GF_LOG[x] = i
		x <<= 1
		if (x & 0x100) x ^= 0x11d
	}
	for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
}

function gfMul(a: number, b: number): number {
	if (a === 0 || b === 0) return 0
	return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

/** 生成多项式的高次到常数项（去掉首项 1）。 */
function rsGenerator(degree: number): number[] {
	let poly = [1]
	for (let i = 0; i < degree; i++) {
		const root = GF_EXP[i]
		const next = new Array<number>(poly.length + 1).fill(0)
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j]
			next[j + 1] ^= gfMul(poly[j], root)
		}
		poly = next
	}
	return poly.slice(1)
}

function rsRemainder(data: number[], degree: number, generator: number[]): number[] {
	const result = new Array<number>(degree).fill(0)
	for (const byte of data) {
		const factor = byte ^ result[0]
		result.shift()
		result.push(0)
		if (factor !== 0) {
			for (let i = 0; i < degree; i++) result[i] ^= gfMul(generator[i], factor)
		}
	}
	return result
}

// ---------- 码字 ----------

function makeCodewords(bytes: number[], version: number): number[] {
	const dataCount = L_DATA_CODEWORDS[version]
	const blockCount = L_ECC_BLOCKS[version]
	const eccPerBlock = L_ECC_PER_BLOCK[version]
	const buffer = new BitBuffer()
	buffer.push(0b0100, 4)
	buffer.push(bytes.length, charCountBits(version))
	for (const byte of bytes) buffer.push(byte, 8)
	const capacityBits = dataCount * 8
	buffer.push(0, Math.min(4, capacityBits - buffer.bits.length))
	while (buffer.bits.length % 8 !== 0) buffer.bits.push(0)
	const dataBytes: number[] = []
	for (let i = 0; i < buffer.bits.length; i += 8) {
		let byte = 0
		for (let j = 0; j < 8; j++) byte = (byte << 1) | buffer.bits[i + j]
		dataBytes.push(byte)
	}
	for (let pad = 0xec; dataBytes.length < dataCount; pad ^= 0xec ^ 0x11) dataBytes.push(pad)
	if (dataBytes.length !== dataCount) throw new Error("二维码数据码字长度不符")

	// 分块：短块在前（v10-L 是 2×68 + 2×69）。
	const shortData = Math.floor(dataCount / blockCount)
	const longBlocks = dataCount % blockCount
	const generator = rsGenerator(eccPerBlock)
	const dataBlocks: number[][] = []
	const eccBlocks: number[][] = []
	let offset = 0
	for (let i = 0; i < blockCount; i++) {
		const length = shortData + (i >= blockCount - longBlocks ? 1 : 0)
		const block = dataBytes.slice(offset, offset + length)
		offset += length
		dataBlocks.push(block)
		eccBlocks.push(rsRemainder(block, eccPerBlock, generator))
	}

	// 交织：数据按列优先，纠错按块顺序接在后面。
	const codewords: number[] = []
	const maxData = shortData + (longBlocks > 0 ? 1 : 0)
	for (let i = 0; i < maxData; i++) {
		for (const block of dataBlocks) if (i < block.length) codewords.push(block[i])
	}
	for (let i = 0; i < eccPerBlock; i++) {
		for (const block of eccBlocks) codewords.push(block[i])
	}
	if (codewords.length !== TOTAL_CODEWORDS[version]) throw new Error("二维码码字表不一致")
	return codewords
}

// ---------- 矩阵 ----------

function maskBit(mask: number, row: number, col: number): boolean {
	switch (mask) {
		case 0:
			return (row + col) % 2 === 0
		case 1:
			return row % 2 === 0
		case 2:
			return col % 3 === 0
		case 3:
			return (row + col) % 3 === 0
		case 4:
			return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0
		case 5:
			return ((row * col) % 2) + ((row * col) % 3) === 0
		case 6:
			return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0
		default:
			return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0
	}
}

function buildMatrix(codewords: number[], version: number): boolean[][] {
	const size = version * 4 + 17
	const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
	const reserved: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
	const setFunction = (x: number, y: number, dark: boolean) => {
		if (x < 0 || y < 0 || x >= size || y >= size) return
		modules[y][x] = dark
		reserved[y][x] = true
	}

	// 三个定位图形 + 白边。
	const placeFinder = (cx: number, cy: number) => {
		for (let dy = -1; dy <= 7; dy++) {
			for (let dx = -1; dx <= 7; dx++) {
				const inside = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6
				const dark =
					inside &&
					(dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4))
				setFunction(cx + dx, cy + dy, dark)
			}
		}
	}
	placeFinder(0, 0)
	placeFinder(size - 7, 0)
	placeFinder(0, size - 7)

	// 定时图形。
	for (let i = 8; i < size - 8; i++) {
		setFunction(i, 6, i % 2 === 0)
		setFunction(6, i, i % 2 === 0)
	}

	// 对齐图形（与定位图形重叠的三处跳过）。
	const centers = ALIGNMENT_CENTERS[version]
	for (const cy of centers) {
		for (const cx of centers) {
			if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue
			for (let dy = -2; dy <= 2; dy++) {
				for (let dx = -2; dx <= 2; dx++) {
					setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
				}
			}
		}
	}

	// 格式信息占位（两处，各 15 位；右下那颗固定深色模块不算格式位）。
	for (let i = 0; i <= 8; i++) {
		if (i !== 6) {
			setFunction(8, i, false)
			setFunction(i, 8, false)
		}
	}
	for (let i = 0; i < 8; i++) {
		setFunction(size - 1 - i, 8, false)
		setFunction(8, size - 1 - i, false)
	}
	setFunction(8, size - 8, true)

	// 版本信息（v7+）。
	if (version >= 7) {
		for (let i = 0; i < 18; i++) {
			const a = size - 11 + (i % 3)
			const b = Math.floor(i / 3)
			setFunction(a, b, false)
			setFunction(b, a, false)
		}
	}

	// 数据落位：从右下开始，两列一组上下往复；跳过第 6 列（定时线）。
	let bitIndex = 0
	let upward = true
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5
		for (let vert = 0; vert < size; vert++) {
			const y = upward ? size - 1 - vert : vert
			for (let j = 0; j < 2; j++) {
				const x = right - j
				if (reserved[y][x]) continue
				const bit =
					bitIndex < codewords.length * 8
						? ((codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1) === 1
						: false
				modules[y][x] = bit
				bitIndex++
			}
		}
		upward = !upward
	}
	if (bitIndex < codewords.length * 8) throw new Error("二维码数据未放完")

	return modules
}

function applyMask(modules: boolean[][], reserved: boolean[][], mask: number): boolean[][] {
	const size = modules.length
	return modules.map((row, y) =>
		row.map((dark, x) => (!reserved[y][x] && maskBit(mask, y, x) ? !dark : dark)),
	)
}

/** 四档罚分（连续同色 / 2×2 同色 / 类定位图形 / 深浅失衡）。 */
function penalty(modules: boolean[][]): number {
	const size = modules.length
	let result = 0

	const runs = (get: (i: number, j: number) => boolean) => {
		for (let i = 0; i < size; i++) {
			let runColor = get(i, 0)
			let run = 1
			for (let j = 1; j < size; j++) {
				const color = get(i, j)
				if (color === runColor) {
					run++
					if (run === 5) result += 3
					else if (run > 5) result += 1
				} else {
					runColor = color
					run = 1
				}
			}
		}
	}
	runs((i, j) => modules[i][j])
	runs((i, j) => modules[j][i])

	for (let y = 0; y < size - 1; y++) {
		for (let x = 0; x < size - 1; x++) {
			const color = modules[y][x]
			if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) {
				result += 3
			}
		}
	}

	const finderPattern = [true, false, true, true, true, false, true]
	const matches = (get: (i: number, j: number) => boolean, i: number, j: number) => {
		for (let k = 0; k < 7; k++) if (get(i, j + k) !== finderPattern[k]) return false
		return true
	}
	const whites = (get: (i: number, j: number) => boolean, i: number, start: number, end: number) => {
		for (let j = start; j < end; j++) if (j >= 0 && j < size && get(i, j)) return false
		return true
	}
	for (let i = 0; i < size; i++) {
		for (let j = 0; j + 7 <= size; j++) {
			if (!matches((a, b) => modules[a][b], i, j)) continue
			if (whites((a, b) => modules[a][b], i, j - 4, j)) result += 40
			if (whites((a, b) => modules[a][b], i, j + 7, j + 11)) result += 40
		}
	}
	for (let j = 0; j < size; j++) {
		for (let i = 0; i + 7 <= size; i++) {
			if (!matches((a, b) => modules[b][a], j, i)) continue
			if (whites((a, b) => modules[b][a], j, i - 4, i)) result += 40
			if (whites((a, b) => modules[b][a], j, i + 7, i + 11)) result += 40
		}
	}

	let dark = 0
	for (const row of modules) for (const cell of row) if (cell) dark++
	result += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10
	return result
}

function placeFormat(modules: boolean[][], mask: number) {
	const size = modules.length
	// ECC L = 01，格式信息 = (ecc bits << 3 | mask)，BCH(15,5) + 固定掩码。
	const data = (0b01 << 3) | mask
	let rem = data << 10
	for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10)
	const bits = ((data << 10) | rem) ^ 0x5412
	const bit = (i: number) => ((bits >> i) & 1) === 1
	const set = (x: number, y: number, dark: boolean) => {
		modules[y][x] = dark
	}
	for (let i = 0; i <= 5; i++) set(8, i, bit(i))
	set(8, 7, bit(6))
	set(8, 8, bit(7))
	set(7, 8, bit(8))
	for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
	for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
	for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
	set(8, size - 8, true)
}

function placeVersion(modules: boolean[][], version: number) {
	if (version < 7) return
	const size = modules.length
	let rem = version
	for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25)
	const bits = (version << 12) | rem
	for (let i = 0; i < 18; i++) {
		const dark = ((bits >> i) & 1) === 1
		const a = size - 11 + (i % 3)
		const b = Math.floor(i / 3)
		modules[b][a] = dark
		modules[a][b] = dark
	}
}

/** 把 `text` 编成 QR 矩阵。超过 v10 容量（271 字节）时抛错。 */
export function encodeQr(text: string): QrMatrix {
	const bytes = utf8Bytes(text)
	const version = pickVersion(bytes.length)
	const codewords = makeCodewords(bytes, version)
	const base = buildMatrix(codewords, version)

	// 反推功能模块表：所有版本里同位置都恒定的图形由 build 的结构给出；这里
	// 重新标一遍比在 build 里回传两份矩阵更省。格式 / 版本 / 定时 / 定位 / 对齐
	// 全是功能模块，数据区其余才参与掩码。
	const size = base.length
	const reserved: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
	const mark = (x: number, y: number) => {
		if (x >= 0 && y >= 0 && x < size && y < size) reserved[y][x] = true
	}
	for (let dy = -1; dy <= 7; dy++) {
		for (let dx = -1; dx <= 7; dx++) {
			mark(dx, dy)
			mark(size - 7 + dx, dy)
			mark(dx, size - 7 + dy)
		}
	}
	for (let i = 8; i < size - 8; i++) {
		mark(i, 6)
		mark(6, i)
	}
	for (const cy of ALIGNMENT_CENTERS[version]) {
		for (const cx of ALIGNMENT_CENTERS[version]) {
			if ((cx === 6 && cy === 6) || (cx === 6 && cy === size - 7) || (cx === size - 7 && cy === 6)) continue
			for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(cx + dx, cy + dy)
		}
	}
	for (let i = 0; i <= 8; i++) {
		mark(8, i)
		mark(i, 8)
	}
	for (let i = 0; i < 8; i++) {
		mark(size - 1 - i, 8)
		mark(8, size - 1 - i)
	}
	mark(8, size - 8)
	if (version >= 7) {
		for (let i = 0; i < 18; i++) {
			const a = size - 11 + (i % 3)
			const b = Math.floor(i / 3)
			mark(a, b)
			mark(b, a)
		}
	}

	let bestMask = 0
	let bestScore = Infinity
	let best: boolean[][] = base
	for (let mask = 0; mask < 8; mask++) {
		const candidate = applyMask(base, reserved, mask)
		const score = penalty(candidate)
		if (score < bestScore) {
			bestScore = score
			bestMask = mask
			best = candidate
		}
	}
	placeFormat(best, bestMask)
	placeVersion(best, version)
	return { size, version, modules: best }
}
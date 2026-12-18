// [INPUT]: 依赖 nsgo-icons-kubai 的 Icon/Symbol 与 nsgo-tsx 的 Register、nsgo core
// [OUTPUT]: 向 TSX 注册 kubai.Icon 组件（模块 "kubai"），并提供按名取 Symbol 的桥接渲染
// [POS]: bridge 包的图标桥，由两个 main 空导入注册。TSX 侧以 <Icon name size color label hovered> 调用，name 经同包 kubai_symbols_gen.go 映射到 kubai 包访问器，color 为 #RRGGBB accent（空 = 包默认 Reference 蓝），hovered 传入时由调用方（如整行 hover）驱动动效，省略时由 kubai.Icon 原生自悬停承载；根盒放宽至整画布 36/31 倍防裁剪徽章与阴影的 pad 溢出。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"strconv"
	"strings"

	kubai "github.com/nsgo-dev/nsgo-icons-kubai"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

// kubaiIconFace 是注册给 TSX 的 kubai 图标组件形状（字段名转小驼峰即 TSX prop）。
type kubaiIconFace struct {
	Name    string
	Size    float64
	Color   string
	Label   string
	Hovered func() bool
}

// Render implements core.Node.
func (f kubaiIconFace) Render(cx *core.Scope) core.Node {
	var sym *kubai.Symbol
	if fn := kubaiSymbolFuncs[f.Name]; fn != nil {
		sym = fn()
	}
	size := f.Size
	if size == 0 {
		size = 24
	}
	// kubai.Icon 的画布为图标盒的 36/31 倍（viewBox 31 + 两侧 pad 2.5，徽章与
	// 阴影画在 pad 区），TSX face 区域按组件根盒裁剪该溢出，故桥根盒放宽到整画布。
	full := core.Pt(core.Points(size * 36 / 31))
	inner := kubai.Icon{
		Symbol:  sym,
		Size:    core.Points(size),
		Color:   parseHexColor(f.Color),
		Label:   f.Label,
		Hovered: f.Hovered,
	}
	return core.View{
		Style: core.Style{
			Width:          full,
			Height:         full,
			AlignItems:     core.AlignCenter,
			JustifyContent: core.JustifyCenter,
		},
		Children: []core.Node{inner},
	}
}

func parseHexColor(s string) core.Color {
	s = strings.TrimPrefix(strings.TrimSpace(s), "#")
	if len(s) != 6 {
		return 0
	}
	n, err := strconv.ParseUint(s, 16, 32)
	if err != nil {
		return 0
	}
	return core.RGB(uint32(n))
}

func init() {
	tsx.Register("kubai", map[string]core.Node{"Icon": kubaiIconFace{}})
}

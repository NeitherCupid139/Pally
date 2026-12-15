// [INPUT]: 依赖 nsgo/core 的文件选择器与 nsgo-tsx 的组件注册/事件映射
// [OUTPUT]: 向 TSX 注册 pally/studio.FilePicker 组件，onPick 返回文件名、路径、MIME 与大小
// [POS]: bridge 包的文件选择桥，由两个 main 空导入注册。TSX 侧用 <FilePicker label accept multiple onPick> 触发系统文件面板；Go 侧把 core.PickFiles 的回调转成 TSX 事件，路径只用于本地引用，不上传。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"strings"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

type studioPickedFile struct {
	Name string
	Path string
	MIME string
	Size int64
}

type studioPickerFace struct {
	Label    string
	Accept   string
	Multiple bool
	OnPick   func([]studioPickedFile)
}

func (f studioPickerFace) Render(cx *core.Scope) core.Node {
	types := []string{"*/*"}
	if strings.TrimSpace(f.Accept) != "" {
		types = strings.Split(f.Accept, ",")
		for i := range types {
			types[i] = strings.TrimSpace(types[i])
		}
	}
	return core.View{
		Class: "cursor-pointer rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground hover:bg-accent",
		OnPress: func(core.PressEvent) {
			cx.PickFiles(core.PickFilesOptions{
				Multiple: f.Multiple,
				Types:    types,
				Title:    f.Label,
			}, func(files []core.File, err error) {
				if err != nil || len(files) == 0 {
					return
				}
				picked := make([]studioPickedFile, 0, len(files))
				for _, file := range files {
					picked = append(picked, studioPickedFile{
						Name: file.Name,
						Path: file.Path,
						MIME: file.MIME,
						Size: file.Size,
					})
				}
				if f.OnPick != nil {
					f.OnPick(picked)
				}
			})
		},
		Children: []core.Node{core.Text{Content: f.Label}},
	}
}

func init() {
	tsx.Register("pally/studio", map[string]core.Node{"FilePicker": studioPickerFace{}}, tsx.Event("OnPick", "files"))
}

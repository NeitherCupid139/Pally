package main

// [INPUT]: 依赖 embed 的 resources/portraits（旧 NSH 的 12 张空白脸肖像，已转 PNG）与 mygo 的 ui.Image/Avatar
// [OUTPUT]: 提供 faces 映射与 avatar(name,size) 圆形头像组件
// [POS]: apps/ui 的头像层；助理行与灵动岛共用
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"embed"
	"log"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

//go:embed resources/portraits/*.png
var portraitsFS embed.FS

// faceIDs 与旧 data.ts 的 FaceId 同名（12 张空白脸，默认 monalisa）；文件名为 Joan-of-arc。
var faceIDs = []string{
	"beethoven", "columbus", "davinci", "descartes", "einstein", "joan",
	"lincoln", "meisje", "monalisa", "napoleon", "vangogh", "zeus",
}

var faceBitmaps = map[string]*ui.Bitmap{}

func init() {
	for _, id := range faceIDs {
		data, err := portraitsFS.ReadFile("resources/portraits/" + cap1(id) + ".png")
		if err != nil {
			// 文件名大小写：首字母大写驼峰由 cap1 给出；读不到只记日志，头像留占位。
			log.Printf("portrait %s: %v", id, err)
			continue
		}
		if b, err := ui.DecodeBitmap(data); err == nil {
			faceBitmaps[id] = b
		}
	}
}

func cap1(s string) string {
	if s == "" {
		return s
	}
	m := map[string]string{
		"beethoven": "Beethoven", "columbus": "Columbus", "davinci": "Davinci",
		"descartes": "Descartes", "einstein": "Einstein", "joan": "Joan-of-arc",
		"lincoln": "Lincoln", "meisje": "Meisje", "monalisa": "Monalisa",
		"napoleon": "Napoleon", "vangogh": "Vangogh", "zeus": "Zeus",
	}
	if v, ok := m[s]; ok {
		return v
	}
	return string(s[0]-32) + s[1:]
}

func faceFor(seed string) string {
	sum := 0
	for _, r := range seed {
		sum += int(r)
	}
	return faceIDs[sum%len(faceIDs)]
}

// avatarSeedDyn 同 avatarDyn，但种子可为显式造型 id（编辑弹窗所选）。
func avatarSeedDyn(seedFn func() string, size float32) {
	ui.Image(func() ui.ImageSource {
		if b := faceBitmaps[faceFor(seedFn())]; b != nil {
			return b
		}
		return nil
	}).Style(s.Width(size), s.Height(size), s.Radius(size/2))
}

// avatar 复刻旧 Avatar：无图时 ui.Avatar 取名字首字占位，有图时圆形裁切图片。
func avatar(name string, size float32) {
	b := faceBitmaps[faceFor(name)]
	if b != nil {
		ui.Image(b).Style(s.Width(size), s.Height(size), s.Radius(size/2))
		return
	}
	ui.Avatar(name, nil).Style(s.Width(size), s.Height(size))
}

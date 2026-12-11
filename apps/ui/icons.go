package main

// [INPUT]: 依赖 github.com/egoist/mygo/ui 的 Icon(SVG) 渲染；图标路径取自旧 NSH 的 Lucide 子集表（icons-used.ts，stroke/currentColor 画法与旧 Icons 一致）
// [OUTPUT]: 提供 icon(name,size,color,weight) 与 iconButton 小控件（Kit StyledButton 变体：primary/三级/描边/幽灵 × sm/md/lg）
// [POS]: apps/ui 的图标层；侧栏、灵动岛与输入框共用，图标只从这里取，不用 emoji 顶替
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// iconPaths 为 Lucide 路径数据（24×24 视框），与旧 icons-used.ts 逐字一致。
var iconPaths = map[string]string{
	"search":         "m21 21-4.34-4.34 M3 11A8 8 0 1 0 19 11A8 8 0 1 0 3 11Z",
	"plus":           "M5 12h14 M12 5v14",
	"lock":           "M5 11H19A2 2 0 0 1 21 13V20A2 2 0 0 1 19 22H5A2 2 0 0 1 3 20V13A2 2 0 0 1 5 11Z M7 11V7a5 5 0 0 1 10 0v4",
	"ellipsis":       "M11 12A1 1 0 1 0 13 12A1 1 0 1 0 11 12Z M18 12A1 1 0 1 0 20 12A1 1 0 1 0 18 12Z M4 12A1 1 0 1 0 6 12A1 1 0 1 0 4 12Z",
	"house":          "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8 M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
	"smartphone":     "M7 2H17A2 2 0 0 1 19 4V20A2 2 0 0 1 17 22H7A2 2 0 0 1 5 20V4A2 2 0 0 1 7 2Z M12 18h.01",
	"arrow-up":       "m5 12 7-7 7 7 M12 19V5",
	"square":         "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z",
	"chevron-down":   "m6 9 6 6 6-6",
	"mic":            "M12 19v3 M19 10v2a7 7 0 0 1-14 0v-2 M12 2H12A3 3 0 0 1 15 5V12A3 3 0 0 1 12 15H12A3 3 0 0 1 9 12V5A3 3 0 0 1 12 2Z",
	"x":              "M18 6 6 18 m6 6 12 12",
	"triangle-alert": "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3 M12 9v4 M12 17h.01",
	"check":          "M20 6 9 17l-5-5",

	"pin":            "M12 17v5 M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z",
	"pencil":         "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z m15 5 4 4",
	"copy":           "M10 8H20A2 2 0 0 1 22 10V20A2 2 0 0 1 20 22H10A2 2 0 0 1 8 20V10A2 2 0 0 1 10 8Z M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",
	"trash":          "M10 11v6 M14 11v6 M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6 M3 6h18 M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
	"mail":           "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7 M4 4H20A2 2 0 0 1 22 6V18A2 2 0 0 1 20 20H4A2 2 0 0 1 2 18V6A2 2 0 0 1 4 4Z",
	"info":           "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z M12 16v-4 M12 8h.01",
	"list-checks":    "M13 5h8 M13 12h8 M13 19h8 m3 17 2 2 4-4 m3 7 2 2 4-4",
	"book":           "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20",
	"plug":           "M12 22v-5 M15 8V2 M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z M9 8V2",
	"message-circle": "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719",
	"maximize-2":     "M15 3h6v6 m21 3-7 7 m3 21 7-7 M9 21H3v-6",
	"minimize-2":     "m14 10 7-7 M20 10h-6V4 m3 21 7-7 M4 14h6v6",
	"chevron-left":   "m15 18-6-6 6-6",
	"chevron-right":  "m9 18 6-6-6-6",
	"chevron-up":     "m18 15-6-6-6 6",
	"globe":          "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20 M2 12h20",
	"clock":          "M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12Z M12 6v6l4 2",
	"calendar":       "M8 2v3 M16 2v3 M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z M3 9h18",
	"heart":          "M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5",
	"map-pin":        "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0 M9 10A3 3 0 1 0 15 10A3 3 0 1 0 9 10Z",
	"folder":         "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
	"folder-open":    "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
	"code":           "m16 18 6-6-6-6 m8 6-6 6 6 6",
	"file-text":      "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z M14 2v5a1 1 0 0 0 1 1h5 M10 9H8 M16 13H8 M16 17H8",
	"wrench":         "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z",
	"gauge":          "m12 14 4-4 M3.34 19a10 10 0 1 1 17.32 0",
	"shield-check":   "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z m9 12 2 2 4-4",
	"git-branch":     "M15 6a9 9 0 0 0-9 9V3 M15 6A3 3 0 1 0 21 6A3 3 0 1 0 15 6Z M3 18A3 3 0 1 0 9 18A3 3 0 1 0 3 18Z",
	"terminal":       "M12 19h8 m4 17 6-6-6-6",
	"book-open":      "M12 5v16 M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z",
	"sparkles":       "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z M20 2v4 M22 4h-4 M2 20A2 2 0 1 0 6 20A2 2 0 0 1 2 20Z",
	"rotate-ccw":     "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8 M3 3v5h5",
	"panel-right":    "M5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z M15 3v18",
	"bug":            "M12 20v-9 M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z M14.12 3.88 16 2 M21 21a4 4 0 0 0-3.81-4 M21 5a4 4 0 0 1-3.55 3.97 M22 13h-4 M3 21a4 4 0 0 1 3.81-4 M3 5a4 4 0 0 0 3.55 3.97 M6 13H2 m8 2 1.88 1.88 M9 7.13V6a3 3 0 1 1 6 0v1.13",
	"flask-conical":  "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2 M6.453 15h11.094 M8.5 2h7",
}

// iconSVGCache 只解析一次；线宽进缓存键（同一图标可有两种线宽）。
var iconSVGCache = map[string]*ui.SVG{}

// icon 画一枚图标：size 为边长，color 为前景（经 currentColor 透传），weight 为线宽（旧默认 1.75）。
func icon(name string, size float32, color s.Color, weight float32) {
	key := fmt.Sprintf("%s@%.2f", name, weight)
	svg, ok := iconSVGCache[key]
	if !ok {
		var body string
		if name == "ellipsis" {
			// 旧 Icons 把 ellipsis 列为实心字形：填充小圆点，不描边。
			body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="` + iconPaths[name] + `"/></svg>`
		} else {
			body = fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="%.2f" stroke-linecap="round" stroke-linejoin="round"><path d="%s"/></svg>`, weight, iconPaths[name])
		}
		parsed, err := ui.ParseSVG([]byte(body))
		if err != nil {
			return
		}
		svg = parsed
		iconSVGCache[key] = svg
	}
	ui.Icon(svg).Style(s.Width(size), s.Height(size), s.TextColor(color))
}

// 图标按钮档位（Kit BUTTON_SIZES）：边长即高度，正方形图标键为边长×边长、圆角 999。
const (
	btnSm = 32.0
	btnMd = 36.0
	btnLg = 40.0
)

// iconButton 复刻 Kit StyledButton 的 iconOnly 形态：变体 0 主色 / 2 三级 / 3 描边 / 4 幽灵。
// label 只作无障碍名，画面上只有图标（旧 iconOnly 同款）。
func iconButton(name string, variant int, size float32, label string, onClick func()) {
	fg := s.Hex("#18181B")
	bg := s.RGBA(0, 0, 0, 0)
	hoverBG := s.Hex("#EBEBEC")
	var border []s.Attr
	switch variant {
	case 0: // 主要：accent 实心
		fg, bg, hoverBG = s.Hex("#FCFCFC"), s.Hex("#0485F7"), s.Hex("#3592F9")
	case 2: // 三级：default 底
		bg = s.Hex("#EBEBEC")
		hoverBG = s.Hex("#E1E1E2")
	case 3: // 描边：透明 + 1px 边
		border = []s.Attr{s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0"))}
		hoverBG = s.RGBA(235, 235, 236, 0.6)
	case 4: // 幽灵：透明
	}
	st := s.Of(append([]s.Attr{
		s.Width(size), s.Height(size), s.Radius(999), s.Padding(0),
		s.Background(bg), s.Hover(s.Background(hoverBG)), s.Pressed(s.Background(hoverBG)),
		s.Align(s.Center), s.Justify(s.Center),
	}, border...)...)
	ui.Button("").Label(label).Style(st).OnClick(onClick).Children(func() {
		icon(name, 16, fg, 1.75)
	})
}

// iconButtonDyn 同 iconButton，但图标可随状态切换（发送键 arrow-up / square）。
// 画面只有一枚图标，切换不换节点——与旧 mode 计算同款。
func iconButtonDyn(iconFn func() string, variant int, size float32, label func() string, disabled func() bool, onClick func()) {
	fg := s.Hex("#18181B")
	bg := s.RGBA(0, 0, 0, 0)
	hoverBG := s.Hex("#EBEBEC")
	var border []s.Attr
	switch variant {
	case 0:
		fg, bg, hoverBG = s.Hex("#FCFCFC"), s.Hex("#0485F7"), s.Hex("#3592F9")
	case 3:
		border = []s.Attr{s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0"))}
		hoverBG = s.RGBA(235, 235, 236, 0.6)
	}
	st := s.Of(append([]s.Attr{
		s.Width(size), s.Height(size), s.Radius(999), s.Padding(0),
		s.Background(bg), s.Hover(s.Background(hoverBG)), s.Pressed(s.Background(hoverBG)),
		s.Align(s.Center), s.Justify(s.Center),
	}, border...)...)
	ui.Button("").Label(label).Style(st).Disabled(disabled).OnClick(onClick).Children(func() {
		ui.Icon(func() *ui.SVG { return iconSVG(iconFn(), 1.75) }).Style(s.Width(16), s.Height(16), s.TextColor(fg))
	})
}

// iconDyn 同 icon，但前景色随信号函数变（选中态着色）。
func iconDyn(name string, size float32, colorFn func() s.Color, weight float32) {
	if svg := iconSVG(name, weight); svg != nil {
		ui.Icon(svg).Style(s.Width(size), s.Height(size), s.TextColor(colorFn))
	}
}

// menuIcons 缓存菜单图标句柄（每名只建一次，菜单构建时复用）。
var menuIcons = map[string]ui.MenuIcon{}

// menuIcon 取菜单项图标（模板图：由文字色着色，危险项用 IconColor 另行指定）。
func menuIcon(name string) ui.MenuIcon {
	if ic, ok := menuIcons[name]; ok {
		return ic
	}
	svg := iconSVG(name, 1.75)
	if svg == nil {
		return nil
	}
	ic, err := mygo.NewMenuIconSVG(svg, true)
	if err != nil {
		return nil
	}
	menuIcons[name] = ic
	return ic
}

// menuPanelStyle 是旧 MenuBody 卡面（白底圆角 20 + overlay 影），供原生菜单面板共用。
var menuPanelStyle = s.Of(
	s.Background(s.Hex("#FFFFFF")), s.Radius(20),
	s.Shadow(
		s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
		s.BoxShadow{X: 0, Y: -6, Blur: 12, Color: s.RGBA(0, 0, 0, 0.03)},
		s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
	),
)

// iconSVG 取（必要时解析）一枚图标的 SVG 句柄，供动态切换绑定用。
func iconSVG(name string, weight float32) *ui.SVG {
	key := fmt.Sprintf("%s@%.2f", name, weight)
	if svg, ok := iconSVGCache[key]; ok {
		return svg
	}
	body := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="%.2f" stroke-linecap="round" stroke-linejoin="round"><path d="%s"/></svg>`, weight, iconPaths[name])
	parsed, err := ui.ParseSVG([]byte(body))
	if err != nil {
		return nil
	}
	iconSVGCache[key] = parsed
	return parsed
}

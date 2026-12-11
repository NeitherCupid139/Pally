package kit

// [INPUT]: 规格对照旧 kit-soft-icons.tsx（76 视框、双色分面 + 纯白负形符号；全套 54 枚含天气 4 枚，画廊展示其余 50 枚）
// [OUTPUT]: 提供 SoftIcon、SoftIconNames、SoftIconLabels 与 GallerySoftIcons
// [POS]: gallery/kit 的图标族补充，与 Lucide 线性图标并存（软图标为彩色面形，供登录卡/设置导航/连接应用环）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"math"

	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// SoftIconNames 是软图标全集（旧 SOFT_ICON_NAMES 同序）。
var SoftIconNames = []string{
	"assistant", "shield", "gear", "bubble", "sparkle", "terminal", "sliders", "bell", "plug", "lock",
	"diagnostics", "layers", "info", "home", "tasks", "memory", "comms", "calendar", "folder", "search",
	"clock", "cloud", "key", "mail", "paperplane", "document", "bookmark", "link", "code", "chart",
	"globe", "device", "bolt", "camera", "image", "mic", "headphones", "music", "video", "palette",
	"user", "heart", "star", "pin", "compass", "wallet", "bag", "gift", "bulb", "rocket",
	"weather-sun", "weather-cloud", "weather-rain", "weather-storm",
}

// GallerySoftIcons 是画廊展示集（不含天气 4 枚，旧 SoftIconsDemo 同口径）。
var GallerySoftIcons = func() []string {
	out := []string{}
	for _, n := range SoftIconNames {
		if len(n) < 8 || n[:8] != "weather-" {
			out = append(out, n)
		}
	}
	return out
}()

// SoftIconLabels 是软图标中文名（旧 SOFT_ICON_LABELS 同文）。
var SoftIconLabels = map[string]string{
	"assistant": "个人助理", "shield": "安全审批", "gear": "工具执行", "bubble": "贴心对话", "sparkle": "智能规划",
	"terminal": "本地运行", "sliders": "通用设置", "bell": "消息通知", "plug": "连接器", "lock": "权限中心",
	"diagnostics": "诊断与修复", "layers": "技能", "info": "关于", "home": "主页", "tasks": "任务",
	"memory": "记忆", "comms": "通讯", "calendar": "日程日历", "folder": "工作区", "search": "搜索探索",
	"clock": "定时提醒", "cloud": "云端同步", "key": "密钥凭证", "mail": "邮件收件", "paperplane": "快速发送",
	"document": "文档笔记", "bookmark": "书签标记", "link": "网页链接", "code": "代码开发", "chart": "数据分析",
	"globe": "网络浏览", "device": "设备连接", "bolt": "快捷自动化", "camera": "拍照视觉", "image": "图片相册",
	"mic": "语音输入", "headphones": "音频朗读", "music": "音乐媒体", "video": "视频影音", "palette": "外观主题",
	"user": "个人资料", "heart": "收藏喜欢", "star": "精选置顶", "pin": "位置标记", "compass": "探索发现",
	"wallet": "账单钱包", "bag": "购物清单", "gift": "权益礼遇", "bulb": "灵感创意", "rocket": "发布启动",
	"weather-sun": "晴天太阳", "weather-cloud": "多云云朵", "weather-rain": "雨天云雨", "weather-storm": "雷阵雨",
}

type softPen struct {
	p *ui.Painter
	k float32 // size/76
}

func (c softPen) X(v float64) float32 { return float32(v) * c.k }
func (c softPen) col(hex string) s.Color {
	return s.Hex(hex)
}
func (c softPen) fillRect(x, y, w, h float64, hex string) {
	c.p.Fill(ui.Rect{X: c.X(x), Y: c.X(y), W: c.X(w), H: c.X(h)}, c.col(hex), 0)
}
func (c softPen) rr(x, y, w, h, r float64, hex string) {
	c.p.FillRadii(ui.Rect{X: c.X(x), Y: c.X(y), W: c.X(w), H: c.X(h)}, [4]float32{c.X(r), c.X(r), c.X(r), c.X(r)}, c.col(hex))
}
func (c softPen) circle(cx, cy, r float64, hex string) {
	c.p.FillPath((&ui.Path{}).Circle(c.X(cx), c.X(cy), c.X(r)), c.col(hex))
}
func (c softPen) ring(cx, cy, r, wdt float64, hex string) {
	c.p.StrokePath((&ui.Path{}).Circle(c.X(cx), c.X(cy), c.X(r)), c.X(wdt), c.col(hex))
}
func (c softPen) poly(pts [][2]float64, hex string) {
	path := &ui.Path{}
	for i, q := range pts {
		if i == 0 {
			path.MoveTo(c.X(q[0]), c.X(q[1]))
		} else {
			path.LineTo(c.X(q[0]), c.X(q[1]))
		}
	}
	c.p.FillPath(path.Close(), c.col(hex))
}
func (c softPen) strokePts(pts [][2]float64, wdt float64, hex string) {
	path := &ui.Path{}
	for i, q := range pts {
		if i == 0 {
			path.MoveTo(c.X(q[0]), c.X(q[1]))
		} else {
			path.LineTo(c.X(q[0]), c.X(q[1]))
		}
	}
	c.p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), c.X(wdt), c.col(hex))
}
func (c softPen) quadPath(cmds []func(*ui.Path)) *ui.Path {
	path := &ui.Path{}
	for _, fn := range cmds {
		fn(path)
	}
	return path
}
func (c softPen) fillPath(path *ui.Path, hex string) { c.p.FillPath(path, c.col(hex)) }
func (c softPen) strokePath(path *ui.Path, wdt float64, hex string) {
	c.p.StrokePath(path.Cap(ui.RoundCap).Join(ui.RoundJoin), c.X(wdt), c.col(hex))
}

// rrPath 是 76 空间圆角矩形路径（四角二次贝塞尔）。
func (c softPen) rrPath(x, y, w, h, r float64) *ui.Path {
	X := c.X
	return (&ui.Path{}).
		MoveTo(X(x+r), X(y)).
		LineTo(X(x+w-r), X(y)).
		QuadTo(X(x+w), X(y), X(x+w), X(y+r)).
		LineTo(X(x+w), X(y+h-r)).
		QuadTo(X(x+w), X(y+h), X(x+w-r), X(y+h)).
		LineTo(X(x+r), X(y+h)).
		QuadTo(X(x), X(y+h), X(x), X(y+h-r)).
		LineTo(X(x), X(y+r)).
		QuadTo(X(x), X(y), X(x+r), X(y)).
		Close()
}

func (c softPen) starPath(cx, cy, outerR, innerR float64) *ui.Path {
	path := &ui.Path{}
	for i := 0; i < 10; i++ {
		a := -math.Pi/2 + float64(i)*math.Pi/5
		r := innerR
		if i%2 == 0 {
			r = outerR
		}
		x, y := c.X(cx+math.Cos(a)*r), c.X(cy+math.Sin(a)*r)
		if i == 0 {
			path.MoveTo(x, y)
		} else {
			path.LineTo(x, y)
		}
	}
	return path.Close()
}

func (c softPen) sparklePath(cx, cy, r float64) *ui.Path {
	k := r * 0.24
	X := c.X
	return (&ui.Path{}).
		MoveTo(X(cx), X(cy-r)).
		QuadTo(X(cx+k), X(cy-k), X(cx+r), X(cy)).
		QuadTo(X(cx+k), X(cy+k), X(cx), X(cy+r)).
		QuadTo(X(cx-k), X(cy+k), X(cx-r), X(cy)).
		QuadTo(X(cx-k), X(cy-k), X(cx), X(cy-r)).
		Close()
}

// cloudUnion 以三圆 + 底圆角矩并集画云形（同色填充叠加即轮廓）。
func (c softPen) cloudUnion(cx, baseY, s float64, mainHex, shadeHex string) {
	c.circle(cx-16*s, baseY+4*s, 13*s, mainHex)
	c.circle(cx+2*s, baseY-6*s, 17*s, mainHex)
	c.circle(cx+19*s, baseY+5*s, 12*s, mainHex)
	c.rr(cx-26*s, baseY, 56*s, 16*s, 8*s, mainHex)
	if shadeHex != "" {
		c.circle(cx+19*s, baseY+5*s, 12*s, shadeHex)
		c.rr(cx+6*s, baseY, 24*s, 16*s, 8*s, shadeHex)
	}
}

func (c softPen) heartPath(cx, cy, s float64) *ui.Path {
	X := c.X
	return (&ui.Path{}).
		MoveTo(X(cx), X(cy+16*s)).
		CubeTo(X(cx-22*s), X(cy+2*s), X(cx-17*s), X(cy-17*s), X(cx-7*s), X(cy-17*s)).
		CubeTo(X(cx-2*s), X(cy-17*s), X(cx), X(cy-12*s), X(cx), X(cy-9*s)).
		CubeTo(X(cx), X(cy-12*s), X(cx+2*s), X(cy-17*s), X(cx+7*s), X(cy-17*s)).
		CubeTo(X(cx+17*s), X(cy-17*s), X(cx+22*s), X(cy+2*s), X(cx), X(cy+16*s)).
		Close()
}

// SoftIcon 画一枚软图标（76 视框等比缩放，size 为边长）。
func SoftIcon(name string, size float32) {
	el := ui.Box().Style(s.Width(size), s.Height(size))
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		c := softPen{p: p, k: size / 76}
		drawSoftIcon(c, name)
	})
}

func drawSoftIcon(c softPen, name string) {
	switch name {
	case "assistant":
		c.strokePts([][2]float64{{38, 22}, {38, 13}}, 5, "#1467DB")
		c.circle(38, 11, 6, "#FFB423")
		c.rr(31, 24, 5, 12, 2.5, "#1467DB")
		c.rr(40, 24, 5, 12, 2.5, "#1467DB")
		c.rr(20, 28, 36, 30, 13, "#1D82F6")
		c.circle(31, 42, 3.4, "#FFFFFF")
		c.circle(45, 42, 3.4, "#FFFFFF")
	case "shield":
		sh := (&ui.Path{}).
			MoveTo(c.X(38), c.X(10)).
			CubeTo(c.X(48), c.X(16), c.X(58), c.X(17), c.X(62), c.X(17)).
			CubeTo(c.X(62), c.X(40), c.X(54), c.X(58), c.X(38), c.X(68)).
			CubeTo(c.X(22), c.X(58), c.X(14), c.X(40), c.X(14), c.X(17)).
			CubeTo(c.X(18), c.X(17), c.X(28), c.X(16), c.X(38), c.X(10)).
			Close()
		c.fillPath(sh, "#34C992")
		c.fillRect(40, 10, 22, 58, "#25B680")
		c.strokePts([][2]float64{{26, 39}, {35, 48}, {51, 29}}, 7.2, "#FFFFFF")
	case "gear":
		gear := &ui.Path{}
		teeth := 6
		for i := 0; i < teeth*2; i++ {
			a0 := float64(i) * math.Pi / float64(teeth)
			a1 := a0 + math.Pi/float64(teeth)*0.45
			rO := 24.0
			if i%2 == 1 {
				rO = 17
			}
			x0, y0 := 38+math.Cos(a0)*rO, 38+math.Sin(a0)*rO
			x1, y1 := 38+math.Cos(a1)*rO, 38+math.Sin(a1)*rO
			_ = x1
			_ = y1
			if i == 0 {
				gear.MoveTo(c.X(x0), c.X(y0))
			} else {
				gear.LineTo(c.X(x0), c.X(y0))
			}
			x2, y2 := 38+math.Cos(a1)*rO, 38+math.Sin(a1)*rO
			gear.LineTo(c.X(x2), c.X(y2))
		}
		c.fillPath(gear.Close(), "#8E5CF6")
		c.fillRect(38, 14, 24, 48, "#7C3AED")
		c.fillPath(gear.Close(), "#00000000")
		c.circle(38, 38, 10, "#FFFFFF")
	case "bubble":
		body := c.rrPath(14, 16, 48, 38, 16)
		c.fillPath(body, "#F571B6")
		c.poly([][2]float64{{26, 52}, {40, 52}, {28, 66}}, "#F571B6")
		c.circle(30, 35, 3.6, "#FFFFFF")
		c.circle(46, 35, 3.6, "#FFFFFF")
	case "sparkle":
		c.fillPath(c.starPath(38, 40, 27, 11), "#FFB423")
		c.fillPath(c.sparklePath(58, 18, 9), "#FDE047")
		c.fillPath(c.sparklePath(18, 58, 7), "#FDE047")
	case "terminal":
		c.rr(12, 16, 52, 44, 12, "#38BDF8")
		c.rr(12, 16, 52, 16, 8, "#0EA5E9")
		c.circle(21, 24, 2.6, "#FFFFFF")
		c.circle(29, 24, 2.6, "#FFFFFF")
		c.strokePts([][2]float64{{22, 42}, {30, 48}, {22, 54}}, 4.5, "#FFFFFF")
		c.strokePts([][2]float64{{36, 54}, {46, 54}}, 4.5, "#E0F2FE")
	case "sliders":
		c.rr(14, 14, 48, 48, 14, "#7B8DA4")
		c.rr(14, 14, 48, 48, 14, "#64768E")
		c.strokePts([][2]float64{{24, 30}, {52, 30}}, 5, "#FFFFFF")
		c.strokePts([][2]float64{{24, 46}, {52, 46}}, 5, "#FFFFFF")
		c.circle(42, 30, 6, "#FFFFFF")
		c.circle(32, 46, 6, "#FFFFFF")
	case "bell":
		bell := (&ui.Path{}).
			MoveTo(c.X(38), c.X(14)).
			CubeTo(c.X(24), c.X(14), c.X(18), c.X(26), c.X(18), c.X(40)).
			CubeTo(c.X(18), c.X(50), c.X(14), c.X(54), c.X(14), c.X(58)).
			LineTo(c.X(62), c.X(58)).
			CubeTo(c.X(62), c.X(54), c.X(58), c.X(50), c.X(58), c.X(40)).
			CubeTo(c.X(58), c.X(26), c.X(52), c.X(14), c.X(38), c.X(14)).
			Close()
		c.fillPath(bell, "#EB4343")
		c.circle(38, 65, 7, "#FFB423")
		c.circle(38, 13, 5, "#FF5B5B")
		c.strokePts([][2]float64{{27, 34}, {31, 26}}, 3.5, "#FF6E6E")
	case "plug":
		c.rr(32, 10, 5, 12, 2.5, "#7AB4FF")
		c.rr(41, 10, 5, 12, 2.5, "#7AB4FF")
		c.rr(20, 20, 38, 30, 12, "#1C64E0")
		c.rr(20, 20, 38, 15, 8, "#2E7CF6")
		c.rr(33, 42, 12, 16, 6, "#2E7CF6")
		c.strokePts([][2]float64{{34, 58}, {34, 67}}, 5, "#1C64E0")
		c.strokePts([][2]float64{{44, 58}, {44, 67}}, 5, "#1C64E0")
		c.rr(32, 30, 14, 7, 3.5, "#FFFFFF")
	case "lock":
		c.strokePts([][2]float64{{27, 34}, {27, 24}, {38, 16}, {49, 24}, {49, 34}}, 6, "#8E5CF6")
		c.rr(16, 32, 44, 36, 12, "#B794F6")
		c.rr(16, 32, 44, 18, 10, "#8E5CF6")
		c.circle(38, 47, 6, "#FFFFFF")
		c.strokePts([][2]float64{{38, 47}, {38, 56}}, 6, "#FFFFFF")
	case "diagnostics":
		c.rr(13, 15, 50, 46, 14, "#20C5B2")
		c.rr(13, 15, 50, 22, 12, "#12AD9B")
		c.strokePts([][2]float64{{21, 42}, {30, 42}, {35, 31}, {41, 51}, {46, 42}, {55, 42}}, 5.5, "#FFFFFF")
	case "layers":
		c.rr(16, 40, 44, 14, 7, "#FDBA74")
		c.rr(16, 27, 44, 14, 7, "#FB923C")
		c.rr(16, 14, 44, 14, 7, "#EA580C")
		c.poly([][2]float64{{38, 18}, {44, 24}, {38, 30}, {32, 24}}, "#FFFFFF")
	case "info":
		c.circle(38, 38, 26, "#5B8AF7")
		c.circle(38, 38, 26, "#4371E8")
		c.circle(38, 26, 4.2, "#FFFFFF")
		c.strokePts([][2]float64{{38, 36}, {38, 52}}, 7, "#FFFFFF")
	case "home":
		c.poly([][2]float64{{38, 12}, {64, 38}, {58, 38}, {58, 66}, {18, 66}, {18, 38}, {12, 38}}, "#FF7A45")
		c.rr(18, 46, 40, 20, 6, "#F05E28")
		c.rr(31, 42, 14, 24, 7, "#FFFFFF")
	case "tasks":
		c.rr(17, 18, 42, 46, 10, "#4C82F7")
		c.rr(17, 18, 42, 20, 10, "#356BE6")
		c.rr(31, 11, 14, 10, 5, "#FFB423")
		for i, y := range []float64{34, 45, 56} {
			c.strokePts([][2]float64{{24, y}, {27, y + 3}, {33, y - 3}}, 3.4, "#FFFFFF")
			if i == 2 {
				c.strokePts([][2]float64{{36, y}, {52, y}}, 3.4, "#FFFFFF")
			} else {
				c.strokePts([][2]float64{{36, y}, {52, y}}, 3.4, "#FFFFFF")
			}
		}
	case "memory":
		c.rr(20, 13, 36, 50, 8, "#F06595")
		c.rr(20, 13, 36, 50, 8, "#D6336C")
		c.strokePts([][2]float64{{20, 13}, {20, 63}}, 3, "#FFFFFF")
		c.rr(47, 13, 7, 22, 3, "#FFB423")
		c.fillPath(c.sparklePath(38, 38, 10), "#FFFFFF")
	case "comms":
		c.rr(22, 14, 38, 30, 13, "#22C7D6")
		c.rr(14, 30, 38, 30, 13, "#0EA5B7")
		c.poly([][2]float64{{24, 58}, {34, 58}, {25, 68}}, "#0EA5B7")
		for _, x := range []float64{25, 33, 41} {
			c.circle(x, 45, 3.2, "#FFFFFF")
		}
	case "calendar":
		c.rr(14, 18, 48, 44, 11, "#FF6B6B")
		c.rr(14, 18, 48, 15, 9, "#E84343")
		c.strokePts([][2]float64{{24, 13}, {24, 23}}, 5, "#FFFFFF")
		c.strokePts([][2]float64{{52, 13}, {52, 23}}, 5, "#FFFFFF")
		for r := 0; r < 2; r++ {
			for col := 0; col < 3; col++ {
				hex := "#FFFFFF"
				if r == 0 && col == 1 {
					hex = "#FFB423"
				}
				c.rr(21+float64(col)*15, 40+float64(r)*12, 10, 8, 3, hex)
			}
		}
	case "folder":
		c.rr(13, 22, 50, 40, 10, "#F59E0B")
		c.rr(13, 16, 26, 14, 6, "#FFB92E")
		c.rr(13, 30, 50, 32, 10, "#FFB92E")
		c.rr(30, 42, 16, 7, 3.5, "#FFFFFF")
	case "search":
		c.circle(34, 34, 19, "#1467DB")
		c.circle(34, 34, 19, "#2E8BF7")
		c.circle(34, 34, 11, "#FFFFFF")
		c.strokePts([][2]float64{{47, 47}, {60, 60}}, 9, "#1467DB")
	case "clock":
		c.circle(38, 38, 26, "#9B6BFF")
		c.circle(38, 38, 26, "#804DF2")
		c.strokePts([][2]float64{{38, 38}, {38, 24}}, 6, "#FFFFFF")
		c.strokePts([][2]float64{{38, 38}, {49, 43}}, 6, "#FFFFFF")
		c.circle(38, 38, 4.5, "#FFB423")
	case "cloud":
		c.cloudUnion(38, 30, 1.15, "#0EA5E9", "#38BDF8")
		c.strokePts([][2]float64{{38, 52}, {38, 36}}, 6, "#FFFFFF")
		c.poly([][2]float64{{30, 42}, {38, 33}, {46, 42}}, "#FFFFFF")
	case "key":
		c.strokePts([][2]float64{{30, 52}, {52, 30}}, 11, "#F59E0B")
		c.circle(27, 51, 15, "#FFB423")
		c.circle(27, 51, 7, "#FFFFFF")
		c.strokePts([][2]float64{{48, 34}, {48, 42}}, 6, "#F59E0B")
		c.strokePts([][2]float64{{55, 27}, {55, 35}}, 6, "#F59E0B")
	case "mail":
		c.rr(12, 22, 52, 36, 10, "#38BDF8")
		c.poly([][2]float64{{12, 28}, {38, 48}, {64, 28}, {64, 24}, {38, 42}, {12, 24}}, "#0EA5E9")
		c.strokePts([][2]float64{{16, 30}, {38, 47}, {60, 30}}, 4.5, "#FFFFFF")
		c.circle(58, 54, 6, "#FFB423")
	case "paperplane":
		c.poly([][2]float64{{12, 38}, {64, 16}, {48, 62}, {38, 46}, {20, 52}}, "#2E8BF7")
		c.poly([][2]float64{{38, 46}, {48, 62}, {42, 38}}, "#1467DB")
		c.strokePts([][2]float64{{38, 46}, {12, 38}}, 3.5, "#FFFFFF")
	case "document":
		c.rr(22, 12, 34, 52, 9, "#4C82F7")
		c.rr(22, 12, 34, 26, 9, "#356BE6")
		c.poly([][2]float64{{46, 12}, {56, 22}, {46, 22}}, "#93C5FD")
		for i, y := range []float64{36, 45, 54} {
			w := 18.0
			if i == 2 {
				w = 12
			}
			c.strokePts([][2]float64{{29, y}, {29 + w, y}}, 4.5, "#FFFFFF")
		}
	case "bookmark":
		c.poly([][2]float64{{24, 12}, {52, 12}, {52, 64}, {38, 52}, {24, 64}}, "#5B6EF5")
		c.poly([][2]float64{{24, 12}, {52, 12}, {52, 64}, {38, 52}, {24, 64}}, "#4353E0")
		c.fillPath(c.sparklePath(38, 32, 9), "#FFFFFF")
	case "link":
		c.strokePath(c.rrPath(12, 28, 30, 20, 10), 8, "#4F46E5")
		c.strokePath(c.rrPath(34, 28, 30, 20, 10), 8, "#818CF8")
	case "code":
		c.rr(13, 16, 50, 44, 12, "#6366F1")
		c.rr(13, 16, 50, 20, 10, "#4F46E5")
		c.strokePts([][2]float64{{31, 31}, {23, 38}, {31, 45}}, 5, "#FFFFFF")
		c.strokePts([][2]float64{{45, 31}, {53, 38}, {45, 45}}, 5, "#FFFFFF")
		c.strokePts([][2]float64{{41, 29}, {35, 47}}, 5, "#FDE047")
	case "chart":
		c.rr(14, 15, 48, 46, 12, "#10B981")
		c.rr(14, 15, 48, 22, 10, "#059669")
		heights := []float64{14, 22, 17}
		for i, hh := range heights {
			hex := "#FFFFFF"
			if i == 1 {
				hex = "#FFB423"
			}
			c.rr(24+float64(i)*12, 54-hh, 8, hh, 3, hex)
		}
	case "globe":
		c.circle(38, 38, 26, "#7FC4FF")
		c.circle(38, 38, 26, "#4FA6F0")
		c.ring(38, 38, 26, 3, "#FFFFFF")
		c.ring(38, 38, 15, 3, "#FFFFFF")
		c.strokePts([][2]float64{{12, 38}, {64, 38}}, 3, "#FFFFFF")
	case "device":
		c.rr(25, 10, 26, 56, 10, "#3B82F6")
		c.rr(25, 10, 26, 56, 10, "#2563EB")
		c.rr(30, 18, 16, 36, 5, "#FFFFFF")
		c.circle(38, 60, 3.4, "#FFB423")
	case "bolt":
		c.poly([][2]float64{{42, 8}, {22, 42}, {36, 42}, {30, 68}, {54, 32}, {40, 32}}, "#FFB423")
		c.poly([][2]float64{{42, 8}, {22, 42}, {36, 42}, {30, 68}, {54, 32}, {40, 32}}, "#F59E0B")
		c.circle(52, 18, 5, "#FDE047")
	case "camera":
		c.rr(13, 24, 50, 36, 12, "#EC4899")
		c.rr(13, 24, 50, 18, 10, "#F472B6")
		c.rr(29, 16, 18, 10, 4, "#DB2777")
		c.circle(38, 42, 11, "#FFFFFF")
		c.circle(38, 42, 7, "#EC4899")
		c.circle(56, 32, 3, "#FFB423")
	case "image":
		c.rr(13, 16, 50, 44, 11, "#34C992")
		c.rr(13, 16, 50, 44, 11, "#25B680")
		c.circle(28, 29, 5, "#FFB423")
		c.poly([][2]float64{{18, 55}, {32, 38}, {42, 49}, {50, 41}, {60, 55}}, "#FFFFFF")
		c.fillRect(18, 52, 42, 5, "#CCFBF1")
	case "mic":
		c.rr(31, 10, 14, 30, 7, "#EB4343")
		c.rr(31, 10, 14, 15, 7, "#FF5B5B")
		c.strokePath((&ui.Path{}).
			MoveTo(c.X(22), c.X(36)).
			QuadTo(c.X(22), c.X(56), c.X(38), c.X(56)).
			QuadTo(c.X(54), c.X(56), c.X(54), c.X(36)), 5, "#E53E3E")
		c.strokePts([][2]float64{{38, 56}, {38, 66}}, 5, "#E53E3E")
		c.strokePts([][2]float64{{28, 66}, {48, 66}}, 5, "#E53E3E")
		c.strokePts([][2]float64{{38, 20}, {38, 30}}, 5, "#FFFFFF")
	case "headphones":
		c.strokePath((&ui.Path{}).
			MoveTo(c.X(18), c.X(46)).
			CubeTo(c.X(18), c.X(18), c.X(58), c.X(18), c.X(58), c.X(46)), 9, "#8E5CF6")
		c.rr(11, 40, 13, 22, 6, "#9B6BFF")
		c.rr(52, 40, 13, 22, 6, "#7C3AED")
		c.rr(15, 46, 5, 10, 2.5, "#FFB423")
		c.rr(56, 46, 5, 10, 2.5, "#FFB423")
	case "music":
		c.strokePts([][2]float64{{30, 48}, {30, 20}, {54, 16}, {54, 44}}, 6, "#F43F5E")
		c.strokePts([][2]float64{{30, 20}, {54, 16}}, 6, "#E11D48")
		c.circle(25, 50, 7, "#F43F5E")
		c.circle(49, 46, 7, "#F43F5E")
		c.circle(23, 48, 2.2, "#FFFFFF")
	case "video":
		c.rr(13, 20, 50, 36, 12, "#FF7A45")
		c.rr(13, 20, 50, 18, 10, "#EA580C")
		c.poly([][2]float64{{33, 31}, {33, 45}, {45, 38}}, "#FFFFFF")
	case "palette":
		circle := (&ui.Path{}).Circle(c.X(38), c.X(38), c.X(25))
		c.fillPath(circle, "#B779F7")
		c.fillPath((&ui.Path{}).Circle(c.X(50), c.X(38), c.X(25)), "#9333EA")
		c.circle(28, 29, 5, "#FF5B5B")
		c.circle(46, 27, 5, "#FFB423")
		c.circle(50, 43, 5, "#34C992")
		c.circle(33, 48, 5, "#38BDF8")
		c.circle(38, 38, 5.5, "#FFFFFF")
	case "user":
		c.circle(38, 29, 11, "#3B82F6")
		body := (&ui.Path{}).
			MoveTo(c.X(17), c.X(64)).
			CubeTo(c.X(17), c.X(48), c.X(28), c.X(42), c.X(38), c.X(42)).
			CubeTo(c.X(48), c.X(42), c.X(59), c.X(48), c.X(59), c.X(64)).
			Close()
		c.fillPath(body, "#2563EB")
	case "heart":
		c.fillPath(c.heartPath(38, 38, 1.05), "#FF4D6D")
		c.fillPath(c.heartPath(38, 38, 1.05), "#E11D48")
		c.strokePts([][2]float64{{27, 28}, {31, 24}}, 4, "#FFFFFF")
	case "star":
		c.fillPath(c.starPath(38, 38, 27, 12), "#FFB423")
		c.circle(38, 38, 4, "#FFFFFF")
	case "pin":
		pin := (&ui.Path{}).
			MoveTo(c.X(38), c.X(68)).
			CubeTo(c.X(24), c.X(52), c.X(16), c.X(42), c.X(16), c.X(32)).
			CubeTo(c.X(16), c.X(19), c.X(26), c.X(10), c.X(38), c.X(10)).
			CubeTo(c.X(50), c.X(10), c.X(60), c.X(19), c.X(60), c.X(32)).
			CubeTo(c.X(60), c.X(42), c.X(52), c.X(52), c.X(38), c.X(68)).
			Close()
		c.fillPath(pin, "#FF5B5B")
		c.fillPath(pin, "#E53E3E")
		c.circle(38, 32, 9, "#FFFFFF")
	case "compass":
		c.circle(38, 38, 26, "#20C5B2")
		c.circle(38, 38, 26, "#12AD9B")
		c.poly([][2]float64{{48, 28}, {38, 38}, {28, 48}}, "#FFB423")
		c.poly([][2]float64{{28, 28}, {38, 38}, {48, 48}}, "#FFFFFF")
		c.circle(38, 38, 3.4, "#FFFFFF")
	case "wallet":
		c.rr(13, 22, 50, 38, 12, "#1FA876")
		c.rr(13, 22, 50, 38, 12, "#34C992")
		c.rr(13, 36, 50, 24, 10, "#25B680")
		c.rr(44, 38, 19, 12, 6, "#FFFFFF")
		c.circle(50, 44, 3.4, "#FFB423")
	case "bag":
		c.strokePath((&ui.Path{}).
			MoveTo(c.X(29), c.X(28)).
			QuadTo(c.X(38), c.X(17), c.X(47), c.X(28)), 5.5, "#EA580C")
		c.rr(15, 26, 46, 40, 12, "#FB923C")
		c.rr(15, 26, 46, 40, 12, "#EA580C")
		c.strokePath((&ui.Path{}).
			MoveTo(c.X(29), c.X(38)).
			QuadTo(c.X(38), c.X(47), c.X(47), c.X(38)), 4.5, "#FFFFFF")
	case "gift":
		c.rr(17, 30, 42, 36, 8, "#F571B6")
		c.rr(17, 30, 42, 36, 8, "#E04F9A")
		c.rr(14, 22, 48, 12, 6, "#FF85C4")
		c.strokePts([][2]float64{{38, 22}, {38, 66}}, 6, "#FFB423")
		c.circle(30, 17, 6, "#FFB423")
		c.circle(46, 17, 6, "#FFB423")
	case "bulb":
		c.circle(38, 33, 18, "#FFB423")
		c.circle(38, 33, 18, "#F59E0B")
		c.strokePts([][2]float64{{29, 26}, {33, 21}}, 4, "#FFFFFF")
		c.rr(30, 49, 16, 5, 2.5, "#475569")
		c.rr(31, 56, 14, 5, 2.5, "#64748B")
		c.rr(33, 63, 10, 4, 2, "#64748B")
	case "rocket":
		c.poly([][2]float64{{30, 58}, {24, 68}, {36, 66}}, "#FFB423")
		c.poly([][2]float64{{46, 58}, {52, 68}, {40, 66}}, "#FDE047")
		c.poly([][2]float64{{24, 40}, {16, 56}, {28, 54}}, "#4F46E5")
		c.poly([][2]float64{{52, 40}, {60, 56}, {48, 54}}, "#6366F1")
		body := (&ui.Path{}).
			MoveTo(c.X(38), c.X(8)).
			CubeTo(c.X(50), c.X(20), c.X(53), c.X(36), c.X(50), c.X(54)).
			CubeTo(c.X(46), c.X(62), c.X(30), c.X(62), c.X(26), c.X(54)).
			CubeTo(c.X(23), c.X(36), c.X(26), c.X(20), c.X(38), c.X(8)).
			Close()
		c.fillPath(body, "#FF6B4A")
		c.fillPath(body, "#E84343")
		c.circle(38, 32, 9, "#FFFFFF")
		c.circle(38, 32, 5.5, "#38BDF8")
	case "weather-sun":
		for i := 0; i < 8; i++ {
			a := float64(i) * math.Pi / 4
			x := 38 + math.Cos(a)*24
			y := 38 + math.Sin(a)*24
			c.circle(x, y, 6, "#FFB423")
		}
		c.circle(38, 38, 15, "#FFB423")
		c.circle(38, 38, 15, "#F59E0B")
		c.strokePts([][2]float64{{31, 30}, {35, 26}}, 3.5, "#FFFFFF")
	case "weather-cloud":
		c.circle(52, 24, 7, "#FFB423")
		c.circle(52, 24, 7, "#F59E0B")
		c.cloudUnion(36, 34, 1.15, "#38BDF8", "#0EA5E9")
		c.strokePts([][2]float64{{26, 34}, {30, 30}}, 3.5, "#FFFFFF")
	case "weather-rain":
		c.cloudUnion(38, 24, 1.15, "#3B82F6", "#2563EB")
		c.strokePts([][2]float64{{26, 28}, {30, 24}}, 3.5, "#FFFFFF")
		for i, x := range []float64{26, 38, 50} {
			y := 52.0 + float64(i%2)*8
			c.poly([][2]float64{{x - 4, y}, {x + 4, y}, {x, y + 10}}, "#38BDF8")
			c.circle(x, y+2, 3.4, "#0EA5E9")
		}
	case "weather-storm":
		c.cloudUnion(38, 22, 1.15, "#8496AD", "#64768E")
		c.strokePts([][2]float64{{26, 26}, {30, 22}}, 3.5, "#FFFFFF")
		c.poly([][2]float64{{42, 40}, {28, 58}, {37, 58}, {32, 72}, {50, 52}, {40, 52}}, "#FFB423")
		c.poly([][2]float64{{42, 40}, {28, 58}, {37, 58}, {32, 72}, {50, 52}, {40, 52}}, "#F59E0B")
	}
}

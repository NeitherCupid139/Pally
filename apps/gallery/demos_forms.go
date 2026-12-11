package main

// [INPUT]: 示例内容对照旧 kit-forms.tsx 各 Demo 与 kit-controls 的 Slider/ComboBox/Autocomplete
// [OUTPUT]: 提供表单分区示例（输入、文本域、搜索、数字、输入组、OTP、勾选、单选、下拉、组合、滑杆、开关与标签件）
// [POS]: 画廊表单分区的活示例
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"fmt"
	"strings"
	"time"

	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

func fieldCol(width float32, children func()) {
	ui.Column().Style(s.Gap(4), s.Width(width)).Children(children)
}

func demoInput() {
	demoCol(func() {
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(8), s.Width(240)).Children(func() {
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "主要输入框", Width: 240})
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "次要输入框", Secondary: true, Width: 240})
			})
		})
		kit.DemoBlock("输入类型", func() {
			ui.Column().Style(s.Gap(16), s.Width(320)).Children(func() {
				for _, f := range []struct{ label, ph string }{
					{"邮箱", "jane@example.com"},
					{"年龄", "30"},
					{"密码", "••••••••"},
				} {
					kit.FieldLabel(f.label, false, nil, false)
					kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: f.ph})
				}
			})
		})
	})
}

func demoTextField() {
	value := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			fieldCol(288, func() {
				kit.FieldLabel("邮箱", false, nil, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入邮箱"})
				kit.FieldDescription("请输入邮箱地址。", false)
			})
		})
		kit.DemoBlock("受控用法", func() {
			fieldCol(288, func() {
				kit.FieldLabel("名字", true, nil, false)
				kit.Input(value, kit.InputOpts{Placeholder: "请输入姓名"})
				ui.Text(func() string {
					if value.Get() != "" {
						return "你好，" + value.Get() + "！"
					}
					return "输入姓名获取问候。"
				}).Style(s.FontSize(12), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("带描述", func() {
			fieldCol(288, func() {
				kit.FieldLabel("用户名", false, nil, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入用户名"})
				kit.FieldDescription("为你的账号选择一个唯一的用户名", false)
			})
		})
		kit.DemoBlock("必填字段", func() {
			fieldCol(288, func() {
				kit.FieldLabel("用户名", true, nil, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入用户名"})
			})
		})
		kit.DemoBlock("禁用态", func() {
			fieldCol(288, func() {
				kit.FieldLabel("邮箱", false, nil, true)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入邮箱", Disabled: true})
				kit.FieldDescription("请输入邮箱地址。", true)
			})
		})
		kit.DemoBlock("全宽", func() {
			fieldCol(400, func() {
				kit.FieldLabel("你的名字", false, nil, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "张伟"})
			})
		})
		kit.DemoBlock("校验", func() {
			fieldCol(288, func() {
				kit.FieldLabel("邮箱", false, func() bool { return true }, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入邮箱", Invalid: true})
				kit.FieldErrorText("请输入有效的邮箱地址")
			})
		})
	})
}

func demoTextArea() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			fieldCol(320, func() {
				kit.FieldLabel("描述", false, nil, false)
				kit.TextArea(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入描述"})
				kit.FieldDescription("请输入简短描述。", false)
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.TextArea(ui.NewSignal(""), kit.InputOpts{Placeholder: "主要多行输入", Width: 320})
				kit.TextArea(ui.NewSignal(""), kit.InputOpts{Placeholder: "次要多行输入", Secondary: true, Width: 320})
			})
		})
		kit.DemoBlock("行数与调高", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				fieldCol(320, func() {
					kit.FieldLabel("3 行", false, nil, false)
					kit.TextArea(ui.NewSignal(""), kit.InputOpts{Placeholder: "三行", Width: 320})
				})
				fieldCol(320, func() {
					kit.FieldLabel("5 行", false, nil, false)
					kit.TextArea(ui.NewSignal(""), kit.InputOpts{Placeholder: "五行", Width: 320})
				})
			})
		})
	})
}

func demoSearchField() {
	shortcut := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.SearchField(ui.NewSignal(""), kit.SearchOpts{Width: 288})
		})
		kit.DemoBlock("带描述", func() {
			ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
				kit.FieldLabel("搜索文章", false, nil, false)
				kit.SearchField(ui.NewSignal(""), kit.SearchOpts{Width: 288})
				kit.FieldDescription("按回车搜索全部文章。", false)
			})
		})
		kit.DemoBlock("自定义图标", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.SearchField(ui.NewSignal(""), kit.SearchOpts{Width: 288, Icon: "house", Placeholder: "搜索房源..."})
				kit.SearchField(ui.NewSignal(""), kit.SearchOpts{Width: 288, Icon: "user", Placeholder: "搜索联系人..."})
			})
		})
		kit.DemoBlock("键盘快捷键", func() {
			kit.SearchField(shortcut, kit.SearchOpts{Width: 288, Shortcut: "⌘K", Placeholder: "快捷操作..."})
		})
	})
}

func demoNumberField() {
	num := func(v float64) *ui.Signal[float64] { return ui.NewSignal(v) }
	basic, vPrimary, vSecondary := num(0), num(0), num(0)
	withDesc, requiredF, disabledF, invalidQ := num(0), num(0), num(50), num(0)
	controlled, step1, customIcons := num(0), num(0), num(1024)
	eur, percent := num(99), num(50)
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.NumberField(basic, kit.NumOpts{Width: 160})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
					ui.Text("主要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
					kit.NumberField(vPrimary, kit.NumOpts{Width: 200})
				})
				ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
					ui.Text("次要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
					kit.NumberField(vSecondary, kit.NumOpts{Width: 200, Secondary: true})
				})
			})
		})
		kit.DemoBlock("带描述", func() {
			fieldCol(200, func() {
				kit.FieldLabel("宽度（像素）", false, nil, false)
				kit.NumberField(withDesc, kit.NumOpts{Width: 200})
				kit.FieldDescription("请输入像素宽度（最小 0）", false)
			})
		})
		kit.DemoBlock("状态", func() {
			ui.Column().Style(s.Gap(16), s.Width(200)).Children(func() {
				fieldCol(200, func() {
					kit.FieldLabel("数量", true, nil, false)
					kit.NumberField(requiredF, kit.NumOpts{Width: 200})
				})
				fieldCol(200, func() {
					kit.FieldLabel("库存", false, nil, true)
					kit.NumberField(disabledF, kit.NumOpts{Width: 200, Disabled: true})
				})
				fieldCol(200, func() {
					kit.FieldLabel("数量", false, func() bool { return true }, false)
					kit.NumberField(invalidQ, kit.NumOpts{Width: 200, Invalid: true})
					kit.FieldErrorText("数量必须大于 0")
				})
			})
		})
		kit.DemoBlock("受控用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.NumberField(controlled, kit.NumOpts{Width: 200})
				ui.Text(func() string { return fmt.Sprintf("当前值：%g", controlled.Get()) }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("步进", func() {
			ui.Column().Style(s.Gap(16), s.Width(200)).Children(func() {
				fieldCol(200, func() {
					kit.FieldLabel("步长：1", false, nil, false)
					kit.NumberField(step1, kit.NumOpts{Width: 200, Min: 0, Max: 100, Step: 1})
					kit.FieldDescription("每次递增 1", false)
				})
				fieldCol(200, func() {
					kit.FieldLabel("自定义图标", false, nil, false)
					kit.NumberField(customIcons, kit.NumOpts{Width: 200, MinusIcon: "search", PlusIcon: "zoom-in"})
				})
			})
		})
		kit.DemoBlock("格式化", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				kit.NumberField(eur, kit.NumOpts{Width: 200, Format: func(n float64) string { return fmt.Sprintf("€%g", n) }})
				kit.NumberField(percent, kit.NumOpts{Width: 200, Format: func(n float64) string { return fmt.Sprintf("%g%%", n) }})
			})
		})
	})
}

func demoInputGroup() {
	copied := ui.NewSignal(false)
	field := func(label string, body func(), desc string) {
		ui.Column().Style(s.Gap(4), s.Width(280)).Children(func() {
			if label != "" {
				kit.FieldLabel(label, false, nil, false)
			}
			body()
			if desc != "" {
				kit.FieldDescription(desc, false)
			}
		})
	}
	mutedText := func(t string) func() {
		return func() { ui.Text(t).Style(s.FontSize(14), s.TextColor(kit.Muted)) }
	}
	iconSlot := func(name string) func() {
		return func() { kit.Icon(name, 16, kit.Muted(), 1.75) }
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			field("邮箱地址", func() {
				kit.InputGroup(ui.NewSignal(""), kit.InputOpts{Placeholder: "name@email.com", Width: 280}, func() {
					kit.GroupLeading(iconSlot("mail"))
				}, nil)
			}, "")
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				field("主要形态", func() {
					kit.InputGroup(ui.NewSignal(""), kit.InputOpts{Placeholder: "name@email.com", Width: 280}, func() {
						kit.GroupLeading(iconSlot("mail"))
					}, nil)
				}, "")
				field("次要形态", func() {
					kit.InputGroup(ui.NewSignal(""), kit.InputOpts{Placeholder: "name@email.com", Secondary: true, Width: 280}, func() {
						kit.GroupLeading(iconSlot("mail"))
					}, nil)
				}, "")
			})
		})
		kit.DemoBlock("前后缀", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				field("网站", func() {
					v := ui.NewSignal("pally.dev")
					kit.InputGroup(v, kit.InputOpts{Width: 280}, func() { kit.GroupLeading(mutedText("https://")) }, nil)
				}, "")
				field("网站", func() {
					v := ui.NewSignal("pally")
					kit.InputGroup(v, kit.InputOpts{Width: 280}, nil, func() { kit.GroupTrailing(mutedText(".dev")) })
				}, "")
				field("网站", func() {
					v := ui.NewSignal("pally")
					kit.InputGroup(v, kit.InputOpts{Width: 280}, func() { kit.GroupLeading(iconSlot("globe")) }, func() { kit.GroupTrailing(mutedText(".dev")) })
				}, "")
				field("金额", func() {
					kit.InputGroup(ui.NewSignal(""), kit.InputOpts{Placeholder: "0.00", Width: 280}, func() { kit.GroupLeading(mutedText("$")) }, func() { kit.GroupTrailing(mutedText("USD")) })
				}, "")
				field("", func() {
					kit.InputGroup(ui.NewSignal(""), kit.InputOpts{Placeholder: "邮箱地址", Width: 280}, nil, func() {
						ui.Box().Style(s.PaddingRight(8), s.Align(s.Center)).Children(func() {
							ui.Box().Style(s.Radius(16), s.Background(kit.AccentSoft), s.PaddingLeft(8), s.PaddingRight(8), s.PaddingTop(2), s.PaddingBottom(2), s.AlignSelf(s.Start)).Children(func() {
								ui.Text("专业版").Style(s.FontSize(12), s.FontWeight(s.Medium), s.LineHeight(20.0/12), s.TextColor(kit.AccentSoftFg))
							})
						})
					})
				}, "")
			})
		})
		kit.DemoBlock("复制钮", func() {
			field("网站", func() {
				v := ui.NewSignal("pally.dev")
				kit.InputGroup(v, kit.InputOpts{Width: 280}, func() { kit.GroupLeading(iconSlot("globe")) }, func() {
					ui.Show(copied, func() {
						kit.StyledButton("复制", kit.BtnOpts{Variant: 4, Size: "sm", Icon: "check", IconOnly: true}, nil)
					}, func() {
						kit.StyledButton("复制", kit.BtnOpts{Variant: 4, Size: "sm", Icon: "copy", IconOnly: true}, func() {
							copied.Set(true)
							time.AfterFunc(1600*time.Millisecond, func() { copied.Set(false) })
						})
					})
				})
			}, "")
		})
	})
}

func demoInputOTP() {
	controlled := ui.NewSignal("")
	justCompleted := ui.NewSignal(false)
	formValue := ui.NewSignal("")
	formError := ui.NewSignal("")
	formSubmitting := ui.NewSignal(false)
	ctx := ui.Current()
	submitForm := func() {
		formError.Set("")
		if len([]rune(formValue.Peek())) != 6 {
			formError.Set("请输入全部 6 位数字")
			return
		}
		formSubmitting.Set(true)
		time.AfterFunc(1500*time.Millisecond, func() {
			ctx.Post(func() {
				if formValue.Peek() == "123456" {
					formValue.Set("")
				} else {
					formError.Set("验证码无效，请重试。")
				}
				formSubmitting.Set(false)
			})
		})
	}
	verifyHeader := func() {
		ui.Column().Style(s.Gap(4)).Children(func() {
			kit.FieldLabel("验证账号", false, nil, false)
			ui.Text("验证码已发送至 a****@gmail.com").Style(s.FontSize(14), s.TextColor(kit.Muted))
		})
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(8), s.Width(280)).Children(func() {
				verifyHeader()
				kit.InputOTP(ui.NewSignal(""), 6, []int{3, 3}, kit.OtpOpts{})
				otpResendRow()
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(24), s.Align(s.Start)).Children(func() {
				ui.Column().Style(s.Gap(8)).Children(func() {
					kit.FieldLabel("主要形态", false, nil, false)
					kit.InputOTP(ui.NewSignal(""), 6, []int{3, 3}, kit.OtpOpts{})
				})
				ui.Column().Style(s.Gap(8)).Children(func() {
					kit.FieldLabel("次要形态", false, nil, false)
					kit.InputOTP(ui.NewSignal(""), 6, []int{3, 3}, kit.OtpOpts{Secondary: true})
				})
			})
		})
		kit.DemoBlock("禁用态", func() {
			ui.Column().Style(s.Gap(8), s.Width(280)).Children(func() {
				kit.FieldLabel("验证账号", false, nil, true)
				kit.FieldDescription("当前已停用验证码校验", true)
				kit.InputOTP(ui.NewSignal(""), 6, []int{3, 3}, kit.OtpOpts{Disabled: true})
			})
		})
		kit.DemoBlock("四位数字", func() {
			ui.Column().Style(s.Gap(8), s.Width(280)).Children(func() {
				kit.FieldLabel("输入 PIN 码", false, nil, false)
				kit.InputOTP(ui.NewSignal(""), 4, nil, kit.OtpOpts{})
			})
		})
		kit.DemoBlock("受控用法", func() {
			ui.Column().Style(s.Gap(8), s.Width(280)).Children(func() {
				kit.FieldLabel("验证账号", false, nil, false)
				kit.InputOTP(controlled, 6, []int{3, 3}, kit.OtpOpts{OnComplete: func(string) { justCompleted.Set(true) }})
				ui.Show(func() bool { return len([]rune(controlled.Get())) > 0 }, func() {
					ui.Text(func() string {
						if justCompleted.Get() {
							return "已填满：" + controlled.Get()
						}
						return "输入中…"
					}).Style(s.FontSize(12), s.TextColor(kit.Muted))
				}, func() {
					kit.FieldDescription("请输入 6 位验证码", false)
				})
			})
		})
		kit.DemoBlock("表单示例", func() {
			ui.Column().Style(s.Gap(12), s.Width(280)).Children(func() {
				verifyHeader()
				kit.InputOTP(formValue, 6, []int{3, 3}, kit.OtpOpts{Invalid: func() bool { return formError.Get() != "" }})
				ui.Show(func() bool { return formError.Get() != "" }, func() {
					ui.Text(formError).Style(s.FontSize(12), s.TextColor(kit.Danger))
				})
				kit.StyledButtonDyn(func() string {
					if formSubmitting.Get() {
						return "验证中…"
					}
					return "验证"
				}, kit.BtnOpts{Variant: 0, Size: "md"}, submitForm)
			})
		})
	})
}

func otpResendRow() {
	seconds := ui.NewSignal(30)
	ui.Row().Style(s.Align(s.Center), s.Gap(4)).Children(func() {
		ui.Text("没有收到验证码？").Style(s.FontSize(12), s.TextColor(kit.Muted))
		ui.Show(func() bool { return seconds.Get() > 0 }, func() {
			ui.Text(func() string { return fmt.Sprintf("%ds 后重发", seconds.Get()) }).Style(s.FontSize(12), s.TextColor(kit.Muted))
		}, func() {
			ui.Button("").Label("重新发送").Style(s.Padding(0), s.Background(kit.TransparentColor()), s.BorderWidth(0), s.Hover(s.Background(kit.TransparentColor()))).OnClick(func() {
				seconds.Set(30)
			}).Children(func() {
				ui.Text("重新发送").Style(s.FontSize(12), s.TextColor(kit.AccentSoftFg))
			})
		})
	})
	// 倒计时（演示用，1 秒一跳；信号只经 Post 写）。
	ctx := ui.Current()
	var tick func()
	tick = func() {
		time.AfterFunc(time.Second, func() {
			ctx.Post(func() {
				if seconds.Peek() > 0 {
					seconds.Set(seconds.Peek() - 1)
					tick()
				}
			})
		})
	}
	tick()
}

func demoCheckbox() {
	basic := ui.NewSignal(true)
	invalidSig := ui.NewSignal(false)
	controlled := ui.NewSignal(false)
	notif := ui.NewSignal(true)
	features := []*ui.Signal[bool]{ui.NewSignal(true), ui.NewSignal(false), ui.NewSignal(true)}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Checkbox(basic, "接受条款", kit.CheckOpts{})
				kit.Checkbox(ui.NewSignal(false), "单独的勾选项", kit.CheckOpts{})
			})
		})
		kit.DemoBlock("禁用态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Checkbox(ui.NewSignal(true), "高级功能", kit.CheckOpts{Disabled: true})
				kit.Checkbox(ui.NewSignal(false), "高级功能", kit.CheckOpts{Disabled: true})
			})
		})
		kit.DemoBlock("带描述", func() {
			ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
				kit.Checkbox(ui.NewSignal(true), "启用通知", kit.CheckOpts{})
				kit.FieldDescription("接收重要事件的通知", false)
			})
		})
		kit.DemoBlock("无效态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Checkbox(invalidSig, "同意服务条款", kit.CheckOpts{Invalid: true})
			})
		})
		kit.DemoBlock("受控用法", func() {
			ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(func() {
				kit.Checkbox(controlled, "受控选项", kit.CheckOpts{})
				ui.Text("状态：").Style(s.FontSize(14), s.TextColor(kit.Muted))
				ui.Text(func() string {
					if controlled.Get() {
						return "已选中"
					}
					return "未选中"
				}).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("半选态", func() {
			kit.Checkbox(ui.NewSignal(false), "全选", kit.CheckOpts{Indeterminate: true})
		})
		kit.DemoBlock("表单集成", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Checkbox(notif, "启用通知", kit.CheckOpts{})
				for i, f := range features {
					kit.Checkbox(f, []string{"邮件提醒", "短信提醒", "推送通知"}[i], kit.CheckOpts{})
				}
				kit.StyledButton("提交", kit.BtnOpts{Variant: 4, Size: "sm"}, nil)
			})
		})
	})
}

func demoCheckboxGroup() {
	features := []*ui.Signal[bool]{ui.NewSignal(true), ui.NewSignal(false), ui.NewSignal(true)}
	items := []struct{ label, desc string }{
		{"邮件通知", "通过电子邮件接收更新"},
		{"短信通知", "重要事件发送短信提醒"},
		{"推送通知", "应用内实时推送提醒"},
	}
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for i, it := range items {
					ui.Column().Style(s.Gap(4), s.Align(s.Start)).Children(func() {
						kit.Checkbox(features[i], it.label, kit.CheckOpts{})
						kit.FieldDescription(it.desc, false)
					})
				}
			})
		})
		kit.DemoBlock("禁用态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for i, it := range items {
					kit.Checkbox(features[i], it.label, kit.CheckOpts{Disabled: true})
				}
			})
		})
		kit.DemoBlock("半选态", func() {
			kit.Checkbox(ui.NewSignal(false), "全选", kit.CheckOpts{Indeterminate: true})
		})
	})
}

func demoRadioGroup() {
	basic := ui.NewSignal("a")
	horizontal := ui.NewSignal("option1")
	validation := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				for _, sp := range []struct{ v, l string }{{"a", "选项一"}, {"b", "选项二"}, {"c", "选项三"}} {
					kit.Radio(basic, sp.v, sp.l, kit.RadioOpts{})
				}
			})
		})
		kit.DemoBlock("横向排列", func() {
			demoRow(func() {
				for _, sp := range []struct{ v, l string }{{"option1", "选项 1"}, {"option2", "选项 2"}, {"option3", "选项 3"}} {
					kit.Radio(horizontal, sp.v, sp.l, kit.RadioOpts{})
				}
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				ui.Text("主要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
				kit.Radio(basic, "a", "主要形态选项", kit.RadioOpts{})
				ui.Text("次要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
				kit.Radio(basic, "b", "次要形态选项", kit.RadioOpts{Secondary: true})
				ui.Text("自定义指示器").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
				kit.Radio(basic, "c", "自定义指示器选项", kit.RadioOpts{IndicatorCheck: true})
			})
		})
		kit.DemoBlock("禁用态", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Radio(ui.NewSignal("x"), "x", "已选中的禁用项", kit.RadioOpts{Disabled: true})
				kit.Radio(ui.NewSignal(""), "y", "未选中的禁用项", kit.RadioOpts{Disabled: true})
			})
		})
		kit.DemoBlock("非受控", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				sel := ui.NewSignal("")
				for _, sp := range []struct{ v, l string }{{"1", "第一项"}, {"2", "第二项"}} {
					kit.Radio(sel, sp.v, sp.l, kit.RadioOpts{})
				}
				ui.Text(func() string { return "当前选择：" + sel.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted), s.PaddingTop(8))
			})
		})
		kit.DemoBlock("校验", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Radio(validation, "yes", "是，我同意", kit.RadioOpts{})
				kit.Radio(validation, "no", "否", kit.RadioOpts{})
				ui.Text(func() string {
					if validation.Get() == "" {
						return "请选择一个选项"
					}
					return "已选择：" + validation.Get()
				}).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}

var selectStates = []kit.SelectItem{
	{ID: "florida", Label: "佛罗里达州"},
	{ID: "delaware", Label: "特拉华州"},
	{ID: "california", Label: "加利福尼亚州"},
	{ID: "texas", Label: "得克萨斯州"},
	{ID: "new-york", Label: "纽约州"},
	{ID: "washington", Label: "华盛顿州"},
}

var selectAnimals = []kit.SelectItem{
	{ID: "dog", Label: "狗"},
	{ID: "cat", Label: "猫", Disabled: true},
	{ID: "bird", Label: "鸟"},
	{ID: "kangaroo", Label: "袋鼠", Disabled: true},
	{ID: "elephant", Label: "大象"},
	{ID: "tiger", Label: "老虎"},
}

var selectCountriesMulti = []kit.SelectItem{
	{ID: "argentina", Label: "阿根廷"},
	{ID: "venezuela", Label: "委内瑞拉"},
	{ID: "japan", Label: "日本"},
	{ID: "france", Label: "法国"},
	{ID: "italy", Label: "意大利"},
	{ID: "spain", Label: "西班牙"},
	{ID: "thailand", Label: "泰国"},
	{ID: "new-zealand", Label: "新西兰"},
	{ID: "iceland", Label: "冰岛"},
}

var selectCountrySections = []kit.SelectSection{
	{Title: "北美洲", Items: []kit.SelectItem{
		{ID: "usa", Label: "美国"},
		{ID: "canada", Label: "加拿大"},
		{ID: "mexico", Label: "墨西哥"},
	}},
	{Title: "", Items: nil},
	{Title: "欧洲", Items: []kit.SelectItem{
		{ID: "france", Label: "法国"},
		{ID: "germany", Label: "德国"},
		{ID: "italy2", Label: "意大利"},
	}},
}

func demoSelect() {
	basic := ui.NewSignal("")
	primary := ui.NewSignal("")
	secondary := ui.NewSignal("")
	withDesc := ui.NewSignal("")
	animal := ui.NewSignal("")
	multi := ui.NewSignalFunc[[]string](nil, nil)
	grouped := ui.NewSignal("")
	controlledOpen := ui.NewSignal(false)
	clearableVal := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				kit.SelectSingle(basic, []kit.SelectSection{{Items: selectStates}}, kit.SelectOpts{Placeholder: "请选择", Width: 288})
			})
		})
		kit.DemoBlock("形态", func() {
			ui.Column().Style(s.Gap(16), s.Align(s.Start)).Children(func() {
				ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
					ui.Text("主要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
					kit.SelectSingle(primary, []kit.SelectSection{{Items: []kit.SelectItem{{ID: "option1", Label: "选项 1"}, {ID: "option2", Label: "选项 2"}}}}, kit.SelectOpts{Placeholder: "请选择", Width: 288})
				})
				ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
					ui.Text("次要形态").Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(kit.Muted))
					kit.SelectSingle(secondary, []kit.SelectSection{{Items: []kit.SelectItem{{ID: "option1", Label: "选项 1"}, {ID: "option2", Label: "选项 2"}}}}, kit.SelectOpts{Placeholder: "请选择", Secondary: true, Width: 288})
				})
			})
		})
		kit.DemoBlock("带描述", func() {
			fieldCol(288, func() {
				kit.FieldLabel("州", false, nil, false)
				kit.SelectSingle(withDesc, []kit.SelectSection{{Items: selectStates}}, kit.SelectOpts{Placeholder: "请选择", Width: 288})
				kit.FieldDescription("选择你的居住州", false)
			})
		})
		kit.DemoBlock("含禁用项", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				kit.SelectSingle(animal, []kit.SelectSection{{Items: selectAnimals}}, kit.SelectOpts{Placeholder: "选择动物", Width: 288})
			})
		})
		kit.DemoBlock("多选", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				kit.SelectMulti(multi, []kit.SelectSection{{Items: selectCountriesMulti}}, kit.SelectOpts{Placeholder: "选择国家/地区", Width: 288})
			})
		})
		kit.DemoBlock("分组选项", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				kit.SelectSingle(grouped, selectCountrySections, kit.SelectOpts{Placeholder: "选择国家/地区", Width: 288})
			})
		})
		kit.DemoBlock("受控开合", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				// 受控形态在 Go 侧以同一面板信号近似：点下方钮开合。
				kit.SelectSingle(controlledOpenVal(controlledOpen), []kit.SelectSection{{Items: selectStates}}, kit.SelectOpts{Placeholder: "请选择", Width: 288})
			})
		})
		kit.DemoBlock("带清空钮", func() {
			ui.Box().Style(s.Width(288)).Children(func() {
				kit.SelectSingle(clearableVal, []kit.SelectSection{{Items: selectStates}}, kit.SelectOpts{Placeholder: "请选择", Width: 288, Clearable: true})
			})
		})
	})
}

func controlledOpenVal(open *ui.Signal[bool]) *ui.Signal[string] {
	// 受控开合的演示值槽（开合本身由面板信号托管，此处仅承载选中值）。
	return ui.NewSignal("")
}

var fruitsList = []string{"苹果", "香蕉", "橙子", "葡萄", "草莓", "西瓜", "芒果", "柠檬"}

func demoComboBox() {
	picked := ui.NewSignal("苹果")
	open := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				btn := ui.Button("").Label("组合框").Style(s.Width(288), s.Height(36), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(12), s.Background(kit.Surface), s.BorderWidth(0), s.Shadow(kit.ShadowField), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#EFEFF0")))).OnClick(func() { open.Set(!open.Peek()) }).Children(func() {
					ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Width(s.Fill)).Children(func() {
						ui.Text(picked).Style(s.FontSize(14), s.TextColor(kit.Foreground), s.Grow(1), s.MinWidth(0))
						kit.IconDyn("chevron-down", 16, kit.Muted, 1.75)
					})
				})
				ui.Popover(btn, open, func(panel ui.Element) {
					panel.Style(s.Width(288), s.Radius(20), s.Background(kit.Surface), s.Shadow(kit.ShadowOverlay), s.Padding(8))
					panel.Children(func() {
						ui.Column().Style(s.Gap(2), s.Width(s.Fill)).Children(func() {
							for _, f := range fruitsList {
								fruit := f
								ui.Button("").Label(fruit).Style(s.Width(s.Fill), s.MinHeight(36), s.PaddingLeft(10), s.PaddingRight(10), s.Radius(16), s.Background(kit.TransparentColor()), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Start), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() {
									picked.Set(fruit)
									open.Set(false)
								}).Children(func() {
									ui.Text(fruit).Style(s.FontSize(14), s.TextColor(kit.Foreground))
								})
							}
						})
					})
				}, ui.Placement{Side: ui.SideBottom, Align: s.Start, Offset: 4})
				ui.Text(func() string { return "已选：" + picked.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoAutocomplete() {
	v := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基础", func() {
			ui.Column().Style(s.Gap(8), s.Align(s.Start)).Children(func() {
				kit.FieldLabel("水果", false, nil, false)
				kit.ComboBox(v, fruitsList, kit.InputOpts{Placeholder: "输入以搜索水果", Width: 288})
				ui.Text(func() string {
					if v.Get() == "" {
						return "输入过滤候选，点选回填。"
					}
					return "当前值：" + v.Get()
				}).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
	})
}

func demoSlider() {
	volume := ui.NewSignal(40.0)
	muted := ui.NewSignal(40.0)
	usd := ui.NewSignal(250.0)
	controlled := ui.NewSignal(40.0)
	usdFormat := func(n float64) string { return fmt.Sprintf("$%s", strings.TrimSuffix(fmt.Sprintf("%.0f", n), "")) }
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Slider(volume, kit.SliderOpts{Label: "音量", Width: 320})
		})
		kit.DemoBlock("禁用态", func() {
			kit.Slider(muted, kit.SliderOpts{Label: "音量", Width: 320, Disabled: true})
		})
		kit.DemoBlock("受控用法", func() {
			ui.Column().Style(s.Gap(12), s.Align(s.Start)).Children(func() {
				kit.Slider(controlled, kit.SliderOpts{Label: "音量", Width: 320})
				ui.Text(func() string { return fmt.Sprintf("当前值：%g", controlled.Get()) }).Style(s.FontSize(14), s.TextColor(kit.Muted))
			})
		})
		kit.DemoBlock("自定义取值格式", func() {
			kit.Slider(usd, kit.SliderOpts{Label: "价格", Width: 320, Min: 0, Max: 1000, Format: usdFormat})
		})
	})
}

func demoSwitch() {
	social := ui.NewSignal(true)
	bluetooth := ui.NewSignal(false)
	airplane := ui.NewSignal(false)
	notif := ui.NewSignal(true)
	marketing := ui.NewSignal(false)
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.Switch(ui.NewSignal(false), kit.SwitchOpts{Label: "开关"})
		})
		kit.DemoBlock("尺寸", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				for _, sp := range []struct{ size, label string }{{"sm", "小"}, {"md", "中"}, {"lg", "大"}} {
					kit.Switch(ui.NewSignal(true), kit.SwitchOpts{Size: sp.size, Label: sp.label})
				}
			})
		})
		kit.DemoBlock("禁用态", func() {
			kit.Switch(ui.NewSignal(false), kit.SwitchOpts{Label: "停用的通知", Disabled: true})
		})
		kit.DemoBlock("受控用法", func() {
			kit.Switch(notif, kit.SwitchOpts{Label: "Wi-Fi"})
		})
		kit.DemoBlock("标签与说明", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				kit.Switch(ui.NewSignal(true), kit.SwitchOpts{Label: "标签在后"})
				kit.Switch(ui.NewSignal(true), kit.SwitchOpts{Label: "标签在前", LabelBefore: true})
				kit.Switch(airplane, kit.SwitchOpts{Label: "飞行模式", Description: "关闭所有无线连接。"})
			})
		})
		kit.DemoBlock("分组", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				kit.Switch(social, kit.SwitchOpts{Label: "允许通知"})
				kit.Switch(bluetooth, kit.SwitchOpts{Label: "营销邮件"})
				kit.Switch(ui.NewSignal(false), kit.SwitchOpts{Label: "社媒动态"})
			})
		})
		kit.DemoBlock("表单集成", func() {
			ui.Column().Style(s.Gap(20), s.Align(s.Start)).Children(func() {
				kit.Switch(notif, kit.SwitchOpts{Label: "启用通知"})
				kit.Switch(marketing, kit.SwitchOpts{Label: "订阅资讯", Description: "每周一封产品动态"})
				kit.Switch(social, kit.SwitchOpts{Label: "接收动态"})
				kit.StyledButton("提交", kit.BtnOpts{Variant: 0, Size: "sm"}, nil)
			})
		})
	})
}

func demoLabel() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.FieldLabel("姓名", false, nil, false)
		})
		kit.DemoBlock("必填", func() {
			kit.FieldLabel("姓名", true, nil, false)
		})
		kit.DemoBlock("禁用态", func() {
			kit.FieldLabel("姓名", false, nil, true)
		})
		kit.DemoBlock("无效态", func() {
			kit.FieldLabel("姓名", false, func() bool { return true }, false)
		})
	})
}

func demoDescription() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.FieldDescription("请输入名字和姓氏。", false)
		})
		kit.DemoBlock("配合文本字段", func() {
			fieldCol(288, func() {
				kit.FieldLabel("姓名", false, nil, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入姓名"})
				kit.FieldDescription("请输入名字和姓氏。", false)
			})
		})
	})
}

func demoFieldError() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			fieldCol(288, func() {
				kit.FieldLabel("邮箱", false, func() bool { return true }, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入邮箱", Invalid: true})
				kit.FieldErrorText("请输入有效的邮箱地址")
			})
		})
	})
}

func demoErrorMessage() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			kit.ErrorMessage("该用户名已被占用")
		})
		kit.DemoBlock("配合文本字段", func() {
			fieldCol(288, func() {
				kit.FieldLabel("用户名", false, func() bool { return true }, false)
				kit.Input(ui.NewSignal(""), kit.InputOpts{Invalid: true})
				kit.ErrorMessage("该用户名已被占用")
			})
		})
	})
}

func demoFieldset() {
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(16), s.Width(320)).Children(func() {
				ui.Text("账户").Style(s.FontSize(16), s.FontWeight(s.Medium), s.TextColor(kit.Foreground))
				fieldCol(320, func() {
					kit.FieldLabel("邮箱", false, nil, false)
					kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请输入邮箱"})
				})
				fieldCol(320, func() {
					kit.FieldLabel("通知偏好", false, nil, false)
					kit.Input(ui.NewSignal(""), kit.InputOpts{Placeholder: "请选择"})
				})
			})
		})
	})
}

func demoForm() {
	name := ui.NewSignal("")
	email := ui.NewSignal("")
	submitted := ui.NewSignal("")
	demoCol(func() {
		kit.DemoBlock("基本用法", func() {
			ui.Column().Style(s.Gap(20), s.Width(320)).Children(func() {
				fieldCol(320, func() {
					kit.FieldLabel("名字", true, nil, false)
					kit.Input(name, kit.InputOpts{Placeholder: "请输入姓名"})
				})
				fieldCol(320, func() {
					kit.FieldLabel("邮箱", true, nil, false)
					kit.Input(email, kit.InputOpts{Placeholder: "请输入邮箱"})
				})
				kit.StyledButton("提交", kit.BtnOpts{Variant: 0, Size: "md"}, func() {
					submitted.Set(fmt.Sprintf("%s <%s>", name.Peek(), email.Peek()))
				})
				ui.Show(func() bool { return submitted.Get() != "" }, func() {
					ui.Text(func() string { return "已提交：" + submitted.Get() }).Style(s.FontSize(14), s.TextColor(kit.Muted))
				})
			})
		})
	})
}

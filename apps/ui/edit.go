package main

// [INPUT]: 依赖 mygo 的 ui/style、原生文件对话框与剪贴板；操作对象为各会话的本机展示偏好（名/脸/职责/目录）
//
// [OUTPUT]: 提供编辑助理弹窗（脸选择、名字、职责、安全说明、项目文件夹）、重命名弹窗、解雇确认与相应动作
// [POS]: apps/ui 的资料编辑层；灵动岛与侧栏行菜单共用同一套弹窗，安全模式只说明（策略归 Agent）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"path/filepath"
	"strings"

	"github.com/egoist/mygo"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/transfer"
	"github.com/egoist/mygo/ui"
)

// writeClipboard 写纯文本到剪贴板（导出对话用）。
func writeClipboard(text string) error {
	return mygo.Clipboard.Write(transfer.TextData(text))
}

func folderName(path string) string {
	clean := filepath.Clean(path)
	if clean == "." || clean == "" {
		return path
	}
	return filepath.Base(clean)
}

func (a *chat) openEdit(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	a.editIdx = idx
	a.editOpen.Set(true)
}

func (a *chat) openRename(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	a.renameIdx = idx
	a.renameOpen.Set(true)
}

func (a *chat) openDelete(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	a.deleteIdx = idx
	a.deleteOpen.Set(true)
}

// pickWorkspace 弹原生目录选择，选中后写回会话目录并在其上重启会话（ACP 以新 cwd 建会话）。
func (a *chat) pickWorkspace(idx int, apply func(cwd string)) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	sess := a.sessions[idx]
	go func() {
		paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
			Title:       "选择项目文件夹",
			Directory:   true,
			DefaultPath: sess.cwd,
			ButtonLabel: "选择",
		})
		if err != nil || len(paths) == 0 {
			return
		}
		picked := paths[0]
		a.post(func() { apply(picked) })
	}()
}

// restartSession 在新工作目录上重连会话：关旧连接、清本机消息流（仅当前会话），并重新连接。
func (a *chat) restartSession(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	sess := a.sessions[idx]
	if sess.client != nil {
		old := sess.client
		sess.client = nil
		go old.Close()
	}
	sess.busy.Set(false)
	if idx == a.curIdx() {
		sess.msgs.Set(nil)
	}
	a.connectIdx(idx)
}

// applyDelete 解雇当前弹窗对象：关连接、清流、复位展示偏好（Agent 本地数据不受影响）。
func (a *chat) applyDelete(idx int) {
	if idx < 0 || idx >= len(a.sessions) {
		return
	}
	sess := a.sessions[idx]
	if sess.client != nil {
		old := sess.client
		sess.client = nil
		go old.Close()
	}
	sess.msgs.Set(nil)
	sess.busy.Set(false)
	sess.unread.Set(false)
	sess.pinned.Set(false)
	sess.alias.Set("")
	sess.face.Set("")
	sess.desc.Set("")
	sess.cwd = a.defaultCwd
	a.refreshRows()
	a.status.Set(sess.spec.Name + " 会话已清空")
}

// editDialog 是编辑助理弹窗：脸/名字/职责/权限说明/项目文件夹，480 宽模态卡。
func (a *chat) editDialog() {
	ui.Dialog(a.editOpen, func(panel ui.Element) {
		idx := a.editIdx
		if idx < 0 || idx >= len(a.sessions) {
			return
		}
		sess := a.sessions[idx]
		nameDraft := ui.NewSignal(sess.displayName())
		descDraft := ui.NewSignal(sess.desc.Peek())
		faceDraft := ui.NewSignal(sess.face.Peek())
		cwdDraft := ui.NewSignal(sess.cwd)
		panel.Style(s.Width(480), s.MaxWidth(480), s.Radius(24), s.Background(s.Hex("#FFFFFF")), s.Shadow(
			s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
			s.BoxShadow{X: 0, Y: -6, Blur: 12, Color: s.RGBA(0, 0, 0, 0.03)},
			s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
		))
		panel.Children(func() {
			ui.ScrollView().Style(s.MaxHeight(640), s.Width(s.Fill)).Children(func() {
				ui.Column().Style(s.Width(s.Fill), s.PaddingTop(20), s.PaddingLeft(24), s.PaddingRight(24), s.PaddingBottom(20)).Children(func() {
					// 头：标题与副标题，行尾关闭钮（24 圆钮）。
					ui.Row().Style(s.Align(s.Start), s.Justify(s.SpaceBetween)).Children(func() {
						ui.Column().Style(s.Grow(1), s.MinWidth(0)).Children(func() {
							ui.Text("编辑助理").Style(s.FontSize(21), s.FontWeight(s.Semibold), s.LetterSpacing(-0.4))
							ui.Text("修改头像、名称、职责描述、安全权限与项目文件夹").Style(s.FontSize(13.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)), s.PaddingTop(2))
						})
						ui.Button("").Label("关闭").Style(s.Width(24), s.Height(24), s.Radius(12), s.Padding(0), s.Background(s.Hex("#EBEBEC")), s.TextColor(s.Hex(mutedHex)), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(func() { a.editOpen.Set(false) }).Children(func() {
							icon("x", 14, s.Hex(mutedHex), 1.75)
						})
					})
					// 脸选择：12 张肖像四列网格，选中外圈 accent（旧蜂窝选择器的可用形态）。
					ui.Column().Style(s.PaddingTop(18), s.Gap(8)).Children(func() {
						for r := 0; r < 3; r++ {
							rowFaces := faceIDs[r*4 : r*4+4]
							ui.Row().Style(s.Gap(8)).Children(func() {
								for _, fid := range rowFaces {
									id := fid
									ui.Button("").Label("头像 "+id).Style(s.Width(56), s.Height(56), s.Radius(999), s.Padding(2), s.Background(s.RGBA(0, 0, 0, 0)), s.BorderWidth(2), s.Cursor(s.CursorPointer),
										s.Dynamic(func() s.Attr {
											if faceDraft.Get() == id {
												return s.BorderColor(s.Hex(accentHex))
											}
											return s.BorderColor(s.RGBA(0, 0, 0, 0))
										})).OnClick(func() { faceDraft.Set(id) }).Children(func() {
										if b := faceBitmaps[id]; b != nil {
											ui.Image(b).Style(s.Width(52), s.Height(52), s.Radius(26))
										}
									})
								}
							})
						}
					})
					// 名字与职责。
					ui.Column().Style(s.PaddingTop(18), s.Gap(6)).Children(func() {
						fieldLabel("名字")
						ui.TextInput(nameDraft).Placeholder("例如：Alex").Style(s.Width(s.Fill))
					})
					ui.Column().Style(s.PaddingTop(14), s.Gap(6)).Children(func() {
						fieldLabel("它要做什么？")
						ui.TextArea(descDraft).Placeholder("用一两句话描述这份工作").Lines(2, 4).Style(s.Width(s.Fill))
					})
					// 权限与安全：只说明，开关归 Agent（Pally 不持策略）。
					ui.Column().Style(s.PaddingTop(16), s.Gap(6)).Children(func() {
						fieldLabel("权限与安全")
						ui.Row().Style(s.Align(s.Center), s.Gap(12), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(12), s.PaddingBottom(12), s.Radius(16), s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0")), s.Background(s.Hex("#EFEFF0"))).Children(func() {
							icon("lock", 28, s.RGBA(0, 0, 0, 0.36), 1.75)
							ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(2)).Children(func() {
								ui.Text("安全审批模式").Style(s.FontSize(14), s.FontWeight(s.Semibold), s.TextColor(s.Hex(foregroundHex)))
								ui.Text("由本机 Agent 决定：高风险操作是否向你请求确认；Pally 只如实呈现结果，不持开关。").Style(s.FontSize(12), s.LineHeight(17.0/12), s.TextColor(s.Hex(mutedHex)), s.MaxLines(2))
							})
							pill(ToneGray, "Agent 决定")
						})
					})
					// 项目文件夹：目录行 + 选择钮（选中在保存时生效并重启会话）。
					ui.Column().Style(s.PaddingTop(16), s.Gap(6)).Children(func() {
						fieldLabel("项目文件夹")
						ui.Row().Style(s.Align(s.Center), s.Gap(12), s.PaddingLeft(14), s.PaddingRight(14), s.PaddingTop(12), s.PaddingBottom(12), s.Radius(16), s.BorderWidth(1), s.BorderColor(s.Hex("#DEDEE0")), s.Background(s.Hex("#EFEFF0"))).Children(func() {
							icon("folder-open", 17, s.Hex(foregroundHex), 1.75)
							ui.Column().Style(s.Grow(1), s.MinWidth(0), s.Gap(1)).Children(func() {
								ui.Text(func() string { return folderName(cwdDraft.Get()) }).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex(foregroundHex)), s.MaxLines(1))
								ui.Text(func() string { return cwdDraft.Get() }).Style(s.FontSize(12), s.TextColor(s.Hex(mutedHex)), s.MaxLines(1))
							})
							smallButton("选择", func() {
								a.pickWorkspace(idx, func(picked string) { cwdDraft.Set(picked) })
							})
						})
					})
					// 页脚：取消（幽灵）/ 保存修改（主色，名为空禁用）。
					ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(10), s.PaddingTop(22)).Children(func() {
						ui.Button("取消").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0)), s.TextColor(s.Hex(foregroundHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() { a.editOpen.Set(false) })
						ui.Button("保存修改").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex(accentHex)), s.TextColor(s.Hex(accentFgHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex(accentHoverHex)))).Disabled(func() bool { return strings.TrimSpace(nameDraft.Get()) == "" }).OnClick(func() {
							name := strings.TrimSpace(nameDraft.Peek())
							if name == sess.spec.Name {
								sess.alias.Set("")
							} else {
								sess.alias.Set(name)
							}
							sess.desc.Set(strings.TrimSpace(descDraft.Peek()))
							sess.face.Set(faceDraft.Peek())
							if cwdDraft.Peek() != sess.cwd {
								sess.cwd = cwdDraft.Peek()
								a.editOpen.Set(false)
								a.restartSession(idx)
								return
							}
							a.editOpen.Set(false)
							a.status.Set("助理资料已保存")
						})
					})
				})
			})
		})
	})
}

// fieldLabel 是表单标签（旧 FieldLabel：12 号中等灰字）。
func fieldLabel(text string) {
	ui.Text(text).Style(s.FontSize(12), s.FontWeight(s.Medium), s.TextColor(s.RGBA(0, 0, 0, 0.5)))
}

// smallButton 是 32 高胶囊次级钮（旧 variant2/sm 口径）。
func smallButton(label string, onClick func()) {
	ui.Button("").Label(label).Style(s.Height(32), s.PaddingLeft(12), s.PaddingRight(12), s.Radius(999), s.Background(s.Hex("#EBEBEC")), s.BorderWidth(0), s.Align(s.Center), s.Justify(s.Center), s.Hover(s.Background(s.Hex("#E1E1E2")))).OnClick(onClick).Children(func() {
		ui.Text(label).Style(s.FontSize(14), s.FontWeight(s.Medium), s.TextColor(s.Hex(foregroundHex)))
	})
}

// renameDialog 是重命名弹窗（旧侧栏菜单「重命名」同款表单：名输入 + 取消/保存）。
func (a *chat) renameDialog() {
	ui.Dialog(a.renameOpen, func(panel ui.Element) {
		idx := a.renameIdx
		if idx < 0 || idx >= len(a.sessions) {
			return
		}
		sess := a.sessions[idx]
		draft := ui.NewSignal(sess.displayName())
		panel.Style(s.Width(480), s.MaxWidth(480), s.Radius(24), s.Background(s.Hex("#FFFFFF")), s.Shadow(
			s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
			s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
		))
		panel.Children(func() {
			ui.Column().Style(s.PaddingTop(20), s.PaddingLeft(24), s.PaddingRight(24), s.PaddingBottom(20), s.Gap(6)).Children(func() {
				ui.Text("重命名会话").Style(s.FontSize(21), s.FontWeight(s.Semibold), s.LetterSpacing(-0.4))
				ui.Box().Style(s.Height(6))
				fieldLabel("名字")
				ui.TextInput(draft).Style(s.Width(s.Fill))
				ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(10), s.PaddingTop(16)).Children(func() {
					ui.Button("取消").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0)), s.TextColor(s.Hex(foregroundHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() { a.renameOpen.Set(false) })
					ui.Button("保存").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex(accentHex)), s.TextColor(s.Hex(accentFgHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex(accentHoverHex)))).Disabled(func() bool { return strings.TrimSpace(draft.Get()) == "" }).OnClick(func() {
						name := strings.TrimSpace(draft.Peek())
						if name == sess.spec.Name {
							sess.alias.Set("")
						} else {
							sess.alias.Set(name)
						}
						a.renameOpen.Set(false)
					})
				})
			})
		})
	})
}

// deleteDialog 是解雇确认（旧 AlertDialog 危险档的本机适配：清空会话需二次确认）。
func (a *chat) deleteDialog() {
	ui.Dialog(a.deleteOpen, func(panel ui.Element) {
		idx := a.deleteIdx
		if idx < 0 || idx >= len(a.sessions) {
			return
		}
		sess := a.sessions[idx]
		panel.Style(s.Width(400), s.MaxWidth(400), s.Radius(24), s.Background(s.Hex("#FFFFFF")), s.Shadow(
			s.BoxShadow{X: 0, Y: 2, Blur: 8, Color: s.RGBA(0, 0, 0, 0.06)},
			s.BoxShadow{X: 0, Y: 14, Blur: 28, Color: s.RGBA(0, 0, 0, 0.08)},
		))
		panel.Children(func() {
			ui.Column().Style(s.Padding(24), s.Gap(8)).Children(func() {
				ui.Text(func() string { return "解雇「" + sess.displayName() + "」？" }).Style(s.FontSize(16), s.FontWeight(s.Semibold), s.TextColor(s.Hex(foregroundHex)))
				ui.Text("将关闭与该 Agent 的会话并清空本机对话流；Agent 本地的数据与配置不受影响，下次点开会重新连接。").Style(s.FontSize(13.5), s.LineHeight(20.0/13.5), s.TextColor(s.RGBA(0, 0, 0, 0.5)))
				ui.Row().Style(s.Justify(s.End), s.Align(s.Center), s.Gap(10), s.PaddingTop(14)).Children(func() {
					ui.Button("取消").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.RGBA(0, 0, 0, 0)), s.TextColor(s.Hex(foregroundHex)), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex("#EBEBEC")))).OnClick(func() { a.deleteOpen.Set(false) })
					ui.Button("解雇").Style(s.Height(40), s.PaddingLeft(16), s.PaddingRight(16), s.Radius(999), s.Background(s.Hex(dangerHex)), s.TextColor(s.Hex("#FFFFFF")), s.FontSize(15.5), s.FontWeight(s.Medium), s.BorderWidth(0), s.Hover(s.Background(s.Hex("#FF5551")))).OnClick(func() {
						a.deleteOpen.Set(false)
						a.applyDelete(idx)
					})
				})
			})
		})
	})
}

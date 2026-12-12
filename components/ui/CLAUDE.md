module: components/ui/
level: L2
parent: CLAUDE.md
members:
  accordion.tsx: components/ui 的折叠组。每项底边线，触发行 16px 纵距，面板走原生 Reveal 弹簧，展开箭头旋转 180°。
  alert-dialog.tsx: components/ui 的确认框。与 Dialog 同门面但无右上关闭钮，取消钮关窗、确认钮由调用方接管。
  alert.tsx: components/ui 的行内提示条。图标单独着色，标题在上、描述在下、动作靠右。
  autocomplete.tsx: components/ui 的自动补全。自由输入加建议列表，是 Combobox 的单选自由形态。
  avatar.tsx: components/ui 的人像。图片缺失时回落首字母（name 取首字或 fallback 文本）。
  badge.tsx: components/ui 的状态小标。纯展示容器，可带 onPress 作可点标记。
  breadcrumb.tsx: components/ui 的路径导航。muted-foreground 小字，当前页前景色，分隔符为右箭头图标。
  button.tsx: components/ui 的动作入口。触发型控件的默认形态，loading 时以 Spinner 覆盖内容保持宽度；ButtonFace 同形无按压，供 Menu/Popover 触发面。
  calendar.tsx: components/ui 的日历。按月份数定宽（252px/月），36px 格，选中日主色底白字，范围态中段 accent 底。
  card.tsx: components/ui 的内容容器。16px 圆角、描边、xs/5 投影与顶部内高光（暗色转顶部白光）；各区内边距按同卡存在性联动收紧，CardFrame 为 muted 衬底承载叠放卡片。
  checkbox-group.tsx: components/ui 的勾选组入口文件，与 Checkbox 本体同源。
  checkbox.tsx: components/ui 的勾选框。16px 方框，选中填主色白勾，不确定态为横杠；Group 纵向间距 12px。
  collapsible.tsx: components/ui 的折叠容器。受控优先，未控内建信号；单项 Accordion 引擎驱动，面板走原生 Reveal 弹簧。
  combobox.tsx: components/ui 的可搜索下拉。输入框形态触发（内高光投影），行内边距右 16px，弹出列表选中行带勾，支持多选。
  command.tsx: components/ui 的命令面板。顶部搜索行（共用无框字段类），中部分组列表（行纵距 6px），底部快捷键提示；Palette 为受控弹层并独占 ⌘K，Dialog 在其外包搜索触发器。
  composer.tsx: components/ui 的富文本输入框。14px 圆角边框面，@/# 触发词建议浮层贴框上方，stacked/adaptive 双布局，含提交钮与 Token 展示件。
  context-menu.tsx: components/ui 的右键菜单。与 Menu 共用行形态，触发面由调用方给区域。
  date-picker.tsx: components/ui 的日期选择。输入框形态触发（日历图标在左，文字中等字重），弹出日历在触发框下方打开，白面（xl 圆角、lg/5 投影）。
  dialog.tsx: components/ui 的模态框。根组件管开关并汇总各区存在性，Popup 承载白面圆角容器（lg/5 投影）与关闭钮，各区内边距联动，页脚带 muted 底条。
  drawer.tsx: components/ui 的抽屉。按 position 四向贴边（默认底），抓手条绝对悬浮对应边，各区内边距联动。
  empty.tsx: components/ui 的空状态。容器纵距 80px；Media icon 变体带两页展开（旋转 10°、缩放 84%）的衬底方块。
  field.tsx: components/ui 的表单骨架。Field 纵排标签-控件-说明-错误，禁用时仅标签降透明；Fieldset 分组带 Legend；Form 为提交容器。
  fieldset.tsx: components/ui 的字段分组。Legend 为分组标题，子项归 Field 排列。
  form.tsx: components/ui 的表单容器。承载一组 Field，提交动作由调用方接管。
  frame.tsx: components/ui 的框中框容器。外层 muted 衬底 4px 内衬，Panel 白面承载内容。
  group.tsx: components/ui 的同排控件组。子项直接相邻（内部钮须自带去角边 class），Text 段落作组内固定文本。
  icon.tsx: components/ui 的图标层。主体经 nsgo-icons-kubai Go 包原生渲染（accent 语义：入参优先、语义色作 accent、中性色按 kubai 名哈希轮换官方六色 ICON_ACCENTS，hover 动效由包承载），21 枚功能描边件保留 currentColor 单色 Image 路径，旧 lucide 名经别名映射；接口 Icon/iconUri/hasIcon/ICON_NAMES/ICON_ACCENTS。
  input-group.tsx: components/ui 的输入组合框。边框在外框，前/后附加件贴边，内嵌输入无边框。
  icons-data.ts: components/ui 的图标名数据源。KUBAI_NAMES 2945 枚 kebab 名表，由 scripts/gen-kubai-symbols.mjs 自 nsgo-icons-kubai v0.1.0 生成，勿手改。
  input.tsx: components/ui 的单行输入。外框承担边框/底色/聚焦环，内层只管文字与间距；UNSTYLED_FIELD_CLASS 为无框字段面共用类（Command/Select 搜索行）。
  kbd.tsx: components/ui 的键盘键帽。快捷键提示的最小单元。
  label.tsx: components/ui 的表单标签。14px 中等字重，与输入框配对使用。
  menu.tsx: components/ui 的下拉菜单。白面小圆角（lg/5 投影加顶部内高光），行高 28px，危险变体红字，勾选/单选行左侧 16px 打勾；触发面须为 ButtonFace 被动面。
  meter.tsx: components/ui 的计量条。8px 输入色轨道、主色填充（按值比例），500ms 宽度过渡（MOTION.fill）。
  motion.ts: components/ui 的动效令牌源。quick 150ms（关闭/微反馈）、fast 250ms（打开/对称运动）、panel 200ms（侧栏尺寸）、panelOpen 400/panelClose 350（侧滑抽屉）、fill 500ms、indicatorMs 280ms 锚点；缓动 smoothOut/bounce/easeOut。
  number-field.tsx: components/ui 的数字输入。减/值/加同行成框，值居中，步进行为在组件内钳制。
  otp-field.tsx: components/ui 的验证码输入。单格 32px 圆角方框，整组横排；填数 200ms 弹入高亮，无效时整组抖动。
  overlay.ts: components/ui 的浮层定位令牌源。GAP/EDGE 各 8px；下拉齐左、日历居中、浮层卡默认下方齐左、提示上方居中四组定位默认。
  pagination.tsx: components/ui 的页码导航。页码钮走 Button 形态（当前页 outline，其余 ghost），上一/下一页为 default 尺寸钮，含省略号收拢。
  popover.tsx: components/ui 的浮层卡。白面描边圆角，内边距 16px，触发面由调用方传入且须为 ButtonFace 被动面；受控 open 显式传入时下发，未传保持原生非受控。
  preview-card.tsx: components/ui 的悬停卡片。hover 延迟打开，白面描边，内容由调用方排版。
  progress.tsx: components/ui 的进度条。6px 圆角轨道、主色填充（按值比例），500ms 宽度过渡。
  radio-group.tsx: components/ui 的单选。Group 纵向 12px 间距并向 Radio 分发当前值；Radio 16px 圆框选中点。
  scroll-area.tsx: components/ui 的滚动区。原生滚动面加细滚动条，内容最小宽为 0 防溢出。
  segmented-control.tsx: components/ui 的分段选择。muted 轨道上基座 Tabs/Tab 原生指示层滑块（280ms 弹性滑移），尺寸档独立三档。
  select.tsx: components/ui 的下拉单选。触发器为输入框形态（内高光投影），弹出层白面描边 lg/5 投影，选中行带 16px 勾，右侧双向箭头图标收 4px。
  separator.tsx: components/ui 的分隔线。横向占满宽，纵向拉满高。
  sheet.tsx: components/ui 的侧滑面板。Popup 按 side 贴边成面（lg/5 投影），inset 变体四周留白圆角，各区内边距联动。
  sidebar.tsx: components/ui 的侧栏系统。宽 256px，折叠 icon 态 48px 只留图标且行与头尾水平居中，宽度 200ms smooth-out 过渡；MenuButton 为导航行主体，GroupLabel 折叠上收淡出，useSidebar 供调用方按折叠态排版，SidebarUserMenu 为底部头像菜单。
  skeleton.tsx: components/ui 的加载占位。muted 底以平台内置 pulse 键帧 2s 往返呼吸，phase 换算延迟错峰成波浪，尺寸由 class 给定。
  slider.tsx: components/ui 的滑杆。6px 输入色轨道带灰描边（内嵌 4px info 指示条），20x16 白拇指带描边，悬浮/按压有边框与阴影反馈并走 150ms 过渡。
  spinner.tsx: components/ui 加载态。Button 的 loading 指示器与各处等待态取用。
  switch.tsx: components/ui 的开关。36x18 轨道，20x16 椭圆拇指（sm/5 投影）200ms 位移，选中 info 蓝，未选输入色。
  table.tsx: components/ui 的表格。横向可滚，外框描边圆角，行底边线，表头高 40px 灰底。
  tabs.tsx: components/ui 的标签页。default 为胶囊轨道与胶囊指示层（280ms 弹性滑移、sm/5 投影），text 无指示层且无悬停；文字色 200ms 过渡，选中态由组值驱动。
  textarea.tsx: components/ui 的多行输入。最小高度 70px，尺寸档位控制内边距。
  toast.tsx: components/ui 的通知门面。Provider 挂载全局栈；相同内容复用同一 ID，重复触发原地刷新不排队。
  toggle-group.tsx: components/ui 的切换组入口文件，与 Toggle 本体同源；组内项拼接合边并可统一尺寸/朝向。
  toggle.tsx: components/ui 的双态钮。描边可选，按下填 input 色；Group 管理多/单选集合。
  toolbar.tsx: components/ui 的工具条。白面描边圆角容器，组内控件横排，组间竖线分隔。
  tooltip.tsx: components/ui 的提示浮层。小字白面描边，悬停触发，内边距 8px 横向。
  utils.ts: components/ui 的基础层。所有组件文件以此拼接变体类名。
protocol: 变更时更新此头部，然后检查 CLAUDE.md

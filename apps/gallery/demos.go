package main

// [INPUT]: 示例函数分散在 demos_*.go（按旧 demos.tsx 注册表逐页移植，id 与 nav.ts 对齐）
// [OUTPUT]: 提供 demos 注册表与示例页通用容器（20 间距纵列、横排换行）
// [POS]: 画廊舞台的内容源；未收录的 id 走「暂无示例」占位（旧 DEMOS 同款回落）
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

import (
	"gallery/kit"
	s "github.com/egoist/mygo/style"
	"github.com/egoist/mygo/ui"
)

// demoCol 是示例页根列（组距 20、左对齐）。
func demoCol(children func()) {
	ui.Column().Style(s.Gap(20), s.Align(s.Start), s.Width(s.Fill)).Children(children)
}

// demoRow 是横排组（组距 8、允许换行时由调用方包多行）。
func demoRow(children func()) {
	ui.Row().Style(s.Align(s.Center), s.Gap(8)).Children(children)
}

// demoWrap 是换行横排（组距 8）。
func demoWrap(children func()) {
	ui.Row().Style(s.Align(s.Center), s.Gap(8), s.Wrap(true)).Children(children)
}

// demos 是示例注册表（id → 工厂；挂载时自建信号，换页即重建，旧 DEMOS 同款）。
var demos = map[string]func(){
	// 按钮
	"kit-button":              demoButton,
	"m-button":                demoButton,
	"kit-button-group":        demoButtonGroup,
	"kit-close-button":        demoCloseButton,
	"m-close-button":          demoCloseButton,
	"kit-toggle-button":       demoToggleButton,
	"kit-toggle-button-group": demoToggleButtonGroup,
	"m-link-button":           demoLinkButton,
	// 表单
	"kit-input":          demoInput,
	"m-input":            demoInput,
	"kit-text-field":     demoTextField,
	"m-text-field":       demoTextField,
	"kit-text-area":      demoTextArea,
	"m-text-area":        demoTextArea,
	"kit-search-field":   demoSearchField,
	"m-search-field":     demoSearchField,
	"kit-number-field":   demoNumberField,
	"kit-input-group":    demoInputGroup,
	"m-input-group":      demoInputGroup,
	"kit-input-otp":      demoInputOTP,
	"m-input-otp":        demoInputOTP,
	"kit-label":          demoLabel,
	"m-label":            demoLabel,
	"kit-description":    demoDescription,
	"m-description":      demoDescription,
	"kit-field-error":    demoFieldError,
	"m-field-error":      demoFieldError,
	"kit-error-message":  demoErrorMessage,
	"kit-fieldset":       demoFieldset,
	"kit-form":           demoForm,
	"kit-checkbox":       demoCheckbox,
	"m-checkbox":         demoCheckbox,
	"kit-checkbox-group": demoCheckboxGroup,
	"kit-radio-group":    demoRadioGroup,
	"m-radio-group":      demoRadioGroup,
	"kit-select":         demoSelect,
	"m-select":           demoSelect,
	"kit-combo-box":      demoComboBox,
	"kit-autocomplete":   demoAutocomplete,
	"kit-slider":         demoSlider,
	"m-slider":           demoSlider,
	"kit-switch":         demoSwitch,
	"m-switch":           demoSwitch,
	// 数据展示
	"kit-badge":        demoBadge,
	"kit-chip":         demoChip,
	"m-chip":           demoChip,
	"kit-table":        demoTable,
	"kit-card":         demoCard,
	"m-card":           demoCard,
	"kit-separator":    demoSeparator,
	"m-separator":      demoSeparator,
	"kit-surface":      demoSurface,
	"m-surface":        demoSurface,
	"kit-toolbar":      demoToolbar,
	"kit-avatar":       demoAvatar,
	"m-avatar":         demoAvatar,
	"kit-avatar-group": demoAvatarGroup,
	"kit-typography":   demoTypography,
	"m-text":           demoTypography,
	"kit-kbd":          demoKbd,
	// 反馈
	"kit-alert":           demoAlert,
	"m-alert":             demoAlert,
	"kit-progress-bar":    demoProgressBar,
	"kit-progress-circle": demoProgressCircle,
	"kit-skeleton":        demoSkeleton,
	"m-skeleton":          demoSkeleton,
	"m-skeleton-group":    demoSkeletonGroup,
	"kit-spinner":         demoSpinner,
	"m-spinner":           demoSpinner,
	// 导航
	"kit-tabs":             demoTabs,
	"m-tabs":               demoTabs,
	"kit-breadcrumbs":      demoBreadcrumbs,
	"kit-pagination":       demoPagination,
	"kit-link":             demoLink,
	"kit-disclosure":       demoDisclosure,
	"kit-disclosure-group": demoDisclosureGroup,
	"kit-accordion":        demoAccordion,
	"m-accordion":          demoAccordion,
	"kit-menu":             demoMenu,
	"m-menu":               demoMenu,
	"kit-dropdown":         demoDropdown,
	// 浮层
	"kit-modal":        demoModal,
	"m-dialog":         demoDialog,
	"kit-alert-dialog": demoAlertDialog,
	"kit-drawer":       demoDrawer,
	"kit-popover":      demoPopover,
	"m-popover":        demoPopover,
	"kit-tooltip":      demoTooltip,
	"kit-toast":        demoToast,
	"m-toast":          demoToast,
	"m-bottom-sheet":   demoBottomSheet,
	// 日期时间
	"kit-calendar":          demoCalendar,
	"kit-range-calendar":    demoRangeCalendar,
	"kit-date-field":        demoDateField,
	"kit-date-picker":       demoDatePicker,
	"kit-date-range-picker": demoDateRangePicker,
	"kit-time-field":        demoTimeField,
	// 交互
	"kit-chart":           demoChart,
	"kit-map":             demoMap,
	"kit-carousel":        demoCarousel,
	"kit-celebration":     demoCelebration,
	"sticker":             demoSticker,
	"message-bubble":      demoMessageBubble,
	"dust-delete":         demoDustDelete,
	"stamp-stack":         demoStampStack,
	"kit-category-picker": demoCategoryPicker,
	"choice-card":         demoChoiceCard,
	// Agent 卡片
	"widget-weather":     demoWidgetWeather,
	"widget-flight":      demoWidgetFlight,
	"widget-schedule":    demoWidgetSchedule,
	"widget-clock":       demoWidgetClock,
	"widget-stopwatch":   demoWidgetStopwatch,
	"widget-stocks":      demoWidgetStocks,
	"widget-finance":     demoWidgetFinance,
	"widget-delivery":    demoWidgetDelivery,
	"widget-ticket":      demoWidgetTicket,
	"widget-repair":      demoWidgetRepair,
	"widget-devices":     demoWidgetDevices,
	"widget-files":       demoWidgetFiles,
	"widget-podcast":     demoWidgetPodcast,
	"widget-book":        demoWidgetBook,
	"widget-sleep":       demoWidgetSleep,
	"widget-screen-time": demoWidgetScreenTime,
	"widget-activity":    demoWidgetActivity,
	"widget-home":        demoWidgetHome,
	"widget-habit":       demoWidgetHabit,
	"widget-mindfulness": demoWidgetMindfulness,
	"widget-noise":       demoWidgetNoise,
	"widget-decision":    demoWidgetDecision,
	// 图标
	"icons":      demoIcons,
	"soft-icons": demoSoftIcons,
	// 卡片分区
	"grid-card":             demoGridCard,
	"a2ui-weather":          demoA2UIWeather,
	"a2ui-booking":          demoA2UIBooking,
	"a2ui-v08":              demoA2UIV08,
	"create-assistant-card": demoCreateAssistant,
	"login-card":            demoLoginCard,
	"connect-apps-card":     demoConnectApps,
	"plan-stamp-card":       demoPlanStamp,
	"invite-card":           demoInviteCard,
	// 控件
	"action-node":     demoActionNode,
	"magnetic-select": demoMagneticSelect,
	"gooey-tabs":      demoGooeyTabs,
	"context-meter":   demoContextMeter,
	"step-player":     demoStepPlayer,
	"kit-thinking":    demoThinkingTrace,
	"kit-taskrows":    demoTaskRows,
	"animated-number": demoAnimatedNumber,
	"agent-face-eyes": demoAgentFaceEyes,
	"dynamic-island":  demoDynamicIsland,
	"agent-head-3d":   demoAgentHead3D,
	"voice-recorder":  demoVoiceRecorder,
	"agent-screen":    demoAgentScreen,
	"chat-composer":   demoChatComposer,
	// 零散收尾
	"gradient-background":  demoGradientBackground,
	"snapshot-toolbar":     demoSnapshotToolbar,
	"qr-arrival":           demoQrArrival,
	"mermaid-diagram":      demoMermaidDiagram,
	"markdown":             demoMarkdown,
	"kit-scroll-shadow":    demoScrollShadow,
	"m-scroll-shadow":      demoScrollShadow,
	"m-pressable-feedback": demoPressableFeedback,
	// 颜色
	"kit-color-area":   demoColorArea,
	"kit-color-slider": demoColorSlider,
	"kit-color-swatch": demoColorSwatch,
	"kit-color-picker": demoColorPicker,
}

// 编译期引用检查：未用到的 kit 符号在此集中（示例页只用子集时防误删）。
var _ = kit.DemoBlock

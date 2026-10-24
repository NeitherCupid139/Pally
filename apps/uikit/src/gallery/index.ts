// 组件索引：HeroUI v3 文档侧边栏的全部组件，按文档站的分组顺序排列。
//
// 每条 `render` 指向一个示例页（`gallery/*.tsx`）。分批推进：先做一批、
// `nsh check` 通过后继续下一批（进度见 README 的表）。

import type { JSX } from "nsh"
import {
  ButtonGroupPage,
  ButtonPage,
  ToggleButtonGroupPage,
  ToggleButtonPage,
  ToolbarPage,
} from "./button"
import {
  AlertPage,
  AvatarGroupPage,
  AvatarPage,
  BadgePage,
  CardPage,
  ChipPage,
  CloseButtonPage,
  KbdPage,
  ScrollShadowPage,
  SeparatorPage,
  SkeletonPage,
  SpinnerPage,
  SurfacePage,
} from "./display"
import {
  AccordionPage,
  BreadcrumbsPage,
  DisclosureGroupPage,
  DisclosurePage,
  PaginationPage,
  TabsPage,
} from "./navigation"
import {
  AlertDialogPage,
  DrawerPage,
  DropdownPage,
  ModalPage,
  PopoverPage,
  SheetPage,
  ToastPage,
  TooltipPage,
} from "./overlays"
import { MeterPage, ProgressBarPage, ProgressCirclePage, TablePage } from "./data"
import {
  CalendarPage,
  DateFieldPage,
  DatePickerPage,
  DateRangePickerPage,
  RangeCalendarPage,
  TimeFieldPage,
} from "./dates"
import {
  ColorAreaPage,
  ColorFieldPage,
  ColorPickerPage,
  ColorSliderPage,
  ColorSwatchPage,
  ColorSwatchPickerPage,
} from "./colors"
import {
  AutocompletePage,
  ComboBoxPage,
  ListBoxPage,
  SliderPage,
  TagGroupPage,
} from "./collections"
import {
  CheckboxGroupPage,
  CheckboxPage,
  DescriptionPage,
  FieldErrorPage,
  FieldPartsPage,
  FieldsetPage,
  FormPage,
  InputGroupPage,
  InputOTPPage,
  InputPage,
  NumberFieldPage,
  RadioGroupPage,
  SearchFieldPage,
  SelectPage,
  SwitchPage,
  TextAreaPage,
  TextFieldPage,
} from "./forms"

export type Entry = {
  /** 侧边栏里显示的名字（与 HeroUI 文档同名，便于对照）。 */
  name: string
  render: () => JSX.Element
}

export type Group = {
  title: string
  entries: Entry[]
}

export const GROUPS: Group[] = [
  {
    title: "按钮",
    entries: [
      { name: "Button", render: ButtonPage },
      { name: "ButtonGroup", render: ButtonGroupPage },
      { name: "ToggleButton", render: ToggleButtonPage },
      { name: "ToggleButtonGroup", render: ToggleButtonGroupPage },
      { name: "Toolbar", render: ToolbarPage },
    ],
  },
  {
    title: "展示",
    entries: [
      { name: "Surface", render: SurfacePage },
      { name: "Card", render: CardPage },
      { name: "Alert", render: AlertPage },
      { name: "Chip", render: ChipPage },
      { name: "Badge", render: BadgePage },
      { name: "Avatar", render: AvatarPage },
      { name: "AvatarGroup", render: AvatarGroupPage },
      { name: "Separator", render: SeparatorPage },
      { name: "Kbd", render: KbdPage },
      { name: "CloseButton", render: CloseButtonPage },
      { name: "Skeleton", render: SkeletonPage },
      { name: "Spinner", render: SpinnerPage },
      { name: "ScrollShadow", render: ScrollShadowPage },
    ],
  },
  {
    title: "表单",
    entries: [
      { name: "Input", render: InputPage },
      { name: "TextField", render: TextFieldPage },
      { name: "TextArea", render: TextAreaPage },
      { name: "InputGroup", render: InputGroupPage },
      { name: "InputOTP", render: InputOTPPage },
      { name: "SearchField", render: SearchFieldPage },
      { name: "NumberField", render: NumberFieldPage },
      { name: "Checkbox", render: CheckboxPage },
      { name: "CheckboxGroup", render: CheckboxGroupPage },
      { name: "RadioGroup", render: RadioGroupPage },
      { name: "Switch", render: SwitchPage },
      { name: "Select", render: SelectPage },
      { name: "Label", render: FieldPartsPage },
      { name: "Description", render: DescriptionPage },
      { name: "FieldError", render: FieldErrorPage },
      { name: "Fieldset", render: FieldsetPage },
      { name: "Form", render: FormPage },
    ],
  },
  {
    title: "导航",
    entries: [
      { name: "Tabs", render: TabsPage },
      { name: "Accordion", render: AccordionPage },
      { name: "Disclosure", render: DisclosurePage },
      { name: "DisclosureGroup", render: DisclosureGroupPage },
      { name: "Breadcrumbs", render: BreadcrumbsPage },
      { name: "Pagination", render: PaginationPage },
    ],
  },
  {
    title: "浮层",
    entries: [
      { name: "Modal", render: ModalPage },
      { name: "AlertDialog", render: AlertDialogPage },
      { name: "Drawer", render: DrawerPage },
      { name: "Sheet", render: SheetPage },
      { name: "Dropdown", render: DropdownPage },
      { name: "Popover", render: PopoverPage },
      { name: "Tooltip", render: TooltipPage },
      { name: "Toast", render: ToastPage },
    ],
  },
  {
    title: "日期",
    entries: [
      { name: "Calendar", render: CalendarPage },
      { name: "RangeCalendar", render: RangeCalendarPage },
      { name: "DateField", render: DateFieldPage },
      { name: "DatePicker", render: DatePickerPage },
      { name: "DateRangePicker", render: DateRangePickerPage },
      { name: "TimeField", render: TimeFieldPage },
    ],
  },
  {
    title: "颜色",
    entries: [
      { name: "ColorPicker", render: ColorPickerPage },
      { name: "ColorArea", render: ColorAreaPage },
      { name: "ColorSlider", render: ColorSliderPage },
      { name: "ColorField", render: ColorFieldPage },
      { name: "ColorSwatch", render: ColorSwatchPage },
      { name: "ColorSwatchPicker", render: ColorSwatchPickerPage },
    ],
  },
  {
    title: "集合",
    entries: [
      { name: "ListBox", render: ListBoxPage },
      { name: "TagGroup", render: TagGroupPage },
      { name: "Slider", render: SliderPage },
      { name: "Autocomplete", render: AutocompletePage },
      { name: "ComboBox", render: ComboBoxPage },
    ],
  },
  {
    title: "数据",
    entries: [
      { name: "Table", render: TablePage },
      { name: "ProgressBar", render: ProgressBarPage },
      { name: "ProgressCircle", render: ProgressCirclePage },
      { name: "Meter", render: MeterPage },
    ],
  },
]

/** 组件总数（README 里报进度用）。 */
export const TOTAL = () => GROUPS.reduce((n, g) => n + g.entries.length, 0)

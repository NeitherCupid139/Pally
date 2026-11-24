// uisdk —— UI SDK（https://ui-sdk.dev）的行为层在 Native Shell 上的移植。
//
// 用法：组件只组合行为（选择 / 漫游焦点 / 前缀查找 / 浮层 / 排序 / 调整尺寸），
// 视觉样式仍写在组件里，行为层不产出任何样式。

export {
  createStore,
  definePrimitive,
  type PrimitiveAttrs,
  type PrimitiveContext,
  type SlotConfig,
  type SlotFactory,
  type Store,
} from "./core"

export {
  createSelection,
  type CreateSelectionOptions,
  type Selection,
  type SelectionChange,
  type SelectionItem,
  type SelectionMode,
} from "./behaviors/selection"

export {
  createRovingFocus,
  type CreateRovingFocusOptions,
  type RovingFocus,
  type RovingItem,
} from "./behaviors/roving-focus"

export {
  createToggle,
  type CreateToggleOptions,
  type Toggle,
} from "./behaviors/toggle"

export {
  createTypeahead,
  type CreateTypeaheadOptions,
  type Typeahead,
  type TypeaheadItem,
} from "./behaviors/typeahead"

export {
  createPopup,
  type CreatePopupOptions,
  type Popup,
} from "./behaviors/popup"

export {
  createReorder,
  type CreateReorderOptions,
  type Reorder,
  type ReorderMove,
} from "./behaviors/reorder"

export {
  createResize,
  type CreateResizeOptions,
  type Resize,
} from "./behaviors/resize"

// uisdk 行为层的无头测试：选择、漫游焦点、前缀查找、浮层、排序、尺寸调整
// 与 primitive 组合。全部是纯状态逻辑，不开 app。

import { expect, test } from "nsh/test"
import { signal } from "nsh"
import {
  createPopup,
  createReorder,
  createResize,
  createRovingFocus,
  createSelection,
  createToggle,
  createTypeahead,
  definePrimitive,
} from "../../uisdk/src"

const items = () => [
  { id: "a" },
  { id: "b" },
  { id: "c", disabled: true },
  { id: "d" },
]

test("selection：多选切换、Shift 连选跳过禁用项、单选替换", () => {
  const changes: string[][] = []
  const selection = createSelection({
    items,
    mode: "multiple",
    onSelectionChange: (selected) => changes.push(selected),
  })
  selection.select("a")
  selection.select("d", { shift: true })
  expect(JSON.stringify(selection.selected())).toBe(JSON.stringify(["a", "b", "d"]))
  selection.select("b")
  expect(JSON.stringify(selection.selected())).toBe(JSON.stringify(["a", "d"]))
  selection.select("c")
  expect(JSON.stringify(selection.selected())).toBe(JSON.stringify(["a", "d"]))
  expect(changes.length).toBe(3)

  const single = createSelection({ items, mode: "single", defaultSelected: ["a"] })
  single.select("b")
  expect(JSON.stringify(single.selected())).toBe(JSON.stringify(["b"]))
  single.select("b", { toggle: true })
  expect(JSON.stringify(single.selected())).toBe(JSON.stringify([]))
  single.setSelected(["d"])
  expect(single.isSelected("d")).toBe(true)
  expect(single.isSelected("a")).toBe(false)
})

test("roving focus：方向键跳过禁用项、循环、Home / End", () => {
  const roving = createRovingFocus({ items, defaultActiveId: "a" })
  roving.move(1)
  expect(roving.activeId()).toBe("b")
  roving.move(1)
  expect(roving.activeId()).toBe("d")
  roving.move(1)
  expect(roving.activeId()).toBe("a")
  roving.handleKey("End")
  expect(roving.activeId()).toBe("d")
  roving.handleKey("Home")
  expect(roving.activeId()).toBe("a")
  roving.handleKey("ArrowDown")
  expect(roving.activeId()).toBe("b")
  roving.setActive("c")
  expect(roving.activeId()).toBe("b")
  expect(roving.handleKey("Escape")).toBe(false)
})

test("typeahead：前缀匹配、缓冲拼接、超时重置", () => {
  const matched: string[] = []
  const typeahead = createTypeahead({
    items: () => [{ id: "apple" }, { id: "banana" }, { id: "blueberry" }],
    getLabel: (item) => item.id,
    onMatch: (id) => matched.push(id),
    timeoutMs: 300,
  })
  expect(typeahead.type("b", 0)).toBe("banana")
  expect(typeahead.type("l", 100)).toBe("blueberry")
  expect(typeahead.buffer()).toBe("bl")
  expect(typeahead.type("a", 900)).toBe("apple")
  expect(JSON.stringify(matched)).toBe(JSON.stringify(["banana", "blueberry", "apple"]))
})

test("popup：受控与非受控、触发器展开态、Escape 关闭", () => {
  const seen: boolean[] = []
  const popup = createPopup({ onOpenChange: (open) => seen.push(open) })
  expect(popup.open()).toBe(false)
  popup.triggerProps("菜单").onPress?.()
  expect(popup.open()).toBe(true)
  expect(popup.triggerProps("菜单").accessibilityState?.expanded).toBe(true)
  popup.contentProps().onKeyDown?.({ key: "Escape" })
  expect(popup.open()).toBe(false)
  expect(JSON.stringify(seen)).toBe(JSON.stringify([true, false]))

  const controlled = createPopup({ open: () => true })
  controlled.setOpen(false)
  expect(controlled.open()).toBe(true)
})

test("reorder：拖拽落位、Alt+方向键移动、取消恢复", () => {
  const moves: string[][] = []
  const reorder = createReorder({
    items: () => ["a", "b", "c"],
    onReorder: (next) => moves.push(next),
  })
  reorder.begin("a")
  expect(reorder.drop(2)).toBe(true)
  expect(JSON.stringify(reorder.order())).toBe(JSON.stringify(["b", "c", "a"]))
  expect(reorder.handleKey("c", "ArrowUp", { alt: true })).toBe(true)
  expect(JSON.stringify(reorder.order())).toBe(JSON.stringify(["c", "b", "a"]))
  expect(reorder.handleKey("a", "ArrowUp")).toBe(false)
  reorder.begin("b")
  reorder.cancel()
  expect(JSON.stringify(reorder.order())).toBe(JSON.stringify(["a", "b", "c"]))
  expect(moves.length).toBe(2)
})

test("resize：拖动夹取区间、提交回调、键盘步进", () => {
  const seen: number[] = []
  const resize = createResize({
    value: () => 50,
    min: 0,
    max: 100,
    step: 10,
    onChange: (value) => seen.push(value),
  })
  resize.begin()
  resize.drag(30)
  expect(resize.value()).toBe(80)
  resize.drag(500)
  expect(resize.value()).toBe(100)
  resize.commit()
  expect(JSON.stringify(seen)).toBe(JSON.stringify([100]))
  resize.handleKey("ArrowLeft")
  expect(resize.value()).toBe(90)
  resize.handleKey("End")
  expect(resize.value()).toBe(100)
})

test("selection：mode 可以是访问器（同一组件里单选与多选切换）", () => {
  const multi = signal(false)
  const selection = createSelection({
    items: () => [{ id: "a" }, { id: "b" }],
    mode: () => (multi() ? "multiple" : "single"),
  })
  selection.select("a")
  selection.select("b")
  expect(JSON.stringify(selection.selected())).toBe(JSON.stringify(["b"]))
  multi.set(true)
  selection.select("a")
  expect(JSON.stringify(selection.selected())).toBe(JSON.stringify(["b", "a"]))
})

test("toggle：受控 / 自持、禁用不翻转", () => {
  const seen: boolean[] = []
  const external = signal(false)
  const controlled = createToggle({
    checked: () => external(),
    onChange: (next) => seen.push(next),
  })
  controlled.toggle()
  expect(controlled.checked()).toBe(false)
  external.set(true)
  expect(controlled.checked()).toBe(true)
  expect(JSON.stringify(seen)).toBe(JSON.stringify([true]))

  const free = createToggle({ defaultChecked: true })
  free.toggle()
  expect(free.checked()).toBe(false)
  const locked = createToggle({ defaultChecked: false, disabled: () => true })
  locked.toggle()
  expect(locked.checked()).toBe(false)
})

test("definePrimitive：state / api / slots 组合出可访问属性", () => {
  const muteButton = definePrimitive({
    name: "mute-button",
    state: () => ({ muted: false }),
    api: (context) => ({
      toggle: () => context.patch({ muted: !context.get().muted }),
    }),
    slots: (slot) => ({
      root: slot({
        attrs: (state) => ({
          role: "button" as const,
          accessibilityState: { pressed: state.muted },
        }),
        press: ({ api }) => api.toggle(),
      }),
    }),
  })
  const button = muteButton()
  expect(button.state().muted).toBe(false)
  button.slots.root().onPress?.()
  expect(button.state().muted).toBe(true)
  expect(button.slots.root().accessibilityState?.pressed).toBe(true)
  expect(button.slots.root().role).toBe("button")
})

# uisdk —— UI SDK 行为层的 Native Shell 移植

[UI SDK](https://ui-sdk.dev)（Vercel Labs）是「行为库」：把 Popup、Selection、
Typeahead、Roving focus、Reorder、Resize 这些交互拆成可组合的原语，组件库只是
行为的组合，样式由使用方写。本目录是它的 [NSH](https://nsh.dev/) 版本：
**行为在 `src/`，视觉留在调用方的组件里**。

## 与 UI SDK 的对应

| UI SDK（`@ui-sdk/core`） | 本包 | 说明 |
| --- | --- | --- |
| `definePrimitive` | `definePrimitive` | `state` / `api` / `slots` 三件套；slot 产出元素属性，不产出样式 |
| `store.get / set / subscribe` | `createStore` | 基于 NSH `signal` 的订阅容器 |
| `createSelection` | `createSelection` | 单选 / 多选、Shift 连选、禁用项跳过 |
| `createRovingFocus` | `createRovingFocus` | 方向键 / Home / End 移动，跳过禁用项 |
| `createTypeahead` | `createTypeahead` | 连续键入的前缀匹配（带超时重置） |
| `createPopup` | `createPopup` | 开 / 关状态、触发器展开态、Escape 关闭 |
| `createReorder` | `createReorder` | 拖拽会话（begin / drop / cancel）与 Alt+方向键移动 |
| `createToggle`（Switch） | `createToggle` | 布尔开关：受控 / 自持、禁用不翻转、checked 状态 |
| `createResize` | `createResize` | 拖动会话、区间夹取（上限可给访问器）、方向键 / PageUp / Home / End |

## 已接入的位置

| 行为 | 接入的组件 |
| --- | --- |
| `createSelection` | 侧栏背景档位、提问卡选项（单选 / 多选按题切换）、头像选择网格、应用分类云、`Select` 选项 |
| `createRovingFocus` | 命令面板、侧栏背景档位、头像选择网格、`Select` 选项、分类云 |
| `createTypeahead` | `Select` 选项、应用分类云（可打印字符前缀跳转） |
| `createPopup` | 贴纸选择器、消息「更多」菜单、输入框添加菜单、侧栏账户 / 连接手机 / 加号菜单、分类选择器、应用页分类浮层、`Select` 面板、会话历史浮层、灵动岛展开 |
| `createToggle` | `Checkbox`、`Switch` |
| `createResize` | 侧栏宽度、右侧面板宽度 |
| `createReorder` | 首页小部件排序 |
| `definePrimitive` | 首页卡片改宽手柄 |

## 用法

```tsx
import { View } from "nsh"
import { createRovingFocus, createSelection } from "../../uisdk/src"

const items = () => [{ id: "a" }, { id: "b" }, { id: "c", disabled: true }]
const roving = createRovingFocus({ items })
const selection = createSelection({ items, mode: "single" })

<View focusable onKeyDown={(e) => roving.handleKey(e.key, e.modifiers)}>
  <Each of={items()} key={(item) => item.id}>
    {(item) => (
      <View
        role="button"
        accessibilityState={{ selected: selection.isSelected(item().id) }}
        onPress={() => selection.select(item().id)}
        style={/* 组件自己的样式 */}
      >
        …
      </View>
    )}
  </Each>
</View>
```

`selection` / `roving` 在组件体里创建一次（NSH 是 Solid 式响应式，见
`shared/ui/COMPAT.md` C-28），状态与导航都走 signal，渲染表达式读它们即自动更新。

## 样式契约

行为层只返回 `role` / `accessibilityLabel` / `accessibilityState` /
`focusable` / `onPress` / `onKeyDown`。**不返回任何 `style`、颜色、尺寸或动画**；
组件原样保留自己的视觉，或在需要时自行调整。

## nshm 形态

TSX nshm 就是一组 TSX 源码（见 [nshm 文档](https://nsh.dev/docs)），被 app 的入口
导入即进入 bundle。本目录按这个形态组织，`nsh add` 支持后可直接以本目录作为包源：

```bash
nsh add --path shared/uisdk   # nsh 版本带 nshm（add）时
```

当前仓库的 nsh 0.6.0 还没有 `nsh add`，所以 `shared/ui` 用相对路径导入
（`../../../uisdk/src`）；安装方式不改变这套 API。

## 边界

- 行为只描述交互与无障碍属性，不做业务判断、不发请求、不读写存储。
- 弹层的位置 / 点外关闭仍交给宿主（`Overlay` / `KitPopover` 已有
  `onPressOutside` / `onCancel`），`createPopup` 不重复实现。
- 未移植（等实际组件需要再接）：剪贴板、富文本键盘映射、复杂列表虚拟化。

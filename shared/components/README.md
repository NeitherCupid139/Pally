# shared/components —— Layer 3 组件库

Pally 的**第三层**组件库：苹果风格外观 + **平台原生优先**。被 `apps/components`（画廊）与
`shared/ui`（Pally 主 app）共用。

## 三层模型

| 层 | 来源 | 负责什么 | 不负责什么 |
| --- | --- | --- | --- |
| 1 · primitives | `nsh` | 布局与绘制（`View` / `Text` / `Scroll` / `Input` / `Canvas`…） | 行为、无障碍、外观主题 |
| 2 · unstyled base | `nsh/base` | 交互行为与无障碍（`Button` / `Switch` / `Checkbox` / `Radio` / `Tabs` / `Sheet` / `Dialog` / `Tooltip`…），**没有外观** | 颜色、圆角、字号 |
| 3 · component library | 本目录 | 苹果风格外观、变体、原生分流 | 自己重写按压/键盘/无障碍逻辑（一律交给层 2） |

## 目录

```
src/
  tokens.ts             # 颜色/圆角/间距/字号（原生侧照同一组数值实现）
  native.tsx            # 原生适配层：能力探针 + 原生组件绑定 + hasNative()
  manifest.ts           # 组件清单（画廊据它渲染）
  Button.tsx            # …以下为层 3 组件
  IconButton.tsx
  Switch.tsx
  Checkbox.tsx
  Radio.tsx
  SegmentedControl.tsx
  TextField.tsx
  ListRow.tsx
  Badge.tsx
  Card.tsx
  Toast.tsx
  Sheet.tsx
  Dialog.tsx
  Tooltip.tsx
  index.ts              # 统一出口
```

## 用法

```tsx
import { Button, Switch, SegmentedControl } from "../../shared/components/src"

<Button variant="primary" onPress={save}>保存</Button>
```

> 目前是**源码直引**（相对路径）。`nsh check` / `nsh build` 支持跨目录引用，所以不需要先打包。
> 若以后要抽成独立包，再把 `index.ts` 的出口升级即可，组件代码不用动。

## 原生优先：契约

模块不知道宿主注册了什么，所以用**能力探针**：

1. 宿主注册原生组件时，同时注册探针 `PallyComponentsCapability`；
2. 探针 emit `ready`，负载是已注册组件名：`{ "names": ["PallyButton", "PallySwitch", …] }`；
3. 模块用 `hasNative("PallyButton")` 判断，**只有宿主真能画时才分流到原生**；
   否则走 TSX 兜底（`nsh run` 开发宿主、Web、老系统都不会出现空白视图）。

当前约定的原生组件：

| 模块侧 | 原生注册名 | props | events |
| --- | --- | --- | --- |
| `Button`（纯文本） | `PallyButton` | `title` / `variant` / `disabled` / `block` | `press` |
| `Switch` | `PallySwitch` | `on` / `label` | `change`（布尔） |
| `TextField` | `PallyTextField` | `value` / `placeholder` / `label` / `secure` | `change`（字符串）/ `submit` |
| `SegmentedControl` | `PallySegmentedControl` | `labels`（字符串数组）/ `selected` / `label` | `change`（索引） |

宿主实现要求（两端一致）：

- **iOS**：SwiftUI 视图 + `UIHostingController`，随 `NshAppView` 一起 embed；
- **macOS**：SwiftUI 视图 + `NSHostingView`（AppKit 壳里包一层）；
- 两端都按 `tokens.ts` 的数值配色/圆角，保证「原生画的」与「TSX 画的」是同一套皮肤；
- `IconButton` 目前只有 TSX（图标由调用方给 JSX，原生侧要等 SF Symbol 映射）。

## 新增一个层 3 组件

1. 行为能在 `nsh/base` 找到 → 直接包它；找不到再用层 1 的 primitives 拼；
2. 外观只读 `tokens.ts`，不要散落魔法数；
3. 需要原生时：在 `native.tsx` 加绑定、在 `manifest.ts` 登记 `nativeName`、在宿主实现同名组件；
4. 在 `apps/components/App.tsx` 加一段演示，并在 `App.test.tsx` 加一条断言。

## 边界

- **零业务逻辑**：不做任务状态判断、不碰 `pally` CLI 的契约（见 `docs/ARCHITECTURE.md` §1.2）。
- 层 3 不得绕过层 2 自己实现键盘/无障碍；那会让原生与 TSX 两条路行为漂移。

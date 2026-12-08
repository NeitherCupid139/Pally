# ADR-0049：开发画廊与主应用迁移到 NSGo

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0049 |
| 状态 | 部分被 ADR-0051 取代（UI 运行时选型；画廊的 NSGo 路径仍有效） |
| 负责 | UI 技术选型与迁移路径 |
| 不负责 | 生产 UI 与桥契约细节、业务判定、后端能力 |
| 上游 | ADR-0003（UI 运行时从 NSH 迁到 NSGo）、ADR-0050 |
| 下游 | `ARCHITECTURE.md`；`TECH_STACK.md`；`apps/gallery/README.md`；`shared/ui` |

## 背景

开发画廊先后试过 MyGo 原生 Go UI 与 NSGo 两条路。NSGo 直接运行 TSX，能复用 `shared/components` 与 `shared/ui` 的同一份源码、样式与交互，不必把组件逐条翻译成另一套 Go API；因此选择 NSGo。随着后端从 Rust 迁到 Go（ADR-0050），生产 UI 也从 NSH 迁到 NSGo：一份 TSX 源码、一套宿主能力授权、一套桥契约。

## 决策

1. `apps/gallery/` 合并 `apps/gallery-nsgo/`：从 `shared/` 复制 TSX 源码，把 `nsh` 模块名改写为 `nsgo`，并用少量垫片覆盖 NSGo 尚无等价物的 API。垫片不回流到 `shared/`。
2. 画廊的「页面」标签六个页面全部挂 `shared/ui` 真组件；原本依赖 App 层会话状态的页面由画廊侧自己提供状态，不反写 `shared/ui`，也不连接后端。
3. 主应用入口挂生产同一份 `AppView`；桥接沿用开发预览的模拟桥；它只用于界面验证，不进入桌面 / iOS 生产包。
4. 真源迁移为 `apps/gallery` + `shared/ui`（NSGo 路径）。生产 UI 走 NSGo，NSH 路径在迁移完成后删除（ADR-0050）。
5. 迁移期两份源码并存；同步策略与已知差异写在 `apps/gallery/README.md`。

## 备选方案

- **MyGo 原生 Go UI**：样式与交互要逐条翻译，无法复用 TSX 真组件；已放弃。
- **保留 NSH 作为生产 UI**：NSH 的 Rust runtime 随 Rust 后端一起退役；继续维护两套 UI 运行时与两套桥契约，成本与漂移都不可控。

## 后果

- 同一份 TSX 组件既能在 NSGo 生产路径运行，也能在开发壳里做视觉与交互验证。
- NSGo 缺失 API 由开发副本内的垫片兜底，垫片不得回流到 `shared/`。
- 两份源码会随真源更新而漂移；同步策略与已知差异写在 `apps/gallery/README.md`。
- NSH 专属目录与依赖在迁移完成后删除；删除前两套 UI 均指向同一后端契约（ADR-0050）。

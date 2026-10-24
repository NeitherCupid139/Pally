# apps/components —— Layer 3 组件画廊

用来回答一个问题：**我现在到底有哪些组件可以用？**

- 层 3（`shared/components`）的每个组件都有**实时演示**；
- 每个组件标出**此刻走的是原生还是 TSX 兜底**；
- 末尾列出层 2（`nsh/base`）与层 1（`nsh` primitives）的清单；
- 顶部状态卡读宿主能力探针，列出已注册的原生组件。

## 命令

```bash
nsh run apps/components     # 开发宿主里打开（macOS AppKit / iOS 模拟器 / 浏览器）
nsh test apps/components    # 无头冒烟测试（渲染 + Sheet 开关）
nsh build apps/components   # 产出 bundle
nsh check apps/components   # 类型检查
```

依赖：`nsh` 0.2.0（与仓库其它 app 同一版本）。

## 原生组件从哪来

画廊自己不实现原生组件，它读的是**宿主**注册了什么：

- 常规 `nsh run` 的开发宿主不注册任何原生组件 → 顶部显示「全部走 TSX 兜底」，
  各组件标 `TSX 兜底`。这是**预期行为**，不是缺功能。
- 由 Pally 的宿主（`apps/desktop` / `apps/mobile`）加载本 app 的 bundle 时，
  宿主会注册 `PallyButton` / `PallySwitch` / `PallyTextField` /
  `PallySegmentedControl` 与探针 `PallyComponentsCapability`，画廊随即切到原生并标 `原生`。

契约（组件名、props、events）见 [`../../shared/components/README.md`](../../shared/components/README.md)。

## 结构

```
App.tsx        # 画廊本体（清单 + 演示 + 原生状态）
App.test.tsx   # 无头测试
nsh.json       # app 元数据（id dev.pally.components）
```

## 边界

- 只展示 `shared/components` 的层 3 组件，不在这里另写一套；
- 零业务逻辑，不连 `pally` CLI。

# apps/components —— Layer 3 组件画廊（液态玻璃外壳）

用来回答一个问题：**我现在到底有哪些玻璃外壳组件可以用？**

- 层 3（`shared/components`）的每个组件都有**实时演示**；
- 每个组件标出**此刻走的是原生材质还是 TSX 近似**；
- 顶部状态卡读宿主能力探针，列出已注册的原生组件；
- 末尾列出层 2（`nsh/base`）与层 1（`nsh` primitives）的清单。

背景特意用彩色渐变——玻璃要有东西可「透」，否则看不出材质差异。

## 命令

```bash
nsh run apps/components     # 开发宿主里打开
nsh test apps/components    # 无头冒烟测试（渲染 + 玻璃面板开关）
nsh build apps/components   # 产出 bundle
nsh check apps/components   # 类型检查
```

## 原生材质从哪来

画廊自己不实现原生组件，它读的是**宿主注册了什么**：

- 常规 `nsh run` 的开发宿主不注册原生组件 → 顶部显示「全部走 TSX 玻璃近似」，
  各组件标 `TSX 兜底`。这是**预期行为**。
- 由 Pally 宿主加载本 app 的 bundle 时，宿主注册
  `PallyGlassSurface` / `PallyGlassButton` / `PallyGlassSegmented` /
  `PallySearchField` / `PallySidebar` 与探针 `PallyComponentsCapability`，
  画廊随即切到原生并标 `原生`：
  - macOS：菜单「开发 → 组件画廊…」（⌥⌘G）；
  - iOS：主界面右上角「组件」。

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

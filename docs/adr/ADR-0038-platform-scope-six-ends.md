# ADR-0038：跨端范围收敛为六端，移除 GPUI

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0038 |
| 状态 | 已采纳 |
| 负责 | 目标平台清单：要交付哪些端、明确不做哪些端；对 `PRD.md` §3、`MATRIX.md`、`ROADMAP.md` P1.6 的平台枚举的约束 |
| 不负责 | 逐端技术选型（`TECH_STACK.md`）、宿主壳实现（`ARCHITECTURE.md` §2）、验收结论（`MATRIX.md`）、高风险界面做法（`PRD.md` §3.3） |
| 上游 | `PRD.md` §3.1、§3.6；产品决策（2026-11-14） |
| 下游 | `PRD.md` §0、§3、§10；`ARCHITECTURE.md` §0、§2.1；`MATRIX.md`；`TESTING.md` §6；`ROADMAP.md` P1.6；`DEPLOYMENT.md` §4；`README.md`；ADR-0003（平台清单部分） |

> NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell。

## 背景

NSH 本身有七个 target：iOS / Android / macOS / Windows / Linux / GPUI / Web。仓库此前的
`PRD.md`、`MATRIX.md`、`TESTING.md` 与 `ROADMAP.md` P1.6 把七端全部列为交付对象。

其中 **GPUI 是 self-draw 后端**（NSH 自己画控件，不映射到系统原生控件树），它不是一个用户会安装的操作系统，
也没有独立的分发渠道。把它列进交付矩阵的代价是：多一条宿主接线路径、多一列验收项，却不增加任何可交付端。

产品决策（2026-11-14）：**目标端收敛为 macOS / iOS / Android / Windows / Linux / Web**，GPUI 不做。
iOS 保留：已有宿主壳与真机能力（HealthKit、语音、审批、签名包验签），是已交付端，不属于本次收敛对象。

## 决策

- **交付六端**：macOS、iOS、Android、Windows、Linux、Web。macOS 与 iOS 已有壳，其余四端待建。
- **GPUI 从目标平台清单移除**：不再出现在 `PRD.md` / `MATRIX.md` / `TESTING.md` / `ROADMAP.md` P1.6 /
  `DEPLOYMENT.md` / `README.md` 的平台枚举里，也不登记 `nsh-platform-gpui` 依赖。
- **移除只是范围收敛，不是代码迁移**：仓库从未引入 `gpui` / `nsh-platform-gpui` 依赖，无需删除实现。
- **首方模块、能力授予与契约不变**：`shared/ui` 一份 TSX、`shared/host-capabilities.json` 一份 grant、
  同一份 Typed Client API 契约；每端只新增宿主壳与原生高风险界面。
- **`MATRIX.md` 的结论口径不变**：`通过 / 已知差异 / 不支持 / 未验` 四值；表从七列变六列，
  Android / Windows / Linux / Web 仍按「无壳 = 不支持」记录，直到各自接入。

## 备选与否决理由

- **保留 GPUI 作可选第七端**：NSH 支持，接线成本看起来最低。但 GPUI 不是分发目标，保留会让矩阵、
  构建脚本与文档长期背一条无人验证的列；等真有 GPUI 分发需求时再开新 ADR 加回。否决。
- **同时移除 iOS，只做五端**：可以少维护一个壳。但 iOS 壳已交付且承载 HealthKit / 语音 / 审批 / 验签，
  移除等于下线在售端，与「跨端范围收敛」不是同一件事；需单独决策。否决。
- **把 Web 也移出范围**：Web 权限弱（无系统通知 / 后台 / 安全存储 / 生物识别，R3 不能只靠 Web 确认），
  维护成本高于原生壳。但 Web 是免安装入口，且 NSH 的 HTML target 已提供运行时；保留并显式标注降级。否决。

## 后果

- `MATRIX.md` §1 从七列变六列，§3 的未实现端前提同步为 Android / Windows / Linux / Web。
- 新增四端各自的前置条件（与本 ADR 同时登记为需求）：
  - 宿主壳：Android `NshView` + `nsh.aar`；Windows `AppView`（Win32 + Direct2D）；Linux `AppView`（GTK4）；Web `createPlayer`。
  - 原生高风险界面：审批 / 密钥 / 连接在各端用原生组件重写（ADR-0035 的应用内 Kit 审批弹窗不依赖平台）。
  - 产物预览承载：macOS / iOS 是 `WKWebView`；Windows 需 WebView2、Linux 需 WebKitGTK，闸门口径（`work_dir` 内、
    `.html` / `.htm`、≤ 20 MiB、回环 URL + 同 origin）必须与 ADR-0018 / ADR-0019 同构。
  - 宿主组件：`PallyDiagram`、`PallyMap` 目前只注册在 macOS 宿主，新端要各自注册同一探测口径。
  - Android 健康接入走 Health Connect；`POST /v1/connector/health/sync` 的指标契约可复用。
  - Web 端能力降级矩阵必须显式标注「Web 端权限较弱」，R3 审批不得以 Web 确认为唯一路径（`PRD.md` §3.4）。
- 平台删减不改变 `NFR-UX-1` 的判定：六端里已接入的两端一致，未接入端标「不支持」，不承诺跨端行为。
- 不涉及 NSH 版本锁定（ADR-0011）；各端仍锁同一 `.nsh-version`。
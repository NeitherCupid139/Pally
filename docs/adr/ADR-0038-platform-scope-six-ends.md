# ADR-0038：跨端目标收敛为六端，移除 GPUI

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0038 |
| 状态 | 已采纳；取代 ADR-0003 的旧平台清单 |
| 负责 | 产品目标平台清单，以及明确不再交付的 NSH target |
| 不负责 | 各端技术选型（`TECH_STACK.md`）、宿主实现（`ARCHITECTURE.md`）、当前验收结论（`MATRIX.md`） |
| 上游 | `PRD.md` §3.1、§3.6 |
| 下游 | `PRD.md` §0、§3、§10；`ARCHITECTURE.md` §0、§2.1；`MATRIX.md`；`TESTING.md` §6；`ROADMAP.md` P1.6；`DEPLOYMENT.md` §4 |

NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell。

## 背景

NSH 提供 macOS、iOS、Android、Windows、Linux、GPUI 与 Web 等 target。此前文档把七项都列入交付矩阵，但 GPUI 是自绘后端，不是用户安装的操作系统，也没有独立分发渠道。把它列作产品端会增加构建和验收工作，却不对应真实交付对象。

## 决策

- 产品目标为六端：**macOS、iOS、Android、Windows、Linux、Web**。
- **GPUI 从目标平台清单移除**，不引入 `nsh-platform-gpui`，也不把它列入需求、矩阵、测试、部署或发布枚举。仓库原本未引入 GPUI 依赖，所以无需删除代码。
- macOS 与 iOS 已有宿主壳；Android、Windows、Linux 和 Web 尚待接入。未接入的平台按 `MATRIX.md` 记录为“不支持”，不得因为 NSH 上游存在 target 就暗示已交付。
- 六端共用一份 `shared/ui` TSX、一份 `shared/host-capabilities.json` 授权来源和同一 Typed Client API。平台差异由宿主壳与原生高风险界面承担。
- 其余五端已登记；目标变化须重新开 ADR，而不能仅因 NSH 支持某个后端自动扩大范围。

### 后续平台的接入要求

| 平台 | 预期宿主后端 |
| --- | --- |
| Android | `NshView` 与 `nsh.aar` |
| Windows | Win32 / Direct2D `AppView` |
| Linux | GTK4 `AppView` |
| Web | `createPlayer` |

各端须补齐宿主壳、高风险操作的可信交互、模块 grant 与自动/人工验收。受限预览需使用对应平台 WebView，并与 ADR-0018/0019 保持同样的工作目录、扩展名、文件大小、回环地址和同源导航约束；`PallyMap` / `PallyDiagram` 需注册统一探针或明确降级。Android 健康能力使用 Health Connect。Web 权限较弱，R3 审批不得只依赖 Web 端确认。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 保留 GPUI 作为第七端 | 没有独立分发目标，却增加长期构建与验收维护面；真有需求时再通过新 ADR 加入 |
| 同时移除 iOS，只交付五端 | iOS 壳与 HealthKit、语音、审批和签名包验签已在产品范围内；移除它属于独立产品下线决策 |
| 移除 Web | Web 权限较弱、降级较多，但仍是免安装入口，保留为目标端并明确限制 |

## 后果

- 平台矩阵从七列减为六列；尚未建壳的四端继续标为“不支持”。
- 新端需逐一补充原生授权、预览承载和宿主组件能力，不能把 API 契约相同误当作平台功能已相同。
- 平台范围收敛不改变已接入端的一致性判定，也不代表尚未接入端已有跨端保证。
- 各端仍需锁定相同的 `.nsh-version`，遵循 ADR-0011。

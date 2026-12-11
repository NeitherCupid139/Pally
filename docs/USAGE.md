# USAGE — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# USAGE — 依赖安装、构建与运行指南

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-USAGE |
| 状态 | 生效 |
| 负责 | 前置依赖安装、各子项目本地构建、运行方式、基础环境配置与常用开发校验命令 |
| 不负责 | 生产部署、发布打包与运维升级（[`DEPLOYMENT.md`](DEPLOYMENT.md)）；需求与权限边界（[`PRD.md`](PRD.md)）；系统分层与架构决策（[`ARCHITECTURE.md`](ARCHITECTURE.md)、[`adr/README.md`](adr/README.md)）；完整测试分层与 CI 门禁（[`TESTING.md`](TESTING.md)） |
| 上游 | [`Cargo.toml`](../Cargo.toml)、[`apps/cli/Cargo.toml`](../apps/cli/Cargo.toml)、[`apps/desktop/Cargo.toml`](../apps/desktop/Cargo.toml)、[`apps/server/package.json`](../apps/server/package.json)、[`rust-toolchain.toml`](../rust-toolchain.toml)、[`.nsh-version`](../.nsh-version)、[`nsh`](../nsh) |
| 下游 | 日常本地开发与跨端联调；上线与签名分发另见 [`DEPLOYMENT.md`](DEPLOYMENT.md) |


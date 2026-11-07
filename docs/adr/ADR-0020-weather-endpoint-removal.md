# ADR-0020：移除专用天气工具与 `/v1/weather`，天气改由搜索产出的结构化围栏渲染

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0020 |
| 状态 | 已采纳（契约升 v2；**D2 的输出形态已被 ADR-0021 调整**） |
| 关联 | ADR-0012（MCP 外部工具）、ADR-0018（结构化数据 + 首方组件）；`AGENT_RUNTIME.md` §6、§7.6；`API_SPEC.md` §5、§8、§9；`shared/ui/COMPAT.md` C-79；`apps/cli/src/api/mod.rs` |

## 背景

天气早先是一条**专用链路**：CLI 内建 `weather_fetch` 工具（`weather.read` = R1）+ `GET /v1/weather` 端点（Open-Meteo）+ 宿主桥 `weather` / `weatherResult` + 前端 `weather` 围栏（`{city, days}`）+ 首方 `WeatherCard`。

这与「生态复用优先」不一致：天气本质是**检索**，已可由外部搜索 MCP（如 Exa）覆盖；再维护一套 Open-Meteo 取数、WMO 码归类、城市地理编码与专用工具，是重复轮子，也把「天气」焊死在 CLI 里。

## 决策

### D1 移除专用工具、端点与桥通道

- 删除 `apps/cli/src/tools/weather.rs`（`weather_fetch`）、`BASE_RULES` 的 `weather.read`、工具注册与策略映射。
- 删除 `GET /v1/weather`、`WeatherView` / `WeatherCurrent` / `WeatherDay` / `WeatherIcon` / `WeatherSky` 与 `WEATHER_SOURCE`。
- 删除宿主桥命令 `weather` 与事件 `weatherResult`（桌面 Rust、iOS Swift、`shared/ui` 三端同删）。

### D2 天气改走搜索 + 模型产出结构化数据

模型经搜索工具（用户配置的 MCP，如 Exa）拿到真实数据后，**按 `WeatherView` 的形状自己产出**，在正文末尾附一段 ```weather 围栏；前端 `weather-directive.ts` 严格校验后直接生成 `ready` 态、带 `data` 的天气消息，交给 `WeatherCard` 渲染。不再有宿主取数、不再有回执。

拿不到的数据字段用 `null`，搜索也拿不到就如实说明、不输出假围栏（`AGENT_RULES` 已写明）。

> **D2 已被 [ADR-0021](ADR-0021-weather-local-fill.md) 调整**：模型只写请求形状
> `{"city":"舟山","days":5}`，CLI 在结果落库前用 Open-Meteo 确定性补全成完整 `WeatherView`。
> 仍然没有专用工具 / 端点 / 桥命令（本 ADR 的 D1、D3 继续有效）。

### D3 契约升 v2

删除端点是**不兼容变更**，`CONTRACT_VERSION` 由 1 升到 2；快照改为 `tests/fixtures/contract-v2.ts`。同版新增的 `mcp.*` / `skills.*` 配置端点与 `settingsApi` / `settingsResult` 是加法。

## 后果

- 天气卡保留（`WeatherCard` 不动），但数据来源变成模型搜索结果；卡片不再有 `loading` 态。
- 没有配置搜索 MCP 时，模型无法查到真实天气，会如实说明而不是编造。
- `/v1/weather` 与 `weather_fetch` 从 v2 起不再存在；旧的 v1 客户端需随契约升版一起升级。
- MCP 外挂工具仍是 R2（逐次审批），天气查询若走 MCP 会停在审批闸门——这是外部工具不可知副作用的既有口径，不在本 ADR 放宽。

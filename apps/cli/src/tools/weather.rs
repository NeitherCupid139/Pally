//! 天气按需查询工具（Open-Meteo，免 Key）。
//!
//! 架构契约（`docs/ARCHITECTURE.md` §3.2、ROADMAP P1.12 首片）：
//! - **按需取**：只在用户让助理查天气时经任务发起一次只读 GET，**不做后台
//!   轮询、不做首页卡数据源**（那类形态等真连接器立项再议）；
//! - 数据面：城市名只发给 `open-meteo.com`（地理编码 + 预报两个端点），
//!   不带 Key、不带身份、不带正文；响应只进任务结果，不落库正文；
//! - 风险：`weather.read` = R1（只读、可重试），进 `permissive_local()` 的
//!   自动放行白名单并留审计——「用户主动问 → 自动取」正是本工具的存在理由；
//! - 失败必须如实报错（网络不可达 / 超时 / 城市查不到），**不编造数据**。

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};

const GEOCODING_URL: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL: &str = "https://api.open-meteo.com/v1/forecast";

/// WMO 4677 天气码 → 中文短描述（Open-Meteo 文档口径）。
fn weather_code_text(code: i64) -> &'static str {
    match code {
        0 => "晴",
        1 => "基本晴",
        2 => "局部多云",
        3 => "阴",
        45 | 48 => "雾",
        51 => "小毛毛雨",
        53 => "毛毛雨",
        55 => "大毛毛雨",
        56 | 57 => "冻毛毛雨",
        61 => "小雨",
        63 => "中雨",
        65 => "大雨",
        66 | 67 => "冻雨",
        71 => "小雪",
        73 => "中雪",
        75 => "大雪",
        77 => "雪粒",
        80 => "小阵雨",
        81 => "阵雨",
        82 => "强阵雨",
        85 => "小阵雪",
        86 => "大阵雪",
        95 => "雷阵雨",
        96 | 99 => "雷阵雨伴冰雹",
        _ => "未知天气",
    }
}

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("pally-weather/1")
        .build()
        .map_err(|e| Error::tool("weather_fetch", format!("HTTP 客户端初始化失败：{e}")))
}

/// 城市名 → 坐标（取第一个结果）。查不到如实报错，不猜。
async fn geocode(client: &reqwest::Client, city: &str) -> Result<(f64, f64, String)> {
    let resp = client
        .get(GEOCODING_URL)
        .query(&[
            ("name", city),
            ("count", "1"),
            ("language", "zh"),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| Error::tool("weather_fetch", format!("地理编码请求失败：{e}")))?;
    let v: Value = resp
        .json()
        .await
        .map_err(|e| Error::tool("weather_fetch", format!("地理编码响应解析失败：{e}")))?;
    let first = v["results"]
        .as_array()
        .and_then(|a| a.first())
        .ok_or_else(|| Error::tool("weather_fetch", format!("查不到城市「{city}」")))?;
    let lat = first["latitude"]
        .as_f64()
        .ok_or_else(|| Error::tool("weather_fetch", "地理编码缺 latitude"))?;
    let lon = first["longitude"]
        .as_f64()
        .ok_or_else(|| Error::tool("weather_fetch", "地理编码缺 longitude"))?;
    // 展示名：优先本地化名，缺省回退输入。
    let name = first["name"].as_str().unwrap_or(city).to_string();
    Ok((lat, lon, name))
}

/// 坐标 → 预报。返回 `(文本摘要, 结构化 details)`。
async fn fetch_forecast(
    client: &reqwest::Client,
    lat: f64,
    lon: f64,
    days: i64,
) -> Result<(String, Value)> {
    let resp = client
        .get(FORECAST_URL)
        .query(&[
            ("latitude", lat.to_string()),
            ("longitude", lon.to_string()),
            (
                "current",
                "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m"
                    .to_string(),
            ),
            (
                "daily",
                "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max"
                    .to_string(),
            ),
            ("timezone", "auto".to_string()),
            ("forecast_days", days.to_string()),
        ])
        .send()
        .await
        .map_err(|e| Error::tool("weather_fetch", format!("预报请求失败：{e}")))?;
    let v: Value = resp
        .json()
        .await
        .map_err(|e| Error::tool("weather_fetch", format!("预报响应解析失败：{e}")))?;
    if v["error"].as_bool() == Some(true) {
        let reason = v["reason"].as_str().unwrap_or("未知原因");
        return Err(Error::tool(
            "weather_fetch",
            format!("预报接口报错：{reason}"),
        ));
    }

    let cur = &v["current"];
    let cur_temp = cur["temperature_2m"].as_f64();
    let cur_feels = cur["apparent_temperature"].as_f64();
    let cur_hum = cur["relative_humidity_2m"].as_f64();
    let cur_wind = cur["wind_speed_10m"].as_f64();
    let cur_code = cur["weather_code"].as_i64();
    let tz = v["timezone"].as_str().unwrap_or("");

    let daily = &v["daily"];
    let dates = daily["time"].as_array().cloned().unwrap_or_default();
    let tmax = daily["temperature_2m_max"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let tmin = daily["temperature_2m_min"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let dcodes = daily["weather_code"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let pops = daily["precipitation_probability_max"]
        .as_array()
        .cloned()
        .unwrap_or_default();

    // 面向模型的正文：只写接口给到的事实，缺项如实标「未提供」。
    let mut lines = Vec::new();
    match (cur_temp, cur_code) {
        (Some(t), Some(c)) => {
            let mut l = format!("当前 {t:.0}°C，{}", weather_code_text(c));
            if let Some(f) = cur_feels {
                l.push_str(&format!("，体感 {f:.0}°C"));
            }
            if let Some(h) = cur_hum {
                l.push_str(&format!("，湿度 {h:.0}%"));
            }
            if let Some(w) = cur_wind {
                l.push_str(&format!("，风速 {w:.0} km/h"));
            }
            lines.push(l);
        }
        _ => lines.push("当前实况：接口未提供".to_string()),
    }
    for (i, d) in dates.iter().enumerate() {
        let date = d.as_str().unwrap_or("?");
        let hi = tmax.get(i).and_then(|x| x.as_f64());
        let lo = tmin.get(i).and_then(|x| x.as_f64());
        let code = dcodes.get(i).and_then(|x| x.as_i64());
        let pop = pops.get(i).and_then(|x| x.as_f64());
        let mut l = match (hi, lo, code) {
            (Some(h), Some(lw), Some(c)) => {
                format!("{date}：{}°C ~ {}°C，{}", lw, h, weather_code_text(c))
            }
            _ => format!("{date}：接口未提供"),
        };
        if let Some(p) = pop {
            l.push_str(&format!("，降水概率 {p:.0}%"));
        }
        lines.push(l);
    }
    let _ = tz; // 时区随日期一并展示，不单独成行
    let mut text = lines.join("\n");
    text.push_str(&format!(
        "（{} 天预报，来源 Open-Meteo）",
        dates.len().max(1)
    ));

    let details = serde_json::json!({
        "source": "open-meteo",
        "latitude": lat,
        "longitude": lon,
        "current": cur,
        "daily": daily,
    });
    Ok((text, details))
}

/// `weather_fetch`：按城市名查当前实况与未来几天的预报。
#[derive(Clone, Default)]
pub struct WeatherTool;

#[async_trait]
impl ToolRunner for WeatherTool {
    fn name(&self) -> &str {
        "weather_fetch"
    }

    fn description(&self) -> &str {
        "按城市名查询当前天气与未来几天的预报（Open-Meteo，免费无 Key）。\
         输入中文或英文城市名；未提供城市时无法查询（不使用定位）。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "city": {
                    "type": "string",
                    "description": "城市名（中文或英文），如：上海 / Tokyo"
                },
                "days": {
                    "type": "integer",
                    "description": "预报天数 1-7，默认 1（只要当天）"
                }
            },
            "required": ["city"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let city = params["city"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| Error::tool("weather_fetch", "缺少 city 参数"))?;
        let days = params["days"].as_i64().unwrap_or(1).clamp(1, 7);

        let client = http_client()?;
        let (lat, lon, name) = geocode(&client, city).await?;
        let (text, details) = fetch_forecast(&client, lat, lon, days).await?;
        let text = format!("【{name}】{text}");
        Ok(ToolOutcome {
            text,
            details,
            is_error: false,
            terminate: false,
        })
    }
}

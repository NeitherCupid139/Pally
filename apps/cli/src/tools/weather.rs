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
//!
//! 本模块同时是 `GET /v1/weather` 的**数据源**：工具（模型调用）与 API（壳调用）
//! 走同一段解析，契约形状定义在 [`crate::api`]（唯一真源）。

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use chrono::Datelike;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::api::{
    WeatherCurrent, WeatherDay, WeatherIcon, WeatherSky, WeatherView, WEATHER_SOURCE,
};
use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};

const GEOCODING_URL: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL: &str = "https://api.open-meteo.com/v1/forecast";

/// 预报天数上限（`GET /v1/weather` 与工具共用同一口径）。
pub const MAX_DAYS: i64 = 7;

/// 天气数据源：`(城市, 天数) → 契约视图`。
///
/// 抽成可注入的闭包，是为了让契约测试**不联网**就能断言 `/v1/weather` 的形状
/// （生产实现走 Open-Meteo，测试注入假实现）。
pub type WeatherFetcher = Arc<
    dyn Fn(String, i64) -> Pin<Box<dyn Future<Output = Result<WeatherView>> + Send>> + Send + Sync,
>;

/// 默认数据源：真实 Open-Meteo。
pub fn default_fetcher() -> WeatherFetcher {
    Arc::new(|city: String, days: i64| Box::pin(async move { view(&city, days).await }))
}

/// WMO 4677 天气码 → 中文短描述（Open-Meteo 文档口径）。
///
/// 缺码（如实缺项）时给「未知天气」——**不编造**。
pub fn weather_code_text(code: Option<i64>) -> &'static str {
    match code {
        Some(0) => "晴",
        Some(1) => "基本晴",
        Some(2) => "局部多云",
        Some(3) => "阴",
        Some(45) | Some(48) => "雾",
        Some(51) => "小毛毛雨",
        Some(53) => "毛毛雨",
        Some(55) => "大毛毛雨",
        Some(56) | Some(57) => "冻毛毛雨",
        Some(61) => "小雨",
        Some(63) => "中雨",
        Some(65) => "大雨",
        Some(66) | Some(67) => "冻雨",
        Some(71) => "小雪",
        Some(73) => "中雪",
        Some(75) => "大雪",
        Some(77) => "雪粒",
        Some(80) => "小阵雨",
        Some(81) => "阵雨",
        Some(82) => "强阵雨",
        Some(85) => "小阵雪",
        Some(86) => "大阵雪",
        Some(95) => "雷阵雨",
        Some(96) | Some(99) => "雷阵雨伴冰雹",
        _ => "未知天气",
    }
}

/// WMO 天气码 → `(图标, 天空)`。
///
/// 口径（契约 `WeatherDay.icon` / `WeatherDay.sky`）：
/// - 雨（毛毛雨 / 雨 / 阵雨）→ `rain` / `rain`；
/// - 雷暴 → `bolt` / `storm`（雷暴优先于雨）；
/// - 其余（晴 / 多云 / 阴 / 雾 / 雪）→ `sun` / `clear` 或 `cloud` / `cloudy`——
///   雪没有独立图标，归多云；缺码与未知码一律 `cloud` / `cloudy`（不假装晴）。
pub fn classify(code: Option<i64>) -> (WeatherIcon, WeatherSky) {
    match code {
        Some(0) | Some(1) => (WeatherIcon::Sun, WeatherSky::Clear),
        Some(95) | Some(96) | Some(99) => (WeatherIcon::Bolt, WeatherSky::Storm),
        Some(51) | Some(53) | Some(55) | Some(56) | Some(57) | Some(61) | Some(63) | Some(65)
        | Some(66) | Some(67) | Some(80) | Some(81) | Some(82) => {
            (WeatherIcon::Rain, WeatherSky::Rain)
        }
        _ => (WeatherIcon::Cloud, WeatherSky::Cloudy),
    }
}

/// ISO 日期（`2026-11-07`）→「11 月 7 日」。解析不了就原样返回日期串。
pub fn format_day(iso: &str) -> String {
    match parse_date(iso) {
        Some(d) => format!("{} 月 {} 日", d.month(), d.day()),
        None => iso.to_string(),
    }
}

/// ISO 日期 → 标签：「今天」/「周五」。
///
/// `is_today` 为真一律「今天」；日期解析不了时给「—」（不编造星期）。
pub fn format_tab(iso: &str, is_today: bool) -> String {
    if is_today {
        return "今天".to_string();
    }
    match parse_date(iso) {
        Some(d) => WEEKDAYS[d.weekday().num_days_from_monday() as usize].to_string(),
        None => "—".to_string(),
    }
}

const WEEKDAYS: [&str; 7] = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

fn parse_date(iso: &str) -> Option<chrono::NaiveDate> {
    chrono::NaiveDate::parse_from_str(iso, "%Y-%m-%d").ok()
}

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("pally-weather/1")
        .build()
        .map_err(|e| Error::tool("weather_fetch", format!("HTTP 客户端初始化失败：{e}")))
}

/// 城市名 → 坐标（取第一个结果）。查不到如实报错，不猜。
pub async fn geocode(client: &reqwest::Client, city: &str) -> Result<(f64, f64, String)> {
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

/// 坐标 → 预报原始 JSON（Open-Meteo 响应原样）。
pub async fn fetch_raw(client: &reqwest::Client, lat: f64, lon: f64, days: i64) -> Result<Value> {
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
    Ok(v)
}

/// 坐标 → 预报。返回 `(文本摘要, 结构化 details)`。
pub async fn fetch_forecast(
    client: &reqwest::Client,
    lat: f64,
    lon: f64,
    days: i64,
) -> Result<(String, Value)> {
    let raw = fetch_raw(client, lat, lon, days).await?;
    Ok(summarize(&raw, lat, lon))
}

/// 预报原始 JSON → 面向模型的正文 + 结构化 details（纯函数，不联网）。
pub fn summarize(raw: &Value, lat: f64, lon: f64) -> (String, Value) {
    let cur = &raw["current"];
    let cur_temp = cur["temperature_2m"].as_f64();
    let cur_feels = cur["apparent_temperature"].as_f64();
    let cur_hum = cur["relative_humidity_2m"].as_f64();
    let cur_wind = cur["wind_speed_10m"].as_f64();
    let cur_code = cur["weather_code"].as_i64();
    let tz = raw["timezone"].as_str().unwrap_or("");

    let daily = &raw["daily"];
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
            let mut l = format!("当前 {t:.0}°C，{}", weather_code_text(Some(c)));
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
        let mut l = match (hi, lo, code) {
            (Some(h), Some(lw), Some(c)) => {
                format!("{date}：{}°C ~ {}°C，{}", lw, h, weather_code_text(Some(c)))
            }
            _ => format!("{date}：接口未提供"),
        };
        if let Some(p) = pops.get(i).and_then(|x| x.as_f64()) {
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
        "source": WEATHER_SOURCE,
        "latitude": lat,
        "longitude": lon,
        "current": cur,
        "daily": daily,
    });
    (text, details)
}

/// 预报原始 JSON → 契约视图（纯函数，不联网）。
///
/// 缺项口径：**不编造**。
/// - `current` 的数值缺失一律 `null`，`text` 给「未知天气」；
/// - `days` 里缺最高/最低温的那天**整条不列**（契约里 `hi`/`lo` 是必填数字，
///   列一条 0°C 的假天比不列更糟）；于是 `days` 可以为空数组。
pub fn build_view(place: &str, raw: &Value) -> WeatherView {
    let cur = &raw["current"];
    let cur_temp = cur["temperature_2m"].as_f64();
    let current = WeatherCurrent {
        temp: cur_temp,
        feels_like: cur["apparent_temperature"].as_f64(),
        humidity: cur["relative_humidity_2m"].as_f64(),
        wind_kph: cur["wind_speed_10m"].as_f64(),
        code: cur["weather_code"].as_i64(),
        text: weather_code_text(cur["weather_code"].as_i64()).to_string(),
    };
    WeatherView {
        place: place.to_string(),
        source: WEATHER_SOURCE.to_string(),
        current,
        days: build_days(&raw["daily"], cur_temp),
    }
}

/// 逐日预报 → 契约里的 `days`。
fn build_days(daily: &Value, current_temp: Option<f64>) -> Vec<WeatherDay> {
    // 借切片而不是 clone 整个数组：这里只读，且 days 最长 7 条。
    let times = daily["time"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let tmax = daily["temperature_2m_max"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let tmin = daily["temperature_2m_min"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let codes = daily["weather_code"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();

    let mut out = Vec::new();
    for (i, t) in times.iter().enumerate() {
        let iso = t.as_str().unwrap_or("");
        let Some(hi) = tmax.get(i).and_then(|x| x.as_f64()) else {
            continue;
        };
        let Some(lo) = tmin.get(i).and_then(|x| x.as_f64()) else {
            continue;
        };
        let code = codes.get(i).and_then(|x| x.as_i64());
        let (icon, sky) = classify(code);
        // 当天用实况温度（缺省用当日最高），未来天用当日最高。
        let temp = if i == 0 {
            current_temp.unwrap_or(hi)
        } else {
            hi
        };
        out.push(WeatherDay {
            day: format_day(iso),
            tab: format_tab(iso, i == 0),
            icon,
            sky,
            cond: weather_code_text(code).to_string(),
            t: temp,
            hi,
            lo,
        });
    }
    out
}

/// 城市 → 契约视图（`GET /v1/weather` 的数据源）。
///
/// `days` 钳到 `1..=7`；查不到城市 / 网络不可达都**如实报错**。
pub async fn view(city: &str, days: i64) -> Result<WeatherView> {
    let city = city.trim();
    if city.is_empty() {
        return Err(Error::tool("weather_fetch", "缺少城市名"));
    }
    let days = days.clamp(1, MAX_DAYS);
    let client = http_client()?;
    let (lat, lon, place) = geocode(&client, city).await?;
    let raw = fetch_raw(&client, lat, lon, days).await?;
    Ok(build_view(&place, &raw))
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
        let days = params["days"].as_i64().unwrap_or(1).clamp(1, MAX_DAYS);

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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// 造一份预报原始 JSON（测试用）。
    fn raw(current: Value, daily: Value) -> Value {
        json!({ "current": current, "daily": daily, "timezone": "Asia/Shanghai" })
    }

    #[test]
    fn wmo_codes_map_to_icon_and_sky() {
        // 晴
        assert_eq!(classify(Some(0)), (WeatherIcon::Sun, WeatherSky::Clear));
        assert_eq!(classify(Some(1)), (WeatherIcon::Sun, WeatherSky::Clear));
        // 多云 / 阴 / 雾
        assert_eq!(classify(Some(2)), (WeatherIcon::Cloud, WeatherSky::Cloudy));
        assert_eq!(classify(Some(3)), (WeatherIcon::Cloud, WeatherSky::Cloudy));
        assert_eq!(classify(Some(45)), (WeatherIcon::Cloud, WeatherSky::Cloudy));
        // 雨
        assert_eq!(classify(Some(61)), (WeatherIcon::Rain, WeatherSky::Rain));
        assert_eq!(classify(Some(65)), (WeatherIcon::Rain, WeatherSky::Rain));
        assert_eq!(classify(Some(80)), (WeatherIcon::Rain, WeatherSky::Rain));
        // 雷暴优先于雨
        assert_eq!(classify(Some(95)), (WeatherIcon::Bolt, WeatherSky::Storm));
        assert_eq!(classify(Some(99)), (WeatherIcon::Bolt, WeatherSky::Storm));
        // 雪没有独立图标 → 多云
        assert_eq!(classify(Some(71)), (WeatherIcon::Cloud, WeatherSky::Cloudy));
        // 缺码 / 未知码：不假装晴
        assert_eq!(classify(None), (WeatherIcon::Cloud, WeatherSky::Cloudy));
        assert_eq!(
            classify(Some(1234)),
            (WeatherIcon::Cloud, WeatherSky::Cloudy)
        );
    }

    #[test]
    fn dates_map_to_day_and_tab() {
        assert_eq!(format_day("2026-11-07"), "11 月 7 日");
        assert_eq!(format_day("2026-01-01"), "1 月 1 日");
        // 解析不了的日期：原样 / 不编造星期
        assert_eq!(format_day("not-a-date"), "not-a-date");
        assert_eq!(format_tab("2026-11-07", true), "今天");
        assert_eq!(format_tab("2026-11-13", false), "周五");
        assert_eq!(format_tab("2026-11-08", false), "周日");
        assert_eq!(format_tab("nope", false), "—");
    }

    #[test]
    fn view_carries_place_source_and_current() {
        let v = build_view(
            "上海",
            &raw(
                json!({
                    "temperature_2m": 12.3,
                    "apparent_temperature": 10.0,
                    "relative_humidity_2m": 60,
                    "wind_speed_10m": 9.9,
                    "weather_code": 3,
                }),
                json!({}),
            ),
        );
        assert_eq!(v.place, "上海");
        assert_eq!(v.source, "open-meteo");
        assert_eq!(v.current.temp, Some(12.3));
        assert_eq!(v.current.feels_like, Some(10.0));
        assert_eq!(v.current.humidity, Some(60.0));
        assert_eq!(v.current.wind_kph, Some(9.9));
        assert_eq!(v.current.code, Some(3));
        assert_eq!(v.current.text, "阴");
        // 空 daily → 空 days（不是假数据）。
        assert!(v.days.is_empty());
    }

    #[test]
    fn view_marks_missing_current_fields_as_null() {
        let v = build_view("上海", &raw(json!({}), json!({ "time": [] })));
        assert!(v.current.temp.is_none());
        assert!(v.current.feels_like.is_none());
        assert!(v.current.humidity.is_none());
        assert!(v.current.wind_kph.is_none());
        assert!(v.current.code.is_none());
        assert_eq!(v.current.text, "未知天气");
        assert!(v.days.is_empty());
    }

    #[test]
    fn view_lists_days_with_today_using_live_temperature() {
        let v = build_view(
            "上海",
            &raw(
                json!({ "temperature_2m": 9.5, "weather_code": 95 }),
                json!({
                    "time": ["2026-11-07", "2026-11-08", "2026-11-09"],
                    "temperature_2m_max": [15.0, 14.0, 13.0],
                    "temperature_2m_min": [8.0, 7.0, 6.0],
                    "weather_code": [95, 61, 0],
                }),
            ),
        );
        assert_eq!(v.days.len(), 3);
        let today = &v.days[0];
        assert_eq!(today.day, "11 月 7 日");
        assert_eq!(today.tab, "今天");
        assert_eq!(today.t, 9.5, "当天用实况温度");
        assert_eq!(today.hi, 15.0);
        assert_eq!(today.lo, 8.0);
        assert_eq!(today.icon, WeatherIcon::Bolt);
        assert_eq!(today.sky, WeatherSky::Storm);
        assert_eq!(today.cond, "雷阵雨");
        // 未来天用 hi，标签是星期。
        assert_eq!(v.days[1].t, 14.0);
        assert_eq!(v.days[1].tab, "周日");
        assert_eq!(v.days[1].icon, WeatherIcon::Rain);
        assert_eq!(v.days[1].sky, WeatherSky::Rain);
        assert_eq!(v.days[2].tab, "周一");
        assert_eq!(v.days[2].icon, WeatherIcon::Sun);
        assert_eq!(v.days[2].sky, WeatherSky::Clear);
    }

    #[test]
    fn view_falls_back_to_high_when_live_temperature_is_missing() {
        let v = build_view(
            "上海",
            &raw(
                json!({ "weather_code": 0 }),
                json!({
                    "time": ["2026-11-07"],
                    "temperature_2m_max": [15.0],
                    "temperature_2m_min": [8.0],
                    "weather_code": [0],
                }),
            ),
        );
        assert_eq!(v.days[0].t, 15.0, "实况缺失时用当日最高");
    }

    #[test]
    fn view_skips_days_without_high_and_low() {
        let v = build_view(
            "上海",
            &raw(
                json!({ "temperature_2m": 9.5 }),
                json!({
                    "time": ["2026-11-07", "2026-11-08"],
                    "temperature_2m_max": [15.0],
                    "temperature_2m_min": [8.0],
                    "weather_code": [0, 3],
                }),
            ),
        );
        assert_eq!(v.days.len(), 1, "缺最高/最低温的那天不列（不编造 0°C）");
        assert_eq!(v.days[0].day, "11 月 7 日");
    }

    #[test]
    fn view_serializes_to_the_contract_shape() {
        let v = build_view(
            "上海",
            &raw(
                json!({ "temperature_2m": 12.3, "weather_code": 3 }),
                json!({
                    "time": ["2026-11-07"],
                    "temperature_2m_max": [15.0],
                    "temperature_2m_min": [8.0],
                    "weather_code": [3],
                }),
            ),
        );
        let j = serde_json::to_value(&v).expect("serialize");
        assert_eq!(j["place"], "上海");
        assert_eq!(j["source"], "open-meteo");
        assert_eq!(j["current"]["temp"], 12.3);
        assert!(j["current"]["feels_like"].is_null());
        assert_eq!(j["current"]["text"], "阴");
        assert_eq!(j["days"][0]["day"], "11 月 7 日");
        assert_eq!(j["days"][0]["tab"], "今天");
        assert_eq!(j["days"][0]["icon"], "cloud");
        assert_eq!(j["days"][0]["sky"], "cloudy");
        assert_eq!(j["days"][0]["t"], 12.3);
        assert_eq!(j["days"][0]["hi"], 15.0);
        assert_eq!(j["days"][0]["lo"], 8.0);
    }

    #[test]
    fn summarize_reports_missing_facts_honestly() {
        let (text, details) = summarize(&raw(json!({}), json!({})), 31.2, 121.5);
        assert!(text.contains("接口未提供"), "{text}");
        assert_eq!(details["source"], "open-meteo");
        assert_eq!(details["latitude"], 31.2);
    }
}

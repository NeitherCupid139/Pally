//! 地图围栏补全（OpenStreetMap Nominatim 地理编码，免 Key）。
//!
//! 模型在回答末尾只写**请求形状**的 ```map 围栏（地点清单），不自己编造坐标；
//! CLI 在任务结果落库前确定性地查经纬度，把围栏体替换成完整 `MapCardView`
//! JSON，UI 的严格解析（`shared/ui/src/card-directive.ts`）把它渲染成首方
//! `MapView`。见 ADR-0022。
//!
//! 边界：
//! - 只是任务结果的后处理，只读、无副作用；
//! - 地点名只发给 `nominatim.openstreetmap.org`，不带 Key、身份或正文；
//! - 命不中就跳过；全部失败时如实替换成一句说明，**不补假坐标**；
//! - 模型若已产出完整的 `markers`（例如经高德 / 百度 MCP），原样保留。

use std::time::Duration;

use serde_json::{json, Value};

const SEARCH_URL: &str = "https://nominatim.openstreetmap.org/search";
/// 中文维基：中文地名 / POI 的坐标兜底（Nominatim 对中文分词不稳）。
const WIKI_API: &str = "https://zh.wikipedia.org/w/api.php";
/// 单张卡最多几个点：地理编码按 1 次 / 秒限速，再多会明显拖慢任务完成。
const MAX_MARKERS: usize = 6;
const COLORS: [&str; 6] = [
    "#0285FF", "#17A34A", "#F59E0B", "#EC4899", "#8B5CF6", "#0EA5E9",
];

fn http_client() -> Option<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent("Pally/0.1 (local personal agent)")
        .timeout(Duration::from_secs(8))
        .build()
        .ok()
}

struct PlaceSpec {
    title: String,
    lat: Option<f64>,
    lon: Option<f64>,
}

struct MapRequest {
    title: Option<String>,
    zoom: Option<f64>,
    route: Option<bool>,
    places: Vec<PlaceSpec>,
}

fn place_of(v: &Value) -> Option<PlaceSpec> {
    if let Some(s) = v.as_str() {
        let title = s.trim();
        if title.is_empty() {
            return None;
        }
        return Some(PlaceSpec {
            title: title.to_string(),
            lat: None,
            lon: None,
        });
    }
    let o = v.as_object()?;
    let title = o
        .get("title")
        .and_then(Value::as_str)
        .or_else(|| o.get("place").and_then(Value::as_str))
        .or_else(|| o.get("query").and_then(Value::as_str))?
        .trim()
        .to_string();
    if title.is_empty() {
        return None;
    }
    let lat = o.get("lat").and_then(Value::as_f64);
    let lon = o.get("lon").and_then(Value::as_f64);
    if lat.is_some() != lon.is_some() {
        return None;
    }
    Some(PlaceSpec { title, lat, lon })
}

fn request_of(v: &Value) -> Option<MapRequest> {
    let o = v.as_object()?;
    let raw = o.get("places")?.as_array()?;
    if raw.is_empty() || raw.len() > MAX_MARKERS {
        return None;
    }
    let mut places = Vec::with_capacity(raw.len());
    for item in raw {
        places.push(place_of(item)?);
    }
    Some(MapRequest {
        title: o.get("title").and_then(Value::as_str).map(str::to_string),
        zoom: o.get("zoom").and_then(Value::as_f64),
        route: o.get("route").and_then(Value::as_bool),
        places,
    })
}

/// 完整视图：每个 marker 都有 id / title / 经纬度。原样直通，不再联网。
fn is_full_view(v: &Value) -> bool {
    v.get("markers")
        .and_then(Value::as_array)
        .map(|list| {
            !list.is_empty()
                && list.iter().all(|m| {
                    m.get("id").and_then(Value::as_str).is_some()
                        && m.get("title").and_then(Value::as_str).is_some()
                        && m.get("lat").and_then(Value::as_f64).is_some()
                        && m.get("lon").and_then(Value::as_f64).is_some()
                })
        })
        .unwrap_or(false)
}

async fn nominatim(client: &reqwest::Client, place: &str) -> Option<(f64, f64, String)> {
    let resp = client
        .get(SEARCH_URL)
        .query(&[
            ("q", place),
            ("format", "jsonv2"),
            ("limit", "1"),
            ("addressdetails", "1"),
            ("accept-language", "zh-CN,zh;q=0.9,en;q=0.5"),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let list = resp.json::<Value>().await.ok()?;
    let first = list.as_array()?.first()?;
    let lat = first.get("lat")?.as_str()?.parse::<f64>().ok()?;
    let lon = first.get("lon")?.as_str()?.parse::<f64>().ok()?;
    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return None;
    }
    let category = first
        .get("type")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("地点")
        .to_string();
    Some((lat, lon, category))
}

/// 中文维基页面坐标（精确标题，`redirects=1`）。
async fn wiki_coords(client: &reqwest::Client, title: &str) -> Option<(f64, f64, String)> {
    let resp = client
        .get(WIKI_API)
        .query(&[
            ("action", "query"),
            ("prop", "coordinates"),
            ("titles", title),
            ("format", "json"),
            ("redirects", "1"),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let value = resp.json::<Value>().await.ok()?;
    let pages = value.get("query")?.get("pages")?.as_object()?;
    for page in pages.values() {
        let Some(coords) = page.get("coordinates").and_then(Value::as_array) else {
            continue;
        };
        let Some(first) = coords.first() else {
            continue;
        };
        let Some(lat) = first.get("lat").and_then(Value::as_f64) else {
            continue;
        };
        let Some(lon) = first.get("lon").and_then(Value::as_f64) else {
            continue;
        };
        if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
            continue;
        }
        return Some((lat, lon, "地点".to_string()));
    }
    None
}

/// 中文维基标题搜索（opensearch）：把「东方明珠」补成「东方明珠广播电视塔」。
async fn wiki_title(client: &reqwest::Client, query: &str) -> Option<String> {
    let resp = client
        .get(WIKI_API)
        .query(&[
            ("action", "opensearch"),
            ("search", query),
            ("limit", "1"),
            ("format", "json"),
        ])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let value = resp.json::<Value>().await.ok()?;
    let list = value.as_array()?;
    list.get(1)?
        .as_array()?
        .first()?
        .as_str()
        .map(str::to_string)
}

/// 地点 → 坐标：本机城市表 → Nominatim → 中文维基（标题 / 搜索）。
/// 「上海外滩」这类「城市 + 地点」先剥城市前缀再查维基。
async fn geocode(client: &reqwest::Client, place: &str) -> Option<(f64, f64, String)> {
    if let Some((lat, lon)) = crate::weather::city_coords(place) {
        return Some((lat, lon, "城市".to_string()));
    }
    if let Some(found) = nominatim(client, place).await {
        return Some(found);
    }
    if let Some(found) = wiki_coords(client, place).await {
        return Some(found);
    }
    if let Some(title) = wiki_title(client, place).await {
        if let Some(found) = wiki_coords(client, &title).await {
            return Some(found);
        }
    }
    if let Some(city) = crate::weather::city_prefix(place) {
        let rest = &place[city.len()..];
        if !rest.is_empty() {
            if let Some(found) = wiki_coords(client, rest).await {
                return Some(found);
            }
            if let Some(title) = wiki_title(client, rest).await {
                if let Some(found) = wiki_coords(client, &title).await {
                    return Some(found);
                }
            }
        }
    }
    None
}

async fn build_view(client: &reqwest::Client, req: &MapRequest) -> Option<Value> {
    let mut markers: Vec<Value> = Vec::new();
    for (index, place) in req.places.iter().enumerate() {
        // Nominatim 使用政策：每秒最多 1 次；同进程内地点少，顺序取即可。
        if index > 0 {
            tokio::time::sleep(Duration::from_millis(1100)).await;
        }
        let found = match (place.lat, place.lon) {
            (Some(lat), Some(lon)) => Some((lat, lon, "地点".to_string())),
            _ => geocode(client, &place.title).await,
        };
        let Some((lat, lon, category)) = found else {
            continue;
        };
        markers.push(json!({
            "id": format!("m{}", markers.len() + 1),
            "title": place.title,
            "category": category,
            "lat": lat,
            "lon": lon,
            "color": COLORS[markers.len() % COLORS.len()],
        }));
    }
    if markers.is_empty() {
        return None;
    }

    // 没给中心点时取所有钉子的均值（与 MapView 的缺省一致）。
    let n = markers.len() as f64;
    let sum_lat: f64 = markers
        .iter()
        .filter_map(|m| m.get("lat").and_then(Value::as_f64))
        .sum();
    let sum_lon: f64 = markers
        .iter()
        .filter_map(|m| m.get("lon").and_then(Value::as_f64))
        .sum();

    let mut view = json!({
        "markers": markers,
        "center": { "lat": sum_lat / n, "lon": sum_lon / n },
        "zoom": req.zoom.unwrap_or(13.0),
    });
    if let Some(title) = &req.title {
        view["title"] = json!(title);
    }
    if let Some(route) = req.route {
        view["route"] = json!(route);
    }
    Some(view)
}

fn fence_body(v: &Value) -> String {
    format!(
        "```map\n{}\n```",
        serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string())
    )
}

pub async fn fill_fences(text: &str) -> String {
    const MARKER: &str = "```map";
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut cache: std::collections::HashMap<String, Option<Value>> =
        std::collections::HashMap::new();
    let Some(client) = http_client() else {
        return text.to_string();
    };

    while let Some(pos) = rest.find(MARKER) {
        let (before, tail) = rest.split_at(pos);
        out.push_str(before);
        let after_marker = &tail[MARKER.len()..];
        let trimmed = after_marker.trim_start_matches([' ', '\t']);
        let Some(after_nl) = trimmed
            .strip_prefix("\r\n")
            .or_else(|| trimmed.strip_prefix('\n'))
        else {
            out.push_str(MARKER);
            rest = after_marker;
            continue;
        };
        let Some(end) = after_nl.find("```") else {
            out.push_str(tail);
            return out;
        };
        let body = &after_nl[..end];
        let remaining = &after_nl[end + 3..];

        let parsed = serde_json::from_str::<Value>(body.trim()).ok();
        let replacement = match parsed {
            Some(v) if is_full_view(&v) => format!("{MARKER}\n{body}```"),
            Some(v) => match request_of(&v) {
                Some(req) => {
                    let key = serde_json::to_string(&v).unwrap_or_default();
                    if !cache.contains_key(&key) {
                        cache.insert(key.clone(), build_view(&client, &req).await);
                    }
                    match cache.get(&key).cloned().flatten() {
                        Some(view) => fence_body(&view),
                        None => "（暂时定位不到这些地点，请换个说法再试。）".to_string(),
                    }
                }
                None => format!("{MARKER}\n{body}```"),
            },
            None => format!("{MARKER}\n{body}```"),
        };
        out.push_str(&replacement);
        rest = remaining;
    }
    out.push_str(rest);
    out
}

//! 天气围栏补全（Open-Meteo，免 Key）。
//!
//! 模型在回答末尾只写**请求形状**的 ```weather 围栏（`{"city":"舟山","days":5}`），
//! 不自己编造数值；CLI 在任务结果落库前确定性地联网取数，把围栏体替换成完整的
//! `WeatherView` JSON，UI 的严格解析（`shared/ui/src/weather-directive.ts`）照旧
//! 把它渲染成首方 `WeatherCard`。见 ADR-0021（部分取代 ADR-0020 的 D2）。
//!
//! 边界：
//! - **不新增**专用工具 / 端点 / 桥命令：只是任务结果的后处理，只读、无副作用；
//! - 城市名只发给 `open-meteo.com`（地理编码 + 预报），不带 Key、不带身份、不带正文；
//! - 取不到就如实替换成一句说明，**不补假数据**；
//! - 模型若已产出完整的 `WeatherView`（例如经搜索 MCP），原样保留，不再联网。

use std::collections::HashMap;
use std::time::Duration;

use serde_json::{json, Value};

use crate::error::{Error, Result};

const GEOCODING_URL: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL: &str = "https://api.open-meteo.com/v1/forecast";

/// 预报天数上限（与 UI 的 `days` 展示一致）。
pub const MAX_DAYS: i64 = 7;

const WEEKDAYS: [&str; 7] = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/// 本机城市坐标表：常见城市不走地理编码（该子域在部分网络会被拦，
/// 而预报域通常可达）。坐标精度到 0.01°（约 1 km），对天气足够。
/// 查不到再走在线地理编码；仍查不到就如实报错。
const CITIES: &[(&str, f64, f64)] = &[
    ("北京", 39.9042, 116.4074),
    ("上海", 31.2304, 121.4737),
    ("天津", 39.3434, 117.3616),
    ("重庆", 29.5630, 106.5516),
    ("石家庄", 38.0428, 114.5149),
    ("唐山", 39.6305, 118.1802),
    ("秦皇岛", 39.9354, 119.5996),
    ("邯郸", 36.6256, 114.5391),
    ("保定", 38.8740, 115.4646),
    ("张家口", 40.7681, 114.8869),
    ("承德", 40.9515, 117.9634),
    ("沧州", 38.3045, 116.8388),
    ("廊坊", 39.5379, 116.6838),
    ("衡水", 37.7392, 115.6706),
    ("太原", 37.8706, 112.5489),
    ("大同", 40.0768, 113.3001),
    ("阳泉", 37.8567, 113.5805),
    ("长治", 36.1954, 113.1163),
    ("晋城", 35.4907, 112.8513),
    ("朔州", 39.3317, 112.4328),
    ("晋中", 37.6870, 112.7527),
    ("运城", 35.0263, 111.0039),
    ("忻州", 38.4166, 112.7341),
    ("临汾", 36.0880, 111.5190),
    ("吕梁", 37.5193, 111.1443),
    ("呼和浩特", 40.8414, 111.7519),
    ("包头", 40.6574, 109.8403),
    ("乌海", 39.6554, 106.7942),
    ("赤峰", 42.2586, 118.8889),
    ("通辽", 43.6529, 122.2438),
    ("鄂尔多斯", 39.6086, 109.7813),
    ("呼伦贝尔", 49.2122, 119.7658),
    ("沈阳", 41.8057, 123.4315),
    ("大连", 38.9140, 121.6147),
    ("鞍山", 41.1086, 122.9944),
    ("抚顺", 41.8807, 123.9572),
    ("本溪", 41.4867, 123.7663),
    ("丹东", 40.0008, 124.3562),
    ("锦州", 41.0951, 121.1270),
    ("营口", 40.6670, 122.2350),
    ("阜新", 42.0216, 121.6700),
    ("辽阳", 41.2733, 123.2369),
    ("盘锦", 41.1199, 122.0707),
    ("铁岭", 42.2862, 123.8423),
    ("朝阳", 41.5737, 120.4509),
    ("葫芦岛", 40.7110, 120.8366),
    ("长春", 43.8171, 125.3235),
    ("吉林", 43.8379, 126.5496),
    ("四平", 43.1664, 124.3504),
    ("辽源", 42.9027, 125.1437),
    ("通化", 41.7286, 125.9399),
    ("白山", 41.9409, 126.4232),
    ("松原", 45.1419, 124.8252),
    ("白城", 45.6191, 122.8390),
    ("延吉", 42.8913, 129.5089),
    ("哈尔滨", 45.8038, 126.5349),
    ("齐齐哈尔", 47.3543, 123.9180),
    ("鸡西", 45.2951, 130.9694),
    ("鹤岗", 47.3498, 130.2978),
    ("双鸭山", 46.6434, 131.1571),
    ("大庆", 46.5891, 125.1038),
    ("伊春", 47.7275, 128.8411),
    ("佳木斯", 46.8096, 130.3189),
    ("七台河", 45.7713, 131.0030),
    ("牡丹江", 44.5517, 129.6331),
    ("黑河", 50.2458, 127.5288),
    ("绥化", 46.6533, 126.9689),
    ("南京", 32.0603, 118.7969),
    ("无锡", 31.4912, 120.3119),
    ("徐州", 34.2044, 117.2858),
    ("常州", 31.8107, 119.9741),
    ("苏州", 31.2989, 120.5853),
    ("南通", 31.9802, 120.8943),
    ("连云港", 34.5967, 119.2216),
    ("淮安", 33.6104, 119.0153),
    ("盐城", 33.3477, 120.1636),
    ("扬州", 32.3942, 119.4129),
    ("镇江", 32.1878, 119.4250),
    ("泰州", 32.4558, 119.9229),
    ("宿迁", 33.9632, 118.2754),
    ("杭州", 30.2741, 120.1551),
    ("宁波", 29.8683, 121.5440),
    ("温州", 27.9938, 120.6994),
    ("嘉兴", 30.7461, 120.7555),
    ("湖州", 30.8942, 120.0868),
    ("绍兴", 30.0303, 120.5802),
    ("金华", 29.0786, 119.6474),
    ("衢州", 28.9700, 118.8595),
    ("舟山", 29.9853, 122.2072),
    ("台州", 28.6564, 121.4208),
    ("丽水", 28.4518, 119.9228),
    ("合肥", 31.8206, 117.2272),
    ("芜湖", 31.3525, 118.4331),
    ("蚌埠", 32.9163, 117.3893),
    ("淮南", 32.6255, 116.9998),
    ("马鞍山", 31.6705, 118.5066),
    ("淮北", 33.9544, 116.7984),
    ("铜陵", 30.9446, 117.8121),
    ("安庆", 30.5429, 117.0635),
    ("黄山", 29.7147, 118.3376),
    ("滁州", 32.3016, 118.3171),
    ("阜阳", 32.8901, 115.8142),
    ("宿州", 33.6463, 116.9642),
    ("六安", 31.7529, 116.5077),
    ("亳州", 33.8446, 115.7787),
    ("池州", 30.6648, 117.4916),
    ("宣城", 30.9407, 118.7589),
    ("福州", 26.0745, 119.2965),
    ("厦门", 24.4798, 118.0894),
    ("莆田", 25.4541, 119.0078),
    ("三明", 26.2639, 117.6387),
    ("泉州", 24.8741, 118.6757),
    ("漳州", 24.5130, 117.6471),
    ("南平", 26.6413, 118.1777),
    ("龙岩", 25.0750, 117.0173),
    ("宁德", 26.6657, 119.5482),
    ("南昌", 28.6820, 115.8579),
    ("景德镇", 29.2688, 117.1785),
    ("萍乡", 27.6229, 113.8545),
    ("九江", 29.7051, 116.0019),
    ("新余", 27.8179, 114.9174),
    ("鹰潭", 28.2600, 117.0692),
    ("赣州", 25.8311, 114.9348),
    ("吉安", 27.1138, 114.9929),
    ("宜春", 27.8144, 114.4162),
    ("抚州", 27.9490, 116.3582),
    ("上饶", 28.4551, 117.9433),
    ("济南", 36.6512, 117.1201),
    ("青岛", 36.0671, 120.3826),
    ("淄博", 36.8135, 118.0548),
    ("枣庄", 34.8107, 117.3237),
    ("东营", 37.4340, 118.6749),
    ("烟台", 37.4638, 121.4479),
    ("潍坊", 36.7069, 119.1618),
    ("济宁", 35.4149, 116.5871),
    ("泰安", 36.2000, 117.0870),
    ("威海", 37.5131, 122.1202),
    ("日照", 35.4164, 119.5269),
    ("临沂", 35.1042, 118.3564),
    ("德州", 37.4355, 116.3593),
    ("聊城", 36.4568, 115.9854),
    ("滨州", 37.3829, 117.9700),
    ("菏泽", 35.2333, 115.4809),
    ("郑州", 34.7466, 113.6254),
    ("开封", 34.7972, 114.3076),
    ("洛阳", 34.6197, 112.4540),
    ("平顶山", 33.7660, 113.1926),
    ("安阳", 36.1034, 114.3931),
    ("鹤壁", 35.7482, 114.2951),
    ("新乡", 35.3030, 113.9268),
    ("焦作", 35.2159, 113.2418),
    ("濮阳", 35.7616, 115.0292),
    ("许昌", 34.0357, 113.8523),
    ("漯河", 33.5815, 114.0166),
    ("三门峡", 34.7735, 111.2003),
    ("南阳", 32.9908, 112.5283),
    ("商丘", 34.4142, 115.6564),
    ("信阳", 32.1470, 114.0919),
    ("周口", 33.6255, 114.6969),
    ("驻马店", 33.0141, 114.0223),
    ("武汉", 30.5928, 114.3055),
    ("黄石", 30.1995, 115.0389),
    ("十堰", 32.6292, 110.7980),
    ("宜昌", 30.6919, 111.2865),
    ("襄阳", 32.0090, 112.1224),
    ("鄂州", 30.3915, 114.8949),
    ("荆门", 31.0354, 112.1990),
    ("孝感", 30.9242, 113.9163),
    ("荆州", 30.3352, 112.2390),
    ("黄冈", 30.4535, 114.8725),
    ("咸宁", 29.8413, 114.3223),
    ("随州", 31.6902, 113.3826),
    ("恩施", 30.2720, 109.4882),
    ("长沙", 28.2282, 112.9388),
    ("株洲", 27.8277, 113.1340),
    ("湘潭", 27.8298, 112.9440),
    ("衡阳", 26.8935, 112.5718),
    ("邵阳", 27.2389, 111.4677),
    ("岳阳", 29.3572, 113.1289),
    ("常德", 29.0316, 111.6989),
    ("张家界", 29.1274, 110.4791),
    ("益阳", 28.5539, 112.3551),
    ("郴州", 25.7703, 113.0148),
    ("永州", 26.4198, 111.6132),
    ("怀化", 27.5700, 110.0016),
    ("娄底", 27.7000, 111.9944),
    ("广州", 23.1291, 113.2644),
    ("韶关", 24.8100, 113.5972),
    ("深圳", 22.5431, 114.0579),
    ("珠海", 22.2707, 113.5767),
    ("汕头", 23.3540, 116.6819),
    ("佛山", 23.0215, 113.1214),
    ("江门", 22.5787, 113.0819),
    ("湛江", 21.2707, 110.3594),
    ("茂名", 21.6627, 110.9255),
    ("肇庆", 23.0469, 112.4653),
    ("惠州", 23.1115, 114.4162),
    ("梅州", 24.2884, 116.1225),
    ("汕尾", 22.7862, 115.3752),
    ("河源", 23.7437, 114.7003),
    ("阳江", 21.8580, 111.9822),
    ("清远", 23.6818, 113.0561),
    ("东莞", 23.0207, 113.7518),
    ("中山", 22.5171, 113.3928),
    ("潮州", 23.6567, 116.6222),
    ("揭阳", 23.5492, 116.3726),
    ("云浮", 22.9153, 112.0443),
    ("南宁", 22.8170, 108.3665),
    ("柳州", 24.3264, 109.4286),
    ("桂林", 25.2742, 110.2900),
    ("梧州", 23.4769, 111.2791),
    ("北海", 21.4813, 109.1202),
    ("防城港", 21.6867, 108.3549),
    ("钦州", 21.9815, 108.6542),
    ("贵港", 23.1114, 109.5989),
    ("玉林", 22.6540, 110.1812),
    ("百色", 23.9022, 106.6184),
    ("贺州", 24.4036, 111.5666),
    ("河池", 24.6925, 108.0851),
    ("来宾", 23.7521, 109.2215),
    ("崇左", 22.3771, 107.3648),
    ("海口", 20.0440, 110.1999),
    ("三亚", 18.2528, 109.5119),
    ("儋州", 19.5210, 109.5767),
    ("琼海", 19.2583, 110.4747),
    ("成都", 30.5728, 104.0668),
    ("自贡", 29.3392, 104.7784),
    ("攀枝花", 26.5823, 101.7186),
    ("泸州", 28.8718, 105.4426),
    ("德阳", 31.1279, 104.3987),
    ("绵阳", 31.4675, 104.6796),
    ("广元", 32.4356, 105.8440),
    ("遂宁", 30.5133, 105.5929),
    ("内江", 29.5800, 105.0584),
    ("乐山", 29.5521, 103.7659),
    ("南充", 30.8373, 106.1106),
    ("眉山", 30.0483, 103.8310),
    ("宜宾", 28.7513, 104.6432),
    ("广安", 30.4561, 106.6334),
    ("达州", 31.2093, 107.4680),
    ("雅安", 30.0102, 103.0429),
    ("巴中", 31.8677, 106.7476),
    ("资阳", 30.0487, 104.6419),
    ("西昌", 27.8940, 102.2640),
    ("贵阳", 26.6470, 106.6302),
    ("六盘水", 26.5944, 104.8307),
    ("遵义", 27.7257, 106.9273),
    ("安顺", 26.2455, 105.9471),
    ("毕节", 27.3017, 105.2868),
    ("铜仁", 27.7183, 109.1915),
    ("凯里", 26.5830, 107.9790),
    ("昆明", 25.0389, 102.7183),
    ("曲靖", 25.4899, 103.7962),
    ("玉溪", 24.3505, 102.5469),
    ("保山", 25.1120, 99.1610),
    ("昭通", 27.3380, 103.7173),
    ("丽江", 26.8550, 100.2278),
    ("普洱", 22.8252, 100.9660),
    ("临沧", 23.8776, 100.0894),
    ("大理", 25.6065, 100.2676),
    ("景洪", 22.0010, 100.7970),
    ("拉萨", 29.6520, 91.1721),
    ("日喀则", 29.2675, 88.8808),
    ("昌都", 31.1406, 97.1720),
    ("林芝", 29.6489, 94.3615),
    ("西安", 34.3416, 108.9398),
    ("铜川", 34.8967, 108.9452),
    ("宝鸡", 34.3615, 107.2374),
    ("咸阳", 34.3296, 108.7093),
    ("渭南", 34.4994, 109.5100),
    ("延安", 36.5853, 109.4898),
    ("汉中", 33.0677, 107.0237),
    ("榆林", 38.2852, 109.7346),
    ("安康", 32.6849, 109.0292),
    ("商洛", 33.8680, 109.9400),
    ("兰州", 36.0611, 103.8343),
    ("嘉峪关", 39.7720, 98.2902),
    ("金昌", 38.5201, 102.1880),
    ("白银", 36.5447, 104.1389),
    ("天水", 34.5809, 105.7249),
    ("武威", 37.9280, 102.6380),
    ("张掖", 38.9259, 100.4498),
    ("平凉", 35.5428, 106.6651),
    ("酒泉", 39.7325, 98.4941),
    ("庆阳", 35.7090, 107.6384),
    ("定西", 35.5798, 104.6264),
    ("敦煌", 40.1421, 94.6619),
    ("西宁", 36.6171, 101.7782),
    ("格尔木", 36.4019, 94.9033),
    ("德令哈", 37.3750, 97.3700),
    ("银川", 38.4872, 106.2309),
    ("石嘴山", 38.9840, 106.3843),
    ("吴忠", 37.9975, 106.1988),
    ("固原", 36.0159, 106.2426),
    ("中卫", 37.5002, 105.1896),
    ("乌鲁木齐", 43.8256, 87.6168),
    ("克拉玛依", 45.5799, 84.8892),
    ("吐鲁番", 42.9476, 89.1841),
    ("哈密", 42.8186, 93.5150),
    ("昌吉", 44.0112, 87.3080),
    ("库尔勒", 41.7632, 86.1458),
    ("阿克苏", 41.1688, 80.2602),
    ("喀什", 39.4704, 75.9898),
    ("和田", 37.1143, 79.9225),
    ("伊宁", 43.9160, 81.3240),
    ("石河子", 44.3059, 86.0806),
    ("香港", 22.3193, 114.1694),
    ("澳门", 22.1987, 113.5439),
    ("台北", 25.0330, 121.5654),
    ("高雄", 22.6273, 120.3014),
    ("台中", 24.1477, 120.6736),
    ("台南", 22.9997, 120.2270),
    ("新竹", 24.8138, 120.9675),
    ("花莲", 23.9769, 121.6044),
    ("东京", 35.6762, 139.6503),
    ("大阪", 34.6937, 135.5023),
    ("京都", 35.0116, 135.7681),
    ("札幌", 43.0618, 141.3545),
    ("首尔", 37.5665, 126.9780),
    ("釜山", 35.1796, 129.0756),
    ("新加坡", 1.3521, 103.8198),
    ("曼谷", 13.7563, 100.5018),
    ("吉隆坡", 3.1390, 101.6869),
    ("雅加达", -6.2088, 106.8456),
    ("马尼拉", 14.5995, 120.9842),
    ("河内", 21.0278, 105.8342),
    ("胡志明市", 10.8231, 106.6297),
    ("迪拜", 25.2048, 55.2708),
    ("伦敦", 51.5074, -0.1278),
    ("巴黎", 48.8566, 2.3522),
    ("柏林", 52.5200, 13.4050),
    ("罗马", 41.9028, 12.4964),
    ("马德里", 40.4168, -3.7038),
    ("阿姆斯特丹", 52.3676, 4.9041),
    ("苏黎世", 47.3769, 8.5417),
    ("维也纳", 48.2082, 16.3738),
    ("莫斯科", 55.7558, 37.6173),
    ("伊斯坦布尔", 41.0082, 28.9784),
    ("纽约", 40.7128, -74.0060),
    ("洛杉矶", 34.0522, -118.2437),
    ("旧金山", 37.7749, -122.4194),
    ("西雅图", 47.6062, -122.3321),
    ("芝加哥", 41.8781, -87.6298),
    ("波士顿", 42.3601, -71.0589),
    ("华盛顿", 38.9072, -77.0369),
    ("多伦多", 43.6532, -79.3832),
    ("温哥华", 49.2827, -123.1207),
    ("墨西哥城", 19.4326, -99.1332),
    ("圣保罗", -23.5505, -46.6333),
    ("里约热内卢", -22.9068, -43.1729),
    ("布宜诺斯艾利斯", -34.6037, -58.3816),
    ("悉尼", -33.8688, 151.2093),
    ("墨尔本", -37.8136, 144.9631),
    ("奥克兰", -36.8485, 174.7633),
    ("开罗", 30.0444, 31.2357),
    ("约翰内斯堡", -26.2041, 28.0473),
];

/// 本机城市坐标（地图卡片兜底；与天气共用同一张表）。
/// 英文常用别名走 `CITY_ALIASES`。
pub fn city_coords(name: &str) -> Option<(f64, f64)> {
    let key = name.trim();
    let canonical = CITY_ALIASES
        .iter()
        .find(|(alias, _)| alias.eq_ignore_ascii_case(key))
        .map(|(_, city)| *city)
        .unwrap_or(key);
    CITIES
        .iter()
        .find(|(city, _, _)| *city == canonical)
        .map(|(_, lat, lon)| (*lat, *lon))
}

/// 名字里最长的本机城市前缀（「上海外滩」→「上海」）；要求后面还有内容。
pub fn city_prefix(name: &str) -> Option<&'static str> {
    CITIES
        .iter()
        .map(|(city, _, _)| *city)
        .filter(|city| name.len() > city.len() && name.starts_with(city))
        .max_by_key(|city| city.len())
}

/// 英文常用别名 → 中文规范名（走同一张坐标表）。
const CITY_ALIASES: &[(&str, &str)] = &[
    ("beijing", "北京"),
    ("shanghai", "上海"),
    ("tianjin", "天津"),
    ("chongqing", "重庆"),
    ("hangzhou", "杭州"),
    ("ningbo", "宁波"),
    ("wenzhou", "温州"),
    ("zhoushan", "舟山"),
    ("nanjing", "南京"),
    ("suzhou", "苏州"),
    ("wuxi", "无锡"),
    ("guangzhou", "广州"),
    ("shenzhen", "深圳"),
    ("zhuhai", "珠海"),
    ("foshan", "佛山"),
    ("dongguan", "东莞"),
    ("chengdu", "成都"),
    ("xian", "西安"),
    ("wuhan", "武汉"),
    ("changsha", "长沙"),
    ("zhengzhou", "郑州"),
    ("jinan", "济南"),
    ("qingdao", "青岛"),
    ("yantai", "烟台"),
    ("weihai", "威海"),
    ("dalian", "大连"),
    ("shenyang", "沈阳"),
    ("harbin", "哈尔滨"),
    ("changchun", "长春"),
    ("kunming", "昆明"),
    ("guiyang", "贵阳"),
    ("nanning", "南宁"),
    ("haikou", "海口"),
    ("sanya", "三亚"),
    ("xiamen", "厦门"),
    ("fuzhou", "福州"),
    ("quanzhou", "泉州"),
    ("hefei", "合肥"),
    ("nanchang", "南昌"),
    ("taiyuan", "太原"),
    ("shijiazhuang", "石家庄"),
    ("hohhot", "呼和浩特"),
    ("urumqi", "乌鲁木齐"),
    ("lhasa", "拉萨"),
    ("xining", "西宁"),
    ("lanzhou", "兰州"),
    ("yinchuan", "银川"),
    ("hong kong", "香港"),
    ("hongkong", "香港"),
    ("macau", "澳门"),
    ("macao", "澳门"),
    ("taipei", "台北"),
    ("tokyo", "东京"),
    ("osaka", "大阪"),
    ("kyoto", "京都"),
    ("seoul", "首尔"),
    ("singapore", "新加坡"),
    ("bangkok", "曼谷"),
    ("london", "伦敦"),
    ("paris", "巴黎"),
    ("berlin", "柏林"),
    ("rome", "罗马"),
    ("madrid", "马德里"),
    ("moscow", "莫斯科"),
    ("new york", "纽约"),
    ("los angeles", "洛杉矶"),
    ("san francisco", "旧金山"),
    ("seattle", "西雅图"),
    ("chicago", "芝加哥"),
    ("toronto", "多伦多"),
    ("vancouver", "温哥华"),
    ("sydney", "悉尼"),
    ("melbourne", "墨尔本"),
    ("dubai", "迪拜"),
];

/// 输入城市名 → 本机表里的 `(规范名, 纬度, 经度)`。
///
/// 容忍「市」后缀与省市前缀（如「浙江省舟山市」）；英文别名大小写不敏感。
fn builtin_city(input: &str) -> Option<(&'static str, f64, f64)> {
    let mut q = input.trim();
    if let Some(stripped) = q.strip_suffix('市') {
        q = stripped;
    }
    if q.is_empty() {
        return None;
    }
    // 先精确匹配，再后缀匹配（「浙江省舟山」）。
    if let Some(hit) = CITIES.iter().find(|(name, _, _)| *name == q) {
        return Some(*hit);
    }
    if let Some(hit) = CITIES.iter().find(|(name, _, _)| q.ends_with(name)) {
        return Some(*hit);
    }
    let lower = q.to_lowercase();
    let canonical = CITY_ALIASES
        .iter()
        .find(|(alias, _)| *alias == lower)
        .map(|(_, c)| *c)?;
    CITIES
        .iter()
        .find(|(name, _, _)| *name == canonical)
        .map(|(name, lat, lon)| (*name, *lat, *lon))
}

/// WMO 4677 天气码 → 中文短描述（Open-Meteo 文档口径）。缺码不编造。
fn weather_code_text(code: Option<i64>) -> &'static str {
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

/// WMO 天气码 → `(图标, 天空)`，字符串口径与 UI 契约一致。
///
/// 雷暴优先于雨；雪没有独立图标，归多云；缺码与未知码一律按多云（不假装晴）。
fn classify(code: Option<i64>) -> (&'static str, &'static str) {
    match code {
        Some(0) | Some(1) => ("sun", "clear"),
        Some(95) | Some(96) | Some(99) => ("bolt", "storm"),
        Some(51) | Some(53) | Some(55) | Some(56) | Some(57) | Some(61) | Some(63) | Some(65)
        | Some(66) | Some(67) | Some(80) | Some(81) | Some(82) => ("rain", "rain"),
        _ => ("cloud", "cloudy"),
    }
}

fn parse_date(iso: &str) -> Option<chrono::NaiveDate> {
    chrono::NaiveDate::parse_from_str(iso, "%Y-%m-%d").ok()
}

/// ISO 日期（`2026-11-07`）→「11 月 7 日」。解析不了就原样返回。
fn format_day(iso: &str) -> String {
    match parse_date(iso) {
        Some(d) => format!(
            "{} 月 {} 日",
            chrono::Datelike::month(&d),
            chrono::Datelike::day(&d)
        ),
        None => iso.to_string(),
    }
}

/// ISO 日期 → 标签：「今天」/「周五」。解析不了给「—」（不编造星期）。
fn format_tab(iso: &str, is_today: bool) -> String {
    if is_today {
        return "今天".to_string();
    }
    match parse_date(iso) {
        Some(d) => {
            WEEKDAYS[chrono::Datelike::weekday(&d).num_days_from_monday() as usize].to_string()
        }
        None => "—".to_string(),
    }
}

fn http_client() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("pally-weather/1")
        .build()
        .map_err(|e| Error::tool("weather", format!("HTTP 客户端初始化失败：{e}")))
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
        .map_err(|e| Error::tool("weather", format!("地理编码请求失败：{e}")))?;
    let v: Value = resp
        .json()
        .await
        .map_err(|e| Error::tool("weather", format!("地理编码响应解析失败：{e}")))?;
    let first = v["results"]
        .as_array()
        .and_then(|a| a.first())
        .ok_or_else(|| Error::tool("weather", format!("查不到城市「{city}」")))?;
    let lat = first["latitude"]
        .as_f64()
        .ok_or_else(|| Error::tool("weather", "地理编码缺 latitude"))?;
    let lon = first["longitude"]
        .as_f64()
        .ok_or_else(|| Error::tool("weather", "地理编码缺 longitude"))?;
    let name = first["name"].as_str().unwrap_or(city).to_string();
    Ok((lat, lon, name))
}

/// 坐标 → 预报原始 JSON（Open-Meteo 响应原样；固定抓取 7 天并含降水概率与预计降水量）。
async fn fetch_raw(client: &reqwest::Client, lat: f64, lon: f64) -> Result<Value> {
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
                "temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum"
                    .to_string(),
            ),
            ("timezone", "auto".to_string()),
            ("forecast_days", MAX_DAYS.to_string()),
        ])
        .send()
        .await
        .map_err(|e| Error::tool("weather", format!("预报请求失败：{e}")))?;
    let v: Value = resp
        .json()
        .await
        .map_err(|e| Error::tool("weather", format!("预报响应解析失败：{e}")))?;
    if v["error"].as_bool() == Some(true) {
        let reason = v["reason"].as_str().unwrap_or("未知原因");
        return Err(Error::tool("weather", format!("预报接口报错：{reason}")));
    }
    Ok(v)
}

/// 逐日预报 → UI 契约里的 `days`（缺最高/最低温的那天整条不列，不补 0）。
fn build_days(daily: &Value, current_temp: Option<f64>) -> Vec<Value> {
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
    let precip_probs = daily["precipitation_probability_max"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let precip_sums = daily["precipitation_sum"]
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
        let temp = if i == 0 {
            current_temp.unwrap_or(hi)
        } else {
            hi
        };
        let precip_prob = precip_probs.get(i).and_then(|x| x.as_f64());
        let precip_mm = precip_sums.get(i).and_then(|x| x.as_f64());
        out.push(json!({
            "day": format_day(iso),
            "tab": format_tab(iso, i == 0),
            "icon": icon,
            "sky": sky,
            "cond": weather_code_text(code),
            "t": temp,
            "hi": hi,
            "lo": lo,
            "precip_prob": precip_prob,
            "precip_mm": precip_mm,
        }));
    }
    out
}

/// 预报原始 JSON → UI 契约的 `WeatherView`（字段与 `weather-directive.ts` 一致）。
/// `days` 始终包含完整 7 天；`requested_days` 记录用户原本询问的天数，供小卡片过滤展示、大卡片展示全部 7 天。
fn build_view(place: &str, raw: &Value, requested_days: i64) -> Value {
    let cur = &raw["current"];
    let cur_temp = cur["temperature_2m"].as_f64();
    let days = build_days(&raw["daily"], cur_temp);
    let clamped_req = requested_days.clamp(1, days.len().max(1) as i64);
    json!({
        "place": place,
        "source": "open-meteo",
        "requested_days": clamped_req,
        "current": {
            "temp": cur_temp,
            "feels_like": cur["apparent_temperature"].as_f64(),
            "humidity": cur["relative_humidity_2m"].as_f64(),
            "wind_kph": cur["wind_speed_10m"].as_f64(),
            "code": cur["weather_code"].as_i64(),
            "text": weather_code_text(cur["weather_code"].as_i64()),
        },
        "days": days,
    })
}

/// 城市 → 完整 7 天视图。先查本机城市表；未命中再走在线地理编码，仍查不到如实报错。
pub async fn fetch_view(city: &str, requested_days: i64) -> Result<Value> {
    let city = city.trim();
    if city.is_empty() {
        return Err(Error::tool("weather", "缺少城市名"));
    }
    let requested_days = requested_days.clamp(1, MAX_DAYS);
    let (lat, lon, place) = match builtin_city(city) {
        Some((name, lat, lon)) => (lat, lon, name.to_string()),
        None => {
            let client = http_client()?;
            geocode(&client, city).await?
        }
    };
    let client = http_client()?;
    let raw = fetch_raw(&client, lat, lon).await?;
    Ok(build_view(&place, &raw, requested_days))
}

/// 围栏体是不是「请求形状」→ `(城市, 请求天数)`。
///
/// 完整视图（`place` + `current` 对象 + `days` 数组）返回 `None`：原样保留。
fn request_of(value: &Value) -> Option<(String, i64)> {
    let obj = value.as_object()?;
    let is_full = obj
        .get("place")
        .and_then(Value::as_str)
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
        && obj.get("current").map(Value::is_object).unwrap_or(false)
        && obj.get("days").map(Value::is_array).unwrap_or(false);
    if is_full {
        return None;
    }
    let city = obj
        .get("city")
        .and_then(Value::as_str)
        .or_else(|| obj.get("place").and_then(Value::as_str))?
        .trim();
    if city.is_empty() {
        return None;
    }
    let days = match obj.get("days") {
        Some(Value::Number(n)) => n.as_i64().unwrap_or(1),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(1),
        _ => 1,
    }
    .clamp(1, MAX_DAYS);
    Some((city.to_string(), days))
}

fn fence_body(view: &Value) -> String {
    format!(
        "```weather\n{}\n```",
        serde_json::to_string(view).unwrap_or_default()
    )
}

/// 把结果里的 ```weather 请求围栏补全成完整视图。
///
/// - 请求形状 → 联网取完整 7 天数（含降水）；成功替换为一个一行 JSON 的围栏，失败替换成一句如实说明；
/// - 已是完整视图 / 非 JSON → 原样保留（UI 仍按自己的严格规则决定是否渲染）；
/// - 其它正文逐字保留。
pub async fn fill_fences(text: &str) -> String {
    const MARKER: &str = "```weather";
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut cache: HashMap<String, Option<Value>> = HashMap::new();

    while let Some(pos) = rest.find(MARKER) {
        let (before, tail) = rest.split_at(pos);
        out.push_str(before);
        let after_marker = &tail[MARKER.len()..];
        let trimmed = after_marker.trim_start_matches([' ', '\t']);
        let Some(after_nl) = trimmed
            .strip_prefix("\r\n")
            .or_else(|| trimmed.strip_prefix('\n'))
        else {
            // 围栏标记后面不是换行：不是围栏，原样吐出一个标记继续扫。
            out.push_str(MARKER);
            rest = after_marker;
            continue;
        };
        let Some(end) = after_nl.find("```") else {
            // 没有闭合围栏：整段原样保留。
            out.push_str(tail);
            return out;
        };
        let body = &after_nl[..end];
        let remaining = &after_nl[end + 3..];

        let replacement = match serde_json::from_str::<Value>(body.trim())
            .ok()
            .and_then(|v| request_of(&v))
        {
            Some((city, requested_days)) => {
                if !cache.contains_key(&city) {
                    cache.insert(city.clone(), fetch_view(&city, requested_days).await.ok());
                }
                let view = cache.get(&city).cloned().flatten().map(|mut v| {
                    if let Some(obj) = v.as_object_mut() {
                        let max_len = obj
                            .get("days")
                            .and_then(Value::as_array)
                            .map(|a| a.len().max(1) as i64)
                            .unwrap_or(MAX_DAYS);
                        obj.insert(
                            "requested_days".to_string(),
                            json!(requested_days.clamp(1, max_len)),
                        );
                    }
                    v
                });
                match view {
                    Some(v)
                        if v.get("days")
                            .and_then(Value::as_array)
                            .map(|a| !a.is_empty())
                            .unwrap_or(false) =>
                    {
                        fence_body(&v)
                    }
                    _ => format!("（暂时取不到{city}的天气，请稍后再试。）"),
                }
            }
            // 完整视图或非法块：原样保留。
            None => format!("{MARKER}\n{body}```"),
        };
        out.push_str(&replacement);
        rest = remaining;
    }
    out.push_str(rest);
    out
}

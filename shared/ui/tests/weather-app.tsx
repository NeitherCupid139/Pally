// OpenUI Lang 的 WeatherCard 契约测试入口（只由 tests/ui.test.tsx 打开）。
// 程序里的数字是测试用例的确定性输入，不是产品数据。
import { IntelligentUI } from "../../components/src/intelligent-ui";
import { mount } from "nsh";

const PROGRAM = `root = WeatherCard("San Francisco", [
  {day: "Monday", tab: "Mon", icon: "sun", sky: "clear", cond: "Sunny", t: 24, hi: 26, lo: 17},
  {day: "Tuesday", tab: "Tue", icon: "cloud", sky: "cloudy", cond: "Cloudy", t: 19, hi: 21, lo: 14},
  {day: "Wednesday", tab: "Wed", icon: "rain", sky: "rain", cond: "Light rain", t: 16, hi: 18, lo: 12}
])`;

export function App() {
	return <IntelligentUI program={PROGRAM} />;
}

mount(App);

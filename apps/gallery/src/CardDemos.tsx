// 卡片组件活示例表：供 demos.tsx 合并进 DEMOS。

import { type JSX } from "nsgo";
import { A2UIBookingDemo, A2UIV08Demo, A2UIWeatherDemo } from "./a2ui-studio";
import { GridCardDemo } from "./GridCardDemo";
import { WIDGET_SHOWCASE_DEMOS } from "./WidgetShowcaseDemos";

export const CARD_DEMOS: Record<string, () => JSX.Element> = {
	"grid-card": () => <GridCardDemo />,
	"a2ui-weather": () => <A2UIWeatherDemo />,
	"a2ui-booking": () => <A2UIBookingDemo />,
	"a2ui-v08": () => <A2UIV08Demo />,
	...WIDGET_SHOWCASE_DEMOS,
};

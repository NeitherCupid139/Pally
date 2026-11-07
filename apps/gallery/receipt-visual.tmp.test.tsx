// 临时的票面页巡检（未入库）：headless 断言页面真的渲染出小票。
// 需要截图时另跑一条带真实宿主的：`nsh test --target macos`。
import { expect, open, test } from "nsh/test";

test("receipt visual", async () => {
	const app = await open("./App.tsx", { width: 1440, height: 900, platform: "macos" });
	await app.press("JapaneseReceipt");
	expect(app.texts().join(" ")).toContain("消费账单");
	expect(app.texts().join(" ")).toContain("以上是昨天的全部支出。");
});

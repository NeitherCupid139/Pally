// 画廊里的表情活示例：渲染器与数据在 shared/components，肖像底图由本 app 提供。
import { GrokFace } from "../../../shared/components/src/kit/grok-face";
import { PORTRAITS } from "./GrokFacePortraits";

export function GrokFaceDemo() {
	return <GrokFace controls portraits={PORTRAITS} />;
}

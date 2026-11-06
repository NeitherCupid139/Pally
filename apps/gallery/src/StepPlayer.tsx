// StepPlayer —— Bencho 的 Step player 画廊示例。
//
// [Pally] 2026-11-06 按人工指示把组件本体迁入 kit 生产路径
// （shared/components/src/kit/kit-step-player.tsx，Onboarding 顶栏步骤指示用），
// Bencho MIT 来源注释、样式翻译与全部适配说明随组件走；本文件只剩画廊演示，
// 与 WeatherCardDemo 同一落法。

import { Text, View, signal } from "nsh";
import { color } from "../../../shared/components/src/kit/tokens";
import { StepPlayer } from "../../../shared/components/src/kit/kit-step-player";

/* 画廊示例：把当前步接到一行文字上，证明「按一下走一步」真的发生，
   且不会自己往下播。 */
export function StepPlayerDemo() {
  const step = signal(0);
  return (
    <View style={{ gap: 12, alignSelf: "flex-start" }}>
      <StepPlayer onStep={(i) => step.set(i)} />
      <Text style={{ fontSize: 12, color: color.mutedForeground }}>
        {`点整条长条走下一步，最后一步再点回到第一颗；不会自动播放。当前：第 ${step() + 1} 步`}
      </Text>
    </View>
  );
}

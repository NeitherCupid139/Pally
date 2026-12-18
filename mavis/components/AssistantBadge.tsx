// [INPUT]: 依赖 nsgo 的 cleanup/reduceMotion/signal/Text/View，依赖 ../../components/ui/utils 的 cn
// [OUTPUT]: 导出 AssistantBadge（悬挂工牌 + 内部会眨眼、呼吸、挥手打招呼的动态助理角色）
// [POS]: mavis/components 的助理工牌组件。挂载在 NewTaskStage 欢迎标题上方，悬停或点击可轻拨工牌摇摆并触发助理挥手互动，支持明暗主题与 ReduceMotion。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { cleanup, reduceMotion, signal, Text, View } from "nsgo";
import { cn } from "../../components/ui/utils";

export interface AssistantBadgeProps {
  mode?: string;
  class?: string;
}

export function AssistantBadge(props: AssistantBadgeProps) {
  const swingDeg = signal(-1.6);
  const breathY = signal(0);
  const headTilt = signal(0);
  const eyeShiftX = signal(0);
  const blinking = signal(false);
  const waving = signal(false);
  const waveAngle = signal(0);
  const happy = signal(false);

  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  };

  const triggerWave = () => {
    if (reduceMotion() || waving()) return;
    waving.set(true);
    happy.set(true);
    waveAngle.set(-22);
    later(() => waveAngle.set(16), 180);
    later(() => waveAngle.set(-18), 360);
    later(() => waveAngle.set(12), 540);
    later(() => {
      waveAngle.set(0);
      waving.set(false);
      happy.set(false);
    }, 760);
  };

  const nudgeBadge = () => {
    if (reduceMotion()) return;
    swingDeg.set(6.5);
    later(() => swingDeg.set(-4.2), 240);
    later(() => swingDeg.set(2.2), 500);
    later(() => swingDeg.set(-1.2), 760);
    triggerWave();
  };

  if (!reduceMotion()) {
    let tick = 0;
    const idleInterval = setInterval(() => {
      tick += 1;
      // 轻柔呼吸起伏
      breathY.set(tick % 2 === 0 ? 0 : -2.5);
      // 缓慢工牌微摆
      if (!waving()) {
        swingDeg.set(tick % 2 === 0 ? -1.6 : 1.6);
      }
      // 偶发轻微歪头与视线微移
      if (tick % 3 === 0) {
        const dir = tick % 6 === 0 ? 1 : -1;
        headTilt.set(dir * 3.5);
        eyeShiftX.set(dir * 2.2);
      } else if (tick % 3 === 1) {
        headTilt.set(0);
        eyeShiftX.set(0);
      }
    }, 1800);

    const blinkInterval = setInterval(() => {
      blinking.set(true);
      later(() => blinking.set(false), 140);
    }, 3200);

    // 首次进入轻挥一次手打招呼
    later(() => triggerWave(), 900);

    cleanup(() => {
      clearInterval(idleInterval);
      clearInterval(blinkInterval);
      for (const id of timers) clearTimeout(id);
    });
  } else {
    swingDeg.set(0);
  }

  const statusDotClass = () => {
    if (props.mode === "full") return "bg-amber-500";
    if (props.mode === "manual") return "bg-sky-500";
    return "bg-emerald-500";
  };

  return (
    <View
      class={cn("flex flex-col items-center select-none", props.class)}
      style={{
        transformOrigin: "top center",
        transform: [{ rotate: `${swingDeg()}deg` }],
        transitionProperty: "transform",
        transitionDuration: waving() ? 220 : 1700,
        transitionTimingFunction: "ease-in-out",
      }}
    >
      {/* 顶部不断挂绳：向上多延展 16px 埋入顶边外，摇摆时顶部始终严丝合缝不断裂 */}
      <View class="-mt-4 flex flex-col items-center">
        <View class="relative flex h-[76px] w-7 items-center justify-center bg-foreground/88 shadow-xs">
          {/* 挂带中缝纹理线 */}
          <View class="h-full w-[1px] bg-background/15" />
        </View>
        {/* 金属夹扣与挂环 */}
        <View class="-mt-1 h-4 w-10 rounded-md border border-border bg-muted shadow-xs" />
        <View class="-mt-0.5 h-3.5 w-4 rounded-b-full border-x-2 border-b-2 border-border bg-muted-foreground/35" />
      </View>

      {/* 大尺寸工牌主体 */}
      <View
        role="button"
        accessibilityLabel="Pally 助理"
        onPress={nudgeBadge}
        onMouseEnter={triggerWave}
        class="-mt-2 flex w-[220px] cursor-pointer flex-col items-center rounded-[24px] border border-border bg-card px-4 pb-4 pt-3 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.14),0_4px_12px_-4px_rgba(0,0,0,0.07),0_1px_0_0_rgba(255,255,255,0.65)_inset] dark:shadow-[0_20px_44px_-10px_rgba(0,0,0,0.52),0_1px_0_0_rgba(255,255,255,0.08)_inset]"
      >
        {/* 工牌冲孔槽 */}
        <View class="mb-3 h-2.5 w-12 rounded-full border border-border bg-background" />

        {/* 助理肖像窗 */}
        <View class="relative flex h-[170px] w-full items-center justify-end overflow-hidden rounded-2xl border border-border/60 bg-muted/65">
          {/* 柔和背景光晕 */}
          <View
            class="absolute -top-10 h-36 w-36 rounded-full bg-info/15"
            style={{
              transform: [{ scale: breathY() < 0 ? 1.08 : 1 }],
              transitionProperty: "transform",
              transitionDuration: 1700,
              transitionTimingFunction: "ease-in-out",
            }}
          />

          {/* 会动的助理角色 */}
          <View
            class="relative flex flex-col items-center"
            style={{
              transform: [{ translateY: breathY() * 1.4 }],
              transitionProperty: "transform",
              transitionDuration: 1700,
              transitionTimingFunction: "ease-in-out",
            }}
          >
            {/* 头部（会微歪头） */}
            <View
              class="relative z-10 flex h-[74px] w-[82px] flex-col items-center justify-center rounded-[28px] bg-foreground shadow-sm"
              style={{
                transformOrigin: "bottom center",
                transform: [{ rotate: `${headTilt()}deg` }],
                transitionProperty: "transform",
                transitionDuration: 500,
                transitionTimingFunction: "ease-out",
              }}
            >
              {/* 顶部小天线 */}
              <View class="absolute -top-3.5 flex flex-col items-center">
                <View class={cn("size-3 rounded-full", statusDotClass())} />
                <View class="h-2.5 w-[2.5px] bg-foreground/75" />
              </View>

              {/* 脸部屏幕面罩 */}
              <View class="flex h-[48px] w-[62px] flex-col items-center justify-center gap-2 rounded-[18px] bg-background">
                {/* 会眨眼 & 会左右看的小眼睛 */}
                <View
                  class="flex flex-row items-center gap-4"
                  style={{
                    transform: [{ translateX: eyeShiftX() * 1.5 }],
                    transitionProperty: "transform",
                    transitionDuration: 450,
                    transitionTimingFunction: "ease-out",
                  }}
                >
                  <View
                    class="h-3.5 w-2.5 rounded-full bg-foreground"
                    style={{
                      transform: [{ scaleY: blinking() ? 0.14 : happy() ? 0.52 : 1 }],
                      transitionProperty: "transform",
                      transitionDuration: 120,
                      transitionTimingFunction: "ease-out",
                    }}
                  />
                  <View
                    class="h-3.5 w-2.5 rounded-full bg-foreground"
                    style={{
                      transform: [{ scaleY: blinking() ? 0.14 : happy() ? 0.52 : 1 }],
                      transitionProperty: "transform",
                      transitionDuration: 120,
                      transitionTimingFunction: "ease-out",
                    }}
                  />
                </View>
                {/* 微笑小嘴 */}
                <View
                  class="h-[3.5px] rounded-full bg-foreground/75"
                  style={{
                    width: happy() ? 16 : 10,
                    transitionProperty: "width",
                    transitionDuration: 180,
                    transitionTimingFunction: "ease-out",
                  }}
                />
              </View>
            </View>

            {/* 身体 + 会挥动的小手 */}
            <View class="relative -mt-1.5 flex flex-row items-end justify-center">
              {/* 左手 */}
              <View class="-mr-1.5 mb-2 h-9 w-4 rounded-full bg-foreground/80" />
              {/* 躯干 */}
              <View class="h-12 w-[76px] rounded-t-[26px] bg-foreground/90" />
              {/* 右手（挥手打招呼） */}
              <View
                class="-ml-1.5 mb-2 h-10 w-4 rounded-full bg-foreground/85"
                style={{
                  transformOrigin: "bottom center",
                  transform: [{ translateY: waving() ? -10 : 0 }, { rotate: `${waving() ? 24 + waveAngle() : 8}deg` }],
                  transitionProperty: "transform",
                  transitionDuration: 160,
                  transitionTimingFunction: "ease-in-out",
                }}
              />
            </View>
          </View>
        </View>

        {/* 工牌底部名牌行 */}
        <View class="mt-3 flex w-full flex-row items-center justify-between px-1">
          <View class="flex flex-row items-center gap-2">
            <View class={cn("size-2 rounded-full", statusDotClass())} />
            <Text class="text-sm font-semibold text-foreground">Pally</Text>
          </View>
          <Text class="text-xs font-medium text-muted-foreground">01</Text>
        </View>
      </View>
    </View>
  );
}

// [INPUT]: 依赖 nsgo 的 cleanup/Image/reduceMotion/signal/Text/View、../../components/ui/utils 的 cn、../badgeArt 的矢量图元与 ../theme 的 FONT
// [OUTPUT]: 导出 AssistantBadge（复刻蓝色鱼纹挂绳 + 金属夹扣 + 透明硬质卡套 + 海岸 Q 版角色与蓝海豹伙伴 + 山峰徽标/条码/海浪工牌）
// [POS]: mavis/components 的助理工牌组件。挂载在 NewTaskStage 欢迎标题上方，悬停或点击轻拨工牌摇摆并触发角色开心表情与光线跳动，支持 ReduceMotion。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { cleanup, Image, reduceMotion, signal, Text, View } from "nsgo";
import { cn } from "../../components/ui/utils";
import {
  BARCODE_URI,
  BOTTOM_WAVE_URI,
  BUDDY_URI,
  chibiCharacterUri,
  LANYARD_CLASP_URI,
  MOUNTAIN_LOGO_URI,
  RAYS_URI,
  SKY_SCENE_URI,
} from "../badgeArt";
import { FONT } from "../theme";

const CHAR_IDLE = chibiCharacterUri("idle");
const CHAR_BLINK = chibiCharacterUri("blink");
const CHAR_HAPPY = chibiCharacterUri("happy");

export interface AssistantBadgeProps {
  mode?: string;
  name?: string;
  role?: string;
  class?: string;
}

export function AssistantBadge(props: AssistantBadgeProps) {
  const swingDeg = signal(-1.8);
  const breathY = signal(0);
  const buddyBob = signal(0);
  const blinking = signal(false);
  const happy = signal(false);

  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  };

  const triggerCheer = () => {
    if (reduceMotion() || happy()) return;
    happy.set(true);
    buddyBob.set(-4);
    later(() => buddyBob.set(0), 320);
    later(() => happy.set(false), 780);
  };

  const nudgeBadge = () => {
    if (reduceMotion()) return;
    swingDeg.set(5.5);
    later(() => swingDeg.set(-3.8), 240);
    later(() => swingDeg.set(2.0), 500);
    later(() => swingDeg.set(-1.5), 760);
    triggerCheer();
  };

  if (!reduceMotion()) {
    let tick = 0;
    const idleInterval = setInterval(() => {
      tick += 1;
      breathY.set(tick % 2 === 0 ? 0 : -2.2);
      if (!happy()) {
        swingDeg.set(tick % 2 === 0 ? -1.8 : 1.4);
      }
      if (tick % 3 === 0) {
        buddyBob.set(-2.5);
        later(() => buddyBob.set(0), 520);
      }
    }, 1850);

    const blinkInterval = setInterval(() => {
      if (happy()) return;
      blinking.set(true);
      later(() => blinking.set(false), 140);
    }, 3300);

    cleanup(() => {
      clearInterval(idleInterval);
      clearInterval(blinkInterval);
      for (const id of timers) clearTimeout(id);
    });
  } else {
    swingDeg.set(0);
  }

  const characterSrc = () => {
    if (happy()) return CHAR_HAPPY;
    if (blinking()) return CHAR_BLINK;
    return CHAR_IDLE;
  };

  const displayName = props.name ?? "Pally";
  const displayRole = props.role ?? "Software Engineer";

  return (
    <View
      class={cn("flex flex-col items-center select-none", props.class)}
      style={{
        transformOrigin: "top center",
        transform: [{ rotate: `${swingDeg()}deg` }],
        transitionProperty: "transform",
        transitionDuration: happy() ? 220 : 1750,
        transitionTimingFunction: "ease-in-out",
      }}
    >
      {/* 蓝色双层鱼纹挂绳 + 金属 D 环与银灰夹扣（顶边多埋 14px，摆动不断裂） */}
      <View style={{ marginTop: -14, zIndex: 20, alignItems: "center" }}>
        <Image src={LANYARD_CLASP_URI} alt="" style={{ width: 112, height: 94 }} />
      </View>

      {/* 透明硬质 PVC 卡套外壳（双层柔光边框 + 右下冷灰立体投影） */}
      <View
        role="button"
        accessibilityLabel={`${displayName} 工牌`}
        onPress={nudgeBadge}
        onMouseEnter={triggerCheer}
        style={{
          marginTop: -24,
          width: 224,
          borderRadius: 20,
          paddingTop: 10,
          paddingLeft: 9,
          paddingRight: 9,
          paddingBottom: 9,
          backgroundColor: "#f3f6fc",
          borderWidth: 1.5,
          borderColor: "#c5cfdf",
          cursor: "pointer",
          flexDirection: "column",
          alignItems: "center",
          boxShadow:
            "8px 10px 0 rgba(210,219,235,0.45), 0 18px 34px -10px rgba(34,56,94,0.18), inset 0 1.5px 0 rgba(255,255,255,0.92)",
        }}
      >
        {/* 卡套顶部冲孔槽（金属夹扣咬合此处） */}
        <View
          style={{
            marginBottom: 8,
            width: 44,
            height: 10,
            borderRadius: 999,
            backgroundColor: "#ffffff",
            borderWidth: 1.2,
            borderColor: "#b8c4d6",
          }}
        />

        {/* 内层压印卡片 */}
        <View
          style={{
            width: "100%",
            borderRadius: 14,
            overflow: "hidden",
            backgroundColor: "#fffdf9",
            borderWidth: 1,
            borderColor: "#d9e3f1",
            flexDirection: "column",
          }}
        >
          {/* 顶部海岸插画窗 */}
          <View
            style={{
              position: "relative",
              width: "100%",
              height: 158,
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "flex-end",
            }}
          >
            {/* 蓝天、云朵、灯塔、海面与小白鱼 */}
            <Image
              src={SKY_SCENE_URI}
              alt=""
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                height: "100%",
              }}
            />

            {/* 左上黄色欢呼光线（悬停/点击弹跳） */}
            <View
              style={{
                position: "absolute",
                top: 12,
                left: 16,
                transform: [{ scale: happy() ? 1.16 : 1 }, { rotate: happy() ? "-6deg" : "0deg" }],
                transitionProperty: "transform",
                transitionDuration: 220,
                transitionTimingFunction: "ease-out",
              }}
            >
              <Image src={RAYS_URI} alt="" style={{ width: 40, height: 36 }} />
            </View>

            {/* Q 版棕色蓬松头发开发者角色（呼吸 + 眨眼 + 开心表情） */}
            <View
              style={{
                marginBottom: -2,
                transform: [{ translateY: breathY() }],
                transitionProperty: "transform",
                transitionDuration: 1750,
                transitionTimingFunction: "ease-in-out",
              }}
            >
              <Image src={characterSrc()} alt="" style={{ width: 164, height: 138 }} />
            </View>

            {/* 右下探头蓝海豹伙伴 */}
            <View
              style={{
                position: "absolute",
                right: 6,
                bottom: -2,
                transform: [{ translateY: buddyBob() }],
                transitionProperty: "transform",
                transitionDuration: 280,
                transitionTimingFunction: "ease-out",
              }}
            >
              <Image src={BUDDY_URI} alt="" style={{ width: 64, height: 43 }} />
            </View>
          </View>

          {/* 底部信息铭牌区 + 徽标/条码 + 底边海浪 */}
          <View
            style={{
              position: "relative",
              width: "100%",
              paddingTop: 10,
              paddingLeft: 14,
              paddingRight: 14,
              paddingBottom: 20,
              flexDirection: "column",
              backgroundColor: "#fffdf9",
            }}
          >
            <Text
              style={{
                fontFamily: FONT,
                fontSize: 17,
                lineHeight: 22,
                fontWeight: "700",
                color: "#22385c",
                numberOfLines: 1,
              }}
            >
              {displayName}
            </Text>
            <Text
              style={{
                fontFamily: FONT,
                marginTop: 1,
                fontSize: 11.5,
                lineHeight: 16,
                fontWeight: "500",
                color: "#526582",
                numberOfLines: 1,
              }}
            >
              {displayRole}
            </Text>

            <View
              style={{
                marginTop: 12,
                flexDirection: "row",
                alignItems: "flex-end",
                justifyContent: "space-between",
              }}
            >
              <Image src={MOUNTAIN_LOGO_URI} alt="" style={{ width: 30, height: 20 }} />
              <Image src={BARCODE_URI} alt="" style={{ width: 76, height: 20 }} />
            </View>

            {/* 底部蓝色海浪边带 */}
            <Image
              src={BOTTOM_WAVE_URI}
              alt=""
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                width: "100%",
                height: 15,
              }}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

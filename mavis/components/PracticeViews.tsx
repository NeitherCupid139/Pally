// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、components/ui 的 Icon、../data 的 SCENARIO_PRESETS/VOCAB_CARDS/REVIEW_STATS、../theme 的 C/FONT
// [OUTPUT]: 导出 ScenariosView、VocabView、ReviewView（对应左侧栏 练习 组的 场景 / 词本 / 复盘 三个视图）
// [POS]: mavis/components 的口语练习辅助视图集合，替代原 ADE 工程视图 EngineeringViews.tsx。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Icon as UiIcon } from "../../components/ui/icon";
import {
  REVIEW_STATS,
  SCENARIO_PRESETS,
  VOCAB_CARDS,
  type ScenarioPreset,
} from "../data";
import { C, FONT } from "../theme";

function PageShell(props: { title: string; subtitle: string; children: any }) {
  return (
    <View class="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: C.bg }}>
      <View
        style={{
          height: 50,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 20,
          paddingRight: 20,
          borderBottomWidth: 0.5,
          borderBottomColor: C.borderLight,
        }}
      >
        <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
          {props.title}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>
          {props.subtitle}
        </Text>
      </View>
      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 24, gap: 14, maxWidth: 820, width: "100%", alignSelf: "center" }}>
        {props.children}
      </Scroll>
    </View>
  );
}

export function ScenariosView(props: { onStartScenario: (preset: ScenarioPreset) => void }) {
  return (
    <PageShell title="场景" subtitle="点选一个日常话题直接开聊">
      <Each of={SCENARIO_PRESETS} key={(s) => s.id}>
        {(s) => (
          <View
            role="button"
            accessibilityLabel={`开始场景：${s().title}`}
            onPress={() => props.onStartScenario(s())}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              padding: 16,
              borderRadius: 12,
              borderWidth: 0.5,
              borderColor: C.border,
              backgroundColor: C.bg,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              cursor: "pointer",
            }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                backgroundColor: C.fill,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <UiIcon name={s().icon} size={18} color={C.text} />
            </View>
            <View class="flex min-w-0 flex-1 flex-col gap-1">
              <View class="flex flex-row items-center gap-2">
                <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
                  {s().title}
                </Text>
                <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text3 }}>
                  {s().lang === "en-ko" ? "英 · 韩混搭" : "英语"}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>
                {s().subtitle}
              </Text>
            </View>
            <UiIcon name="play" size={14} color={C.text3} />
          </View>
        )}
      </Each>
    </PageShell>
  );
}

export function VocabView() {
  return (
    <PageShell title="词本" subtitle="自动沉淀对话里的高频表达与韩语词">
      <Each of={VOCAB_CARDS} key={(v) => v.id}>
        {(v) => (
          <View
            style={{
              padding: 16,
              borderRadius: 12,
              borderWidth: 0.5,
              borderColor: C.border,
              backgroundColor: C.bg,
              gap: 6,
            }}
          >
            <View class="flex flex-row items-center justify-between gap-2">
              <Text style={{ fontFamily: FONT, fontSize: 15, fontWeight: "600", color: C.text }}>
                {v().term}
              </Text>
              <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text3 }}>
                {`${v().kind === "ko" ? "韩语" : "英语"} · 复现 ${v().hits} 次`}
              </Text>
            </View>
            <Text style={{ fontFamily: FONT, fontSize: 13, color: C.text2 }}>
              {v().meaning}
            </Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text3 }}>
              {`例句：${v().example}`}
            </Text>
          </View>
        )}
      </Each>
    </PageShell>
  );
}

export function ReviewView() {
  return (
    <PageShell title="复盘" subtitle="近期开口记录与常忘表达回顾">
      <View class="flex flex-row flex-wrap gap-3">
        <Each of={REVIEW_STATS} key={(r) => r.label}>
          {(r) => (
            <View
              style={{
                flexGrow: 1,
                flexBasis: 180,
                padding: 16,
                borderRadius: 12,
                borderWidth: 0.5,
                borderColor: C.border,
                backgroundColor: C.fill,
                gap: 4,
              }}
            >
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>
                {r().label}
              </Text>
              <Text style={{ fontFamily: FONT, fontSize: 22, fontWeight: "600", color: C.text, fontVariant: ["tabular-nums"] }}>
                {r().value}
              </Text>
              <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>
                {r().note}
              </Text>
            </View>
          )}
        </Each>
      </View>

      <View
        style={{
          marginTop: 8,
          padding: 16,
          borderRadius: 12,
          borderWidth: 0.5,
          borderColor: C.border,
          backgroundColor: C.bg,
          gap: 8,
        }}
      >
        <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
          最常需要替换的表达
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, lineHeight: 19, color: C.text2 }}>
          {"• \"very 累\" → \"I'm really tired.\""}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, lineHeight: 19, color: C.text2 }}>
          {"• \"I just finish work\" → \"I just finished work.\""}
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, lineHeight: 19, color: C.text2 }}>
          {"• \"时间\" → 시간 (時間)　·　\"运动\" → 운동 (運動)"}
        </Text>
      </View>
    </PageShell>
  );
}

// [INPUT]: 依赖 nsgo 的 Scroll/Text/token/View、components/ui 的 Tabs/TabsList/TabsTab/MOTION、../data 的 ConversationMessage/VOCAB_CARDS、../workbench 的 Workbench/RightDrawerTab、../theme 的 C/FONT
// [OUTPUT]: 导出 RightSidebar（与左侧栏同款 200ms smoothOut 宽变动效、同色无框无阴影，顶部直置原版胶囊 Tabs：字幕 / 新词 / 润色）
// [POS]: mavis/components 的右侧辅助抽屉。常驻挂载由 open 驱动 0↔width 丝滑收展，无标题与关闭钮，Tabs 保持自然胶囊宽度不挤压，供 MavisApp 与 gallery/pages 复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, token, View } from "nsgo";
import { MOTION } from "../../components/ui/motion";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { VOCAB_CARDS, type ConversationMessage } from "../data";
import { C, FONT } from "../theme";
import type { RightDrawerTab, Workbench } from "../workbench";

export function RightSidebar(props: {
  open?: boolean;
  width?: number;
  workbench: Workbench;
  messages: ConversationMessage[];
  dragRegion?: boolean;
}) {
  const open = () => props.open !== false;
  const width = props.width ?? 320;
  const tab = () => props.workbench.rightTab();

  const vocabFromChat = () => {
    const out: { term: string; meaning: string }[] = [];
    for (const m of props.messages) {
      if (m.vocab) {
        for (const v of m.vocab) {
          if (!out.some((x) => x.term === v.term)) out.push(v);
        }
      }
    }
    if (out.length > 0) return out;
    return VOCAB_CARDS.slice(0, 3).map((c) => ({ term: c.term, meaning: c.meaning }));
  };

  const rewrites = () => props.messages.filter((m) => Boolean(m.rewrite));

  return (
    <View
      style={{
        width: open() ? width : 0,
        height: "100%",
        flexShrink: 0,
        overflow: "hidden",
        backgroundColor: token("sidebar"),
        transitionProperty: "width",
        transitionDuration: MOTION.panel.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
    >
      <View
        style={{
          width,
          height: "100%",
          flexDirection: "column",
        }}
      >
        <View
          desktop={{ windowDrag: Boolean(props.dragRegion) }}
          style={{
            height: 56,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingLeft: 12,
            paddingRight: 12,
          }}
        >
          <Tabs value={tab()} onChange={(v) => props.workbench.rightTab.set(v as RightDrawerTab)}>
            <TabsList>
              <TabsTab value="subtitles" class="px-3.5">字幕</TabsTab>
              <TabsTab value="vocab" class="px-3.5">新词</TabsTab>
              <TabsTab value="rewrite" class="px-3.5">润色</TabsTab>
            </TabsList>
          </Tabs>
        </View>

        <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 12, paddingRight: 12, paddingBottom: 16, gap: 10 }}>
          {tab() === "subtitles" ? (
            props.messages.length === 0 ? (
              <EmptyHint text="开始说话或发消息后，这里会显示逐句双语对照方便复习。" />
            ) : (
              <Each of={props.messages} key={(m) => m.id}>
                {(m) => (
                  <View
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: C.bg,
                      borderWidth: 1,
                      borderColor: C.borderLight,
                      gap: 4,
                    }}
                  >
                    <View class="flex flex-row items-center justify-between">
                      <Text style={{ fontFamily: FONT, fontSize: 11, fontWeight: "600", color: C.text3 }}>
                        {m().role === "user" ? (m().kind === "voice" ? "我 · 语音" : "我 · 文字") : "助手"}
                      </Text>
                      <Text style={{ fontFamily: FONT, fontSize: 11, color: C.text3 }}>
                        {m().time}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT, fontSize: 12.5, lineHeight: 18, color: C.text }}>
                      {m().text}
                    </Text>
                    {m().translation ? (
                      <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.text2 }}>
                        {m().translation}
                      </Text>
                    ) : null}
                  </View>
                )}
              </Each>
            )
          ) : tab() === "vocab" ? (
            <Each of={vocabFromChat()} key={(v) => v.term}>
              {(v) => (
                <View
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: C.bg,
                    borderWidth: 1,
                    borderColor: C.borderLight,
                    gap: 4,
                  }}
                >
                  <Text style={{ fontFamily: FONT, fontSize: 14, fontWeight: "600", color: C.text }}>
                    {v().term}
                  </Text>
                  <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>
                    {v().meaning}
                  </Text>
                </View>
              )}
            </Each>
          ) : rewrites().length === 0 ? (
            <EmptyHint text="暂未检测到需要润色的表达，继续自由开口即可。" />
          ) : (
            <Each of={rewrites()} key={(m) => `rw-${m.id}`}>
              {(m) => (
                <View
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: C.bg,
                    borderWidth: 1,
                    borderColor: C.borderLight,
                    gap: 6,
                  }}
                >
                  <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>
                    {`原句：${m().rewrite?.original ?? ""}`}
                  </Text>
                  <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text }}>
                    {`更自然：${m().rewrite?.better ?? ""}`}
                  </Text>
                  <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 17, color: C.text2 }}>
                    {m().rewrite?.note ?? ""}
                  </Text>
                </View>
              )}
            </Each>
          )}
        </Scroll>
      </View>
    </View>
  );
}

function EmptyHint(props: { text: string }) {
  return (
    <View style={{ paddingTop: 24, paddingBottom: 24, alignItems: "center" }}>
      <Text style={{ fontFamily: FONT, fontSize: 12.5, lineHeight: 18, color: C.text3, textAlign: "center" }}>
        {props.text}
      </Text>
    </View>
  );
}

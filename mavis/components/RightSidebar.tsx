// [INPUT]: 依赖 nsgo 的 Scroll/Text/token/View、components/ui 的 Icon/Tabs/TabsList/TabsTab、../data 的 ConversationMessage/VOCAB_CARDS、../workbench 的 Workbench/RightDrawerTab、../theme 的 C/FONT
// [OUTPUT]: 导出 RightSidebar（默认收起的「提词与对照」抽屉：字幕双语对照 / 本轮新词 / 表达润色）
// [POS]: mavis/components 的右侧辅助抽屉。已彻底脱离 editor/、Git、终端与文件树，供 MavisApp 与 gallery/pages 复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, token, View } from "nsgo";
import { Icon as UiIcon } from "../../components/ui/icon";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { VOCAB_CARDS, type ConversationMessage } from "../data";
import { C, FONT } from "../theme";
import type { RightDrawerTab, Workbench } from "../workbench";

export function RightSidebar(props: {
  workbench: Workbench;
  messages: ConversationMessage[];
  dragRegion?: boolean;
}) {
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
        width: "100%",
        height: "100%",
        flexDirection: "column",
        backgroundColor: token("sidebar"),
        paddingTop: 6,
        paddingBottom: 6,
        paddingRight: 8,
        paddingLeft: 4,
      }}
    >
      <View
        style={{
          flex: 1,
          minHeight: 0,
          flexDirection: "column",
          borderRadius: 12,
          borderWidth: 0.5,
          borderColor: C.border,
          backgroundColor: C.bg,
          overflow: "hidden",
        }}
      >
        <View
          desktop={{ windowDrag: Boolean(props.dragRegion) }}
          style={{
            height: 46,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: 12,
            paddingRight: 8,
            borderBottomWidth: 0.5,
            borderBottomColor: C.borderLight,
          }}
        >
          <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: "600", color: C.text }}>
            提词与对照
          </Text>
          <View
            role="button"
            accessibilityLabel="收起提词抽屉"
            onPress={() => props.workbench.rightOpen.set(false)}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 28,
              height: 28,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <UiIcon name="x" size={14} color={C.text2} />
          </View>
        </View>

        <View
          style={{
            flexShrink: 0,
            paddingLeft: 12,
            paddingRight: 12,
            paddingTop: 10,
            paddingBottom: 8,
          }}
        >
          <Tabs value={tab()} onChange={(v) => props.workbench.rightTab.set(v as RightDrawerTab)}>
            <TabsList>
              <TabsTab value="subtitles">字幕</TabsTab>
              <TabsTab value="vocab">新词</TabsTab>
              <TabsTab value="rewrite">润色</TabsTab>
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
                      backgroundColor: m().role === "user" ? C.fill : C.bg,
                      borderWidth: 0.5,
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
                    borderWidth: 0.5,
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
                    borderWidth: 0.5,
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

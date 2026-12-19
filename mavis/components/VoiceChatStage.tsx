// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、nsgo/base 的 Input、components/ui 的 Icon/toastManager、../data 的 ConversationMessage、../workbench 的 InputMode/VoiceState、../theme 的 C/FONT
// [OUTPUT]: 导出 VoiceChatStage（聊天软件形态的双模对话主舞台：语音气泡附带逐字转写便于复习，底部一键切换 语音 / 文字 模式）
// [POS]: mavis/components 的核心对话舞台。替代原 NewTaskStage + ChatFlow 代码任务流，供 MavisApp 与 gallery/pages 同源复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Icon as UiIcon } from "../../components/ui/icon";
import { toastManager } from "../../components/ui/toast";
import type { ConversationMessage } from "../data";
import { C, FONT } from "../theme";
import type { InputMode, VoiceState } from "../workbench";

export function VoiceChatStage(props: {
  messages: ConversationMessage[];
  inputMode: InputMode;
  voiceState: VoiceState;
  onToggleInputMode: () => void;
  onToggleListening: () => void;
  onSendText: (text: string) => void;
  onOpenRewrite?: () => void;
}) {
  const draft = signal("");
  const playingId = signal<string | null>(null);

  const submitText = () => {
    const text = draft().trim();
    if (!text) return;
    draft.set("");
    props.onSendText(text);
  };

  const togglePlay = (id: string) => {
    if (playingId() === id) {
      playingId.set(null);
      return;
    }
    playingId.set(id);
    toastManager.info("已播放语音回放");
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: C.bg }}>
      <Scroll
        class="min-h-0 flex-1"
        contentStyle={{
          paddingLeft: 24,
          paddingRight: 24,
          paddingTop: 20,
          paddingBottom: 24,
          gap: 16,
          width: "100%",
          maxWidth: 780,
          alignSelf: "center",
        }}
      >
        {props.messages.length === 0 ? (
          <View style={{ paddingTop: 96, alignItems: "center", gap: 12 }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: C.fill,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <UiIcon name="audio-lines" size={26} color={C.text} />
            </View>
            <Text style={{ fontFamily: FONT, fontSize: 16, fontWeight: "600", color: C.text }}>
              随时开口，或切到文字打字
            </Text>
            <Text style={{ fontFamily: FONT, fontSize: 13, color: C.text3, textAlign: "center" }}>
              语音消息会同步保留转写文字，方便对话后回头复习。
            </Text>
          </View>
        ) : (
          <Each of={props.messages} key={(m) => m.id}>
            {(m) => {
              const isUser = () => m().role === "user";
              const isVoice = () => m().kind === "voice";
              const isPlaying = () => playingId() === m().id;
              return (
                <View
                  style={{
                    width: "100%",
                    alignItems: isUser() ? "flex-end" : "flex-start",
                    gap: 4,
                  }}
                >
                  <View
                    style={{
                      maxWidth: "82%",
                      padding: 12,
                      borderRadius: 16,
                      backgroundColor: isUser() ? C.fill : C.bg,
                      borderWidth: isUser() ? 0 : 0.5,
                      borderColor: C.border,
                      gap: 8,
                    }}
                  >
                    {isVoice() ? (
                      <View
                        role="button"
                        accessibilityLabel="播放语音"
                        onPress={() => togglePlay(m().id)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          paddingTop: 2,
                          paddingBottom: 6,
                          borderBottomWidth: 0.5,
                          borderBottomColor: C.borderLight,
                          cursor: "pointer",
                        }}
                      >
                        <View
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 12,
                            backgroundColor: isPlaying() ? C.accent : C.hover,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <UiIcon
                            name={isPlaying() ? "pause" : "play"}
                            size={12}
                            color={isPlaying() ? token("primary-foreground") : C.text}
                          />
                        </View>
                        <UiIcon name="audio-lines" size={16} color={isPlaying() ? C.accent : C.text2} />
                        <Text
                          style={{
                            fontFamily: FONT,
                            fontSize: 12,
                            color: C.text2,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {m().duration ?? "0:05"}
                        </Text>
                        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text3 }}>
                          {isPlaying() ? "播放中" : "语音 · 转写"}
                        </Text>
                      </View>
                    ) : null}

                    <Text
                      style={{
                        fontFamily: FONT,
                        fontSize: 14,
                        lineHeight: 21,
                        color: C.text,
                      }}
                    >
                      {m().text}
                    </Text>

                    {m().translation ? (
                      <Text
                        style={{
                          fontFamily: FONT,
                          fontSize: 12.5,
                          lineHeight: 18,
                          color: C.text2,
                        }}
                      >
                        {m().translation}
                      </Text>
                    ) : null}

                    {m().rewrite ? (
                      <View
                        role="button"
                        accessibilityLabel="查看更地道表达"
                        onPress={() => props.onOpenRewrite?.()}
                        style={{
                          marginTop: 2,
                          paddingLeft: 10,
                          paddingRight: 10,
                          paddingTop: 6,
                          paddingBottom: 6,
                          borderRadius: 8,
                          backgroundColor: C.bg,
                          borderWidth: 0.5,
                          borderColor: C.borderLight,
                          gap: 2,
                          cursor: "pointer",
                        }}
                      >
                        <Text style={{ fontFamily: FONT, fontSize: 12, fontWeight: "500", color: C.text }}>
                          {`更自然：${m().rewrite?.better ?? ""}`}
                        </Text>
                        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: C.text3 }}>
                          {m().rewrite?.note ?? ""}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Text
                    style={{
                      fontFamily: FONT,
                      fontSize: 11,
                      color: C.text3,
                      paddingLeft: 4,
                      paddingRight: 4,
                    }}
                  >
                    {`${isUser() ? "我" : "助手"} · ${isVoice() ? "语音" : "文字"} · ${m().time}`}
                  </Text>
                </View>
              );
            }}
          </Each>
        )}
      </Scroll>

      <View
        style={{
          flexShrink: 0,
          borderTopWidth: 0.5,
          borderTopColor: C.borderLight,
          paddingLeft: 20,
          paddingRight: 20,
          paddingTop: 12,
          paddingBottom: 14,
          backgroundColor: C.bg,
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 780,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          }}
        >
          <View
            role="button"
            accessibilityLabel={props.inputMode === "voice" ? "切换到打字" : "切换到语音"}
            onPress={props.onToggleInputMode}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              borderWidth: 0.5,
              borderColor: C.border,
              backgroundColor: C.fill,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              cursor: "pointer",
            }}
          >
            <UiIcon
              name={props.inputMode === "voice" ? "keyboard" : "mic"}
              size={18}
              color={C.text}
            />
          </View>

          {props.inputMode === "voice" ? (
            <View
              role="button"
              accessibilityLabel={props.voiceState === "listening" ? "结束说话" : "点击开始说话"}
              onPress={props.onToggleListening}
              style={{
                flex: 1,
                height: 44,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: props.voiceState === "listening" ? C.accent : C.border,
                backgroundColor: props.voiceState === "listening" ? C.fill : C.bg,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                cursor: "pointer",
              }}
            >
              <UiIcon
                name={props.voiceState === "listening" ? "audio-lines" : "mic"}
                size={18}
                color={props.voiceState === "listening" ? C.accent : C.text}
              />
              <Text
                style={{
                  fontFamily: FONT,
                  fontSize: 13.5,
                  fontWeight: "500",
                  color: C.text,
                }}
              >
                {props.voiceState === "listening" ? "正在倾听…点击结束并转文字" : "点击说话（自动转文字便于复习）"}
              </Text>
            </View>
          ) : (
            <View
              style={{
                flex: 1,
                height: 44,
                borderRadius: 22,
                borderWidth: 0.5,
                borderColor: C.border,
                backgroundColor: C.bg,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 16,
                paddingRight: 6,
                gap: 8,
              }}
            >
              <BaseInput
                value={draft()}
                placeholder="输入英语、韩语或中文卡壳词…"
                onChange={(v) => draft.set(v)}
                onSubmit={submitText}
                style={{
                  flex: 1,
                  fontFamily: FONT,
                  fontSize: 13.5,
                  color: C.text,
                  backgroundColor: "transparent",
                }}
              />
              <View
                role="button"
                accessibilityLabel="发送消息"
                onPress={submitText}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: draft().trim() ? C.accent : C.fill,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  cursor: "pointer",
                }}
              >
                <UiIcon
                  name="send"
                  size={15}
                  color={draft().trim() ? token("primary-foreground") : C.text3}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

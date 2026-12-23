// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、components/ui 的 Composer/Icon/toastManager、../data 的 ConversationMessage、../voiceClient 的播放状态与控制、../workbench 的 InputMode/VoiceState、../theme 的 C/FONT
// [OUTPUT]: 导出 VoiceChatStage（聊天软件形态的双模对话主舞台：语音气泡接入真实 WAV 回放与按需 TTS 合成，底部复用 components/ui/Composer 并集成实时 VAD 开关与流式字幕行）
// [POS]: mavis/components 的核心对话舞台。供 MavisApp 与 gallery/pages 同源复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Composer as UiComposer } from "../../components/ui/composer";
import { Icon as UiIcon } from "../../components/ui/icon";
import { toastManager } from "../../components/ui/toast";
import type { ConversationMessage } from "../data";
import { C, FONT } from "../theme";
import { activeAudioId, errMessage, playAudioURI, stopAudioPlayback, synthesizingAudioId } from "../voiceClient";
import type { InputMode, VoiceState } from "../workbench";

export function VoiceChatStage(props: {
  messages: ConversationMessage[];
  inputMode: InputMode;
  voiceState: VoiceState;
  liveActive?: boolean;
  liveTranscript?: string;
  onToggleLive?: () => void;
  onToggleInputMode: () => void;
  onToggleListening: () => void;
  onSendText: (text: string) => void;
  onOpenRewrite?: () => void;
  onPlayMessage?: (msg: ConversationMessage) => Promise<void> | void;
}) {
  const draft = signal("");

  const submitText = () => {
    const text = draft().trim();
    if (!text) return;
    draft.set("");
    props.onSendText(text);
  };

  const togglePlay = async (msg: ConversationMessage) => {
    if (activeAudioId() === msg.id) {
      stopAudioPlayback();
      return;
    }
    if (props.onPlayMessage) {
      await props.onPlayMessage(msg);
      return;
    }
    if (!msg.audioURI) {
      toastManager.info("该消息暂无音频文件");
      return;
    }
    try {
      await playAudioURI(msg.id, msg.audioURI);
    } catch (err) {
      toastManager.error(errMessage(err));
    }
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: C.bg }}>
      <Scroll
        class="min-h-0 flex-1"
        contentStyle={{
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 18,
          paddingBottom: 16,
          gap: 14,
          width: "100%",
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
              const isPlaying = () => activeAudioId() === m().id;
              const isSynthesizing = () => synthesizingAudioId() === m().id;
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
                      maxWidth: "72%",
                      padding: 12,
                      borderRadius: 16,
                      backgroundColor: isUser() ? C.fill : C.bg,
                      borderWidth: isUser() ? 0 : 1,
                      borderColor: C.border,
                      gap: 8,
                    }}
                  >
                    {isVoice() ? (
                      <View
                        role="button"
                        accessibilityLabel="播放语音"
                        onPress={() => void togglePlay(m())}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          paddingTop: 2,
                          paddingBottom: 6,
                          borderBottomWidth: 1,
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
                        <UiIcon
                          name="audio-lines"
                          size={16}
                          color={isPlaying() || isSynthesizing() ? C.accent : C.text2}
                        />
                        {m().duration ? (
                          <Text
                            style={{
                              fontFamily: FONT,
                              fontSize: 12,
                              color: C.text2,
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {m().duration}
                          </Text>
                        ) : null}
                        <Text style={{ fontFamily: FONT, fontSize: 11.5, color: isSynthesizing() ? C.accent : C.text3 }}>
                          {isSynthesizing() ? "合成语音中…" : isPlaying() ? "播放中" : "语音 · 转写"}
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
                          borderWidth: 1,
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
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 8,
          paddingBottom: 14,
          backgroundColor: C.bg,
          gap: 8,
        }}
      >
        {props.liveTranscript ? (
          <View
            style={{
              paddingLeft: 12,
              paddingRight: 12,
              paddingTop: 7,
              paddingBottom: 7,
              borderRadius: 10,
              backgroundColor: C.fill,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <UiIcon name="audio-lines" size={14} color={C.accent} />
            <Text style={{ fontFamily: FONT, fontSize: 13, color: C.text, flex: 1 }}>
              {props.liveTranscript}
            </Text>
          </View>
        ) : null}

        <View class="flex flex-row items-center gap-2">
          {props.onToggleLive ? (
            <View
              role="button"
              accessibilityLabel={props.liveActive ? "关闭实时 VAD 对话" : "开启实时 VAD 对话"}
              onPress={props.onToggleLive}
              hoverStyle={{ backgroundColor: props.liveActive ? C.accent : C.hover }}
              style={{
                height: 44,
                paddingLeft: 12,
                paddingRight: 12,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: props.liveActive ? C.accent : C.border,
                backgroundColor: props.liveActive ? C.accent : C.bg,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                flexShrink: 0,
                cursor: "pointer",
              }}
            >
              <UiIcon
                name="radio"
                size={15}
                color={props.liveActive ? token("primary-foreground") : C.text2}
              />
              <Text
                style={{
                  fontFamily: FONT,
                  fontSize: 12.5,
                  fontWeight: "500",
                  color: props.liveActive ? token("primary-foreground") : C.text2,
                }}
              >
                {props.liveActive ? "实时中" : "实时"}
              </Text>
            </View>
          ) : null}
          <View class="min-w-0 flex-1">
            <UiComposer
              value={draft()}
              onChange={(v) => draft.set(v)}
              onSend={submitText}
              placeholder={
                props.liveActive
                  ? "VAD 监听中，开口即说、随时打断…"
                  : props.voiceState === "thinking"
                    ? "识别 / 思考中…"
                    : "输入英语、韩语或中文卡壳词…"
              }
              mode={props.inputMode}
              onModeChange={() => props.onToggleInputMode()}
              listening={props.voiceState === "listening"}
              onToggleListening={props.onToggleListening}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

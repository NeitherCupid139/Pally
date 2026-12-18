// [INPUT]: 依赖 nsgo 的 Text/View、nsgo/base 的 Input、./Icon、../theme 的 C
// [OUTPUT]: 导出 Composer（底部悬浮输入区：回到底部圆钮、圆角输入卡片、附件加号、模型选择、发送按钮与 AI 内容提示）
// [POS]: mavis/components 的输入区。浮在会话流底部（白底遮罩），卡片最大宽 768px 居中，输入文字后发送按钮变为可用深色。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Input } from "nsgo/base";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

export function Composer(props: {
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
}) {
  const canSend = () => props.draft.trim().length > 0;
  return (
    <View
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        backgroundColor: C.bg,
        paddingBottom: 6,
      }}
    >
      <View style={{ width: "100%", maxWidth: 768, position: "relative" }}>
        {/* 悬浮在输入卡片上方的回到底部按钮 */}
        <View
          style={{
            position: "absolute",
            top: -64,
            left: 0,
            right: 0,
            alignItems: "center",
            zIndex: 5,
          }}
        >
          <View
            role="button"
            accessibilityLabel="单击跳转回答起点，双击跳转顶部"
            hoverStyle={{ backgroundColor: C.fill }}
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: C.border,
              backgroundColor: C.bg,
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
            }}
          >
            <Icon name="arrowUp" size={20} color={C.text} />
          </View>
        </View>

        {/* 输入卡片 */}
        <View
          style={{
            width: "100%",
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: C.bg,
            padding: 8,
            borderRadius: 20,
            boxShadow: "0 0 20px rgba(10,10,10,0.08)",
            flexDirection: "column",
          }}
        >
          <View style={{ paddingLeft: 4, paddingRight: 4 }}>
            <Input
              multiline
              value={props.draft}
              onChange={(e) => props.onDraft(e.value)}
              onSubmit={() => props.onSend()}
              placeholder="试试按 ↑ 调出历史记录"
              accessibilityLabel="输入消息"
              style={{
                width: "100%",
                minHeight: 38,
                maxHeight: 240,
                paddingLeft: 0,
                paddingRight: 0,
                paddingTop: 0,
                paddingBottom: 0,
                backgroundColor: "transparent",
                borderWidth: 0,
                color: C.text,
                fontFamily: FONT,
                fontSize: 16,
                lineHeight: 26,
                placeholderColor: C.text3,
                caretColor: C.accent,
              }}
            />
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
              marginTop: 4,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View
                role="button"
                accessibilityLabel="添加附件或技能"
                hoverStyle={{ backgroundColor: C.hover }}
                style={{
                  width: 30,
                  height: 30,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 15,
                }}
              >
                <Icon name="attach" size={18} color={C.text} />
              </View>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <View
                role="button"
                accessibilityLabel="选择模型 · M3.1-Flash · default"
                hoverStyle={{ backgroundColor: C.hover }}
                style={{
                  height: 30,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingLeft: 4,
                  paddingRight: 4,
                  borderRadius: 10,
                }}
              >
                <Text style={{ fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text }}>M3.1-Flash</Text>
                <Text style={{ fontFamily: FONT, fontSize: 14, lineHeight: 20, color: C.text3 }}>default</Text>
                <Icon name="modelChevron" size={16} color={C.text3} />
              </View>
              <View
                role="button"
                accessibilityLabel="发送消息"
                onPress={props.onSend}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: canSend() ? C.text : C.sendInactive,
                }}
              >
                <Icon name="send" size={18} color="#ffffff" />
              </View>
            </View>
          </View>
        </View>

        <Text
          style={{ fontFamily: FONT,
            fontSize: 10,
            lineHeight: 14,
            color: C.text3,
            textAlign: "center",
            marginTop: 4,
          }}
        >
          内容由AI生成，重要信息请务必核查
        </Text>
      </View>
    </View>
  );
}

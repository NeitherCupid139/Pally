// [INPUT]: 依赖 nsgo 的 View、components/ui/composer 的 Composer（别名 UiComposer）、../theme 的 C
// [OUTPUT]: 导出 Composer（会话流底部居中 768px 悬浮输入区，直接复用 components/ui/composer）
// [POS]: mavis/components 的输入区定位壳。卡片样式、输入、附件、模型选择与发送交互全部归 components/ui/composer.tsx，本文件只负责底部悬浮定位与 768px 居中宽度。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { Composer as UiComposer } from "../../components/ui/composer";
import { C } from "../theme";

export function Composer(props: {
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  mode?: string;
  onModeChange?: (v: string) => void;
  model?: string;
  onModelChange?: (v: string) => void;
}) {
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
      <View style={{ width: "100%", maxWidth: 768 }}>
        <UiComposer
          value={props.draft}
          onChange={props.onDraft}
          onSend={props.onSend}
          mode={props.mode}
          onModeChange={props.onModeChange}
          model={props.model}
          onModelChange={props.onModelChange}
          showScrollButton
        />
      </View>
    </View>
  );
}

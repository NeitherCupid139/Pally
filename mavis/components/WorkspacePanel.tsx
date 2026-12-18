// [INPUT]: 依赖 nsgo 的 Scroll/Text/View/signal、./Icon、../theme 的 C
// [OUTPUT]: 导出 WorkspacePanel（右侧 288px 浮层工作区卡片：进度标题与说明，可折叠）
// [POS]: mavis/components 的右侧工作区面板。浮在会话区右上方（顶栏下方），白底圆角卡片与参考页面一致。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

export function WorkspacePanel() {
  const progressOpen = signal(true);
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 8,
        width: 288,
        flexDirection: "column",
      }}
    >
      <Scroll
        style={{ maxHeight: 400 }}
        contentStyle={{ paddingBottom: 2, flexDirection: "column", gap: 12 }}
      >
        <View
          style={{
            borderRadius: 16,
            borderWidth: 0.5,
            borderColor: C.border,
            backgroundColor: C.bg,
            padding: 6,
            boxShadow: "0 0 16px rgba(0,0,0,0.06)",
            flexDirection: "column",
          }}
        >
          <View
            role="button"
            accessibilityLabel="进度"
            onPress={() => progressOpen.set(!progressOpen())}
            style={{
              height: 28,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingLeft: 6,
              paddingRight: 6,
            }}
          >
            <Text style={{ fontFamily: FONT, flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: C.text2, numberOfLines: 1 }}>
              进度
            </Text>
            <Icon name={progressOpen() ? "panelChevron" : "chevron"} size={16} color={C.text3} />
          </View>
          {progressOpen() ? (
            <View style={{ paddingLeft: 6, paddingRight: 6, paddingBottom: 4 }}>
              <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 16, color: C.text3 }}>跟踪较长任务的进度</Text>
            </View>
          ) : null}
        </View>
      </Scroll>
    </View>
  );
}

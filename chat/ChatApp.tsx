// [INPUT]: 依赖 nsgo 的 View/Text
// [OUTPUT]: 导出 ChatApp（占位骨架，Chat UI 在后续任务实现）
// [POS]: Chat UI 调试面，由画廊的 Chat 卡进入。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";

export function ChatApp() {
  return (
    <View class="flex-1 items-center justify-center bg-background">
      <Text class="text-muted-foreground text-sm">Chat UI</Text>
    </View>
  );
}

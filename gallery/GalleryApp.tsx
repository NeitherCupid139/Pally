// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ../components/ui 的基础组件
// [OUTPUT]: 导出 GalleryApp（占位骨架，画廊页后续任务填充）
// [POS]: 画廊调试页根组件。品牌 Pally，布局对照参考截图。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";

export function GalleryApp() {
  return (
    <View class="flex-1 items-center justify-center gap-4 bg-background p-8">
      <Text class="text-foreground text-2xl font-semibold">Pally</Text>
      <View class="flex-row gap-2">
        <Button onPress={() => {}}>保存</Button>
        <Badge variant="success">已就绪</Badge>
      </View>
    </View>
  );
}

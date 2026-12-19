// [INPUT]: 依赖 nsgo 的 setColorScheme/signal/View、components/ui 的 Dialog/DialogPopup/toastManager、../../editor/components/SettingsPage、../../editor/git、../../editor/settings、../../editor/theme
// [OUTPUT]: 导出 SettingsDialog（独立设置弹窗：复用 editor/components/SettingsPage 12 分类设置页，托管于 Dialog 模态框内）
// [POS]: mavis/components 的全局设置弹窗。由侧栏底部设置按钮触发弹出，不占独立页面路由，供 MavisApp 与画廊页面同源复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { setColorScheme, signal, View } from "nsgo";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { toastManager } from "../../components/ui/toast";
import { SettingsPage as EditorSettingsPage } from "../../editor/components/SettingsPage";
import { fetchAgents, fetchGitStatus, runtimeInfoOf, workspaceRootOf, type AgentInfo } from "../../editor/git";
import { DEFAULT_SETTINGS, type EditorSettings } from "../../editor/settings";
import type { SettingsSection } from "../../editor/theme";

export function SettingsDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const settings = signal<EditorSettings>(DEFAULT_SETTINGS);
  const section = signal<SettingsSection>("appearance");
  const agents = signal<AgentInfo[]>([]);
  const gitBranch = signal("main");
  const changedCount = signal(0);

  void fetchAgents().then((list) => agents.set(list));
  void fetchGitStatus().then((st) => {
    if (st.branch) gitBranch.set(st.branch);
    changedCount.set(st.changes.length);
  });

  const applySettings = (next: EditorSettings) => {
    settings.set(next);
    if (next.appearance.theme === "dark" || next.appearance.theme === "light") {
      setColorScheme(next.appearance.theme);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup class="h-[640px] max-w-[920px] overflow-hidden p-0">
        <View class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <EditorSettingsPage
            settings={settings()}
            section={section()}
            onSection={(s) => section.set(s)}
            onChange={applySettings}
            workspaceRoot={workspaceRootOf()}
            runtimeInfo={runtimeInfoOf()}
            agents={agents()}
            gitBranch={gitBranch()}
            changedCount={changedCount()}
            onFormatActive={() => toastManager.info("已触发格式化")}
            onSaveActive={() => toastManager.success("已保存当前配置")}
            onResetSettings={() => applySettings(DEFAULT_SETTINGS)}
            onRerunOnboarding={() => props.onOpenChange(false)}
            onOpenAiPanel={() => section.set("ai")}
            onOpenGit={() => section.set("git")}
          />
        </View>
      </DialogPopup>
    </Dialog>
  );
}
